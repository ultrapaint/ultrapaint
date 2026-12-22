/**
 * A picture of an element of a frame (ADR 0008), drawn by snapdom.
 *
 * snapdom copies the element with its styles into an SVG and draws that on a canvas, as
 * html-to-image did before it, in about half the time on a page of the Redesign canvas, and with
 * no wait on an animation frame, which a tab in the background never draws: a picture asked of
 * an editor the person is not looking at is drawn all the same.
 *
 * It fetches the images and the fonts of the copy itself. The desktop app's page connects to its
 * own servers only (ADR 0005), so an image or a web font goes through the server's route
 * (`useProxy`): a design system's Google Font is drawn in the picture as the canvas draws it, and
 * in the face the page falls back to only when it cannot be had. An image that cannot be had is
 * drawn as the canvas draws one it cannot load: a mask lets nothing through, a fill's image is not
 * there, and a photo is grey (`drawUntaken`). The picture names them, found by fetching each image
 * the element draws, from the same places, alongside the picture (`undrawnIn`). The faces its text
 * is drawn in are waited for first (`facesLoaded`): a face still loading is drawn in the fallback
 * the page shows meanwhile.
 */

import { snapdom } from "@zumer/snapdom";

/** A 1 × 1 grey GIF: where a photo could not be had. */
const GREY_IMAGE =
  "data:image/gif;base64,R0lGODlhAQABAIAAAMzMzAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==";

/** A 1 × 1 clear GIF: where a mask or a fill's image could not be had. */
const CLEAR_IMAGE =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/** How long snapdom waits for a file before it draws the picture without it. */
const FILE_WAIT_MS = 3000;

