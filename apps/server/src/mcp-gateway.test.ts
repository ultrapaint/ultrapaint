import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { NodeHttpServer, NodeServices } from "@effect/platform-node";
import { assert, describe } from "@effect/vitest";
import type { McpServerConfig } from "@ultrapaint/acp/acp-agent";
import { Effect, Exit, Layer, Scope } from "effect";
import { HttpRouter } from "effect/http";
import { ServerConfig } from "./config.ts";
import { ListenPort } from "./listen-port.ts";
import {
  GATEWAY_TOKEN_HEADER,
  ReferenceGateway,
  ReferenceGatewayRoute,
} from "./services/mcp/reference-gateway.ts";
import { slowIt as it, SLOW_TEST_TIMEOUT_MS } from "./testing/slow-it.ts";

const KEY = "Bearer tk-0123456789-wxyz";

const TICKETS_END_RE = /tickets$/;

/** What the stand-in MCP server was sent, as it answers it back. */
interface Heard {
  readonly body: string;
  readonly headers: Record<string, string | string[] | undefined>;
  readonly method: string;
}

/** A stand-in MCP server on a port of its own, answering with what it heard and a session id. */
const upstream = Effect.acquireRelease(
  Effect.promise(
    () =>
      new Promise<{ readonly close: () => void; readonly url: string }>(
        (resolve) => {
          const server = createServer((request, response) => {
            let body = "";
            request.on("data", (chunk: Buffer) => {
              body += chunk.toString();
            });
            request.on("end", () => {
              const heard: Heard = {
                body,
                headers: request.headers,
                method: request.method ?? "",
              };
              response.writeHead(200, {
                "content-type": "application/json",
                "mcp-session-id": "s-1",
              });
              response.end(JSON.stringify(heard));
            });
          });
          server.listen(0, "127.0.0.1", () => {
            const { port } = server.address() as AddressInfo;
            resolve({
              close: () => server.close(),
              url: `http://127.0.0.1:${port}/mcp`,
            });
          });
        }
      )
  ),
  ({ close }) => Effect.sync(close)
);

/** The gateway, on an editor listening on port 1. */
const GatewayLayer = ReferenceGateway.layer.pipe(
  Layer.provideMerge(ListenPort.layer),
  Layer.provide(ServerConfig.layerTest())
);

/** How an agent reaches a server it was given: the gateway's address and its token. */
const reachOf = (config: McpServerConfig | undefined) =>
  config !== undefined && "url" in config
    ? { token: config.headers[0]?.value ?? "", url: config.url }
    : { token: "", url: "" };

/** The gateway's route, handled in-process, and a way to send it a request. */
const served = Effect.gen(function* () {
  const gateway = yield* ReferenceGateway;
  yield* (yield* ListenPort).listening(1);
  const { dispose, handler } = HttpRouter.toWebHandler(
    ReferenceGatewayRoute.pipe(
      Layer.provide(Layer.succeed(ReferenceGateway, gateway)),
      Layer.provide(NodeHttpServer.layerHttpServices),
      Layer.provide(NodeServices.layer)
    ),
    { disableLogger: true }
  );
  yield* Effect.addFinalizer(() => Effect.promise(dispose));
  const send = (url: string, headers: Record<string, string>, body?: string) =>
    Effect.promise(() =>
      handler(
        new Request(url, {
          body: body ?? null,
          headers,
          method: body === undefined ? "GET" : "POST",
        })
      )
    );
  return { gateway, send };
});

describe("the gateway to a project's MCP servers (ADR 0028)", () => {
  it.effect(
    "passes a request on with the person's key, which the agent is never given",
    () =>
      Effect.gen(function* () {
        const server = yield* upstream;
        const { gateway, send } = yield* served;
        const [config] = yield* gateway.open([
          {
            headers: [{ name: "Authorization", value: KEY }],
            name: "tickets",
            url: server.url,
          },
        ]);
        assert.notInclude(JSON.stringify(config), "tk-0123456789");
        const { token, url } = reachOf(config);
        const response = yield* send(
          url,
          { "content-type": "application/json", [GATEWAY_TOKEN_HEADER]: token },
          '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
        );
        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.headers.get("mcp-session-id"), "s-1");
        const heard = (yield* Effect.promise(() => response.json())) as Heard;
        assert.strictEqual(heard.method, "POST");
        assert.strictEqual(
          heard.body,
          '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
        );
        assert.strictEqual(heard.headers.authorization, KEY);
        assert.isUndefined(heard.headers[GATEWAY_TOKEN_HEADER]);
      }).pipe(Effect.scoped, Effect.provide(GatewayLayer)),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "refuses a token it did not give, and one for another server",
    () =>
      Effect.gen(function* () {
        const server = yield* upstream;
        const { gateway, send } = yield* served;
        const [config] = yield* gateway.open([
          { headers: [], name: "tickets", url: server.url },
        ]);
        const { token, url } = reachOf(config);
        const unknown = yield* send(url, {
          [GATEWAY_TOKEN_HEADER]: "gateway_guess",
        });
        assert.strictEqual(unknown.status, 403);
        const other = yield* send(url.replace(TICKETS_END_RE, "wiki"), {
          [GATEWAY_TOKEN_HEADER]: token,
        });
        assert.strictEqual(other.status, 403);
      }).pipe(Effect.scoped, Effect.provide(GatewayLayer)),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "refuses a session's token once the session has ended",
    () =>
      Effect.gen(function* () {
        const server = yield* upstream;
        const { gateway, send } = yield* served;
        const session = yield* Scope.make();
        const [config] = yield* Scope.provide(
          gateway.open([{ headers: [], name: "tickets", url: server.url }]),
          session
        );
        const { token, url } = reachOf(config);
        yield* Scope.close(session, Exit.void);
        const after = yield* send(url, { [GATEWAY_TOKEN_HEADER]: token });
        assert.strictEqual(after.status, 403);
      }).pipe(Effect.scoped, Effect.provide(GatewayLayer)),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "says a server it could not reach could not be reached",
    () =>
      Effect.gen(function* () {
        const { gateway, send } = yield* served;
        const [config] = yield* gateway.open([
          { headers: [], name: "gone", url: "http://127.0.0.1:1/mcp" },
        ]);
        const { token, url } = reachOf(config);
        const response = yield* send(url, { [GATEWAY_TOKEN_HEADER]: token });
        assert.strictEqual(response.status, 502);
      }).pipe(Effect.scoped, Effect.provide(GatewayLayer)),
    SLOW_TEST_TIMEOUT_MS
  );
});
