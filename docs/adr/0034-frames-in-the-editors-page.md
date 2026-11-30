# ADR 0034: The frames are drawn in the editor's page, without iframes

Status: accepted, 2026-10-26. Supersedes 0011's iframes (the preview core, the renderer and the
framework package stay). Amends 0015 (the preview draws the documents the editor gives it,
called directly), 0031 (one port forwarded over SSH) and 0033 (the iframe pool and the agent
cluster go). Plan: `docs/plans/done/PLAN-editor-renderer.md`.

> Amended by [0039](0039-deep-modules-third-review.md), 2026-10-28 ([PLAN-architecture-3](../plans/done/PLAN-architecture-3.md)
> step 6): the preview core owns a frame's host. The editor places it and says how the frame is
> shown (its class, style, title, whether it takes input, whether it is away) through the frame's
> runtime; the core writes it, and keeps what the page's code writes to `<html>` and `<body>`
> apart from the editor's, so showing a parked frame again keeps the page's theme class. An
> event is from a frame when a host the core drew is on its path.

> Superseded in part by [0040](0040-the-editors-own-primitives.md), 2026-10-28: the frames draw the
> editor's own primitives, run by the editor's React; the repository's components, the preview's
> server, `/preview/` and the guards go. The frames stay shadow roots of the editor's page.

> Amended by [0179](0179-the-canvas-is-a-layer-of-its-own-and-its-frames-are-still.md),
> 2026-11-30: a frame of the canvas is still while it is a picture (its animations at their end,
> its transitions cut), and moves in interact mode and the prototype.

## Context

The canvas draws pages with the repository's real components, the design's tokens (0028) and
looks (0029) over them. Each frame was an iframe on a Vite dev server, and each iframe loaded its
own React and every component module again. ADR 0033 gave the iframes a process of their own,
kept sixteen of them loaded and loaded new ones three at a time. What was left came from the
iframes themselves: a frame seen for the first time was white for 0.3 to 2.7 s; each screen more
cost 6 to 14 MB; every hover, hit test, measure and text edit was a message and an answer; the
desktop app forwarded a second port, which moved, over SSH.

## Decision

**The repository's components run in the editor's page.** The server forwards `/preview/` to the
preview's Vite server, the socket of its live updates included, and the editor's dev server
forwards it to the server: the editor imports the generated entry from its own origin, and with it
one copy of the application's React and modules for every frame. The preview runs React's
production build. The generated files and Vite's cache are written outside the repository, in
`~/.cache/ultrapaint/preview/<designs directory>`; the designs directory holds none of them.

**A frame is a shadow root**, holding a body element and a root element as an iframe's document
would, contained and a query container of its size. `preview-core` mounts a page in it
(`createPreview`, `mountFrame`) and answers for it directly: hit tests, rectangles, measures,
tokens and text edits are calls on the frame's root, in the page's own pixels whatever the
canvas's zoom. The editor speaks to it through `FrameBridge`, as it did, which now calls it.

**One stylesheet serves every frame.** Vite's client, patched by the preview's server, hands the
application's stylesheets to the preview core instead of the editor's head. They, the design's
token values and the specs' stylesheet are rewritten for a frame (the document's root and body
become the host and the body element, media queries on the window's width become container
queries, the window's units the frame's) and adopted by every shadow root; font faces and
registered properties go to the editor's document.

**The canvas is inert.** A frame's content takes no focus and no events while designing; the
editor selects with the preview core's hit test, and its shortcuts, paste and wheel leave alone
what comes from inside a frame. The prototype and interact mode lift `inert`, and the components
behave as they do in the application; a popup they open on the document's body is moved into
their frame (told by the stack, and by the frame that last drew or took input).

**A frame drawn once keeps its page.** Off the screen it stays where it is,
`content-visibility: hidden`, and is shown again without being laid out; a canvas switched away
from parks its frames, 32 kept. A frame is not told to draw again what it shows. The camera's
zoom (`--inv`) is pinned above each host, so a zoom does not style again the host, whose `:host`
rules carry all the page's tokens.

**Vite's client never reloads the editor on its own.** A full reload asks the editor, which loads
its page again (the only way to drop modules out of date); its error overlay and its forwarding
of the page's console are off.

## Consequences

Measured on the Redesign canvas (10 frames, 4,287 layers) on the same machine:

| | Iframes (0033) | Frames in the editor's page |
|---|---|---|
| Load, every frame drawn | 1,757 ms | 402–418 ms |
| Pan: busy / longest task | 12–14% / 7 ms | 14–16% / 9 ms, nothing blank |
| Zoom: busy | 25% | 28–29%, no frame over 33 ms |
| Switching canvas and back | | 27–75 ms, nothing loaded again |
| Renderer / all processes | 539 / 780 MB | 340–454 / 582–692 MB |

- No iframe is left in the editor: the canvas, the prototype, the type samples, a component's
  matrix and every picture are frames of its page.
- The application's code shares the editor's main thread and window. Guards where the two meet
  (`docs/plans/done/PLAN-preview-sandbox.md`, 2026-10-27) keep its listeners to its own frame's input, its
  `scroll` and `resize` to its frame, the editor's address, title and head the editor's, and show
  what it throws on its frame (rejections by the frame their `async` function was called for),
  send its requests to the editor's origin to the preview's server and its proxy, give it storage
  of its own in memory, put what it writes to `<html>` and `<body>` and the styles it writes or
  links in the head (CSS-in-JS, stylesheets) on its frames, and take back what a module's
  top-level code added to the window when the module is edited. A loop, in the repository's code
  or a dependency's (React's included), throws after holding the editor 2.5 s: the preview's
  server checks every loop. What has no loop (an endless chain of promises, the browser's own
  code spinning) still stops the editor while it runs, the desktop app ending the page's process
  after 4 s, and the page is drawn as a placeholder the next time; in the desktop app the
  placeholder names the line it was stuck on.
- One copy of the application's modules serves every frame: a store made at module level (a
  cart, a query client) is the same in every frame and in the prototype. Accepted: it is what
  makes the frames cheap; only a frame of its own realm (an iframe) would keep them apart.
- With 50 frames on screen a zoom keeps 60 fps but the editor busy (73%), mostly the frames'
  chrome; low-zoom pictures were not built, a picture of a page costing 0.6 to 2 s of the
  editor's thread.
- Over SSH the desktop app forwards one port.
- A change to a component's code redraws its frames from the registry instead of refreshing them.
- Instances are drawn through the renderer and read through the DOM only, so captures of them (a
  static cache) can be tried later without changing the editor.
