/**
 * Curves that draw a rounded corner turned back into a corner point with its radius (ADR 0027):
 * what Flatten, an SVG or a pasted drawing baked in, made live again. Deterministic and only on
 * request; a curve is turned only when the corner draws within half a pixel of it, in the box's
 * pixels, and anything else is left as it was.
 */
import type { VectorNode, VectorPath } from "@ultrapaint/contracts/document";
import { sizeOf, viewBoxOf } from "./vector-draw.ts";
import {
  type Anchor,
  type Point,
  parsePath,
  pointOnSegment,
  type Subpath,
  writePath,
} from "./vector-path.ts";
import { roundCorners } from "./vector-shapes.ts";

/** A point of a vector: its path, and its index across that path's subpaths. */
export interface PathPoint {
  readonly path: number;
  readonly point: number;
}

export interface CornersTurned {
  readonly node: VectorNode;
  /** The corner points made, by their index in the new path data. */
  readonly points: readonly PathPoint[];
  readonly turned: number;
}

/** How far the drawing may move, in pixels, for a curve to be turned. */
const TOLERANCE = 0.5;
/** The most curve segments one corner is read from: an arc is a few cubics at most. */
const MOST_SEGMENTS = 8;
/** Points sampled along each curve to measure how far two drawings are apart. */
const STEPS = 16;
const TINY = 1e-6;

const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const length = (a: Point) => Math.hypot(a.x, a.y);

/** The first of these directions that has a length, as a unit; null when none has. */
const direction = (...candidates: (Point | null)[]): Point | null => {
  for (const d of candidates) {
    const l = d ? length(d) : 0;
    if (d && l > TINY) {
      return scale(d, 1 / l);
    }
  }
  return null;
};

const startTangent = (a: Anchor, b: Anchor) =>
  direction(
    a.out ? sub(a.out, a) : null,
    b.in ? sub(b.in, a) : null,
    sub(b, a)
  );

const endTangent = (a: Anchor, b: Anchor) =>
  direction(
    b.in ? sub(b, b.in) : null,
    a.out ? sub(b, a.out) : null,
    sub(b, a)
  );

const isCurve = (a: Anchor, b: Anchor) => Boolean(a.out || b.in);

/** A segment sampled as points, its two ends included; a straight one by its ends alone. */
const samples = (a: Anchor, b: Anchor): Point[] =>
  isCurve(a, b)
    ? Array.from({ length: STEPS + 1 }, (_, i) =>
        pointOnSegment(a, b, i / STEPS)
      )
    : [a, b];

const distanceToLine = (p: Point, a: Point, b: Point) => {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return length(sub(p, add(a, scale(ab, t))));
};

/** A subpath as drawn, a polyline of its segments' samples. */
const polylineOf = (s: Subpath): [Point, Point][] => {
  const n = s.anchors.length;
  const last = s.closed ? n : n - 1;
  const lines: [Point, Point][] = [];
  for (let i = 0; i < last; i += 1) {
    const points = samples(
      s.anchors[i] as Anchor,
      s.anchors[(i + 1) % n] as Anchor
    );
    for (let j = 0; j < points.length - 1; j += 1) {
      lines.push([points[j] as Point, points[j + 1] as Point]);
    }
  }
  return lines;
};

const farthestFrom = (
  points: readonly Point[],
  lines: readonly [Point, Point][]
) =>
  Math.max(
    0,
    ...points.map((p) =>
      Math.min(...lines.map(([a, b]) => distanceToLine(p, a, b)))
    )
  );

/** Whether two runs of points draw within the tolerance of each other, either way. */
const near = (a: readonly Point[], b: readonly Point[]) => {
  const linesOf = (points: readonly Point[]) =>
    points.slice(1).map((p, i) => [points[i] as Point, p] as [Point, Point]);
  return (
    farthestFrom(a, linesOf(b)) <= TOLERANCE &&
    farthestFrom(b, linesOf(a)) <= TOLERANCE
  );
};

/** One corner read from curves: segments `start` to `end` (anchor indexes, wrapping when closed). */
interface Piece {
  readonly corner: Point;
  readonly end: number;
  readonly radius: number;
  /** The anchor index each of its segments starts at. */
  readonly segments: readonly number[];
  readonly start: number;
}

