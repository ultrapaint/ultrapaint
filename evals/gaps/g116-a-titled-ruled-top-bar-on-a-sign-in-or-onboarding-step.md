---
id: g116
title: A titled, ruled top bar on a sign-in or onboarding step
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [references/kinds/navigation.md, references/kinds/form.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Onboarding bars:
56% no title, 95% no divider, 45 pt; only 57 of 167 onboarding screens have a bar at all. Sign-in
bars: 67% no title, 94% no divider; back 52%, close 30%. Checked screen by screen against the rule
as first proposed, reference screens keep it on 76% of the 338 where it applies, other screens on
70% of the 349 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R14.json`): Excluding browser-sheet chrome, which
accounts for about a fifth of both sets' breaks, leaves a sound rule. Most real breaks are a title
or brand band in the bar, a common fault worth teaching against. The change is a scope edit plus two
narrow allowances: a region/language picker as the trailing control, and no back on root or
irreversible steps. The person accepted the gap in the deck of 2 December (`afs3ao9mjw`). Close-ups:
`gaps/g116/study.jpg`; per-dimension findings in `studies/phone-apps-dec02/book/`.

**The skill now.** Nothing on a step's bar; `SKILL.md`: "The page title says what the screen is in
two to four words."

**Proposed.** On a sign-in, sign-up or onboarding step that the app draws, the bar is bare, 44–56
pt, on the screen's own ground. It holds back (close when the flow is a modal) and at most one
trailing action: a text action (Skip, Help) or a compact language/region picker. No title, no logo
or wordmark, no fill, no divider or shadow. The step's question is the heading in the content, and a
sign-in/sign-up segment row sits in the content too. Leave out back only where there is nothing to
go back to: the flow's first screen when it is the app's root, or the step after something that
can't be undone (account created, code verified). A system or in-app browser sheet showing a
third-party sign-in keeps its own chrome and is not judged by this rule.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a sign-up flow of three steps. It passes when every run keeps the
rule as proposed.

**Result.**
