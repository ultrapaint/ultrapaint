/**
 * The model of an element's animations (ADR 0012), pure: the spring's physics, the ease's
 * curve, a node's animations as a list, and where each is on its page's timeline. Where each field
 * is at a time is `animation-pose`, and the code that moves the same way in an app is
 * `animation-code`: both take the spring's physics from here, so a spring tuned in the editor
 * moves as it will in the app.
 */
import type {
  Animation,
  Animations,
  AnimationTrigger,
  Bezier,
  Transition,
} from "@ultrapaint/contracts/animation";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { childrenOf, nodeLabel } from "./tree.ts";

/** One frame at 60 Hz, the timeline's step. */
export const FRAME_MS = 1000 / 60;

/** The curves an ease starts from, by the name the editor shows. */
export const curves = {
  "ease in": [0.55, 0, 1, 0.45],
  "ease in-out": [0.65, 0, 0.35, 1],
  "ease out": [0.22, 1, 0.36, 1],
  emphasized: [0.2, 0, 0, 1],
  linear: [0, 0, 1, 1],
} as const satisfies Record<string, Bezier>;

export type CurveName = keyof typeof curves;

export const curveNames = Object.keys(curves) as CurveName[];

/** The name of a curve, when it is one of `curves`. */
export const curveName = (curve: Bezier): CurveName | undefined =>
  curveNames.find((name) => curves[name].every((v, i) => v === curve[i]));

/** What a transition is when a field is left out. */
export const DEFAULTS = {
  bounce: 0.2,
  curve: curves["ease out"] as Bezier,
  duration: 400,
} as const;

/** A new element's animation: in from below, a soft spring. */
export const newAnimation = (): Animation => ({
  from: { opacity: 0, y: 24 },
  transition: { bounce: DEFAULTS.bounce, duration: 500, type: "spring" },
});

export const durationOf = (t: Transition) => t.duration ?? DEFAULTS.duration;
export const bounceOf = (t: Transition) => t.bounce ?? DEFAULTS.bounce;
export const curveOf = (t: Transition): Bezier => t.curve ?? DEFAULTS.curve;

/** A spring's physics, as Reanimated's `withSpring` and Motion's spring take them. */
export interface SpringPhysics {
  readonly damping: number;
  readonly mass: number;
  readonly stiffness: number;
}

const MIN_DAMPING_RATIO = 0.05;

/**
 * A bounce (0 to 1) as a damping ratio, as SwiftUI and Motion map it: 0 is critically damped.
 * Never past critical: Reanimated draws any ratio from 1 up as critically damped, so an
 * overdamped spring would move one way here and another once built.
 */
const dampingRatioOf = (bounce: number) =>
  Math.max(1 - Math.max(bounce, 0), MIN_DAMPING_RATIO);

/**
 * The physics of a spring tuned by its duration and bounce, as Motion resolves a spring given a
 * `visualDuration`: the time it takes to visibly arrive, whatever its bounce.
 */
export const springPhysics = (t: Transition): SpringPhysics => {
  const seconds = Math.max(durationOf(t), 1) / 1000;
  const ratio = dampingRatioOf(bounceOf(t));
  const freq = (2 * Math.PI) / (seconds * 1.2);
  const stiffness = freq * freq;
  return { damping: 2 * ratio * Math.sqrt(stiffness), mass: 1, stiffness };
};

/**
 * Where a spring released at rest from `from` towards `to` is `elapsed` ms after: the damped
 * oscillator in closed form, so any frame is drawn without the frames before it. Underdamped
 * below a damping ratio of 1, critically damped from 1 up, as Reanimated's `withSpring` draws it.
 */
export const springAt = (
  elapsed: number,
  physics: SpringPhysics,
  from = 0,
  to = 1
) => {
  if (elapsed <= 0) {
    return from;
  }
  const { damping, mass, stiffness } = physics;
  const omega0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const x0 = from - to;
  const s = elapsed / 1000;
  if (zeta < 1) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    return (
      to +
      Math.exp(-zeta * omega0 * s) *
        (x0 * Math.cos(omegaD * s) +
          ((zeta * omega0 * x0) / omegaD) * Math.sin(omegaD * s))
    );
  }
  return to + Math.exp(-omega0 * s) * (x0 + omega0 * x0 * s);
};

