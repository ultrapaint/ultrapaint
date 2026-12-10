/**
 * A vector's path data as anchors (ADR 0027): SVG path data read into subpaths of anchors with
 * their handles, and written back. Lines, cubic curves, quadratic curves (raised to cubics) and arcs
 * (drawn as cubics) are read; what is written is `M`, `L`, `C` and `Z`, absolute.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * A point of a path: where it is, and its handles, where they are (absolute, not from the point).
 * A point with neither handle is a corner.
 */
export interface Anchor {
  /** The handle of the segment that comes into it. */
  readonly in?: Point | undefined;
  /** The handle of the segment that leaves it. */
  readonly out?: Point | undefined;
  readonly x: number;
  readonly y: number;
}

/** One `M` and what follows it: its anchors in order, closed back to the first or open. */
export interface Subpath {
  readonly anchors: readonly Anchor[];
  readonly closed: boolean;
}

/** How a point's two handles move together, read from where they are. */
export type HandleMode = "none" | "mirror" | "angle" | "free";

export class PathDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PathDataError";
  }
}

const COMMAND = /[MmLlHhVvCcSsQqTtAaZz]/;
const MOVE = /[Mm]/;
const SEPARATOR = /[\s,]/;
const NUMBER_START = /[\d.+-]/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
const PARAMS: Record<string, number> = {
  a: 7,
  c: 6,
  h: 1,
  l: 2,
  m: 2,
  q: 4,
  s: 4,
  t: 2,
  v: 1,
  z: 0,
};

interface Reader {
  at: number;
  readonly d: string;
}

const skipSeparators = (r: Reader) => {
  while (r.at < r.d.length && SEPARATOR.test(r.d[r.at] ?? "")) {
    r.at += 1;
  }
};

const readNumber = (r: Reader, command: string): number => {
  skipSeparators(r);
  const token = r.d.slice(r.at).match(NUMBER)?.[0];
  if (token === undefined) {
    throw new PathDataError(
      `expected a number after "${command}" at character ${r.at + 1}`
    );
  }
  r.at += token.length;
  return Number(token);
};

/** An arc's flag is one digit, which may be written with no separator after it. */
const readFlag = (r: Reader, command: string): boolean => {
  skipSeparators(r);
  const c = r.d[r.at];
  if (c !== "0" && c !== "1") {
    throw new PathDataError(
      `expected an arc flag (0 or 1) after "${command}" at character ${r.at + 1}`
    );
  }
  r.at += 1;
  return c === "1";
};

const startsNumber = (r: Reader) => {
  skipSeparators(r);
  return r.at < r.d.length && NUMBER_START.test(r.d[r.at] ?? "");
};

type Raw =
  | { readonly kind: "M" | "L"; readonly p: Point }
  | {
      readonly kind: "C";
      readonly c1: Point;
      readonly c2: Point;
      readonly p: Point;
    }
  | { readonly kind: "Z" };

const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

