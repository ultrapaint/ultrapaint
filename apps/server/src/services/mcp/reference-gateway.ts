/**
 * The gateway between a chat's agent and the project's MCP servers at an address (ADR 0028). The
 * agent is given the gateway's address and a token of its session, never the person's key: an
 * agent hands the MCP servers it is given to its own process on its command line, where every
 * process on the computer may read them. The gateway adds the person's headers to each request on
 * its way through, and answers with what the server answered, a stream included.
 */
import { randomBytes } from "node:crypto";
import type { McpServerConfig } from "@ultrapaint/acp/acp-agent";
import { Context, Effect, Layer, type Scope, Stream } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { connectHost, ServerConfig } from "../../config.ts";
import { ListenPort } from "../../listen-port.ts";

/** Where the gateway is served: one address per server, by its name. */
export const GATEWAY_PATH = "/mcp-gateway";

/** The header a session's gateway token goes in. */
export const GATEWAY_TOKEN_HEADER = "x-ultrapaint-gateway";

/** A server the gateway reaches, and the person's headers it signs in with. */
export interface GatewayTarget {
  readonly headers: readonly {
    readonly name: string;
    readonly value: string;
  }[];
  readonly name: string;
  readonly url: string;
}

/**
 * What is not passed on either way: what one connection says about itself, the gateway's own token,
 * and a body's encoding, which `fetch` has undone already.
 */
const HOP_BY_HOP = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  GATEWAY_TOKEN_HEADER,
]);

const newToken = Effect.sync(
  () => `gateway_${randomBytes(32).toString("base64url")}`
);

export class ReferenceGateway extends Context.Service<
  ReferenceGateway,
  {
    /**
     * The servers as the agent is given them: each at the gateway's address, with a token that
     * opens only these servers, until the scope closes.
     */
    readonly open: (
      targets: readonly GatewayTarget[]
    ) => Effect.Effect<McpServerConfig[], never, Scope.Scope>;
    /** The server a token opens by this name, if it does. */
    readonly target: (
      token: string | undefined,
      name: string
    ) => GatewayTarget | undefined;
  }
>()("ultrapaint/server/ReferenceGateway") {
  static readonly layer = Layer.effect(
    ReferenceGateway,
    Effect.gen(function* () {
      const { host } = yield* ServerConfig;
      const listen = yield* ListenPort;
      const sessions = new Map<string, ReadonlyMap<string, GatewayTarget>>();
      return ReferenceGateway.of({
        open: Effect.fn("ReferenceGateway.open")(function* (targets) {
          if (targets.length === 0) {
            return [];
          }
          const port = yield* listen.get;
          const token = yield* Effect.acquireRelease(
            Effect.map(newToken, (made) => {
              sessions.set(
                made,
                new Map(targets.map((target) => [target.name, target]))
              );
              return made;
            }),
            (made) => Effect.sync(() => sessions.delete(made))
          );
          return targets.map(
            ({ name }): McpServerConfig => ({
              headers: [{ name: GATEWAY_TOKEN_HEADER, value: token }],
              name,
              type: "http",
              url: `http://${connectHost(host)}:${port}${GATEWAY_PATH}/${encodeURIComponent(name)}`,
            })
          );
        }),
        target: (token, name) =>
          token === undefined ? undefined : sessions.get(token)?.get(name),
      });
    })
  );
}

/** The request's headers to pass on, with the person's over any of the same name. */
const forwarded = (
  incoming: Readonly<Record<string, string>>,
  target: GatewayTarget
): Headers => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming)) {
    if (!HOP_BY_HOP.has(name.toLowerCase())) {
      headers.set(name, value);
    }
  }
  for (const { name, value } of target.headers) {
    headers.set(name, value);
  }
  return headers;
};

const badGateway = (why: string) =>
  HttpServerResponse.text(`the MCP server could not be reached: ${why}`, {
    status: 502,
  });

/**
 * `* /mcp-gateway/:name`: the request passed on to the server the token opens by that name. A token
 * that opens none is refused, as the editor's own MCP server refuses one.
 */
export const ReferenceGatewayRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const gateway = yield* ReferenceGateway;
    yield* router.add(
      "*",
      `${GATEWAY_PATH}/:name`,
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const { name = "" } = yield* HttpRouter.params;
        const target = gateway.target(
          request.headers[GATEWAY_TOKEN_HEADER],
          name
        );
        if (target === undefined) {
          return HttpServerResponse.text("unknown token", { status: 403 });
        }
        const read =
          request.method === "GET" || request.method === "HEAD"
            ? undefined
            : yield* Effect.result(request.arrayBuffer);
        if (read?._tag === "Failure") {
          return HttpServerResponse.text("the request could not be read", {
            status: 400,
          });
        }
        const body = read?.success;
        const answer = yield* Effect.tryPromise({
          catch: (error) => (error instanceof Error ? error.message : "failed"),
          try: (signal) =>
            fetch(target.url, {
              body,
              headers: forwarded(request.headers, target),
              method: request.method,
              redirect: "manual",
              signal,
            }),
        }).pipe(Effect.result);
        if (answer._tag === "Failure") {
          return badGateway(answer.failure);
        }
        const response = answer.success;
        const headers: Record<string, string> = {};
        response.headers.forEach((value, header) => {
          if (!HOP_BY_HOP.has(header)) {
            headers[header] = value;
          }
        });
        const contentType = response.headers.get("content-type") ?? undefined;
        return response.body === null
          ? HttpServerResponse.empty({ headers, status: response.status })
          : HttpServerResponse.stream(
              Stream.fromReadableStream({
                evaluate: () => response.body as ReadableStream<Uint8Array>,
                onError: (error) => error,
              }),
              {
                ...(contentType === undefined ? {} : { contentType }),
                headers,
                status: response.status,
              }
            );
      })
    );
  })
);
