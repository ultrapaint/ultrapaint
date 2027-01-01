/** Where `ultrapaint pngs` asks a project's server (ADR 0009): who may, and how it is answered. */
import { assert, describe } from "@effect/vitest";
import { Effect, Stream } from "effect";
import { MCP_TOKEN_HEADER } from "./services/mcp/access.ts";
import { PNGS_PATH, PNGS_TYPE } from "./services/pngs-route.ts";
import {
  APP_ORIGIN,
  subscribed,
  TestEnv,
  TestServer,
} from "./testing/harness.ts";
import { slowIt as it } from "./testing/slow-it.ts";
import { waitFor } from "./testing/wait-for.ts";

/** The project open, and how the command asks its server, over a connection of its own. */
const asking = Effect.gen(function* () {
  const { client, port, repo, settings } = yield* TestEnv;
  yield* client["settings.set"](settings);
  const { token } = yield* client["mcp.connection"]();
  const post = (
    headers: Record<string, string>,
    asked: Record<string, unknown> = {},
    signal?: AbortSignal
  ) =>
    Effect.promise(() =>
      fetch(`http://127.0.0.1:${port}${PNGS_PATH}`, {
        body: JSON.stringify({
          cwd: repo,
          redraw: false,
          replace: [],
          ...asked,
        }),
        headers: { "content-type": "application/json", ...headers },
        method: "POST",
        ...(signal ? { signal } : {}),
      })
    );
  return { post, withToken: { [MCP_TOKEN_HEADER]: token } };
});

describe("the route of ultrapaint pngs", () => {
  // real clock: a request to the server over a real socket (docs/TESTING.md rules 1 and 3).
  it.live("refuses a request without the project's token", () =>
    Effect.gen(function* () {
      const { post } = yield* asking;
      assert.strictEqual((yield* post({})).status, 403);
    }).pipe(Effect.provide(TestServer), Effect.scoped)
  );

  // real clock: a request to the server over a real socket (docs/TESTING.md rules 1 and 3).
  it.live(
    "refuses a page in a browser, the token and the app's own origin included",
    () =>
      Effect.gen(function* () {
        const { post, withToken } = yield* asking;
        const response = yield* post({ ...withToken, origin: APP_ORIGIN });
        assert.strictEqual(response.status, 403);
      }).pipe(Effect.provide(TestServer), Effect.scoped)
  );

  /** A redraw that waits on the test, the editor: one that never gives the picture it is asked. */
  const redrawing = Effect.gen(function* () {
    const { client } = yield* TestEnv;
    const { post, withToken } = yield* asking;
    const command = new AbortController();
    yield* subscribed(Stream.runDrain(client["events.screenshot"]()));
    const response = yield* post(
      withToken,
      { keep: "repository", redraw: true },
      command.signal
    );
    const reader = response.body?.getReader();
    const first = yield* Effect.promise(
      () =>
        reader?.read() ??
        Promise.resolve({ done: true as const, value: undefined })
    );
    return { command, first: new TextDecoder().decode(first.value), response };
  });

  // real clock: a request to the server over a real socket (docs/TESTING.md rules 1 and 3).
  it.live("tells how the drawing goes before it ends", () =>
    Effect.gen(function* () {
      const { first, response } = yield* redrawing;
      assert.include(response.headers.get("content-type") ?? "", PNGS_TYPE);
      assert.include(first, '"progress"');
    }).pipe(Effect.provide(TestServer), Effect.scoped)
  );

  // real clock: a request to the server over a real socket (docs/TESTING.md rules 1 and 3).
  it.live("holds the server while it runs, and ends with its command", () =>
    Effect.gen(function* () {
      const { editors } = yield* TestEnv;
      const { command } = yield* redrawing;
      assert.strictEqual(yield* editors, 2);
      command.abort();
      yield* waitFor(editors, (connected) => connected === 1);
    }).pipe(Effect.provide(TestServer), Effect.scoped)
  );
});
