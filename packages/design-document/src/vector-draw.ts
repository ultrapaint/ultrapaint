/**
 * What a vector draws (ADR 0027): its paths, a shape's or a combined vector's result, in the box's
 * own pixels when its size is a number, rounded at its corners, each with its paint. The editor's
 * canvas, the code a design gives and an SVG copied out all draw from this.
 */
import type {
  CombineOperation,
  DesignNode,
  FillRule as Rule,
  VectorNode,
} from "@ultrapaint/contracts/document";
import {
  FillRule,
  PathBoolean,
  PathBooleanOperation,
  pathFromPathData,
  pathToPathData,
} from "path-bool";
import {
  type Box,
  boundsOf,
  mapPath,
  type Point,
  parsePath,
  pointOnSegment,
  type Subpath,
  segmentsOf,
  writePath,
} from "./vector-path.ts";
import { roundCorners, shapePath } from "./vector-shapes.ts";

/** One path as drawn: its data and its paint, the vector's where it has none of its own. */
export interface DrawnPath {
  readonly d: string;
  readonly fill: string | undefined;
  readonly fillRule: Rule | undefined;
  readonly stroke: string | undefined;
  readonly strokeWidth: number | undefined;
}

export interface Drawing {
  /**
   * Whether the drawing is in the box's pixels. When the box's size is not a number, the drawing
   * is in the view box's space, stretched to the box, its strokes kept at their weight.
   */
  readonly inPixels: boolean;
  readonly paths: readonly DrawnPath[];
  readonly viewBox: Box;
}

const LIST_SEPARATOR = /[\s,]+/;

/** The view box written `"x y width height"`, or null when it does not read. */
export const parseViewBox = (viewBox: string | undefined): Box | null => {
  const parts = viewBox?.trim().split(LIST_SEPARATOR).map(Number) ?? [];
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [x, y, width, height] = parts as [number, number, number, number];
  return { height, width, x, y };
};

export const writeViewBox = (box: Box) =>
  [box.x, box.y, box.width, box.height]
    .map((n) => Math.round(n * 1000) / 1000)
    .join(" ");

/** Shapes are drawn in a box of this size when theirs is not a number. */
const SHAPE_SPACE = 100;

const numeric = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);

/** A vector's own space: its view box, its size from 0, or what its paths fill. */
export const viewBoxOf = (node: VectorNode): Box => {
  const own = parseViewBox(node.viewBox);
  if (own) {
    return own;
  }
  if (numeric(node.width) && numeric(node.height)) {
    return { height: node.height, width: node.width, x: 0, y: 0 };
  }
  if (node.shape || node.combine) {
    return { height: SHAPE_SPACE, width: SHAPE_SPACE, x: 0, y: 0 };
  }
  const bounds = boundsOf((node.paths ?? []).flatMap((p) => safeParse(p.d)));
  return bounds ?? { height: SHAPE_SPACE, width: SHAPE_SPACE, x: 0, y: 0 };
};

/** Path data that does not read draws nothing here: operations refuse it before it is saved. */
const safeParse = (d: string): Subpath[] => {
  try {
    return parsePath(d);
  } catch {
    return [];
  }
};

/** The size a vector is drawn at: its own when a number, else its view box's. */
export const sizeOf = (node: VectorNode): { height: number; width: number } => {
  const box = viewBoxOf(node);
  return {
    height: numeric(node.height) ? node.height : box.height,
    width: numeric(node.width) ? node.width : box.width,
  };
};

/** From the view box's space into a box of this size from 0. */
const scaleFrom = (box: Box, width: number, height: number) => {
  const sx = box.width === 0 ? 1 : width / box.width;
  const sy = box.height === 0 ? 1 : height / box.height;
  return (p: { x: number; y: number }) => ({
    x: (p.x - box.x) * sx,
    y: (p.y - box.y) * sy,
  });
};

interface Shape {
  readonly fillRule: Rule | undefined;
  readonly paint: {
    readonly fill?: string | undefined;
    readonly stroke?: string | undefined;
    readonly strokeWidth?: number | undefined;
  };
  readonly subpaths: Subpath[];
}

const asVector = (node: DesignNode): VectorNode | null =>
  node.type === "vector" ? node : null;

