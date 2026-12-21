import { assert, describe, it } from "@effect/vitest";
import { CONFIG_FILE_NAME } from "@ultrapaint/contracts/settings";
import {
  type DesignsPlace,
  type FolderReference,
  REPOSITORY_CODE,
} from "@ultrapaint/contracts/sources";
import { Effect, FileSystem, Path, type Scope } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import { OpenProject, ProjectManager } from "./project.ts";
import { History } from "./services/history.ts";
import { resolveStorage } from "./storage-resolve.ts";
import { REAL_CLOCK_TIMEOUT_MS } from "./testing/each-test.ts";
import { makeRepository } from "./testing/harness.ts";
import { ProjectFixture, withProject } from "./testing/project.ts";

const HOME_FILE = "home.page.json";
const HOLDS_FILES = /holds files already/;
const ANOTHER_PROJECT = /Ultrapaint project already/;
const OWN_FOLDER = /folder of their own/;
const FULL_PATH = /full path/;

const tempDir = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
});

const folderAt = (path: string): DesignsPlace => ({ kind: "folder", path });

/** The history's points as the open project lists them. */
const points = Effect.flatMap(OpenProject, (project) =>
  project.use(
    Effect.map(
      Effect.flatMap(History, (history) => history.get),
      (list) => list.points
    )
  )
);

const settingsFile = (file: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) =>
    Effect.map(fs.readFileString(file), (text) => JSON.parse(text))
  );

