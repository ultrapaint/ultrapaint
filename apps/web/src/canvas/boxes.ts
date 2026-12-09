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