const OPERATIONS: Record<CombineOperation, PathBooleanOperation> = {
  exclude: PathBooleanOperation.Exclusion,
  intersect: PathBooleanOperation.Intersection,
  subtract: PathBooleanOperation.Difference,
  union: PathBooleanOperation.Union,
};

const toBool = (subpaths: readonly Subpath[]) =>
  pathFromPathData(writePath(subpaths) || "M0 0Z");

const fromBool = (
  paths: readonly ReturnType<typeof pathFromPathData>[]
): Subpath[] =>
  paths.flatMap((p) =>
    p.length > 0 ? safeParse(pathToPathData(p)).map(closedRegion) : []
  );

const SAME_POINT = 1e-6;

/**
 * A combination's outline closed, as every region is: its last point, back where it started, made
 * the first again, so a stroke joins there rather than ending in two caps.
 */
const closedRegion = (s: Subpath): Subpath => {
  if (s.closed) {
    return s;
  }
  const [first] = s.anchors;
  const last = s.anchors.at(-1);
  const back =
    first !== undefined &&
    last !== undefined &&
    s.anchors.length > 2 &&
    Math.abs(first.x - last.x) < SAME_POINT &&
    Math.abs(first.y - last.y) < SAME_POINT;
  if (!back) {
    return { ...s, closed: true };
  }
  return {
    anchors: [{ ...first, in: last.in }, ...s.anchors.slice(1, -1)],
    closed: true,
  };
};

/** An operand as one outline: its paths made one by their fill rules. */
const outlineOf = (shapes: readonly Shape[]): Subpath[] => {
  const filled = shapes.filter((s) => s.subpaths.length > 0);
  if (filled.length === 1 && (filled[0]?.fillRule ?? "nonzero") === "nonzero") {
    return filled[0]?.subpaths ?? [];
  }
  if (filled.length === 0) {
    return [];
  }
  return fromBool(
    new PathBoolean(
      filled.map((s) => ({
        fillRule:
          s.fillRule === "evenodd" ? FillRule.EvenOdd : FillRule.NonZero,
        path: toBool(s.subpaths),
      }))
    ).get(PathBooleanOperation.Union)
  );
};

/** Two outlines combined; the first minus the second when subtracting. */
const combineTwo = (
  a: Subpath[],
  b: Subpath[],
  operation: CombineOperation
): Subpath[] => {
  if (a.length === 0 || b.length === 0) {
    if (operation === "intersect") {
      return [];
    }
    return operation === "subtract" || a.length > 0 ? a : b;
  }
  return fromBool(
    new PathBoolean([
      { fillRule: FillRule.NonZero, path: toBool(a) },
      { fillRule: FillRule.NonZero, path: toBool(b) },
    ]).get(OPERATIONS[operation])
  );
};

/** How many combinations are kept, by what they combined. */
const KEPT_COMBINATIONS = 64;
const keptCombinations = new Map<string, Subpath[]>();

/**
 * Two outlines combined, as `combineTwo`, kept by the path data the boolean engine is given: a
 * combined vector drawn again the same (each frame of a drag, a resize) is not combined again.
 */
const combineKept = (
  a: Subpath[],
  b: Subpath[],
  operation: CombineOperation
): Subpath[] => {
  const key = `${operation}\n${writePath(a)}\n${writePath(b)}`;
  const kept = keptCombinations.get(key);
  if (kept) {
    keptCombinations.delete(key);
    keptCombinations.set(key, kept);
    return kept;
  }
  const made = combineTwo(a, b, operation);
  keptCombinations.set(key, made);
  const [oldest] = keptCombinations.keys();
  if (keptCombinations.size > KEPT_COMBINATIONS && oldest !== undefined) {
    keptCombinations.delete(oldest);
  }
  return made;
};

/** Each point's radius by its index: its path's own, else the vector's. */
const radiiOf =
  (node: VectorNode, corners: Readonly<Record<string, number>> | undefined) =>
  (index: number) =>
    corners?.[String(index)] ?? (numeric(node.radius) ? node.radius : 0);

/** A combined vector's shapes, each with its box from the view box into a box of this size from 0. */
const operandsIn = (node: VectorNode, width: number, height: number) => {
  const map = scaleFrom(viewBoxOf(node), width, height);
  return (node.children ?? []).flatMap((child) => {
    const vector = asVector(child);
    if (!vector || vector.hidden) {
      return [];
    }
    const own = sizeOf(vector);
    const topLeft = map({ x: vector.x ?? 0, y: vector.y ?? 0 });
    const bottomRight = map({
      x: (vector.x ?? 0) + own.width,
      y: (vector.y ?? 0) + own.height,
    });
    const box: Box = {
      height: bottomRight.y - topLeft.y,
      width: bottomRight.x - topLeft.x,
      x: topLeft.x,
      y: topLeft.y,
    };
    return [{ box, vector }];
  });
};

