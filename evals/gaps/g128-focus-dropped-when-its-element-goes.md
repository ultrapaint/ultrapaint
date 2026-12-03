---
id: g128
title: Focus dropped to the page when the focused element goes
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-access-20; 2 claims, catalog claims.gap = g128), checked on the five designs the shipped skill made from new briefs
skill: [references/accessibility.md]
sections: []
---

**What happened.** All five designs. Removing a row from the bag, a condition chip or a connected bank, dismissing a notice, or swapping 'Cancel appointment' for its confirmation removes the element that has focus, and no code moves focus, so it falls to the top of the page. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two sources, as a standard: when the focused element is removed or hidden on the same page, focus moves to the next item, the nearest sensible place, or the message reporting the change. (Merged rules `t-access-20` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** Nothing. `accessibility.md` covers where focus starts in a dialog and where it returns when one closes.

**Proposed.** In `accessibility.md`, Keyboard: "When the focused element goes (a removed row, a dismissed notice, a control swapped for its confirmation), focus moves to what took its place, else the next item, else the list or the message that reports it. Never to the page."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
