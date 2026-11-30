# ADR 0177: A new frame goes beside the page the work is about, and its row makes room

Status: accepted, 2026-11-30. Amends 0098 and 0147 (frames the person placed move to make room
for a new frame) and answers 0154's open question (sizing makes room on its row). Follows 0018
(agents work on the canvas), 0019 (canvases), 0030 (page states), 0154 (rows by flow; a move onto
a frame is refused) and 0175 (a new frame is placed against every frame drawn).

## Context

A designer asks an agent for new directions for the sign-in page, and the new frames land past
every frame on the canvas, far from the page they answer (UP-171). `create_page` saved no frame,
so the page was drawn after the saved ones; a copy or a state went beside its page only when that
spot was free. 0098 let variations lie over neighbours rather than move "pages the person placed",
and 0147 kept that reason by drawing neighbours aside without writing anything. The owner chose
(2026-11-30) that a row moves for a new frame: a frame placed far away, or over another, costs the
person more than a row that moves for it in one undoable step.

## Decision

- **The source page.** A thread's turn has one: the page its agent last read or edited in the
  turn (`read_page`, `get_screenshot`, `apply_operations`, `rename_page`, `set_page_url`, a take's
  work counting as its thing's page), else the page the prompt's selection is on, read as a
  thread's scope is. A prompt that opens a turn starts it again; one steered in with a selection
  on a page replaces it. `create_page` and `duplicate_page` make the new page the source, and the
  turn keeps the pages they made. `set_frame`, `list_pages` and a component's or the design
  system's tools leave it. It lives per thread in the server's `SourcePages`, which the thread's
  session opens and steers and the tools read through the calling thread. An agent outside the
  editor has no thread or turn: its source page is the first page in the editor's selection at
  the call. A source page deleted, or on another canvas than the new page, is none.
- **No tool changes.** No parameter, answer or description: the MCP budget (13,600) is full.
- **Where a new frame goes.** `create_page` with a source page puts the new page at the source's
  size and preset, without its views, right after the source and its states when they follow it
  on its row, and after the pages the turn already made there: several in one turn line up in
  call order. A copy (`duplicate_page`, the editor's Duplicate) keeps its page's frame and views
  and goes right after the page, after the copies the turn already made of it. Right after is a
  gap past the anchor's bounds, level with its top, on the grid (`anchorOf`, `placeBeside`). With
  no source page, a new page has no frame saved, as before.
- **The row makes room.** The frames whose frame shares some height with the anchor's, from its
  right edge on, slide right just far enough, by one distance, each with its views (`roomFor`,
  0147), written in the same undo step as the new frame. Frames on other rows stay. When the new
  frame or a slid one would still lie over a frame, nothing slides and the new frame goes past
  everything. This amends 0098 and 0147 for new frames; variations still draw their room without
  writing it.
- **A state** (the editor's New state) goes at the end of its page's row, read by shared height
  rather than an equal top, past everything when that is taken (`placeAtRowEnd`).
- **Sizing makes room on its row**, answering 0154: in `set_frame`, a frame only sized whose bounds
  come to lie over a frame on its row past it slides that row right the same way, in the "Size …"
  step (`roomForGrown`). Frames the call names never slide; a slide onto one refuses the call,
  nothing written. A slide onto a frame of another row slides nothing. Shrinking moves nothing;
  growth over another row stays unchecked.

## Consequences

- An agent's new directions sit beside the screen they answer, in the order it made them, and one
  Undo puts the row back.
- Pages the person placed can move right when an agent adds a frame or widens one on their row;
  nothing ever packs a row back left.
- A drag in flight when a row slides keeps its frame under the pointer, and its save wins (0154).
