# Frames are drawn in the editor's own page

Every frame the editor shows (a page on the canvas, its views, the presentation, a board, a
component's matrix, a picture) is a shadow root of the editor's own page, drawn by the editor's
React from a design document. There is no iframe, no preview server and no code of the
repository's in the editor, and pictures, exports and the canvas's speed all follow from that.

## A frame is a shadow root, and one stylesheet serves them all

A frame holds a body element and a root element as an iframe's document would, and is
`contain: strict` and a query container of its size (`@container ed-frame`). The design's
stylesheet (the design system's tokens, the looks of the system components) is set once on the
preview and adopted by every shadow root, rewritten for a frame: the document's root and body
become the host and the body element, media queries on the window's width become container
queries, the window's units the frame's. Font faces and registered properties go to the editor's
document, the only place they work.

Nothing of the repository's runs in a frame (ADR 0015): the frames draw the system components,
so a project with no code designs, and a design opens without its toolchain. The cost: the
frames share the editor's main thread and module realm, so a store made at module level is the
same in every frame; only an iframe would keep them apart, and iframes cost a cold load per frame
and a process of messages for every hover, hit test and measure.

## The preview core knows the DOM, and the renderer draws through one seam

`packages/preview-core` owns a frame's host (`frame-host`, its one writer), hit tests,
rectangles, measures, text edits and pictures, answered directly and in the page's own pixels
whatever the canvas's zoom. Drawing a design document is the renderer's, mounted through one
seam, `RenderToCanvas`: `packages/renderer-react` in the editor, a scripted renderer in the tests.
The core knows nothing of React. The editor says how a frame is shown (class, style, title,
whether it takes input, whether it is away, whether it is still); the core writes it, and keeps
what a page writes to its `<html>` and `<body>` apart from the editor's.

The framework packages no longer build or serve anything for the frames: `framework-react-vite`
only detects a repository and scaffolds one for the setup (ADR 0001).

## The canvas is inert while designing

A frame takes no focus and no events while designing: the editor selects through the core's hit
test, and its shortcuts, paste and wheel ignore what comes from inside a frame. Interact mode and
the presentation lift `inert`, and the system components behave as in an application, each kept
to its frame: a press, a focus or an Escape elsewhere closes nothing of it. A popup is drawn inside
its frame, not in the browser's top layer (ui-sdk's `inline`), and its `boundary` is the frame's box
(`packages/system-components/src/frame.ts`), so it sits where its page puts it whatever the camera
does.

A frame is not `inert` either while the browser's find field has the focus (`findable`), since find
in page skips what is; the page still takes no pointer, and no event reaches a component (ADR 0024).

## A frame drawn once keeps its page, and the camera stays out of React

A frame that leaves the screen is parked, not unmounted (`apps/web/src/canvas/editor-frame.ts`): its
host is skipped by the browser (`content-visibility: hidden`) at the size it had, so it comes back
without being laid out or drawn again; a canvas switched away from or the presentation opened parks
its frames too. `PARKED_MAX` (32) are kept, the one not seen longest going first. New frames draw
`LOADING_MAX` (3) at a time, nearest the middle of the screen first. A frame is never told to
draw again what it already shows.

The camera is kept out of React (`apps/web/src/canvas/camera.ts`): a pan or zoom writes the layer's
style once a frame and promotes it with `will-change` only while it moves. What keeps its size on
screen reads the zoom from `--inv`, pinned above each host so a zoom does not restyle the hosts,
whose `:host` rules carry every token; what computes with the zoom subscribes to it alone
(`useInv`). The canvas renders again only when the set of frames near the screen changes. The cost:
a parked frame holds its memory. `pnpm bench:canvas` measures all of it against a running
`pnpm dev`, and a zoom and an undo with hundreds of pages on screen on a built editor too.

### A zoom follows the hand first, and is exact at rest

While a zoom goes on, the layer follows it in steps: drawn again zoomed in to 1.5 times what it was
drawn at, `--inv` written again 15% from what it was written for, in or out. With more than 100
frames on screen (`MANY_FRAMES`) the steps are 3 times and twice: with 300, a step took longer than
the time to the next, and the canvas fell behind the hand. The cost: with that many on screen, while
the view moves, frames are up to three times enlarged, and titles, a selected page's handles and
the comments' pins up to twice or half their size. Zoomed in until few are left on screen, what is
drawn is sharpened at 1.5 times again, and `--inv` is written at 15% again once few are left near it
(`NEAR_MARGIN`), as a write is paid for by those. What must not change size at all keeps an exact
`--inv` of its own (ADR 0024).

While the view moves, a write of `--inv` styles what is around the frames near the screen, and no
others. What is around a page (its title, its handles, its comments' pins) stays in the document
wherever the page is, for Tab and a screen reader, so with 300 pages a write reached all of them, a
few on screen or not, and the zoom stuttered. So before the layer's `--inv` is written, each frame
further than `NEAR_MARGIN` off screen is given the one it had as its own (`farFrames`), which stops
the new one there. It lets go of it as it comes near, in the same gesture, and at the latest when
the view rests. All of it is done straight on the elements, without a render. The cost: each move
goes over the frames that keep one, and what is around them is of an old size until then, unseen.

At rest everything is sharp and exact. The view rests 200 ms after its last move, and never before
the browser has drawn that move (`restAfter`): where a frame takes longer than that, the hand's next
move is waiting behind it, and a rest there would have the whole canvas drawn sharp in the middle of
a gesture.

Every frame pays for the transforms around it, seen or not. At each step of a zoom the browser goes
over every element with a transform of its own, so a corner's handle is scaled only while it is
drawn, and until then is an unseen area of the same size and place, which is taken out while a zoom
of more than 100 frames goes on (`data-zooming-many`), but on the page under the pointer, and is
back once it rests. Nor is anything that changes as a person edits a custom property above the
frames: all of them inherit it, and a write to it styles every node of every page again. So how far
the side columns cover the canvas is a context (`Covers`), read by the one thing that needs it.

## The canvas's ground is a layer of its own, and its frames are still while they are pictures

The canvas's ground (`apps/web/src/canvas/canvas-ground.tsx`) is a compositor layer of its own at
rest, so a change outside it (a streamed chat line, a key in the composer) repaints a layer without
the frames. The ground itself never moves, so its pictures stay sharp. Containment, a layer per
frame and a layer of the chat panel's own were measured and gained nothing or cost more.

A still frame is cut to its box (`overflow: hidden`). A key in any field has the browser sort the
whole page into layers again, and a frame that scrolls is a layer of its own in that sort: cut,
each sort takes two fifths less time, and with four chats streaming the fitted canvas renders a
tenth faster. Panning, zooming and drawing a page after a jump to it measured the same, within
their noise.

What shows the editor at work moves by transforms alone (`ShimmerText`): a bright copy of the text
seen through a soft window, both slid by the compositor. A light moved through the text's
background had the whole page painted again every frame, the fitted canvas's pieces with it: with
four chats streaming, rendering took a third less of the main thread on the fitted canvas and a
quarter less away from it. The fitted canvas still costs two fifths more to render, its share of
every key's sort into layers.

A frame of the page canvas (a page's, a variation's beside it) is still while it is a picture
(`FrameShown.still`, the host's `data-ed-still`, opened with `stillAsPicture`): out of interact mode
its animations finish at once, its transitions are cut and it does not scroll, keeping where it was
scrolled. A running animation makes the browser composite apart everything that may overlap it, a
cost paid at every change anywhere in the editor. The cost accepted: a design's animation moves only
in interact mode, the presentation and the boards, and one without a forwards fill shows as if it
had none; switching interact mode restyles every frame once. The shimmer of a node an agent is
rewriting moves everywhere.

## A picture is drawn by the editor's code, with snapdom, in a background tab too

`get_screenshot`, the review's pictures, page PNGs, Export screens and the Library ask an open
editor to draw a picture, in a frame nobody sees (ADR 0009); with none open, the server's own
browser, or the desktop app's picture window, draws it with the same code (below). `pictureOf` (`packages/preview-core/src/picture.ts`)
draws it with snapdom (`@zumer/snapdom`, pinned), which
waits on no animation frame, so a picture comes from a tab in the background as from one in front.
Nothing is cached between pictures (`cache: "disabled"`): a canvas's file and a look's stylesheet
change under the same URL. snapdom still remembers for some seconds that a file could not be had,
by its proxy too, so each picture has a proxy of its own (`proxyOf`): a face or an image had since
is in the next one. A release of snapdom is taken on purpose, its pictures compared again.

## With no editor open, the server's browser draws the picture

An agent asks for pictures while nobody has the editor open, so the server keeps a browser
(`PictureBrowser`): one it starts, or the desktop app's picture window (next section). An open editor is still asked first, and no browser starts while one is
open. The browser shows the editor's picture page (`picture.html`, `servePictures`), which draws
with the code an editor draws with (`answerPicture`), in the look the server has at that moment.
The page connects on a socket of its own (`/ws?pictures`, `PICTURE_SOCKET`), which the server
does not count as an editor's: it neither keeps the server up nor has a selection. It follows no
event, so it is never sent an editor's requests either. It is served the requests
(`pictures.serve`) and answers as an editor does (`screenshots.deliver`). A dev server (`--dev`) has Vite serve the page, at the editor's port.

The browser it starts is the person's Chrome, Chromium or Edge, wherever each installs itself and, on Linux,
along the `PATH`. With none installed, the first picture downloads a pinned headless Chrome into
`~/.cache/ultrapaint/browsers`, which every project shares. The download is checked against its
size and SHA-256 before it runs, and is unpacked whole or not at all. That picture says so.
A failed download is not tried again for five minutes. The server spawns the browser itself, with
a profile of its own in a temporary folder, through no driver: the package installs with no
runtime dependency. The browser starts for the first picture and stays open while pictures are
drawn. It stops a quiet minute after the last one, and with the server, through the handle that
started it. A browser that stopped by itself is started again for the next picture, and the
picture it was drawing fails with what the browser last said. Where no browser can be had, the
error says why and what to install, and the agent goes on without the picture.

## The desktop app draws in a picture window of its own

The app is a browser already, so a project server it runs starts no other and downloads none.
`PictureBrowser` holds the app's **picture window** instead: hidden, on the same picture page, and
for as long, until a quiet minute after the last picture. Everything over the browser is the same.
The server, started with `--picture-window`, asks for the window and lets it go with a line of JSON
on its stdout (`PictureWindowRequest`), and sees the picture page connect and leave on its own
socket; the app sends no answer. Only what starts the server reads that pipe, and no other
process, nor the page, can write to it, where an HTTP route or a bridge would be open to both. A
request says only when: the page's address is the app's to name, from the server's ready line.

A server has one picture window at most. It closes when the server lets it go, when the server's
process ends however it ends, and when the app quits. It is never shown, and it draws all the same:
snapdom reads the page, not the screen, and waits on no animation frame. The page draws the
design's own content, so the window has no bridge and no Node, is isolated and sandboxed, keeps its
session in memory with every permission and download refused, and neither leaves its page, opens a
window nor shows a dialog.

The cost is a server that learns of a failure only by waiting: when no page connects in 20 seconds
it lets the window go, says so in its log and starts its own browser, and asks for no window for
five minutes. One picture is slow, not each. A window that crashes fails the picture it was
drawing, saying to ask again, and the next picture opens another. Two servers still start their own
browser, on their own machine: one reached over SSH, and one the app attached to, started from a
terminal or for an agent. So does a design check, for the build it reads (ADR 0017): that page is
the person's running app, not the editor's.

## A picture says which layers are at a point of it

An agent sees something in a picture and has to find its node: guessed from the tree, that is wrong
on repeated rows and costs the whole page to read. So a picture asked with `layers` comes with
where each layer is in it (`layersIn`, `packages/preview-core/src/layers.ts`), read off the frame
that drew it: every element drawn with a node's id, back to front as painted, in the picture's own
pixels whatever its scale or crop, cut to what is seen of it. An open popup is inside its frame,
so its layers are there too. The server joins it with the design the picture was drawn from
into the **layer map** (`layer-map.ts`): each layer's name, what it is, its props, fill, radius and
text by token.

`get_screenshot`'s `at: "x,y"` answers from the map in words, no picture with it: the layer in front
at the point, then what it is in, out to the page; then, apart, what those cover there, so a page
under a dialog is not read as around it. It is a parameter and not a tool, for the budget
(ADR 0003).

The point is of the picture the agent has in front of it, so it is read against the last one
`get_screenshot` gave that agent of that page or node (`GivenPictures`), never against the design
as it became since:

- The answer says when what the picture was drawn from has changed, by a hash of the request, the
  canvas's defaults, the design system and the components drawn. The request is made again as the
  agent made it, so a frame given another width or theme is a change too. The answer also says when
  no picture is kept and it was drawn now.
- An agent is its thread, or outside the editor its MCP session. The server cannot always tell two
  apart: those on the protocol's stateless revision have neither and share one place, those behind
  one relay share its session, a chat's subagents its thread. So each picture has a number, in its
  caption and in the answer, and the answer says to compare it: always outside the editor, and in a
  chat once it was given different pictures of the same page or node.
- A page withheld from a chat (ADR 0021) is refused before any picture is looked for, one given
  before the round included.
- They are kept in memory, the last 60. A task's or a review's pictures are not kept.

The costs: every picture an agent takes and every page's PNG has its layers measured, whether or
not a point is asked; and an image file replaced under the same name is not seen as a change.

Rejected: drawing the page again at each `at`, which answers for another design than the one
looked at; and numbered marks drawn on the picture, which hide it and ask for a picture each time.

## Considered options

Patching html-to-image's wait on an animation frame (slower, and further from the page); keeping
the editor's renderer awake in the background (`backgroundThrottling`, the desktop app only; the
picture window, which is never on screen, does); a renderer
without a browser, which cannot draw the editor's React components; the desktop app's
`capturePage`, which a browser lacks.

For the server's browser: driving it with a library over the DevTools protocol (a runtime
dependency, for one page that needs only to be opened); drawing with no browser at all, which
cannot draw the editor's React components either; a browser started with the server, which costs
every server a browser it may never use.

For the desktop app's window: the app's own binary started by the server as its browser, a second
copy of the app with its single-instance lock and its icon in the Dock; an endpoint of the app's
the server calls, open to every process of the machine; an answer from the app to each request,
which says less than the page's own connection does; Electron's offscreen rendering, whose
pictures were the same, pixel for pixel, as a plain hidden window's.

## A picture's files from the web come through the server

The desktop app's page connects only to its own servers (ADR 0005), and a picture embeds every
image and web font it draws. So snapdom fetches a file of another origin through the server's
`GET /api/remote-file?url=` (`REMOTE_FILE_ROUTE`, `RemoteFiles`, `useProxy`): an image, a font,
or a stylesheet (a font at its path served as `application/octet-stream` too), nothing else. It
takes `http` and `https` only, waits 10 seconds, answers at most 20 MB, keeps up to 256 files of
at most 1 MB each for the server's life, asks with a browser's `User-Agent` (so a font host sends
small subset files), and answers the editor alone (`fromEditor`). The canvas keeps loading its
images directly; only pictures go through the route. One route serves every fetch because
snapdom takes one proxy; widening the desktop app's `connect-src` would undo ADR 0005.

An image a picture cannot have is drawn as the canvas draws one it cannot load: a mask or a fill's
image clear, a photo grey (`drawUntaken`, `fallbackURL`), never a square of an icon's tint. The
picture names them (`undrawn`, found by fetching each image alongside, `undrawnIn`), and
`get_screenshot` adds one line saying so. A picture waits for the stylesheets being read that
declare faces (`facesDeclared`), then for the faces its text is drawn in (`facesLoaded`), each at
most as long as it waits for a file, so it shows the faces the design system names (ADR 0013),
never a fallback the computer chose; a face that cannot be had is drawn in the page's fallback, and
the Design system page and Problems name it.

## A canvas exports its screens as PNG files at 2×

A picture request has a scale (`ScreenshotRequest.scale`); an export always draws at
`EXPORT_SCALE` (2), since its files are for people, and the pictures an agent looks at stay at 1×
to keep their cost. One shared rule (contracts' `screen-export`, `screensOf`) says what an
export takes: every width a page is drawn at, its frame's then each view's, in the canvas's
reading order (`readingOrder`: rows top to bottom, each left to right), named
`<nn>-<page>@<width>.png`, a page that cannot be drawn keeping its number so the gap shows. No
dialog picks widths or scale: the canvas already says which widths the designer draws.

The person's Export screens… draws in the browser and downloads one uncompressed zip (`zipOf`),
reading layouts and documents from the server, so a canvas not on screen exports too. An agent's
export is `get_screenshot`'s `saveTo`, a folder inside the repository, since a new tool would not
fit the MCP tool budget (ADR 0003). Each file is marked (a PNG text chunk, `ultrapaint-export`),
and a file of the same name without the mark is never written over. `get_screenshot` stays a
read, so a client that asks before every non-read tool does not ask before every picture; the
cost is that a read-only client lets an agent write export PNGs into the repository.
The PNG of every page (ADR 0009) is apart: one picture a page at 1×, kept in the repository or on
this computer and redrawn when its page changes.
