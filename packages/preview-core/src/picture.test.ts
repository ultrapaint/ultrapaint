// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pictureOf } from "./picture.ts";

/**
 * snapdom lays nothing out in happy-dom, so it is not run here: what it is asked, and what the
 * picture does to the copy it hands over, are. That it draws a frame in a tab in the background,
 * which html-to-image did not, was seen in Chrome (ADR 0008).
 */
const { snapped } = vi.hoisted(() => ({
  snapped: vi.fn((_node: Element, _options: Record<string, unknown>) =>
    Promise.resolve({
      toCanvas: () => Promise.resolve(document.createElement("canvas")),
    })
  ),
}));
vi.mock("@zumer/snapdom", () => ({ snapdom: snapped }));

const REMOTE = "http://127.0.0.1:4100/api/remote-file";
const ICON = "https://cdn.example/icons/heart.svg";
const PHOTO = "https://avatars.example/u/1.png";
const SVG_DATA = "data:image/svg+xml;base64,PHN2Zy8+";
/** The server's route, the file's address in it, and a fragment, which no request carries. */
const PROXY_RE =
  /^http:\/\/127\.0\.0\.1:4100\/api\/remote-file\?url=\{url\}#\d+$/;
const GIF_DATA_URL_RE = /^data:image\/gif/;
const GIF_IN_STYLE_RE = /url\("data:image\/gif/;

/** An element of a frame, made of `html`. */
const mounted = (html: string) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

/** A server that has `images`, by the address the picture asks it at, and nothing else. */
const serving = (images: Record<string, string>) => {
  const fetched = vi.fn((url: string, _init?: RequestInit) =>
    Promise.resolve(
      url in images
        ? new Response(images[url], {
            headers: { "content-type": "image/svg+xml" },
          })
        : new Response("not found", {
            headers: { "content-type": "text/plain" },
            status: 404,
          })
    )
  );
  vi.stubGlobal("fetch", fetched);
  return fetched;
};

const throughRoute = (url: string) =>
  `${REMOTE}?url=${encodeURIComponent(url)}`;

/** The options snapdom was last asked to draw with. */
const asked = () => snapped.mock.lastCall?.[1] ?? {};

/** What the picture does to snapdom's copy before snapdom draws it. */
const drawnCopy = (classCSS: string, html: string) => {
  const [plugin] = asked().plugins as {
    beforeRender: (ctx: { classCSS?: string; clone?: Element }) => void;
  }[];
  const clone = document.createElement("div");
  clone.innerHTML = html;
  const ctx = { classCSS, clone };
  plugin?.beforeRender(ctx);
  return ctx;
};

/** The page's faces, as a browser's `document.fonts` loads them; happy-dom has none. */
const givenFonts = (
  load: (font: string, text?: string) => Promise<FontFace[]>
) =>
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { load },
  });

beforeEach(() => {
  snapped.mockClear();
});

