/**
 * The design skill the tool ships, `ultrapaint` (`skills/ultrapaint/`, see `render.ts`): one
 * built-in skill. Its core, `SKILL.md`, holds every rule, the steps and the table of kinds, and is
 * what a design thread is told; its references (`references/…`) hold what a rule line cannot, read
 * when the core names them. Its heading is the skill's title, the paragraph after it the summary.
 *
 * The skill is written for any web interface, in the web's terms: it names nothing of the editor
 * but its own name (ADR 0022). What an agent may have beyond files and a reply is a capability its
 * "Where you work" names, and what the editor gives for each is the briefing's to say
 * (`skillTerms`). So every agent reads the same words, with the editor's tools or without them.
 *
 * Its files are written whole to the user's cache (`skillDirOf`), which the agent sandbox lets
 * agents read, and every `` `references/…` `` the skill says is named where that folder, or an MCP
 * client's `skill://ultrapaint`, has the file (`naming`): every path an agent sees is there.
 */

import { DESIGN_SKILL, SKILL_ROOT_URI } from "@ultrapaint/contracts/skills";
import { hashContent } from "../hash.ts";
import { designSkill } from "./design.generated.ts";

/** The core's path in the skill. */
export const CORE_FILE = "SKILL.md";

/** The core: every rule, the steps, the table of kinds. */
export const coreText = designSkill.router;

/** The references of a skill by their path in it (`references/kinds/dialog.md`). */
const inReferences = (files: Readonly<Record<string, string>>) =>
  Object.entries(files).map(
    ([file, text]) => [`references/${file}`, text] as const
  );

/** The editor's own references (ADR 0022), by their path in the skill: never installed. */
const editorOnly: ReadonlySet<string> = new Set(
  inReferences(designSkill.editorReferences).map(([file]) => file)
);

/** How each match of a Figma file's pieces to the design system is decided: the editor's own. */
export const FIGMA_REFERENCE = "references/system/figma.md";

/**
 * Every file of the skill as the editor has it, by its path in it: `SKILL.md` and each
 * `references/…`, the editor's own among them, in path order.
 */
export const skillFiles: Readonly<Record<string, string>> = {
  [CORE_FILE]: designSkill.router,
  ...Object.fromEntries(
    [
      ...inReferences(designSkill.references),
      ...inReferences(designSkill.editorReferences),
    ].sort(([a], [b]) => a.localeCompare(b))
  ),
};

/** The references' paths in the skill (`references/kinds/dialog.md`), in path order. */
export const referenceFiles: readonly string[] = Object.keys(skillFiles).filter(
  (file) => file !== CORE_FILE
);

/**
 * Where this machine keeps the skill written out for agents to read: the user's cache, one
 * directory per version of it, so two versions of the tool do not mix theirs. The agent sandbox
 * lets agents read it.
 */
export const skillDirOf = (
  home: string,
  join: (...parts: string[]) => string
) =>
  join(
    home,
    ".cache",
    "ultrapaint",
    "skills",
    hashContent(JSON.stringify(skillFiles))
  );

/** When to use the skill, as its `SKILL.md`'s front matter says it. */
export const skillDescription = designSkill.description;

/**
 * The skill as a repository keeps it for agents outside the tool (`skills.install`): `SKILL.md`
 * with its front matter, by which agents choose it, and its references, named as the core names
 * them, beside it. The editor's own references stay out: only the editor's tasks name them.
 */
export const installedSkillFiles = (): readonly (readonly [string, string])[] =>
  Object.entries(skillFiles)
    .filter(([file]) => !editorOnly.has(file))
    .map(([file, text]) => [
      file,
      file === CORE_FILE ? withFrontMatter(text) : text,
    ]);

/** The core with the front matter agents choose the skill by: its name and when to use it. */
const withFrontMatter = (core: string) =>
  `---\nname: ${DESIGN_SKILL}\ndescription: ${JSON.stringify(skillDescription)}\n---\n\n${core}`;

/** How the skill names a file of its references (`` `references/layout.md` ``). */
export const REFERENCES_MENTION = "`references/";

/**
 * A text of the skill, each file of its references named under `root`, where the skill's files
 * are: a folder (`skillDirOf`), or `skill://ultrapaint` for an MCP client.
 */
export const naming = (text: string, root: string) =>
  text.replaceAll(REFERENCES_MENTION, `\`${root}/references/`);

/** Every file of the skill as an agent reads it under `root`, each file it names named there. */
export const skillFilesAt = (root: string) =>
  Object.entries(skillFiles).map(
    ([file, text]) => [file, naming(text, root)] as const
  );

/**
 * Every file of the skill as an MCP client reads it, under `skill://ultrapaint` (ADR 0003): each
 * file it names named there, and `SKILL.md` with its front matter, which the Skills extension
 * lists the skill by and checks the file against.
 */
export const servedSkillFiles: { readonly [CORE_FILE]: string } & Readonly<
  Record<string, string>
> = {
  ...Object.fromEntries(skillFilesAt(SKILL_ROOT_URI)),
  [CORE_FILE]: withFrontMatter(naming(coreText, SKILL_ROOT_URI)),
};
