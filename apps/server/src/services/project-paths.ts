import { DESIGN_MD_FILE } from "@ultrapaint/contracts/design-system";
import { ForbiddenPath } from "@ultrapaint/contracts/errors";
import type { Settings } from "@ultrapaint/contracts/settings";
import {
  codeSourceName,
  inRepository,
  mainApplication,
} from "@ultrapaint/contracts/sources";
import { Context, Effect, FileSystem, Layer, Option, Path } from "effect";
import { makeExists } from "../fs-exists.ts";
import { toPosix } from "../hash.ts";

/**
 * A code source outside the repository, where it is on this computer (ADR 0028): agents read
 * and write it as they do the repository, and links name a path in it as `name:path`.
 */
export interface CodeRoot {
  readonly name: string;
  /** Its folder, real and absolute: the clone or folder, with the code source's `path` in it. */
  readonly path: string;
}

/** A path named by its code source (`CODE_SOURCE_NAME_RE`): `api:src/routes/orders.tsx`. */
const NAMED_RE = /^([A-Za-z0-9][A-Za-z0-9._-]+):(.*)$/;

/** Whether `p` is `folder` or in it. */
export const within = (path: Path.Path, folder: string, p: string) =>
  p === folder || p.startsWith(folder + path.sep);

/**
 * Every code source outside the repository: the ones on this computer with their real folder,
 * and why each other one has none, by its name. A folder that holds the repository or is in it
 * is no root: the repository's files, the designs among them, would be named in a code source
 * (the settings name the problem).
 */
const codeRootsOf = Effect.fnUntraced(function* (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  root: string,
  settings: Settings
) {
  const codeRoots: CodeRoot[] = [];
  const unreachable = new Map<string, string>();
  for (const source of settings.code) {
    const name = codeSourceName(source);
    if (inRepository(source) || name === undefined) {
      continue;
    }
    const real =
      source.folder === undefined
        ? undefined
        : yield* Effect.orElseSucceed(
            fs.realPath(path.resolve(source.folder, source.path)),
            () => {
              /* A folder gone since it was added is not on this computer. */
            }
          );
    if (real === undefined) {
      unreachable.set(name, "is not on this computer");
    } else if (within(path, root, real) || within(path, real, root)) {
      unreachable.set(name, "overlaps the project’s repository");
    } else {
      codeRoots.push({ name, path: real });
    }
  }
  return { codeRoots, unreachable };
});

/**
 * Every filesystem path the server touches on behalf of the editor or an agent goes through
 * here. The project's paths are its roots: the repository, which holds the designs, and each
 * code source outside it (ADR 0028). A path is resolved against the root it names, symlinks are
 * followed, and anything that ends up outside that root is refused: a path in one code source
 * that leads into another is refused like one that leads out of all of them.
 */
export class ProjectPaths extends Context.Service<
  ProjectPaths,
  {
    /** The path a repository-relative or `name:path` path names, absolute, without a check. */
    readonly absolute: (p: string) => string;
    /**
     * Package the pages resolve their imports from: the one the settings name, or the
     * nearest package around the designs directory, which may be the designs directory itself.
     */
    readonly anchorDir: string;
    /** The code sources outside the repository that are on this computer. */
    readonly codeRoots: readonly CodeRoot[];
    readonly designsDir: string;
    readonly isEditable: (rel: string) => boolean;
    readonly isInDesigns: (rel: string) => boolean;
    /**
     * Posix path for an absolute path of the project: from the repository's root, or as
     * `name:path` in a code source outside it.
     */
    readonly relative: (abs: string) => string;
    /**
     * Resolves a repository-relative, `name:path` or absolute path, and refuses anything outside
     * the root it names: the repository, or the code source.
     */
    readonly resolve: (p: string) => Effect.Effect<string, ForbiddenPath>;
    readonly root: string;
    readonly settings: Settings;
  }
