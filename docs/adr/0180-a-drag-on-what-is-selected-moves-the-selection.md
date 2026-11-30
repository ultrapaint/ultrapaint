# ADR 0180: A drag on what is selected moves the selection

Status: accepted, 2026-11-30. Amends 0075 (a press inside a selected page is about what is under
the pointer) and 0133 (the gestures a press inside a page begins).

## Context

The person selected a page, picked more frames (Shift-click, or a marquee on the ground), pressed
inside one of them and dragged (UP-299). Nothing moved: a marquee was drawn in that page instead.
A press inside a frame decided on travel between a drag of the node under it and a marquee in it
(`use-frame-pointer`'s `travel`); a page selected as a whole counted as nothing selected (0075),
and the frames picked together (`canvas-picks`, 0121) were never asked. Moving the picked frames
existed only from a page's name. Several nodes selected in a page were no better: a drag of one
selected it alone and moved it alone.

## Decision

A press inside something selected, once it travels, moves the selection; a press on anything not
selected does as before (it selects, drags what is under it, or draws a marquee). In order:

- **Frames picked together**, pressed inside any of them: every one picked moves with the
  pointer, as a press on a page's name moves them (`frame-gesture`'s `movesFrames`, one gesture
  for both, `picksGesture`): the pages saved as one step, the nodes on the canvas held until their
  documents have them.
- **A page selected as a whole**, pressed anywhere inside it (or inside one of its views): its frame
  (the view's) moves, snapped and saved as a move by its name is (`frameGesture`). A press that
  does not travel is still a click, which steps into the page as 0075 says.
- **Several nodes selected in a frame**, one of them pressed: the drag carries all of them
  (`Dragged`'s `nodes`, in their order in the tree), outlined each where it is from the one pressed
  and labelled "N elements"; the page's root, a layer of an instance (0114), a locked node and one
  inside another carried stay behind. Let go, they land together in one edit and one undo step
  (`moveNodes`): one after the other where the drop's index says, counted among the nodes there not
  moved, keeping their order; at a point (the canvas, a group, 0176) each at that point moved by
  where it was from the one pressed. The selection stays theirs. Copied with Alt, they land as a
  paste of them does.
- A node on the canvas selected alone was already dragged from anywhere inside it; it still is.

The press stays one gesture followed on the window (0133): its travel hands the pointer to the
frames' move, which Escape, a cancelled pointer or a lost focus puts back like any other.

## Consequences

- A press inside a selected page no longer draws a marquee in it, nor drags a node out of it
  without a click first: to work inside a page, click into it, then press. Figma does the same.
- With frames picked, a node inside one of them is reached by a click, which selects it and lets
  the picks go.
