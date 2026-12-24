import { NodeServices } from "@effect/platform-node";
import { assert, describe, it as plain } from "@effect/vitest";
import { Effect, FileSystem, Layer, Path } from "effect";
import { AppLog, redact } from "./app-log.ts";
import { ServerConfig } from "./config.ts";
import { EventBus } from "./events.ts";
import {
  hintOf,
  keychainKeeper,
  SECRET_TOOL,
  SecretStore,
} from "./services/secret-store.ts";
import { slowIt as it, SLOW_TEST_TIMEOUT_MS } from "./testing/slow-it.ts";

const TOKEN = "tk-0123456789-wxyz";

/** A key's id as the settings give it: project, reference, entry. */
const ID = "p_1/tickets/Authorization";

/**
 * A stand-in for `secret-tool`: it keeps each secret in a file beside it, named by its account,
 * and writes every command line it is given to `args.log`. A lookup of a key it has not kept exits
 * 1 and says nothing, as the real one does; with a `locked` file beside it, it cannot look.
 */
const FAKE_SECRET_TOOL = `#!/bin/sh
here="$(dirname "$0")"
mkdir -p "$here/kept"
echo "$@" >> "$here/args.log"
if [ -f "$here/locked" ]; then echo "Cannot unlock the keyring" >&2; exit 1; fi
case "$1" in
  store) cat > "$here/kept/$(echo "$6" | tr / _)" ;;
  lookup) f="$here/kept/$(echo "$5" | tr / _)"; [ -f "$f" ] || exit 1; cat "$f" ;;
  clear) rm -f "$here/kept/$(echo "$5" | tr / _)" ;;
esac
exit 0
`;

/** The store and the log over a test's own folder, started with `env`. */
const storeIn = (dir: string, env: Record<string, string> = {}) =>
  SecretStore.layer.pipe(
    Layer.provideMerge(AppLog.layer),
    Layer.provide(EventBus.layer),
    Layer.provideMerge(
      ServerConfig.layerTest({
        machine: { env, home: dir, path: process.env.PATH ?? "" },
        userDir: dir,
      })
    )
  );

const tempDir = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
});

/** A test's body run against a store over files in its own folder, started with `env`. */
const withStore =
  (env: Record<string, string> = {}) =>
  <A, E, R>(body: Effect.Effect<A, E, R>) =>
    body.pipe(
      Effect.provide(
        Layer.unwrap(Effect.map(tempDir, (dir) => storeIn(dir, env)))
      ),
      Effect.scoped,
      Effect.provide(NodeServices.layer)
    );

/** The fake `secret-tool` in a fresh folder, and the store over it. */
const fakeKeychain = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* tempDir;
  const tool = path.join(dir, "secret-tool");
  yield* fs.writeFileString(tool, FAKE_SECRET_TOOL);
  yield* fs.chmod(tool, 0o755);
  const store = yield* SecretStore.make(
    yield* keychainKeeper(tool, SECRET_TOOL, dir)
  );
  return { dir, store };
});

const withKeychain = <A, E, R>(body: Effect.Effect<A, E, R>) =>
  body.pipe(
    Effect.scoped,
    Effect.provide(
      AppLog.layer.pipe(
        Layer.provide(EventBus.layer),
        Layer.provideMerge(ServerConfig.layerTest()),
        Layer.provideMerge(NodeServices.layer)
      )
    )
  );

