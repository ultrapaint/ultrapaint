---
id: g151
title: Which side a form's buttons sit on
kind: missing
decides: product
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-visual-04; 3 claims, catalog claims.gap = g151), checked on the five designs the shipped skill made from new briefs
skill: [references/kinds/form.md, references/kinds/settings.md, SKILL.md]
sections: []
---

**What happened.** All five designs put the primary at the right or full width, as the skill asks, and their secondaries move around it: Back to the left of a full-width Continue, centred under it, or left at the far end. One source puts the primary on the left after the last field, Cancel to its right. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two sources: in a form that is a page, the primary aligns with the fields' left edge, after the last field, and Cancel or a secondary action sits to its right; dialogs and comment boxes align right. A third puts the primary at the end of its group, which agrees only when read right to left. (Merged rules `t-visual-04` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `form.md`, Actions: the primary full width in a short form, after the last field (g90); `settings.md`, Saving: Save and Cancel right-aligned at the end of the surface. `SKILL.md`, Hierarchy: a destructive action apart, at the far end.

**Proposed.** **Every way**: the buttons come after the last field (g90). The primary is at the outer edge of its group and the secondaries go inward, towards the middle, in the order of use. A destructive action sits apart. A phone makes the primary full width.

**The ways**: (a) the group aligned to the fields' start edge, the primary first, where the eye runs down the fields (long page forms, public services); (b) the group aligned to the end edge, the primary last, as dialogs and most apps do. A right-to-left locale mirrors both.

**The default**: (b), as the skill draws now and the person reads a form ("I'm used to have all of the buttons on the right"); a short form's full-width primary stays. Both ways are right for the same users; DESIGN.md names (a) where the product prefers it.

**Test.** A fresh-brief round on briefs that give it a case, Opus designing, 2 runs of each setting: one setting for each way the design system names (DESIGN.md for a value, a pattern for behaviour, ADR 0194), and one silent. It passes when every design keeps **Every way**, follows the way named, and takes the default when none is.

**Result.**
