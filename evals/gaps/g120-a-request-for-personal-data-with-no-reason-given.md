---
id: g120
title: A request for personal data with no reason given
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
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Helper text on 28%
of reference form screens, 49% of sheets. Readers single out the reason line ("we'll send your
receipts here") and the echoed destination of a code. Checked screen by screen against the rule as
first proposed, reference screens keep it on 69% of the 71 where it applies, other screens on 69% of
the 58 where it applies. Opus then read every break
(`studies/phone-apps-dec02/book/rules-review/R18.json`): 19 of 22 reference breaks are real
omissions, and reference and other screens miss equally. This is a common fault to teach, not a rule
to loosen. The rewording names sex, health dates and state, and says that glyphs, privacy promises
and truncated lines don't count. It also excludes search-query places and non-personal fields like a
pet's birthday, which caused the 3 false breaks. The person accepted the gap in the deck of 2
December (`afs3ao9mjw`). Close-ups: `gaps/g120/study.jpg`; per-dimension findings in
`studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: a line under a label stays for "a consequence, a scope, a
constraint"; a reason for asking is not on the list.

**Proposed.** A step that asks for personal data about the user gives the reason in one muted line
under the question or field, fully visible and not truncated. Personal data here means phone number,
birthdate or age, sex, address or state of residence, legal name, or a health date. Examples of a
reason: 'We'll text a code to confirm it's you', 'You must be 18 or older', 'Used to check what's
available in your state'. A ? glyph, a tooltip or a 'we won't share this' promise is not a reason. A
place typed as a search query, and details about a pet or an item, are not personal data and need no
line. A code step says where the code went: the number masked to its last four digits (for example
•••• 4821) or the email address it went to, with a 'Change'
link.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a sign-up asking a phone number, then its code. It passes when
every run keeps the rule as proposed.

**Result.**
