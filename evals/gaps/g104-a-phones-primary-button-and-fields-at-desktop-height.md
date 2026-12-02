---
id: g104
title: A phone's primary button and fields at desktop height
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [SKILL.md, references/kinds/form.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Reference
primaries: height median 48 pt (599 screens; iOS 47, Android 54; a tenth under 40), label 16–17 pt
at 600. Reference fields: median 54 pt (249; middle half 47–57). Readers flag 36–43 pt primaries as
short on about 50 screens. Re-measured on close-ups: the primary median 48 pt (middle half 44–54.4,
583 screens); within 2 pt of the first read on 97%; a field median 54 pt (middle half 47–57, 227
screens); within 2 pt of the first read on 91%. Checked screen by screen against the rule as first
proposed, reference screens keep it on 73% of the 671 where it applies, other screens on 64% of the
670 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R2.json`): The button half holds. 65 of the 181
reference breaks are the compact 30–41 pt button used as the main action, which is a real and common
fault, so keep the 44 floor and teach it. Fields run taller than buttons (median 54 pt), so they get
their own 44–64 range, and the 'field and primary share one height' clause should go. The button cap
moves to 60, and search bars, pills, system sheets and composers are written out of scope. That
clears about 77 non-fault breaks; reference compliance should rise to about 85%. The person accepted
the gap in the deck of 2 December (`afs3ao9mjw`). Close-ups: `gaps/g104/study.jpg`; per-dimension
findings in `studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: "Targets are `24×24px` at least (`44×44px` on touch)", a floor only;
`form.md`'s control heights are a desktop form's.

**Proposed.** On a phone, the screen's primary action is 44–60 pt tall; aim for 48–56. This is the
full-width or bottom-pinned button that commits a form, sheet, sign-in, checkout or onboarding step.
Its label is 16–17 pt semibold. Never use the platform's compact 36–40 pt button for that action,
and never stretch it into a slab over 60 pt. Single-line text entry fields are 44–64 pt, which
leaves room for a label inside the box and for code or amount fields set large. The rule does not
cover the platform search bar, chat composers, system alerts and purchase sheets, chips, pills,
in-card or inline buttons, round or icon buttons, or slide-to-confirm controls.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a sign-up step and a checkout form. It passes when every run
keeps the rule as proposed.

**Result.**
