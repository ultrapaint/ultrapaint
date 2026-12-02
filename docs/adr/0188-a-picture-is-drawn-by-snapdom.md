# ADR 0188: a picture is drawn by snapdom, in a tab in the background too

Status: accepted, 2026-12-02; a web font, not in a picture here: amended by 0191, which draws it.
Amends 0166 (how a picture takes its images, and what draws it).
Follows 0034 (pictures drawn by the frames in the editor's page) and 0100 (the desktop app's
connect policy, unchanged).

## Context

The server has no browser: `get_screenshot`, the review's pictures, page PNGs and the Library ask
an open editor to draw the picture, in a frame nobody sees (ADR 0034). html-to-image drew it, and
waited on an animation frame for every image it decoded, a `<canvas>` and a `<video>` included.
A browser draws no animation frame in a tab in the background, so a picture asked of an editor the
person was not looking at never came: the editor gave up after its wait and an agent asked the
person to bring the editor to the front before it could check a page at 390 and 1440 wide.

Measured on the Redesign canvas, 16 pages at 1440 and 390 wide, through `get_screenshot`, in a
tab the browser holds in the background (`--headless=new`, another tab brought to the front):

- html-to-image drew nothing; in a tab in front, 30.8 s for all 32 pictures the first time and
  21.7 s the second, 3.1 s for the slowest.
- snapdom 3.8.3 drew every one, in front or behind: 13.3 s the first time, 11.7 s the second,
  0.5 s for the slowest.
- Against Chrome's own drawing of the same frame (the frame moved on screen and its pixels read),
  snapdom's pictures differ in 0.1–0.4% of their pixels, html-to-image's in 3.9–5.0%: it wrapped
  a paragraph's lines where the page does not.

## Decision

**A picture is drawn by snapdom (`@zumer/snapdom`, pinned at `3.8.3`), which waits on no
animation frame (`pictureOf`, preview-core's `picture.ts`).** html-to-image is gone. Nothing
of one picture is kept for the next (`cache: "disabled"`, `invalidate`): a canvas's file changes
under the same URL as it is saved, and a look's stylesheet is changed in place, which snapdom's
memory cannot see. The fonts the page serves are embedded; the picture is drawn at the frame's
pixel ratio (`scale`, `dpr: 1`).

- **snapdom takes the images of the copy itself**, as ADR 0166 asked: one from the web through
  the server's `GET /api/remote-image?url=` (`useProxy`), one from the page's or the server's own
  origin as it is. The route is unchanged. snapdom sends a font from the web the same way, which
  the route does not answer: a web font (a design system's Google Font) is drawn in the face the
  page falls back to, as html-to-image drew it.
- **An image that cannot be had is drawn as the canvas draws one it cannot load**: a photo grey,
  an `<img>`'s or an SVG `<image>`'s (`fallbackURL`, `GREY_IMAGE`), a mask or a fill's image clear
  (`CLEAR_IMAGE`). Before snapdom draws the copy, every file it left at its URL is written over
  (`drawUntaken`, a `beforeRender` plugin). A tinted icon whose file cannot be had draws nothing,
  not a square of its tint; a fill keeps its colour.
- **The picture names them by fetching, alongside it, each image the frame draws** from the same
  places (`undrawnIn`, `addressOf`), giving up on one after the 3 seconds snapdom waits for it:
  `undrawn` and `get_screenshot`'s line are unchanged.
- **The editor no longer gives up on a picture because its tab is in the background**: the
  picture's wait (`specimens.ts`) is for an image that never decodes or a resource that never
  answers.

## Consequences

- An agent sees the person's pages whether or not the editor is in front, about twice as fast,
  closer to what the page draws.
- An image is fetched twice for a picture, once by snapdom and once to name what could not be
  had; the server keeps an image from the web it fetched (ADR 0166), so the second costs it
  nothing.
- A fill's image that cannot be had is no longer grey: it is not there, as on the canvas.
- A web font is still not in a picture. Answering fonts and their stylesheets on the route would
  put it there, in the desktop app too; that widens what the server fetches for the editor, and
  is left to its own decision.
- snapdom takes html-to-image's place among the dependencies, pinned: a release is taken on
  purpose, its pictures compared again.
- Rejected: patching html-to-image's animation-frame wait, which was tried first and leaves a
  picture slower and further from the page; keeping the editor's renderer awake in the
  background (`backgroundThrottling`), which exists in the desktop app only; a renderer without a
  browser (Satori, Takumi, Blitz, Servo), which cannot run the person's React components; the
  desktop app's `capturePage`, which a browser does not have; HTML-in-Canvas, which Electron 44
  does not ship.
