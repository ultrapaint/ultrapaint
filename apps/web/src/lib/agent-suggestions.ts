/**
 * The prompts the Actions bar suggests for what is selected (ADR 0016): picked, one fills the
 * field for the person to change and send; the editor sends none of them itself (ADR 0002). With
 * nothing attached there is none, since a prompt goes with nothing but what is attached (ADR 0019).
 * They are about spacing, copy and layout, so they are offered for elements and pages only: a
 * board's token, guideline or component gets none.
 */
import type { Chip } from "../state/attachments.ts";

/** What the prompts call the selection: its name, or "the selection" for several. */
const subjectOf = (chips: readonly Chip[]): string | null => {
  if (chips.length === 0) {
    return null;
  }
  if (chips.some((c) => c.kind !== "node" && c.kind !== "page")) {
    return null;
  }
  const [only] = chips;
  return chips.length === 1 && only ? only.name : "the selection";
};

export const agentSuggestions = (chips: readonly Chip[]): readonly string[] => {
  const subject = subjectOf(chips);
  if (!subject) {
    return [];
  }
  return [
    `Tighten the spacing in ${subject}`,
    `Make the copy in ${subject} shorter and clearer`,
    `Make ${subject} work on a phone`,
    `Check ${subject} against the design system and fix what is off`,
  ];
};