/** An SVG arc, from its endpoints, as cubics (SVG 1.1, F.6.5). */
const arcToCubics = (
  from: Point,
  rxIn: number,
  ryIn: number,
  angle: number,
  large: boolean,
  sweep: boolean,
  to: Point
): Raw[] => {
  if (from.x === to.x && from.y === to.y) {
    return [];
  }
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) {
    return [{ kind: "L", p: to }];
  }
  const phi = (angle * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cx1 = (coef * rx * y1) / ry;
  const cy1 = (-coef * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (from.x + to.x) / 2;
  const cy = sin * cx1 + cos * cy1 + (from.y + to.y) / 2;
  const angleOf = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const theta = angleOf(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let delta = angleOf(
    (x1 - cx1) / rx,
    (y1 - cy1) / ry,
    (-x1 - cx1) / rx,
    (-y1 - cy1) / ry
  );
  if (!sweep && delta > 0) {
    delta -= 2 * Math.PI;
  } else if (sweep && delta < 0) {
    delta += 2 * Math.PI;
  }
  const pieces = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / pieces;
  const k = (4 / 3) * Math.tan(step / 4);
  const at = (t: number) => ({
    x: cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin,
    y: cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos,
  });
  const tangent = (t: number) => ({
    x: -rx * Math.sin(t) * cos - ry * Math.cos(t) * sin,
    y: -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos,
  });
  const out: Raw[] = [];
  for (let i = 0; i < pieces; i += 1) {
    const t0 = theta + i * step;
    const t1 = t0 + step;
    const p0 = at(t0);
    const p1 = i === pieces - 1 ? to : at(t1);
    const d0 = tangent(t0);
    const d1 = tangent(t1);
    out.push({
      c1: { x: p0.x + k * d0.x, y: p0.y + k * d0.y },
      c2: { x: p1.x - k * d1.x, y: p1.y - k * d1.y },
      kind: "C",
      p: p1,
    });
  }
  return out;
};

/** Where the pen is while path data is read. */
interface Pen {
  current: Point;
  /** The last cubic's second handle, which an `S` reflects. */
  lastCubic: Point | null;
  /** The last quadratic's handle, which a `T` reflects. */
  lastQuad: Point | null;
  start: Point;
}

const reflect = (about: Point, p: Point | null): Point =>
  p ? { x: 2 * about.x - p.x, y: 2 * about.y - p.y } : about;

const lineTo = (pen: Pen, p: Point): Raw => {
  pen.current = p;
  return { kind: "L", p };
};

const cubicTo = (pen: Pen, c1: Point, c2: Point, p: Point): Raw => {
  pen.current = p;
  pen.lastCubic = c2;
  return { c1, c2, kind: "C", p };
};

/** A quadratic, raised to the cubic that draws it. */
const quadTo = (pen: Pen, q: Point, p: Point): Raw => {
  const from = pen.current;
  pen.current = p;
  pen.lastQuad = q;
  return { c1: lerp(from, q, 2 / 3), c2: lerp(p, q, 2 / 3), kind: "C", p };
};

/** One command's parameters read as segments, the pen moved past them. */
const readSegment = (r: Reader, command: string, pen: Pen): Raw[] => {
  const rel = command !== command.toUpperCase();
  const ox = rel ? pen.current.x : 0;
  const oy = rel ? pen.current.y : 0;
  const pt = (): Point => {
    const x = readNumber(r, command) + ox;
    const y = readNumber(r, command) + oy;
    return { x, y };
  };
  const { lastCubic, lastQuad } = pen;
  pen.lastCubic = null;
  pen.lastQuad = null;
  switch (command.toLowerCase()) {
    case "z":
      pen.current = pen.start;
      return [{ kind: "Z" }];
    case "m": {
      const p = pt();
      pen.current = p;
      pen.start = p;
      return [{ kind: "M", p }];
    }
    case "l":
      return [lineTo(pen, pt())];
    case "h":
      return [
        lineTo(pen, { x: readNumber(r, command) + ox, y: pen.current.y }),
      ];
    case "v":
      return [
        lineTo(pen, { x: pen.current.x, y: readNumber(r, command) + oy }),
      ];
    case "c":
      return [cubicTo(pen, pt(), pt(), pt())];
    case "s":
      return [cubicTo(pen, reflect(pen.current, lastCubic), pt(), pt())];
    case "q":
      return [quadTo(pen, pt(), pt())];
    case "t":
      return [quadTo(pen, reflect(pen.current, lastQuad), pt())];
    case "a": {
      const rx = readNumber(r, command);
      const ry = readNumber(r, command);
      const angle = readNumber(r, command);
      const large = readFlag(r, command);
      const sweep = readFlag(r, command);
      const from = pen.current;
      pen.current = pt();
      return arcToCubics(from, rx, ry, angle, large, sweep, pen.current);
    }
    default:
      throw new PathDataError(`unknown command "${command}"`);
  }
};

/** The command numbers repeat as when no letter is written: pairs after a move are lines. */
const repeated = (command: string) => {
  if (command === "m") {
    return "l";
  }
  if (command === "M") {
    return "L";
  }
  return command === "z" || command === "Z" ? "" : command;
};

/** Path data as absolute moves, lines, cubics and closes. Throws a `PathDataError`. */
const readCommands = (d: string): Raw[] => {
  const r: Reader = { at: 0, d };
  const out: Raw[] = [];
  const pen: Pen = {
    current: { x: 0, y: 0 },
    lastCubic: null,
    lastQuad: null,
    start: { x: 0, y: 0 },
  };
  let command = "";
  skipSeparators(r);
  if (r.at < d.length && !MOVE.test(d[r.at] ?? "")) {
    throw new PathDataError('path data starts with a move, "M"');
  }
  for (skipSeparators(r); r.at < d.length; skipSeparators(r)) {
    const c = d[r.at] ?? "";
    if (COMMAND.test(c)) {
      command = c;
      r.at += 1;
    } else if (!(command && PARAMS[command.toLowerCase()] && startsNumber(r))) {
      throw new PathDataError(`unexpected "${c}" at character ${r.at + 1}`);
    }
    out.push(...readSegment(r, command, pen));
    command = repeated(command);
  }
  return out;
};

const same = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;

/** Path data read into subpaths of anchors. Throws a `PathDataError` naming what is wrong. */
export const parsePath = (d: string): Subpath[] => {
  const subpaths: Subpath[] = [];
  let anchors: Anchor[] = [];
  // Drawing after a close starts from the closed subpath's start.
  let pendingStart: Point | null = null;
  const end = (closed: boolean) => {
    if (anchors.length === 0) {
      return;
    }
    if (closed && anchors.length > 1) {
      const first = anchors[0] as Anchor;
      const last = anchors.at(-1) as Anchor;
      // A segment drawn back to the start before the close is the closing segment.
      if (same(first, last)) {
        anchors = [{ ...first, in: last.in }, ...anchors.slice(1, -1)];
      }
    }
    subpaths.push({ anchors, closed });
    anchors = [];
  };
  for (const c of readCommands(d)) {
    if (c.kind === "M") {
      end(false);
      anchors = [{ x: c.p.x, y: c.p.y }];
    } else if (c.kind === "Z") {
      pendingStart = anchors[0] ?? pendingStart;
      end(true);
    } else {
      if (anchors.length === 0) {
        anchors = [{ x: pendingStart?.x ?? 0, y: pendingStart?.y ?? 0 }];
      }
      const last = anchors.at(-1) as Anchor;
      if (c.kind === "C") {
        anchors[anchors.length - 1] = { ...last, out: c.c1 };
        anchors.push({ in: c.c2, x: c.p.x, y: c.p.y });
      } else {
        anchors.push({ x: c.p.x, y: c.p.y });
      }
    }
  }
  end(false);
  return subpaths;
};

/** A number as path data writes it: three decimals at most, no trailing zeros. */
export const num = (n: number): string => {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? "0" : String(r);
};

const pair = (p: Point) => `${num(p.x)} ${num(p.y)}`;

const segment = (a: Anchor, b: Anchor): string =>
  a.out || b.in
    ? `C${pair(a.out ?? a)} ${pair(b.in ?? b)} ${pair(b)}`
    : `L${pair(b)}`;

/** Subpaths written as path data, `M`, `L`, `C` and `Z`, absolute. */
export const writePath = (subpaths: readonly Subpath[]): string =>
  subpaths
    .filter((s) => s.anchors.length > 0)
    .map((s) => {
      const [first, ...rest] = s.anchors as [Anchor, ...Anchor[]];
      let d = `M${pair(first)}`;
      let prev = first;
      for (const a of rest) {
        d += segment(prev, a);
        prev = a;
      }
      if (s.closed) {
        if (prev.out || first.in) {
          d += segment(prev, first);
        }
        d += "Z";
      }
      return d;
    })
    .join("");

/** Every point and handle moved by `f`. */
export const mapPath = (
  subpaths: readonly Subpath[],
  f: (p: Point) => Point
): Subpath[] =>
  subpaths.map((s) => ({
    anchors: s.anchors.map((a) => {
      const p = f(a);
      return {
        ...(a.in ? { in: f(a.in) } : {}),
        ...(a.out ? { out: f(a.out) } : {}),
        x: p.x,
        y: p.y,
      };
    }),
    closed: s.closed,
  }));

export interface Box {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

/** Where a cubic's coordinate turns back, as parameters in (0, 1). */
const extremaOf = (p0: number, p1: number, p2: number, p3: number) => {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const ts: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) {
      ts.push(-c / b);
    }
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      ts.push((-b + s) / (2 * a), (-b - s) / (2 * a));
    }
  }
  return ts.filter((t) => t > 0 && t < 1);
};

