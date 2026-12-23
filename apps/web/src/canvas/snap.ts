/**
 * Where something placed on the canvas lands: on the grid when it is shown, against the edges of
 * the frames around it when it is not. Pure, so the rules are tested without a canvas.
 */
import { GRID, onGrid } from "@ultrapaint/contracts/canvas-layout";
import type { FrameLayout } from "@ultrapaint/contracts/pages";

interface Point {
  x: number;
  y: number;
}

interface Box extends Point {
  height: number;
  width: number;
}

/** The corner a resize drags; the opposite one stays where it was. */
type Corner = "nw" | "ne" | "sw" | "se";

/** The least a box is sized to: the same for both sides, or each its own. */
export type Least =
  | number
  | { readonly height: number; readonly width: number };

/** The least of each side. */
export const leastSides = (least: Least) =>
  typeof least === "number" ? { height: least, width: least } : least;

/** The point on the grid nearest to `p`. */
export const snapPoint = (p: Point, grid = GRID): Point => ({
  x: onGrid(p.x, grid),
  y: onGrid(p.y, grid),
});

/**
 * One moving edge put on the grid, `fixed` being the edge that stays: a side never goes under
 * `min`, so a side too short for it is taken out to the next line beyond.
 */
const snapEdge = (moving: number, fixed: number, min: number, grid: number) => {
  const dir = moving < fixed ? -1 : 1;
  let edge = onGrid(moving, grid);
  while ((edge - fixed) * dir < min) {
    edge += dir * grid;
  }
  return edge;
};

/**
 * `box` as a resize from `corner` left it, its moving edges put on the grid; `from` is the box
 * before the resize. Keeping the ratio, the edge nearer a line of the grid snaps and the other
 * side follows the ratio.
 */
export const snapBox = (
  box: Box,
  from: Box,
  corner: Corner,
  least: Least,
  keepRatio: boolean,
  grid = GRID
): Box => {
  const min = leastSides(least);
  const west = corner.endsWith("w");
  const north = corner.startsWith("n");
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const x = west ? snapEdge(box.x, right, min.width, grid) : box.x;
  const y = north ? snapEdge(box.y, bottom, min.height, grid) : box.y;
  const width = west
    ? right - x
    : snapEdge(right, box.x, min.width, grid) - box.x;
  const height = north
    ? bottom - y
    : snapEdge(bottom, box.y, min.height, grid) - box.y;
  if (!keepRatio) {
    return { height, width, x, y };
  }
  const ratio = from.width / from.height;
  // Whichever side moved less to reach the grid decides, unless the other would then go under
  // its least; the other side is worked out from it.
  const nearer = Math.abs(width - box.width) <= Math.abs(height - box.height);
  const byWidth = nearer
    ? width / ratio >= min.height
    : height * ratio < min.width;
  const w = byWidth ? width : height * ratio;
  const h = byWidth ? width / ratio : height;
  return {
    height: h,
    width: w,
    x: west ? right - w : box.x,
    y: north ? bottom - h : box.y,
  };
};

type Axis = "x" | "y";

/**
 * The line a frame, or the box around the frames picked, snapped to (ADR 0024): the edge of the frames around it that it lined up with,
 * at `at` on `axis`, the axis it snapped along, the line running along the other.
 */
export interface SnapGuide {
  at: number;
  axis: Axis;
  /** Where the line starts on the other axis: it runs across what snapped and every frame on it. */
  from: number;
  /**
   * The space between what snapped and the nearest frame on the line, along it, its length rounded
   * to the pixel; null when they touch or overlap along it.
   */
  gap: { from: number; length: number; to: number } | null;
  /** The frame whose edge won the snap. */
  matched: Box;
  /** Where the line ends on the other axis. */
  to: number;
}

const sizeOn = (axis: Axis) => (axis === "x" ? "width" : "height");

const across = (axis: Axis): Axis => (axis === "x" ? "y" : "x");

const startOf = (b: Box, axis: Axis) => b[axis];

const endOf = (b: Box, axis: Axis) => b[axis] + b[sizeOn(axis)];

/** The space from one box to the other along an axis: none or less when they meet or overlap. */
const spaceBetween = (a: Box, b: Box, axis: Axis) =>
  Math.max(
    startOf(b, axis) - endOf(a, axis),
    startOf(a, axis) - endOf(b, axis)
  );

/** Where `f` lands on an axis, and the edge it lines up with there, when one is within reach. */
interface Match {
  /** How far it was from there. */
  away: number;
  lands: number;
  line: number;
  matched: Box;
}

/** A frame placed against the edges of others, and the lines it snapped to. */
export interface Snapped {
  frame: FrameLayout;
  guides: SnapGuide[];
}

/** A place an edge can land to share a line: `lands` is where what snaps goes, `line` the line. */
type Landing = readonly [lands: number, line: number];

/**
 * The line `at` snaps to along an axis: of those `landings` gives for each of `others` within
 * `threshold` of it, the nearest, a tie going to the frame nearest `f` along the other axis.
 */
const nearestLanding = (
  f: Box,
  at: number,
  others: readonly Box[],
  threshold: number,
  axis: Axis,
  landings: (start: number, end: number) => readonly Landing[]
): Match | null => {
  let best: Match | null = null;
  let bestBeside = 0;
  for (const o of others) {
    const beside = Math.max(0, spaceBetween(f, o, across(axis)));
    for (const [lands, line] of landings(startOf(o, axis), endOf(o, axis))) {
      const away = Math.abs(lands - at);
      const nearer =
        best === null ||
        away < best.away ||
        (away === best.away && beside < bestBeside);
      if (away < threshold && nearer) {
        best = { away, lands, line, matched: o };
        bestBeside = beside;
      }
    }
  }
  return best;
};

