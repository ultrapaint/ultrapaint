# ADR 0166: a picture takes its images itself, one from the web through the server

Status: accepted, 2026-11-30; what draws the picture and how it takes its images: amended by
0188, snapdom with the server's route as its proxy; the route's name and what it answers: amended
by 0191, `/api/remote-file`, a web font's stylesheet and files too. Follows 0034 (pictures drawn
by the frames in the editor's page), 0100 (the desktop app's connect policy, unchanged) and 0149
(a fill's `url()` found where an image's `src` is).

## Context

A picture is drawn by html-to-image, which fetches every image of what it copies again, from the
editor's page, to embed it. The desktop app's page connects to its own servers only (ADR 0100):
every image a design links on the web (an icon set's file on a CDN, an avatar) was refused there,
and html-to-image put its placeholder in its place, a 1 × 1 opaque grey GIF. As the mask of a
tinted icon (a box of its tint masked by the file), an opaque image lets the whole box through:
every such icon was pictured as a square of its tint, in `get_screenshot`, the review's pictures,
page PNGs and the Library (UP-240). The canvas drew them, since a stylesheet's image is not a
connection the policy governs. Agents and review models could tell no icon from another, and
nothing in the picture's answer said so.

## Decision

**A picture takes the images of the copy it draws itself, before html-to-image embeds anything
(`pictureOf`, preview-core's `picture.ts`).** It runs html-to-image's own steps (`toCanvas`) with
one step added after the copy is made: every image the copy draws, an element's `mask-image`,
`-webkit-mask-image` and `background-image` and an `<img>`'s or an SVG `<image>`'s source, is
fetched once and written in as a data URL.

- **An image from the web goes through the server**: `GET /api/remote-image?url=`
  (`REMOTE_IMAGE_ROUTE`, `RemoteImages`), which the page may reach. Any other, the server's own
  `/api/asset` or the page's, is fetched as it is. The canvas keeps loading its images directly:
  the fix is the pictures', and the server fetches only when a picture is taken.
- **The route** takes `http` and `https` only, waits 10 seconds, answers only an image of at most
  20 MB (`MAX_IMAGE_BYTES`, the cap an uploaded image has) with `IMAGE_HEADERS`, keeps what it
  fetched for the server's life (256 at most, each of 1 MB at most: an icon, an avatar; a photo is
  fetched again) and asks again for what it could not have. It
  reaches out of the machine, so it answers the editor alone (`fromEditor`): a page of another
  origin is refused as on the other routes, and a request with no origin from another site's page,
  which an image of that page sends, is refused too.
- **An image that cannot be had is drawn as the canvas draws one it cannot load**: a mask with a
  transparent image, so the box draws nothing; a photo or a fill's image grey, as before.
- **The picture names them**: the frame's picture (`FramePicture.undrawn`), the editor's answer
  (`ScreenshotResult.undrawn`) and the server's (`Picture.undrawn`) carry them, by the design's
  `src` (a canvas's file as `assets/…`) or URL. `get_screenshot` adds one line to its result
  saying they are drawn empty or grey, not as designed; its description and parameters are
  unchanged, so the MCP budget is not touched.
- **html-to-image is pinned** (`1.11.13`): the picture imports its steps from its modules
  (`html-to-image/es/…`), which a release may change.

## Consequences

- The desktop app's pictures draw what its canvas draws, and a picture in a browser no longer
  depends on a host sending CORS headers.
- A local image is fetched for every picture (`cache: "no-cache"`), where html-to-image kept the
  first fetch for the session: a canvas file saved since is pictured as it now is.
- A cropped picture names every image of the frame it could not draw, not only the crop's.
- Rejected: widening the desktop app's `connect-src` to the web, which undoes ADR 0100; sending
  the canvas's remote images through the server, which changes the canvas for a bug that is the
  pictures'; patching `fetch` while a picture is taken, which reaches every caller of a global.
