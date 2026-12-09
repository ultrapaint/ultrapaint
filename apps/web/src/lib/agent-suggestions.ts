/**
 * The prompts the Actions bar suggests for what is selected (ADR 0016): picked, one fills the
 * field for the person to change and send; the editor sends none of them itself (ADR 0002). With
 * nothing attached there is none, since a prompt goes with nothing but what is attached (ADR 0019).
 */

/** What the prompts call the selection: its name, or "the selection" for several. */
export const subjectOf = (names: readonly string[]): string | null => {
  if (names.length === 0) {
    return null;
  }
  const [only] = names;
  return names.length === 1 && only ? only : "the selection";
};

export const agentSuggestions = (
  names: readonly string[]
): readonly string[] => {
  const subject = subjectOf(names);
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
