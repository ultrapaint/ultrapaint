---
id: g118
title: A phone step's heading set at dialog size
kind: missed
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [SKILL.md, references/typography.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Screen title median
26 pt on sign-in (88), onboarding (165) and permission (29) screens, bold on 63%; sheets 22, forms
20. Readers say a 17 pt sign-in title reads as a bar title. Re-measured on close-ups, the heading of
a sign-in, onboarding or permission step is median 28 pt (middle half 24–32, 217 screens). Checked
screen by screen against the rule as first proposed, reference screens keep it on 75% of the 340
where it applies, other screens on 61% of the 307 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R16.json`): The rule is right: most real breaks are
sign-in, onboarding, primer and create-flow steps whose question sits at 17–21 pt, which the skill
should teach against. Two changes: make 24 pt a floor rather than a 24–30 band, since the measured
median is 28 and the middle half runs 24–32, and say plainly that bar-titled one-value sheets,
pickers and search are out of scope; together these clear about 38 of the 84 reference breaks. The
person accepted the gap in the deck of 2 December (`afs3ao9mjw`): "Right, but could maybe depend on
the density of the app character visual design defined." Close-ups: `gaps/g118/study.jpg`;
per-dimension findings in `studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: "a dialog's or small form's is about `18–20px` semibold, by the
character", which an agent applies to a sign-in step.

**Proposed.** A full-screen step that asks one thing is a page about one thing. That covers sign-in,
a sign-up field, an onboarding question, a permission primer, a paywall, and one question of a
multi-step create flow. Set its ask as a heading in the page body at the page-title level of the
type scale:
- At least about 24 pt at an ordinary density; typically 24–34 pt.
- About 22 pt in a dense, technical product.
- Larger is fine in an expressive one.
- Clearly larger than the body text, and than the bar's title when the bar has one of its own.
- One muted line under it.

Size above the range is not a break if the heading stays within about two lines and the step's field
or action stays in view. If the bar uses a large title, that title is the heading; don't repeat it.

It breaks when the ask sits at body or bar-title size (about 16–21 pt; under 22 in a dense
product), when it is no larger than
the text around it, or when the step has no heading at all.

A sheet or picker that edits one value inside a task and is titled by its bar is out of scope, and
keeps its bar title. Examples: a date picker, a visibility or referral-code sheet, a search field, a
list of options.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a sign-in step and an onboarding question. It passes when every
run keeps the rule as proposed.

**Result.**
