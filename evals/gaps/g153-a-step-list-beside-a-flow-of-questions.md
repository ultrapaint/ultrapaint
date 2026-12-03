---
id: g153
title: A step list beside a flow of questions
kind: missing
decides: product
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-errors-25; 3 claims, catalog claims.gap = g153), checked on the five designs the shipped skill made from new briefs
skill: [references/kinds/form.md]
sections: []
---

**What happened.** Three of four designs where it applies: onboarding's side list, checkout's 'Bag · Delivery · Payment' header and patient intake's stepper list every step, mark the current one and let people jump back, as the skill asks. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** One source, from research: a flow of question pages gets no progress indicator by default, since removing it didn't change completion; if people struggle, a plain 'Question 3 of 9' with a reliable total; never a list of every step to jump through. (Merged rules `t-errors-25` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `form.md`, A long form and Onboarding: a vertical stepper names every step, any step reopens from it, never 'Step 2 of 5' (g91, the person's call). g117, from phone screens, asks the opposite for phone question flows: progress on every step.

**Proposed.** **Every way**: progress shows only what is true (a total that can change isn't shown as fixed), and a step list never takes more of the screen than the step.

**The ways**: (a) the stepper beside a form of sections (g91); (b) a count or a thin bar ('3 of 9') for a run of single questions, as g117 finds on phones; (c) nothing, for a short public flow of single questions.

**The default**: (a) for a form of sections, (b) for a run of single questions. g117 is measured with this gap.

**Test.** A fresh-brief round on briefs that give it a case, Opus designing, 2 runs of each setting: one setting for each way the design system names (DESIGN.md for a value, a pattern for behaviour, ADR 0194), and one silent. It passes when every design keeps **Every way**, follows the way named, and takes the default when none is.

**Result.**

- The person, 2026-12-03, on the pilot's deck (`hq artifacts/654y2kw45p`): leave the rule's 'never a step list' out, and "I'm not sure about the 'gets the vertical list' on the design skill since that's pretty specific for something that could be designed also in other ways". So the stepper is one of the ways here, not the skill's only one.
