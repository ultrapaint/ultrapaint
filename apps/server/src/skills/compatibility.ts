/**
 * What the editor relies on in a design skill (ADR 0022), checked by what the skill says, never by
 * the number it gives itself: the capabilities its "Where you work" names, each of which the
 * briefing says how to have in the editor (`skillTerms`, `reviewAnswered`), and the files the
 * editor reads in it by their paths (each review category's, and the review table). The pinned
 * release passes it in the editor's own tests; a project's copy is checked with it when it is read,
 * and what it finds is shown in the settings: a name the editor gives nothing for is told and
 * cannot be had, and what needs a missing file goes on without it.
 */
import {
  CATEGORY_FILES,
  REVIEW_TABLE_FILE,
} from "@ultrapaint/contracts/review";
import { agentWays } from "../services/threads/agent-ways.ts";
import { reviewAnswered, skillTerms } from "../services/threads/skill-terms.ts";
import type { DesignSkillContent } from "./index.ts";

/** The part of the core that names what an agent may have beyond files and a reply. */
const WHERE_YOU_WORK = "## Where you work";
const NEXT_PART = "\n## ";
const CAPABILITY_RE = /^- \*\*(.+?)\*\*/gm;

/** The capabilities a core's "Where you work" names, each in bold at the head of its line. */
export const capabilitiesOf = (core: string): string[] => {
  const from = core.indexOf(WHERE_YOU_WORK);
  if (from < 0) {
    return [];
  }
  const end = core.indexOf(NEXT_PART, from + 1);
  const part = core.slice(from, end < 0 ? undefined : end);
  return [...part.matchAll(CAPABILITY_RE)].map((m) => m[1] ?? "");
};

/**
 * What an agent has of its own wherever it works: the editor gives nothing for it, and needs to
 * give nothing.
 */
export const AGENTS_OWN: readonly string[] = ["another agent"];

/** The files the editor reads in the skill, by their paths in it, in path order. */
export const FILES_RELIED_ON: readonly string[] = [
  ...new Set([...Object.values(CATEGORY_FILES), REVIEW_TABLE_FILE]),
].sort();

/** What the skill names that the editor cannot give, and lacks of what the editor reads. */
export interface SkillCompatibility {
  /** The files of `FILES_RELIED_ON` the skill does not have. */
  readonly missing: readonly string[];
  /** The capabilities its "Where you work" names that the briefing says nothing of. */
  readonly unsupported: readonly string[];
}

/**
 * Everything the briefing says of the capabilities, with the editor's tools and without, and of
 * the review loop, in lower case.
 */
const EDITOR_TERMS = [
  skillTerms(agentWays(true), "designs", "/skill"),
  skillTerms(agentWays(false), "designs", "/skill"),
  reviewAnswered(agentWays(true)),
]
  .join("\n")
  .toLowerCase();

const SPECIAL_RE = /[.*+?^${}()|[\]\\]/g;

/**
 * Whether the briefing says `capability` as a whole phrase: "a view" is not said by "a viewer",
 * and a capability written in capitals is said by no term, which the briefing writes in lower case.
 */
const said = (capability: string) =>
  new RegExp(
    `(?<![\\w-])${capability.replace(SPECIAL_RE, "\\$&")}(?![\\w-])`,
    "u"
  ).test(EDITOR_TERMS);

/** What of `skill` the editor cannot use: none of either for a skill it relies on whole. */
export const compatibilityOf = (
  skill: Pick<DesignSkillContent, "core" | "files">
): SkillCompatibility => ({
  missing: FILES_RELIED_ON.filter((file) => skill.files[file] === undefined),
  unsupported: capabilitiesOf(skill.core).filter(
    (capability) => !(AGENTS_OWN.includes(capability) || said(capability))
  ),
});
