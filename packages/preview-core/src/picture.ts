/**
 * A picture of an element of a frame (ADR 0034, ADR 0166): html-to-image's own steps
 * (`toCanvas`), with the images of the copy it draws taken here first.
 *
 * html-to-image fetches every image again from the editor's page to embed it, and the desktop
 * app's page connects to its own servers only (ADR 0100): every image from the web was refused,
 * and its placeholder, opaque, made a tinted icon's mask a square of its tint. So the copy's
 * images are fetched here, one from the web through the server, and one that cannot be had is
 * drawn as the canvas draws an image it cannot load: a mask lets nothing through, and a photo is
 * grey, as before. The picture says which they were.
 */

import { applyStyle } from "html-to-image/es/apply-style";
import { cloneNode } from "html-to-image/es/clone-node";
import { embedImages } from "html-to-image/es/embed-images";
import { embedWebFonts } from "html-to-image/es/embed-webfonts";
import type { Options } from "html-to-image/es/types";
import {
  checkCanvasDimensions,
  createImage,
  getImageSize,
  getPixelRatio,
  nodeToDataURL,
} from "html-to-image/es/util";

/** A 1 × 1 grey GIF: where a photo or a fill's image could not be had. */
export const GREY_IMAGE =
  "data:image/gif;base64,R0lGODlhAQABAIAAAMzMzAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==";
/** A 1 × 1 transparent GIF: where a mask could not be had, so the box it cuts draws nothing. */
export const CLEAR_IMAGE =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/** The properties of an element whose `url()` is a mask: nothing of the box shows where it is clear. */
const MASKS = ["mask-image", "-webkit-mask-image"];
/** The properties of an element whose `url()` is drawn: a fill's image (ADR 0149). */
const FILLS = ["background-image"];
/** Each property drawing an image, and whether that image is a mask. */
const LAYERS = [
  [MASKS, true],
  [FILLS, false],
] as const;
const URL_RE = /url\((['"]?)([^'"]+?)\1\)/g;
const DATA_URL_RE = /^data:/i;

/** An image's file as a data URL, or null when it could not be had. */
export type ImageSource = (url: string) => Promise<string | null>;

/** What a picture drew, and the images it could not: their URLs, each once. */
export interface DrawnPicture {
  readonly canvas: HTMLCanvasElement;
  readonly undrawn: readonly string[];
}

/** The file an `<img>` or an SVG `<image>` draws; none for any other element. */
const fileOf = (el: Element): string | undefined => {
  if (el instanceof HTMLImageElement) {
    return el.src;
  }
  if (el instanceof SVGImageElement) {
    return el.href.baseVal;
  }
  return undefined;
};

/** The URLs of the images an element of the copy draws, and how each is drawn. */
const imagesOf = (el: Element): { url: string; mask: boolean }[] => {
  const found: { url: string; mask: boolean }[] = [];
  const style = (el as HTMLElement).style as CSSStyleDeclaration | undefined;
  for (const [props, mask] of LAYERS) {
    for (const prop of props) {
      for (const [, , url] of style?.getPropertyValue(prop).matchAll(URL_RE) ??
        []) {
        if (url !== undefined) {
          found.push({ mask, url });
        }
      }
    }
  }
  const src = fileOf(el);
  if (src) {
    found.push({ mask: false, url: src });
  }
  return found.filter(({ url }) => !DATA_URL_RE.test(url));
};

/**
 * Takes the images of `copy` from `source`, each written into it as a data URL, so html-to-image
 * has none left to fetch. One `source` cannot give is clear as a mask and grey as anything else;
 * what is returned are their URLs.
 */
export const takeImages = async (
  copy: Element,
  source: ImageSource
): Promise<readonly string[]> => {
  const elements = [copy, ...copy.querySelectorAll("*")];
  const urls = new Set(
    elements.flatMap((el) => imagesOf(el).map((i) => i.url))
  );
  const taken = new Map(
    await Promise.all(
      [...urls].map(
        async (url) => [url, await source(url).catch(() => null)] as const
      )
    )
  );
  const dataOf = (url: string, mask: boolean) =>
    taken.get(url) ?? (mask ? CLEAR_IMAGE : GREY_IMAGE);
  for (const el of elements) {
    const style = (el as HTMLElement).style as CSSStyleDeclaration | undefined;
    for (const [props, mask] of LAYERS) {
      for (const prop of props) {
        const value = style?.getPropertyValue(prop) ?? "";
        if (!value.includes("url(")) {
          continue;
        }
        style?.setProperty(
          prop,
          value.replace(URL_RE, (whole, _quote, url: string) =>
            DATA_URL_RE.test(url) ? whole : `url("${dataOf(url, mask)}")`
          ),
          style.getPropertyPriority(prop)
        );
      }
    }
    const src = fileOf(el);
    if (!src || DATA_URL_RE.test(src)) {
      continue;
    }
    if (el instanceof HTMLImageElement) {
      el.srcset = "";
      el.src = dataOf(src, false);
    } else if (el instanceof SVGImageElement) {
      el.href.baseVal = dataOf(src, false);
    }
  }
  return [...urls].filter((url) => taken.get(url) === null);
};

/** The picture of `node` at `options.pixelRatio`, its images taken from `source`. */
export const pictureOf = async (
  node: HTMLElement,
  options: Options,
  source: ImageSource
): Promise<DrawnPicture> => {
  const { width, height } = getImageSize(node, options);
  const copy = await cloneNode(node, options, true);
  if (!copy) {
    throw new Error("nothing to draw");
  }
  const undrawn = await takeImages(copy, source);
  await embedWebFonts(copy, options);
  await embedImages(copy, options);
  applyStyle(copy, options);
  const image = await createImage(await nodeToDataURL(copy, width, height));
  const canvas = document.createElement("canvas");
  const ratio = options.pixelRatio ?? getPixelRatio();
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  checkCanvasDimensions(canvas);
  canvas.style.width = `${width}`;
  canvas.style.height = `${height}`;
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, undrawn };
};

/** A blob as a data URL. */
const dataUrlOf = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });

/**
 * Where a picture takes its images: one of the editor's own servers, or of the page, as it is;
 * any other, from the web, through the server's `remote` route, which the page may connect to
 * (ADR 0100). Only an image is taken: anything else is not one the canvas draws either.
 */
export const imageSource =
  (remote: string): ImageSource =>
  async (url) => {
    const at = new URL(url, location.href);
    const own = new Set([
      location.origin,
      new URL(remote, location.href).origin,
    ]);
    const fromWeb =
      (at.protocol === "http:" || at.protocol === "https:") &&
      !own.has(at.origin);
    const response = await fetch(
      fromWeb
        ? `${remote}?${new URLSearchParams({ url: at.href }).toString()}`
        : at.href,
      // A canvas's file changes under the same URL as it is saved.
      { cache: "no-cache" }
    );
    const type = response.headers.get("content-type") ?? "";
    if (!(response.ok && type.startsWith("image/"))) {
      return null;
    }
    return dataUrlOf(await response.blob());
  };
