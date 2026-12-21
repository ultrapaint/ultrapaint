import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import type { Settings } from "@ultrapaint/contracts/settings";
import {
  type FolderReference,
  REPOSITORY_CODE,
} from "@ultrapaint/contracts/sources";
import { Effect, FileSystem, Layer, Path } from "effect";
import { AppLog } from "./app-log.ts";
import { ServerConfig, type StorageTarget } from "./config.ts";
import { EventBus } from "./events.ts";
import { runCommand } from "./process.ts";
import { ProjectManager } from "./project.ts";
import { projectFileOf } from "./services/project-file.ts";
import { SettingsService } from "./services/settings.ts";
import { Storage } from "./services/storage.ts";
import { ProjectBriefing } from "./services/threads/briefing.ts";
import {
  newProjectId,
  opensHome,
  readableReferences,
} from "./services/your-layer.ts";
import { REAL_CLOCK_TIMEOUT_MS } from "./testing/each-test.ts";
import { makeFixture, makeRepository } from "./testing/harness.ts";
import { ProjectFixture, withProject } from "./testing/project.ts";

const PROJECT_ID_RE = /^p_[a-z0-9]{12}$/;

const tempDir = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
});

/** The settings of a project whose file is in `repo`, for a person whose folder is `userDir`. */
const settingsOf = (repo: string, userDir: string, home: string) => {
  const storage: StorageTarget = {
    configPath: `${repo}/ultrapaint.config.json`,
    mode: "file",
    stateDir: `${repo}/.ultrapaint`,
  };
  return SettingsService.layer.pipe(
    Layer.provideMerge(Storage.layer),
    Layer.provide(AppLog.layer),
    Layer.provide(EventBus.layer),
    Layer.provide(
      ServerConfig.layerTest({
        cwd: repo,
        machine: { home, path: process.env.PATH ?? "" },
        storage,
        userDir,
      })
    )
  );
};

const folder = (path: string, purpose = ""): FolderReference => ({
  enabled: true,
  path,
  purpose,
  storage: "folder",
});

const baseSettings = (repo: string): Settings => ({
  code: [REPOSITORY_CODE],
  designsDir: "designs",
  references: [],
  repoPath: repo,
});

/**
 * A project saved with one folder reference, by the person whose folder is `mine`: what the
 * service then holds, the settings file, and the person's layer file.
 */
const savedWithReference = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const repo = yield* makeRepository;
  const mine = yield* tempDir;
  const home = yield* tempDir;
  const moodboards = path.join(home, "moodboards");
  yield* fs.makeDirectory(moodboards);
  const reference = folder(moodboards, "Screens we like.");
  const saved = yield* Effect.scoped(
    Effect.gen(function* () {
      const service = yield* SettingsService;
      const result = yield* service.set({
        ...baseSettings(repo),
        references: [reference],
      });
      assert.deepStrictEqual(result.problems, []);
      return yield* service.get;
    }).pipe(Effect.provide(settingsOf(repo, mine, home)))
  );
  const id = saved?.id ?? "";
  return {
    configFile: path.join(repo, "ultrapaint.config.json"),
    home,
    id,
    layer: path.join(mine, "projects", id, "you.json"),
    reference,
    repo,
    saved,
  };
});