afterEach(() => {
  Reflect.deleteProperty(document, "fonts");
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("pictureOf", () => {
  it("is drawn by snapdom, keeping nothing of an earlier picture, an image and a web font from the web through the server's route", async () => {
    serving({});
    await pictureOf(mounted("<p>Hi</p>"), { pixelRatio: 2, remote: REMOTE });
    expect(asked()).toMatchObject({
      cache: "disabled",
      embedFonts: true,
      invalidate: true,
      scale: 2,
    });
    expect(asked().useProxy).toMatch(PROXY_RE);
  });

  it("asks for a file again that an earlier picture could not have: snapdom remembers one by its proxy, which is each picture's own", async () => {
    serving({});
    const root = mounted("<p>Hi</p>");
    await pictureOf(root, { pixelRatio: 1, remote: REMOTE });
    const before = asked().useProxy;
    await pictureOf(root, { pixelRatio: 1, remote: REMOTE });
    expect(asked().useProxy).toMatch(PROXY_RE);
    expect(asked().useProxy).not.toBe(before);
  });

  it("draws a mask and a fill's image snapdom could not take in clear, a photo grey, and keeps what is in the page", async () => {
    serving({});
    await pictureOf(mounted(""), { pixelRatio: 1, remote: REMOTE });
    const { classCSS, clone } = drawnCopy(
      `.c1{mask-image:url("${ICON}")}.c2{background:url(${SVG_DATA}) red;fill:url(#shade)}`,
      `<span style="background-image: url(&quot;${PHOTO}&quot;)"></span><img src="${PHOTO}"><img src="${SVG_DATA}"><svg><image href="${ICON}"></image></svg>`
    );
    expect(classCSS).not.toContain(ICON);
    expect(classCSS).toContain(`url(${SVG_DATA}) red;fill:url(#shade)`);
    expect(clone.querySelector("span")?.getAttribute("style")).toMatch(
      GIF_IN_STYLE_RE
    );
    const [photo, inPage] = clone.querySelectorAll("img");
    expect(photo?.getAttribute("src")).toMatch(GIF_DATA_URL_RE);
    expect(inPage?.getAttribute("src")).toBe(SVG_DATA);
    expect(clone.querySelector("image")?.getAttribute("href")).toBe(
      photo?.getAttribute("src")
    );
  });

  it("names a tinted icon's mask it could not have, and not one it could", async () => {
    serving({ [throughRoute(ICON)]: "<svg/>" });
    const { undrawn } = await pictureOf(
      mounted(
        `<span style="background: red; mask-image: url(&quot;${ICON}&quot;)"></span><span style="mask-image: url(&quot;${PHOTO}&quot;)"></span>`
      ),
      { pixelRatio: 1, remote: REMOTE }
    );
    expect(undrawn).toEqual([PHOTO]);
  });

  it("names a photo and a fill's image it could not have, each once", async () => {
    serving({});
    const { undrawn } = await pictureOf(
      mounted(
        `<img src="${PHOTO}"><img src="${PHOTO}"><div style="background-image: url(&quot;${ICON}&quot;)"></div>`
      ),
      { pixelRatio: 1, remote: REMOTE }
    );
    expect([...undrawn].sort()).toEqual([PHOTO, ICON].sort());
  });

  it("names an image that does not come in the time snapdom waits for it", async () => {
    // fake clock: the wait is snapdom's 3 seconds, which the test passes without waiting them.
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined))
    );
    const picture = pictureOf(mounted(`<img src="${PHOTO}">`), {
      pixelRatio: 1,
      remote: REMOTE,
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect((await picture).undrawn).toEqual([PHOTO]);
  });

  it("waits for the faces its text is drawn in before snapdom draws it (ADR 0013)", async () => {
    serving({});
    let loaded: () => void = () => undefined;
    const load = vi.fn(
      (_font: string, _text?: string) =>
        new Promise<FontFace[]>((resolve) => {
          loaded = () => resolve([]);
        })
    );
    givenFonts(load);
    const picture = pictureOf(
      mounted(
        `<p style="font-family: 'Figtree Variable', sans-serif; font-weight: 600">Hi</p>`
      ),
      { pixelRatio: 1, remote: REMOTE }
    );
    await Promise.resolve();
    expect(load).toHaveBeenCalledOnce();
    const [font, text] = load.mock.lastCall ?? [];
    expect(font).toContain("600");
    expect(font).toContain("Figtree Variable");
    expect(text).toBe("Hi");
    expect(snapped).not.toHaveBeenCalled();
    loaded();
    await picture;
    expect(snapped).toHaveBeenCalledOnce();
  });

  it("draws once the time snapdom waits for a file is up, though a face never comes", async () => {
    vi.useFakeTimers();
    serving({});
    givenFonts(() => new Promise<FontFace[]>(() => undefined));
    const picture = pictureOf(mounted("<p>Hi</p>"), {
      pixelRatio: 1,
      remote: REMOTE,
    });
    await vi.advanceTimersByTimeAsync(3000);
    await picture;
    expect(snapped).toHaveBeenCalledOnce();
  });

  it("asks nothing of an image already in the page", async () => {
    const fetched = serving({});
    const { undrawn } = await pictureOf(mounted(`<img src="${SVG_DATA}">`), {
      pixelRatio: 1,
      remote: REMOTE,
    });
    expect(undrawn).toEqual([]);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("takes an image of a canvas from the server as it is, and nothing that is not an image", async () => {
    const asset = "http://127.0.0.1:4100/api/asset?canvas=a&src=assets%2Fx.png";
    const fetched = serving({});
    const { undrawn } = await pictureOf(mounted(`<img src="${asset}">`), {
      pixelRatio: 1,
      remote: REMOTE,
    });
    expect(fetched.mock.calls[0]?.[0]).toBe(asset);
    expect(undrawn).toEqual([asset]);
  });
});
