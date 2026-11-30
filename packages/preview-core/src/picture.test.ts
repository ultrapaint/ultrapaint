// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLEAR_IMAGE,
  GREY_IMAGE,
  type ImageSource,
  imageSource,
  takeImages,
} from "./picture.ts";

const ICON = "https://cdn.example/icons/heart.svg";
const PHOTO = "https://avatars.example/u/1.png";
const SVG_DATA = "data:image/svg+xml;base64,PHN2Zy8+";
const SVG_DATA_URL_RE = /^data:image\/svg\+xml/;

/** A copy as html-to-image makes it: every style written on the element. */
const copyOf = (html: string) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
};

/** A source that has `images`, and nothing else. */
const having =
  (images: Record<string, string>): ImageSource =>
  (url) =>
    Promise.resolve(images[url] ?? null);

const maskOf = (el: Element | null) =>
  (el as HTMLElement | null)?.style.getPropertyValue("mask-image");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("takeImages", () => {
  it("draws a tinted icon's mask from the file it was given", async () => {
    const copy = copyOf(
      `<span id="icon" style="background: red; mask-image: url(&quot;${ICON}&quot;)"></span>`
    );
    const undrawn = await takeImages(copy, having({ [ICON]: SVG_DATA }));
    expect(maskOf(copy.querySelector("#icon"))).toContain(SVG_DATA);
    expect(undrawn).toEqual([]);
  });

  it("leaves a mask it could not have clear, never the opaque placeholder that made a square of its tint, and names it", async () => {
    const copy = copyOf(
      `<span id="icon" style="background: red; mask-image: url(&quot;${ICON}&quot;)"></span>`
    );
    const undrawn = await takeImages(copy, having({}));
    const mask = maskOf(copy.querySelector("#icon"));
    expect(mask).toContain(CLEAR_IMAGE);
    expect(mask).not.toContain(GREY_IMAGE);
    expect(undrawn).toEqual([ICON]);
  });

  it("draws a photo and a fill's image it could not have grey, and names each once", async () => {
    const copy = copyOf(
      `<img id="a" src="${PHOTO}"><img id="b" src="${PHOTO}"><div id="fill" style="background-image: url(&quot;${PHOTO}&quot;)"></div>`
    );
    const undrawn = await takeImages(copy, () =>
      Promise.reject(new Error("refused"))
    );
    expect(copy.querySelector<HTMLImageElement>("#a")?.src).toBe(GREY_IMAGE);
    expect(
      copy.querySelector<HTMLElement>("#fill")?.style.backgroundImage
    ).toContain(GREY_IMAGE);
    expect(undrawn).toEqual([PHOTO]);
  });

  it("leaves an image already in the copy as it is", async () => {
    const copy = copyOf(`<img id="a" src="${SVG_DATA}">`);
    const source = vi.fn(having({}));
    expect(await takeImages(copy, source)).toEqual([]);
    expect(source).not.toHaveBeenCalled();
    expect(copy.querySelector<HTMLImageElement>("#a")?.src).toBe(SVG_DATA);
  });
});

describe("imageSource", () => {
  const answering = (body: string, type: string, status = 200) =>
    vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(
        new Response(body, { headers: { "content-type": type }, status })
      )
    );

  it("takes an image from the web through the server, which the desktop app's page may reach (ADR 0100)", async () => {
    const fetched = answering("<svg/>", "image/svg+xml");
    vi.stubGlobal("fetch", fetched);
    const image = await imageSource("http://127.0.0.1:4100/api/remote-image")(
      ICON
    );
    expect(fetched.mock.calls[0]?.[0]).toBe(
      `http://127.0.0.1:4100/api/remote-image?url=${encodeURIComponent(ICON)}`
    );
    expect(image).toMatch(SVG_DATA_URL_RE);
  });

  it("takes an image of a canvas from the server as it is", async () => {
    const fetched = answering("png", "image/png");
    vi.stubGlobal("fetch", fetched);
    const asset = "http://127.0.0.1:4100/api/asset?canvas=a&src=assets%2Fx.png";
    await imageSource("http://127.0.0.1:4100/api/remote-image")(asset);
    expect(fetched.mock.calls[0]?.[0]).toBe(asset);
  });

  it("has nothing for an answer that is not an image", async () => {
    vi.stubGlobal("fetch", answering("not found", "text/plain", 404));
    expect(await imageSource("/api/remote-image")(ICON)).toBeNull();
  });
});
