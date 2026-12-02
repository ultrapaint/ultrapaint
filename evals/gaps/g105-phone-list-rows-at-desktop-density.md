---
id: g105
title: Phone list rows at desktop density
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [references/kinds/table.md, references/kinds/settings.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Reference tappable
rows: median 64 pt (254 lists; middle half 55–77; iOS 60, Android 73, settings 56). Leading icons
20–24 pt, avatars and thumbnails 28–64. Readers call 40–41 pt rows loose text. Re-measured on
close-ups, a row is median 68 pt (middle half 55–81, 244 screens); within 2 pt of the first read on
72%. Checked screen by screen against the rule as first proposed, reference screens keep it on 87%
of the 255 where it applies, other screens on 88% of the 269 where it applies. Opus then read every
break (`studies/phone-apps-dec02/book/rules-review/R3.json`): Almost every break is a 44–51 pt
utility row that meets the platform hit target and appears on clean reference screens. Only the 7
rows under 44 are real faults. Moving the hard floor to 44 and keeping 56–60 as the design default
lifts reference compliance to about 97%, while still catching the cramped paywall, promo and
stray-short rows. The person accepted the gap in the deck of 2 December (`afs3ao9mjw`). Close-ups:
`gaps/g105/study.jpg`; per-dimension findings in `studies/phone-apps-dec02/book/`.

**The skill now.** `references/kinds/table.md`: "single-line rows `32–40px` in a technical tool,
more in a" humanistic one; nothing for a phone list.

**Proposed.** every tappable list row is at least 44 pt tall, measured top to top including any
separator. Below 44 is a fault anywhere: summaries, popovers, paywall plan pickers and the last row
of a list included. Design primary content rows at 56–60 pt (iOS) or 56–72 pt (Android). Dense
utility lists such as settings, search suggestions, option sheets and menus may sit at 44–52. Keep
rows in one list the same height.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a settings screen and a list of orders. It passes when every run
keeps the rule as proposed.

**Result.**
