---
id: g125
title: Phone text links and lone glyphs tappable only on their ink
kind: missed
status: open
found: 2026-12-02
source: the phone app study of 2 December (studies/phone-apps-dec02), deck afs3ao9mjw
skill: [SKILL.md, references/accessibility.md]
sections: []
---

**What happened.** The phone app study of 2 December 2026 (`studies/phone-apps-dec02/` in the data
directory) read 3,274 shipped phone screens, iOS and Android, one by one with Opus. 897 of them are
reference screens: clean, light and mainstream, the kind the person wants taught. Counts are of
those unless said otherwise; sizes read from a screenshot are within about 2 pt. Of 571 reference
screens listing a target under 44 pt, about 110 list a text link (Skip, Log in, Forgot password,
14–22 pt) and about 60 a lone glyph (close ×, info, eye, checkbox). Readers flag the ones with no
visible padded area. A screenshot can't show a tap area, so this rests on how small the ink is.
Related: g49. Checked screen by screen against the rule as first proposed, reference screens keep it
on 89% of the 742 where it applies, other screens on 81% of the 779 where it applies. Opus then read
every break (`studies/phone-apps-dec02/book/rules-review/R23.json`): About three quarters of the
reference breaks (61 of 79) are inline legal links, accessories nested on a card or field,
near-misses at 40 pt, or full-row checkboxes. None of these is a real fault. The exemptions and the
40 pt spacing bring the reference screens to about 98%. What is left is worth teaching: links and
glyphs packed about 30 pt apart, an undersized ×, and legal lines jammed under the primary button.
The person accepted the gap in the deck of 2 December (`afs3ao9mjw`): "Checkboxes should ideally be
selectable also clicking on the label? In web this is easy but on native idk? But yes for the rest
you are right." Native platforms do it too: a checkbox row is one target. Close-ups:
`gaps/g125/study.jpg`; per-dimension findings in `studies/phone-apps-dec02/book/`.

**The skill now.** `SKILL.md`: "Targets are `24×24px` at least (`44×44px` on touch), reached by
padding" (a checkbox, a chevron).

**Proposed.** Standalone text links and lone glyph buttons (Skip, Not now, Log in, Forgot password,
Resend, See all, a lone ×, i, eye) keep their small look but get a 44 × 44 pt target by padding. No
separate control may fall inside that box, and neighbouring targets never overlap: small targets sit
44 pt apart centre to centre, or where they must sit closer (never under 40), each target is cut
at the midpoint between them. Never stack Skip under another link at 30 pt.

A glyph that sits on a tappable card, field or banner (a field's clear ×, a card's heart) counts as
clear: it takes its own 44 × 44 pt out of the container. Only separate controls count against it.

Links inside a sentence, such as Terms and Privacy in a consent line, are exempt from the 44 pt box.
Make them visibly distinct, and keep that line at least 12 pt clear of any button.

A checkbox and its label are one target. The label sits right beside the box, or the box sits at the
trailing edge of a full-width row that it toggles.

**Test.** A fresh-brief round on a phone, the candidate against the shipped skill. No fresh brief is
a phone app yet: it needs one with a sign-in step with a Forgot password link and a Remember me
checkbox. It passes when every run keeps the rule as proposed.

**Result.**
