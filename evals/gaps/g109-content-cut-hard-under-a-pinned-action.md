---
id: g109
title: Content cut hard under a pinned action
kind: missing
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [references/layout.md, references/surfaces.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Readers praise a
40–50 pt fade into a pinned button on sheets, onboarding and filter screens, and flag a hard cut (a
row sliced mid-word against a bare white bar) on 11 reference screens. Reference pinned actions: 77%
on bare ground; a solid bar with a hairline on 29% of Android, 64% of search screens. Checked screen
by screen against the rule as first proposed, reference screens keep it on 81% of the 221 where it
applies, other screens on 68% of the 189 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R7.json`): The core holds. 23 of the 41 reference
breaks, and most of the other screens' breaks, are content sliced against bare ground above a pinned
button, and the skill should teach against that. Most of the remaining reference breaks are tab bars
and toolbars, which the checker folded into "pinned action". Splitting those into R7b gives them a
rate of their own, keeps R7a's rate honest, and names the exemptions (floating buttons,
card-internal edges, browser chrome). The person accepted the gap in the deck of 2 December
(`afs3ao9mjw`). Close-ups: `gaps/g109/study.jpg`; per-dimension findings in
`studies/phone-apps-dec02/book/`.

**The skill now.** Nothing.

**Proposed.** Pinned action. When content scrolls under a pinned action (a bottom button, action
bar, composer or pinned banner), mark the edge with either:
- a 40–50 pt fade from the ground into the action, or
- a solid bar with a 0.5 pt hairline (or a blurred material) on top.

Never let a row, picture or line of text stop at a bare edge, with nothing to say where the page
ends and the action begins. When content is short and does not reach the action, the action sits on
the bare ground, with no bar and no fade.

Out of scope for R7a:
- tab bars and editing toolbars (see R7b)
- a small floating round button over content
- a scroll region clipped at the edge of its own card
- browser chrome

Bottom bars. A tab bar or bottom toolbar that content scrolls under carries a 0.5 pt hairline or a
blurred material on its top edge. A flat white bar with content sliced against it is a fault.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a filter sheet and an onboarding choice of many tiles. It passes
when every run keeps the rule as proposed.

**Result.**
