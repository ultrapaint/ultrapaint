/**
 * Where every field an element's animations move is at a time of its page's timeline (ADR 0012),
 * pure: the editor draws the pose at a time from it, and the Code tab writes the same stops and
 * curves. An animation's ends and stops are resolved first against what the element is drawn with
 * at rest (`resolveAnimation`), then any time is drawn without the times before it (`poseAt`).
 */
import type {
  Animation,
  AnimationPose,
  AnimationStop,
  Bezier,
} from "@ultrapaint/contracts/animation";
import {
  bezierAt,
  curveOf,
  durationOf,
  repeatOf,
  springAt,
  springPhysics,
  transitionLength,
} from "./animation.ts";

/** A colour as sRGB channels from 0 to 255 and an alpha from 0 to 1. */
export type Rgba = readonly [number, number, number, number];

/** What each field an animation moves holds. */
export interface Fields {
  readonly borderColor: Rgba;
  readonly color: Rgba;
  readonly count: number;
  readonly fill: Rgba;
  readonly height: number;
  readonly opacity: number;
  readonly radius: number;
  readonly rotate: number;
  readonly rotateX: number;
  readonly rotateY: number;
  readonly scale: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly text: string;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export type Field = keyof Fields;

export const COLOR_FIELDS = ["fill", "color", "borderColor"] as const;

const NUMBER_FIELDS = [
  "x",
  "y",
  "scale",
  "scaleX",
  "scaleY",
  "rotate",
  "rotateX",
  "rotateY",
  "opacity",
  "width",
  "height",
  "radius",
  "count",
] as const;

/** Every field an animation can move, in the order its code writes them. */
export const FIELDS: readonly Field[] = [
  ...NUMBER_FIELDS,
  ...COLOR_FIELDS,
  "text",
];

/** What a field is when the element's rest leaves it unsaid: no offset, its own size, opaque. */
const NEUTRAL: Partial<Fields> = {
  opacity: 1,
  rotate: 0,
  rotateX: 0,
  rotateY: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
  x: 0,
  y: 0,
};

/**
 * What the element is drawn with at rest, asked only for the fields its animations move. A field
 * it cannot say (a colour the element has none of) is `undefined`, and then left unmoved.
 */
export type Designed = <F extends Field>(field: F) => Fields[F] | undefined;

/** What resolving an animation needs from where it is drawn. */
export interface ResolveContext {
  /** How far another element's centre is from this one's, by its id, or none when not drawn. */
  readonly anchor?: (id: string) => { x: number; y: number } | undefined;
  /** A colour token or CSS colour as channels, or none when it is not one. */
  readonly color: (value: string) => Rgba | undefined;
  readonly designed: Designed;
}

/** One field's stops along a play: when each is reached (0 to 1) and what it holds there. */
export interface FieldStops<V> {
  readonly times: readonly number[];
  readonly values: readonly V[];
}

/** An animation with every stop it sets resolved to values, ready to draw at any time. */
export interface Resolved {
  readonly animation: Animation;
  /** Each field it moves, with its own stops: one left out of a stop passes it by. */
  readonly fields: { readonly [F in Field]?: FieldStops<Fields[F]> };
  /** The animation's own place in the node's list, which wins a tie of starts. */
  readonly index: number;
  /** What each field it moves is designed as, where that is known: held before it plays. */
  readonly rest?: { readonly [F in Field]?: Fields[F] };
  readonly start: number;
}

/**
 * When each stop is reached: the ends at 0 and 1, a stop's own time where set, and those left out
 * spread evenly between their neighbours. A time before its neighbour's is taken as that one's.
 */
export const stopTimes = (via: readonly AnimationStop[] = []): number[] => {
  const given: (number | undefined)[] = [0, ...via.map((s) => s.time), 1];
  const times = [...given];
  let last = 0;
  for (let i = 1; i < times.length; i += 1) {
    if (given[i] !== undefined) {
      continue;
    }
    let next = i + 1;
    while (given[next] === undefined) {
      next += 1;
    }
    const before = times[i - 1] ?? 0;
    const after = given[next] ?? 1;
    times[i] = before + (after - before) / (next - i + 1);
  }
  return times.map((t) => {
    last = Math.max(last, t ?? 0);
    return last;
  });
};

const poseValue = (
  pose: AnimationPose | undefined,
  field: Field,
  context: ResolveContext
): Fields[Field] | undefined => {
  if (pose === undefined) {
    return;
  }
  if (field === "x" || field === "y") {
    const anchor = pose.at ? context.anchor?.(pose.at) : undefined;
    const own = pose[field];
    if (own === undefined && anchor === undefined) {
      return;
    }
    return (anchor?.[field] ?? 0) + (own ?? 0);
  }
  const value = pose[field];
  if (value === undefined) {
    return;
  }
  if (typeof value === "string" && field !== "text") {
    return context.color(value);
  }
  return value;
};

const designedValue = (field: Field, context: ResolveContext) =>
  context.designed(field) ?? NEUTRAL[field];

/**
 * An animation's stops resolved: each field one of its ends or stops sets, with the designed value
 * at an end that leaves it out, and only the stops that set it.
 */
export const resolveAnimation = (
  animation: Animation,
  index: number,
  context: ResolveContext
): Resolved => {
  const poses: (AnimationPose | undefined)[] = [
    animation.from,
    ...(animation.via ?? []),
    animation.to,
  ];
  const times = stopTimes(animation.via);
  const fields: Record<string, FieldStops<unknown>> = {};
  const rests: Record<string, unknown> = {};
  for (const field of FIELDS) {
    const set = poses.map((pose) => poseValue(pose, field, context));
    if (set.every((v) => v === undefined)) {
      continue;
    }
    const rest = designedValue(field, context);
    if (rest !== undefined) {
      rests[field] = rest;
    }
    const last = set.length - 1;
    const stops = { times: [] as number[], values: [] as unknown[] };
    set.forEach((value, i) => {
      const v = value ?? (i === 0 || i === last ? rest : undefined);
      if (v !== undefined) {
        stops.times.push(times[i] ?? 0);
        stops.values.push(v);
      }
    });
    // An end it cannot resolve (no colour at rest) leaves the field as drawn.
    if (stops.times[0] === 0 && stops.times.at(-1) === 1) {
      fields[field] = stops;
    }
  }
  return {
    animation,
    fields: fields as Resolved["fields"],
    index,
    rest: rests as NonNullable<Resolved["rest"]>,
    start: animation.delay ?? 0,
  };
};

/** The stop at or before `at`, so `at` is between it and the next. */
const segmentOf = (times: readonly number[], at: number) => {
  let i = 0;
  while (i < times.length - 2 && (times[i + 1] ?? 1) <= at) {
    i += 1;
  }
  return i;
};

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

const clamp = (n: number, low: number, high: number) =>
  Math.min(Math.max(n, low), high);

/**
 * Where an ease is along its stops at `u` (0 to 1) of its play: eased between each two stops, as a
 * run of timings from stop to stop. Backwards, it runs from the last stop to the first.
 */
const easedWay = (
  times: readonly number[],
  u: number,
  curve: Bezier,
  back: boolean
) => {
  const axis = back ? times.map((t) => 1 - t).reverse() : times;
  const i = segmentOf(axis, u);
  const t0 = axis[i] ?? 0;
  const t1 = axis[i + 1] ?? 1;
  const g = t1 > t0 ? clamp((u - t0) / (t1 - t0), 0, 1) : 1;
  const way = t0 + (t1 - t0) * bezierAt(g, curve);
  return back ? 1 - way : way;
};

/**
 * Where an animation is along its stops at `time` ms of the page's timeline: 0 at `from`, 1 at
 * `to`, each stop at its time. A spring, and a curve that overshoots, pass them; a mirrored play
 * runs back.
 */
export const wayAt = (animation: Animation, time: number): number => {
  const t = animation.transition;
  const elapsed = time - (animation.delay ?? 0);
  if (elapsed < 0) {
    return 0;
  }
  const length = transitionLength(t);
  const { count, gap, mirror } = repeatOf(animation);
  const cycle = length + gap;
  let play = 0;
  let into = elapsed;
  if (count > 1) {
    play = cycle > 0 ? Math.floor(elapsed / cycle) : count - 1;
    if (play >= count) {
      play = count - 1;
      into = length;
    } else {
      into = elapsed - play * cycle;
    }
  }
  const back = mirror && play % 2 === 1;
  // A play that has stopped moving is at its end, a spring's last thousandth settled.
  if (into >= length) {
    return back ? 0 : 1;
  }
  if (t.type === "ease") {
    const u = into / Math.max(durationOf(t), 1);
    return easedWay(stopTimes(animation.via), u, curveOf(t), back);
  }
  if (t.type === "spring") {
    return springAt(into, springPhysics(t), back ? 1 : 0, back ? 0 : 1);
  }
  return back ? 0 : 1;
};

/** Colours blend as Reanimated's `interpolateColor` blends them: each channel with a gamma of 2.2. */
const GAMMA = 2.2;

export const mixColor = (a: Rgba, b: Rgba, f: number): Rgba => {
  const channel = (i: 0 | 1 | 2) => {
    const from = (a[i] / 255) ** GAMMA;
    const to = (b[i] / 255) ** GAMMA;
    return Math.round(255 * clamp(lerp(from, to, f), 0, 1) ** (1 / GAMMA));
  };
  return [channel(0), channel(1), channel(2), clamp(lerp(a[3], b[3], f), 0, 1)];
};

/** A colour as CSS `rgb()` or `rgba()`, which the canvas, React Native and Motion all read. */
export const rgbaCss = ([r, g, b, a]: Rgba) =>
  a >= 1
    ? `rgb(${r}, ${g}, ${b})`
    : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;

/** How far the eye is from an element turned in 3D when its animation does not say. */
export const DEFAULT_PERSPECTIVE = 800;

/** The perspective of the first of an element's animations that turns it in 3D. */
export const perspectiveOf = (resolved: readonly Resolved[]) =>
  resolved.find((r) => r.fields.rotateX || r.fields.rotateY)?.animation
    .perspective ?? DEFAULT_PERSPECTIVE;

/**
 * A field at a way along its animation's stops: numbers and colours blended between the stops it
 * passes (numbers carried on past an end), words switched at each stop.
 */
export const fieldAt = <V>(stops: FieldStops<V>, way: number): V => {
  const { times, values } = stops;
  const i = segmentOf(times, clamp(way, 0, 1));
  const a = values[i] as V;
  const b = (values[i + 1] ?? a) as V;
  const t0 = times[i] ?? 0;
  const t1 = times[i + 1] ?? 1;
  const f = t1 > t0 ? (way - t0) / (t1 - t0) : 1;
  if (typeof a === "number" && typeof b === "number") {
    return lerp(a, b, f) as V;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return mixColor(a as unknown as Rgba, b as unknown as Rgba, f) as V;
  }
  return (f >= 1 ? b : a) as V;
};

/** Which of the animations moving a field holds it at `time`. */
const holderOf = (
  animations: readonly Resolved[],
  field: Field,
  time: number
): Resolved | undefined => {
  let holder: Resolved | undefined;
  for (const a of animations) {
    if (!a.fields[field]) {
      continue;
    }
    if (holder === undefined) {
      holder = a;
      continue;
    }
    const started = a.start <= time;
    const holderStarted = holder.start <= time;
    if (started && (!holderStarted || a.start >= holder.start)) {
      holder = a;
    } else if (!(started || holderStarted) && a.start < holder.start) {
      holder = a;
    }
  }
  return holder;
};

/**
 * The fields an element's animations move, drawn at `time` ms. Each field is the one of the
 * animation that started last (a later one in the list on a tie); before any has started, where
 * the first to start begins.
 */
export const poseAt = (
  animations: readonly Resolved[],
  time: number
): Partial<Fields> => {
  const out: Record<string, unknown> = {};
  for (const field of FIELDS) {
    const holder = holderOf(animations, field, time);
    const stops = holder?.fields[field];
    if (holder && stops) {
      out[field] = fieldAt(
        stops as FieldStops<unknown>,
        wayAt(holder.animation, time)
      );
    }
  }
  return out as Partial<Fields>;
};
