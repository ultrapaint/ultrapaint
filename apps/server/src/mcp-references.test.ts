import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import type { Settings } from "@ultrapaint/contracts/settings";
import {
  type McpReference,
  REPOSITORY_CODE,
  type SecretEntry,
} from "@ultrapaint/contracts/sources";
import { Effect, FileSystem, Layer, Path } from "effect";
import { AppLog } from "./app-log.ts";
import { ServerConfig, type StorageTarget } from "./config.ts";
import { EventBus } from "./events.ts";
import { runCommand } from "./process.ts";
import { ReferenceCopies } from "./services/reference-copies.ts";
import { COMMITTED_KEY } from "./services/reference-secrets.ts";
import { SecretStore } from "./services/secret-store.ts";
import { SettingsService } from "./services/settings.ts";
import { Storage } from "./services/storage.ts";
import { REAL_CLOCK_TIMEOUT_MS } from "./testing/each-test.ts";
import { makeRepository } from "./testing/harness.ts";

const TOKEN = "Bearer tk-0123456789-wxyz";

const tempDir = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
});

const NOT_ULTRAPAINT_RE = /not ultrapaint/;

/** The settings of the project whose file is in `repo`, for the person whose folder is `userDir`. */
const settingsOf = (repo: string, userDir: string) => {
  const storage: StorageTarget = {
    configPath: `${repo}/ultrapaint.config.json`,
    mode: "file",
    stateDir: `${repo}/.ultrapaint`,
  };
  return SettingsService.layer.pipe(
    Layer.provideMerge(ReferenceCopies.layer),
    Layer.provideMerge(SecretStore.layer),
    Layer.provideMerge(Storage.layer),
    Layer.provideMerge(AppLog.layer),
    Layer.provide(EventBus.layer),
    Layer.provide(
      ServerConfig.layerTest({
        cwd: repo,
        machine: { env: { TICKETS_TOKEN: "from-the-env" }, home: userDir },
        storage,
        userDir,
      })
    )
  );
};

const tickets = (
  shared: boolean,
  secrets: readonly SecretEntry[] = [{ name: "Authorization", value: TOKEN }]
): McpReference => ({
  enabled: true,
  name: "tickets",
  purpose: "Read the ticket a screen comes from.",
  secrets,
  shared,
  storage: "mcp",
  url: "https://mcp.tickets.example/v1",
});

const withServers = (
  repo: string,
  references: readonly McpReference[]
): Settings => ({
  code: [REPOSITORY_CODE],
  designsDir: "designs",
  references,
  repoPath: repo,
});

/** What `settings` hold of a server's one key, as the editor is told it. */
const keyOf = (settings: Settings | null) => {
  const server = settings?.references[0];
  return server?.storage === "mcp" ? server.secrets?.[0] : undefined;
};

/** The problems the settings service finds in `references`, saving nothing. */
const problemsOf = (references: readonly McpReference[]) =>
  Effect.gen(function* () {
    const repo = yield* makeRepository;
    const mine = yield* tempDir;
    const result = yield* Effect.scoped(
      Effect.flatMap(SettingsService, (service) =>
        service.validate(withServers(repo, references))
      ).pipe(Effect.provide(settingsOf(repo, mine)))
    );
    return result.problems;
  });

/** The project file `repo` holds, written as `references` and committed. */
const committedConfig = (repo: string, references: readonly unknown[]) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    yield* fs.writeFileString(
      `${repo}/ultrapaint.config.json`,
      JSON.stringify({
        designsDir: "designs",
        id: "p_pastedkey001",
        references,
      })
    );
    const git = (...args: string[]) => runCommand("git", args, { cwd: repo });
    yield* git("add", "ultrapaint.config.json");
    yield* git("commit", "-q", "-m", "config");
  });

/** What the person whose folder is `userDir` is told of the project whose file is in `repo`. */
const readBy = (repo: string, userDir: string) =>
  Effect.scoped(
    Effect.flatMap(SettingsService, (service) => service.get).pipe(
      Effect.provide(settingsOf(repo, userDir))
    )
  );

/** Every file under `dir`, read. */
const filesUnder = (
  dir: string
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const names = yield* fs
      .readDirectory(dir, { recursive: true })
      .pipe(Effect.orElseSucceed(() => [] as string[]));
    const texts = yield* Effect.forEach(names, (name) =>
      fs
        .readFileString(path.join(dir, name))
        .pipe(Effect.orElseSucceed(() => ""))
    );
    return texts.join("\n");
  });

