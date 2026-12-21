import {
  codeOf,
  type ProjectConfig,
  type Settings,
} from "@ultrapaint/contracts/settings";
import { isYours, withoutFolder } from "@ultrapaint/contracts/sources";
import type { Path } from "effect";
import { toPosix } from "../hash.ts";

/**
 * Resolves what a configuration file says against the directory it lives in. The code it named
 * in the old form is read as the repository's code source (ADR 0028); the references, and where
 * each code source is on this computer, are the person's, from their layer, never the file's.
 */
export const toSettings = (
  path: Path.Path,
  config: ProjectConfig,
  baseDir: string
): Settings => {
  const {
    $schema: _schema,
    hostCss: _hostCss,
    libraryDirs: _libraryDirs,
    resolveFrom: _resolveFrom,
    stylesheets: _stylesheets,
    repoPath,
    ...rest
  } = config;
  return {
    ...rest,
    // Where a code source is on this computer is the person's, from their layer, never the file's.
    code: codeOf(config).map(withoutFolder),
    references: [],
    repoPath: path.resolve(baseDir, repoPath ?? "."),
  };
};

/**
 * The file form of the settings. A shared file carries no machine-specific path: the
 * repository is written relative to the file, and left out when it is the file's directory.
 */
export const toConfig = (
  path: Path.Path,
  settings: Settings,
  baseDir: string,
  options: { readonly relative: boolean; readonly schema?: string | undefined }
): ProjectConfig => {
  const { code, references: _references, repoPath, ...rest } = settings;
  const relative = toPosix(path.relative(baseDir, repoPath));
  let written: string | undefined = repoPath;
  if (options.relative) {
    written = relative === "" ? undefined : relative;
  }
  return {
    ...(options.schema ? { $schema: options.schema } : {}),
    ...rest,
    // The person's own code sources, and where they keep the shared ones, are their layer's.
    code: code.filter((source) => !isYours(source)).map(withoutFolder),
    ...(written === undefined ? {} : { repoPath: written }),
  };
};

/** A configuration as its file is written: keys in order, so a change reads as a small diff. */
export const configText = (encoded: object): string =>
  `${JSON.stringify(
    Object.fromEntries(
      Object.entries(encoded).sort(([a], [b]) => (a < b ? -1 : Number(a > b)))
    ),
    null,
    2
  )}\n`;