/** The corner a radius draws at `corner` between these two directions, as its one curve. */
const cornerCurve = (
  corner: Point,
  d1: Point,
  d2: Point,
  radius: number,
  far: number
) => {
  const [s] = roundCorners(
    [
      {
        anchors: [
          sub(corner, scale(d1, far)),
          corner,
          add(corner, scale(d2, far)),
        ],
        closed: true,
      },
    ],
    (i) => (i === 1 ? radius : 0)
  );
  const anchors = s?.anchors ?? [];
  return anchors.length === 4
    ? samples(anchors[1] as Anchor, anchors[2] as Anchor)
    : null;
};

/**
 * The corner segments `segments` of a subpath draw, if they draw one: where the lines in and out
 * meet, and the radius that rounds it there as they do.
 */
const pieceOf = (
  s: Subpath,
  segments: readonly number[],
  straightIn: boolean,
  straightOut: boolean
): Piece | null => {
  const n = s.anchors.length;
  const at = (i: number) => s.anchors[((i % n) + n) % n] as Anchor;
  const start = segments[0] as number;
  const last = segments.at(-1) as number;
  const a = at(start);
  const b = at(last + 1);
  const d1 = straightIn
    ? direction(sub(a, at(start - 1)), startTangent(a, at(start + 1)))
    : startTangent(a, at(start + 1));
  const d2 = straightOut
    ? direction(sub(at(last + 2), b), endTangent(at(last), b))
    : endTangent(at(last), b);
  if (!(d1 && d2)) {
    return null;
  }
  const turn = cross(d1, d2);
  const theta = Math.acos(Math.max(-1, Math.min(1, -dot(d1, d2))));
  if (Math.abs(turn) < TINY || theta < 1e-3 || Math.PI - theta < 1e-3) {
    return null;
  }
  const along = cross(sub(b, a), d2) / turn;
  const corner = add(a, scale(d1, along));
  const back = dot(sub(b, corner), d2);
  if (along < -TOLERANCE || back < -TOLERANCE) {
    return null;
  }
  const reach = (length(sub(corner, a)) + length(sub(corner, b))) / 2;
  const radius = Math.round(reach * Math.tan(theta / 2) * 100) / 100;
  if (radius <= 0) {
    return null;
  }
  const curve = cornerCurve(corner, d1, d2, radius, reach * 4 + 10);
  const drawn = segments.flatMap((i, k) =>
    samples(at(i), at(i + 1)).slice(k === 0 ? 0 : 1)
  );
  return curve && near(curve, drawn)
    ? { corner, end: (last + 1) % n, radius, segments, start }
    : null;
};

/**
 * The run of curves that starts at segment `first`, from a straight segment in to a straight
 * segment out; null when `first` does not start one.
 */
const runFrom = (
  s: Subpath,
  first: number,
  curved: (i: number) => boolean
): number[] | null => {
  const n = s.anchors.length;
  const count = s.closed ? n : n - 1;
  const hasIn = s.closed || first > 0;
  if (!(curved(first) && hasIn && !curved(first - 1 + n))) {
    return null;
  }
  const run: number[] = [];
  for (let i = first; run.length < count && curved(i); i += 1) {
    run.push(i % n);
    if (!s.closed && i + 1 >= count) {
      break;
    }
  }
  const after = (run.at(-1) as number) + 1;
  const hasOut = s.closed ? run.length < count : after < count;
  return hasOut && !curved(after) ? run : null;
};

/**
 * The longest corner from each point of a run on, so an arc reads as one corner when it can and as
 * several meeting end to end when it cannot (a pill's half circle).
 */
const splitRun = (s: Subpath, run: readonly number[]): Piece[] => {
  const pieces: Piece[] = [];
  let from = 0;
  while (from < run.length) {
    let found: Piece | null = null;
    for (
      let to = Math.min(run.length, from + MOST_SEGMENTS);
      to > from && !found;
      to -= 1
    ) {
      found = pieceOf(s, run.slice(from, to), from === 0, to === run.length);
    }
    if (found) {
      pieces.push(found);
    }
    from += found ? found.segments.length : 1;
  }
  return pieces;
};

