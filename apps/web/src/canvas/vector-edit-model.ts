/**
 * A vector opened for its points (ADR 0027): its paths as points with their handles, in the
 * frame's coordinates through each layer's box, and what the tools of the edit do to them. A
 * combined vector opens every one of its shapes at once, each a layer placed where it is drawn.
 * Pure: the store and the canvas are in `vector-edit.ts`.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { VectorNode, VectorPath } from "@ultrapaint/contracts/document";
import {
  cornersFromCurves,
  type PathPoint,
} from "@ultrapaint/design-document/vector-corners";
import {
  enclosesPoint,
  pathsOfVector,
  sizeOf,
  viewBoxOf,
  writeViewBox,
} from "@ultrapaint/design-document/vector-draw";
import {
  type Anchor,
  type Box,
  type HandleMode,
  handleModeOf,
  moveHandle,
  nearestOnSegment,
  type Point,
  parsePath,
  pointOnSegment,
  type Subpath,
  segmentsOf,
  splitSegment,
  withHandleMode,
  writePath,
} from "@ultrapaint/design-document/vector-path";
import { isRoundable } from "@ultrapaint/design-document/vector-shapes";

/** A point with the radius of its corner, its own over the vector's. */
export interface EditPoint extends Anchor {
  readonly radius?: number | undefined;
}

export interface EditSubpath {
  readonly anchors: readonly EditPoint[];
  readonly closed: boolean;
}

export interface EditPath {
  readonly paint: Omit<VectorPath, "corners" | "d">;
  readonly subpaths: readonly EditSubpath[];
}

/** One vector's points: its paths in its view box, drawn into `box` of the frame. */
export interface EditLayer {
  readonly box: Box;
  readonly nodeId: string;
  readonly paths: readonly EditPath[];
  /** The vector's own radius, for each corner without one. */
  readonly radius?: number | undefined;
  readonly viewBox: Box;
}

/** Where a point is: its layer, path, subpath and place, as indices. */
export interface PointRef {
  readonly anchor: number;
  readonly layer: number;
  readonly path: number;
  readonly sub: number;
}

/** A point written as one string, to keep a selection of them in a set. */
export const keyOf = (r: PointRef) =>
  `${r.layer}.${r.path}.${r.sub}.${r.anchor}`;

export const refOf = (key: string): PointRef => {
  const [layer = 0, path = 0, sub = 0, anchor = 0] = key.split(".").map(Number);
  return { anchor, layer, path, sub };
};

const subpathsOf = (d: string): Subpath[] => {
  try {
    return parsePath(d);
  } catch {
    return [];
  }
};

/** A path's points, each with its own corner radius from `corners`. */
const editPathOf = (p: VectorPath): EditPath => {
  const { corners, d, ...paint } = p;
  let index = 0;
  const subpaths = subpathsOf(d).map((s) => {
    const anchors = s.anchors.map((a, i) => {
      const radius = corners?.[String(index + i)];
      return radius === undefined ? a : { ...a, radius };
    });
    index += s.anchors.length;
    return { anchors, closed: s.closed };
  });
  return { paint, subpaths };
};

/** A vector's own points, drawn into `box`: a shape's as the paths it draws. */
export const layerOf = (node: VectorNode, box: Box): EditLayer => {
  const plain = node.shape ? pathsOfVector(node, { bakeCorners: false }) : node;
  return {
    box,
    nodeId: node.id,
    paths: (plain.paths ?? []).map(editPathOf),
    ...(typeof node.radius === "number" && { radius: node.radius }),
    viewBox: viewBoxOf(plain),
  };
};

