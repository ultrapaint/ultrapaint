---
id: g114
title: A phone sheet taller than its content
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [references/kinds/dialog.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. One-task partial
sheets cluster at 0.36–0.46 of the screen, page sheets at 0.92. Readers flag sheets taller than
their content (half empty below two rows) on about 16 reference sheets. Checked screen by screen
against the rule as first proposed, reference screens keep it on 92% of the 100 where it applies,
other screens on 95% of the 109 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R12.json`): All 8 reference breaks are real: sheets
parked at a tall fixed detent with 120–450 pt of dead space. The rule is right and shipped apps
commonly get it wrong, so keep it as written and teach it as a common fault. Only the safe-area
allowance is spelled out, so the checker doesn't count the home-indicator inset as empty space. The
person accepted the gap in the deck of 2 December (`afs3ao9mjw`). Close-ups: `gaps/g114/study.jpg`;
per-dimension findings in `studies/phone-apps-dec02/book/`.

**The skill now.** Nothing on a sheet's height.

**Proposed.** A partial sheet hugs its content: its height is the content plus its padding (and the
bottom safe area), with no large empty area below the last element. A one-task sheet typically comes to
a third to a half of the screen; where the two differ, the content decides. A single field docks the sheet on the keyboard.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a short confirmation sheet and a one-field sheet. It passes when
every run keeps the rule as proposed.

**Result.**
