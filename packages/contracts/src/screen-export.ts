/**
 * Which pictures exporting a canvas's screens takes (ADR 0169): each page in the canvas's reading
 * order, at its frame's width and at each of its views' widths, named so the files read in that
 * order in a folder. The editor's Export screens… and `get_screenshot`'s `saveTo` both take them.
 */
import { canvasFrames } from "./canvas-layout.ts";
import type { FrameLayout, Page } from "./pages.ts";

/** Screens are drawn at twice their CSS pixels, sharp on a retina screen and in a slide. */
export const EXPORT_SCALE = 2;

const PAGE_SUFFIX = ".page.json";

/** One picture to take: a page at one width, and the file it is written to. */
export interface ExportedScreen {
  /** `<nn>-<page>@<width>.png`, `<nn>` the page's place in the reading order. */
  readonly file: string;
  readonly height: number;
  readonly page: Page;
  readonly width: number;
}

/**
 * Pages in the order a canvas reads: rows top to bottom, each left to right. A frame is in the
 * row of the topmost frame not placed yet while its top is above that frame's bottom, so frames
 * of different heights side by side are one row.
 */
export const readingOrder = <T extends { readonly frame: FrameLayout }>(
  placed: readonly T[]
): T[] => {
  const left = [...placed].sort(
    (a, b) => a.frame.y - b.frame.y || a.frame.x - b.frame.x
  );
  const order: T[] = [];
  while (left.length > 0) {
    const [first] = left;
    if (!first) {
      break;
    }
    const bottom = first.frame.y + first.frame.height;
    const row = left.filter((p) => p.frame.y < bottom);
    row.sort((a, b) => a.frame.x - b.frame.x || a.frame.y - b.frame.y);
    order.push(...row);
    for (const p of row) {
      left.splice(left.indexOf(p), 1);
    }
  }
  return order;
};

/** A page's name in a file: its path in the canvas, `settings/billing@empty` as `settings-billing-empty`. */
const stemOf = (page: Page) =>
  (page.path.endsWith(PAGE_SUFFIX)
    ? page.path.slice(0, -PAGE_SUFFIX.length)
    : page.path
  ).replace(/[/@\\]/g, "-");

/**
 * A frame's widths, its own first, each once, with the height it is drawn at. A view in a theme of
 * its own (ADR 0178) is the page in another theme, not another width: its screen would be drawn in
 * the page's theme, so it is left out.
 */
const sizesOf = (frame: FrameLayout) => {
  const sizes = new Map<number, number>([[frame.width, frame.height]]);
  for (const view of frame.views ?? []) {
    if (view.theme === undefined && !sizes.has(view.width)) {
      sizes.set(view.width, view.height);
    }
  }
  return [...sizes].map(([width, height]) => ({ height, width }));
};

/** Which of a canvas's screens to take. */
export interface ScreensAsked {
  /** The pages taken, by id; all of them when absent. */
  readonly pages?: readonly string[] | undefined;
  /**
   * Each page at this width alone, as tall as its view of that width or else its frame; at all of
   * its widths when absent.
   */
  readonly width?: number | undefined;
}

/**
 * The screens of a canvas, `pages` all of its pages and `saved` its layout's frames: in the
 * reading order of the frames the editor draws them in, a page the layout does not place where
 * the editor puts it, and numbered among the pages taken.
 */
export const screensOf = (
  pages: readonly Page[],
  saved: Readonly<Record<string, FrameLayout>>,
  asked: ScreensAsked = {}
): ExportedScreen[] => {
  const frames = canvasFrames(
    pages.map((p) => p.path),
    saved
  );
  const taken =
    asked.pages === undefined
      ? pages
      : pages.filter((p) => asked.pages?.includes(p.id));
  const placed = taken.flatMap((page) => {
    const frame = frames[page.path];
    return frame ? [{ frame, page }] : [];
  });
  const ordered = readingOrder(placed);
  const digits = Math.max(2, String(ordered.length).length);
  return ordered.flatMap(({ frame, page }, index) => {
    const place = String(index + 1).padStart(digits, "0");
    const all = sizesOf(frame);
    const sizes =
      asked.width === undefined
        ? all
        : [
            {
              height:
                all.find((s) => s.width === asked.width)?.height ??
                frame.height,
              width: asked.width,
            },
          ];
    return sizes.map((size) => ({
      file: `${place}-${stemOf(page)}@${size.width}.png`,
      height: size.height,
      page,
      width: size.width,
    }));
  });
};
