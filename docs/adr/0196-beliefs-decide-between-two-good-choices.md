# ADR 0196: Beliefs decide between two good choices

Status: accepted, 2026-12-03. Amends 0065 (DESIGN.md holds what the product chose). Follows 0168
(review models are told what the product chose), 0194 (patterns).

## Context

Rules and patterns cover the situations someone wrote down. Between them an agent still meets
choices where both answers are good: ask before a delete or offer Undo, show more on screen or
give it room, automate a step or leave it to the person. Writing a few principles down as trade-offs ("X over Y") lets a choice no rule settles still be
made the product's way. DESIGN.md's Overview said what the product is, not which way it
leans.

## Decision

- **Beliefs** are three to five lines under `### Beliefs` in DESIGN.md's Overview, each a
  trade-off the product makes, "X over Y" and why in a few words ("Undo over asking first: what can
  be taken back happens at once"). They are the product's choice, so DESIGN.md's (0065); a
  trade-off that holds for any product stays the skill's.
- `/init` drafts them in its third step with the person, each with a recommendation; the
  DESIGN.md guide asks for them in the Overview.
- **Told as a tie-break.** The designer's briefing tells DESIGN.md whole as before and, when it has
  Beliefs, adds that they decide wherever the rules leave two good choices: take the one they put
  first (`conventionsOf`).
- **Checked.** Review models are told them with the rest of the product's choices (0168): a page
  that takes the second where nothing forces it is a finding that quotes the belief.
- This repository's DESIGN.md states the editor's five.

## Consequences

- A DESIGN.md without Beliefs behaves as before.
- A belief is only as good as its "over": a line without a real second choice ("quality over
  nothing") decides nothing, and nothing but the person checks that.
