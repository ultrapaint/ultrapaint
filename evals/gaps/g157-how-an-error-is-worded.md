---
id: g157
title: How a field's error is worded
kind: missing
decides: product
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-words-15, t-errors-08, t-errors-09, t-words-14; 43 claims, catalog claims.gap = g157), checked on the five designs the shipped skill made from new briefs
skill: [references/words/interface.md, references/words/voice.md]
sections: []
---

**What happened.** Four of five designs, in part. Missing answers are already instructions ('Enter your full name.'), as the source asks, but choices say 'Choose yes or no.' and limits are explained ('This number is too short. A phone number here has 10 digits; you've entered 7.') instead of the limit alone. One 'a valid VAT number' slipped through. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** Four rules, mostly one source: each error built from the field's label, a missing answer told as an instruction and a broken limit as the limit with its number, the same form for every field; no generic message, no jargon, no pleading, no jokes, no codes and no blame. (Merged rules `t-words-15`, `t-errors-08`, `t-errors-09`, `t-words-14` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `interface.md`, Errors and hints: say what to do, not what is forbidden; `voice.md`: the user never blamed, no joke in an error.

**Proposed.** **Every way**: a missing answer is an instruction that names what is missing; a broken limit states the limit with its number; one form across the product; never a generic message, jargon, a plea, a joke, a code or blame.

**The ways**: (a) terse: the instruction or the limit alone; (b) explained: what is wrong, the rule and an example, as the designs write now.

**The default**: (b), with the Every way's bans. The voice in DESIGN.md picks.

**Test.** A fresh-brief round on briefs that give it a case, Opus designing, 2 runs of each setting: one setting for each way the design system names (DESIGN.md for a value, a pattern for behaviour, ADR 0194), and one silent. It passes when every design keeps **Every way**, follows the way named, and takes the default when none is.

**Result.**

- The person, 2026-12-03, on the pilot's deck (`hq artifacts/654y2kw45p`): leave the fixed templates out of the skill, the agent's call.
