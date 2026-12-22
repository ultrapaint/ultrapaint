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

/**
 * Where a secret is (ADR 0028), never the secret itself, which no settings file or layer holds:
 * - `store`: the person's secret store, under `id`: the system's keychain, or a file only they
 *   can read where there is none. Each person keeps their own under the same id;
 * - `env`: a variable of the environment the editor was started in;
 * - `command`: a command that prints it (`gh auth token`, a password manager's `read`), run each
 *   time it is needed and never kept.
 */
export const SecretRef = Schema.Union([
  Schema.Struct({ from: Schema.Literal("store"), id: NonEmptyString }),
  Schema.Struct({ from: Schema.Literal("env"), name: NonEmptyString }),
  Schema.Struct({
    command: Schema.NonEmptyArray(NonEmptyString),
    from: Schema.Literal("command"),
  }),
]);
export type SecretRef = typeof SecretRef.Type;

/**
 * Where this person's keys are kept: the system's keychain, or files in their folder that are not
 * encrypted, where the system has no keychain that answers (ADR 0028).
 */
export const KeyKeeping = Schema.Literals(["file", "keychain"]);
export type KeyKeeping = typeof KeyKeeping.Type;

/**
 * A secret an MCP server is given by name: a header of a server at an address, a variable of one
 * started by a command (ADR 0028).
 */
export const SecretEntry = Schema.Struct({
  /** What the editor is told of a kept secret: its last characters, never the rest. */
  hint: Schema.optional(Schema.String),
  /** The header (`Authorization`) or the variable (`TICKETS_TOKEN`). */
  name: NonEmptyString,
  /** What the editor is told: why this person's secret cannot be used, when it cannot. Never written. */
  problem: Schema.optional(Schema.String),
  /** Where the secret is; none until someone gives one. */
  secret: Schema.optional(SecretRef),
  /** What the editor is told: whether this person has the secret. Never written. */
  set: Schema.optional(Schema.Boolean),
  /**
   * The secret itself, only on its way in: a new one from the editor, or one pasted in a file by
   * hand. It is moved to the store as it arrives and replaced by `secret`.
   */
  value: Schema.optional(Schema.String),
});
export type SecretEntry = typeof SecretEntry.Type;

/** What an MCP server reference is, wherever it is kept. */
const mcpServer = {
  /** The command that starts the server, for a server that runs on this computer. */
  command: Schema.optional(Schema.NonEmptyArray(NonEmptyString)),
  /** What chats call it: letters, digits, `.`, `_` and `-`. */
  name: NonEmptyString,
  /** When agents should use it, in the person's words: told to each chat with its name. */
  purpose: Schema.String,
  /** Its secrets: headers of a server at an address, variables of a command's. */
  secrets: Schema.optional(Schema.Array(SecretEntry)),
  storage: Schema.Literal("mcp"),
  /** The address of a server reached over http. */
  url: Schema.optional(NonEmptyString),
};

/**
 * An MCP server reference as the settings file keeps it, for everyone in the project: the server
 * and what it is for, and where each person's secret is, never the secret.
 */
export const SharedMcpReference = Schema.Struct(mcpServer);
export type SharedMcpReference = typeof SharedMcpReference.Type;

/**
 * An MCP server agents call while they design (ADR 0028): given to each chat's agent with the
 * editor's own server, and the chat is told what it is for. Either `url` or `command`.
 */
export const McpReference = Schema.Struct({
  ...mcpServer,
  /** Off: chats started from now on are not given it. For a shared one, off for this person only. */
  enabled: Schema.Boolean,
  /** Kept in the settings file for everyone in the project, each with their own secret. */
  shared: Schema.optional(Schema.Boolean),
});
export type McpReference = typeof McpReference.Type;

/**
 * What the editor is told of a copy reference's copy (ADR 0028), never written: when the copy
 * chats read was made, and why the last refresh failed, if it did. A copy that cannot refresh is
 * kept, and chats read it as it was.
 */