describe("MCP servers as references (ADR 0028)", () => {
  it.effect(
    "keeps a server's key in the person's store, and tells the editor only that it is there",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const told = yield* Effect.scoped(
          Effect.gen(function* () {
            const service = yield* SettingsService;
            const result = yield* service.set(
              withServers(repo, [tickets(false)])
            );
            assert.deepStrictEqual(result.problems, []);
            return yield* service.get;
          }).pipe(Effect.provide(settingsOf(repo, mine)))
        );
        const key = keyOf(told);
        assert.strictEqual(key?.set, true);
        assert.strictEqual(key?.hint, "wxyz");
        assert.notProperty(key, "value");
        // Neither the project nor the person's layer holds it: only the store does.
        assert.notInclude(yield* filesUnder(repo), "tk-0123456789");
        assert.notInclude(
          yield* filesUnder(`${mine}/projects`),
          "tk-0123456789"
        );
        assert.include(yield* filesUnder(`${mine}/secrets`), TOKEN);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "writes the key for the person alone to read, in a folder only they open",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        yield* Effect.scoped(
          Effect.flatMap(SettingsService, (service) =>
            service.set(withServers(repo, [tickets(false)]))
          ).pipe(Effect.provide(settingsOf(repo, mine)))
        );
        const dir = `${mine}/secrets`;
        assert.strictEqual(Number((yield* fs.stat(dir)).mode) % 0o1000, 0o700);
        const [file] = yield* fs.readDirectory(dir);
        assert.strictEqual(
          Number((yield* fs.stat(`${dir}/${file}`)).mode) % 0o1000,
          0o600
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "shares a server with the project and leaves each teammate to add their own key",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const theirs = yield* tempDir;
        yield* Effect.scoped(
          Effect.flatMap(SettingsService, (service) =>
            service.set(withServers(repo, [tickets(true)]))
          ).pipe(Effect.provide(settingsOf(repo, mine)))
        );
        const file = JSON.parse(
          yield* fs.readFileString(`${repo}/ultrapaint.config.json`)
        );
        assert.strictEqual(file.references[0].url, tickets(true).url);
        assert.notInclude(JSON.stringify(file), "tk-0123456789");
        const teammate = yield* Effect.scoped(
          Effect.flatMap(SettingsService, (service) => service.get).pipe(
            Effect.provide(settingsOf(repo, theirs))
          )
        );
        assert.strictEqual(teammate?.references[0]?.enabled, true);
        assert.deepInclude(keyOf(teammate), {
          name: "Authorization",
          set: false,
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "moves a key pasted into the settings file to the person's store on the next read",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const configFile = `${repo}/ultrapaint.config.json`;
        const { enabled: _, shared: __, ...pasted } = tickets(true);
        yield* fs.writeFileString(
          configFile,
          JSON.stringify({
            designsDir: "designs",
            id: "p_pastedkey001",
            references: [pasted],
          })
        );
        const told = yield* Effect.scoped(
          Effect.flatMap(SettingsService, (service) => service.get).pipe(
            Effect.provide(settingsOf(repo, mine))
          )
        );
        assert.strictEqual(keyOf(told)?.set, true);
        const file = yield* fs.readFileString(configFile);
        assert.notInclude(file, "tk-0123456789");
        assert.deepStrictEqual(JSON.parse(file).references[0].secrets, [
          {
            name: "Authorization",
            secret: {
              from: "store",
              id: "p_pastedkey001/tickets/Authorization",
            },
          },
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "says a key read from the environment is there when its variable is set",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const told = yield* Effect.scoped(
          Effect.gen(function* () {
            const service = yield* SettingsService;
            yield* service.set(
              withServers(repo, [
                tickets(false, [
                  {
                    name: "Authorization",
                    secret: { from: "env", name: "TICKETS_TOKEN" },
                  },
                ]),
              ])
            );
            return yield* service.get;
          }).pipe(Effect.provide(settingsOf(repo, mine)))
        );
        assert.strictEqual(keyOf(told)?.set, true);
        assert.notProperty(keyOf(told), "problem");
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "says which variable is not set where the editor was started",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const told = yield* Effect.scoped(
          Effect.gen(function* () {
            const service = yield* SettingsService;
            yield* service.set(
              withServers(repo, [
                tickets(false, [
                  {
                    name: "Authorization",
                    secret: { from: "env", name: "WIKI_TOKEN" },
                  },
                ]),
              ])
            );
            return yield* service.get;
          }).pipe(Effect.provide(settingsOf(repo, mine)))
        );
        assert.deepInclude(keyOf(told), {
          problem: "WIKI_TOKEN is not set where Ultrapaint was started",
          set: false,
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "leaves a key committed with the settings file where it is, unused, and says to change it",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const { enabled: _, shared: __, ...pasted } = tickets(true);
        yield* committedConfig(repo, [pasted]);
        const before = yield* fs.readFileString(
          `${repo}/ultrapaint.config.json`
        );
        const told = yield* readBy(repo, mine);
        assert.deepStrictEqual(keyOf(told), {
          name: "Authorization",
          problem: COMMITTED_KEY,
          set: false,
        });
        assert.strictEqual(
          yield* fs.readFileString(`${repo}/ultrapaint.config.json`),
          before
        );
        assert.notInclude(
          yield* filesUnder(`${mine}/secrets`),
          "tk-0123456789"
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "does not read a teammate's key from a variable a shared server names",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const {
          enabled: _,
          shared: __,
          ...shared
        } = tickets(true, [
          {
            name: "Authorization",
            secret: { from: "env", name: "TICKETS_TOKEN" },
          },
        ]);
        yield* committedConfig(repo, [shared]);
        assert.deepInclude(keyOf(yield* readBy(repo, mine)), {
          name: "Authorization",
          set: false,
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "does not read a key a shared server names in another project's store",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const {
          enabled: _,
          shared: __,
          ...shared
        } = tickets(true, [
          {
            name: "Authorization",
            secret: { from: "store", id: "p_another/bank/Authorization" },
          },
        ]);
        yield* committedConfig(repo, [shared]);
        yield* Effect.scoped(
          Effect.flatMap(SecretStore, (store) =>
            store.put("p_another/bank/Authorization", TOKEN)
          ).pipe(Effect.provide(settingsOf(repo, mine)))
        );
        assert.deepInclude(keyOf(yield* readBy(repo, mine)), {
          name: "Authorization",
          set: false,
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a shared server that would read everyone's key from a variable or a command",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const result = yield* Effect.scoped(
          Effect.flatMap(SettingsService, (service) =>
            service.set(
              withServers(repo, [
                tickets(true, [
                  {
                    name: "Authorization",
                    secret: {
                      command: ["gh", "auth", "token"],
                      from: "command",
                    },
                  },
                ]),
              ])
            )
          ).pipe(Effect.provide(settingsOf(repo, mine)))
        );
        assert.isFalse(result.ok);
        assert.deepStrictEqual(result.problems, [
          "MCP server tickets is shared: each person keeps their own Authorization",
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect("refuses a server named as the editor's own", () =>
    Effect.gen(function* () {
      const problems = yield* problemsOf([
        { ...tickets(false, []), name: "ultrapaint" },
      ]);
      assert.strictEqual(problems.length, 1);
      assert.match(problems[0] ?? "", NOT_ULTRAPAINT_RE);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("refuses a server with no address or command", () =>
    Effect.gen(function* () {
      const { url: _, ...nowhere } = tickets(false, []);
      assert.deepStrictEqual(yield* problemsOf([nowhere]), [
        "MCP server tickets needs an address or a command",
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("refuses two servers of one name", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* problemsOf([tickets(false, []), tickets(false, [])]),
        ["Two references are named tickets"]
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("refuses a key sent over plain http to another computer", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* problemsOf([
          { ...tickets(false), url: "http://mcp.tickets.example/v1" },
        ]),
        [
          "MCP server tickets would send your key in the clear: its address on another computer must start with https://",
        ]
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("takes a key sent over plain http to this computer", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* problemsOf([
          { ...tickets(false), url: "http://127.0.0.1:8123/mcp" },
          { ...tickets(false), name: "wiki", url: "http://[::1]:8123/mcp" },
        ]),
        []
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect(
    "forgets a key once its server is removed",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        yield* Effect.scoped(
          Effect.gen(function* () {
            const service = yield* SettingsService;
            yield* service.set(withServers(repo, [tickets(false)]));
            yield* service.set(withServers(repo, []));
          }).pipe(Effect.provide(settingsOf(repo, mine)))
        );
        assert.notInclude(yield* filesUnder(`${mine}/secrets`), TOKEN);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );
});