const cubicAt = (p0: number, p1: number, p2: number, p3: number, t: number) => {
  const u = 1 - t;
  return (
    u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3
  );
};

/** Every segment of the subpaths, closing ones included. */
export const segmentsOf = (s: Subpath): [Anchor, Anchor, number][] => {
  const out: [Anchor, Anchor, number][] = [];
  const n = s.anchors.length;
  for (let i = 0; i < n - 1; i += 1) {
    out.push([s.anchors[i] as Anchor, s.anchors[i + 1] as Anchor, i]);
  }
  if (s.closed && n > 1) {
    out.push([s.anchors[n - 1] as Anchor, s.anchors[0] as Anchor, n - 1]);
  }
  return out;
};

/** The box the drawn path fills (its curves' extremes, not their handles); null when empty. */
export const boundsOf = (subpaths: readonly Subpath[]): Box | null => {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const add = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const s of subpaths) {
    for (const a of s.anchors) {
      add(a.x, a.y);
    }
    for (const [a, b] of segmentsOf(s)) {
      if (!(a.out || b.in)) {
        continue;
      }
      const c1 = a.out ?? a;
      const c2 = b.in ?? b;
      for (const t of extremaOf(a.x, c1.x, c2.x, b.x)) {
        add(cubicAt(a.x, c1.x, c2.x, b.x, t), cubicAt(a.y, c1.y, c2.y, b.y, t));
      }
      for (const t of extremaOf(a.y, c1.y, c2.y, b.y)) {
        add(cubicAt(a.x, c1.x, c2.x, b.x, t), cubicAt(a.y, c1.y, c2.y, b.y, t));
      }
    }
  }
  return Number.isFinite(minX)
    ? { height: maxY - minY, width: maxX - minX, x: minX, y: minY }
    : null;
};

