/**
 * Design skills: the craft guidance every agent is told before it designs, what applies to any
 * product, as opposed to `DESIGN.md`, which is this product's own conventions and comes after
 * them.
 *
 * The tool ships one, the design skill `ultrapaint`, a release of `ultrapaint/skills` that it pins:
 * its core (`SKILL.md`, every rule and the steps) and its references (`references/…`, read when the
 * core sends the agent there), on unless the settings turn it off. A project that keeps a copy of
 * it in its repository may have its agents told that copy instead (`skills.designSkill`). A
 * project may hold skills of its own (ADR 0022): a folder with a `SKILL.md` in `.claude/skills/`,
 * `.agents/skills/` or `skills/`, each found and listed, and told only once the settings turn it
 * on. The designs directory holds designs only. A skill's title and summary are its front
 * matter's `name` and `description`, else its first heading and the paragraph after it. The
 * design skill can be saved into the repository for agents outside the tool (`skills.install`).
 */
import { Schema } from "effect";

/**
 * Where agents' skill folders are kept in a repository, each skill a folder with its `SKILL.md`:
 * Claude Code's, the open Agent Skills' and a plain `skills/`.
 */
export const SKILL_FOLDERS = [
  ".claude/skills",
  ".agents/skills",
  "skills",
] as const;

/** The file a skill folder is told by. */
export const SKILL_FILE = "SKILL.md";

/** Where the design skill can be saved in a repository: for Claude Code, or other agents. */
export const SkillInstallFolder = Schema.Literals([
  ".claude/skills",
  ".agents/skills",
]);
export type SkillInstallFolder = typeof SkillInstallFolder.Type;

/**
 * The command that installs the design skill for agents outside the tool, from its own repository
 * (`ultrapaint/skills`), with the open skills installer.
 */
export const SKILL_INSTALL_COMMAND = "npx skills add ultrapaint/skills";

const SkillSource = Schema.Literals(["built-in", "project"]);

export const Skill = Schema.Struct({
  /**
   * A project skill's other `SKILL.md` paths: folders linked to the one it is listed by (a skills
   * pack in `.agents/skills`, linked into `.claude/skills`). The settings and a chat's choice may
   * name it by any of them.
   */
  aliases: Schema.optional(Schema.Array(Schema.String)),
  /** On in the settings: agents are told it. */
  enabled: Schema.Boolean,
  /** Repo-relative path of a project skill's `SKILL.md`: what `skills.enabled` names. */
  file: Schema.optional(Schema.String),
  /**
   * `ultrapaint` for the design skill; a project skill's folder name, numbered when two share
   * one: its MCP resource's name.
   */
  name: Schema.String,
  source: SkillSource,
  /** The first paragraph after the title, or the first line when there is no title. */
  summary: Schema.String,
  /** The whole markdown, title included, as agents are told it. */
  text: Schema.String,
  title: Schema.String,
  /**
   * The design skill's release, as its `SKILL.md`'s front matter says it (`metadata.version`,
   * `0.1.0`); none for a skill that says none, such as a folder `ULTRAPAINT_SKILL_DIR` names.
   */
  version: Schema.optional(Schema.String),
});
export type Skill = typeof Skill.Type;

/**
 * Whose design skill a project's agents are told (ADR 0022): Ultrapaint's own, the release this
 * editor carries (`ultrapaint`, the default), or the copy the project keeps in its repository
 * (`project`, found by `DESIGN_SKILL_COPIES`), with the editor's own references added either way.
 */
export const DesignSkillChoice = Schema.Literals(["ultrapaint", "project"]);
export type DesignSkillChoice = typeof DesignSkillChoice.Type;

/**
 * The project's copy of the design skill, as this editor reads it: checked by what it says, never
 * by its number (ADR 0022).
 */
