---
id: g133
title: A change on screen a screen reader never hears
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-access-25; 10 claims, catalog claims.gap = g133), checked on the five designs the shipped skill made from new briefs
skill: [references/accessibility.md]
sections: []
---

**What happened.** All five designs, in part. Each puts toasts and 'Saved' in a live region, as the skill asks, but not a button whose label turns to 'Booking…' or a spinner, a characters-left count, a total that changes with the delivery option, search results' count, or 'Export in progress'. Patient intake re-announces 'Draft saved 40 seconds ago' every ten seconds. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Four sources, a standard: a message that appears without moving focus is announced without interrupting: saving and saved, loading, progress, a result count, a label that changes (Save to Saved). Counts are announced when typing pauses; a spinner is never the only sign of loading; a clock-like line is not re-read. (Merged rules `t-access-25` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `accessibility.md`, Structure: "A message that appears without focus moving (a toast, \"Saved\") is announced through a live region".

**Proposed.** Widen the line: "… (a toast, 'Saved', a busy button's new label, a result count, a total that changes) is announced politely; a count when typing pauses; a line that only ages ('40 seconds ago') is not."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
