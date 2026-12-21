import { DESIGN_MD_FILE } from "@ultrapaint/contracts/design-system";
import { ForbiddenPath } from "@ultrapaint/contracts/errors";
import type { Settings } from "@ultrapaint/contracts/settings";
import { mainApplication } from "@ultrapaint/contracts/sources";
import { Context, Effect, FileSystem, Layer, Path } from "effect";
import { makeExists } from "../fs-exists.ts";
import { toPosix } from "../hash.ts";

/**
 * Every filesystem path the server touches on behalf of the editor or an agent goes through
 * here. Paths are resolved against the repository, symlinks are followed, and anything that
 * ends up outside the repository is refused.
 */
export class RepoPaths extends Context.Service<
  RepoPaths,
  {
    /**
     * Package the pages resolve their imports from: the one the settings name, or the
     * nearest package around the designs directory, which may be the designs directory itself.
     */
    readonly anchorDir: string;
    readonly designsDir: string;
    readonly isEditable: (rel: string) => boolean;
    readonly isInDesigns: (rel: string) => boolean;
    /** Repo-relative posix path for an absolute path inside the repository. */
    readonly relative: (abs: string) => string;
    /** Resolves a repo-relative or absolute path and refuses anything outside the repository. */
    readonly resolve: (p: string) => Effect.Effect<string, ForbiddenPath>;
    readonly root: string;
    readonly settings: Settings;
  }
>()("ultrapaint/server/RepoPaths") {
  static readonly layer = (settings: Settings) =>
    Layer.effect(
      RepoPaths,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        // The real path, so that paths agree with what watchers and the preview's bundler
        // report for a repository reached through a symlink (`/tmp` on macOS).
        const root = yield* Effect.orDie(
          fs.realPath(path.resolve(settings.repoPath))
        );
        const realRoot = root;
        const designs = toPosix(settings.designsDir);

        const exists = makeExists(fs);

        /**
         * The path with every symlink in it followed: the real path of its nearest existing
         * ancestor, so that symlinked parents are followed, and the rest as it is written.
         */
        const realOf = Effect.fnUntraced(function* (abs: string) {
          let probe = abs;
          while (!(yield* exists(probe))) {
            const parent = path.dirname(probe);
            if (parent === probe) {
              break;
            }
            probe = parent;
          }
          const real = yield* Effect.orElseSucceed(
            fs.realPath(probe),
            () => probe
          );
          return path.join(real, path.relative(probe, abs));
        });

        const inRepository = (real: string) =>
          real === realRoot || real.startsWith(realRoot + path.sep);

        const designsDir = path.join(root, settings.designsDir);
        /*
         * Where the designs directory really is. It may be a link to a directory elsewhere in the
         * repository (`docs/designs` to `packages/ui/designs`), and everything else names its
         * files under the name the settings give it: a path resolved into it is handed back
         * under that name.
         */
        const realDesigns = yield* realOf(designsDir);
        const underDesigns = (real: string) =>
          real === realDesigns || real.startsWith(realDesigns + path.sep)
            ? path.join(designsDir, path.relative(realDesigns, real))
            : real;

        /*
         * What is checked is where the path leads, every link followed. What is handed back is
         * its directory's real path and its own name: a later swap of a directory along the way
         * for a link no longer moves where it points. Inside the designs directory that path is
         * named under the directory's own name, link or not. The name itself is left to the
         * operation: a write renames over it and a removal unlinks it, so a page that is a link
         * to a file elsewhere in the repository is replaced, never written through.
         */
        const resolve = Effect.fn("RepoPaths.resolve")(function* (p: string) {
          const abs = path.isAbsolute(p)
            ? path.resolve(p)
            : path.resolve(root, p);
          const real = yield* realOf(abs);
          const resolved =
            abs === root
              ? root
              : path.join(yield* realOf(path.dirname(abs)), path.basename(abs));
          if (!(inRepository(real) && inRepository(resolved))) {
            return yield* new ForbiddenPath({
              message: `path escapes the repository: ${p}`,
            });
          }
          return underDesigns(resolved);
        });

        const nearestPackage = Effect.fnUntraced(function* (from: string) {
          let dir = from;
          while (dir.startsWith(root) && dir !== path.dirname(dir)) {
            if (yield* exists(path.join(dir, "package.json"))) {
              return dir;
            }
            dir = path.dirname(dir);
          }
          return root;
        });
        const main = mainApplication(settings);
        const anchorDir =
          main === undefined
            ? yield* nearestPackage(designsDir)
            : path.join(root, main);

        const isInDesigns = (rel: string) => {
          const posix = toPosix(rel);
          return posix === designs || posix.startsWith(`${designs}/`);
        };

        return RepoPaths.of({
          anchorDir,
          designsDir,
          // The design system's document is the one file outside the designs directory the
          // editor writes and undoes (ADR 0014).
          isEditable: (rel) =>
            toPosix(rel) === DESIGN_MD_FILE ||
            (isInDesigns(rel) &&
              !toPosix(rel).includes("/.ultrapaint/") &&
              !toPosix(rel).includes("/node_modules/")),
          isInDesigns,
          relative: (abs) => toPosix(path.relative(root, abs)),
          resolve,
          root,
          settings,
        });
      })
    );
}
