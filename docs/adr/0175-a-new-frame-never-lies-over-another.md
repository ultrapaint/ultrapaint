# ADR 0175: A new frame is placed against every frame drawn, and never lies over another

Status: accepted, 2026-11-30. Follows 0019 (canvases), 0030 (page states), 0036 (views) and
0154 (agents arrange frames; a page with no frame saved is pinned where it is drawn).

## Context

A designer found a new frame drawn over another on their page canvas (UP-171, 2026-11-24). The
layout places a new frame from the frames `canvas.json` saves, while the editor also draws
pages with no frame saved, in a row past the saved ones (`canvasFrames`). A fuzz loop over the
placements, 2000 random canvases, drew a frame over another after 1713 of 2000 pages brought in
from another canvas and 1202 of 2000 sizings, and after no copy, state or new frame: a page
copied or moved to another canvas (`copy_pages`, the canvases' Copy and Move) was written at its
old place unchecked. Placing against the saved frames alone drew no overlap, since a page with
no frame saved moves past whatever is saved, but it made that page jump right. The person's case
predates 0154, when agents rewrote `canvas.json` by script, and could not be replayed.

## Decision

- **Every placement reads the frames as drawn.** A copy, a state, a page made with a frame (a
  Figma import) and a page brought from another canvas are placed against the canvas's frames
  as the editor draws them, saved or not (contracts' `pinnedFrames`: the saved frames, and each
  page with none where `canvasFrames` draws it).
- **A step that saves a frame saves the pages with none where they are drawn**, as a
  `set_frame` move does (0154). A saved frame would otherwise send them right.
- **A page brought from another canvas keeps the place it was drawn at there** when it and its
  views lie over nothing drawn in the canvas it goes to, and goes past everything when they
  would (`placeArrivals`), several placed in turn, each against those placed before it. Over is
  intersection, as 0154's refusal reads it, not `FRAME_GAP`: a person may place frames closer.
  A page with no frame saved in its own canvas has the place it is drawn at, and arrives with it.
- Sizing that grows a frame over another stays unchecked here, as 0154 left it.

## Consequences

- A page's frame is written to `canvas.json` the first time a frame is saved beside it, where
  until now it followed the saved frames. Nothing jumps on the canvas when a copy, a state, an
  import or an arrival lands.
- A copy that would land where a page with no frame is drawn goes past it, not under it.
