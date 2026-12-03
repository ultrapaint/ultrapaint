# ADR 0195: A gap says whether the skill or the product decides it

Status: accepted, 2026-12-03. Amends 0193 (a gap cites the study's merged rules, not claim ids).
Bounds 0065 (DESIGN.md holds what the product chose) and 0059 (the gaps). Follows 0194 (patterns
say how the product behaves).

## Context

The first text study (`studies/texts-forms-dec03/` in the data directory) read 108 guideline
pages and checked the rules the skill lacks on five designs the shipped skill made from new
briefs. The designs broke 41 of them. Some are a standard any product must meet, such as focus
that falls to the top of the page when the focused row is removed. Others are one well-made
convention among several. One source puts a form's primary on the left, after the last field,
while the skill puts it on the right in a dialog and full width on a phone. A product's users
and their culture could make either right.

A deck that asked the person to add or leave each rule made them choose one way for every
product: "I cannot tell you if we should have the buttons on the left or the right by default
for every project." 0065 already gives DESIGN.md "which of two allowed ways it takes", but no
gap said which of its rules were such ways. So every gap read as a change to the one default.

## Decision

- **Every gap says who decides it**, in `decides`:
  - `skill`: one answer holds for every product. It may carry a condition the brief settles:
    who the users are, how often they come, what is at stake, the locale. The skill states it
    with that condition.
  - `product`: two or more ways are right for the same users, and the product picks one.
- **The test.** Given the same brief, could two good designers pick differently and both be
  right? If yes, the product decides, even when a fact of the brief makes one way likelier: the
  default follows that fact, and the product can still pick the other. If only a different brief
  changes the answer, the skill decides, with that condition.
- **A product gap's Proposed has three parts**:
  - **Every way**: what holds whichever way is picked (the primary at the outer edge of its
    group and the secondaries towards the middle), which the skill states as a rule;
  - **The ways**: each way, with where it fits;
  - **The default**: what the skill draws when the design system is silent. It is one value for
    a given brief: it may follow the character (one value each) or a fact of the brief (a long
    public form, a product bound to conform), never a menu the screen agent picks from. A
    default the person already chose in an earlier gap stays the default.
- **The product's design system records the pick**: DESIGN.md for a value or a variant, as 0065
  has it, and a pattern for how the product behaves (0194: when a form checks its answers, where
  a delete's red goes). The skill lists the ways only where the design system is written. A
  screen agent sees the default, or the product's pick.
- **The lab measures a product gap three ways**:
  - every design keeps **Every way**;
  - a design follows the way the design system names;
  - with none named, a design takes the default.
- **A gap from a text study cites the study's merged rules** (`t-errors-02`), not 0193's claim
  ids, which begin with the source's key. The catalog's claims point back at the gap
  (`claims.gap`), so the claims are one query away.
- A gap missing `decides` is read as `skill`. That covers every gap before this ADR.

## Consequences

- The 41 rules the designs broke became gaps g128–g158: 18 the skill's, 13 the product's, all
  open. g141 is g120's rule found on web forms, and the two are measured together. The skill
  and DESIGN.md do not change until the lab has measured a gap and the person has decided.
- The pilot's deck that asked add or leave is superseded.
- `pnpm evals gaps` shows `decides` beside the kind, and triage asks its models who decides a
  gap it drafts.
- A gap from a text study adds **The sources.**: what the texts say, in its own words, and where
  they disagree.
- Writing the ways into the skill's design-system step, where `/init` and `/patterns` ask the
  person the forks (0194), is a gap of its own once the first product gap is measured.
