# ADR 0183: A page no code draws is kept as an exploration

Status: accepted, 2026-12-01. Amends 0030 (the implementation link's states), 0102 (the Code
tab's ⋯ menu) and 0115 (which pages a canvas's update takes). Story: UP-121.

## Context

A canvas's Update from code (0115) takes every page of the canvas not linked to its code yet. An
exploration, a board of specs, sketches or options that no code draws, is never linked, so every
update of its canvas listed it again, and the agent read the code once more to judge again that
nothing draws it. Ultrapaint's own `redesign` canvas lists its eight boards on every run.

## Decision

- **The judgement is kept with the link.** `implementation.json` keeps it on the page's entry,
  `exploration: true`, and `ImplementationStatus` gains `exploration`: not bound, judged by an
  agent to be drawn by no code. It is not the page format's, as every state of the link is that
  file's (0030). It never sits beside `ready` or `implemented`, which are the opposite judgement:
  keeping a page as one drops its link and the design as it was implemented, in one undo step,
  so it never reads *Code changed*. A component is never one: it is drawn by code or not
  implemented yet.
- **An agent records it** through `handoff`'s `mark` with `files: []`, inside the editor or
  outside it (0083); `files` left out is still refused, as no judgement was said. The update
  task's step for a page no code draws says to mark it so; an agent without the editor's tools
  leaves it unlinked and names it, as before. The words the tool's description gained are paid
  for inside it: the tools' budget is not raised.
- **It is cleared** by Mark ready, Mark implemented, or *Mark not an exploration* in the Code
  tab's ⋯ menu and the page's menu (`implementation.unmarkExploration`), which make it a draft again.
  A designer does not mark one by hand: the agent's judgement is the trigger, and the editor's
  request can only take it back.
- **A canvas's update leaves it out** and says how many it left out and that naming one has it
  judged again; refused for having nothing to take, it says the same. Named by itself, or as the
  base page of a state, a page is taken whatever it was judged. Named by nothing, the update
  takes only pages whose code changed, so none is ever one.
- **`handoff`'s list** gives explorations after the drafts, each as `: exploration`, not counted
  among them, its last line counting them as pages no code is meant to draw. The Code tab's
  status reads Exploration, muted as a draft's; the page list shows no dot for one.

## Consequences

- A judgement can be wrong, or stop holding when a screen gets built: Mark ready, Mark
  implemented or *Mark not an exploration* takes it back, and naming the page in an update has it
  judged again, the agent keeping it where it still finds no code. The editor never finds that out
  by itself.
- Adopt (*Find its code with an agent*) still takes a canvas's explorations: its own step leaves a
  page drawn by no code unlinked as a design still to build.
