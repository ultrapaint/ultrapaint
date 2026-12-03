---
id: g158
title: How long a hint is and how it ends
kind: missing
decides: product
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-words-19; 12 claims, catalog claims.gap = g158), checked on the five designs the shipped skill made from new briefs
skill: [SKILL.md, references/kinds/form.md, references/words/interface.md]
sections: []
---

**What happened.** All five designs: hints end in a full stop, and onboarding's run to two sentences ('At least 10 characters. A short sentence is easy to remember and hard to guess.'). (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Three sources: a hint is one short sentence, no full stop, carrying only what most people need (how the answer will be used, where to find it, a rule); a longer explanation goes in the page. (Merged rules `t-words-19` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `SKILL.md`: "A line under a label stays only when the user would miss it: a consequence, a scope, …". g04 removes hints that say nothing. Nothing on length or punctuation.

**Proposed.** **Every way**: one short sentence or fragment, only what most people need, read in full by a screen reader every time the field is reached; more goes in the page.

**The ways**: (a) no full stop; (b) a full stop.

**The default**: (a) for a fragment ('For your receipt and the tracking link'), (b) for a whole sentence. DESIGN.md's voice picks.

**Test.** A fresh-brief round on briefs that give it a case, Opus designing, 2 runs of each setting: one setting for each way the design system names (DESIGN.md for a value, a pattern for behaviour, ADR 0194), and one silent. It passes when every design keeps **Every way**, follows the way named, and takes the default when none is.

**Result.**

- The person, 2026-12-03, on the pilot's deck (`hq artifacts/654y2kw45p`): leave the full stop as the product's choice, the agent's call.
