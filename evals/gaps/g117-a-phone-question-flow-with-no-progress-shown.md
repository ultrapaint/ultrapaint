---
id: g117
title: A phone question flow with no progress shown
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
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Onboarding:
progress bar 23%, dots 15%, step count 4%. About 29 of 63 reference question steps show progress;
readers fault missing progress on many of the rest. Checked screen by screen against the rule as
first proposed, reference screens keep it on 41% of the 253 where it applies, other screens on 45%
of the 247 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R15.json`): The breaks are almost all plain omissions
on clearly multi-step runs, and the checker told real step progress apart from carousel dots and
lone pills, so the rule stands and the shipped apps are the weak spot. Teach it as written. The only
clarifications: interstitials may drop the indicator, and the indicator must show position and
total. The person accepted the gap in the deck of 2 December (`afs3ao9mjw`): "I don't know if it's
better a thin bar than some dots, but I know that showing progress on an onboarding is a good ux."
Close-ups: `gaps/g117/study.jpg`; per-dimension findings in `studies/phone-apps-dec02/book/`.

**The skill now.** `references/kinds/form.md`: "Progress is a vertical stepper in a side panel a
step off the page, or a row of pill dots". A side panel has no room on a phone, and nothing says a
phone flow must show it.

**Proposed.** A run of two or more question or onboarding steps on a phone shows progress on every
step, first to last, in the same place each time: in the top bar beside back, or just under it. Use
one of three forms, chosen to fit the product's look:
- a thin bar 2–4pt high, accent fill on a light tint track, spanning the content width, cut into
one segment a step or with a "2 of 5" count beside it, so it shows the total;
- a row of dots or segments, one per step, 6–8pt dots or segments with 4pt gaps, current and done
filled, the rest tinted;
- a caption-size "Step 2 of 5" label.

Advance the fill with a short animation when the user moves forward. The indicator must show both
where the user is and how many steps there are. Paging dots for a carousel inside a step, a single
lone pill, or a count of picks do not satisfy this. Interstitials in the run (paywall, loading,
success) may hide the indicator; the question steps around them still show it.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with an onboarding of four questions. It passes when every run keeps
the rule as proposed.

**Result.**
