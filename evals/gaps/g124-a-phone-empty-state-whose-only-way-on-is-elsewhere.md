---
id: g124
title: A phone empty state whose only way on is elsewhere
kind: missed
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [SKILL.md, references/states.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Empty screens (36):
text 34, heading 24, picture 19, a button on only 15. Readers call about 15 dead ends, or note that
the only way on is a small link or a + elsewhere. Checked screen by screen against the rule as first
proposed, reference screens keep it on 49% of the 79 where it applies, other screens on 43% of the
63 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R22.json`): About two thirds of the breaks are real
faults: action only elsewhere, obvious action missing, or action too small or hidden. The rest come
from applying the full empty-state kit to search results, small sections and regions the user cannot
act on. Split the rule into main empty states and sections, and exempt search and cannot-act
regions, so the checker stops flagging those. The person accepted the gap in the deck of 2 December
(`afs3ao9mjw`). Close-ups: `gaps/g124/study.jpg`; per-dimension findings in
`studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: "An empty state says it is empty and offers the action that fills
it". Agents point to the top bar's + instead of placing the action.

**Proposed.** An empty region tells the user what goes there and holds the next step inside it,
visible on screen.

**Main empty state** (the region is the screen's main content):
- a picture or icon, 64–120 pt;
- a 17–24 pt heading;
- one muted line, 13–15 pt;
- one filled button, 44–48 pt tall, for the main next step.

The button stays even when the same action sits in the top bar or a floating button.

**Empty section or card** inside a screen that has other content:
- one muted line;
- one inline text button with a 44 pt tap target;
- no picture and no large button.

**Exempt:**
- **Search with no results.** The field is the way on. Repeat what was searched, and offer 'Clear
filters' or a suggestion when one exists. An empty recent-searches block can simply be hidden.
- **Regions the user cannot fill** (no transactions yet, nothing on offer, content others post).
Give one plain line saying when it will fill, and no invented button. Where a browse or
change-location step exists, give it.

**The button must:**
- sit inside the region, not under a bar or in a snackbar;
- do the region's own job, not Refresh when the job is Publish.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a list screen with nothing in it yet. It passes when every run
keeps the rule as proposed.

**Result.**