// real processes: a move asks git which repository the folder is in (rule 7).
describe("Move… for the designs (ADR 0028)", () => {
  it.effect(
    "plans a folder outside a repository to hold the settings file and the designs",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const { repo } = yield* ProjectFixture;
          const project = yield* ProjectManager;
          const target = path.join(yield* tempDir, "storefront");

          const plan = yield* project.planMove(folderAt(target));
          assert.deepStrictEqual(plan, {
            configPath: path.join(target, CONFIG_FILE_NAME),
            designs: 1,
            designsPath: path.join(target, "designs"),
            dropsCode: true,
            from: path.join(repo, "designs"),
          });
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "moves them there with a settings file that names them and no code",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const { repo } = yield* ProjectFixture;
          const project = yield* ProjectManager;
          const target = path.join(yield* tempDir, "storefront");

          const moved = yield* project.moveDesigns(folderAt(target));
          assert.deepStrictEqual(moved, {
            configPath: path.join(target, CONFIG_FILE_NAME),
            designsPath: path.join(target, "designs"),
            folder: target,
            previousFolder: repo,
          });
          assert.isTrue(
            yield* fs.exists(path.join(target, "designs", HOME_FILE))
          );
          const file = yield* settingsFile(moved.configPath);
          assert.deepStrictEqual(
            { code: file.code, designsDir: file.designsDir },
            { code: [], designsDir: "designs" }
          );
          assert.strictEqual((yield* project.info).settings?.repoPath, target);
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "keeps the code sources outside the repository it leaves",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const { settings } = yield* ProjectFixture;
          const project = yield* ProjectManager;
          const api = {
            ...REPOSITORY_CODE,
            name: "api",
            remote: "git@example.com:acme/api.git",
          };
          const saved = yield* project.set({
            ...settings,
            code: [...settings.code, api],
          });
          assert.deepStrictEqual(saved.problems, []);
          const target = path.join(yield* tempDir, "storefront");

          const moved = yield* project.moveDesigns(folderAt(target));
          assert.deepStrictEqual((yield* settingsFile(moved.configPath)).code, [
            api,
          ]);
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "keeps the old designs until the person removes them, and removes the old settings file",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const { repo } = yield* ProjectFixture;
          const project = yield* ProjectManager;

          yield* project.moveDesigns(
            folderAt(path.join(yield* tempDir, "storefront"))
          );
          assert.deepStrictEqual(
            [
              yield* fs.exists(path.join(repo, "designs", HOME_FILE)),
              yield* fs.exists(path.join(repo, CONFIG_FILE_NAME)),
            ],
            [true, false]
          );
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "keeps the history's points through a move",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const project = yield* ProjectManager;
          const before = yield* points;

          yield* project.moveDesigns(
            folderAt(path.join(yield* tempDir, "storefront"))
          );
          assert.includeDeepMembers(
            (yield* points).map((p) => p.id),
            before.map((p) => p.id)
          );
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "finds the project from inside the designs at their new place, as a restarted server does",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const { home } = yield* ProjectFixture;
          const project = yield* ProjectManager;

          const moved = yield* project.moveDesigns(
            folderAt(path.join(yield* tempDir, "storefront"))
          );
          const found = yield* resolveStorage({
            config: undefined,
            cwd: path.join(moved.designsPath, "vibe"),
            ephemeral: false,
            home: undefined,
            userDir: home,
            userHome: home,
          });
          assert.strictEqual(
            found.storage.mode === "file"
              ? found.storage.configPath
              : undefined,
            moved.configPath
          );
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "says only this computer has the project once its designs left for a plain folder",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const project = yield* ProjectManager;
          yield* project.moveDesigns(
            folderAt(path.join(yield* tempDir, "storefront"))
          );
          assert.strictEqual((yield* project.projectFile)?.state, "local");
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "keeps the person's references through a move",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const project = yield* ProjectManager;
          const { settings } = yield* project.info;
          assert.isDefined(settings);
          const reference: FolderReference = {
            enabled: true,
            path: yield* tempDir,
            purpose: "Screens we like.",
            storage: "folder",
          };
          yield* project.set({ ...settings, references: [reference] });

          yield* project.moveDesigns(
            folderAt(path.join(yield* tempDir, "storefront"))
          );
          assert.deepStrictEqual((yield* project.info).settings?.references, [
            reference,
          ]);
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "moves them within the project's folder, keeping its settings file and its code",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const { repo } = yield* ProjectFixture;
          const project = yield* ProjectManager;
          const code = (yield* project.info).settings?.code;

          const moved = yield* project.moveDesigns(
            folderAt(path.join(repo, "design", "work"))
          );
          assert.strictEqual(
            moved.configPath,
            path.join(repo, CONFIG_FILE_NAME)
          );
          const file = yield* settingsFile(moved.configPath);
          assert.deepStrictEqual(
            { code: file.code, designsDir: file.designsDir },
            { code, designsDir: "design/work" }
          );
          assert.isTrue(
            yield* fs.exists(path.join(repo, "design", "work", HOME_FILE))
          );
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "moves them into another repository's folder, the settings file at its root",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const project = yield* ProjectManager;
          const storefront = yield* makeRepository;
          const target = path.join(storefront, "design", "work");

          const plan = yield* project.planMove(folderAt(target));
          assert.deepStrictEqual(
            {
              configPath: plan.configPath,
              designsPath: plan.designsPath,
              repository: plan.repository,
            },
            {
              configPath: path.join(storefront, CONFIG_FILE_NAME),
              designsPath: target,
              repository: path.basename(storefront),
            }
          );
          yield* project.moveDesigns(folderAt(target));
          assert.isTrue(yield* fs.exists(path.join(target, HOME_FILE)));
          assert.strictEqual(
            (yield* settingsFile(plan.configPath)).designsDir,
            "design/work"
          );
          assert.strictEqual((yield* project.projectFile)?.state, "untracked");
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "renames the history's files to the designs' new paths",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const project = yield* ProjectManager;
          const before = yield* points;
          const storefront = yield* makeRepository;

          yield* project.moveDesigns(
            folderAt(path.join(storefront, "design", "work"))
          );
          const start = (yield* points).find((p) => p.id === before[0]?.id);
          assert.deepStrictEqual(
            {
              moved: start?.files.includes(`design/work/${HOME_FILE}`),
              old: start?.files.includes(`designs/${HOME_FILE}`),
            },
            { moved: true, old: false }
          );
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "keeps them in the person's own folder, under the project's id",
    () =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const { home } = yield* ProjectFixture;
          const project = yield* ProjectManager;
          const moved = yield* project.moveDesigns({ kind: "yours" });
          const id = (yield* project.info).settings?.id ?? "";
          const folder = path.join(home, "projects", id);
          assert.strictEqual(moved.folder, folder);
          assert.isTrue(
            yield* fs.exists(path.join(folder, "designs", HOME_FILE))
          );
          assert.isTrue(yield* fs.exists(path.join(folder, CONFIG_FILE_NAME)));
        })
      ),
    REAL_CLOCK_TIMEOUT_MS
  );

  describe("refuses, and leaves every file where it was,", () => {
    const refused = (
      arrange: (dirs: {
        readonly repo: string;
        readonly target: string;
      }) => Effect.Effect<
        string,
        never,
        | ChildProcessSpawner.ChildProcessSpawner
        | FileSystem.FileSystem
        | Path.Path
        | Scope.Scope
      >,
      problem: RegExp
    ) =>
      withProject({ storage: "file" })(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const { repo } = yield* ProjectFixture;
          const project = yield* ProjectManager;
          const target = path.join(yield* tempDir, "target");
          const place = folderAt(yield* arrange({ repo, target }));
          const plan = yield* project.planMove(place);
          assert.match(plan.problem ?? "", problem);
          const error = yield* Effect.flip(project.moveDesigns(place));
          assert.strictEqual(error._tag, "Conflict");
          assert.isTrue(yield* fs.exists(path.join(repo, CONFIG_FILE_NAME)));
          assert.strictEqual((yield* project.info).settings?.repoPath, repo);
        })
      );

    it.effect(
      "for a folder that holds files",
      () =>
        refused(
          ({ target }) =>
            Effect.gen(function* () {
              const fs = yield* FileSystem.FileSystem;
              const path = yield* Path.Path;
              yield* Effect.orDie(
                fs.makeDirectory(path.join(target, "designs"), {
                  recursive: true,
                })
              );
              yield* Effect.orDie(
                fs.writeFileString(
                  path.join(target, "designs", "notes.txt"),
                  "mine"
                )
              );
              return target;
            }),
          HOLDS_FILES
        ),
      REAL_CLOCK_TIMEOUT_MS
    );

    it.effect(
      "for a folder with another project in it",
      () =>
        refused(
          ({ target }) =>
            Effect.gen(function* () {
              const fs = yield* FileSystem.FileSystem;
              const path = yield* Path.Path;
              yield* Effect.orDie(
                fs.makeDirectory(target, { recursive: true })
              );
              yield* Effect.orDie(
                fs.writeFileString(path.join(target, CONFIG_FILE_NAME), "{}\n")
              );
              return target;
            }),
          ANOTHER_PROJECT
        ),
      REAL_CLOCK_TIMEOUT_MS
    );

    it.effect(
      "for a folder below another project's settings file in a repository",
      () =>
        refused(
          () =>
            Effect.gen(function* () {
              const fs = yield* FileSystem.FileSystem;
              const path = yield* Path.Path;
              const storefront = yield* Effect.orDie(makeRepository);
              const web = path.join(storefront, "apps", "web");
              yield* Effect.orDie(fs.makeDirectory(web, { recursive: true }));
              yield* Effect.orDie(
                fs.writeFileString(path.join(web, CONFIG_FILE_NAME), "{}\n")
              );
              return path.join(web, "designs");
            }),
          ANOTHER_PROJECT
        ),
      REAL_CLOCK_TIMEOUT_MS
    );

    it.effect(
      "for a folder inside the designs",
      () =>
        refused(
          ({ repo }) =>
            Effect.gen(function* () {
              const path = yield* Path.Path;
              return path.join(repo, "designs", "inner");
            }),
          OWN_FOLDER
        ),
      REAL_CLOCK_TIMEOUT_MS
    );

    it.effect(
      "for a path that is not whole",
      () => refused(() => Effect.succeed("designs/elsewhere"), FULL_PATH),
      REAL_CLOCK_TIMEOUT_MS
    );
  });
});
