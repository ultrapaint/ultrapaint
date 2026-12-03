---
id: g130
title: A blocking error that doesn't take focus
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-access-26; 7 claims, catalog claims.gap = g130), checked on the five designs the shipped skill made from new briefs
skill: [references/accessibility.md, references/states.md]
sections: []
---

**What happened.** Three of four designs where it applies. The failed submit itself focuses the first wrong field, but booking's 'Choose a time above to continue', checkout's declined card and its discount error, and the settings dialog's failed transfer appear without taking focus. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two sources: feedback that stops the person (a failed submit, an action that failed) takes focus: the error summary, else the first wrong field, else the banner whose action unblocks them. Form errors are found by moving focus, not by announcing them. (Merged rules `t-access-26` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** Nothing on where focus goes after an error. `accessibility.md` announces messages that appear without moving focus, which is the wrong half for an error that blocks.

**Proposed.** In `accessibility.md`, Keyboard: "An error that stops the person takes focus: the form's summary (g131), else its first wrong field, else the message, such as a declined payment, with its way on. A live region is for what doesn't block."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
