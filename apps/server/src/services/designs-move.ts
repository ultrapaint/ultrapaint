/**
 * Move… for a project's designs (ADR 0028): where a place puts the designs and the settings
 * file, and why it cannot. The project lives with its designs. Within the project's folder only
 * the designs move. In another git repository the settings file is at the repository's root and
 * the designs in the folder chosen; anywhere else the folder chosen holds the project, its
 * settings file with its designs in `designs/` beside it, as a new design without a repository
 * has them (ADR 0007).
 */
import { NEW_DESIGNS_DIR } from "@ultrapaint/contracts/new-design";
import {
  CONFIG_FILE_NAME,
  CONFIG_FILE_NAMES,
  type Settings,
} from "@ultrapaint/contracts/settings";
import {
  type DesignsMove,
  type DesignsPlace,
  inRepository,
  PROJECTS_DIR,
} from "@ultrapaint/contracts/sources";
import { isPageFile } from "@ultrapaint/design-document/tree";
import { Effect, type FileSystem, type Path } from "effect";
import { makeWalk } from "../fs-walk.ts";
import { runGit } from "./git.ts";

/** Files the system or git leave in a folder, which do not make it hold anything. */
const LEFT_BY_OTHERS = new Set([".DS_Store", "Thumbs.db"]);

/** A move as planned, with the settings it puts in force. */
export interface DesignsMovePlan extends DesignsMove {
  readonly designsDir: string;
  readonly id: string;
  readonly repoPath: string;
}

/** Whether `inner` is `outer` or inside it. */
const within = (path: Path.Path, outer: string, inner: string) => {
  const rel = path.relative(outer, inner);
  return rel === "" || !(rel.startsWith("..") || path.isAbsolute(rel));
};

/** A path from a root, with forward slashes, as the settings file writes it. */
const posix = (path: Path.Path, from: string, to: string) =>
  path.relative(from, to).split(path.sep).join("/");

/**
 * Where the settings are now: a settings file of the project's own, which moves with the
 * designs; a home of their own (`--home`), which keeps them wherever the designs go; or memory
 * only, which has no file to move.
 */
export type SettingsHome =
  | { readonly kind: "file"; readonly path: string | undefined }
  | { readonly kind: "home"; readonly path: string }
  | { readonly kind: "memory" };

/** Where a place puts the project: its folder, its designs, and its settings file. */
const layoutOf = (
  path: Path.Path,
  input: {
    readonly folder: string;
    readonly home: SettingsHome;
    readonly place: DesignsPlace;
    readonly project: string;
    readonly repo: string | undefined;
  }
) => {
  const { folder, home, place, project, repo } = input;
  // Within the project's folder the project stays where it is: only its designs move.
  const inProject = place.kind === "folder" && within(path, project, folder);
  const repoPath = inProject ? project : (repo ?? folder);
  const designsPath =
    inProject || repo !== undefined
      ? folder
      : path.join(folder, NEW_DESIGNS_DIR);
  const own = home.kind === "memory" ? undefined : home.path;
  const kept = home.kind === "home" || inProject ? own : undefined;
  return {
    configPath: kept ?? path.join(repoPath, CONFIG_FILE_NAME),
    designsPath,
    own,
    repoPath,
  };
};

export const planDesignsMove = Effect.fnUntraced(function* (input: {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly home: SettingsHome;
  readonly newId: Effect.Effect<string>;
  readonly place: DesignsPlace;
  readonly settings: Settings;
  readonly userDir: string;
}) {
  const { fs, home, path, place, settings } = input;
  const id = settings.id ?? (yield* input.newId);
  const project = path.resolve(settings.repoPath);
  const from = path.resolve(project, settings.designsDir);
  const designs = (yield* makeWalk(fs, path)(from, {
    includeFile: isPageFile,
    skipDir: (name) => name === "node_modules" || name.startsWith("."),
  })).length;
  const folder =
    place.kind === "yours"
      ? path.join(input.userDir, PROJECTS_DIR, id)
      : path.resolve(place.path);
  // The person's folder is theirs alone, even where it is kept in a repository of theirs.
  const repo =
    place.kind === "yours" ? undefined : yield* repositoryOf(fs, path, folder);
  const layout = layoutOf(path, { folder, home, place, project, repo });
  const problem =
    home.kind === "memory"
      ? "This session keeps its settings in memory only. Save the project first: its settings file moves with the designs."
      : yield* refusalOf({ ...layout, folder, from, fs, path, place, project });
  return {
    configPath: layout.configPath,
    designs,
    designsDir: posix(path, layout.repoPath, layout.designsPath),
    designsPath: layout.designsPath,
    dropsCode: settings.code.some(inRepository) && project !== layout.repoPath,
    from,
    id,
    ...(problem === undefined ? {} : { problem }),
    ...(repo === undefined ? {} : { repository: path.basename(repo) }),
    repoPath: layout.repoPath,
  } satisfies DesignsMovePlan;
});

