# DESIGN.md holds what the product chose, in the open format at the repository root

`DESIGN.md` is the product's design system in prose, read by any agent or person. It holds the
product's choices, with patterns beside it; what holds for any product is the design skill's.

## DESIGN.md is in the open format, at the repository's root

`DESIGN.md` follows the open DESIGN.md format: YAML front matter with tokens, then `##` sections in
the format's order, with a Content section (the product's words) before Do's and Don'ts. It sits at
the repository's root, where agents outside the editor look for it (`DESIGN_FILE`, not a setting);
one in the designs directory is read when the root has none, and Sync offers to move it.
`design-system.json` stays the tool's file, holding what the format has no place for (ADR 0013).

The format is `alpha`: the version written and linted is pinned, and `@google/design.md`'s linter
is wrapped in one service (`lintDocument`) so it can be replaced. Its errors refuse an agent's
write; its warnings are listed in Problems (ADR 0016).

## The front matter mirrors the design system; the rest is its authors'

The editor owns `colors`, `rounded`, `spacing`, `typography` and `components`, and rewrites them
when the design system changes. `name`, `description`, `omitted`, unknown keys and the body are the
authors'; the editor only renames a `{colors.primary}` reference with its token. The front matter
holds the default theme's values and a text style's own settings; the body says how other themes
differ and how a style steps. An empty document is left empty: many editors save by emptying the
file and then filling it, and the values written in between would be all that is left.

A change to the document is a side compared with the design system against the `designMd`
baseline, matched first as Figma's tokens are (ADR 0013); text styles, built from several tokens,
are settled with an agent (`/sync design`). An agent does not change values through the document:
`write_design_system` puts back a mirrored value that differs, with a finding saying to change the
token. A person may.

## DESIGN.md takes the product's choices, never a rule for any product

`DESIGN.md` holds what this product chose: its values, which variant or component is for what,
which of two allowed ways it takes and why, its character, voice and dials. A rule that holds for
any product is the design skill's, kept with its condition; copied, it loses the condition and
outranks the rule it came from. `DESIGN.md`'s precedence over the skill is for choices only. Every
agent writing one is told the boundary (`DESIGN_MD_GUIDE`). The cost: a correction that holds for
every product reaches products only when the skill takes it.

## Beliefs break the tie between two good choices

Three to five lines under `### Beliefs` in the Overview each state a trade-off, "X over Y" and why
("Undo over asking first: what can be taken back happens at once"). Agents are told to take the
first wherever the rules leave two good choices (`conventionsOf`), and review models flag the
second where nothing forces it. A belief without a real second choice decides nothing, and only the
person checks that.

## Patterns say how the product behaves, one file each, read when their situation comes

Tokens and components say how the product looks, not how it behaves (whether a delete asks or
offers Undo); agents follow such decisions more reliably one situation at a time than as prose. A
pattern is a part of the design system, `<designs>/patterns/<slug>.pattern.json` (`Pattern`): `name`
and `when` (the situation an agent matches its task against), `decision` (ordered cases of `if` and
`answer`, the first that holds taken), `uses`, `words`, `do`, `dont`, and `examples` (pages that
show it, in order; one marked `dont: true` is drawn on the "Pattern Don'ts" canvas).

An agent designing is told every pattern by name and `when`, and reads the matching one as
`patterns:<name>` through `read_design_system`; what it decides comes first. An agent that designs
a recurring situation no pattern covers saves one (`write_design_system`'s `patterns`); `/init` and
`/patterns` draft them from what the product already does. Behaviour lines go in patterns, not
`DESIGN.md`. The cost: nothing but review checks a pattern's examples against its decision.