const num = (n: unknown, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? n : fallback;

/**
 * Every layer of a vector drawn into `rect`: its own, or each shape of a combined vector, placed
 * by its x, y, width and height in the combined one's view box.
 */
export const layersOf = (node: VectorNode, rect: Box): EditLayer[] => {
  if (!node.combine) {
    return [layerOf(node, rect)];
  }
  const vb = viewBoxOf(node);
  const sx = vb.width === 0 ? 1 : rect.width / vb.width;
  const sy = vb.height === 0 ? 1 : rect.height / vb.height;
  return (node.children ?? []).flatMap((child) => {
    if (child.type !== "vector" || child.hidden) {
      return [];
    }
    const own = sizeOf(child);
    return [
      layerOf(child, {
        height: own.height * sy,
        width: own.width * sx,
        x: rect.x + (num(child.x, 0) - vb.x) * sx,
        y: rect.y + (num(child.y, 0) - vb.y) * sy,
      }),
    ];
  });
};

/** What a layer's node is set to: its paths and view box, no longer a shape. */
export const writeLayer = (layer: EditLayer): Record<string, JsonValue> => ({
  paths: layer.paths.map((p) => {
    const corners: Record<string, number> = {};
    let index = 0;
    for (const s of p.subpaths) {
      s.anchors.forEach((a, i) => {
        if (a.radius !== undefined) {
          corners[String(index + i)] = a.radius;
        }
      });
      index += s.anchors.length;
    }
    const subpaths = p.subpaths.map((s) => ({
      anchors: s.anchors.map(({ radius: _radius, ...a }) => a),
      closed: s.closed,
    }));
    return {
      ...(p.paint as Record<string, JsonValue>),
      d: writePath(subpaths),
      ...(Object.keys(corners).length > 0 && { corners }),
    };
  }),
  shape: null,
  viewBox: writeViewBox(layer.viewBox),
});

const scaleOf = (layer: EditLayer) => ({
  x: layer.viewBox.width === 0 ? 1 : layer.box.width / layer.viewBox.width,
  y: layer.viewBox.height === 0 ? 1 : layer.box.height / layer.viewBox.height,
});

/** A point of the layer's view box, in the frame. */
export const toFrame = (layer: EditLayer, p: Point): Point => {
  const s = scaleOf(layer);
  return {
    x: layer.box.x + (p.x - layer.viewBox.x) * s.x,
    y: layer.box.y + (p.y - layer.viewBox.y) * s.y,
  };
};

/** A point of the frame, in the layer's view box. */
export const fromFrame = (layer: EditLayer, p: Point): Point => {
  const s = scaleOf(layer);
  return {
    x: layer.viewBox.x + (p.x - layer.box.x) / s.x,
    y: layer.viewBox.y + (p.y - layer.box.y) / s.y,
  };
};

/** A subpath of a layer in the frame's coordinates. */
export const subpathInFrame = (layer: EditLayer, s: EditSubpath): Subpath => ({
  anchors: s.anchors.map((a) => ({
    ...(a.in ? { in: toFrame(layer, a.in) } : {}),
    ...(a.out ? { out: toFrame(layer, a.out) } : {}),
    ...toFrame(layer, a),
  })),
  closed: s.closed,
});

/** Every point of the layers, with where it is. */
export const allPoints = (
  layers: readonly EditLayer[]
): { at: EditPoint; ref: PointRef }[] =>
  layers.flatMap((l, layer) =>
    l.paths.flatMap((p, path) =>
      p.subpaths.flatMap((s, sub) =>
        s.anchors.map((a, anchor) => ({
          at: a,
          ref: { anchor, layer, path, sub },
        }))
      )
    )
  );

export const pointAt = (
  layers: readonly EditLayer[],
  r: PointRef
): EditPoint | undefined =>
  layers[r.layer]?.paths[r.path]?.subpaths[r.sub]?.anchors[r.anchor];

/** The layers with one subpath changed by `f`. */
const withSubpath = (
  layers: readonly EditLayer[],
  r: { layer: number; path: number; sub: number },
  f: (s: EditSubpath) => EditSubpath | EditSubpath[]
): EditLayer[] =>
  layers.map((l, li) =>
    li === r.layer
      ? {
          ...l,
          paths: l.paths.map((p, pi) =>
            pi === r.path
              ? {
                  ...p,
                  subpaths: p.subpaths.flatMap((s, si) =>
                    si === r.sub ? f(s) : [s]
                  ),
                }
              : p
          ),
        }
      : l
  );

/** The layers with every point changed by `f`, given its key. */
const mapPoints = (
  layers: readonly EditLayer[],
  f: (a: EditPoint, key: string, layer: EditLayer) => EditPoint
): EditLayer[] =>
  layers.map((l, layer) => ({
    ...l,
    paths: l.paths.map((p, path) => ({
      ...p,
      subpaths: p.subpaths.map((s, sub) => ({
        ...s,
        anchors: s.anchors.map((a, anchor) =>
          f(a, keyOf({ anchor, layer, path, sub }), l)
        ),
      })),
    })),
  }));

const shift = (p: Point, dx: number, dy: number) => ({
  x: p.x + dx,
  y: p.y + dy,
});

/** A point moved in its view box, its handles with it. */
const shiftPoint = (a: EditPoint, dx: number, dy: number): EditPoint => ({
  ...a,
  ...shift(a, dx, dy),
  ...(a.in ? { in: shift(a.in, dx, dy) } : {}),
  ...(a.out ? { out: shift(a.out, dx, dy) } : {}),
});

/** The points of `keys` moved by `dx`, `dy` pixels of the frame, their handles with them. */
export const movePoints = (
  layers: readonly EditLayer[],
  keys: ReadonlySet<string>,
  dx: number,
  dy: number
): EditLayer[] =>
  mapPoints(layers, (a, key, layer) => {
    if (!keys.has(key)) {
      return a;
    }
    const s = scaleOf(layer);
    return shiftPoint(a, dx / s.x, dy / s.y);
  });

/**
 * A handle dragged to `to`, a point of the frame: its partner follows as the point's handles
 * already sit (mirrored, on one line), or stays where it is when `free`.
 */
export const dragHandle = (
  layers: readonly EditLayer[],
  r: PointRef,
  which: "in" | "out",
  to: Point,
  free = false
): EditLayer[] => {
  const layer = layers[r.layer];
  const a = pointAt(layers, r);
  if (!(layer && a)) {
    return [...layers];
  }
  const mode = free ? "free" : handleModeOf(a);
  const moved = moveHandle(a, which, fromFrame(layer, to), mode);
  return withSubpath(layers, r, (s) => ({
    ...s,
    anchors: s.anchors.map((p, i) =>
      i === r.anchor ? { ...moved, radius: a.radius } : p
    ),
  }));
};

const neighbours = (s: EditSubpath, i: number) => {
  const n = s.anchors.length;
  const prev = i > 0 || s.closed ? s.anchors[(i - 1 + n) % n] : undefined;
  const next = i < n - 1 || s.closed ? s.anchors[(i + 1) % n] : undefined;
  return { next, prev };
};

/**
 * A point given handles pulled out to `to`, a point of the frame, the other mirrored: the Bend
 * tool dragged from a point, or the Pen dragged after a press. `reversed` when the path runs
 * towards the point, as from the start of an open path.
 */
export const pullHandles = (
  layers: readonly EditLayer[],
  r: PointRef,
  to: Point,
  reversed = false
): EditLayer[] => {
  const layer = layers[r.layer];
  const a = pointAt(layers, r);
  if (!(layer && a)) {
    return [...layers];
  }
  const pulled = fromFrame(layer, to);
  const mirrored = { x: 2 * a.x - pulled.x, y: 2 * a.y - pulled.y };
  const handles = reversed
    ? { in: pulled, out: mirrored }
    : { in: mirrored, out: pulled };
  return withSubpath(layers, r, (s) => ({
    ...s,
    anchors: s.anchors.map((p, i) =>
      i === r.anchor ? { ...p, ...handles } : p
    ),
  }));
};

/** A corner made smooth, its handles along its neighbours; a smooth point made a corner. */
export const toggleSmooth = (
  layers: readonly EditLayer[],
  r: PointRef
): EditLayer[] =>
  withSubpath(layers, r, (s) => ({
    ...s,
    anchors: s.anchors.map((a, i) => {
      if (i !== r.anchor) {
        return a;
      }
      if (handleModeOf(a) !== "none") {
        return { radius: a.radius, x: a.x, y: a.y };
      }
      const { next, prev } = neighbours(s, i);
      return { ...withHandleMode(a, "mirror", prev, next), radius: a.radius };
    }),
  }));

/**
 * The handle mode of the points of `keys`: none takes their handles away, mirror and angle line
 * them up (a corner given handles along its neighbours), free leaves them as they are.
 */
export const setHandleMode = (
  layers: readonly EditLayer[],
  keys: ReadonlySet<string>,
  mode: HandleMode
): EditLayer[] =>
  layers.map((l, layer) => ({
    ...l,
    paths: l.paths.map((p, path) => ({
      ...p,
      subpaths: p.subpaths.map((s, sub) => ({
        ...s,
        anchors: s.anchors.map((a, anchor) => {
          if (!keys.has(keyOf({ anchor, layer, path, sub }))) {
            return a;
          }
          const { next, prev } = neighbours(s, anchor);
          const moded = withHandleMode(a, mode, prev, next);
          return a.radius === undefined
            ? moded
            : { ...moded, radius: a.radius };
        }),
      })),
    })),
  }));

/** A handle drawn in edit mode: its point, which of its two, where it ends in the frame. */
export interface ShownHandle {
  /** A neighbour's of a selected point, drawn faintly. */
  readonly faint: boolean;
  readonly from: Point;
  readonly ref: PointRef;
  readonly to: Point;
  readonly which: "in" | "out";
}

/**
 * The handles edit mode shows, in the frame: the selected points' both, then those of their
 * neighbours that lead into the segment between, faint.
 */
export const handlesShown = (
  layers: readonly EditLayer[],
  selected: ReadonlySet<string>
): ShownHandle[] => {
  const of = (ref: PointRef, which: "in" | "out", faint: boolean) => {
    const layer = layers[ref.layer];
    const a = pointAt(layers, ref);
    const h = a?.[which];
    return layer && a && h
      ? [{ faint, from: toFrame(layer, a), ref, to: toFrame(layer, h), which }]
      : [];
  };
  const refs = [...selected].map(refOf);
  const own = refs.flatMap((r) => [
    ...of(r, "in", false),
    ...of(r, "out", false),
  ]);
  const beside = refs.flatMap((r) => {
    const s = layers[r.layer]?.paths[r.path]?.subpaths[r.sub];
    const n = s?.anchors.length ?? 0;
    const around = (i: number) => ({ ...r, anchor: (i + n) % n });
    const prev = r.anchor > 0 || s?.closed ? around(r.anchor - 1) : null;
    const next = r.anchor < n - 1 || s?.closed ? around(r.anchor + 1) : null;
    return [
      ...(prev && !selected.has(keyOf(prev)) ? of(prev, "out", true) : []),
      ...(next && !selected.has(keyOf(next)) ? of(next, "in", true) : []),
    ];
  });
  const seen = new Set<string>();
  return [...own, ...beside].filter((h) => {
    const key = `${keyOf(h.ref)}.${h.which}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};

/**
 * The corner radius of the points of `keys` a radius rounds, so a point next to a curve keeps
 * none; null takes the vector's back.
 */
export const setRadius = (
  layers: readonly EditLayer[],
  keys: ReadonlySet<string>,
  radius: number | null
): EditLayer[] =>
  mapPoints(layers, (a, key) => {
    if (
      !keys.has(key) ||
      (radius !== null && !radiusRounds(layers, refOf(key)))
    ) {
      return a;
    }
    const { radius: _old, ...rest } = a;
    return radius === null ? rest : { ...rest, radius };
  });

/** The points of `keys` put at `x` or `y`, points of the frame, their handles with them. */
export const placePoints = (
  layers: readonly EditLayer[],
  keys: ReadonlySet<string>,
  at: { x?: number; y?: number }
): EditLayer[] =>
  mapPoints(layers, (a, key, layer) => {
    if (!keys.has(key)) {
      return a;
    }
    const now = toFrame(layer, a);
    const s = scaleOf(layer);
    return shiftPoint(
      a,
      ((at.x ?? now.x) - now.x) / s.x,
      ((at.y ?? now.y) - now.y) / s.y
    );
  });

/**
 * The points of `keys` taken out. The path closes over a point taken from its middle; a subpath
 * left with one point goes, and a path left with none.
 */
export const deletePoints = (
  layers: readonly EditLayer[],
  keys: ReadonlySet<string>
): EditLayer[] =>
  layers.map((l, layer) => ({
    ...l,
    paths: l.paths
      .map((p, path) => ({
        ...p,
        subpaths: p.subpaths
          .map((s, sub) => ({
            anchors: s.anchors.filter(
              (_, anchor) => !keys.has(keyOf({ anchor, layer, path, sub }))
            ),
            closed: s.closed,
          }))
          .filter((s) => s.anchors.length >= 2),
      }))
      .filter((p) => p.subpaths.length > 0),
  }));

/** A segment of a layer: its subpath and the index of the point it leaves. */
export interface SegmentHit {
  readonly distance: number;
  readonly layer: number;
  readonly path: number;
  readonly segment: number;
  readonly sub: number;
  readonly t: number;
}

/** The segment nearest `p`, a point of the frame, within `reach` pixels; null when none is. */
export const segmentAt = (
  layers: readonly EditLayer[],
  p: Point,
  reach: number
): SegmentHit | null => {
  const hits = layers.flatMap((l, layer) =>
    l.paths.flatMap((path, pi) =>
      path.subpaths.flatMap((s, sub) =>
        segmentsOf(subpathInFrame(l, s)).map(([a, b, segment]) => ({
          ...nearestOnSegment(a, b, p),
          layer,
          path: pi,
          segment,
          sub,
        }))
      )
    )
  );
  return hits.reduce<SegmentHit | null>(
    (best, hit) =>
      hit.distance <= reach && hit.distance < (best?.distance ?? reach + 1)
        ? hit
        : best,
    null
  );
};

const endsOf = (s: EditSubpath, segment: number) => ({
  a: segment,
  b: (segment + 1) % s.anchors.length,
});

/** A point put on the segment where it was hit; the new point's ref. */
export const addPoint = (
  layers: readonly EditLayer[],
  hit: SegmentHit
): { layers: EditLayer[]; point: PointRef } => {
  const out = withSubpath(layers, hit, (s) => {
    const { a, b } = endsOf(s, hit.segment);
    const [na, mid, nb] = splitSegment(
      s.anchors[a] as Anchor,
      s.anchors[b] as Anchor,
      hit.t
    );
    const anchors = [...s.anchors];
    anchors[a] = { ...na, radius: s.anchors[a]?.radius };
    anchors[b] = { ...nb, radius: s.anchors[b]?.radius };
    anchors.splice(a + 1, 0, mid);
    return { ...s, anchors };
  });
  return {
    layers: out,
    point: {
      anchor: hit.segment + 1,
      layer: hit.layer,
      path: hit.path,
      sub: hit.sub,
    },
  };
};

/**
 * The segment bent so it passes through `to`, a point of the frame, where it was grabbed: both
 * its handles moved by the same amount.
 */
export const bendSegment = (
  layers: readonly EditLayer[],
  hit: SegmentHit,
  to: Point
): EditLayer[] => {
  const layer = layers[hit.layer];
  if (!layer) {
    return [...layers];
  }
  const target = fromFrame(layer, to);
  const t = Math.min(0.95, Math.max(0.05, hit.t));
  return withSubpath(layers, hit, (s) => {
    const { a, b } = endsOf(s, hit.segment);
    const pa = s.anchors[a] as EditPoint;
    const pb = s.anchors[b] as EditPoint;
    const now = pointOnSegment(pa, pb, t);
    const k = 3 * t * (1 - t);
    const dx = (target.x - now.x) / k;
    const dy = (target.y - now.y) / k;
    const c1 = pa.out ?? pa;
    const c2 = pb.in ?? pb;
    const anchors = [...s.anchors];
    anchors[a] = { ...pa, out: { x: c1.x + dx, y: c1.y + dy } };
    anchors[b] = { ...pb, in: { x: c2.x + dx, y: c2.y + dy } };
    return { ...s, anchors };
  });
};

/**
 * The segment cut out: a closed subpath opens there, an open one comes apart in two, and a part
 * left with one point goes.
 */
export const cutSegment = (
  layers: readonly EditLayer[],
  hit: SegmentHit
): EditLayer[] =>
  withSubpath(layers, hit, (s) => {
    const { a, b } = endsOf(s, hit.segment);
    if (s.closed) {
      const anchors = [...s.anchors.slice(b), ...s.anchors.slice(0, b)];
      return [{ anchors: b === 0 ? s.anchors : anchors, closed: false }];
    }
    return [
      { anchors: s.anchors.slice(0, a + 1), closed: false },
      { anchors: s.anchors.slice(b), closed: false },
    ].filter((part) => part.anchors.length >= 2);
  });

/** Whether the point is an end of an open subpath, where the Pen goes on from. */
export const isOpenEnd = (layers: readonly EditLayer[], r: PointRef) => {
  const s = layers[r.layer]?.paths[r.path]?.subpaths[r.sub];
  return (
    s !== undefined &&
    !s.closed &&
    (r.anchor === 0 || r.anchor === s.anchors.length - 1)
  );
};

/**
 * The Pen in the edit going on from an open end to `p`, a point of the frame: a point put after
 * it, or the subpath closed when `p` is its other end. The ref of the point the Pen is now on.
 */
export const extendFrom = (
  layers: readonly EditLayer[],
  from: PointRef,
  to: Point | PointRef
): { layers: EditLayer[]; point: PointRef } => {
  const layer = layers[from.layer];
  const s = layer?.paths[from.path]?.subpaths[from.sub];
  if (!(layer && s)) {
    return { layers: [...layers], point: from };
  }
  const atStart = from.anchor === 0 && s.anchors.length > 1;
  if ("anchor" in to) {
    // Its other end: the subpath closes.
    const closes =
      to.layer === from.layer &&
      to.path === from.path &&
      to.sub === from.sub &&
      to.anchor !== from.anchor;
    return closes
      ? {
          layers: withSubpath(layers, from, (x) => ({ ...x, closed: true })),
          point: to,
        }
      : { layers: [...layers], point: from };
  }
  const point = fromFrame(layer, to);
  const out = withSubpath(layers, from, (x) => ({
    ...x,
    anchors: atStart ? [point, ...x.anchors] : [...x.anchors, point],
  }));
  return {
    layers: out,
    point: { ...from, anchor: atStart ? 0 : s.anchors.length },
  };
};

/** A new subpath of one point at `p`, a point of the frame, in the layer's first path. */
export const startSubpath = (
  layers: readonly EditLayer[],
  layerIndex: number,
  p: Point
): { layers: EditLayer[]; point: PointRef } => {
  const layer = layers[layerIndex];
  if (!layer) {
    return {
      layers: [...layers],
      point: { anchor: 0, layer: 0, path: 0, sub: 0 },
    };
  }
  const point = fromFrame(layer, p);
  const first = layer.paths[0] ?? { paint: {}, subpaths: [] };
  const paths = [
    {
      ...first,
      subpaths: [...first.subpaths, { anchors: [point], closed: false }],
    },
    ...layer.paths.slice(1),
  ];
  return {
    layers: layers.map((l, i) => (i === layerIndex ? { ...l, paths } : l)),
    point: {
      anchor: 0,
      layer: layerIndex,
      path: 0,
      sub: first.subpaths.length,
    },
  };
};

/** The points of the layers inside `rect`, a box of the frame. */
export const pointsInside = (layers: readonly EditLayer[], rect: Box) =>
  allPoints(layers)
    .filter(({ at, ref }) => {
      const layer = layers[ref.layer];
      if (!layer) {
        return false;
      }
      const p = toFrame(layer, at);
      return (
        p.x >= rect.x &&
        p.x <= rect.x + rect.width &&
        p.y >= rect.y &&
        p.y <= rect.y + rect.height
      );
    })
    .map(({ ref }) => keyOf(ref));

/** The topmost path with an outline around a point of the frame: where the paint bucket paints. */
export const pathAround = (layers: readonly EditLayer[], p: Point) => {
  for (let layer = layers.length - 1; layer >= 0; layer -= 1) {
    const l = layers[layer] as EditLayer;
    const at = fromFrame(l, p);
    for (let path = l.paths.length - 1; path >= 0; path -= 1) {
      if (enclosesPoint(l.paths[path]?.subpaths ?? [], at)) {
        return { layer, path };
      }
    }
  }
  return null;
};

/** A path's outlines replaced, as the paint bucket leaves them. */
export const setSubpaths = (
  layers: readonly EditLayer[],
  at: { layer: number; path: number },
  subpaths: readonly EditSubpath[]
): EditLayer[] =>
  layers.map((l, li) =>
    li === at.layer
      ? {
          ...l,
          paths: l.paths.map((p, pi) =>
            pi === at.path ? { ...p, subpaths } : p
          ),
        }
      : l
  );

/** A path's own fill set, as the paint bucket does; undefined gives it the vector's back. */
export const setPathFill = (
  layers: readonly EditLayer[],
  at: { layer: number; path: number },
  fill: string | undefined
): EditLayer[] =>
  layers.map((l, li) =>
    li === at.layer
      ? {
          ...l,
          paths: l.paths.map((p, pi) => {
            if (pi !== at.path) {
              return p;
            }
            const { fill: _old, ...paint } = p.paint;
            return {
              ...p,
              paint: fill === undefined ? paint : { ...paint, fill },
            };
          }),
        }
      : l
  );

/** Every path of the layers as SVG data in the frame's coordinates, to outline each. */
export const pathsInFrame = (layers: readonly EditLayer[]) =>
  layers.flatMap((l, layer) =>
    l.paths.map((p, path) => ({
      d: writePath(p.subpaths.map((s) => subpathInFrame(l, s))),
      fillRule: p.paint.fillRule ?? "nonzero",
      layer,
      path,
    }))
  );

const rounded = (n: number) => Math.round(n * 100) / 100;

/**
 * The selected points as an agent reads them (ADR 0027): for each, its vector, its path, its
 * index in the path counted across subpaths as `corners` counts it, and where it is in the view
 * box. Empty when none is selected.
 */
export const selectedPointsText = (
  layers: readonly EditLayer[],
  selected: ReadonlySet<string>
): string =>
  [...selected]
    .map(refOf)
    .sort(
      (a, b) =>
        a.layer - b.layer ||
        a.path - b.path ||
        a.sub - b.sub ||
        a.anchor - b.anchor
    )
    .flatMap((r) => {
      const layer = layers[r.layer];
      const at = pointAt(layers, r);
      if (!(layer && at)) {
        return [];
      }
      const before = (layer.paths[r.path]?.subpaths ?? [])
        .slice(0, r.sub)
        .reduce((n, s) => n + s.anchors.length, 0);
      const corner =
        at.radius === undefined ? "" : `, corner radius ${at.radius}`;
      return [
        `- #${layer.nodeId}, paths[${r.path}], point ${before + r.anchor} at (${rounded(at.x)}, ${rounded(at.y)})${corner}`,
      ];
    })
    .join("\n");

/** Whether a radius rounds the point: a corner between two straight segments, not an open end. */
export const radiusRounds = (layers: readonly EditLayer[], r: PointRef) => {
  const s = layers[r.layer]?.paths[r.path]?.subpaths[r.sub];
  return s !== undefined && isRoundable(s.anchors, r.anchor, s.closed);
};

/** The radius a point is drawn with: its own, else its vector's; 0 when a radius does not round it. */
export const cornerRadius = (layers: readonly EditLayer[], r: PointRef) =>
  radiusRounds(layers, r)
    ? (pointAt(layers, r)?.radius ?? layers[r.layer]?.radius ?? 0)
    : 0;

/** Every corner drawn rounded, as `keyOf` writes them. */
export const roundedCorners = (layers: readonly EditLayer[]): Set<string> =>
  new Set(
    allPoints(layers)
      .filter(({ ref }) => cornerRadius(layers, ref) > 0)
      .map(({ ref }) => keyOf(ref))
  );

/** How far apart two radii may be and still be the same one, in pixels. */
const SAME_RADIUS = 0.5;

/**
 * Every corner drawn with the radius of a selected rounded corner, within half a pixel; empty when
 * no selected point is a rounded corner.
 */
export const cornersWithRadius = (
  layers: readonly EditLayer[],
  selected: ReadonlySet<string>
): Set<string> => {
  const radii = [...selected]
    .map((k) => cornerRadius(layers, refOf(k)))
    .filter((r) => r > 0);
  return new Set(
    [...roundedCorners(layers)].filter((k) => {
      const r = cornerRadius(layers, refOf(k));
      return radii.some((own) => Math.abs(own - r) <= SAME_RADIUS);
    })
  );
};

/** Whether a radius rounds none of the selected points: each is next to a curve or an open end. */
export const isRadiusOff = (
  layers: readonly EditLayer[],
  selected: ReadonlySet<string>
) =>
  selected.size > 0 &&
  [...selected].every((k) => !radiusRounds(layers, refOf(k)));

/** A rounded corner's radius as the canvas labels it, its middle a point of the frame. */
export interface CornerLabel {
  readonly key: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

/** How far a label sits out from its corner, and how big it is, in pixels of the screen. */
const LABEL_OFFSET = 14;
const LABEL_HEIGHT = 16;
const LABEL_CHAR = 6.5;
const LABEL_PADDING = 10;

const labelWidth = (text: string) => text.length * LABEL_CHAR + LABEL_PADDING;

/**
 * A label for each rounded corner, out from the corner along the line that halves it, at `zoom`.
 * Where two would overlap, the one kept is a selected corner's, else the one met first.
 */
export const cornerLabels = (
  layers: readonly EditLayer[],
  selected: ReadonlySet<string>,
  zoom: number
): CornerLabel[] => {
  const corners = [...roundedCorners(layers)].sort(
    (a, b) => Number(selected.has(b)) - Number(selected.has(a))
  );
  const placed: CornerLabel[] = [];
  const overlaps = (a: CornerLabel, b: CornerLabel) =>
    Math.abs(a.x - b.x) * zoom <
      (labelWidth(a.text) + labelWidth(b.text)) / 2 &&
    Math.abs(a.y - b.y) * zoom < LABEL_HEIGHT;
  for (const key of corners) {
    const r = refOf(key);
    const layer = layers[r.layer];
    const s = layer?.paths[r.path]?.subpaths[r.sub];
    if (!(layer && s)) {
      continue;
    }
    const n = s.anchors.length;
    const at = toFrame(layer, s.anchors[r.anchor] as Point);
    const unit = (p: EditPoint) => {
      const q = toFrame(layer, p);
      const l = Math.hypot(q.x - at.x, q.y - at.y) || 1;
      return { x: (q.x - at.x) / l, y: (q.y - at.y) / l };
    };
    const u = unit(s.anchors[(r.anchor - 1 + n) % n] as EditPoint);
    const v = unit(s.anchors[(r.anchor + 1) % n] as EditPoint);
    const inward = { x: u.x + v.x, y: u.y + v.y };
    const l = Math.hypot(inward.x, inward.y) || 1;
    const label: CornerLabel = {
      key,
      text: String(rounded(cornerRadius(layers, r))),
      x: at.x - (inward.x / l) * (LABEL_OFFSET / zoom),
      y: at.y - (inward.y / l) * (LABEL_OFFSET / zoom),
    };
    if (!placed.some((p) => overlaps(p, label))) {
      placed.push(label);
    }
  }
  return placed;
};

/** A point's index across its path's subpaths, as path data counts it. */
const indexInPath = (layers: readonly EditLayer[], r: PointRef) =>
  (layers[r.layer]?.paths[r.path]?.subpaths ?? [])
    .slice(0, r.sub)
    .reduce((n, s) => n + s.anchors.length, 0) + r.anchor;

/** The point at an index across a path's subpaths. */
const refAt = (layer: EditLayer, li: number, p: PathPoint): PointRef => {
  let rest = p.point;
  const subpaths = layer.paths[p.path]?.subpaths ?? [];
  for (const [sub, s] of subpaths.entries()) {
    if (rest < s.anchors.length) {
      return { anchor: rest, layer: li, path: p.path, sub };
    }
    rest -= s.anchors.length;
  }
  return { anchor: 0, layer: li, path: p.path, sub: 0 };
};

/**
 * Each curve that draws a rounded corner within half a pixel turned into a corner point with its
 * radius: those with a selected point on them, or every one when no point is selected. The
 * corners made are what is selected after.
 */
export const turnIntoCorners = (
  layers: readonly EditLayer[],
  selected: ReadonlySet<string>
): { layers: EditLayer[]; selected: Set<string>; turned: number } => {
  const made = new Set<string>();
  let turned = 0;
  const next = layers.map((layer, li) => {
    const asked =
      selected.size === 0
        ? undefined
        : [...selected]
            .map(refOf)
            .filter((r) => r.layer === li)
            .map((r) => ({ path: r.path, point: indexInPath(layers, r) }));
    if (asked?.length === 0) {
      return layer;
    }
    const written = writeLayer(layer);
    const result = cornersFromCurves(
      {
        height: layer.box.height,
        id: layer.nodeId,
        paths: written.paths as unknown as VectorPath[],
        ...(layer.radius !== undefined && { radius: layer.radius }),
        type: "vector",
        viewBox: written.viewBox as string,
        width: layer.box.width,
      },
      asked
    );
    if (result.turned === 0) {
      return layer;
    }
    turned += result.turned;
    const after = {
      ...layerOf(result.node, layer.box),
      viewBox: layer.viewBox,
    };
    for (const p of result.points) {
      made.add(keyOf(refAt(after, li, p)));
    }
    return after;
  });
  return { layers: next, selected: made, turned };
};
