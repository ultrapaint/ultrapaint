import { Schema } from "effect";
import { NonEmptyString, RepoRelativePath } from "./base.ts";

/**
 * A code source (ADR 0028): a folder of the project's code, with the applications designs are
 * built in and the folders of its components. The project's own repository is one (`.` for the
 * repository itself); any other folder of this computer is another, named:
 * - by its git `remote` when it is a repository with one: the settings file keeps the remote, and
 *   each person keeps where their clone is in their layer, so a teammate without one sees it as not
 *   on their computer;
 * - by its `folder` alone when it has no remote: the person's alone, kept in their layer.
 *
 * Every path in it is from the code source's own folder, and a stylesheet is a file there
 * (`src/index.css`) or a package's as it is imported (`@acme/ui/styles.css`).
 */
export const CodeSource = Schema.Struct({
  /** The applications (packages), the first one the main one: imports resolve from it. */
  apps: Schema.Array(RepoRelativePath),
  /** Where the code's components are: a hint for the agents that implement (ADR 0015). */
  components: Schema.Array(RepoRelativePath),
  /**
   * Where it is on this computer, absolute: for a code source outside the repository, the
   * person's clone or folder. Never in the settings file; absent when it is not on this computer.
   */
  folder: Schema.optional(NonEmptyString),
  /**
   * What links (`api:src/routes/orders.tsx`), chats and Settings call a code source outside the
   * repository; the repository's own has none.
   */
  name: Schema.optional(NonEmptyString),
  /**
   * The folder inside it, `.` for all of it: from the repository's root for the repository's own
   * code, else from its clone or folder.
   */
  path: RepoRelativePath,
  /** The git remote everyone clones it from: the settings file names the code source by it. */
  remote: Schema.optional(NonEmptyString),
  /** The stylesheets the code's tokens are in, which Sync reads and writes (ADR 0013). */
  stylesheets: Schema.Array(Schema.String),
});
export type CodeSource = typeof CodeSource.Type;

/** Whether a code source is the project's own repository's, rather than a folder of its own. */
export const inRepository = (code: CodeSource): boolean =>
  code.name === undefined &&
  code.remote === undefined &&
  code.folder === undefined;

const TRAILING_GIT_RE = /(\.git)?[/\\]*$/;
const SEPARATORS_RE = /[/\\:]/;

/**
 * A name a code source outside the repository can have: letters, digits, `.`, `_` and `-`, two
 * at least, so that a link (`api:src/routes/orders.tsx`) is never read as a drive (`C:`).
 */
export const CODE_SOURCE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]+$/;

/** The last name of a remote or a folder: `git@github.com:acme/api.git` is `api`. */
export const lastName = (where: string): string | undefined =>
  where
    .replace(TRAILING_GIT_RE, "")
    .split(SEPARATORS_RE)
    .findLast((part) => part !== "");

/** What a code source outside the repository is called, in links, chats and Settings. */
export const codeSourceName = (source: CodeSource): string | undefined => {
  if (source.name !== undefined) {
    return source.name;
  }
  const where = source.remote ?? source.folder;
  return where === undefined ? undefined : lastName(where);
};

/** A code source as the team shares it: without the folder it is in on this computer. */
export const withoutFolder = ({
  folder: _folder,
  ...source
}: CodeSource): CodeSource => source;

/** Whether a code source is the person's alone: a folder with no remote, kept in their layer. */
export const isYours = (code: CodeSource): boolean =>
  code.remote === undefined && code.folder !== undefined;

/** The repository as a code source with nothing detected in it yet. */
export const REPOSITORY_CODE: CodeSource = {
  apps: [],
  components: [],
  path: ".",
  stylesheets: [],
};

/**
 * A reference (ADR 0028): material agents read before they design, and what it is for. A folder
 * of this computer is the person's alone, kept in their layer, never in the settings file.
 */
export const FolderReference = Schema.Struct({
  /** Off: chats started from now on are not given it. */
  enabled: Schema.Boolean,
  /** The folder, absolute. */
  path: NonEmptyString,
  /** What it is for, in the person's words: told to each chat with its path. */
  purpose: Schema.String,
  storage: Schema.Literal("folder"),
});
export type FolderReference = typeof FolderReference.Type;

export const Reference = FolderReference;
export type Reference = typeof Reference.Type;

/**
 * The person's layer over a project (ADR 0028): what is theirs alone for it, kept in their folder
 * under the project's id (`projects/<id>/you.json`), so it follows the project, never the folder
 * it is cloned in.
 */
export const YourLayerFile = Schema.Struct({
  /** Where the person's clone of each shared code source is, by its remote. */
  clones: Schema.optional(Schema.Record(Schema.String, NonEmptyString)),
  /** The person's own code sources: folders with no remote. */
  code: Schema.optional(Schema.Array(CodeSource)),
  references: Schema.optional(Schema.Array(Reference)),
});
export type YourLayerFile = typeof YourLayerFile.Type;

/** The folder, in the person's folder, where their layers over projects are kept. */
export const PROJECTS_DIR = "projects";

/** The file of the person's layer, in their folder for the project. */
export const YOUR_LAYER_FILE = "you.json";

