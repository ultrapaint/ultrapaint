---
id: g103
title: A phone sheet's corners at a desktop dialog's radius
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
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Reference sheets
round their top corners much more than a desktop dialog: iOS median 28 pt (179 sheets, middle half
16–33), Android 18 pt (26). Only a tenth go under 12 pt. Re-measured on full-resolution close-ups, a
sheet's top corner is median 28 pt (middle half 15.5–38, 205 screens); within 2 pt of the first read
on 45%: iOS median 33.5 pt (middle half 14.75–38, 178 screens), Android median 16 pt (middle half
16–19, 27 screens). Checked screen by screen against the rule as first proposed, reference screens
keep it on 70% of the 200 where it applies, other screens on 76% of the 309 where it applies. Opus
then read every break (`studies/phone-apps-dec02/book/rules-review/R1.json`): Only about a third of
the breaks are real: square sheets over photos, and dialogs with a 5–9 pt token radius. Those are
worth teaching against. The rest come from the one-line rule dropping the proposal's 'when the
system names no radius' and 'inset sheets go concentric' clauses, and from drawing 16/20/32 lines
tighter than a checker can measure. So the rule is split into native, custom edge-attached and inset
cases, and the check is only for clear square or near-square corners. The person accepted the gap in
the deck of 2 December (`afs3ao9mjw`): "Ideally we should have the same UI cross platform so it
should be a single value." Close-ups: `gaps/g103/study.jpg`; per-dimension findings in
`studies/phone-apps-dec02/book/`.

**The skill now.** `references/kinds/dialog.md`: "Corners: the system's radius when it names one,
else `12px` on the pane". Nothing sets a phone sheet apart.

**Proposed.** A sheet or dialog that rises over the screen never has square or near-square corners
(under about 8 pt). The platform's own sheet, alert or action sheet keeps the platform's radius. A
sheet the product draws itself takes one value on both platforms, so the product looks the same on
iOS and Android: about 24 pt on its top corners when attached to the bottom edge; inset from the
screen's edges, it is rounded on all four corners, following the device's corner less the inset,
never under about 16 pt.
Cards inside a sheet are concentric with it (the sheet's radius less its padding).

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a sheet (a filter, a picker, a confirmation). It passes when
every run keeps the rule as proposed.

**Result.**
