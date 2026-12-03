/**
 * The person's HQ, reached through their MCP hub: where the lab's board is shown as a page with a
 * permanent link on all their devices (ADR 0199). The hub's token is asked of `mcp-hub token` each
 * time and never written anywhere or printed.
 */
import {
  Context,
  Effect,
  Layer,
  Option,
  Predicate,
  Schema,
  Stream,
} from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { EvalsConfig } from "./config.ts";
import { EvalsError } from "./errors.ts";

/** A page to show: a new one, or the one with this id changed in place (its link stays). */
export interface Page {
  readonly html: string;
  readonly id?: string | undefined;
  readonly summary: string;
  readonly title: string;
}

export interface Shown {
  readonly id: string;
  readonly url?: string | undefined;
}

const ToolResult = Schema.Struct({
  error: Schema.optional(Schema.Struct({ message: Schema.String })),
  result: Schema.optional(
    Schema.Struct({
      content: Schema.Array(
        Schema.Struct({ text: Schema.optional(Schema.String) })
      ),
      isError: Schema.optional(Schema.Boolean),
    })
  ),
});
const decodeToolResult = Schema.decodeUnknownEffect(
  Schema.fromJsonString(ToolResult)
);
const ARTIFACT_URL = /https?:\/\/[^\s"]+\/artifacts\/([\w-]+)/;
const EVENT_DATA = "data: ";
const PROJECT = "ultrapaint";
/** HQ's answer when the page to change is not there: deleted in HQ, so a new one takes its place. */
const NO_SUCH_PAGE = "No artifact";

const failure = (message: string) =>
  new EvalsError({ message: `hq: ${message}` });

/** Pages in the person's HQ. */
export class Hq extends Context.Service<
  Hq,
  {
    /**
     * Shows the page and gives its id (the same id when it changed one) and, for a new page, its
     * link.
     */
    readonly show: (page: Page) => Effect.Effect<Shown, EvalsError>;
  }
>()("ultrapaint/evals/Hq") {
  static readonly layer = Layer.effect(
    Hq,
    Effect.gen(function* () {
      const { data, hub } = yield* EvalsConfig;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const client = yield* HttpClient.HttpClient;

      const token = Effect.scoped(
        Effect.gen(function* () {
          const child = yield* spawner.spawn(
            ChildProcess.make("mcp-hub", ["token"], {
              cwd: data.root,
              stdin: "ignore",
            })
          );
          const [out, , code] = yield* Effect.all(
            [
              child.stdout.pipe(Stream.decodeText(), Stream.mkString),
              child.stderr.pipe(Stream.runDrain),
              child.exitCode,
            ],
            { concurrency: "unbounded" }
          );
          if (code !== 0 || out.trim() === "") {
            return yield* failure(
              `\`mcp-hub token\` gave no token (exit ${code}); is the hub installed?`
            );
          }
          return out.trim();
        })
      ).pipe(
        Effect.mapError((e) =>
          Predicate.isTagged(e, "EvalsError")
            ? e
            : failure(`cannot run \`mcp-hub token\`: ${String(e)}`)
        )
      );

      /**
       * One tool of the hub, called statelessly (the hub answers each request on its own): what it
       * answered, and whether it says it failed.
       */
      const call = Effect.fn("Hq.call")(function* (
        tool: string,
        args: Readonly<Record<string, unknown>>
      ) {
        const bearer = yield* token;
        const response = yield* HttpClientRequest.post(hub).pipe(
          HttpClientRequest.bearerToken(bearer),
          HttpClientRequest.setHeader(
            "accept",
            "application/json, text/event-stream"
          ),
          HttpClientRequest.bodyJsonUnsafe({
            id: 1,
            jsonrpc: "2.0",
            method: "tools/call",
            params: { arguments: args, name: tool },
          }),
          client.execute,
          Effect.mapError((cause) =>
            failure(`the hub at ${hub} did not answer: ${cause._tag}`)
          )
        );
        if (response.status >= 400) {
          return yield* failure(`${tool} answered ${response.status}`);
        }
        const body = yield* response.text.pipe(
          Effect.mapError(() => failure(`${tool}'s answer could not be read`))
        );
        // An answer streamed as events carries the JSON in its data line.
        const event = body
          .split("\n")
          .find((line) => line.startsWith(EVENT_DATA));
        const json =
          event === undefined ? body : event.slice(EVENT_DATA.length);
        const decoded = yield* decodeToolResult(json).pipe(
          Effect.mapError(() =>
            failure(`${tool} answered something unreadable`)
          )
        );
        const text = (decoded.result?.content ?? [])
          .map((c) => c.text ?? "")
          .join("\n");
        if (decoded.error !== undefined) {
          return yield* failure(`${tool} failed: ${decoded.error.message}`);
        }
        return { failed: decoded.result?.isError === true, text };
      });

      /** The tool's answer when it did what it was asked; its failure otherwise. */
      const succeeded =
        (tool: string) => (answer: { failed: boolean; text: string }) =>
          answer.failed
            ? Effect.fail(
                failure(`${tool} failed: ${answer.text.slice(0, 300)}`)
              )
            : Effect.succeed(answer.text);

      const create = (page: Page) =>
        call("hq__artifact_create", {
          html: page.html,
          project: PROJECT,
          status: "none",
          summary: page.summary,
          title: page.title,
        }).pipe(
          Effect.flatMap(succeeded("hq__artifact_create")),
          Effect.flatMap((text) => {
            const [url, id] = Option.getOrElse(
              Option.fromNullishOr(ARTIFACT_URL.exec(text)),
              () => []
            );
            return url === undefined || id === undefined
              ? Effect.fail(
                  failure("the new page's link was not in HQ's answer")
                )
              : Effect.succeed<Shown>({ id, url });
          })
        );

      const show = Effect.fn("Hq.show")(function* (page: Page) {
        if (page.id === undefined) {
          return yield* create(page);
        }
        const { id } = page;
        const answer = yield* call("hq__artifact_update", {
          html: page.html,
          id,
          summary: page.summary,
          title: page.title,
        });
        if (answer.failed && answer.text.startsWith(NO_SUCH_PAGE)) {
          return yield* create(page);
        }
        yield* succeeded("hq__artifact_update")(answer);
        return { id } satisfies Shown;
      });

      return Hq.of({ show });
    })
  ).pipe(Layer.provide(FetchHttpClient.layer));

  /** Pages kept in memory, numbered as they are made: what a test shows, it can read back. */
  static readonly layerTest = (shown: Page[]) =>
    Layer.succeed(
      Hq,
      Hq.of({
        show: (page) =>
          Effect.sync(() => {
            const id = page.id ?? `page-${shown.length + 1}`;
            shown.push({ ...page, id });
            return page.id === undefined ? { id, url: `hq:${id}` } : { id };
          }),
      })
    );
}
