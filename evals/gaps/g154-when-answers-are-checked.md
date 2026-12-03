---
id: g154
title: When a form checks its answers
kind: missing
decides: product
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-errors-04; 6 claims, catalog claims.gap = g154), checked on the five designs the shipped skill made from new briefs
skill: [references/kinds/form.md, references/states.md]
sections: []
---

**What happened.** All five designs check a field when the person leaves it, and workspace settings on every keystroke: clearing the name shows its error while the person is still typing. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two sources, one citing research: check on submit, not on leaving a field or while typing; after a failed submit, a field in error is checked as the person types, so its error clears once fixed. Other studies favour a check when a field is left, so the sources disagree. (Merged rules `t-errors-04` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** Nothing on when.

**Proposed.** **Every way**: never an error while someone is still typing a field the first time; an error clears as soon as the value is right; a limit or an availability check may speak live.

**The ways**: (a) check a field when it is left, once it has been changed; (b) check everything on submit, then each field in error as it is typed.

**The default**: (a) for short forms and apps; (b) for a long public form.

**Test.** A fresh-brief round on briefs that give it a case, Opus designing, 2 runs of each setting: one setting for each way the design system names (DESIGN.md for a value, a pattern for behaviour, ADR 0194), and one silent. It passes when every design keeps **Every way**, follows the way named, and takes the default when none is.

**Result.**
