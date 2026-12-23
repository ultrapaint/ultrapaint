import type { Rect } from "@ultrapaint/contracts/preview";

/**
 * The box around several rects: what several selected are outlined, sized and measured from.
 * Null for none.
 */
export const unionOf = (rects: readonly Rect[]): Rect | null => {
  if (rects.length === 0) {
    return null;
  }
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { height: bottom - top, width: right - left, x: left, y: top };
};

/** The part of `a` inside `b`. Null when they do not overlap. */
export const intersectionOf = (a: Rect, b: Rect): Rect | null => {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return right > left && bottom > top
    ? { height: bottom - top, width: right - left, x: left, y: top }
    : null;
};

/**
 * `box`, which lies in `from`, where it lies in `to`: each of its edges keeps its share of the way
 * across, rounded to the pixel, so two boxes that meet still do, and what `to` equal to `from`
 * gives is `box` on whole pixels.
 */
export const scaledInto = (box: Rect, from: Rect, to: Rect): Rect => {
  const across = (at: number) =>
    Math.round(to.x + shareOf(at - from.x, to.width, from.width));
  const down = (at: number) =>
    Math.round(to.y + shareOf(at - from.y, to.height, from.height));
  const x = across(box.x);
  const y = down(box.y);
  return {
    height: down(box.y + box.height) - y,
    width: across(box.x + box.width) - x,
    x,
    y,
  };
};

/** Multiplied first, so whole numbers that divide evenly stay whole. */
const shareOf = (length: number, to: number, from: number) =>
  from === 0 ? length : (length * to) / from;

/** `box` with each edge on the nearest pixel, so an edge already on one stays. */
export const roundEdges = (box: Rect): Rect => scaledInto(box, box, box);

/**
 * The least `around` is sized to when what lies in it is sized with it: where the first of `parts`
 * reaches the least of its own, one under it already keeping the box from getting any smaller.
 */
export const leastAround = (
  around: Rect,
  parts: readonly { readonly box: Rect; readonly least: number }[]
): Pick<Rect, "height" | "width"> => {
  const side = (of: "height" | "width") =>
    Math.max(
      ...parts.map(({ box, least }) =>
        box[of] <= least
          ? around[of]
          : Math.ceil((around[of] * least) / box[of])
      )
    );
  return { height: side("height"), width: side("width") };
};

/** Whether two boxes are at the same place and size. */
export const sameBox = (a: Rect, b: Rect) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
