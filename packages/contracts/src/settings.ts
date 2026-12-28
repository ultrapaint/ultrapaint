import { Schema } from "effect";
import { NonEmptyString, RepoRelativePath } from "./base.ts";
import { ReviewSettings } from "./review.ts";
import { SkillsConfig } from "./skills.ts";
import {
  CodeSource,
  REPOSITORY_CODE,
  Reference,
  SharedReference,
} from "./sources.ts";
import { StyleSystemId } from "./tokens.ts";

/**
 * The colours a project's icon is drawn in (ADR 0005), by name: the editor gives each its value,
 * the same in every client.
 */
export const PROJECT_ICON_COLORS = [
  "blue",
  "teal",
  "green",
  "yellow",
  "orange",
  "red",
  "pink",
  "violet",
  "grey",
] as const;
export const ProjectIconColor = Schema.Literals(PROJECT_ICON_COLORS);
export type ProjectIconColor = typeof ProjectIconColor.Type;

/**
 * The icon a project is given (ADR 0005): an icon of the set (Lucide's, by its name) in one of the
 * colours, or an image file of the project, by its path from the project's folder.
 */
export const ProjectIcon = Schema.Union([
  Schema.Struct({
    color: ProjectIconColor,
    kind: Schema.Literal("icon"),
    name: NonEmptyString,
  }),
  Schema.Struct({ kind: Schema.Literal("file"), path: RepoRelativePath }),
]);
export type ProjectIcon = typeof ProjectIcon.Type;

/** One theme of the editor's colours: its background, its accent and its contrast (ADR 0013). */
const EditorColorsTheme = Schema.Struct({
  accent: Schema.String,
  background: Schema.String,
  contrast: Schema.Number,
});

/**
 * The editor's colours as they are chosen (ADR 0013): one of the colour presets the editor offers, by
 * its id, or `custom` with the chooser's own background, accent and contrast for each theme. The
 * editor checks every value as it reads them, and draws its default for one it cannot read.
 */
export const EditorColors = Schema.Struct({
  colorPreset: Schema.String,
  customColorPreset: Schema.optional(
    Schema.NullOr(
      Schema.Struct({ dark: EditorColorsTheme, light: EditorColorsTheme })
    )
  ),
});
export type EditorColors = typeof EditorColors.Type;

const common = {
  /**
   * Whether a token changed in the design is written to the code at once (`auto`) or waits in
   * Sync for an export (`manual`, the default): the design holds the values (ADR 0013).
   */
  codeTokens: Schema.optional(Schema.Literals(["manual", "auto"])),
  /**
   * The editor's colours for everyone who opens the project (ADR 0013), over each person's own;
   * a person may still pick their own for the project. Each person's own when absent.
   */
  editorColors: Schema.optional(EditorColors),
  /**
   * The project's icon on its tab and in the sidebar (ADR 0005); the default when absent: the
   * project's favicon, else its name's initial in a colour.
   */
  icon: Schema.optional(ProjectIcon),
  /**
   * The problems the team chose to leave as they are (ADR 0016), by the editor's id for each: no
   * longer listed in Problems for anyone on the project. A problem that changes is a new one.
   */
  ignoredProblems: Schema.optional(Schema.Array(Schema.String)),
  /**
   * Keeps a PNG of every page on this computer only, in the project's state directory, drawn
   * again as `pagePngs` says, which wins where both are true (ADR 0009). Off when absent.
   */
  localPagePngs: Schema.optional(Schema.Boolean),
  /** The project's name on its tab and in the sidebar (ADR 0005); its folder's when absent. */
  name: Schema.optional(Schema.String),
  /**
   * Writes a brief of every page beside its file (`orders.page.md`): what an agent without the
   * editor builds it from, written again when what it says changes: the page, its widths, themes
   * and states, its notes and comments, its components, the values of its tokens, whether the
   * project has a `DESIGN.md` (ADR 0017). Off when absent.
   */
  pageBriefs: Schema.optional(Schema.Boolean),
  /**
   * Keeps a PNG of every page in the repository, beside its file (`orders.page.png`), drawn again
   * whenever the page, its frame or the design system changes (ADR 0009). Off when absent.
   */
  pagePngs: Schema.optional(Schema.Boolean),
  /**
   * How designs are reviewed (ADR 0020): the level's settings and the review models, shared with
   * the team. The defaults (Standard, the strongest model of each agent) when absent.
   */
  review: Schema.optional(ReviewSettings),
  /**
   * Which design skills agents are not told (all of them apply when absent), and whether a design
   * thread is told them whole or by their summaries.
   */
  skills: Schema.optional(SkillsConfig),
  /** What the tokens and classes are written in; `tailwind-v4` when absent (ADR 0013). */
  styleSystem: Schema.optional(StyleSystemId),
};