/** What each handle mode is called where a person picks it. */
export const HANDLE_MODE_LABELS: Record<HandleMode, string> = {
  angle: "Angle",
  free: "Free",
  mirror: "Mirror",
  none: "None",
};

/** How the point's handles sit: mirrored, on one line, apart, or absent. */
export const handleModeOf = (a: Anchor): HandleMode => {
  if (!(a.in || a.out)) {
    return "none";
  }
  if (!(a.in && a.out)) {
    return "free";
  }
  const ix = a.in.x - a.x;
  const iy = a.in.y - a.y;
  const ox = a.out.x - a.x;
  const oy = a.out.y - a.y;
  const li = Math.hypot(ix, iy);
  const lo = Math.hypot(ox, oy);
  if (li < 1e-9 || lo < 1e-9) {
    return "free";
  }
  const cross = (ix * oy - iy * ox) / (li * lo);
  const dot = (ix * ox + iy * oy) / (li * lo);
  if (Math.abs(cross) > 1e-3 || dot > 0) {
    return "free";
  }
  return Math.abs(li - lo) < 1e-3 * Math.max(li, lo, 1) ? "mirror" : "angle";
};

/**
 * The point with one handle moved, its partner following the mode: mirrored in length and angle,
 * kept on the line at its own length, or left where it is.
 */