/** Each corner a subpath's curves draw between straight segments, or between other such corners. */
const piecesOf = (s: Subpath): Piece[] => {
  const n = s.anchors.length;
  if (n < 3) {
    return [];
  }
  const count = s.closed ? n : n - 1;
  const curved = (i: number) =>
    isCurve(s.anchors[i % n] as Anchor, s.anchors[(i + 1) % n] as Anchor);
  const pieces: Piece[] = [];
  for (let first = 0; first < count; first += 1) {
    const run = runFrom(s, first, curved);
    if (run) {
      pieces.push(...splitRun(s, run));
    }
  }
  return pieces;
};

interface Rebuilt {
  /** Each new anchor: in pixels and in the view box, with its own radius if it has one. */
  readonly anchors: { pixels: Anchor; radius?: number; view: Anchor }[];
  /** Where each piece's corner point is in the new anchors. */
  readonly cornerAt: Map<Piece, number>;
}

/** A subpath with these pieces each made one corner point, the anchors around them kept. */
const rebuild = (
  pixels: Subpath,
  view: Subpath,
  pieces: readonly Piece[],
  radiusOf: (i: number) => number | undefined,
  toView: (p: Point) => Point
): Rebuilt => {
  const n = pixels.anchors.length;
  const turned = new Set(pieces.flatMap((p) => p.segments));
  const exists = (i: number) => pixels.closed || (i >= 0 && i < n - 1);
  const isTurned = (i: number) => exists(i) && turned.has((i + n) % n);
  const keptCurve = (i: number) =>
    exists(i) &&
    !turned.has((i + n) % n) &&
    isCurve(
      pixels.anchors[(i + n) % n] as Anchor,
      pixels.anchors[(i + 1) % n] as Anchor
    );
  const startingAt = new Map(pieces.map((p) => [p.start, p]));
  const anchors: Rebuilt["anchors"] = [];
  const cornerAt = new Map<Piece, number>();
  const strip = (a: Anchor, i: number): Anchor => {
    const { in: _in, out: _out, ...point } = a;
    return {
      ...point,
      ...(a.in && !isTurned(i - 1) ? { in: a.in } : {}),
      ...(a.out && !isTurned(i) ? { out: a.out } : {}),
    };
  };
  for (let i = 0; i < n; i += 1) {
    const touched = isTurned(i - 1) || isTurned(i);
    if (!touched || keptCurve(i - 1) || keptCurve(i)) {
      const radius = radiusOf(i);
      anchors.push({
        pixels: strip(pixels.anchors[i] as Anchor, i),
        view: strip(view.anchors[i] as Anchor, i),
        ...(radius === undefined ? {} : { radius }),
      });
    }
    const piece = startingAt.get(i);
    if (piece) {
      cornerAt.set(piece, anchors.length);
      anchors.push({
        pixels: piece.corner,
        radius: piece.radius,
        view: toView(piece.corner),
      });
    }
  }
  return { anchors, cornerAt };
};

/**
 * The pieces that still draw within the tolerance once turned together: a corner's radius is
 * held to half of each segment beside it, which its neighbours' corners set.
 */
const settle = (
  pixels: Subpath,
  view: Subpath,
  candidates: readonly Piece[],
  radiusOf: (i: number) => number | undefined,
  fallback: number,
  toView: (p: Point) => Point
): { pieces: Piece[]; rebuilt: Rebuilt } => {
  const drawnBefore = polylineOf(
    roundCorners([pixels], (i) => radiusOf(i) ?? fallback)[0] as Subpath
  );
  let pieces = [...candidates];
  for (;;) {
    const rebuilt = rebuild(pixels, view, pieces, radiusOf, toView);
    const after: Subpath = {
      anchors: rebuilt.anchors.map((a) => a.pixels),
      closed: pixels.closed,
    };
    const drawnAfter = polylineOf(
      roundCorners(
        [after],
        (i) => rebuilt.anchors[i]?.radius ?? fallback
      )[0] as Subpath
    );
    const m = after.anchors.length;
    const holds = (piece: Piece) => {
      const at = rebuilt.cornerAt.get(piece) as number;
      const prev = after.anchors[(at - 1 + m) % m] as Anchor;
      const next = after.anchors[(at + 1) % m] as Anchor;
      const [s] = roundCorners(
        [{ anchors: [prev, piece.corner, next], closed: true }],
        (i) => (i === 1 ? piece.radius : 0)
      );
      const curve =
        s?.anchors.length === 4
          ? samples(s.anchors[1] as Anchor, s.anchors[2] as Anchor)
          : null;
      const drawn = piece.segments.flatMap((i) =>
        samples(
          pixels.anchors[i] as Anchor,
          pixels.anchors[(i + 1) % pixels.anchors.length] as Anchor
        )
      );
      return (
        m >= 3 &&
        curve !== null &&
        farthestFrom(curve, drawnBefore) <= TOLERANCE &&
        farthestFrom(drawn, drawnAfter) <= TOLERANCE
      );
    };
    const kept = pieces.filter(holds);
    if (kept.length === pieces.length) {
      return { pieces, rebuilt };
    }
    pieces = kept;
  }
};

