---
id: g134
title: Focus shown by a faint fill alone
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-access-04; 5 claims, catalog claims.gap = g134), checked on the five designs the shipped skill made from new briefs
skill: [references/accessibility.md]
sections: []
---

**What happened.** One of five designs: onboarding's bank search results show focus only by the sunken fill (`outline-none`), far under 3:1 against white. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two sources, a standard: focus is an outline, not only a change of fill; a fill is enough only among a close set of like controls and when it differs from the resting fill by 3:1. (Merged rules `t-access-04` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `SKILL.md`, Accessibility: focus rings `3:1`. g48 (wontfix) found a faint ring; nothing forbids a fill in its place.

**Proposed.** In `accessibility.md`'s table: "Focus shown only by a fill, under `3:1` against the resting one → the ring."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
