---
id: g156
title: Where the destructive style goes in a confirmed delete
kind: missing
decides: product
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-flows-05; 1 claim, catalog claims.gap = g156), checked on the five designs the shipped skill made from new briefs
skill: [SKILL.md, references/kinds/dialog.md]
sections: []
---

**What happened.** Both designs where it applies draw the first button in red: booking's 'Cancel appointment' link and workspace settings' 'Delete workspace', before their confirmations. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** One source: in an irreversible action with a confirmation, the button that starts it is ordinary; only the final confirm is red, so red still means stop when it counts. (Merged rules `t-flows-05` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `SKILL.md`, Hierarchy: "A destructive action sits apart from the primary, at the far end or in a menu, in the destructive variant."

**Proposed.** **Every way**: the final confirm is in the destructive variant and names the action ('Delete workspace'); the starting control sits apart from the primary.

**The ways**: (a) the starting control in the destructive variant too, as a danger zone; (b) the starting control ordinary, the red kept for the confirm.

**The default**: (a) in settings and admin, (b) in a flow a customer goes through, where red on the way in alarms.

**Test.** A fresh-brief round on briefs that give it a case, Opus designing, 2 runs of each setting: one setting for each way the design system names (DESIGN.md for a value, a pattern for behaviour, ADR 0194), and one silent. It passes when every design keeps **Every way**, follows the way named, and takes the default when none is.

**Result.**