/** A path inside a code source, from the repository's root. */
export const inCode = (code: CodeSource, relative: string): string => {
  if (code.path === "." || code.path === "") {
    return relative;
  }
  return relative === "." || relative === ""
    ? code.path
    : `${code.path}/${relative}`;
};

/**
 * A stylesheet of a code source as Sync names it: a file from the repository's root, a scoped
 * package's (`@acme/ui/styles.css`) as it is.
 */
const stylesheetIn = (code: CodeSource, spec: string): string =>
  spec.startsWith("@") ? spec : inCode(code, spec);

interface WithCode {
  readonly code: readonly CodeSource[];
}

/**
 * The code sources in the project's repository: the ones the preview, Sync and the setup read.
 * Code sources elsewhere are for chats (ADR 0028).
 */
const repositoryCode = (settings: WithCode): readonly CodeSource[] =>
  settings.code.filter(inRepository);

/** Every application in the project's repository, from its root, the main one first. */
export const applicationsOf = (settings: WithCode): readonly string[] =>
  repositoryCode(settings).flatMap((code) =>
    code.apps.map((app) => inCode(code, app))
  );

/** The main application, from the repository's root: what imports resolve from. */
export const mainApplication = (settings: WithCode): string | undefined =>
  applicationsOf(settings)[0];

/** Every folder of components in the project's repository, from its root. */
export const componentDirsOf = (settings: WithCode): readonly string[] =>
  repositoryCode(settings).flatMap((code) =>
    code.components.map((dir) => inCode(code, dir))
  );

/** Every stylesheet in the project's repository, from its root or as a package's. */
export const codeStylesheetsOf = (settings: WithCode): readonly string[] =>
  repositoryCode(settings).flatMap((code) =>
    code.stylesheets.map((spec) => stylesheetIn(code, spec))
  );

/**
 * The project's code with `stylesheets` on the repository's code source, the one Sync reads: the
 * first in the repository, or one made for them when there is none. Without stylesheets and
 * without one, the code stays as it is: a project of designs only stays one (ADR 0028).
 */
export const withRepositoryStylesheets = (
  code: readonly CodeSource[],
  stylesheets: readonly string[]
): CodeSource[] => {
  const at = code.findIndex(inRepository);
  if (at === -1) {
    return stylesheets.length === 0
      ? [...code]
      : [{ ...REPOSITORY_CODE, stylesheets }, ...code];
  }
  return code.map((source, index) =>
    index === at ? { ...source, stylesheets } : source
  );
};

/** The stylesheets of the repository's code source, which the setup and Settings name. */
export const repositoryStylesheets = (
  code: readonly CodeSource[]
): readonly string[] => code.find(inRepository)?.stylesheets ?? [];

/**
 * Who gets the project, as its settings file says (ADR 0028):
 * - `unsaved`: no file yet; it is written on the first change (ADR 0007);
 * - `untracked`: in a git repository, never committed;
 * - `committed`: committed as it is;
 * - `changed`: committed, with changes since;
 * - `local`: on this computer only: in no repository, or ignored by it.
 */
export const ProjectFileState = Schema.Literals([
  "unsaved",
  "untracked",
  "committed",
  "changed",
  "local",
]);
export type ProjectFileState = typeof ProjectFileState.Type;

/** The project's settings file: where it is, or will be, and who gets the project from it. */
export const ProjectFile = Schema.Struct({
  /** The file, absolute: where it is, or where the first change writes it. */
  path: Schema.String,
  /** The git repository's folder name, when the file is in one. */
  repository: Schema.optional(Schema.String),
  state: ProjectFileState,
});
export type ProjectFile = typeof ProjectFile.Type;

/**
 * Where Move… puts a project's designs (ADR 0028): a folder of this computer, or the person's own
 * folder (`projects/<id>/`), where only they have the project.
 */
export const DesignsPlace = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("folder"), path: NonEmptyString }),
  Schema.Struct({ kind: Schema.Literal("yours") }),
]);
export type DesignsPlace = typeof DesignsPlace.Type;

/**
 * What a move of the designs to a place would do, before it is done: where the designs and the
 * settings file go, and why it cannot be done when `problem` says so.
 */
export const DesignsMove = Schema.Struct({
  /** The settings file's path once moved: the repository's root, or beside the designs. */
  configPath: Schema.String,
  /** How many pages move. */
  designs: Schema.Number,
  /** The designs folder once moved. */
  designsPath: Schema.String,
  /**
   * The project stops reading its code: the designs leave the repository its code is in, and
   * code is read only from the designs' own repository.
   */
  dropsCode: Schema.Boolean,
  /** The designs folder now. */
  from: Schema.String,
  /** Why the designs cannot go there: nothing moves. */
  problem: Schema.optional(Schema.String),
  /** The git repository's folder name, when the place is in one. */
  repository: Schema.optional(Schema.String),
});
export type DesignsMove = typeof DesignsMove.Type;

/** A move done: where the project is now, and where it was. */
export const DesignsMoved = Schema.Struct({
  configPath: Schema.String,
  designsPath: Schema.String,
  /** The project's folder now, which the editor opens: its designs are found from it. */
  folder: Schema.String,
  /** The project's folder before, where the old designs folder is kept. */
  previousFolder: Schema.String,
});
export type DesignsMoved = typeof DesignsMoved.Type;
