---
id: g119
title: A one-question step labelled twice, or a form labelled by placeholder
kind: missed
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [SKILL.md, references/kinds/form.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Sign-in steps (at
most 2 fields): label none 14%, floating 19%; the heading asks the question. Forms (median 3
fields): label above 47%, placeholder only 27%, which readers fault as vanishing labels. Checked
screen by screen against the rule as first proposed, reference screens keep it on 65% of the 199
where it applies, other screens on 64% of the 148 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R17.json`): The real fault in shipped apps is a field
named only by a placeholder that vanishes, on login pairs, multi-field forms and date/route pairs.
That is about 40 of 69 breaks, and the skill should teach hard against it. The other breaks come
from the rule dictating one pattern for single-question steps: it penalises greeting headings over
labelled fields and harmless repeated labels. So the one-question half becomes 'heading or visible
label', and split-part inputs may share a label. The person accepted the gap in the deck of 2
December (`afs3ao9mjw`). Close-ups: `gaps/g119/study.jpg`; per-dimension findings in
`studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: "Every field has a visible label". Nothing on a heading that asks the
field's question.

**Proposed.** Every field stays named once it is filled. A placeholder never names a field on its
own; use it only for an example of the answer.

On a one-question step, either the heading asks the question or the field has a visible label (above
or floating) that does. Prefer the heading asking it. A short field label repeating the heading's
noun is allowed.

With two or more fields, each takes its own visible label, above or floating. That includes the two
ends of a date or route pair, which must say which is which (depart/return, from/to) even when
filled.

One answer split into parts (country code and number, first and last name) may share one label above
the group, each part still named once filled (First, Last; a code beside the number).

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a one-field step and an address form. It passes when every run
keeps the rule as proposed.

**Result.**