export const moveHandle = (
  a: Anchor,
  which: "in" | "out",
  to: Point,
  mode: HandleMode
): Anchor => {
  const other = which === "in" ? "out" : "in";
  const partner = a[other];
  const moved = { ...a, [which]: to };
  if (mode === "free" || mode === "none" || !partner) {
    return moved;
  }
  const dx = to.x - a.x;
  const dy = to.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) {
    return moved;
  }
  const keep =
    mode === "mirror" ? len : Math.hypot(partner.x - a.x, partner.y - a.y);
  return {
    ...moved,
    [other]: { x: a.x - (dx / len) * keep, y: a.y - (dy / len) * keep },
  };
};

/** The point given the mode: handles taken away, mirrored on the `out` handle's line, or kept. */
export const withHandleMode = (
  a: Anchor,
  mode: HandleMode,
  prev?: Point,
  next?: Point
): Anchor => {
  if (mode === "none") {
    return { x: a.x, y: a.y };
  }
  if (mode === "free") {
    return a;
  }
  let { out } = a;
  if (!out) {
    // A corner made smooth: handles along the line between its neighbours, a third of the way.
    const from = prev ?? a;
    const to = next ?? a;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const reach =
      Math.min(
        next ? Math.hypot(next.x - a.x, next.y - a.y) : len,
        prev ? Math.hypot(prev.x - a.x, prev.y - a.y) : len
      ) / 3;
    out = { x: a.x + (dx / len) * reach, y: a.y + (dy / len) * reach };
  }
  return moveHandle({ ...a, in: a.in ?? out, out }, "out", out, mode);
};

/** A cubic between two anchors split at `t`: the two anchors changed and the one put between. */
export const splitSegment = (
  a: Anchor,
  b: Anchor,
  t: number
): [Anchor, Anchor, Anchor] => {
  if (!(a.out || b.in)) {
    return [a, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, b];
  }
  const p1 = a.out ?? a;
  const p2 = b.in ?? b;
  const q0 = lerp(a, p1, t);
  const q1 = lerp(p1, p2, t);
  const q2 = lerp(p2, b, t);
  const r0 = lerp(q0, q1, t);
  const r1 = lerp(q1, q2, t);
  const s = lerp(r0, r1, t);
  return [
    { ...a, out: q0 },
    { in: r0, out: r1, x: s.x, y: s.y },
    { ...b, in: q2 },
  ];
};

/** The point of a segment at `t`. */
export const pointOnSegment = (a: Anchor, b: Anchor, t: number): Point => {
  const p1 = a.out ?? a;
  const p2 = b.in ?? b;
  return {
    x: cubicAt(a.x, p1.x, p2.x, b.x, t),
    y: cubicAt(a.y, p1.y, p2.y, b.y, t),
  };
};

/** Where on a segment is nearest `p`: its parameter and the distance. */
export const nearestOnSegment = (
  a: Anchor,
  b: Anchor,
  p: Point
): { distance: number; t: number } => {
  let best = { distance: Number.POSITIVE_INFINITY, t: 0 };
  const steps = 48;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const q = pointOnSegment(a, b, t);
    const distance = Math.hypot(q.x - p.x, q.y - p.y);
    if (distance < best.distance) {
      best = { distance, t };
    }
  }
  // Refine around the best sample.
  let lo = Math.max(0, best.t - 1 / steps);
  let hi = Math.min(1, best.t + 1 / steps);
  for (let i = 0; i < 24; i += 1) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    const d1 = Math.hypot(
      pointOnSegment(a, b, m1).x - p.x,
      pointOnSegment(a, b, m1).y - p.y
    );
    const d2 = Math.hypot(
      pointOnSegment(a, b, m2).x - p.x,
      pointOnSegment(a, b, m2).y - p.y
    );
    if (d1 < d2) {
      hi = m2;
    } else {
      lo = m1;
    }
  }
  const t = (lo + hi) / 2;
  const q = pointOnSegment(a, b, t);
  return { distance: Math.hypot(q.x - p.x, q.y - p.y), t };
};
