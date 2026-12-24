/**
 * Which frames of the canvas have their preview mounted. Pure, so it is tested without a canvas.
 */
import type { CanvasRect, View } from "../lib/viewport.ts";

interface Box {
  height: number;
  width: number;
  x: number;
  y: number;
}

/** How far off screen, in screen pixels, a frame still counts as near it. */
export const NEAR_MARGIN = 400;

/** Whether a box is within `margin` of `shown`, the part of the canvas on screen. */
export const isNear = (
  box: Box,
  shown: CanvasRect,
  /** In the canvas's pixels. */
  margin: number
) =>
  box.x + box.width > shown.left - margin &&
  box.y + box.height > shown.top - margin &&
  box.x < shown.right + margin &&
  box.y < shown.bottom + margin;

/** The frames whose box is within `margin` of `shown` (`isNear`). */
export const framesNear = (
  boxes: Readonly<Record<string, Box>>,
  shown: CanvasRect,
  margin: number
): Set<string> => {
  const near = new Set<string>();
  for (const [id, box] of Object.entries(boxes)) {
    if (isNear(box, shown, margin)) {
      near.add(id);
    }
  }
  return near;
};

/**
 * The frames to show among those near the screen: those already shown, those whose preview is
 * loaded and draws at once, and the others a few at a time, nearest the middle of the screen
 * first, so that no more than `loadingMax` previews load together.
 */
export const framesToShow = ({
  boxes,
  loadingMax,
  near,
  screen,
  shown,
  view,
  warm,
}: {
  boxes: Readonly<Record<string, Box>>;
  loadingMax: number;
  near: ReadonlySet<string>;
  screen: { height: number; width: number };
  /** What was shown before: a frame stays shown while it is near. */
  shown: ReadonlySet<string>;
  view: View;
  /** Whether a frame's preview is loaded and has drawn. */
  warm: (id: string) => boolean;
}): Set<string> => {
  const next = new Set<string>();
  for (const id of near) {
    if (shown.has(id) || warm(id)) {
      next.add(id);
    }
  }
  let loading = [...next].filter((id) => !warm(id)).length;
  const cx = screen.width / 2;
  const cy = screen.height / 2;
  const distance = (id: string) => {
    const f = boxes[id] as Box;
    const x = (f.x + f.width / 2) * view.zoom + view.x;
    const y = (f.y + f.height / 2) * view.zoom + view.y;
    return Math.hypot(x - cx, y - cy);
  };
  const waiting = [...near]
    .filter((id) => !next.has(id) && boxes[id] !== undefined)
    .sort((a, b) => distance(a) - distance(b));
  for (const id of waiting) {
    if (loading >= loadingMax) {
      break;
    }
    next.add(id);
    loading += 1;
  }
  return next;
};
