# ADR 0179: The canvas is a layer of its own, and its frames are still while they are pictures

Status: accepted, 2026-11-30. Amends 0033 (the camera promotes the layer only while it moves) and
0034 (a frame on the canvas is a picture outside interact mode).

## Context

With the Redesign canvas fitted (16 frames, about 6,900 elements in the page and its frames' shadow
roots), every frame in which anything changed in the editor (a word streamed into a chat, a key
typed in the composer) cost the editor's main thread twice what it cost with the camera off the
frames (UP-170). PR #169 had fixed the React side; what was left was Chrome's own lifecycle.

A trace of four chats streaming put the difference in three places: layerizing (67 against 8 ms
of main-thread CPU a second), the compositing inputs (21 against 5) and paint. Two causes, found by
injecting each candidate into the running editor and tracing it:

- **An animation that never ends in a frame.** Two pages of the canvas hold the design system's
  Spinner. While a transform animation runs, Chrome composites apart everything painted after it
  that may overlap it: 42 layers with the canvas fitted, 32 of them for overlap, against 22 without
  the animation. Each layer more is paid at every change anywhere in the page.
- **The canvas shared a layer with the editor's panels.** A change in a chat repaints the layer it
  is in, and Chrome works out again what that layer holds, chunk by chunk: the canvas's thousands
  of chunks with it. With the frames' animations and their scrollers both taken away, five layers
  left and the canvas sharing the root's, layerizing got worse (1.3 to 1.7 ms a frame against
  0.8): the chat's panel no longer had a layer of its own either.

Each remedy measured a gain on its own, injected into the running editor and traced, four rounds
interleaved: of the main thread's lifecycle CPU, 202 ms/s fitted, the ground's layer took it to 179
and stillness to 165, the two together to 130 (away: 92).

Containment measured nothing: `contain: strict` or `layout paint style` on the canvas, on each
frame's host or on its clipping box left the costs where they were (each frame's host is already
`contain: strict`). Promoting each frame (`will-change` on the host) made 124 layers and cost more.

## Decision

- **The canvas's ground is a compositor layer of its own** (`will-change: transform` on the
  ground, `canvas-ground.tsx`), the page canvas's and a board view's. A change outside it repaints
  a layer without its frames. The ground is never moved itself, so its pictures are drawn at its
  own scale and stay sharp; the camera still promotes the layer under it only while the view moves
  (0033).
- **A frame of the page canvas is still while it is a picture** (`FrameShown.still`, the host's
  `data-ed-still`): a page's frame and a variation's beside it, out of interact mode, finish their
  animations at once and cut their transitions, as a frame drawn only to be pictured (a specimen)
  already did. In interact mode, in the prototype and on the boards, they move. The shimmer of a
  node an agent is rewriting moves everywhere: it says the agent is at work. The editor's frame
  handle says it from how it was opened (`stillAsPicture`) and whether it takes input
  (`setInteractive`).
- The owner chose stillness (2026-11-30) over keeping the canvas's animations moving: a spinner
  seen still on the canvas costs less than an editor that lags while it is on screen.

## Consequences

Measured with `pnpm bench:chats --history 200` (four chats streaming, the composer typed into),
before and after interleaved, five rounds each, on a shared machine (load 4 to 17):

| | Before, fitted | After, fitted | Away (both) |
|---|---|---|---|
| Main-thread lifecycle CPU, ms/s (traced) | 202 (191–302) | 131 (130–171) | 83 (79–121) |
| of which layerizing, ms/s | 65 | 29 | 7 |
| Main-thread CPU while streaming, ms/s | 407 (387–616) | 339 (291–450) | 258–262 |
| The same, the three quiet rounds | 400 | 333 | 258 |
| Key to paint, p95 | 56 ms | 40 ms | 24–40 ms |
| Main-thread CPU typing alone, ms/s | 155 | 96 | 76–78 |

- The story's target (fitted within 25% of away) is not met: 1.29× on the quiet rounds. Of the
  47 ms/s of lifecycle CPU still above away, a trace gives layerizing the whole page again (19:
  a new element anywhere, a chat's next line, has Chrome layerize every chunk, the canvas's with
  it) and paint (13); a follow-up story takes it.
- `pnpm bench:canvas`, before and after interleaved (three rounds, goto five more): panning and
  zooming keep a 16.8 ms frame at p95 with none over 33 ms and nothing blank, with less paint
  (pan 476 to 426 ms, zoom 287 to 245); a canvas draws in 742 ms against 884; going to a page
  draws in 60 ms against 64; switching canvas, the Layers panel and memory are unchanged.
- A design's animation is seen moving only in interact mode or the prototype, and a picture taken
  of a frame of the canvas shows it finished. One without a forwards fill shows as if it had none.
- Switching interact mode on or off styles every frame on the canvas again, once.
- On a canvas of few pages the ground's layer is the one cost added; the page's root layer drew
  the same pixels before.
- The ground holds a layer of its own the size of the canvas on screen, which the page's root layer
  drew before; panels over it are layers of their own, as they already were.
