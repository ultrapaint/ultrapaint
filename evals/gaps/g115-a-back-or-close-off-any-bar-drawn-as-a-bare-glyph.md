---
id: g115
title: A back or close off any bar drawn as a bare glyph
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [references/accessibility.md, references/kinds/navigation.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. About 40 reference
screens draw a floating back or close as a 44–50 pt control; readers flag 24–36 pt ones as small and
about 20 bare 13–17 pt × glyphs on sheets as faint exits. Checked screen by screen against the rule
as first proposed, reference screens keep it on 53% of the 134 where it applies, other screens on
39% of the 173 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R13.json`): The rule is right about bare glyphs, faint
backings and tiny circles, and those make up most real breaks on both sets. But 44 pt was read as
drawn size, which failed 28 reference screens whose clear 28–42 pt circles are fine. The reword
separates the drawn shape (≥28 pt, visible at ≥3:1) from the tap target (≥44 pt) and narrows the
scope to the screen's own back, close and share, which lifts reference adherence to about 75%
against about 56% for the others. The person accepted the gap in the deck of 2 December
(`afs3ao9mjw`): "Let's not define that it must be a visible circle because that could change based
on the app visual design. But a minimum size would be good." Close-ups: `gaps/g115/study.jpg`;
per-dimension findings in `studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: "Targets are `24×24px` at least (`44×44px` on touch)". Nothing for a
back or close over a photo or on a sheet with no title row.

**Proposed.** A back, close or share placed off any bar (over a picture, or on a sheet or dialog
with no title row) is drawn as a control that reads as one on whatever is under it, never a bare
glyph: at least 28 pt across as drawn, its glyph about 14–20 pt, its tap area 44 × 44 pt with about
8 pt clear around it. Over a photo or busy art it needs a ground of its own (an opaque or blurred
fill, or a scrim) at 3:1 or more against what is under it. How it is drawn follows the product's
look. It covers the screen's or sheet's own back, close and share, not inline dismisses on cards,
banners, chips and fields.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a detail screen over a photo and a sheet with no title row. It
passes when every run keeps the rule as proposed.

**Result.**