export const CopyState = Schema.Struct({
  /** When the copy was made, as an ISO time; absent while there is none. */
  at: Schema.optional(Schema.String),
  /** Why the last refresh failed. */
  problem: Schema.optional(Schema.String),
});
export type CopyState = typeof CopyState.Type;

/** What a reference kept as a read-only copy is told, wherever it is kept. */
const copied = {
  /** What its row and chats call it, in the person's words. */
  name: NonEmptyString,
  /** What it is for, in the person's words: told to each chat with the copy's path. */
  purpose: Schema.String,
};

/** A reference as the person has it, over what the settings file keeps: its switch, and whose. */
const personal = {
  /** What the editor is told of the copy chats read. Never written. */
  copy: Schema.optional(CopyState),
  /** Off: chats started from now on are not given it. For a shared one, off for this person only. */
  enabled: Schema.Boolean,
  /** Kept in the settings file for everyone in the project. */
  shared: Schema.optional(Schema.Boolean),
};

/** A git repository's folder, kept as a read-only copy in the person's folder. */
const gitPlace = {
  ...copied,
  /** The folder in it, from its root; all of it when absent. */
  path: Schema.optional(RepoRelativePath),
  /** The branch or tag; the remote's own default when absent. */
  ref: Schema.optional(NonEmptyString),
  /** What git clones it from: `acme/brand` for GitHub's, or any remote git takes. */
  remote: NonEmptyString,
  storage: Schema.Literal("git"),
};

/** A git reference as the settings file keeps it, for everyone in the project. */
export const SharedGitReference = Schema.Struct(gitPlace);
export type SharedGitReference = typeof SharedGitReference.Type;

/**
 * A git repository, or a folder in it, agents read (ADR 0028): cloned for the person into their
 * folder, read-only, and refreshed on demand and before a chat when the copy is old. A GitHub
 * repository is cloned with the `gh` CLI's sign-in, where the person has one.
 */
export const GitReference = Schema.Struct({ ...gitPlace, ...personal });
export type GitReference = typeof GitReference.Type;

/** An S3-compatible bucket's folder, kept as a read-only copy in the person's folder. */
const s3Place = {
  ...copied,
  bucket: NonEmptyString,
  /** The storage's address, `https://…`; AWS's own for the region when absent. */
  endpoint: Schema.optional(NonEmptyString),
  /** The folder in the bucket (`guidelines/`); all of it when absent. */
  prefix: Schema.optional(Schema.String),
  region: Schema.optional(NonEmptyString),
  /** The person's keys, `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`, where they are. */
  secrets: Schema.optional(Schema.Array(SecretEntry)),
  storage: Schema.Literal("s3"),
};

/** The names of an S3 reference's keys, as AWS's tools name them. */
export const S3_KEYS = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"] as const;

/** An S3 reference as the settings file keeps it: the bucket, and where each person's key is. */
export const SharedS3Reference = Schema.Struct(s3Place);
export type SharedS3Reference = typeof SharedS3Reference.Type;

/**
 * An S3-compatible bucket, or a folder in it, agents read (ADR 0028), copied like a git
 * reference. Its credentials are the person's keys (`secrets`), or an AWS profile of theirs
 * (`profile`, from `~/.aws`) for a bucket of their own: a shared one takes keys from each
 * person's store.
 */
export const S3Reference = Schema.Struct({
  ...s3Place,
  ...personal,
  /** The AWS profile whose credentials it is read with, from the person's `~/.aws`. */
  profile: Schema.optional(NonEmptyString),
});
export type S3Reference = typeof S3Reference.Type;

export const Reference = Schema.Union([
  FolderReference,
  McpReference,
  GitReference,
  S3Reference,
]);
export type Reference = typeof Reference.Type;

/** A reference the settings file may keep, for everyone in the project. */
export const SharedReference = Schema.Union([
  SharedMcpReference,
  SharedGitReference,
  SharedS3Reference,
]);
export type SharedReference = typeof SharedReference.Type;

/** A reference that may be shared: every kind but a folder, which is a place on one computer. */
export type ShareableReference = GitReference | McpReference | S3Reference;

/** A reference kept as a read-only copy in the person's folder. */
export type CopyReference = GitReference | S3Reference;