/**
 * What a vector draws in a box of `width` by `height` from 0, each path with its paint. Rounded at
 * its corners when `round` is set.
 */
const shapesOf = (
  node: VectorNode,
  width: number,
  height: number,
  round: boolean
): Shape[] => {
  const rounded = (subpaths: Subpath[], corners?: Record<string, number>) =>
    round ? roundCorners(subpaths, radiiOf(node, corners)) : subpaths;
  if (node.combine) {
    // Combined in the view box's units, each shape in its own pixels, then scaled to the box: a
    // resize draws the kept combination again.
    const view = viewBoxOf(node);
    const operands = operandsIn(node, view.width, view.height).map(
      ({ box, vector }) =>
        mapPath(
          outlineOf(shapesOf(vector, box.width, box.height, true)),
          (p) => ({ x: p.x + box.x, y: p.y + box.y })
        )
    );
    const [first = [], ...rest] = operands;
    const result = rest.reduce(
      (acc, next) => combineKept(acc, next, node.combine as CombineOperation),
      first
    );
    const toBox = scaleFrom(
      { height: view.height, width: view.width, x: 0, y: 0 },
      width,
      height
    );
    return [
      {
        fillRule: "evenodd",
        paint: {},
        subpaths: rounded(mapPath(result, toBox)),
      },
    ];
  }
  if (node.shape) {
    return [
      {
        fillRule: undefined,
        paint: {},
        subpaths: rounded([shapePath(node.shape, width, height)]),
      },
    ];
  }
  const map = scaleFrom(viewBoxOf(node), width, height);
  return (node.paths ?? []).map((p) => ({
    fillRule: p.fillRule,
    paint: { fill: p.fill, stroke: p.stroke, strokeWidth: p.strokeWidth },
    subpaths: rounded(
      mapPath(safeParse(p.d), map),
      p.corners as Record<string, number> | undefined
    ),
  }));
};

/** The box a vector is drawn in: its own pixels when its size is a number, else its view box. */
const drawnBox = (node: VectorNode) => {
  const inPixels = numeric(node.width) && numeric(node.height);
  const box = inPixels
    ? { height: node.height as number, width: node.width as number, x: 0, y: 0 }
    : viewBoxOf(node);
  return { box, inPixels };
};

/**
 * Where a combined vector's shapes are, in its drawing's coordinates, so the canvas finds and
 * measures each though only their result is drawn.
 */
export const operandBoxes = (
  node: VectorNode
): { readonly box: Box; readonly id: string }[] => {
  if (!node.combine) {
    return [];
  }
  const { box } = drawnBox(node);
  return operandsIn(node, box.width, box.height).map((o) => ({
    box: { ...o.box, x: o.box.x + box.x, y: o.box.y + box.y },
    id: o.vector.id,
  }));
};

/** What a vector draws, with its paint, in its box's pixels when its size is a number. */
export const drawVector = (node: VectorNode): Drawing => {
  const { box, inPixels } = drawnBox(node);
  const shapes = shapesOf(node, box.width, box.height, true);
  const offset = (s: Subpath[]) =>
    inPixels ? s : mapPath(s, (p) => ({ x: p.x + box.x, y: p.y + box.y }));
  return {
    inPixels,
    paths: shapes.map((s) => ({
      d: writePath(offset(s.subpaths)),
      fill: s.paint.fill ?? node.fill,
      fillRule: s.fillRule,
      stroke: s.paint.stroke ?? node.stroke,
      strokeWidth: s.paint.strokeWidth ?? node.strokeWidth,
    })),
    viewBox: box,
  };
};

/** Whether a node is a vector that draws something other than its own paths: combined, a shape, rounded. */
export const flattens = (node: DesignNode) =>
  node.type === "vector" &&
  (node.combine !== undefined ||
    node.shape !== undefined ||
    (node.radius !== undefined && node.radius !== 0) ||
    (node.paths ?? []).some((p) => p.corners !== undefined));