/**
 * When a spring has settled, in ms: the first frame from which it stays within 0.1 % of the way
 * of its end. The timeline draws its bar to there.
 */
export const springSettleMs = (physics: SpringPhysics) => {
  const limit = 10_000;
  let settled = 0;
  for (let t = 0; t <= limit; t += FRAME_MS / 2) {
    if (Math.abs(springAt(t, physics) - 1) > 0.001) {
      settled = t + FRAME_MS / 2;
    }
  }
  return Math.min(Math.ceil(settled), limit);
};

const bezierCoordinate = (s: number, p1: number, p2: number) => {
  const inverse = 1 - s;
  return 3 * inverse * inverse * s * p1 + 3 * inverse * s * s * p2 + s ** 3;
};

const bezierSlope = (s: number, p1: number, p2: number) => {
  const inverse = 1 - s;
  return (
    3 * inverse * inverse * p1 +
    6 * inverse * s * (p2 - p1) +
    3 * s * s * (1 - p2)
  );
};

/** A Bézier easing's value at `x` (0 to 1): Newton on the curve's x, bisection where it is flat. */
export const bezierAt = (x: number, curve: Bezier) => {
  const [x1, y1, x2, y2] = curve;
  if (x <= 0) {
    return 0;
  }
  if (x >= 1) {
    return 1;
  }
  let s = x;
  for (let step = 0; step < 8; step += 1) {
    const error = bezierCoordinate(s, x1, x2) - x;
    if (Math.abs(error) < 1e-7) {
      return bezierCoordinate(s, y1, y2);
    }
    const slope = bezierSlope(s, x1, x2);
    if (Math.abs(slope) < 1e-6) {
      break;
    }
    s -= error / slope;
  }
  let low = 0;
  let high = 1;
  s = x;
  for (let step = 0; step < 40; step += 1) {
    const value = bezierCoordinate(s, x1, x2);
    if (Math.abs(value - x) < 1e-7) {
      break;
    }
    if (value < x) {
      low = s;
    } else {
      high = s;
    }
    s = (low + high) / 2;
  }
  return bezierCoordinate(s, y1, y2);
};

/** When it visibly arrives, in ms after its delay: an ease's end, a spring's duration, an instant's 0. */
export const arrivalOf = (t: Transition) =>
  t.type === "instant" ? 0 : durationOf(t);

/** How long a transition moves, in ms: a spring until it settles. */
export const transitionLength = (t: Transition) => {
  if (t.type === "instant") {
    return 0;
  }
  return t.type === "spring" ? springSettleMs(springPhysics(t)) : durationOf(t);
};

/** A node's animations as a list, whether it holds one or several (ADR 0012). */
export const animationsOf = (
  animation: Animations | undefined
): readonly Animation[] => {
  if (animation === undefined) {
    return [];
  }
  return "transition" in animation ? [animation] : animation;
};

/**
 * A node's animation with the one at `index` changed (or taken off, for `null`): one written as
 * one, several as a list, none as none.
 */
export const withAnimationAt = (
  animation: Animations | undefined,
  index: number,
  next: Animation | null
): Animations | null => {
  const list = [...animationsOf(animation)];
  if (next === null) {
    list.splice(index, 1);
  } else {
    list[index] = next;
  }
  if (list.length === 0) {
    return null;
  }
  return list.length === 1 ? (list[0] as Animation) : list;
};

/** How an animation plays again: how many plays in all (Infinity for ever), mirrored, its gap. */
export const repeatOf = (animation: Animation) => ({
  count: animation.repeat
    ? (animation.repeat.count ?? Number.POSITIVE_INFINITY)
    : 1,
  gap: animation.repeat?.gap ?? 0,
  mirror: animation.repeat?.mirror ?? false,
});

