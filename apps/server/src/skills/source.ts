/**
 * The design skill's files, as the server reads them once at startup (ADR 0022). The skill is one
 * folder in the Agent Skills layout, `skills/ultrapaint/` in the `ultrapaint/skills` repository,
 * which the server takes at the release `apps/server/package.json` pins (`@ultrapaint/skills`):
 * its `SKILL.md`, the core an agent is always told (every rule, the steps, the kinds of screen and
 * page), and `references/`, what the core sends the agent to read when a screen reaches it
 * (`layout.md`, `kinds/dialog.md`, `system/foundations.md`…). The editor's copy adds the
 * references only its own tasks name, kept beside this module in `editor/` (`system/figma.md`,
 * which `/import-figma` and `/sync figma` follow); the published skill has none of them.
 *
 * The server's build copies both folders beside its bundle (`skills/ultrapaint/` and
 * `skills/editor/`), and `bin.ts` finds them there (`skillFoldersOf`), or in the pinned package
 * when it runs from its sources. `ULTRAPAINT_SKILL_DIR` names another skill folder instead.
 *
 * Synchronous and free of Effect, so the build script and the tests read the skill with it too.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseSkillFile, skillFrontMatter } from "@ultrapaint/contracts/skills";

/** The variable naming a skill folder of the person's own, read in place of the shipped one. */
export const SKILL_DIR_ENV = "ULTRAPAINT_SKILL_DIR";

/** The package the server takes the skill from, at the release its `package.json` pins. */
export const SKILL_PACKAGE = "@ultrapaint/skills";

/** Where the skill is in that package. */
const SKILL_IN_PACKAGE = "skills/ultrapaint";

/** Where the skill's folders are: the skill's, and the editor's own references'. */
export interface SkillFolders {
  /** The folder of the editor's own references, laid out as `references/` is. */
  readonly editor: string;
  /** The skill's folder, holding its `SKILL.md`. */
  readonly skill: string;
}

/** The editor's own references, beside this module. */
const EDITOR_REFERENCES = path.resolve(import.meta.dirname, "editor");

/**
 * The skill's folder in the pinned package, as the workspace installed it. Found when asked, not
 * when this module loads: the bundle has no such package, and reads the copy beside it instead.
 */
const pinnedSkill = () =>
  path.join(
    path.dirname(
      createRequire(import.meta.url).resolve(`${SKILL_PACKAGE}/package.json`)
    ),
    SKILL_IN_PACKAGE
  );

/** The checkout's own folders, as the tests and the build read them: the pinned skill's. */
export const checkoutSkill = (): SkillFolders => ({
  editor: EDITOR_REFERENCES,
  skill: pinnedSkill(),
});

/**
 * Where the server reads the skill, from the folder its entry runs in (`bin.ts`'s: `dist/` in the
 * bundle, `src/` from the sources). The bundle reads the folders the build copied beside it,
 * `skills/ultrapaint` and `skills/editor`, and nothing else: a bundle without them is a broken
 * build, and reading them says which folder is missing. From the sources it reads the pinned
 * package's skill and the editor's references beside this module. `given`
 * (`ULTRAPAINT_SKILL_DIR`, from `cwd` when relative) names the skill's folder in either case, and
 * then the pinned package is not looked for.
 */
export const skillFoldersOf = (
  binDir: string,
  options: {
    readonly cwd: string;
    readonly fromSources: boolean;
    readonly given: string | undefined;
  }
): SkillFolders => {
  const given =
    options.given === undefined || options.given === ""
      ? undefined
      : path.resolve(options.cwd, options.given);
  if (options.fromSources) {
    return {
      editor: path.resolve(binDir, "skills/editor"),
      skill: given ?? pinnedSkill(),
    };
  }
  return {
    editor: path.join(binDir, "skills", "editor"),
    skill: given ?? path.join(binDir, "skills", "ultrapaint"),
  };
};

export interface SkillSource {
  /** The core: `SKILL.md`'s markdown, its front matter left out. */
  readonly core: string;
  /** `SKILL.md`'s front matter's description: when to use it, as agents choose skills by it. */
  readonly description: string;
  /** The references only the editor's copy has (`system/figma.md`), by their path the same way. */
  readonly editorReferences: Readonly<Record<string, string>>;
  /** The licence its front matter names (`MIT`), if it names one. */
  readonly license?: string;
  /** Every file under `references/`, by its path there (`kinds/dialog.md`). */
  readonly references: Readonly<Record<string, string>>;
  /** The release its front matter's `metadata.version` says it is (`0.1.0`), if it says one. */
  readonly version?: string;
}

const MARKDOWN_RE = /\.md$/;

/** The longest description the Agent Skills layout allows a skill. */
const MAX_DESCRIPTION = 1024;

/** Every markdown file under `dir`, by its path from `dir`, in path order. */
export const markdownUnder = (dir: string, prefix = ""): [string, string][] =>
  readdirSync(dir)
    .sort()
    .flatMap((name): [string, string][] => {
      const file = path.join(dir, name);
      if (statSync(file).isDirectory()) {
        return markdownUnder(file, `${prefix}${name}/`);
      }
      return MARKDOWN_RE.test(name)
        ? [[`${prefix}${name}`, readFileSync(file, "utf8")]]
        : [];
    });

/** A skill's files as read, before they are checked (`skillSourceOf`). */
export interface SkillFiles {
  /** `SKILL.md` as written, its front matter with it. */
  readonly core: string;
  /** The editor's own references, by their path under `references/`. */
  readonly editorReferences: readonly (readonly [string, string])[];
  /** Every markdown file under the skill's `references/`, by its path there. */
  readonly references: readonly (readonly [string, string])[];
}

/**
 * A skill from its files: its core, every file of its references, and the editor's own. A file
 * both have is a mistake, and throws, as a description agents could not be shown does: empty, or
 * longer than the 1,024 characters the Agent Skills layout allows.
 */
export const skillSourceOf = (files: SkillFiles): SkillSource => {
  const { core, editorReferences, references } = files;
  const both = editorReferences.filter(([file]) =>
    references.some(([own]) => own === file)
  );
  if (both.length > 0) {
    throw new Error(
      `references both in the skill and the editor's: ${both.map(([file]) => file).join(", ")}`
    );
  }
  const front = skillFrontMatter(core);
  const description = front.description ?? "";
  if (description.trim() === "" || description.length > MAX_DESCRIPTION) {
    throw new Error(
      `SKILL.md's description must be 1 to ${MAX_DESCRIPTION} characters, not ${description.length}`
    );
  }
  return {
    core: `${parseSkillFile(core).body.trim()}\n`,
    description,
    editorReferences: Object.fromEntries(editorReferences),
    references: Object.fromEntries(references),
    ...(front.license ? { license: front.license } : {}),
    ...(front.version ? { version: front.version } : {}),
  };
};

/**
 * The skill in `folders.skill`, and the editor's own references from `folders.editor`
 * (`skillSourceOf`). A folder that cannot be read throws.
 */
export const readSkillSource = (folders: SkillFolders): SkillSource => {
  const core = readFileSync(path.join(folders.skill, "SKILL.md"), "utf8");
  // A skill may be its `SKILL.md` alone.
  const referencesDir = path.join(folders.skill, "references");
  return skillSourceOf({
    core,
    editorReferences: markdownUnder(folders.editor),
    references: existsSync(referencesDir) ? markdownUnder(referencesDir) : [],
  });
};
