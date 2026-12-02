---
id: g113
title: A phone sheet dismissed only by an unseen swipe
kind: missed
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [references/kinds/dialog.md, references/review.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. 53 of 240 reference
sheets close by swipe only; 38 of those show a grabber. Of the 15 with neither grabber nor close,
readers flag the missing exit on 9. Related: g92. Checked screen by screen against the rule as first
proposed, reference screens keep it on 87% of the 207 where it applies, other screens on 84% of the
274 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R11.json`): Most breaks are real: sheets that are only
stepped through with a back chevron, and paywalls or forms with no visible exit. The skill should
teach against both. The rest come from the wording: labelled exits like Skip, Done and Okay, and
alerts that close through their own buttons, were scored as breaks. The rewrite counts those and
names what does not count. The person accepted the gap in the deck of 2 December (`afs3ao9mjw`).
Close-ups: `gaps/g113/study.jpg`; per-dimension findings in `studies/phone-apps-dec02/book/`.

**The skill now.** `references/review.md`, U1: "A dialog, step or mode left only by finishing it"
needs "Cancel, Back, Escape, a visible exit". A phone has no Escape.

**Proposed.** A sheet shows how it leaves. If it swipes away, it has a grabber at its top centre.
Otherwise it has a close X or Cancel at its top, at least 44×44pt. A labelled button that closes the
sheet (Done, Skip, Not now, Okay) also counts. Next, Restore or a back chevron do not count. On
every step of a multi-step sheet, the close X sits next to the back chevron. A paywall always has a
visible close. Centred alerts that close through their own buttons, and persistent sheets that only
resize, are not judged by this rule.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a sheet (a filter, a share, a confirmation). It passes when every
run keeps the rule as proposed.

**Result.**