/**
 * What sets a track off (its `on`): its page entering, its page leaving, or a press of the element
 * `node` of its page. A track's times count from its trigger.
 */
export type Trigger =
  | { readonly kind: "enter" }
  | { readonly kind: "leave" }
  | { readonly kind: "press"; readonly node: string };

/** A page entering: what sets off a track with no `on`. */
export const ENTERING: Trigger = { kind: "enter" };

/** What sets an animation off. */
export const triggerOf = (animation: Animation): Trigger => {
  const { on } = animation;
  if (on === undefined) {
    return ENTERING;
  }
  return on === "leave" ? { kind: "leave" } : { kind: "press", node: on.press };
};

/** The `on` a trigger is written as: none for its page entering. */
export const onOf = (trigger: Trigger): AnimationTrigger | undefined => {
  if (trigger.kind === "enter") {
    return;
  }
  return trigger.kind === "leave" ? "leave" : { press: trigger.node };
};

/** Whether two triggers set off the same tracks. */
export const sameTrigger = (a: Trigger, b: Trigger) =>
  a.kind === b.kind &&
  (a.kind !== "press" || (b.kind === "press" && a.node === b.node));

/** An animation set off by `trigger` instead, its other fields kept. */
export const withTrigger = (
  animation: Animation,
  trigger: Trigger
): Animation => {
  const { on: _old, ...rest } = animation;
  const on = onOf(trigger);
  return on === undefined ? rest : { ...rest, on };
};

/** When an animation stops moving, in ms from its trigger: Infinity when it plays for ever. */
export const endOf = (animation: Animation) => {
  const start = animation.delay ?? 0;
  const length = transitionLength(animation.transition);
  const { count, gap } = repeatOf(animation);
  if (count === Number.POSITIVE_INFINITY) {
    return length + gap > 0 ? Number.POSITIVE_INFINITY : start + length;
  }
  return start + count * length + (count - 1) * gap;
};

/** One animation's row on a timeline: an element has a row for each of its animations. */
export interface Track {
  readonly animation: Animation;
  /** When it stops moving, in ms from its trigger: Infinity when it plays for ever. */
  readonly end: number;
  readonly id: string;
  /** Its place in the node's animations. */
  readonly index: number;
  readonly name: string;
  /** When one play stops moving, in ms after it starts. */
  readonly play: number;
  /** When it starts moving: its delay, from its trigger. */
  readonly start: number;
  /** What sets it off. */
  readonly trigger: Trigger;
}

/**
 * A page's tracks: every animation of its nodes, or only those `trigger` sets off, by when each
 * starts, then in the tree's order.
 */
export const tracksOf = (root: DesignNode, trigger?: Trigger): Track[] => {
  const out: Track[] = [];
  const walk = (node: DesignNode) => {
    const list = animationsOf(node.animation);
    list.forEach((animation, index) => {
      const set = triggerOf(animation);
      if (trigger && !sameTrigger(set, trigger)) {
        return;
      }
      out.push({
        animation,
        end: endOf(animation),
        id: node.id,
        index,
        name:
          list.length > 1 ? `${nodeLabel(node)} ${index + 1}` : nodeLabel(node),
        play: transitionLength(animation.transition),
        start: animation.delay ?? 0,
        trigger: set,
      });
    });
    for (const child of childrenOf(node)) {
      walk(child);
    }
  };
  walk(root);
  return out
    .map((track, order) => ({ order, track }))
    .sort((a, b) => a.track.start - b.track.start || a.order - b.order)
    .map(({ track }) => track);
};

/**
 * Where a track's stretch of the timeline ends: its end, or for one that plays for ever, its first
 * play and gap, so a loop of the page plays it whole.
 */
export const spanEndOf = (track: Track) =>
  Number.isFinite(track.end)
    ? track.end
    : track.start + track.play + repeatOf(track.animation).gap;

/** How long a page's timeline is: until its last element stops, or one frame for none. */
export const timelineLength = (tracks: readonly Track[]) =>
  Math.max(FRAME_MS, ...tracks.map(spanEndOf));
