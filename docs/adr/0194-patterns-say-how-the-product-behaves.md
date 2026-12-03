# ADR 0194: Patterns say how the product behaves, one file each, read when their situation comes

Status: accepted, 2026-12-03. Bounds 0065 (DESIGN.md holds what the product chose). Follows 0045
(design system and library), 0054 (a screen adds the role the system lacks), 0168 (review models
are told what the product chose), 0173 (the design system is read a part at a time).

## Context

A design system made of tokens and components says what the product looks like, not how it
behaves: which surface a task opens in, whether a delete asks first or offers Undo, where an
error sits, what a busy button says. Agents fill that in with the most probable answer, so two
screens of one product, designed a week apart, handle the same situation two ways (gap p19, g52).

Agents follow a product's behaviour more reliably from structured decisions, one per situation
and read when the situation comes, than from prose they search. Such decisions are keyed on the
task (can it be undone, how often, how much of the page, how long). Products agree on most of these conventions
and differ on a few forks (validate on submit or on leaving a field, toasts at all, a create form
in a sheet or a page): those forks are what a product chooses.

This repository's DESIGN.md already held such choices in its Components section, as prose an
agent is told whole and cannot look up by situation.

## Decision

- **A pattern** is how the product handles a situation it meets on more than one screen. It is a
  part of the design system of its own, beside the tokens and the components: one file each,
  `<designs>/patterns/<slug>.pattern.json` (contracts' `Pattern`), the slug its name's.
  - `name` ("Remove something") and `when`, the situation in one sentence: what an agent matches
    its task against.
  - `decision`: cases in order, each a condition (`if`) and what the product does (`answer`); the
    first that holds is taken, and a case without `if` is the otherwise. A single rule is one case.
  - `uses`: the components (and variants) it is made of, as the Library names them; `words`: the
    labels and messages it says; `do` and `dont`: short lines.
  - `examples`: pages of the designs that show it, in order (`chat/5-question.page.json`), each
    with a `caption`; they are the pattern's flow, drawn as the pages are.
- **What a pattern holds and what it does not.** A pattern holds this product's answer, in its own
  components, words and screens. A rule that holds for any product stays the design skill's, with
  its condition (ADR 0065); a pattern applies it, and where the product took a rule's default it
  says so with the product's parts, never by copying the rule alone. DESIGN.md keeps values and
  which variant is for what; behaviour lines move to patterns.
- **Read when the situation comes.** An agent designing is told every pattern by name and `when`,
  and reads the one that matches before designing it: `read_design_system` lists them in its
  summary and reads one as `patterns:<name>` (0173's parts; no new tool). What a pattern decides
  comes first, as DESIGN.md's choices do.
- **Made once, then kept.** An agent that designs a situation the product will meet again, which
  no pattern covers, saves one through `write_design_system`'s `patterns` (each saved whole by
  name, in an undo step of their own), the page it drew among the examples, and says so in its
  reply, as a screen adds the component the system lacks (0054). `/init`, and `/patterns` on its own,
  draft the product's patterns from what its screens and code already do, asking the person only
  the forks they cannot see, and move DESIGN.md's behaviour lines into them.
- **Checked.** Review models are told the patterns with the rest of the product's choices (0168):
  a page that handles a pattern's situation another way is a finding.
- **Shown.** The Design system place lists **Patterns** between the Foundations and the
  Guidelines; one opens as boards: the pattern (its situation, its decision drawn as a tree, its
  parts, words and Do/Don't), then each example page drawn at its frame's size and theme, numbered
  in order. A pattern's menu changes it with an agent (a drafted prompt, ADR 0074) or deletes it,
  with Undo. A file that does not read is listed with why.

## Consequences

- A project without patterns behaves as before: the skill's rules apply.
- Patterns are as good as the agent that wrote them: nothing checks a pattern's examples against
  its decision but the review.
- Left for later: page templates (a list, a record, settings) as parts of the system; what each
  colour role is for and never for; behaviour defaults built into components; a program that
  checks pages against patterns.

## Amended, 2026-12-03

- **A Don't is pictured.** An example may be `dont: true`: a page drawn to show what not to do, on
  a canvas of its own, "Pattern Don'ts", never among the product's pages. `/init` and `/patterns`
  picture the likeliest Don't by copying the example page and changing only what the Don't says.
  Its board is titled "✕ Don't: <caption>", and told to agents as "Don't, pictured".
- A pattern's examples can be walked as one journey (ADR 0198).
