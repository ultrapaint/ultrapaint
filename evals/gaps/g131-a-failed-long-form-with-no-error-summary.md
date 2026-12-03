---
id: g131
title: A failed long form with no list of what to fix
kind: missing
decides: skill
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-errors-02, t-visual-17; 12 claims, catalog claims.gap = g131), checked on the five designs the shipped skill made from new briefs
skill: [references/states.md, references/kinds/form.md, references/review.md]
sections: []
---

**What happened.** Four of four designs where it applies. A failed submit shows each error under its field and a count ('1 answer needs fixing', 'Fix 2 highlighted fields to save'), with no list of what is wrong and no links to the fields. On booking the count is in a bottom bar, far from the fields it counts. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Three sources: after a failed submit, a summary at the top of the form lists each error as a link to its field and takes focus; each field keeps its own error, worded the same. They disagree on when: one always, even for one error, another from about three errors. (Merged rules `t-errors-02`, `t-visual-17` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `states.md`: "A section's error sits in the section, the page's at its top"; `review.md` S3: "A banner at the top for one field's error → the error under the field". Nothing lists several.

**Proposed.** In `states.md`, Errors: "A form that fails with errors in more than one field, or below the first screen, opens with a summary at its top: what failed ('2 answers need fixing') and each error as a link to its field, worded as under the field; focus moves to it. One error on a short form is the field's alone." The condition keeps S3 as it is.

**Test.** A fresh-brief round on briefs other than these five that give the rule a case, the candidate against the shipped skill, 2 runs each, Opus designing; each design checked from its source and screenshots against the **Proposed** rule, its exceptions included, as `tx-opus` was against the sources' rule (`studies/texts-forms-dec03/scripts/check.py`). It passes when the candidate's designs break it less and the tells (g53–g60) don't rise.

**Result.**