/**
 * The vector with each corner its curves draw turned into a corner point and its radius: every
 * such corner, or those with any of `points` on their curve. Path data with nothing to turn is
 * kept as it is; a shape or a combined vector has no path data and is returned as it is.
 */
export const cornersFromCurves = (
  node: VectorNode,
  points?: readonly PathPoint[]
): CornersTurned => {
  if (node.shape || node.combine || !node.paths) {
    return { node, points: [], turned: 0 };
  }
  const box = viewBoxOf(node);
  const { width, height } = sizeOf(node);
  const sx = box.width === 0 ? 1 : width / box.width;
  const sy = box.height === 0 ? 1 : height / box.height;
  const toPixels = (p: Point) => ({
    x: (p.x - box.x) * sx,
    y: (p.y - box.y) * sy,
  });
  const toView = (p: Point) => ({ x: p.x / sx + box.x, y: p.y / sy + box.y });
  const fallback = typeof node.radius === "number" ? node.radius : 0;
  const made: PathPoint[] = [];
  let changed = false;
  const paths = node.paths.map((path, pathIndex): VectorPath => {
    let view: Subpath[];
    try {
      view = parsePath(path.d);
    } catch {
      // A path the parser refuses is drawn as nothing, so it has no curve to turn.
      return path;
    }
    const asked = points
      ? new Set(points.filter((p) => p.path === pathIndex).map((p) => p.point))
      : null;
    let offset = 0;
    let newOffset = 0;
    let turnedHere = 0;
    const corners: Record<string, number> = {};
    const subpaths = view.map((s) => {
      const pixels: Subpath = {
        anchors: s.anchors.map((a) => ({
          ...(a.in ? { in: toPixels(a.in) } : {}),
          ...(a.out ? { out: toPixels(a.out) } : {}),
          ...toPixels(a),
        })),
        closed: s.closed,
      };
      const base = offset;
      const radiusOf = (i: number) => path.corners?.[String(base + i)];
      const n = s.anchors.length;
      const candidates = piecesOf(pixels).filter(
        (p) =>
          !asked ||
          [p.start, ...p.segments.map((i) => (i + 1) % n)].some((i) =>
            asked.has(base + i)
          )
      );
      const { pieces, rebuilt } = settle(
        pixels,
        s,
        candidates,
        radiusOf,
        fallback,
        toView
      );
      offset += n;
      rebuilt.anchors.forEach((a, i) => {
        if (a.radius !== undefined) {
          corners[String(newOffset + i)] = a.radius;
        }
      });
      for (const piece of pieces) {
        made.push({
          path: pathIndex,
          point: newOffset + (rebuilt.cornerAt.get(piece) as number),
        });
      }
      newOffset += rebuilt.anchors.length;
      turnedHere += pieces.length;
      return { anchors: rebuilt.anchors.map((a) => a.view), closed: s.closed };
    });
    if (turnedHere === 0) {
      return path;
    }
    changed = true;
    const { corners: _old, ...rest } = path;
    return {
      ...rest,
      d: writePath(subpaths),
      ...(Object.keys(corners).length > 0 ? { corners } : {}),
    };
  });
  return changed
    ? { node: { ...node, paths }, points: made, turned: made.length }
    : { node, points: [], turned: 0 };
};