/** A reference with keys: an MCP server's, or an S3 bucket's. */
export type KeyedReference = McpReference | S3Reference;

/** Whether a reference is kept as a copy chats read. */
export const isCopy = (reference: Reference): reference is CopyReference =>
  reference.storage === "git" || reference.storage === "s3";

/** Whether a reference has keys of its own. */
export const isKeyed = (reference: Reference): reference is KeyedReference =>
  reference.storage === "mcp" || reference.storage === "s3";

/** Whether a reference is kept in the settings file, for everyone in the project. */
export const isShared = (
  reference: Reference
): reference is ShareableReference =>
  reference.storage !== "folder" && reference.shared === true;

/** The host of an endpoint, and its port: `storage.example.com:9000`. */
const ENDPOINT_HOST_RE = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?([^/?#]+)/i;

/**
 * What a reference's keys are kept under in each person's store: an MCP server's name, or an S3
 * bucket's with its endpoint's host, so two folders of one bucket take the same keys and a bucket
 * of one name elsewhere takes its own.
 */
export const keysOwner = (
  reference:
    | { readonly name: string; readonly storage: "mcp" }
    | {
        readonly bucket: string;
        readonly endpoint?: string | undefined;
        readonly storage: "s3";
      }
): string => {
  if (reference.storage === "mcp") {
    return reference.name;
  }
  const match: RegExpExecArray | null = ENDPOINT_HOST_RE.exec(
    reference.endpoint ?? ""
  );
  const host = match?.[1]?.toLowerCase();
  return host === undefined
    ? `s3:${reference.bucket}`
    : `s3:${reference.bucket}@${host}`;
};

/** `acme/brand`: a GitHub repository by its owner and name, as a git reference's remote may be. */
export const GITHUB_REPOSITORY_RE = /^[\w.-]+\/[\w.-]+$/;

/** The name an MCP server reference may have: what chats and the store call it. */
export const MCP_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** The id each person keeps a secret of a reference under, in their own store. */
export const secretId = (
  projectId: string,
  reference: string,
  entry: string
): string => `${projectId}/${reference}/${entry}`;

/** A secret entry as it is written: where the secret is, with nothing the editor was told. */
export const keptEntry = ({ name, secret }: SecretEntry): SecretEntry =>
  secret === undefined ? { name } : { name, secret };

/**
 * A secret entry of a shared server as each person reads it: from their own store, under the id
 * the project, the server and the entry make, whatever the file says. A variable or a command a
 * shared file names would be read on every teammate's computer, and another id would send a key
 * kept for something else, so neither is taken. A secret given as itself is kept, to be moved.
 */
export const sharedEntry = (
  projectId: string | undefined,
  reference: string,
  entry: SecretEntry
): SecretEntry => {
  const value = entry.value === undefined ? {} : { value: entry.value };
  return entry.secret?.from === "store" && projectId !== undefined
    ? {
        name: entry.name,
        secret: {
          from: "store",
          id: secretId(projectId, reference, entry.name),
        },
        ...value,
      }
    : { name: entry.name, ...value };
};

/** A shared reference as the settings file keeps it: no switch, no secret, nothing told. */
export const sharedOf = (reference: ShareableReference): SharedReference => {
  switch (reference.storage) {
    case "git": {
      const { copy: _c, enabled: _e, shared: _s, ...kept } = reference;
      return kept;
    }
    case "s3": {
      const {
        copy: _c,
        enabled: _e,
        profile: _p,
        secrets,
        shared: _s,
        ...kept
      } = reference;
      return { ...kept, ...(secrets && { secrets: secrets.map(keptEntry) }) };
    }
    case "mcp": {
      const { enabled: _e, secrets, shared: _s, ...kept } = reference;
      return { ...kept, ...(secrets && { secrets: secrets.map(keptEntry) }) };
    }
    default:
      return reference satisfies never;
  }
};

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
  /** The shared references this person turned off, by name. */
  off: Schema.optional(Schema.Array(NonEmptyString)),
  /** The person's own references: folders, and the servers, repositories and buckets kept for them alone. */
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