/**
 * The vector as plain paths in a view box of its size from 0: a shape's, or a combined vector's
 * result. With `bakeCorners`, its corners are baked in and its radii dropped (flatten); without,
 * they stay as they are (a shape opened for its points).
 */
export const pathsOfVector = (
  node: VectorNode,
  { bakeCorners }: { bakeCorners: boolean }
): VectorNode => {
  const { width, height } = sizeOf(node);
  const shapes = shapesOf(node, width, height, bakeCorners);
  const {
    children: _children,
    combine: _combine,
    shape: _shape,
    ...rest
  } = node;
  return {
    ...rest,
    ...(bakeCorners ? { radius: undefined } : {}),
    paths: shapes
      .filter((s) => s.subpaths.length > 0)
      .map((s) => ({
        d: writePath(s.subpaths),
        ...(s.fillRule ? { fillRule: s.fillRule } : {}),
        ...(s.paint.fill ? { fill: s.paint.fill } : {}),
        ...(s.paint.stroke ? { stroke: s.paint.stroke } : {}),
        ...(s.paint.strokeWidth === undefined
          ? {}
          : { strokeWidth: s.paint.strokeWidth }),
      })),
    viewBox: writeViewBox({ height, width, x: 0, y: 0 }),
  };
};

/** Every path data of the vector that does not read, with why: what an operation refuses. */
export const unreadablePaths = (node: VectorNode): string[] =>
  (node.paths ?? []).flatMap((p, i) => {
    try {
      parsePath(p.d);
      return [];
    } catch (e) {
      return [`path ${i}: ${(e as Error).message}`];
    }
  });

/** Points along each curve when a subpath is read as a polygon, to tell what is inside it. */
const STEPS_PER_SEGMENT = 16;

/** How many times a subpath, closed, winds around `p`. */
const windingAt = (s: Subpath, p: Point): number => {
  const ring = segmentsOf({ ...s, closed: true }).flatMap(([a, b]) =>
    a.out || b.in
      ? Array.from({ length: STEPS_PER_SEGMENT }, (_, i) =>
          pointOnSegment(a, b, i / STEPS_PER_SEGMENT)
        )
      : [a]
  );
  let winding = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length] as Point;
    const side = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
    if (a.y <= p.y && b.y > p.y && side > 0) {
      winding += 1;
    } else if (a.y > p.y && b.y <= p.y && side < 0) {
      winding -= 1;
    }
  });
  return winding;
};

/** Whether `p` is inside any subpath of a path, filled or not: a region the paint bucket can paint. */
export const enclosesPoint = (subpaths: readonly Subpath[], p: Point) =>
  subpaths.some((s) => windingAt(s, p) !== 0);

/** Whether a path's fill, by its rule, covers `p`. */
export const fillsPoint = (
  subpaths: readonly Subpath[],
  rule: Rule,
  p: Point
) => {
  const winding = subpaths.reduce((n, s) => n + windingAt(s, p), 0);
  return rule === "evenodd" ? winding % 2 !== 0 : winding !== 0;
};

/**
 * The paint bucket on a path (ADR 0027): the region its outlines close around `p`, inside every
 * subpath around it and outside the others, filled when it is empty and emptied when it is
 * filled. Its outlines become those of what is filled; null when no subpath is around `p`.
 */
export const paintRegion = (
  subpaths: readonly Subpath[],
  rule: Rule,
  p: Point
): { filled: boolean; subpaths: Subpath[] } | null => {
  const around = subpaths.filter((s) => windingAt(s, p) !== 0);
  if (around.length === 0) {
    return null;
  }
  const own = (s: Subpath) =>
    outlineOf([
      { fillRule: "nonzero", paint: {}, subpaths: [{ ...s, closed: true }] },
    ]);
  const outside = subpaths.filter((s) => !around.includes(s));
  let region = own(around[0] as Subpath);
  for (const s of around.slice(1)) {
    region = combineTwo(region, own(s), "intersect");
  }
  for (const s of outside) {
    region = combineTwo(region, own(s), "subtract");
  }
  const area = outlineOf([
    { fillRule: rule, paint: {}, subpaths: [...subpaths] },
  ]);
  const filled = !fillsPoint(subpaths, rule, p);
  return {
    filled,
    subpaths: combineTwo(area, region, filled ? "union" : "subtract"),
  };
};