/** Why the designs cannot go where the layout puts them; nothing when they can. */
const refusalOf = Effect.fnUntraced(function* (input: {
  readonly designsPath: string;
  readonly folder: string;
  readonly from: string;
  readonly fs: FileSystem.FileSystem;
  readonly own: string | undefined;
  readonly path: Path.Path;
  readonly place: DesignsPlace;
  readonly project: string;
  readonly repoPath: string;
}) {
  const { designsPath, folder, from, fs, own, path, place, repoPath } = input;
  // A path that cannot be read is planned as missing: the move itself then says why it failed.
  const exists = (file: string) =>
    Effect.catchTag(fs.exists(file), "PlatformError", () =>
      Effect.succeed(false)
    );
  if (place.kind === "folder" && !path.isAbsolute(place.path)) {
    return `Choose the folder by its full path: ${place.path}`;
  }
  if (from === input.project) {
    return "The designs are the project’s whole folder, so they cannot move apart from it.";
  }
  if (designsPath === from) {
    return "The designs are in that folder already.";
  }
  if (within(path, from, designsPath)) {
    return "The designs cannot move into a folder of their own.";
  }
  if (designsPath === repoPath) {
    return `Choose a folder inside ${path.basename(repoPath)} for the designs: its root holds the project.`;
  }
  // The nearest settings file above the designs is the project agents find there.
  for (const dir of foldersUpTo(path, folder, repoPath)) {
    for (const name of CONFIG_FILE_NAMES) {
      const there = path.join(dir, name);
      if (there !== own && (yield* exists(there))) {
        return `${dir} has an Ultrapaint project already.`;
      }
    }
  }
  const held = yield* fs.readDirectory(designsPath).pipe(
    Effect.map((names) => names.filter((name) => !LEFT_BY_OTHERS.has(name))),
    // Not there, or not a folder: a file there is said to hold something.
    Effect.catchTag("PlatformError", () =>
      Effect.map(exists(designsPath), (there) => (there ? [designsPath] : []))
    )
  );
  return held.length > 0
    ? `${designsPath} holds files already: the designs move into an empty folder.`
    : undefined;
});

/** `folder` and each folder above it, up to `top`, which holds it. */
const foldersUpTo = (path: Path.Path, folder: string, top: string) => {
  const folders: string[] = [];
  for (let dir = folder; within(path, top, dir); dir = path.dirname(dir)) {
    folders.push(dir);
    if (dir === top) {
      break;
    }
  }
  return folders;
};

/** The git repository a folder is in, asked of the nearest folder of it that exists. */
const repositoryOf = Effect.fnUntraced(function* (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  folder: string
) {
  let dir = folder;
  // A folder that cannot be read counts as missing: its nearest readable parent is asked.
  while (
    !(yield* Effect.catchTag(fs.exists(dir), "PlatformError", () =>
      Effect.succeed(false)
    )) &&
    path.dirname(dir) !== dir
  ) {
    dir = path.dirname(dir);
  }
  const top = yield* runGit(dir, ["rev-parse", "--show-toplevel"]).pipe(
    // No git, or no repository: a folder of this computer.
    Effect.orElseSucceed(() => null)
  );
  if (top === null || top.exitCode !== 0) {
    return;
  }
  // Git answers with the real path: a folder named through a link is kept as it was named.
  const root = top.stdout.trim();
  const real = yield* fs.realPath(dir).pipe(Effect.orElseSucceed(() => dir));
  return path.resolve(dir, path.relative(real, root));
});

/** A file's path from the repository's root, renamed as the designs moved. */
export const movedFile =
  (fromPrefix: string, toPrefix: string) =>
  (file: string): string =>
    file.startsWith(fromPrefix)
      ? `${toPrefix}${file.slice(fromPrefix.length)}`
      : file;

/** The designs' prefix in the history's paths: their folder from the root, with a slash. */
export const designsPrefix = (path: Path.Path, settings: Settings) => {
  const rel = posix(
    path,
    path.resolve(settings.repoPath),
    path.resolve(settings.repoPath, settings.designsDir)
  );
  return rel === "" ? "" : `${rel}/`;
};
