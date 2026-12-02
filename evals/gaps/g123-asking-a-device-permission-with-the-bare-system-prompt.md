---
id: g123
title: Asking a device permission with the bare system prompt
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [references/states.md, references/kinds/dialog.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. 29 of 31 reference
permission screens are the app's own primer before the system prompt, 22 with a picture (often a
mock notification), 30 with a primary and 13 with a way to decline. Readers fault cold prompts on
launch or over an empty screen. Checked screen by screen against the rule as first proposed,
reference screens keep it on 31% of the 45 where it applies, other screens on 31% of the 93 where it
applies. Opus then read every break (`studies/phone-apps-dec02/book/rules-review/R21.json`): Over
half the reference breaks are Continue-only primers that hand off to the system prompt, which is the
compliant pattern on one major platform. So the Not now requirement is dropped, the system prompt
counts as the decline, and the picture can be an icon. The real faults stay: cold prompts, headings
that name no benefit, coaching which button to tap, and blocking progress. Under the loosened rule
the reference screens keep it on about 25 of 45 (≈56%). The person accepted the gap in the deck of 2
December (`afs3ao9mjw`). Close-ups: `gaps/g123/study.jpg`; per-dimension findings in
`studies/phone-apps-dec02/book/`.

**The skill now.** Nothing.

**Proposed.** A device permission is asked first by the product's own screen or sheet, at the moment
the feature needs it (a sheet over the screen it serves, or one onboarding step).

The primer has:
- a heading naming what the person gets, not the permission's name, a greeting or 'a better
experience'
- one line of body
- a picture or icon of that benefit
- one neutral primary (Continue or Next) that always brings up the system prompt

The system prompt's own Don't Allow is the decline. A Not now or close on the primer is optional,
and allowed only where it doesn't skip the system prompt against platform rules. This is the
first request: once the person has declined, the system will not ask again, so the primer's primary
opens the product's page in the system settings and says so ("Turn on in Settings").

Never:
- fire the system prompt cold over a splash, a blank screen, a paywall or an unrelated step
- tell the person which system button to tap
- keep Next disabled until access is granted
- reward the person for allowing

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with an app that needs notifications or the location. It passes when
every run keeps the rule as proposed.

**Result.**
