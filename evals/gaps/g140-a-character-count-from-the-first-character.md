---
id: g140
title: A character count from the first character
kind: missing
decides: product
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-errors-05; 4 claims, catalog claims.gap = g140), checked on the five designs the shipped skill made from new briefs
skill: [references/kinds/form.md]
sections: []
---

**What happened.** One of two designs where it applies: workspace settings shows '0 / 200' under the description from the start. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** One source, from research: a field with a limit shows the characters left; when the limit is far above what people write, only from about 75% of it. Over the limit on submit: the error above, the count kept. (Merged rules `t-errors-05` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** Nothing.

**Proposed.** **Every way**: a field with a limit says how many characters are left before the limit is reached; over it on submit, the error sits above the field and the count stays.

**The ways**: (a) the count from the start; (b) the count from about three quarters of the limit.

**The default**: (b) for a limit far above what people write, (a) for a tight one ('N characters left', not '0 / 200').

**Test.** A fresh-brief round on briefs that give it a case, Opus designing, 2 runs of each setting: one setting for each way the design system names (DESIGN.md for a value, a pattern for behaviour, ADR 0194), and one silent. It passes when every design keeps **Every way**, follows the way named, and takes the default when none is.

**Result.**
