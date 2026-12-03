# ADR 0200: The prototype is named the presentation

Status: accepted, 2026-12-03. Amends 0075 and 0185 (the names they give the workspace, its
button and the right panel's third tab).

## Context

Ultrapaint called the workspace where a canvas's routes are clicked through the **prototype**
(0075, 0185). The person wants a place to design motion, where elements of a page animate frame
by frame until they feel natural, and "prototype" is the word for it: a prototype is how a
design moves and responds, and clicking from page to page is presenting the design. The word
cannot name both.

## Decision

- The workspace is the **presentation** everywhere it was the prototype: on screen (Play
  presentation, Close presentation, the right panel's **Presentation** tab), in commands
  (`workspace:presentation`), in links (`?mode=presentation`), in the code (`Workspace`
  `"presentation"`, `canvas/presentation.tsx`, `panels/inspector-presentation.tsx`,
  `PresentationInspector`), in the agents' docs and tool descriptions, in the glossary and in the
  user docs. Earlier ADRs keep the word they were written with.
- What was saved under the old name keeps working: a link with `?mode=prototype` opens the
  presentation, a person's keys for `workspace:prototype` are read as
  `workspace:presentation`'s, and the device kept under `ultrapaint:prototype-device` is read
  when none is kept under `ultrapaint:presentation-device`.
- "Prototype" is free for the place where motion is designed (ADR 0201).

## Consequences

- Nothing on the wire or in a page file changes: no contract field, tool name or parameter
  named the prototype.
- The editor's own designs in `docs/designs/` still draw the old labels until they are next
  redesigned; they are pictures of the editor, not its code.
