/**
 * The design skill the tool ships, `ultrapaint` (a release of `ultrapaint/skills`, read at startup,
 * see `source.ts`): one built-in skill. Its core, `SKILL.md`, holds every rule, the steps and the
 * table of kinds, and is what a design thread is told; its references (`references/…`) hold what a
 * rule line cannot, read when the core names them. Its heading is the skill's title, the paragraph
 * after it the summary.
 *
 * The skill is written for any web interface, in the web's terms: it names nothing of the editor
 * but its own name (ADR 0022). What an agent may have beyond files and a reply is a capability its
 * "Where you work" names, and what the editor gives for each is the briefing's to say
 * (`skillTerms`). So every agent reads the same words, with the editor's tools or without them.
 *
 * Its files are written whole to the user's cache (`dirOf`), which the agent sandbox lets agents
 * read, and every `` `references/…` `` the skill says is named where that folder, or an MCP
 * client's `skill://ultrapaint`, has the file (`naming`): every path an agent sees is there.
 */

import { DESIGN_SKILL, SKILL_ROOT_URI } from "@ultrapaint/contracts/skills";
import { hashContent } from "../hash.ts";
import type { SkillSource } from "./source.ts";

/** The core's path in the skill. */
export const CORE_FILE = "SKILL.md";

/** How each match of a Figma file's pieces to the design system is decided: the editor's own. */
export const FIGMA_REFERENCE = "references/system/figma.md";

/** How the skill names a file of its references (`` `references/layout.md` ``). */
export const REFERENCES_MENTION = "`references/";

/**
 * A text of the skill, each file of its references named under `root`, where the skill's files
 * are: a folder (`dirOf`), or `skill://ultrapaint` for an MCP client.
 */
export const naming = (text: string, root: string) =>
  text.replaceAll(REFERENCES_MENTION, `\`${root}/references/`);

/**
 * Where this machine keeps every design skill written out for agents to read: the user's cache,
 * one directory per content under it (`DesignSkillContent.dirOf`), which the agent sandbox lets
 * agents read.
 */
export const skillsCacheOf = (
  home: string,
  join: (...parts: string[]) => string
) => join(home, ".cache", "ultrapaint", "skills");

/** A design skill as the editor has it, worked out once from its files (`designSkillOf`). */
export interface DesignSkillContent {
  /** The core: every rule, the steps, the table of kinds. */
  readonly core: string;
  /** When to use the skill, as its `SKILL.md`'s front matter says it. */
  readonly description: string;
  /**
   * Where this machine keeps the skill written out for agents to read: a directory of the user's
   * cache (`skillsCacheOf`) named by the skill's content, so two versions of it, the tool's and a
   * project's copy, do not mix theirs. The agent sandbox lets agents read it.
   */
  readonly dirOf: (
    home: string,
    join: (...parts: string[]) => string
  ) => string;
  /**
   * The editor's own references (ADR 0022), by their path under `references/`
   * (`system/figma.md`): added to a project's copy as to Ultrapaint's.
   */
  readonly editorReferences: Readonly<Record<string, string>>;
  /**
   * Every file of the skill as the editor has it, by its path in it: `SKILL.md` and each
   * `references/…`, the editor's own among them, in path order.
   */
  readonly files: Readonly<Record<string, string>>;
  /** Every file of the skill as an agent reads it under `root`, each file it names named there. */
  readonly filesAt: (root: string) => readonly (readonly [string, string])[];
  /**
   * The skill as a repository keeps it for agents outside the tool (`skills.install`): `SKILL.md`
   * with its front matter, by which agents choose it and which says its licence and release, and
   * its references, named as the core names them, beside it. The editor's own references stay
   * out: only the editor's tasks name them.
   */
  readonly installedFiles: readonly (readonly [string, string])[];
  /** The references' paths in the skill (`references/kinds/dialog.md`), in path order. */
  readonly references: readonly string[];
  /**
   * Every file of the skill as an MCP client reads it, under `skill://ultrapaint` (ADR 0003): each
   * file it names named there, and `SKILL.md` with its front matter, which the Skills extension
   * lists the skill by and checks the file against.
   */
  readonly servedFiles: { readonly [CORE_FILE]: string } & Readonly<
    Record<string, string>
  >;
  /**
   * The release the skill's front matter says it is (`metadata.version`, `0.1.0`); none for a
   * folder that says none.
   */
  readonly version?: string;
}

/** The references of a skill by their path in it (`references/kinds/dialog.md`). */
const inReferences = (files: Readonly<Record<string, string>>) =>
  Object.entries(files).map(
    ([file, text]) => [`references/${file}`, text] as const
  );

/** The design skill as the editor has it, from its files as read (`readSkillSource`). */
export const designSkillOf = (source: SkillSource): DesignSkillContent => {
  const { core, description, license, version } = source;
  const files: Readonly<Record<string, string>> = {
    [CORE_FILE]: core,
    ...Object.fromEntries(
      [
        ...inReferences(source.references),
        ...inReferences(source.editorReferences),
      ].sort(([a], [b]) => a.localeCompare(b))
    ),
  };
  /** The editor's own references (ADR 0022), by their path in the skill: never installed. */
  const editorOnly: ReadonlySet<string> = new Set(
    inReferences(source.editorReferences).map(([file]) => file)
  );
  /** The front matter agents choose the skill by: its name and when to use it. */
  const chosenBy = `name: ${DESIGN_SKILL}\ndescription: ${JSON.stringify(description)}\n`;
  /** The core with the front matter agents choose the skill by, as an MCP client reads it. */
  const withFrontMatter = (text: string) => `---\n${chosenBy}---\n\n${text}`;
  /**
   * The core as a repository keeps it: the same front matter, and the licence and release the
   * skill's own says, so a copy says what it is.
   */
  const installedCore = `---\n${chosenBy}${
    license === undefined ? "" : `license: ${license}\n`
  }${
    version === undefined
      ? ""
      : `metadata:\n  version: ${JSON.stringify(version)}\n`
  }---\n\n${core}`;
  const filesAt = (root: string) =>
    Object.entries(files).map(
      ([file, text]) => [file, naming(text, root)] as const
    );
  const hash = hashContent(JSON.stringify(files));
  return {
    core,
    description,
    dirOf: (home, join) => join(skillsCacheOf(home, join), hash),
    editorReferences: source.editorReferences,
    files,
    filesAt,
    installedFiles: Object.entries(files)
      .filter(([file]) => !editorOnly.has(file))
      .map(([file, text]) => [file, file === CORE_FILE ? installedCore : text]),
    references: Object.keys(files).filter((file) => file !== CORE_FILE),
    servedFiles: {
      ...Object.fromEntries(filesAt(SKILL_ROOT_URI)),
      [CORE_FILE]: withFrontMatter(naming(core, SKILL_ROOT_URI)),
    },
    ...(version === undefined ? {} : { version }),
  };
};
