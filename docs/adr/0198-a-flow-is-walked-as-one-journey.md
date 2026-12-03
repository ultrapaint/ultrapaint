# ADR 0198: A flow is walked as one journey

Status: accepted, 2026-12-03. Follows 0063 (the review loop), 0074 (nothing prompts an agent on
its own), 0194 (patterns, whose examples are a flow), 0196 (beliefs).

## Context

Designs are made and reviewed a page at a time. A journey breaks between pages: a step that does
not follow from the last, a thing named one way on one page and another on the next, a missing
loading or error state, no way back. Each page can pass alone while the journey fails, so a flow is judged by walking it in order as
its user would.

## Decision

- **`/flow <pages | pattern>`** walks pages in order as the person would: it reads each, judges
  the journey rather than each page (each step follows from the last, one name and place for each
  thing, a state or a way back for every turn, DESIGN.md's Beliefs held across it), fixes what
  breaks it on the page where it breaks, asking the person only what they cannot see, and ends with
  a summary. Given a pattern, it walks the pattern's examples (its flow, 0194).
- **The review sees journeys too.** Review models judge pages that are steps of one journey as the
  person would go through them, a break being a finding on the page where the journey breaks.
- **Started by the person.** A pattern with two examples or more, not counting Don'ts, has **Walk
  the flow** in its inspector: a `/flow` prompt naming it, drafted for the person to send (0074).

## Consequences

- Nothing walks a flow unasked; a journey's breaks are found when the person asks, or when the
  review happens to see the pages together.
- Left for later: a flow made of pages that no pattern lists, picked on the canvas.
