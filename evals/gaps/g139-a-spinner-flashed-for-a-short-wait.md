---
id: g139
title: A spinner flashed for a short wait
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-errors-27; 5 claims, catalog claims.gap = g139), checked on the five designs the shipped skill made from new briefs
skill: [references/states.md]
sections: []
---

**What happened.** Four of five designs: 'Book appointment', 'Register patient', 'Save changes' and a URL check show a spinner for waits of 500–900 ms. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** One source: no indicator under about a second, a spinner from one to three, a bar with progress beyond where it can be estimated. (Merged rules `t-errors-27` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `states.md`, Loading: "skeletons, not a page spinner". g26: a field that saves shows saving and saved. Nothing on how long a wait earns an indicator. The agent's call on the deck was to leave it, as a design can't know the real wait.

**Proposed.** Reworded so a design can follow it without knowing the wait: "A busy control takes the press at once (no second press) and shows its indicator only once the wait passes about `400 ms`; a wait that can be counted past a few seconds shows its progress."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
