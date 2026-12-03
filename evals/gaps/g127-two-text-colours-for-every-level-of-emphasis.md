---
id: g127
title: Two text colours for every level of emphasis
kind: missing
status: done
found: 2026-12-02
source: the person, challenging the skill's two text colours, with a reference product's four text levels as their example (gaps/g127/levels.png, floor.png)
skill: [SKILL.md, references/color.md, references/system/foundations.md, references/system/extract.md, references/review.md]
sections: []
---

**What happened.** The person challenged a rule they had held: the skill gives text two colours,
the foreground and muted, and they want a third level of emphasis, "if not a fourth". The
reference product they named has four: the title, always the foreground; base, the body text,
slightly lighter than the title; muted, for descriptions, as the skill's muted is now; and faint,
for "text that users should not really read unless they look for it, like timestamps", lighter
still. "We don't need the four levels for every website, but especially for dashboard-heavy
ones I think it's good. But at least we should go for three."

**The skill now.** `SKILL.md`: "Two text colours plainly apart: the foreground for what is read
first (titles, names, values, labels of actions); muted for what qualifies it (descriptions,
hints, timestamps, metadata, placeholders)"; "The foreground computes to `15:1` or more on its
background; muted to about `4.5–5.5:1` … darker than `6:1`, muted blurs into the foreground".
`references/system/extract.md` reads a product's text greys as two: "Two text colours usually:
the darkest is the foreground, the next muted." A third level comes from weight, size and space
only (g03 capped muted at two roles a region rather than add a grey), so a timestamp and the
description beside it share one grey, and a dense screen's titles and running text share the
foreground.

**The floor.** The reference product's greys, measured from its screens
(`gaps/g127/measured/`): in its light theme, IDs, dates and labels at `6.1–6.9:1`, and a fainter
grey at `2.8–3.2:1` for placeholders only; in its dark theme, IDs, dates and section labels at
`3.5–3.8:1`. Faint sits under WCAG's `4.5:1` (1.4.3) by choice, so it takes only text found when
looked for and repeated beside what it belongs to (an id, a timestamp, a count, a placeholder),
never a value, an error or the one place a fact someone acts on is shown; muted holds AA.

**Proposed** (`candidates/text-levels-1`):

| Level | Contrast on the background | What it is for | Where |
| --- | --- | --- | --- |
| Foreground | `15:1` or more | Titles, names, values, labels of actions | Every product |
| Base | about `10–12:1` | Running text under a title: a row's summary, a message's body | A technical product |
| Muted | about `6.5–7.5:1` | Descriptions, hints, metadata read in passing | Every product |
| Faint | about `3.5:1` (`3–4:1`) | Timestamps, counts beside a title, ids, placeholders | Every product |

The number of levels follows the character (one value each, never a menu): technical products
take four, humanistic and expressive ones three. Tokens: `faint-foreground`, and
`base-foreground` on a technical product, beside shadcn's `muted-foreground` (`text-base` is
already a size in Tailwind, so base keeps the `-foreground` suffix). In one region a level plays
at most two roles (g03's rule, widened); a new review row catches a timestamp, a count or an id in
the description's grey. Extraction reads each grey a product's text uses as a level.

**Test.** A fresh-brief round on dense screens (an issue list, an inbox, an audit log, a
dashboard) and on two humanistic ones, the candidate against the shipped skill, 2 runs each, Opus
designing: per screen, the text levels used and what each carries, every level's contrast
computed in each theme (muted or above under `4.5:1`, or faint under `3:1` or carrying a fact acted on, counts as a fault), whether each level stays apart
from the one above it (muted against the foreground, which the skill now blurs past `6:1`), and blind pairwise; then the
person's eye on the dense screens side by side, as the levels' gain is in how a screen reads.

**Result.**

- `g127`, decided in part (the person, 2026-12-03, `decisions/g127-dec02`): three levels on every product and four on technical ones, as the agent called it; the round after g126's. The floor is open: "most of the times you recommend contrasts you are too harsh … I want that you look at the references and show me actual colors. From the image you showed me the faint colors are closer to the 3.2:1 rather than the 4.5:1 since they must really [be] faint texts." The faint level's contrast is measured in the reference product's and the corpus's screens and put to the person before the round.
- `g127`, the floor decided (the person, 2026-12-03, `decisions/g127-dec03`): muted at about `6.5:1`, as the agent called it; faint "as the reference product", the reference product's: about `3.5:1`, under AA by choice and limited to text found when looked for, against the agent's call of `4.5:1`. `candidates/text-levels-1` takes it before the round.
- `fr-opus-tl1` against `fr-opus-tl0` (2026-12-03, Opus designing; candidate 2 runs and shipped 1 on the audit log, the support inbox and the recipe; every text node measured on the rendered page, `gaps/g127/round/`, light only, as no design drew a dark theme; blind pairwise skipped for the week's quota): shipped, two greys in every design, times in the description's grey at about `5:1`. Candidate: the inbox in four levels both runs (times, ticket number, file size, placeholder faint at `3.6:1`; previews in base); the audit log in three or four, its times kept muted (`6–7:1`) as what the log is read for, faint only on a keyboard hint and the placeholder; the recipe in two, faint defined and nothing needing it. No muted or darker text under `4.5:1`; faint on no value, error or action; faint under `3:1` once, a time on the inbox's selected row (`2.95`), set against white only. Put to the person (`decisions/g127-dec03b`): faint computed on tinted surfaces too, and shipping.
- `g127`, shipped (the person, 2026-12-03, `decisions/g127-dec03b`): faint computed on tinted surfaces too, and the candidate shipped with it, both as the agent called them.
