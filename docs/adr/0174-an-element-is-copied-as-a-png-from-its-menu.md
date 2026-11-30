# ADR 0174: an element is copied as a PNG from its menu, drawn in place at 2×

Status: accepted, 2026-11-30. Amends 0150 (where Copy as code sits in the element's menu).
Follows 0166 (a picture takes its images and names those it could not draw), 0169 (a picture's
`scale`, 2× for people), 0102 (the element's menu is what can be done with the element) and 0100
(the desktop app's pages connect to their own servers only).

## Context

A designer who wanted the picture of one part of a design, a card, a header, a dialog, a whole
page, to paste into a message, a ticket, a slide or another design tool could not get it from the
canvas (UP-296). The element's menu copied only code (ADR 0150), and Export screens… (ADR 0169)
downloads whole pages as a zip of files, never one element on the clipboard. A frame could
already picture one node of itself at a scale, and Copy as code already wrote the clipboard while
the click's gesture held. Nothing joined them for a person.

## Decision

- **A Copy as submenu.** Copy as code becomes **Copy as**, in the same place, after View code. It
  holds a **Code** submenu with the choices as they were ("JSX with Tailwind classes", "HTML with
  Tailwind classes", the same actions) and a **PNG** item. Code is nested so Copy as reads as a
  list of formats, room for SVG later. It is the editor's first submenu inside a submenu; Base UI's
  context menu nests them, with the arrow keys, Enter and Escape as at the first level.
- **Where.** Copy as is on every element's menu, built from the facts on its own: Code keeps 0150's
  rule (not on a board's node, not on an instance's layer); PNG is on every element, boards' and
  layers' included, because they are drawn. Without Code, Copy as holds PNG alone, still a
  submenu, so the way to PNG is the same on every element. PNG is greyed out when every element
  the menu acts on is hidden, never for several.
- **A page's root is copied from the page's menu, right-clicked in its frame.** The page's root is
  the page (ADR 0075): on the canvas, in a view, from the keyboard or from Layers, its menu is the
  page's, never an element's. So the page's menu, when it is opened by a right-click in the page's
  frame, has Copy as with PNG alone, before Export screens…: the page as that frame draws it, a
  view's at its width. Opened from the Layers panel, the frame's title or the keyboard, the page's
  menu is about the page's file and has no Copy as. Its code keeps its own items, so Copy as holds
  no Code. It is greyed out for several pages, which are several frames.
- **Drawn in place, at 2×.** The picture is the frame's own on the canvas
  (`FrameRuntime.screenshot`) at contracts' `EXPORT_SCALE`: the designer's width, breakpoint and
  view, a node beside the pages in `fit` mode, a board's generated document, the page's background
  behind the element. It is not redrawn in the frame nobody sees (`drawPicture`), which would need
  each of those rebuilt and could differ from the screen. Its size is in CSS pixels, so the
  canvas's zoom never changes it.
- **Several are one crop.** `FrameRuntime.screenshot` takes one node id or several; with several it
  cuts out the smallest box holding every one of them that draws (`unionRect` over all their
  elements), with whatever lies between them. The menu asks for the outermost of the elements it
  acts on (`actedOn`, then `outermost`), all in one frame as a selection is. One id draws as before.
- **A frame away from the screen is laid out for the picture.** A frame scrolled off the screen is
  away (`content-visibility: hidden`), where nothing has a box. While a picture is taken the frame
  is shown as not away, and put away again after the last picture being taken, as the
  placeholders are around a picture. A frame never drawn has no picture: the copy fails and says
  so.
- **The clipboard's write opens with the click** (0150's rule), one helper for both formats
  (`putOnClipboard`, the web's `clipboard-write`): a `ClipboardItem` whose content, `image/png` or
  `text/plain`, is a promise. A picture that fails rejects it and nothing is written. Only text
  falls back to `writeText`; without `clipboard.write` and `ClipboardItem` (an old browser, a page
  not served over https or from this computer) PNG is not drawn and the error points to Export
  screens…. A write the browser refuses is said as such, for code too.
- **Decoded here.** The PNG's bytes are decoded from its data URL in the editor (`pngBytesOf`, as
  Export screens… does), never with `fetch(dataUrl)`, which the desktop app's connect policy
  refuses.
- **Toasts.** "Drawing the PNG…" while it draws, then "PNG copied"; a warning "PNG copied" naming
  the images the picture could not draw (`FramePicture.undrawn`), the PNG still written. A picture
  that can't be drawn, a refused clipboard and a clipboard without pictures each say their own
  sentence through `reportError`, the loading toast dismissed.
- **Agents get nothing new.** No tool and no tool text change: `get_screenshot` already pictures a
  node and `saveTo` writes 2× PNGs, and the tool budget is full.

## Considered options

- **Redrawing the element in the frame nobody sees**, as Export screens… does. Rejected: the frame
  on the canvas is what the designer looked at, and redrawing a view's width, a node beside the
  pages or a board's document would rebuild what the canvas already drew, and could differ.
- **One picture per selected element.** Rejected by the owner: a group picked pastes as the area
  meant, and the clipboard holds one image.
- **An SVG wrapping the picture** (`foreignObject`). Rejected: it pastes as an image, not vectors.
  Real SVG is its own story.

## Consequences

- At 2× a frame over 8,192 CSS pixels on a side passes the browser's largest canvas and
  html-to-image draws it smaller, so a crop of such a page can be off, as every 2× picture already
  can. That is a bug of its own.
- The desktop app copies as the browser does: its windows load from this computer's server, a
  secure context, and Electron's default permission grants the clipboard write.
