---
id: g136
title: Text a person needs only in a hover tooltip
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-access-40; 2 claims, catalog claims.gap = g136), checked on the five designs the shipped skill made from new briefs
skill: [references/accessibility.md]
sections: []
---

**What happened.** One of two designs where it applies: onboarding's truncated CSV file name is whole only in a `title` on a paragraph nobody can focus. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two sources: a tooltip sits only on something focusable, and never holds what a person needs: why a button is disabled, an error, the rest of a cut name. (Merged rules `t-access-40` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** Nothing. g19 keeps actions from being found only under the pointer; g43 keeps names from failing to truncate.

**Proposed.** In `accessibility.md`'s table: "Text a person needs (a cut name, why a button is disabled) only in a tooltip → on the page: wrapped, or whole where it is opened; a tooltip only repeats or adds, and sits on a focusable element."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
