---
id: g145
title: A date known by heart asked with a picker or selects
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-forms-13, t-components-30; 8 claims, catalog claims.gap = g145), checked on the five designs the shipped skill made from new briefs
skill: [references/usability.md, references/kinds/form.md, references/kinds/navigation.md]
sections: []
---

**What happened.** Three of four designs where it applies. Onboarding asks when the financial year starts with Day and Month selects. Booking and patient intake already use three typed fields, despite the skill, but refuse 'Mar' or 'March' in the month. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two rules, two sources, one from research: a date someone knows or copies from a document (a birth date, an issue date) is three short typed fields under one label, day, month and year, accepting month names; a calendar is for a date near today, or where the weekday matters, as in a booking. (Merged rules `t-forms-13`, `t-components-30` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `usability.md`, Constraints before error messages: "offer it: a date picker, a select". It sends a birth date to a picker.

**Proposed.** In `usability.md`: "… a picker for a date near today or where the weekday matters; three short fields, day, month and year, for a date known by heart or copied, the month taking its name too."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
