import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { REPOSITORY_CODE } from "@ultrapaint/contracts/sources";
import { Effect, FileSystem, type Layer, Path } from "effect";
import { ProjectPaths } from "./services/project-paths.ts";

describe("ProjectPaths.resolve", () => {
  it.effect(
    "hands back where a linked directory leads, and refuses one that leads out",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const repo = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const outside = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        yield* fs.makeDirectory(path.join(repo, "real"));
        yield* fs.symlink(path.join(repo, "real"), path.join(repo, "linked"));
        yield* fs.symlink(outside, path.join(repo, "away"));
        // A link as the last name stays a link: it is replaced or removed, not written through.
        yield* fs.writeFileString(path.join(repo, "real", "page.json"), "{}");
        yield* fs.symlink(
          path.join(repo, "real", "page.json"),
          path.join(repo, "alias.json")
        );
        yield* Effect.gen(function* () {
          const paths = yield* ProjectPaths;
          assert.strictEqual(
            yield* paths.resolve("linked/new.json"),
            path.join(repo, "real", "new.json")
          );
          assert.strictEqual(
            yield* paths.resolve("alias.json"),
            path.join(repo, "alias.json")
          );
          const away = yield* Effect.flip(paths.resolve("away/secret"));
          assert.strictEqual(away._tag, "ForbiddenPath");
        }).pipe(
          Effect.provide(
            ProjectPaths.layer({
              code: [REPOSITORY_CODE],
              designsDir: "real",
              references: [],
              repoPath: repo,
            })
          )
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );
});

describe("a designs directory that is a link", () => {
  it.effect(
    "names what is in it under its own name, and still refuses a way out",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const repo = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const outside = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const real = path.join(repo, "packages/ui/designs");
        yield* fs.makeDirectory(real, { recursive: true });
        yield* fs.makeDirectory(path.join(repo, "docs"));
        yield* fs.symlink(real, path.join(repo, "docs/designs"));
        yield* fs.symlink(outside, path.join(real, "away"));
        yield* Effect.gen(function* () {
          const paths = yield* ProjectPaths;
          const page = yield* paths.resolve("docs/designs/home.page.json");
          assert.strictEqual(
            page,
            path.join(repo, "docs/designs/home.page.json")
          );
          const rel = paths.relative(page);
          assert.strictEqual(rel, "docs/designs/home.page.json");
          assert.isTrue(paths.isEditable(rel));
          const nested = yield* paths.resolve("docs/designs/flows/a.page.json");
          assert.strictEqual(
            paths.relative(nested),
            "docs/designs/flows/a.page.json"
          );
          const away = yield* Effect.flip(
            paths.resolve("docs/designs/away/secret")
          );
          assert.strictEqual(away._tag, "ForbiddenPath");
        }).pipe(
          Effect.provide(
            ProjectPaths.layer({
              code: [REPOSITORY_CODE],
              designsDir: "docs/designs",
              references: [],
              repoPath: repo,
            })
          )
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );
});

/**
 * A repository with code sources outside it: `api`, a clone in a folder of its own beside it,
 * `web`, a folder of the person's, and `billing`, not on this computer.
 */
const projectWithApi = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const repo = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const api = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  yield* fs.makeDirectory(path.join(api, "src"));
  const web = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const layer = ProjectPaths.layer({
    code: [
      REPOSITORY_CODE,
      {
        ...REPOSITORY_CODE,
        folder: api,
        name: "api",
        remote: "git@example.com:acme/api.git",
      },
      { ...REPOSITORY_CODE, folder: web, name: "web" },
      {
        ...REPOSITORY_CODE,
        name: "billing",
        remote: "git@example.com:acme/billing.git",
      },
    ],
    designsDir: "designs",
    references: [],
    repoPath: repo,
  });
  return { api, layer, path, repo, web };
});

/** What `p` resolves to in the project `layer` makes. */
const resolveIn = (
  layer: Layer.Layer<ProjectPaths, never, FileSystem.FileSystem | Path.Path>,
  p: string
) =>
  Effect.gen(function* () {
    const paths = yield* ProjectPaths;
    return yield* paths.resolve(p);
  }).pipe(Effect.provide(layer));