describe("references are the person's own (ADR 0028)", () => {
  it.effect(
    "keeps a folder reference in the person's layer under the project's id, never in the settings file",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { configFile, id, layer, reference, saved } =
          yield* savedWithReference;
        assert.deepStrictEqual(saved?.references, [reference]);
        assert.match(id, PROJECT_ID_RE);
        const file = JSON.parse(yield* fs.readFileString(configFile));
        assert.strictEqual(file.id, id);
        assert.notProperty(file, "references");
        assert.deepStrictEqual(
          JSON.parse(yield* fs.readFileString(layer)).references,
          [reference]
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "writes the person's layer for them alone to read",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { layer } = yield* savedWithReference;
        assert.strictEqual(
          Number((yield* fs.stat(layer)).mode) % 0o1000,
          0o600
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "gives a teammate opening the same file, with their own folder, none of the references",
    () =>
      Effect.gen(function* () {
        const { home, id, repo } = yield* savedWithReference;
        const theirs = yield* tempDir;
        const teammate = yield* Effect.scoped(
          Effect.flatMap(SettingsService, (service) => service.get).pipe(
            Effect.provide(settingsOf(repo, theirs, home))
          )
        );
        assert.strictEqual(teammate?.id, id);
        assert.deepStrictEqual(teammate?.references, []);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  /** The problems saving one reference meets, in a repository, for a person whose home is `home`. */
  const problemsOf = <E, R>(
    pick: (home: string, path: Path.Path) => Effect.Effect<string, E, R>
  ) =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const repo = yield* makeRepository;
      const userDir = yield* tempDir;
      const home = yield* tempDir;
      const chosen = yield* pick(home, path);
      const problems = yield* Effect.scoped(
        Effect.gen(function* () {
          const service = yield* SettingsService;
          return (yield* service.set({
            ...baseSettings(repo),
            references: [folder(chosen)],
          })).problems;
        }).pipe(Effect.provide(settingsOf(repo, userDir, home)))
      );
      return { chosen, problems };
    });

  it.effect(
    "refuses the home folder as a reference",
    () =>
      Effect.gen(function* () {
        const { chosen, problems } = yield* problemsOf((home) =>
          Effect.succeed(home)
        );
        assert.deepStrictEqual(problems, [
          `Reference folder would open your whole home folder: ${chosen}`,
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a folder around the home",
    () =>
      Effect.gen(function* () {
        const { chosen, problems } = yield* problemsOf((home, path) =>
          Effect.succeed(path.dirname(home))
        );
        assert.deepStrictEqual(problems, [
          `Reference folder would open your whole home folder: ${chosen}`,
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a link that leads to the home",
    () =>
      Effect.gen(function* () {
        const { chosen, problems } = yield* problemsOf((home, path) =>
          Effect.gen(function* () {
            const fs = yield* FileSystem.FileSystem;
            const elsewhere = yield* tempDir;
            const link = path.join(elsewhere, "everything");
            yield* fs.symlink(home, link);
            return link;
          })
        );
        assert.deepStrictEqual(problems, [
          `Reference folder would open your whole home folder: ${chosen}`,
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a relative folder",
    () =>
      Effect.gen(function* () {
        const { problems } = yield* problemsOf(() =>
          Effect.succeed("moodboards")
        );
        assert.deepStrictEqual(problems, [
          "Reference folder must be absolute: moodboards",
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a folder that is not there",
    () =>
      Effect.gen(function* () {
        const { chosen, problems } = yield* problemsOf((home, path) =>
          Effect.succeed(path.join(home, "missing"))
        );
        assert.deepStrictEqual(problems, [
          `Reference folder does not exist: ${chosen}`,
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );
});

describe("the code sources", () => {
  it.effect(
    "refuse an application with no package.json",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const userDir = yield* tempDir;
        const problems = yield* Effect.scoped(
          Effect.gen(function* () {
            const service = yield* SettingsService;
            return (yield* service.set({
              ...baseSettings(repo),
              code: [{ ...REPOSITORY_CODE, apps: ["designs", "ui"] }],
            })).problems;
          }).pipe(Effect.provide(settingsOf(repo, userDir, userDir)))
        );
        assert.deepStrictEqual(problems, [
          "Application has no package.json: ui",
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );
});

describe("a project of designs only", () => {
  it.effect("stays one through the setup when it names no stylesheet", () =>
    withProject()(
      Effect.gen(function* () {
        const project = yield* ProjectManager;
        const { settings } = yield* ProjectFixture;
        yield* project.set({ ...settings, code: [] });
        const setUp = yield* project.saveSetup({ designsDir: "designs" });
        assert.deepStrictEqual(setUp.problems, []);
        assert.deepStrictEqual((yield* (yield* SettingsService).get)?.code, []);
      })
    )
  );
});

describe("the references chats may read", () => {
  it.effect("are never the home, a folder around it, or the root", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const home = "/home/ada";
      assert.deepStrictEqual(
        ["/home/ada", "/home", "/", "/home/ada/brand"].map((place) =>
          opensHome(path, home, place)
        ),
        [true, true, true, false]
      );
    }).pipe(Effect.provide(NodeServices.layer))
  );

  it.effect(
    "are those turned on, at their resolved paths, none relative or opening the home",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        assert.deepStrictEqual(
          readableReferences(path, "/home/ada", [
            folder("/home/ada/brand/", "Logos."),
            { ...folder("/home/ada/old"), enabled: false },
            folder("/home"),
            folder("relative"),
          ]),
          [folder("/home/ada/brand", "Logos.")]
        );
      }).pipe(Effect.provide(NodeServices.layer))
  );
});

describe("each chat's briefing", () => {
  /** The briefing once the person has saved settings with these changed, as Settings does. */
  const briefingWith = (changes: (repo: string) => Partial<Settings>) =>
    Effect.gen(function* () {
      const { repo, settings } = yield* ProjectFixture;
      const saved = yield* (yield* ProjectManager).set({
        ...settings,
        ...changes(repo),
      });
      assert.deepStrictEqual(saved.problems, []);
      const briefing = yield* ProjectBriefing;
      return (yield* briefing.text("design", { tools: true })) ?? "";
    });

  it.effect(
    "names each reference that is on, with what it is for, and none that is off",
    () =>
      withProject()(
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const told = yield* briefingWith((root) => ({
            references: [
              folder(path.join(root, "ui"), " Logos. "),
              { ...folder(path.join(root, "designs")), enabled: false },
            ],
          }));
          const { repo } = yield* ProjectFixture;
          assert.include(
            told,
            `References the user gave for this project, to read when they help, never to change:\n- ${path.join(repo, "ui")}: Logos.`
          );
          assert.notInclude(told, `- ${path.join(repo, "designs")}`);
        })
      )
  );

  it.effect("names every application of a monorepo", () =>
    withProject({
      files: {
        "apps/site/package.json": "{}\n",
        "apps/web/package.json": "{}\n",
      },
    })(
      Effect.gen(function* () {
        const told = yield* briefingWith(() => ({
          code: [
            {
              ...REPOSITORY_CODE,
              apps: ["apps/web", "apps/site"],
              components: ["ui"],
            },
          ],
        }));
        assert.include(
          told,
          "- the repository: applications apps/web, apps/site; components in ui"
        );
      })
    )
  );

  it.effect("says a project without code has only its designs", () =>
    withProject()(
      Effect.gen(function* () {
        const told = yield* briefingWith(() => ({ code: [] }));
        assert.include(told, "This project has no code");
      })
    )
  );
});

describe("the project file's state", () => {
  const git = (repo: string, ...args: string[]) =>
    runCommand("git", args, { cwd: repo });

  /** A repository with a project file written in it, not yet added. */
  const withFile = Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const repo = yield* makeRepository;
    const file = path.join(repo, "ultrapaint.config.json");
    yield* fs.writeFileString(file, "{}\n");
    return { file, path, repo };
  });

  const committed = Effect.gen(function* () {
    const made = yield* withFile;
    yield* git(made.repo, "add", "ultrapaint.config.json");
    yield* git(made.repo, "commit", "-q", "-m", "project");
    return made;
  });

  // real processes: each test runs git, which takes seconds on a loaded machine (rule 7).
  it.effect(
    "is not committed in a repository that never committed it",
    () =>
      Effect.gen(function* () {
        const { file, path, repo } = yield* withFile;
        assert.deepStrictEqual(yield* projectFileOf(path, file), {
          path: file,
          repository: path.basename(repo),
          state: "untracked",
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "is committed once committed as it is",
    () =>
      Effect.gen(function* () {
        const { file, path } = yield* committed;
        assert.strictEqual(
          (yield* projectFileOf(path, file)).state,
          "committed"
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "is changed once changed since its commit",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { file, path } = yield* committed;
        yield* fs.writeFileString(file, '{ "designsDir": "designs" }\n');
        assert.strictEqual((yield* projectFileOf(path, file)).state, "changed");
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "is this computer's when git ignores it",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { path, repo } = yield* withFile;
        const ignored = path.join(repo, "local.config.json");
        yield* fs.writeFileString(path.join(repo, ".gitignore"), "local.*\n");
        yield* fs.writeFileString(ignored, "{}\n");
        assert.deepStrictEqual(yield* projectFileOf(path, ignored), {
          path: ignored,
          repository: path.basename(repo),
          state: "local",
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "is this computer's outside any repository",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const plain = yield* makeFixture({ git: false });
        const outside = path.join(plain, "ultrapaint.config.json");
        yield* fs.writeFileString(outside, "{}\n");
        assert.deepStrictEqual(yield* projectFileOf(path, outside), {
          path: outside,
          state: "local",
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect("is this computer's in a home of its own", () =>
    withProject({ storage: "managed" })(
      Effect.gen(function* () {
        const file = yield* (yield* ProjectManager).projectFile;
        assert.strictEqual(file?.state, "local");
      })
    )
  );

  it.effect("is not saved yet in a folder the first change saves into", () =>
    withProject({ storage: "saveOnChange" })(
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const { repo } = yield* ProjectFixture;
        assert.deepStrictEqual(yield* (yield* ProjectManager).projectFile, {
          path: path.join(repo, "ultrapaint.config.json"),
          state: "unsaved",
        });
      })
    )
  );

  it.effect("is none in a run that never saves", () =>
    withProject({ storage: "ephemeral" })(
      Effect.gen(function* () {
        assert.isNull(yield* (yield* ProjectManager).projectFile);
      })
    )
  );
});

describe("a project's id", () => {
  it.effect("is p_ and twelve letters and digits", () =>
    Effect.gen(function* () {
      for (let i = 0; i < 20; i += 1) {
        assert.match(yield* newProjectId, PROJECT_ID_RE);
      }
    })
  );
});
