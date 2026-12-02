# ADR 0191: a picture draws the design system's web font, the route taking files from the web

Status: accepted, 2026-12-02. Amends 0166 (what the server fetches from the web for a picture,
and the route's name) and 0188 (its consequence that a web font is not in a picture). Follows
0100 (the desktop app's connect policy, unchanged). Story: UP-338.

## Context

The editor loads a design system's Google Fonts stylesheet into its page, and the canvas draws
the font. snapdom, which draws a picture (ADR 0188), takes the server's route as its proxy for
every fetch to another origin, a font's stylesheet and its files among them. The route answered
an image only (ADR 0166), so a picture drew the text in the face the page falls back to: other
glyphs, other widths, lines wrapped elsewhere. An agent or a review model judging the type saw
another typeface than the person. html-to-image had done the same.

Measured in Chrome, in a tab in the background: text in Pacifico from Google Fonts was pictured
identical to the same text in `serif` (0 pixels differed). With the route answering the font's
stylesheet and files, 2,573 pixels differed, the face drawn as the page draws it.

## Decision

**A picture always draws text in the face the canvas draws it in. A web font reaches it through
the server like an image from the web, and the route says so: `GET /api/remote-file?url=`
(`REMOTE_FILE_ROUTE`, `RemoteFiles`), which was `/api/remote-image` (`RemoteImages`).** The old
path is gone and keeps no alias: the editor and the server ship together.

- **It answers what a picture draws**: an image (`image/*`), a font (`font/*`,
  `application/font-*`, `application/x-font-*`, `application/vnd.ms-fontobject`) and a
  stylesheet (`text/css`). It also answers `application/octet-stream` at a font's path (`.woff2`,
  `.woff`, `.ttf`, `.otf`), the type some hosts give a font. Anything else is not found, as
  before.
- **Its limits are 0166's**: `http` and `https` only, 10 seconds, 20 MB, kept for the server's
  life up to 1 MB each and 256 files, asked again when it could not be had, answered to the
  editor alone (`fromEditor`) with the type its host gave and the route's sandboxing headers.
- **The server asks as a browser does** (a browser's `User-Agent`). Google Fonts gives a program
  one whole font file, 5.7 MB for Noto Sans JP, and a browser a stylesheet of small `woff2` files
  by range of characters, of which the picture takes the ones its text uses: what the canvas
  draws, in a size the server keeps.
- **The picture is unchanged** but for the route it names (`useProxy`). Its undrawn images are
  still found by asking the route for an image only, so a font or a stylesheet is never named
  among them.

## Consequences

- A design system's Google Font is in every picture (`get_screenshot`, the review's pictures,
  page PNGs, the Library), in the browser and in the desktop app, in a tab in the background
  too. A face a project's own stylesheet loads from a host snapdom recognises is too.
- The server fetches stylesheets and fonts from the web for the editor as well as images. A
  stylesheet served on the route is never a page of the server's origin: its sandboxing headers
  run nothing.
- A font that cannot be had (offline, a host that does not answer in 10 seconds) is drawn in the
  page's fallback face, and nothing in the picture's answer says so: snapdom does not tell which
  faces it could not embed.
- Rejected: a second route for fonts, since snapdom takes one proxy for every fetch; fetching a
  font from the page directly, which the desktop app refuses (ADR 0100) and which snapdom does
  not try before its proxy; giving snapdom the faces itself (`localFonts`), read from a
  stylesheet of another origin, whose rules the page cannot read.