describe("code sources outside the repository", () => {
  it.effect("names a file of a code source by its name", () =>
    Effect.gen(function* () {
      const { api, layer, path } = yield* projectWithApi;
      yield* Effect.gen(function* () {
        const paths = yield* ProjectPaths;
        const file = yield* paths.resolve("api:src/orders.ts");
        assert.strictEqual(file, path.join(api, "src/orders.ts"));
        assert.strictEqual(paths.relative(file), "api:src/orders.ts");
        assert.strictEqual(paths.absolute("api:src/orders.ts"), file);
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("takes an absolute path in a code source as its own", () =>
    Effect.gen(function* () {
      const { api, layer, path } = yield* projectWithApi;
      yield* Effect.gen(function* () {
        const paths = yield* ProjectPaths;
        const file = yield* paths.resolve(path.join(api, "src/orders.ts"));
        assert.strictEqual(paths.relative(file), "api:src/orders.ts");
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("lists the code sources on this computer, and no other", () =>
    Effect.gen(function* () {
      const { api, layer, web } = yield* projectWithApi;
      const roots = yield* Effect.map(ProjectPaths, (paths) =>
        paths.codeRoots.map((codeRoot) => [codeRoot.name, codeRoot.path])
      ).pipe(Effect.provide(layer));
      assert.deepStrictEqual(roots, [
        ["api", api],
        ["web", web],
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect(
    "refuses a path of a code source that leads into the repository",
    () =>
      Effect.gen(function* () {
        const { layer, path, repo } = yield* projectWithApi;
        const up = path.relative(path.join(repo, ".."), repo);
        const refused = yield* Effect.flip(
          resolveIn(layer, `api:../${up}/designs/home.page.json`)
        );
        assert.strictEqual(
          refused.message,
          `path escapes api: api:../${up}/designs/home.page.json`
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect(
    "refuses a link in a code source that leads into the repository",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { api, layer, path, repo } = yield* projectWithApi;
        yield* fs.symlink(repo, path.join(api, "repo"));
        const refused = yield* Effect.flip(
          resolveIn(layer, path.join(api, "repo/designs/home.page.json"))
        );
        assert.strictEqual(refused._tag, "ForbiddenPath");
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect(
    "refuses a link in the repository that leads into a code source",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { api, layer, path, repo } = yield* projectWithApi;
        yield* fs.symlink(api, path.join(repo, "api"));
        const refused = yield* Effect.flip(
          resolveIn(layer, "api/src/orders.ts")
        );
        assert.strictEqual(
          refused.message,
          "path escapes the repository: api/src/orders.ts"
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("reads a repository-relative path as before", () =>
    Effect.gen(function* () {
      const { layer, path, repo } = yield* projectWithApi;
      yield* Effect.gen(function* () {
        const paths = yield* ProjectPaths;
        const file = yield* paths.resolve("designs/home.page.json");
        assert.strictEqual(file, path.join(repo, "designs/home.page.json"));
        assert.strictEqual(paths.relative(file), "designs/home.page.json");
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("refuses a path of a code source that leads into another", () =>
    Effect.gen(function* () {
      const { layer, path, web } = yield* projectWithApi;
      const into = `api:../${path.basename(web)}/index.ts`;
      const refused = yield* Effect.flip(resolveIn(layer, into));
      assert.strictEqual(refused.message, `path escapes api: ${into}`);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("takes no folder that holds the repository as a code source", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const around = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const repo = path.join(around, "shop");
      yield* fs.makeDirectory(path.join(repo, "designs"), {
        recursive: true,
      });
      const layer = ProjectPaths.layer({
        code: [
          REPOSITORY_CODE,
          { ...REPOSITORY_CODE, folder: around, name: "Code" },
        ],
        designsDir: "designs",
        references: [],
        repoPath: repo,
      });
      yield* Effect.gen(function* () {
        const paths = yield* ProjectPaths;
        const page = paths.relative(path.join(repo, "designs/home.page.json"));
        assert.deepStrictEqual(paths.codeRoots, []);
        assert.strictEqual(page, "designs/home.page.json");
        assert.isTrue(paths.isInDesigns(page));
        const refused = yield* Effect.flip(paths.resolve("Code:notes.md"));
        assert.strictEqual(
          refused.message,
          "Code overlaps the project’s repository: Code:notes.md"
        );
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect(
    "refuses a path of a code source that is not on this computer",
    () =>
      Effect.gen(function* () {
        const { layer } = yield* projectWithApi;
        const refused = yield* Effect.flip(
          resolveIn(layer, "billing:src/invoices.ts")
        );
        assert.strictEqual(
          refused.message,
          "billing is not on this computer: billing:src/invoices.ts"
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );
});