describe("the person's keys in the keychain (ADR 0028)", () => {
  it.effect(
    "keeps a key and reads it back",
    () =>
      withKeychain(
        Effect.gen(function* () {
          const { store } = yield* fakeKeychain;
          yield* store.put(ID, TOKEN);
          assert.strictEqual(
            yield* store.resolve({ from: "store", id: ID }),
            TOKEN
          );
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "gives the tool a key on its standard input, never in a command line",
    () =>
      withKeychain(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const { dir, store } = yield* fakeKeychain;
          yield* store.put(ID, TOKEN);
          assert.notInclude(
            yield* fs.readFileString(path.join(dir, "args.log")),
            TOKEN
          );
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "shows the editor that a key is kept and its last characters, and nothing once it is forgotten",
    () =>
      withKeychain(
        Effect.gen(function* () {
          const { store } = yield* fakeKeychain;
          yield* store.put(ID, TOKEN);
          assert.deepStrictEqual(yield* store.told(ID), {
            hint: "wxyz",
            set: true,
          });
          yield* store.remove(ID);
          assert.deepStrictEqual(yield* store.told(ID), { set: false });
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "says why a keychain that cannot look has no key, rather than that none is kept",
    () =>
      withKeychain(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const { dir, store } = yield* fakeKeychain;
          yield* fs.writeFileString(path.join(dir, "locked"), "");
          const failed = yield* Effect.flip(
            store.resolve({ from: "store", id: ID })
          );
          assert.strictEqual(
            failed.message,
            "the keychain could not look: Cannot unlock the keyring"
          );
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "refuses a key of more than one line, which the tool would read as several",
    () =>
      withKeychain(
        Effect.gen(function* () {
          const { store } = yield* fakeKeychain;
          const refused = yield* Effect.flip(
            store.put(ID, `${TOKEN}\nadd-generic-password -s other`)
          );
          assert.strictEqual(refused.message, "A key is one line");
          assert.deepStrictEqual(yield* store.told(ID), { set: false });
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );
});

describe("the person's keys outside the store (ADR 0028)", () => {
  it.effect(
    "reads a key from the environment the editor was started in",
    () =>
      withStore({ TICKETS_TOKEN: TOKEN })(
        Effect.gen(function* () {
          const store = yield* SecretStore;
          assert.strictEqual(
            yield* store.resolve({ from: "env", name: "TICKETS_TOKEN" }),
            TOKEN
          );
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "says which variable is missing",
    () =>
      withStore()(
        Effect.gen(function* () {
          const store = yield* SecretStore;
          const missing = yield* Effect.flip(
            store.resolve({ from: "env", name: "WIKI_TOKEN" })
          );
          assert.strictEqual(missing.message, "WIKI_TOKEN is not set");
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "reads a key from what a command prints",
    () =>
      withStore()(
        Effect.gen(function* () {
          const store = yield* SecretStore;
          assert.strictEqual(
            yield* store.resolve({
              command: ["printf", TOKEN],
              from: "command",
            }),
            TOKEN
          );
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "runs a key's command in the environment the editor was started in, and only that",
    () =>
      withStore({ TICKETS_TOKEN: TOKEN })(
        Effect.gen(function* () {
          const store = yield* SecretStore;
          assert.strictEqual(
            yield* store.resolve({
              command: [
                "sh",
                "-c",
                'printf "%s|%s" "$TICKETS_TOKEN" "$(printenv HOME || echo unset)"',
              ],
              from: "command",
            }),
            `${TOKEN}|unset`
          );
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "says what a command that failed wrote",
    () =>
      withStore()(
        Effect.gen(function* () {
          const store = yield* SecretStore;
          const failed = yield* Effect.flip(
            store.resolve({
              command: ["sh", "-c", "echo signed out >&2; exit 3"],
              from: "command",
            })
          );
          assert.strictEqual(
            failed.message,
            "sh -c echo signed out >&2; exit 3 failed: signed out"
          );
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "says a command printed nothing",
    () =>
      withStore()(
        Effect.gen(function* () {
          const store = yield* SecretStore;
          const silent = yield* Effect.flip(
            store.resolve({ command: ["true"], from: "command" })
          );
          assert.strictEqual(silent.message, "true printed nothing");
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "says a key it never kept is missing",
    () =>
      withStore()(
        Effect.gen(function* () {
          const store = yield* SecretStore;
          const missing = yield* Effect.flip(
            store.resolve({ from: "store", id: "p_1/wiki/Authorization" })
          );
          assert.strictEqual(missing.message, "no key of yours is kept for it");
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );
});

describe("what the log and the editor are shown of a key (ADR 0028)", () => {
  it.effect(
    "never logs a key it read",
    () =>
      withStore({ TICKETS_TOKEN: TOKEN })(
        Effect.gen(function* () {
          const store = yield* SecretStore;
          const log = yield* AppLog;
          yield* store.resolve({ from: "env", name: "TICKETS_TOKEN" });
          yield* log.log("agent", "info", `the server answered ${TOKEN}`);
          const [line] = yield* log.recent(1);
          assert.strictEqual(line?.text, "the server answered [redacted]");
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  it.effect(
    "never logs a key it was given, nor its token written alone",
    () =>
      withStore()(
        Effect.gen(function* () {
          const store = yield* SecretStore;
          const log = yield* AppLog;
          yield* store.put(ID, `Bearer ${TOKEN}`);
          yield* log.log("agent", "info", `token ${TOKEN} refused`);
          const [line] = yield* log.recent(1);
          assert.strictEqual(line?.text, "token [redacted] refused");
        })
      ),
    SLOW_TEST_TIMEOUT_MS
  );

  plain(
    "hints a key by its token's last characters, and a short token not at all",
    () => {
      assert.strictEqual(hintOf(`Bearer ${TOKEN}`), "wxyz");
      assert.strictEqual(hintOf("Bearer tk-12345"), undefined);
    }
  );

  plain(
    "hides an authorization header, a credential in a query, and every key it was told",
    () => {
      assert.strictEqual(
        redact('{"Authorization": "Bearer abc.def"}', []),
        '{"Authorization": "[redacted]"}'
      );
      assert.strictEqual(
        redact("GET /v1?api_key=abc123&page=2", []),
        "GET /v1?api_key=[redacted]&page=2"
      );
      assert.strictEqual(
        redact(`sent ${TOKEN} twice: ${TOKEN}`, [TOKEN]),
        "sent [redacted] twice: [redacted]"
      );
    }
  );
});