export const DesignSkillCopy = Schema.Struct({
  /** Its folder, repository-relative (`.agents/skills/ultrapaint`). */
  folder: Schema.String,
  /**
   * The files the editor reads in the skill that this copy lacks (`references/review.md`): what
   * needs one goes on without it.
   */
  missing: Schema.Array(Schema.String),
  /**
   * The file of it that can't be read, or that is no skill's (`SKILL.md` without its description),
   * by its path in the repository, when there is one: then agents are told Ultrapaint's.
   */
  unreadable: Schema.optional(Schema.String),
  /**
   * The capabilities its "Where you work" names that this editor gives nothing for (`a
   * sketchpad`): an agent is told the name and no way to have it.
   */
  unsupported: Schema.Array(Schema.String),
  /** The release its front matter says it is (`metadata.version`), if it says one. */
  version: Schema.optional(Schema.String),
});
export type DesignSkillCopy = typeof DesignSkillCopy.Type;

export const SkillList = Schema.Struct({
  /** The project's copy of the design skill the settings can choose, when it keeps one. */
  copy: Schema.optional(DesignSkillCopy),
  /** The folders of the repository holding a copy of the design skill (`.claude/skills/ultrapaint`). */
  installed: Schema.Array(Schema.String),
  skills: Schema.Array(Skill),
});
export type SkillList = typeof SkillList.Type;

/** The design skill the tool ships, by the name the settings turn it off with. */
export const DESIGN_SKILL = "ultrapaint";

/** The folder the design skill is saved in under `into` (`.agents/skills/ultrapaint`). */
export const designSkillFolder = (into: SkillInstallFolder) =>
  `${into}/${DESIGN_SKILL}`;

/**
 * Where a project's copy of the design skill is looked for, in this order: the first folder
 * holding a `SKILL.md` is the copy the settings can choose.
 */
export const DESIGN_SKILL_COPIES: readonly string[] = (
  [".agents/skills", ".claude/skills"] as const
).map(designSkillFolder);

/** The folder under which `copy` is saved, when it is one the design skill is saved in. */
export const installFolderOf = (copy: string): SkillInstallFolder | undefined =>
  SkillInstallFolder.literals.find((into) => designSkillFolder(into) === copy);

/** The MCP resources' root: the design skill's files are under it as they are in its folder. */
export const SKILL_ROOT_URI = `skill://${DESIGN_SKILL}`;

/**
 * Where an agent with the editor's tools reads a skill as an MCP resource: a project's skill by
 * its name (`skill://ultrapaint/voice`), a file of the design skill by its path in it
 * (`skill://ultrapaint/SKILL.md`, `skill://ultrapaint/references/kinds/dialog.md`).
 */
export const skillUri = (nameOrPath: string) =>
  `${SKILL_ROOT_URI}/${nameOrPath}`;

/**
 * How a design thread's briefing tells the skills: the design skill's core whole, its references
 * read as the core sends the agent to them (`router`, the default, ADR 0022); the core and every
 * reference whole (`full`); or each skill by its title and summary with where to read it whole
 * (`summaries`), which an agent does before the work a skill is about. A project's own skills
 * are told whole but at `summaries`.
 */
export const SkillsBriefing = Schema.Literals(["full", "summaries", "router"]);
export type SkillsBriefing = typeof SkillsBriefing.Type;

/**
 * The skills part of the settings, the project's defaults for its chats: the project's own skills
 * that are told (none when absent), whether the design skill is not and whose it is, and how they
 * are told.
 */
export const SkillsConfig = Schema.Struct({
  /** `router` when absent. */
  briefing: Schema.optional(SkillsBriefing),
  /** Whose design skill is told: Ultrapaint's when absent (`DesignSkillChoice`). */
  designSkill: Schema.optional(DesignSkillChoice),
  /** `ultrapaint` here turns the design skill off. */
  disabled: Schema.optional(Schema.Array(Schema.String)),
  /** The project's own skills told to its chats, by their files' repo-relative paths. */
  enabled: Schema.optional(Schema.Array(Schema.String)),
});
export type SkillsConfig = typeof SkillsConfig.Type;

const FRONT_MATTER_RE = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

/** A skill file's markdown after the front matter it may open with. */
export const parseSkillFile = (text: string): { readonly body: string } => ({
  body: text.replace(FRONT_MATTER_RE, ""),
});

