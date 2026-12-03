---
id: g132
title: A value that moves focus on its own
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-access-27; 8 claims, catalog claims.gap = g132), checked on the five designs the shipped skill made from new briefs
skill: [references/accessibility.md]
sections: []
---

**What happened.** One of five designs: patient intake jumps from Day to Month to Year as each fills, from the chosen address to Address line 1, and from 'Needs an interpreter' to Language. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two sources, a standard: focusing a control or changing its value never changes the context on its own: no submit, page change or focus moved. One forbids moving between the parts of a split entry; the other allows it when the form says so first. (Merged rules `t-access-27` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** Nothing.

**Proposed.** In `accessibility.md`, Keyboard: "Typing, ticking or picking never moves focus or submits on its own; a split entry (a date, a code) waits for Tab between its parts." A one-time code's boxes are the exception to test, since people expect them to advance.

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
