import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import type { Settings } from "@ultrapaint/contracts/settings";
import { REPOSITORY_CODE } from "@ultrapaint/contracts/sources";
import { Effect, FileSystem, Layer, Path } from "effect";
import { runCommand } from "./process.ts";
import { CodeSources } from "./services/code-sources.ts";
import { SetupService } from "./services/setup.ts";
import { REAL_CLOCK_TIMEOUT_MS } from "./testing/each-test.ts";
import { makeRepository } from "./testing/harness.ts";

const Live = CodeSources.layer.pipe(
  Layer.provide(SetupService.layer),
  Layer.provideMerge(NodeServices.layer)
);

const API_REMOTE = "git@example.com:acme/api.git";

const tempDir = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
});

const settingsFor = (repo: string): Settings => ({
  code: [REPOSITORY_CODE],
  designsDir: "designs",
  references: [],
  repoPath: repo,
});

/** A project whose repository is a plain folder: what is checked here never asks git of it. */
const project = Effect.map(tempDir, settingsFor);

/** A clone of `remote`, as git leaves one: a repository whose origin is it. */
const cloneOf = Effect.fnUntraced(function* (remote: string) {
  const repo = yield* makeRepository;
  yield* runCommand("git", ["remote", "add", "origin", remote], { cwd: repo });
  return repo;
});

layer(Live)("CodeSources", (it) => {
  it.effect(
    "proposes a folder of the repository as the repository's code",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const settings = yield* project;
        const ui = path.join(settings.repoPath, "ui");
        yield* fs.makeDirectory(ui);
        const sources = yield* CodeSources;
        const proposed = yield* sources.propose(ui, settings);
        assert.strictEqual(proposed.path, "ui");
        assert.isUndefined(proposed.folder);
        assert.isUndefined(proposed.name);
        assert.isUndefined(proposed.remote);
      }).pipe(Effect.scoped)
  );

  it.effect("refuses the repository's code it already has", () =>
    Effect.gen(function* () {
      const settings = yield* project;
      const sources = yield* CodeSources;
      const refused = yield* Effect.flip(
        sources.propose(settings.repoPath, settings)
      );
      assert.strictEqual(
        refused.message,
        "That folder is in the project’s code already."
      );
    }).pipe(Effect.scoped)
  );

  it.effect("refuses a folder that holds the repository", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const around = yield* tempDir;
      const repo = path.join(around, "shop");
      yield* fs.makeDirectory(repo);
      const sources = yield* CodeSources;
      const refused = yield* Effect.flip(
        sources.propose(around, settingsFor(repo))
      );
      assert.strictEqual(
        refused.message,
        "That folder holds the project’s repository: choose a folder in it, or one beside it."
      );
    }).pipe(Effect.scoped)
  );

  it.effect(
    "proposes a folder of a clone as a shared source named after its remote",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const clone = yield* cloneOf(API_REMOTE);
        const sources = yield* CodeSources;
        const proposed = yield* sources.propose(
          path.join(clone, "designs"),
          yield* project
        );
        assert.deepInclude(proposed, {
          folder: clone,
          name: "api",
          path: "designs",
          remote: API_REMOTE,
        });
      }).pipe(Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "proposes a plain folder as the person's own, named apart from the names taken",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const folder = path.join(yield* tempDir, "My App");
        yield* fs.makeDirectory(folder);
        const settings = yield* project;
        const sources = yield* CodeSources;
        const proposed = yield* sources.propose(folder, {
          ...settings,
          code: [
            REPOSITORY_CODE,
            { ...REPOSITORY_CODE, name: "My-App", remote: API_REMOTE },
          ],
        });
        assert.deepInclude(proposed, {
          folder,
          name: "My-App-2",
          path: ".",
        });
        assert.isUndefined(proposed.remote);
      }).pipe(Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "clones a bare remote into a new folder named after it",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const served = yield* tempDir;
        const remote = path.join(served, "api.git");
        yield* runCommand(
          "git",
          ["clone", "--quiet", "--bare", yield* makeRepository, remote],
          { cwd: served }
        );
        const into = yield* tempDir;
        const sources = yield* CodeSources;
        const cloned = yield* sources.clone(remote, into, yield* project);
        assert.strictEqual(cloned, path.join(into, "api"));
        assert.isTrue(yield* fs.exists(path.join(cloned, "ui", "button.tsx")));
      }).pipe(Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect("refuses to clone over a folder that is there already", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const into = yield* tempDir;
      yield* fs.makeDirectory(path.join(into, "api"));
      const sources = yield* CodeSources;
      const refused = yield* Effect.flip(
        sources.clone(API_REMOTE, into, yield* project)
      );
      assert.strictEqual(
        refused.message,
        `${path.join(into, "api")} is there already: choose another folder, or Locate… it if it is this clone.`
      );
    }).pipe(Effect.scoped)
  );

  it.effect("refuses to clone into the project's repository", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const settings = yield* project;
      const into = path.join(settings.repoPath, "vendor");
      yield* fs.makeDirectory(into);
      const sources = yield* CodeSources;
      const refused = yield* Effect.flip(
        sources.clone(API_REMOTE, into, settings)
      );
      assert.strictEqual(
        refused.message,
        `Clone it outside the project’s repository: ${into} is in it.`
      );
    }).pipe(Effect.scoped)
  );

  it.effect(
    "says why git could not clone",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const into = yield* tempDir;
        const sources = yield* CodeSources;
        const failed = yield* Effect.flip(
          sources.clone(path.join(into, "nowhere.git"), into, yield* project)
        );
        assert.include(failed.message, "Git could not clone");
      }).pipe(Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "locates a clone of the remote however it is written, at its top folder",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const clone = yield* cloneOf("https://github.com/Acme/API");
        const sources = yield* CodeSources;
        assert.strictEqual(
          yield* sources.locate(
            "git@github.com:acme/api.git",
            path.join(clone, "ui"),
            yield* project
          ),
          clone
        );
      }).pipe(Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a clone of another remote, saying where it comes from",
    () =>
      Effect.gen(function* () {
        const clone = yield* cloneOf("git@example.com:acme/web.git");
        const sources = yield* CodeSources;
        const refused = yield* Effect.flip(
          sources.locate(API_REMOTE, clone, yield* project)
        );
        assert.strictEqual(
          refused.message,
          `That repository comes from git@example.com:acme/web.git, not ${API_REMOTE}.`
        );
      }).pipe(Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses the project's own repository as the clone",
    () =>
      Effect.gen(function* () {
        const clone = yield* cloneOf(API_REMOTE);
        const sources = yield* CodeSources;
        const refused = yield* Effect.flip(
          sources.locate(API_REMOTE, clone, settingsFor(clone))
        );
        assert.strictEqual(
          refused.message,
          `That is the project’s repository, or holds it: ${clone}`
        );
      }).pipe(Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a folder that is no clone at all",
    () =>
      Effect.gen(function* () {
        const folder = yield* tempDir;
        const sources = yield* CodeSources;
        const refused = yield* Effect.flip(
          sources.locate(API_REMOTE, folder, yield* project)
        );
        assert.strictEqual(
          refused.message,
          `That folder is not a git repository: ${folder}`
        );
      }).pipe(Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );
});