>()("ultrapaint/server/ProjectPaths") {
  static readonly layer = (settings: Settings) =>
    Layer.effect(
      ProjectPaths,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        // The real path, so that paths agree with what watchers and the preview's bundler
        // report for a repository reached through a symlink (`/tmp` on macOS).
        const root = yield* Effect.orDie(
          fs.realPath(path.resolve(settings.repoPath))
        );
        const designs = toPosix(settings.designsDir);

        const exists = makeExists(fs);

        /**
         * The path with every symlink in it followed: the real path of its nearest existing
         * ancestor, so that symlinked parents are followed, and the rest as it is written.
         */
        const realOf = Effect.fnUntraced(function* (abs: string) {
          let probe = abs;
          let real = yield* Effect.option(fs.realPath(probe));
          while (Option.isNone(real) && probe !== path.dirname(probe)) {
            probe = path.dirname(probe);
            real = yield* Effect.option(fs.realPath(probe));
          }
          return path.join(
            Option.getOrElse(real, () => probe),
            path.relative(probe, abs)
          );
        });

        const { codeRoots, unreachable } = yield* codeRootsOf(
          fs,
          path,
          root,
          settings
        );
        /** The code source an absolute path is in, the innermost one, or none for the repository's. */
        const codeRootOf = (abs: string) =>
          codeRoots
            .filter((codeRoot) => within(path, codeRoot.path, abs))
            .sort((a, b) => b.path.length - a.path.length)[0];
        const designsDir = path.join(root, settings.designsDir);
        /*
         * Where the designs directory really is. It may be a link to a directory elsewhere in the
         * repository (`docs/designs` to `packages/ui/designs`), and everything else names its
         * files under the name the settings give it: a path resolved into it is handed back
         * under that name.
         */
        const realDesigns = yield* realOf(designsDir);
        const underDesigns = (real: string) =>
          within(path, realDesigns, real)
            ? path.join(designsDir, path.relative(realDesigns, real))
            : real;

        /** The absolute path `p` names, and the root it has to stay in. */
        const target = (
          p: string
        ): { abs: string; folder: string; where: string } | ForbiddenPath => {
          const match: RegExpExecArray | null = NAMED_RE.exec(p);
          const name = match?.[1];
          const why = name === undefined ? undefined : unreachable.get(name);
          if (why !== undefined) {
            return new ForbiddenPath({ message: `${name} ${why}: ${p}` });
          }
          const codeRoot = codeRoots.find((found) => found.name === name);
          if (codeRoot !== undefined) {
            return {
              abs: path.resolve(codeRoot.path, match?.[2] ?? ""),
              folder: codeRoot.path,
              where: codeRoot.name,
            };
          }
          if (path.isAbsolute(p)) {
            const abs = path.resolve(p);
            const holder = codeRootOf(abs);
            return holder === undefined
              ? { abs, folder: root, where: "the repository" }
              : { abs, folder: holder.path, where: holder.name };
          }
          return {
            abs: path.resolve(root, p),
            folder: root,
            where: "the repository",
          };
        };

        /*
         * What is checked is where the path leads, every link followed. What is handed back is
         * its directory's real path and its own name: a later swap of a directory along the way
         * for a link no longer moves where it points. Inside the designs directory that path is
         * named under the directory's own name, link or not. The name itself is left to the
         * operation: a write renames over it and a removal unlinks it, so a page that is a link
         * to a file elsewhere in the repository is replaced, never written through. A path stays
         * in the root it names: one that leads from a code source into another is refused.
         */
        const resolve = Effect.fn("ProjectPaths.resolve")(function* (
          p: string
        ) {
          const found = target(p);
          if (found instanceof ForbiddenPath) {
            return yield* found;
          }
          const { abs, folder, where } = found;
          const real = yield* realOf(abs);
          const resolved =
            abs === folder
              ? folder
              : path.join(yield* realOf(path.dirname(abs)), path.basename(abs));
          if (!(within(path, folder, real) && within(path, folder, resolved))) {
            return yield* new ForbiddenPath({
              message: `path escapes ${where}: ${p}`,
            });
          }
          return folder === root ? underDesigns(resolved) : resolved;
        });

        const absolute = (p: string) => {
          const found = target(p);
          return found instanceof ForbiddenPath
            ? path.resolve(root, p)
            : found.abs;
        };

        const relative = (abs: string) => {
          const codeRoot = codeRootOf(abs);
          return codeRoot === undefined
            ? toPosix(path.relative(root, abs))
            : `${codeRoot.name}:${toPosix(path.relative(codeRoot.path, abs)) || "."}`;
        };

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

        return ProjectPaths.of({
          absolute,
          anchorDir,
          codeRoots,
          designsDir,
          // The design system's document is the one file outside the designs directory the
          // editor writes and undoes (ADR 0014).
          isEditable: (rel) =>
            toPosix(rel) === DESIGN_MD_FILE ||
            (isInDesigns(rel) &&
              !toPosix(rel).includes("/.ultrapaint/") &&
              !toPosix(rel).includes("/node_modules/")),
          isInDesigns,
          relative,
          resolve,
          root,
          settings,
        });
      })
    );
}
