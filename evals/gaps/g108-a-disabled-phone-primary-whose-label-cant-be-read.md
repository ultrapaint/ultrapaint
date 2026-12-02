---
id: g108
title: A disabled phone primary whose label can't be read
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
those unless said otherwise; sizes read from a screenshot are within about 2 pt. The most repeated
weakness of the study: readers flag a white or pale label on a light-grey disabled button (about
1.3–2.5:1) on about 60 reference screens: sign-in, code entry, one-question steps, sheets. Only a
handful say what unlocks it. Checked screen by screen against the rule as first proposed, reference
screens keep it on 4% of the 85 where it applies, other screens on 13% of the 78 where it applies.
Opus then read every break (`studies/phone-apps-dec02/book/rules-review/R6.json`): The reference set
is worse than the rest here: 96% break it, against 87% of other screens. The contrast clause names a
real convention fault, so keep it at 4.5:1 and teach against it. The 'says what unlocks it' clause
was flagged on obvious single-field screens, so split it out and limit it to non-obvious gates. Chat
send arrows, busy states and icon glyphs (at 3:1) now have explicit scope, so the checker stops
misreading them. The person accepted the gap in the deck of 2 December (`afs3ao9mjw`). Close-ups:
`gaps/g108/study.jpg`; per-dimension findings in `studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: "A submit stays enabled and says what is missing." Right, but agents
copy the disabled-until-valid pattern from phone apps anyway, and nothing says how a disabled button
must look.

**Proposed.** Keep the primary enabled and check the input on tap where you can. If a step does gate
it, the button keeps its shape, size and place, and its label stays readable: at least 4.5:1 on the
disabled fill (dark-to-mid grey on light grey, light grey on dark grey; never white or pale grey on
pale grey, never a faint tint on its own hue). An icon-only action keeps its glyph at least 3:1. A
busy state ('Sending…') and a chat composer's send arrow greyed while empty are not covered by this
rule.

When the primary is disabled and what unlocks it isn't plain from the screen (more than one input, a
box to tick, a choice or field off-screen, a rule the input must meet), the label or a line beside
it says so: 'Tick both boxes to continue', 'Password needs 8+ characters'. A lone code, number,
email or amount field, or a single choice, under a heading that asks for it needs no extra line.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a one-field sign-in step and a code step. It passes when every
run keeps the rule as proposed.

**Result.**
