# ADR 0169: a canvas exports its screens as PNG files at 2×, one zip for the person, files for an agent

Status: accepted, 2026-11-30. Follows 0026 (pictures are drawn by an open editor; `pagePngs`,
unchanged), 0036 (a page's views at other widths), 0102 (each element on the surface whose job it
serves) and 0043 (the MCP tool budget).

## Context

A designer who wanted the screens of a flow as image files, for a deck, a ticket or a message,
had no way to get them (UP-245). Neither the canvas's menu nor a page's had an export. The one
writer of pictures, `pagePngs`, keeps a `<name>.page.png` beside every page file: a repository's
history, not an export, and no agent was told of it. Every picture was drawn at one image pixel
per CSS pixel for a whole page, soft on a retina screen and in a slide. In the logs, one agent
spent its session and exported nothing; another copied `get_screenshot`'s pictures out of its own
cache at 1× and could not write them to the desktop.

## Decision

**A picture request has a scale** (`ScreenshotRequest.scale`, image pixels to a CSS pixel). The
frame draws at it (`FrameRuntime.screenshot(nodeId, scale)`); absent, it draws as before, a whole
page at 1 and a node on the canvas or a small crop at 2. `get_screenshot`'s picture, the review's
and `pagePngs`' ask none.

**What an export takes is one rule, shared** (contracts' `screen-export`, `screensOf`):

- **Every width a page is drawn at**: its frame's, then each of its views' widths, each once, at
  the height of that frame or view. No dialog picks widths: the canvas already says which the
  designer draws.
- **The canvas's reading order** (`readingOrder`): rows top to bottom, each left to right. A frame
  is in the row of the topmost frame not placed yet while its top is above that frame's bottom.
  A page the layout does not place is where the editor draws it (`canvasFrames`).
- **The names**: `<nn>-<page>@<width>.png`, `<nn>` the page's place among the pages exported
  (two digits at least), `<page>` its path in the canvas with `/` and `@` as `-`
  (`settings/billing@empty` is `settings-billing-empty`). A page that cannot be drawn keeps its
  number, so the gap shows.
- **2×** (`EXPORT_SCALE`): files are for people. There is no scale to choose.

**The person's export is Export screens…** on the canvas's menu in the list (every page of it,
beside the other actions on a whole canvas) and on a page's menu (the pages picked, or that
page). The editor reads the canvas's layout and documents from the server (`canvas.get`,
`documents.list`), so a canvas not on screen exports too, and draws each screen in the frame
nobody sees (`drawPicture`), as an agent's pictures are drawn. It writes one zip in the browser,
stored without compression by a small writer of its own (`zipOf`; PNGs do not compress further, so
no dependency), named after the canvas (`Checkout screens.zip`), and hands it to the browser's
own download (`download`). No surface downloaded a file before; in the desktop app, Electron's
default for a download is the system's save dialog, which also grants the folder chosen. A toast
counts the screens as they are drawn, then names the pages it could not draw beside the count it
exported; with none drawn, nothing is downloaded.

**An agent's export is `get_screenshot`'s `saveTo`**, a folder of the repository: the page's
screens, or with no `route` every page's of the canvas, at each width or at the `width` given,
written as the editor names them, answered with their paths instead of a picture. With `width`,
a page is as tall as its view of that width, or else its frame. A folder outside the repository
is refused saying to name one inside it and move or zip the files itself: the server can always
write there, and writing outside it is what failed in the logs. `node` and `loose` beside
`saveTo` are refused: it writes whole pages. Each file is marked as an export (a PNG text chunk,
`ultrapaint-export`), and a file of the same name without the mark, a person's, is never written
over: it is named, and the rest are written. A picture that cannot be had fails the call in its
own words (no editor is open, or none answered in time, ADR 0026); a page the editor answered it
could not draw (`ScreenshotFailure.drawsOthers`) is named, and the rest are written. Nothing
written fails the call. A new tool would not fit the budget (13,600 characters), so `saveTo` is one parameter and a
sentence, paid for by bounds `read_page`'s `depth` and `get_screenshot`'s `width` still check but
no longer write in the schema (`within`), and by words cut from `ask_user`'s and `set_page_url`'s
descriptions. `get_screenshot` still says it is a read: marked an edit, it would be asked for
before every picture an agent looks at by a client that asks before any tool that is not a read,
for the one write that is only ever asked for, inside the repository and over nothing but its own
exports.

**`get_context` says what `pagePngs` does** (`pagePngs`, on or off and what it keeps), so an agent
can offer it to a person who wants pictures kept up to date rather than exported once. It costs
the tool list nothing.

## Consequences

- A flow's screens leave Ultrapaint in one gesture, sharp, in reading order, phone and desktop
  widths together.
- A long page at 2× is a large canvas to draw: html-to-image caps it at its browser's largest,
  and a capture still has the frame's 15 seconds.
- A client that trusts `get_screenshot`'s read hint, in a plan or read-only mode, lets an agent
  write export PNGs into the repository when it passes `saveTo`.
- Rejected: a new tool, over the budget; a `scale` parameter, since the files are always for
  people and the picture an agent looks at stays 1× to keep its cost; a server route building the
  zip, which needs no server for what the editor can do; a width picker, a surface of its own for
  what the canvas already says; changing `pagePngs`' scale, whose pictures are a repository's
  history.
