---
id: g110
title: A short phone step's primary left mid-screen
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
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Pinned at the
bottom: onboarding 77% (137), permission 79% (29), forms 62%; full width on 68%. Readers fault
buttons floating mid-screen, out of thumb reach. Related: g90. Checked screen by screen against the
rule as first proposed, reference screens keep it on 59% of the 385 where it applies, other screens
on 50% of the 410 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R8.json`): Most breaks are real faults the skill should
teach against: narrow pills, extra insets, half-width rows, buttons parked under the field, and
gesture-only advancing. About 23 come from filter, camera, chat and tap-to-advance screens that the
wording let in. The rule now names those exemptions, fixes the margin, height and keyboard
behaviour, and says where secondaries and Back go. The person accepted the gap in the deck of 2
December (`afs3ao9mjw`). Close-ups: `gaps/g110/study.jpg`; per-dimension findings in
`studies/phone-apps-dec02/book/`.

**The skill now.** `references/kinds/form.md`: "On a long form on a phone, the primary stays
reachable, fixed to the bottom". Nothing for a short step.

**Proposed.** On a phone step with one job (an onboarding page, a permission primer, a single
question, a paywall), pin one primary to the bottom.
- **Size and place:** full width between the side margins the content uses (16–24 pt), neither inset
further nor edge to edge. 50–56 pt tall, 16–24 pt above the bottom safe area. When the keyboard is
up, the button rides on top of it.
- **Open space:** leave the space between the content and the button open. Don't lift the button up
under the field, the copy or a card.
- **Secondary actions:** Skip, Not now, Restore and sign-in go as a text link under the primary or
in the top bar, never as a half-width button sharing its row. Back goes in the top bar.
- **No hidden primaries:** a swipe, page dots, 'tap to continue' or press-and-hold is not a primary.
A multi-select step shows its primary from the start, disabled until the choice is valid.
- **Paywalls:** the plans scroll; the buy button stays pinned with the price line and legal links
under it.
- **Not covered:** filter and search sheets (Reset and Apply), camera review (Retake and Use),
system alerts and confirm dialogs, a chat-style input whose send control sits in the field, and a
single-choice question where tapping an option advances.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with an onboarding question and a permission primer. It passes when
every run keeps the rule as proposed.

**Result.**