/** The settings the server runs with and the editor edits. Every path is resolved. */
export const Settings = Schema.Struct({
  ...common,
  /**
   * The project's code sources (ADR 0028): the repository's when nothing else is said, none for a
   * project of designs only.
   */
  code: Schema.Array(CodeSource),
  /** Directory holding the screens, relative to the repository. */
  designsDir: RepoRelativePath,
  /**
   * The project's id (ADR 0028), written in its settings file on its first save: the person's
   * layer over the project is kept under it, so it survives a move or a second clone.
   */
  id: Schema.optional(NonEmptyString),
  /**
   * The references chats are given (ADR 0028): those shared in the settings file, then the
   * person's own, from their layer.
   */
  references: Schema.Array(Reference),
  /** Absolute path of the target repository. */
  repoPath: Schema.String,
});
export type Settings = typeof Settings.Type;

/**
 * The same settings as they are written to disk: `ultrapaint.config.json` in a repository, or the
 * `settings.json` of a home directory. A file that lives in the repository is shared, so its
 * `repoPath` is relative to the file's directory and may be left out when it is that directory.
 * Everything with an obvious default may be left out of a hand-written file. A field that is no
 * setting any more (`providersModule`, which nothing draws since ADR 0015; `framework` and
 * `storybookUrl`, which nothing read, ADR 0001; `theme` and `componentPackages`, which nothing
 * honoured) is dropped as it is read.
 *
 * The code was once one application and its folders (`resolveFrom`, `libraryDirs`,
 * `stylesheets`, and before ADR 0013 `hostCss`): read as the repository's code source when `code`
 * is absent, never written (ADR 0028).
 */
export const ProjectConfig = Schema.Struct({
  ...common,
  $schema: Schema.optional(Schema.String),
  code: Schema.optional(Schema.Array(CodeSource)),
  designsDir: RepoRelativePath,
  hostCss: Schema.optional(Schema.Array(Schema.String)),
  id: Schema.optional(NonEmptyString),
  libraryDirs: Schema.optional(Schema.Array(RepoRelativePath)),
  /**
   * The references everyone in the project is given (ADR 0028): MCP servers, git repositories and
   * S3 buckets, each person with their own keys.
   */
  references: Schema.optional(Schema.Array(SharedReference)),
  repoPath: Schema.optional(Schema.String),
  resolveFrom: Schema.optional(RepoRelativePath),
  stylesheets: Schema.optional(Schema.Array(Schema.String)),
});
export type ProjectConfig = typeof ProjectConfig.Type;

/**
 * The file of the repository an old `hostCss` entry names, from the root: it was written relative
 * to `<designsDir>/.ultrapaint`, where the preview was once generated. A package's stylesheet
 * (`@acme/ui/styles.css`) is named as it is.
 */
const fromHostCss = (designsDir: string, spec: string): string => {
  if (!spec.startsWith(".")) {
    return spec;
  }
  const parts: string[] = [];
  for (const segment of `${designsDir}/.ultrapaint/${spec}`.split("/")) {
    if (segment === ".." && parts.length > 0) {
      parts.pop();
    } else if (segment !== "" && segment !== "." && segment !== "..") {
      parts.push(segment);
    }
  }
  return parts.join("/");
};

/**
 * The stylesheets an old configuration names, from the repository's root (ADR 0013): its
 * `stylesheets`, or else its `hostCss`, read from where it was relative to.
 */
export const stylesheetsOf = (config: ProjectConfig): readonly string[] =>
  config.stylesheets ??
  (config.hostCss ?? []).map((spec) => fromHostCss(config.designsDir, spec));

/** Where the PNG of every page is kept (ADR 0009). */
export type PagePngsPlace = "computer" | "off" | "repository";

/** The place the settings name: the repository where they name both. */
export const pagePngsPlace = ({
  localPagePngs,
  pagePngs,
}: Pick<ProjectConfig, "localPagePngs" | "pagePngs">): PagePngsPlace => {
  if (pagePngs === true) {
    return "repository";
  }
  return localPagePngs === true ? "computer" : "off";
};

/**
 * The settings that name the place: one of the two, and neither when off. This computer has one
 * of its own, so version 1.0.0, which does not know it, opens the project with PNGs off.
 */
export const pagePngsSettings = (place: PagePngsPlace) => ({
  localPagePngs: place === "computer" ? true : undefined,
  pagePngs: place === "repository" ? true : undefined,
});

/**
 * The code sources a configuration names (ADR 0028): its `code`, or else the repository's, with
 * the application, the component folders and the stylesheets it named before.
 */
export const codeOf = (config: ProjectConfig): readonly CodeSource[] =>
  config.code ?? [
    {
      apps: config.resolveFrom === undefined ? [] : [config.resolveFrom],
      components: config.libraryDirs ?? [],
      path: ".",
      stylesheets: stylesheetsOf(config),
    },
  ];

/** File name looked for from the working directory upwards when no `--config` is given. */
export const CONFIG_FILE_NAME = "ultrapaint.config.json";

