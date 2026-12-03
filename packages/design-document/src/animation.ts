/**
 * The model of an element's animation (ADR 0201), pure: the spring's physics, the ease's curve,
 * where each element is on its page's timeline, and the code that moves the same way in an app.
 * The editor plays it with Motion; React Native plays the exported Reanimated code. Both are given
 * the same physics, so a spring tuned in the editor moves as it will in the app.
 */
import type {
  Animation,
  AnimationPose,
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

/** How far an animation is at `elapsed` ms after its delay: 0 at `from`, 1 at `to`; a spring passes 1. */
export const progressAt = (elapsed: number, t: Transition) => {
  if (elapsed <= 0) {
    return t.type === "instant" && elapsed === 0 ? 1 : 0;
  }
  if (t.type === "instant") {
    return 1;
  }
  if (t.type === "spring") {
    return springAt(elapsed, springPhysics(t));
  }
  return bezierAt(elapsed / Math.max(durationOf(t), 1), curveOf(t));
};

/** One element's row on its page's timeline. */
export interface Track {
  readonly animation: Animation;
  /** When it stops moving, in ms from the page's start. */
  readonly end: number;
  readonly id: string;
  readonly name: string;
  /** When it starts moving: its delay. */
  readonly start: number;
}

/** A page's timeline: every animated node, by when it starts, then in the tree's order. */
export const tracksOf = (root: DesignNode): Track[] => {
  const out: Track[] = [];
  const walk = (node: DesignNode) => {
    if (node.animation) {
      const start = node.animation.delay ?? 0;
      out.push({
        animation: node.animation,
        end: start + transitionLength(node.animation.transition),
        id: node.id,
        name: nodeLabel(node),
        start,
      });
    }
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

/** How long a page's timeline is: until its last element stops, or one frame for none. */
export const timelineLength = (tracks: readonly Track[]) =>
  Math.max(FRAME_MS, ...tracks.map((t) => t.end));

/** An end of an animation with its anchor resolved: offsets from the designed state only. */
export interface Pose {
  readonly opacity: number;
  readonly rotate: number;
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** How the element is drawn at an end, its anchor already measured as `anchor`'s offset. */
export const poseOf = (
  end: AnimationPose | undefined,
  designedOpacity: number,
  anchor: { x: number; y: number } = { x: 0, y: 0 }
): Pose => ({
  opacity: end?.opacity ?? designedOpacity,
  rotate: end?.rotate ?? 0,
  scale: end?.scale ?? 1,
  x: anchor.x + (end?.x ?? 0),
  y: anchor.y + (end?.y ?? 0),
});

const round = (n: number, places = 2) => Number(n.toFixed(places));

const seconds = (ms: number) => round(ms / 1000, 3);

/** The properties that differ between the two ends. */
const moving = (from: Pose, to: Pose) =>
  (["x", "y", "scale", "rotate", "opacity"] as const).filter(
    (k) => from[k] !== to[k]
  );

const NOT_WORD_RE = /[^A-Za-z0-9]+/g;
const SPACES_RE = /\s+/;
const LETTER_FIRST_RE = /^[A-Za-z]/;

const camel = (name: string) => {
  const words = name
    .replace(NOT_WORD_RE, " ")
    .trim()
    .split(SPACES_RE)
    .filter(Boolean);
  const joined = words
    .map((w, i) =>
      i === 0 ? w.toLowerCase() : w[0]?.toUpperCase() + w.slice(1).toLowerCase()
    )
    .join("");
  return LETTER_FIRST_RE.test(joined) ? joined : `element${joined}`;
};

/** The Reanimated call that moves 0 to 1 as the transition does. */
export const reanimatedCall = (t: Transition, delay = 0) => {
  let call: string;
  if (t.type === "spring") {
    const { damping, mass, stiffness } = springPhysics(t);
    call = `withSpring(1, { damping: ${round(damping)}, mass: ${mass}, stiffness: ${round(stiffness)} })`;
  } else if (t.type === "ease") {
    call = `withTiming(1, { duration: ${round(durationOf(t), 0)}, easing: Easing.bezier(${curveOf(t).join(", ")}) })`;
  } else {
    call = "withTiming(1, { duration: 0 })";
  }
  return delay > 0 ? `withDelay(${round(delay, 0)}, ${call})` : call;
};

const RN_TRANSFORM = {
  rotate: "rotate",
  scale: "scale",
  x: "translateX",
  y: "translateY",
} as const;

/**
 * The element's animation as React Native Reanimated code: a progress from 0 to 1 driven by the
 * transition, each moving property interpolated from it (a spring's overshoot carried through,
 * opacity held between 0 and 1).
 */
export const reanimatedCode = (
  name: string,
  animation: Animation,
  from: Pose,
  to: Pose
) => {
  const v = camel(name);
  const keys = moving(from, to);
  const range = (k: keyof Pose) => `[${round(from[k], 3)}, ${round(to[k], 3)}]`;
  const transform = keys
    .filter((k) => k !== "opacity")
    .map((k) =>
      k === "rotate"
        ? `{ rotate: \`\${interpolate(${v}.value, [0, 1], [${round(from.rotate)}, ${round(to.rotate)}])}deg\` }`
        : `{ ${RN_TRANSFORM[k]}: interpolate(${v}.value, [0, 1], ${range(k)}) }`
    );
  const style = [
    ...(keys.includes("opacity")
      ? [
          `opacity: interpolate(${v}.value, [0, 1], ${range("opacity")}, Extrapolation.CLAMP)`,
        ]
      : []),
    ...(transform.length > 0
      ? [`transform: [\n      ${transform.join(",\n      ")},\n    ]`]
      : []),
  ];
  return [
    `// ${name}`,
    `const ${v} = useSharedValue(0);`,
    `const ${v}Style = useAnimatedStyle(() => ({`,
    ...style.map((line) => `    ${line},`),
    "}));",
    "// When the screen plays:",
    `${v}.value = ${reanimatedCall(animation.transition, animation.delay ?? 0)};`,
  ].join("\n");
};

/** The transition as Motion's `transition` option. */
export const motionTransition = (t: Transition, delay = 0) => {
  const parts: string[] = [];
  if (t.type === "spring") {
    const { damping, mass, stiffness } = springPhysics(t);
    parts.push(
      `type: "spring"`,
      `stiffness: ${round(stiffness)}`,
      `damping: ${round(damping)}`,
      `mass: ${mass}`
    );
  } else if (t.type === "ease") {
    parts.push(
      `duration: ${seconds(durationOf(t))}`,
      `ease: [${curveOf(t).join(", ")}]`
    );
  } else {
    parts.push("duration: 0");
  }
  if (delay > 0) {
    parts.push(`delay: ${seconds(delay)}`);
  }
  return `{ ${parts.join(", ")} }`;
};

const motionValues = (pose: Pose, keys: readonly (keyof Pose)[]) =>
  `{ ${keys.map((k) => `${k}: ${round(pose[k], 3)}`).join(", ")} }`;

/** The element's animation as Motion for React (`motion/react`). */
export const motionCode = (
  name: string,
  animation: Animation,
  from: Pose,
  to: Pose
) => {
  const keys = moving(from, to);
  return [
    `{/* ${name} */}`,
    "<motion.div",
    `  initial={${motionValues(from, keys)}}`,
    `  animate={${motionValues(to, keys)}}`,
    `  transition={${motionTransition(animation.transition, animation.delay ?? 0)}}`,
    "/>",
  ].join("\n");
};
