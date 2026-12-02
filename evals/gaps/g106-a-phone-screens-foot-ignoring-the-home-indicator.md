---
id: g106
title: A phone screen's foot ignoring the home indicator
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [references/layout.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Of 424 reference
screens with a home indicator, 46% clear it with a bar whose ground runs to the edge and most of the
rest by margin: an action with no bar behind it sits about 50 pt above the bottom (onboarding median
50, primers 52.5). Only 1% leave it uncleared. Readers flag strips of page ground under a bar.
Re-measured on close-ups, the lowest control with no bar behind it is median 58 pt (middle half
50–75, 243 screens) above the bottom edge. Checked screen by screen against the rule as first
proposed, reference screens keep it on 93% of the 824 where it applies, other screens on 91% of the
903 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R4.json`): About half the reference breaks were
misreads: system browser chrome, scrolling content, floating bars, and tab labels within reading
error of the line. Once those are set aside, the reference screens keep the rule on about 97% and
the real faults are clear. The faults to teach against are buttons and pinned legal text crowding
the indicator, and bar fills that stop at the safe-area line. The rewording scopes the rule to fixed
content, separates docked from floating bars, adds the 50–58 pt clearance the good screens show, and
adds a small tolerance at the line. The person accepted the gap in the deck of 2 December
(`afs3ao9mjw`). Close-ups: `gaps/g106/study.jpg`; per-dimension findings in
`studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: "Text and controls stay `16px` or more inside the edge on a phone".
Nothing on the bottom inset.

**Proposed.** Keep the screen's bottom inset free of anything fixed that can be tapped or read: 34 pt on
an iOS screen with a home indicator, the system bar's own height on Android. "The line" below is
that inset's top.

- **Scrolling content** may pass under the zone, but its last item must scroll clear of it.
- **A control with no bar behind it** ends 16–24 pt above the zone. On iOS its bottom edge sits 50–58
pt from the screen's edge; on Android, the system bar's height plus 16–24 pt.
- **A docked tab or action bar** runs its own fill under the home indicator to the screen edge, with
its controls and labels above the line. Never stop the fill at the line and leave a strip of
page ground beneath it.
- **A floating bar or card** may let content show beneath it. Its labels and tap targets still stay
above the line.
- **Consent, legal and billing lines** pinned to the bottom count as readable and must clear the
zone too.

Checking notes:

- Controls the system draws (an in-app browser's toolbar, content dimmed behind a dialog) are out of
scope.
- A docked bar label within about 6 pt of the line counts as on it.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with an onboarding step and a screen with a tab bar. It passes when
every run keeps the rule as proposed.

**Result.**