/** The properties whose `url()` an element draws: a mask, or a fill's image (ADR 0009). */
const LAYERS = ["mask-image", "-webkit-mask-image", "background-image"];
const URL_RE = /url\((['"]?)([^'"]+?)\1\)/g;
const DATA_URL_RE = /^data:/i;
/** A `url()` to a file: neither in the page already nor a fragment of it. */
const FILE_URL_RE = /url\((['"]?)(?!data:|#)([^'")]+)\1\)/gi;

/** An image's file as a data URL, or null when it could not be had. */
type ImageSource = (url: string) => Promise<string | null>;

/** What a picture drew, and the images it could not: their URLs, each once. */
export interface DrawnPicture {
  readonly canvas: HTMLCanvasElement;
  readonly undrawn: readonly string[];
}

/** How a picture is drawn. */
export interface PictureOptions {
  /** Pixels of the picture to a CSS pixel of the element. */
  readonly pixelRatio: number;
  /** The server's route for a file from the web, an image or a web font (`/api/remote-file`). */
  readonly remote: string;
}

/** The server's `remote` route for the file from the web at `url`, which is written encoded. */
const remoteAddress = (remote: string, url: string) =>
  `${new URL(remote, location.href).href}?url=${url}`;

/** How many pictures the page has drawn. */
let pictures = 0;

/**
 * The server's `remote` route as snapdom's proxy: the address a file from the web is fetched at,
 * its URL in place of `{url}`. snapdom fetches the page's own files and the server's as they are.
 *
 * Each picture has a proxy of its own, by a fragment, which no request carries: snapdom remembers
 * for eight seconds, by the file and the proxy, that a file could not be had, whatever its options
 * say, and a face or an image had since would be missing from the next picture.
 */
const proxyOf = (remote: string) => {
  pictures += 1;
  return `${remoteAddress(remote, "{url}")}#${pictures}`;
};

/**
 * Where a picture fetches the file at `url`, as snapdom does: one of the editor's own servers, or
 * of the page, as it is; any other, from the web, through the server's `remote` route, which the
 * page may connect to (ADR 0005).
 */
const addressOf = (remote: string, url: string): string => {
  const at = new URL(url, location.href);
  const own = new Set([location.origin, new URL(remote, location.href).origin]);
  const fromWeb =
    (at.protocol === "http:" || at.protocol === "https:") &&
    !own.has(at.origin);
  return fromWeb ? remoteAddress(remote, encodeURIComponent(at.href)) : at.href;
};

/** `css` with each file it names, which snapdom could not take in, drawn clear. */
const clearedOfFiles = (css: string) =>
  css.replace(FILE_URL_RE, `url("${CLEAR_IMAGE}")`);

/** What a snapdom plugin is handed of the copy. */
interface CopyContext {
  classCSS?: string;
  clone?: Element | null;
}

/** The attribute an `<img>` or an SVG `<image>` names its file in; none for any other element. */
const fileAttributeOf = (el: Element) => {
  if (el instanceof HTMLImageElement) {
    return "src";
  }
  return el instanceof SVGImageElement ? "href" : undefined;
};

/**
 * snapdom leaves a file it could not take in at its URL, which the copy, drawn as an image, cannot
 * load: a mask would be dropped, and a tinted icon drawn as a square of its colour. Each is drawn
 * as the canvas draws a file it cannot load (ADR 0008): clear in a style, which snapdom writes into
 * classes and keeps on an element's own `style`, and grey as an image's file.
 */
const drawUntaken = {
  beforeRender: (ctx: CopyContext) => {
    ctx.classCSS &&= clearedOfFiles(ctx.classCSS);
    const { clone } = ctx;
    for (const el of clone ? [clone, ...clone.querySelectorAll("*")] : []) {
      const style = el.getAttribute("style");
      if (style) {
        el.setAttribute("style", clearedOfFiles(style));
      }
      const attr = fileAttributeOf(el);
      const file = attr && el.getAttribute(attr);
      if (attr && file && !DATA_URL_RE.test(file)) {
        el.setAttribute(attr, GREY_IMAGE);
      }
    }
  },
  name: "ultrapaint-draw-untaken",
};

/** The file an `<img>` or an SVG `<image>` draws; none for any other element. */
const fileOf = (el: Element): string | undefined => {
  if (el instanceof HTMLImageElement) {
    return el.currentSrc || el.src;
  }
  if (el instanceof SVGImageElement) {
    return el.href.baseVal;
  }
  return undefined;
};

/** The URLs of the images an element draws, as its style resolves them. */
const imagesOf = (el: Element): string[] => {
  const style = getComputedStyle(el);
  const found = LAYERS.flatMap((prop) =>
    [...style.getPropertyValue(prop).matchAll(URL_RE)].flatMap(([, , url]) =>
      url === undefined ? [] : [url]
    )
  );
  const src = fileOf(el);
  if (src) {
    found.push(src);
  }
  return found.filter((url) => !DATA_URL_RE.test(url));
};

/** What `promise` gives within `ms`, or null: when it fails too. */
const within = <T>(promise: Promise<T>, ms: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise.catch(() => null),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

/**
 * The faces `root`'s text is drawn in, each as `document.fonts.load` names one (its style, its
 * weight and its families), with the characters drawn in it: a face whose files are split by the
 * characters they have (`unicode-range`) loads the files those need.
 */
const facesIn = (root: HTMLElement): Map<string, string> => {
  const faces = new Map<string, Set<string>>();
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let text = texts.nextNode(); text !== null; text = texts.nextNode()) {
    const drawn = text.textContent?.trim() ?? "";
    if (drawn === "" || text.parentElement === null) {
      continue;
    }
    const style = getComputedStyle(text.parentElement);
    const face = `${style.fontStyle || "normal"} ${style.fontWeight || "400"} 16px ${style.fontFamily}`;
    const chars = faces.get(face) ?? new Set<string>();
    for (const char of drawn) {
      chars.add(char);
    }
    faces.set(face, chars);
  }
  return new Map(
    [...faces].map(([face, chars]) => [face, [...chars].join("")])
  );
};

/**
 * Waits, as long as snapdom waits for a file at most, for the faces `root`'s text is drawn in
 * (ADR 0008): snapdom draws a face the page has loaded, and a face still loading would be drawn
 * in the fallback the browser shows meanwhile.
 */
const facesLoaded = async (root: HTMLElement) => {
  const { fonts } = document as { fonts?: FontFaceSet };
  if (fonts === undefined) {
    return;
  }
  await within(
    Promise.all(
      [...facesIn(root)].map(([face, chars]) => fonts.load(face, chars))
    ),
    FILE_WAIT_MS
  );
};

/**
 * The images `root` draws that `source` cannot give within the time snapdom waits for one, each
 * once, by URL.
 */
const undrawnIn = async (
  root: Element,
  source: ImageSource
): Promise<readonly string[]> => {
  const urls = [
    ...new Set([root, ...root.querySelectorAll("*")].flatMap(imagesOf)),
  ];
  const had = await Promise.all(
    urls.map(async (url) => (await within(source(url), FILE_WAIT_MS)) !== null)
  );
  return urls.filter((_, i) => !had[i]);
};

/**
 * The picture of `node`, and the images it could not draw.
 *
 * Nothing is kept from one picture to the next: a canvas's file changes under the same URL as it
 * is saved, and a look's stylesheet is changed in place, which snapdom cannot see.
 */
export const pictureOf = async (
  node: HTMLElement,
  { pixelRatio, remote }: PictureOptions
): Promise<DrawnPicture> => {
  const undrawn = undrawnIn(node, imageSource(remote));
  await facesLoaded(node);
  const picture = await snapdom(node, {
    cache: "disabled",
    dpr: 1,
    embedFonts: true,
    // A function, so snapdom gives no picture from its memory of an earlier one either.
    fallbackURL: () => GREY_IMAGE,
    invalidate: true,
    plugins: [drawUntaken],
    scale: pixelRatio,
    useProxy: proxyOf(remote),
  });
  return { canvas: await picture.toCanvas(), undrawn: await undrawn };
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
 * Where a picture takes its images (`addressOf`). Only an image is taken: anything else is not one
 * the canvas draws either.
 */
const imageSource =
  (remote: string): ImageSource =>
  async (url) => {
    const response = await fetch(
      addressOf(remote, url),
      // A canvas's file changes under the same URL as it is saved.
      { cache: "no-cache" }
    );
    const type = response.headers.get("content-type") ?? "";
    if (!(response.ok && type.startsWith("image/"))) {
      return null;
    }
    return dataUrlOf(await response.blob());
  };
