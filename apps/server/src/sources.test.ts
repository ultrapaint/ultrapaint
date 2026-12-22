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
import { ReferenceCopies } from "./services/reference-copies.ts";
import { SecretStore } from "./services/secret-store.ts";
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
    Layer.provideMerge(ReferenceCopies.layer),
    Layer.provideMerge(SecretStore.layer),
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

describe("code sources outside the repository", () => {
  const API_REMOTE = "git@example.com:acme/api.git";

  /** A project saved with a shared code source, cloned in `clone`, and a folder of the person's. */
  const savedWithOtherCode = Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const repo = yield* makeRepository;
    const mine = yield* tempDir;
    const home = yield* tempDir;
    const clone = path.join(home, "api");
    const notes = path.join(home, "notes");
    yield* fs.makeDirectory(clone);
    yield* fs.makeDirectory(notes);
    const api = {
      ...REPOSITORY_CODE,
      folder: clone,
      name: "api",
      remote: API_REMOTE,
    };
    const own = { ...REPOSITORY_CODE, folder: notes, name: "notes" };
    const saved = yield* Effect.scoped(
      Effect.gen(function* () {
        const service = yield* SettingsService;
        const result = yield* service.set({
          ...baseSettings(repo),
          code: [REPOSITORY_CODE, api, own],
        });
        assert.deepStrictEqual(result.problems, []);
        return yield* service.get;
      }).pipe(Effect.provide(settingsOf(repo, mine, home)))
    );
    const id = saved?.id ?? "";
    return {
      api,
      configFile: path.join(repo, "ultrapaint.config.json"),
      home,
      layer: path.join(mine, "projects", id, "you.json"),
      mine,
      own,
      repo,
      saved,
    };
  });

  it.effect(
    "keep a shared one's remote in the settings file, and its clone and the person's own in their layer",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { api, configFile, layer, own, saved } =
          yield* savedWithOtherCode;
        assert.deepStrictEqual(saved?.code, [REPOSITORY_CODE, api, own]);
        const file = JSON.parse(yield* fs.readFileString(configFile));
        assert.deepStrictEqual(file.code, [
          REPOSITORY_CODE,
          { ...REPOSITORY_CODE, name: "api", remote: API_REMOTE },
        ]);
        const yours = JSON.parse(yield* fs.readFileString(layer));
        assert.deepStrictEqual(yours.clones, { [API_REMOTE]: api.folder });
        assert.deepStrictEqual(yours.code, [own]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "are not on this computer for a teammate without the clone, and the person's own are not theirs",
    () =>
      Effect.gen(function* () {
        const { home, repo } = yield* savedWithOtherCode;
        const teammate = yield* tempDir;
        const read = yield* Effect.scoped(
          Effect.map(SettingsService, (service) => service.get).pipe(
            Effect.flatten,
            Effect.provide(settingsOf(repo, teammate, home))
          )
        );
        assert.deepStrictEqual(read?.code, [
          REPOSITORY_CODE,
          { ...REPOSITORY_CODE, name: "api", remote: API_REMOTE },
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "is not on this computer again once its clone is removed",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { api, home, mine, own, repo } = yield* savedWithOtherCode;
        yield* fs.remove(api.folder, { recursive: true });
        const read = yield* Effect.scoped(
          Effect.map(SettingsService, (service) => service.get).pipe(
            Effect.flatten,
            Effect.provide(settingsOf(repo, mine, home))
          )
        );
        assert.deepStrictEqual(read?.code, [
          REPOSITORY_CODE,
          { ...REPOSITORY_CODE, name: "api", remote: API_REMOTE },
          own,
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuse a folder that holds the repository",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const repo = yield* makeRepository;
        const userDir = yield* tempDir;
        const around = path.dirname(repo);
        const problems = yield* Effect.scoped(
          Effect.gen(function* () {
            const service = yield* SettingsService;
            return (yield* service.set({
              ...baseSettings(repo),
              code: [
                REPOSITORY_CODE,
                { ...REPOSITORY_CODE, folder: around, name: "code" },
              ],
            })).problems;
          }).pipe(Effect.provide(settingsOf(repo, userDir, userDir)))
        );
        assert.deepStrictEqual(problems, [
          `Code folder holds the project’s repository or is in it: ${around}`,
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuse two of one name, a name links cannot carry and a folder that is not absolute",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const userDir = yield* tempDir;
        const problems = yield* Effect.scoped(
          Effect.gen(function* () {
            const service = yield* SettingsService;
            return (yield* service.set({
              ...baseSettings(repo),
              code: [
                {
                  ...REPOSITORY_CODE,
                  name: "api",
                  remote: "https://example.com/a/api.git",
                },
                {
                  ...REPOSITORY_CODE,
                  name: "api",
                  remote: "https://example.com/b/api.git",
                },
                {
                  ...REPOSITORY_CODE,
                  name: "my notes",
                  remote: "https://example.com/notes.git",
                },
                { ...REPOSITORY_CODE, folder: "relative", name: "notes" },
              ],
            })).problems;
          }).pipe(Effect.provide(settingsOf(repo, userDir, userDir)))
        );
        assert.sameMembers(
          [...problems],
          [
            'Code source name must be letters, digits, ".", "_" or "-": my notes',
            "Code folder must be an absolute path: relative",
            "Two code sources are named api",
          ]
        );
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

  it.effect(
    "names each code source outside the repository at its folder, or as not on this computer",
    () =>
      withProject()(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const elsewhere = yield* tempDir;
          const api = path.join(elsewhere, "api");
          yield* fs.makeDirectory(path.join(api, "web"), { recursive: true });
          yield* fs.writeFileString(
            path.join(api, "web", "package.json"),
            "{}\n"
          );
          const told = yield* briefingWith(() => ({
            code: [
              REPOSITORY_CODE,
              {
                ...REPOSITORY_CODE,
                apps: ["web"],
                folder: api,
                name: "api",
                remote: "git@example.com:acme/api.git",
              },
              {
                ...REPOSITORY_CODE,
                name: "billing",
                remote: "git@example.com:acme/billing.git",
              },
            ],
          }));
          assert.include(
            told,
            `The project's code in folders of its own, to read and change like the repository:\n- api, in ${api}: the application ${api}/web\n- billing: not on this computer, so out of reach`
          );
          assert.include(told, "the code in folders of its own aside");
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
