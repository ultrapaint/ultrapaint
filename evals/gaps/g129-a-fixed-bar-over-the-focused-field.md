---
id: g129
title: A fixed bar over the focused field
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-access-30, t-visual-62; 9 claims, catalog claims.gap = g129), checked on the five designs the shipped skill made from new briefs
skill: [references/accessibility.md, references/kinds/form.md]
sections: []
---

**What happened.** Three of five designs. Booking's fixed bottom bar and patient intake's sticky header have no scroll padding, so a field reached by Tab can sit under them. Workspace settings pads the top for its app bar but not the bottom for its save bar. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two rules from one source, a standard: content the design keeps over the page (a sticky header or footer, a banner, a non-modal panel) never hides the focused element; the scroll area is padded by the bar's height. (Merged rules `t-access-30`, `t-visual-62` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** Nothing on focus. g109 keeps content from being cut under a pinned action; it says nothing of Tab.

**Proposed.** In `accessibility.md`, Keyboard: "A bar fixed to the top or bottom pads the scroll area by its height (`scroll-padding-top`, `scroll-padding-bottom`), and a bottom bar pads the content's end by its height too, so the last field can scroll above it; a focused field never sits under it."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