const TITLE_RE = /^#\s+(.+?)\s*$/;
const FIELD_RE = /^([A-Za-z_-]+):\s*(.*)$/;
const LINE_BREAK_RE = /\r?\n/;
const INDENTED_RE = /^\s+\S/;
/** A front matter value folded or kept over the lines after it, or none on its line. */
const BLOCK_VALUES = new Set([">", "|", ">-", "|-", ""]);
const QUOTED_RE = /^(["'])(.*)\1$/;

/** What a skill file's front matter says of it, as the open skill format writes each. */
export interface SkillFrontMatter {
  /** When to use it, as agents choose skills by it. */
  readonly description?: string;
  /** The licence it is under (`MIT`). */
  readonly license?: string;
  readonly name?: string;
  /** The release it is, as `metadata.version` says it (`0.1.0`). */
  readonly version?: string;
}

/** A front matter value without the quotes it may be written in. */
const unquoted = (value: string) => {
  const quoted: RegExpExecArray | null = QUOTED_RE.exec(value.trim());
  return (quoted === null ? value : (quoted[2] ?? "")).trim();
};

/** The indented lines after the `at`th, the value or map that field holds. */
const indentedAfter = (lines: readonly string[], at: number) => {
  const block: string[] = [];
  for (const next of lines.slice(at + 1)) {
    if (!INDENTED_RE.test(next)) {
      break;
    }
    block.push(next.trim());
  }
  return block;
};

/** The `version` a `metadata` map holds, written on the indented lines after `metadata:`. */
const metadataVersion = (entries: readonly string[]) => {
  for (const entry of entries) {
    const inner: RegExpExecArray | null = FIELD_RE.exec(entry);
    if (inner?.[1] === "version") {
      return inner[2] ?? "";
    }
  }
  return "";
};

/**
 * A skill file's front matter: its `name`, `description` and `license`, each a value on its line,
 * quoted or not, the first two also folded over the indented lines after it (`>`, `|`); and the
 * `version` its `metadata` map holds, on the indented lines after `metadata:`.
 */
export const skillFrontMatter = (text: string): SkillFrontMatter => {
  const block: RegExpExecArray | null = FRONT_MATTER_RE.exec(text);
  if (block === null) {
    return {};
  }
  const lines = block[0].split(LINE_BREAK_RE).slice(1, -1);
  const out: { -readonly [K in keyof SkillFrontMatter]: SkillFrontMatter[K] } =
    {};
  /** A field's value, kept when it says something. */
  const take = (key: keyof SkillFrontMatter, value: string) => {
    const said = unquoted(value);
    if (said !== "") {
      out[key] = said;
    }
  };
  lines.forEach((line, i) => {
    const field: RegExpExecArray | null = FIELD_RE.exec(line);
    if (field === null) {
      return;
    }
    const [, key = "", raw = ""] = field;
    const value = raw.trim();
    if (key === "metadata" && value === "") {
      take("version", metadataVersion(indentedAfter(lines, i)));
    } else if (key === "license") {
      take("license", value);
    } else if (key === "name" || key === "description") {
      take(
        key,
        BLOCK_VALUES.has(value) ? indentedAfter(lines, i).join(" ") : value
      );
    }
  });
  return out;
};

/** What a skill's markdown says about itself, the same way for a shipped one and a file. */
export const describeSkill = (
  name: string,
  text: string
): { readonly summary: string; readonly title: string } => {
  const lines = text.split("\n");
  const titleAt = lines.findIndex((line) => TITLE_RE.test(line));
  const heading: RegExpExecArray | null =
    titleAt >= 0 ? TITLE_RE.exec(lines[titleAt] ?? "") : null;
  const title = heading?.[1] ?? name;
  const rest = lines.slice(titleAt + 1);
  const start = rest.findIndex((line) => line.trim() !== "");
  if (start < 0) {
    return { summary: "", title };
  }
  const paragraph: string[] = [];
  for (const line of rest.slice(start)) {
    if (line.trim() === "") {
      break;
    }
    paragraph.push(line.trim());
  }
  return { summary: paragraph.join(" "), title };
};
