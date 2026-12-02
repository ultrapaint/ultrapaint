---
id: g122
title: Sign-in provider buttons short, mismatched or with logos out of line
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [references/kinds/form.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Of 94 reference
sign-in screens, 53 offer email, 37 one provider and 35 another, 20 a third. Readers praise a fixed
logo column with centred labels and fault buttons under 44 pt, of mixed heights, or narrower than
the fields. Checked screen by screen against the rule as first proposed, reference screens keep it
on 24% of the 54 where it applies, other screens on 44% of the 63 where it applies. Opus then read
every break (`studies/phone-apps-dec02/book/rules-review/R20.json`): Most reference breaks come from
the alignment clause. The centred mark-and-label unit is standard and fine, and "lined up" made the
checker penalise centred labels, which the proposal itself asked for. The rule now accepts any
consistent mark treatment plus one fallback link, and keeps its force on what is actually wrong:
short or mismatched heights, inset widths, and icon-only or half-width ways. The person accepted the
gap in the deck of 2 December (`afs3ao9mjw`). Close-ups: `gaps/g122/study.jpg`; per-dimension
findings in `studies/phone-apps-dec02/book/`.

**The skill now.** `references/kinds/form.md`: "one full-width outline button per provider stacked
under it, or a
row of equal logo-only buttons after an "or" set in a rule"; no height, spacing or mark placement.
The proposal drops the logo-only row: that clause goes when it is adopted.

**Proposed.** Every way in (a provider, email, phone, passkey) is its own full-width labelled
button. Each matches the primary's width, radius and height within 2 pt, at 47–55 pt tall, with
buttons 8–16 pt apart. Never use icon-only circles or tiles, half-width pairs, or list rows for some
of the ways. Give the mark the same treatment on every button: either a fixed leading column 16–22
pt from the button edge with the label centred on the button, or mark and label centred together as
one unit. A way with no brand mark, such as email, may leave its slot empty. One clearly secondary
fallback, such as "more options" or "use a password instead", may be a single text link below the
stack.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a sign-in screen with three ways in. It passes when every run
keeps the rule as proposed.

**Result.**
