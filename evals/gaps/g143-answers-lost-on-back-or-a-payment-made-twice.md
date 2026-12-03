---
id: g143
title: Answers lost on Back, or a payment made twice
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-flows-02, t-flows-20; 4 claims, catalog claims.gap = g143), checked on the five designs the shipped skill made from new briefs
skill: [references/kinds/form.md, references/usability.md]
sections: []
---

**What happened.** Every design where it applies. Each keeps answers when its own Back is used, but the steps push no history: the browser's Back leaves the flow (onboarding, patient intake) or, after paying or booking, returns to a working form that can charge or book again (checkout, booking). Onboarding's answers live only in memory, so a reload or the bank's window loses them. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Two rules from two sources: going back, by the page's link or the browser's, shows the previous step as it was left, with every answer; after a once-only action, going back shows a plain message and never repeats it. A long flow lets people leave and come back to their place. (Merged rules `t-flows-02`, `t-flows-20` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `form.md`, Actions: a draft saved on its own shows its line. Nothing on the browser's Back or on repeating a payment.

**Proposed.** In `form.md`, A long form: "Each step has its own address, so the browser's Back is the flow's Back and keeps every answer. Once a payment, booking or submission is made, its earlier steps say so and offer nothing to do again. A flow longer than a sitting keeps its answers across a reload."

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