/** The edge `f` moved snaps to along an axis: either of its own on either of theirs. */
const nearestEdge = (
  f: FrameLayout,
  others: readonly Box[],
  threshold: number,
  axis: Axis
): Match | null => {
  const size = f[sizeOn(axis)];
  // Its start on their start or end, or its end on them.
  return nearestLanding(f, f[axis], others, threshold, axis, (s, e) => [
    [s, s],
    [e, e],
    [s - size, s],
    [e - size, e],
  ]);
};

/** The line for `placed` snapped to `match` along an axis, across every frame on it. */
const guideOf = (
  placed: Box,
  others: readonly Box[],
  axis: Axis,
  match: Match
): SnapGuide => {
  const cross = across(axis);
  const on = others.filter(
    (o) => startOf(o, axis) === match.line || endOf(o, axis) === match.line
  );
  const spanned: Box[] = [placed, ...on];
  const nearest = on.reduce((a, b) =>
    spaceBetween(placed, b, cross) < spaceBetween(placed, a, cross) ? b : a
  );
  const length = Math.round(spaceBetween(placed, nearest, cross));
  const before = endOf(nearest, cross) <= startOf(placed, cross);
  return {
    at: match.line,
    axis,
    from: Math.min(...spanned.map((b) => startOf(b, cross))),
    gap:
      length > 0
        ? {
            from: before ? endOf(nearest, cross) : endOf(placed, cross),
            length,
            to: before ? startOf(placed, cross) : startOf(nearest, cross),
          }
        : null,
    matched: match.matched,
    to: Math.max(...spanned.map((b) => endOf(b, cross))),
  };
};

/**
 * `f` moved against the frames around it: an edge within `threshold` of one of theirs lines up
 * with the nearest, and each axis it snaps on gives the line it snapped to.
 */
export const snapToEdges = (
  f: FrameLayout,
  others: readonly Box[],
  threshold: number
): Snapped => {
  const x = nearestEdge(f, others, threshold, "x");
  const y = nearestEdge(f, others, threshold, "y");
  const frame = { ...f, x: x?.lands ?? f.x, y: y?.lands ?? f.y };
  return {
    frame,
    guides: [
      ...(x ? [guideOf(frame, others, "x", x)] : []),
      ...(y ? [guideOf(frame, others, "y", y)] : []),
    ],
  };
};

/**
 * `box` as a resize from `corner` left it, against the frames around it: a moving edge within
 * `threshold` of one of theirs lines up with the nearest, unless that takes the box under its
 * least, and each gives the line it snapped to. Keeping the ratio of `from`, the box before the
 * resize, the edge nearer a line snaps and the other side follows the ratio.
 */
export const snapBoxToEdges = (
  box: Box,
  {
    corner,
    from,
    keepRatio,
    least,
  }: {
    readonly corner: Corner;
    readonly from: Box;
    readonly keepRatio: boolean;
    readonly least: Least;
  },
  others: readonly Box[],
  threshold: number
): { box: Box; guides: SnapGuide[] } => {
  const min = leastSides(least);
  const west = corner.endsWith("w");
  const north = corner.startsWith("n");
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const sized = (width: number, height: number): Box => ({
    height,
    width,
    x: west ? right - width : box.x,
    y: north ? bottom - height : box.y,
  });
  const ratio = from.width / from.height;
  /** The box with the line `at` its moving edge along an axis, or null when that is too small. */
  const reaching = (axis: Axis, at: number): Box | null => {
    let { height, width } = box;
    if (axis === "x") {
      width = west ? right - at : at - box.x;
      height = keepRatio ? width / ratio : height;
    } else {
      height = north ? bottom - at : at - box.y;
      width = keepRatio ? height * ratio : width;
    }
    return width >= min.width && height >= min.height
      ? sized(width, height)
      : null;
  };
  const match = (axis: Axis) => {
    const before = axis === "x" ? west : north;
    return nearestLanding(
      box,
      before ? startOf(box, axis) : endOf(box, axis),
      others,
      threshold,
      axis,
      (s, e) =>
        [s, e].flatMap((line) =>
          reaching(axis, line) ? [[line, line] as const] : []
        )
    );
  };
  let x = match("x");
  let y = match("y");
  if (keepRatio && x && y) {
    [x, y] = x.away <= y.away ? [x, null] : [null, y];
  }
  const wide = x ? reaching("x", x.line) : null;
  const tall = y ? reaching("y", y.line) : null;
  // Both sides snapped, each by its own line.
  const placed =
    wide && tall ? sized(wide.width, tall.height) : (wide ?? tall ?? box);
  return {
    box: placed,
    guides: [
      ...(x ? [guideOf(placed, others, "x", x)] : []),
      ...(y ? [guideOf(placed, others, "y", y)] : []),
    ],
  };
};

/** ⌘ on a Mac, Ctrl elsewhere, held through a drag: it lands where it is let go, off the grid. */
export const holdsFree = (e: { ctrlKey: boolean; metaKey: boolean }) =>
  e.metaKey || e.ctrlKey;
