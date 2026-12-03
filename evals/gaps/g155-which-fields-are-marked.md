---
id: g155
title: Which fields a form marks: required or optional
kind: missing
decides: product
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-forms-08; 11 claims, catalog claims.gap = g155), checked on the five designs the shipped skill made from new briefs
skill: [references/accessibility.md, references/kinds/form.md]
sections: []
---

**What happened.** One of five designs: workspace settings' optional Description has no mark, and no field is marked either way. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Three sources disagree: one marks only optional fields with '(optional)' and never asterisks; one marks every required field, explained at the top; one asks only for a mark in text or an icon, explained. (Merged rules `t-forms-08` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `accessibility.md`, Labels: "Mark whichever of required or optional is rarer, and say what the mark means."

**Proposed.** **Every way**: the mark is in text, not only colour; it is explained; a group's mark sits on its label, never on each option; a sign-in form needs none.

**The ways**: (a) mark the rarer (the skill now); (b) mark only the optional ones, '(optional)'; (c) mark every required one with `*`, explained at the top.

**The default**: (a).

**Test.** A fresh-brief round on briefs that give it a case, Opus designing, 2 runs of each setting: one setting for each way the design system names (DESIGN.md for a value, a pattern for behaviour, ADR 0194), and one silent. It passes when every design keeps **Every way**, follows the way named, and takes the default when none is.

**Result.**
