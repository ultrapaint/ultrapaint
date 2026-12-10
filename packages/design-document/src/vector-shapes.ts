/**
 * A vector's shapes as paths, and its corners rounded (ADR 0027). Both are drawn in the box's own
 * pixels, so a resized rectangle keeps its corners round and its proportions its own.
 */
import type { VectorShape } from "@ultrapaint/contracts/document";
import type { Anchor, Point, Subpath } from "./vector-path.ts";

/** How far a quarter circle's handles reach, over its radius. */
const KAPPA = 0.552_284_749_8;

/** A star's inner radius over its outer one when the shape gives none. */
export const STAR_RATIO = 0.382;

const ellipse = (w: number, h: number): Subpath => {
  const rx = w / 2;
  const ry = h / 2;
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  return {
    anchors: [
      { in: { x: w, y: ry - ky }, out: { x: w, y: ry + ky }, x: w, y: ry },
      { in: { x: rx + kx, y: h }, out: { x: rx - kx, y: h }, x: rx, y: h },
      { in: { x: 0, y: ry + ky }, out: { x: 0, y: ry - ky }, x: 0, y: ry },
      { in: { x: rx - kx, y: 0 }, out: { x: rx + kx, y: 0 }, x: rx, y: 0 },
    ],
    closed: true,
  };
};

/** Points around the box's ellipse, the first at the top. */
const around = (w: number, h: number, radii: readonly number[]): Subpath => ({
  anchors: radii.map((r, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / radii.length;
    return {
      x: w / 2 + (w / 2) * r * Math.cos(angle),
      y: h / 2 + (h / 2) * r * Math.sin(angle),
    };
  }),
  closed: true,
});

/** A shape as the paths it draws in a box of this size. */
export const shapePath = (
  shape: VectorShape,
  w: number,
  h: number
): Subpath => {
  switch (shape.kind) {
    case "ellipse":
      return ellipse(w, h);
    case "line":
      return {
        anchors: [
          { x: 0, y: 0 },
          { x: w, y: h },
        ],
        closed: false,
      };
    case "polygon":
      return around(
        w,
        h,
        Array.from({ length: shape.sides ?? 3 }, () => 1)
      );
    case "star": {
      const inner = shape.ratio ?? STAR_RATIO;
      return around(
        w,
        h,
        Array.from({ length: (shape.points ?? 5) * 2 }, (_, i) =>
          i % 2 === 0 ? 1 : inner
        )
      );
    }
    default:
      return {
        anchors: [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
        closed: true,
      };
  }
};

const length = (p: Point) => Math.hypot(p.x, p.y);

/**
 * Whether a radius rounds point `i` of a subpath: a corner between two straight segments, not an
 * open end, in a subpath of three points or more. Any other point is drawn as it is.
 */
export const isRoundable = (
  anchors: readonly Pick<Anchor, "in" | "out">[],
  i: number,
  closed: boolean
): boolean => {
  const n = anchors.length;
  const a = anchors[i];
  const prev = anchors[(i - 1 + n) % n];
  const next = anchors[(i + 1) % n];
  if (!(a && prev && next) || n < 3 || (!closed && (i === 0 || i === n - 1))) {
    return false;
  }
  return !(a.in || a.out || prev.out || next.in);
};

/**
 * The subpaths with each sharp corner between two straight segments rounded by the radius
 * `radiusOf` gives its point (by its index across the subpaths), at most what half of the shorter
 * segment leaves room for. A point with a handle, and an open path's ends, keep their shape.
 */
export const roundCorners = (
  subpaths: readonly Subpath[],
  radiusOf: (index: number) => number
): Subpath[] => {
  let index = 0;
  return subpaths.map((s) => {
    const n = s.anchors.length;
    const out: Anchor[] = [];
    s.anchors.forEach((a, i) => {
      const r = radiusOf(index + i);
      const prev = s.anchors[(i - 1 + n) % n] as Anchor;
      const next = s.anchors[(i + 1) % n] as Anchor;
      if (r <= 0 || !isRoundable(s.anchors, i, s.closed)) {
        out.push(a);
        return;
      }
      const toPrev = { x: prev.x - a.x, y: prev.y - a.y };
      const toNext = { x: next.x - a.x, y: next.y - a.y };
      const lp = length(toPrev);
      const ln = length(toNext);
      if (lp < 1e-9 || ln < 1e-9) {
        out.push(a);
        return;
      }
      const u = { x: toPrev.x / lp, y: toPrev.y / lp };
      const v = { x: toNext.x / ln, y: toNext.y / ln };
      const theta = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
      if (theta < 1e-3 || Math.PI - theta < 1e-3) {
        out.push(a);
        return;
      }
      const reach = Math.min(r / Math.tan(theta / 2), lp / 2, ln / 2);
      const radius = reach * Math.tan(theta / 2);
      const handle = (4 / 3) * Math.tan((Math.PI - theta) / 4) * radius;
      const t1 = { x: a.x + u.x * reach, y: a.y + u.y * reach };
      const t2 = { x: a.x + v.x * reach, y: a.y + v.y * reach };
      out.push(
        { out: { x: t1.x - u.x * handle, y: t1.y - u.y * handle }, ...t1 },
        { in: { x: t2.x - v.x * handle, y: t2.y - v.y * handle }, ...t2 }
      );
    });
    index += n;
    return { anchors: out, closed: s.closed };
  });
};