/** What the file was called before: still read, never written by a new save. */
export const LEGACY_CONFIG_FILE_NAME = "ultrapaint.json";

/** The names looked for in each directory, the one that wins first. */
export const CONFIG_FILE_NAMES = [
  CONFIG_FILE_NAME,
  LEGACY_CONFIG_FILE_NAME,
] as const;

/** Where pages go when the repository has no designs directory yet. */
export const DEFAULT_DESIGNS_DIR = "docs/designs";

export const defaultSettings = (repoPath: string): Settings => ({
  code: [REPOSITORY_CODE],
  designsDir: DEFAULT_DESIGNS_DIR,
  references: [],
  repoPath,
});

export const SettingsValidation = Schema.Struct({
  ok: Schema.Boolean,
  problems: Schema.Array(Schema.String),
});
export type SettingsValidation = typeof SettingsValidation.Type;

/**
 * Where the server keeps what it knows.
 * - `managed`: a home directory (`--home`) with its own settings file and state.
 * - `file`: a configuration file the user passed or that was found in the repository; the
 *   other state sits in a `.ultrapaint` directory next to it.
 * - `ephemeral`: started without a configuration; nothing outlives the process.
 */
const StorageMode = Schema.Literals(["managed", "file", "ephemeral"]);

export const StorageInfo = Schema.Struct({
  /** File the settings are read from and written to; absent when nothing is saved. */
  configPath: Schema.optional(Schema.String),
  /**
   * Folder the first-run setup should propose: the config's directory, or the git root around
   * the working directory, or the working directory when it is in no repository.
   */
  defaultRepoPath: Schema.optional(Schema.String),
  mode: StorageMode,
  /**
   * An unsaved session that writes `ultrapaint.config.json` into its folder on the first change
   * the person makes (ADR 0007). Absent in a run started with `--ephemeral`, which never saves.
   */
  saveOnChange: Schema.optional(Schema.Boolean),
  /** An unsaved session the command keeps across restarts of the server, until it stops. */
  session: Schema.optional(Schema.Boolean),
});
export type StorageInfo = typeof StorageInfo.Type;

export const PersistInput = Schema.Struct({
  /** Absolute path of the configuration file to create. */
  configPath: Schema.String,
  /** Replace a file that is already there. */
  overwrite: Schema.optional(Schema.Boolean),
  settings: Settings,
});
export type PersistInput = typeof PersistInput.Type;

export const PersistResult = Schema.Struct({
  /** How to start the tool against the saved file next time. */
  command: Schema.optional(Schema.String),
  configPath: Schema.optional(Schema.String),
  validation: SettingsValidation,
});
export type PersistResult = typeof PersistResult.Type;

/**
 * An unsaved session's settings written into its folder on the first change (ADR 0007): where
 * they went, or why they were not.
 */
export const SavedOnChange = Schema.Struct({
  configPath: Schema.optional(Schema.String),
  problems: Schema.Array(Schema.String),
});
export type SavedOnChange = typeof SavedOnChange.Type;

/** The file in the person's folder (`~/.ultrapaint`) their profile is kept in. */
export const PROFILE_FILE = "profile.json";

/**
 * How the editor tells the person of an agent that finished, stopped or asks while they are not
 * looking (Settings › General › Notifications): nothing, a notification, a sound, or both. Kept
 * in the profile's preferences, under `appearance.notifications`; the desktop app reads it to
 * tell of the projects not on screen (ADR 0005).
 */
export const Notifications = Schema.Literals([
  "off",
  "notification",
  "sound",
  "both",
]);
export type Notifications = typeof Notifications.Type;

/**
 * Who the user is to the tool, wherever they work: kept in the user's own directory, never in a
 * project's configuration, which a team shares.
 */
export const UserProfile = Schema.Struct({
  /** Signs comments and draws the avatar when git gives no name. */
  displayName: Schema.optional(Schema.String),
  /**
   * Whether every review's findings go to the findings log in the user's own directory
   * (`~/.ultrapaint/findings/`), in every project (ADR 0020). The person's choice, since the log is theirs.
   */
  keepFindings: Schema.optional(Schema.Boolean),
  /**
   * How the editor looks and behaves for the person, in every project (ADR 0004): the theme, the
   * accent, the text size, the shortcuts they changed… by the editor's own names. The editor
   * owns their shape and reads each value as it would a value it kept itself, dropping what it
   * can't read; the server keeps them as they come. A request's preferences are merged into
   * the kept ones, one name at a time.
   */
  preferences: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  /**
   * Whether the agents the editor starts on this computer run in the operating system's sandbox
   * (ADR 0002). Absent is on; the person turns it off, never a project, which could turn
   * off the sandbox of whoever opens it. An agent started since the change follows it.
   */
  sandbox: Schema.optional(Schema.Boolean),
});
export type UserProfile = typeof UserProfile.Type;
