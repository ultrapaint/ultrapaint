---
id: g135
title: A destructive confirmation that opens on its destructive button
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-access-17; 1 claim, catalog claims.gap = g135), checked on the five designs the shipped skill made from new briefs
skill: [references/accessibility.md, references/kinds/dialog.md]
sections: []
---

**What happened.** One of two designs where it applies. Booking's inline 'Cancel appointment' confirmation puts focus on neither button. The skill's line would put it on the destructive one. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** One source: the confirmation of something hard to undo opens with focus on the least destructive action, so one Enter doesn't destroy data. (Merged rules `t-access-17` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `accessibility.md`, Keyboard, contradicts it: a dialog "puts it on its first field or its primary". In a destructive confirmation the primary is the destructive action.

**Proposed.** In `accessibility.md`: "… its first field or its primary; in the confirmation of something that can't be undone or is hard to, its Cancel."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
