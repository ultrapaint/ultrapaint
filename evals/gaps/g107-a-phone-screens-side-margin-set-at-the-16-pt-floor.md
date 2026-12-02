---
id: g107
title: A phone screen's side margin set at the 16 pt floor
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [SKILL.md, references/layout.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Reference side
margin: median 20 pt (888; middle half 17–26, a tenth at 16). Onboarding, sign-in and sheets: 24.
Readers call 12 pt margins tight. Re-measured on close-ups, the side margin is median 20 pt (middle
half 16–24, 769 screens); within 2 pt of the first read on 81%. Checked screen by screen against the
rule as first proposed, reference screens keep it on 28% of the 880 where it applies, other screens
on 23% of the 932 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R5.json`): Most breaks come from a band that is too
narrow (16–18 and 26–32 pt are what well-made screens use) and from a checker counting card padding,
bar glyphs and centred blocks as margins. The rule now allows 16–24 everywhere and up to 32 on
sparse steps, says what to measure, and keeps the real faults: anything under 16, a button off the
text column, and small drift between edges that should line up. The person accepted the gap in the
deck of 2 December (`afs3ao9mjw`). Close-ups: `gaps/g107/study.jpg`; per-dimension findings in
`studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: "Text and controls stay `16px` or more inside the edge on a phone".
It is a floor, and agents take it as the value.

**Proposed.** Side margin: content starts 16–24 pt from the screen's sides (20 is the default). On a
sparse single-task screen (onboarding, sign-in, permission primer, empty state, short sheet) it may
go up to 32. Never under 16. Text, fields, buttons, section headings and the outer edges of cards
share one edge on the left, and the right side mirrors it. The primary button lines up with the text
above it unless it is a compact centred button. What does not count:
- anything inside a card, which follows the card's own padding;
- top and bottom bar items, which sit on the bar's inset;
- centred, width-capped text blocks;
- full-bleed media, dividers and fills, and scrolling rows that run off the trailing edge (they must
still start on the margin);
- dialogs and floating sheets, which are measured from their own edge;
- anything behind a scrim.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with an onboarding step and a home screen. It passes when every run
keeps the rule as proposed.

**Result.**
