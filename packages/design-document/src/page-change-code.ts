/**
 * A page change as code (ADR 0012): for the web, a View Transition the press starts, its type
 * naming the change so its CSS holds for it alone; for React Native, Reanimated's entering and
 * exiting layout animations on the two screens' roots. Both move on the same transition the
 * editor plays (`springPhysics`, the ease's curve), so the change looks in the app as it does on
 * the Stage. A cut is a plain navigation in either. A morph is written as a fade until the
 * elements both pages share are matched.
 */
import type {
  PushDirection,
  Transition,
} from "@ultrapaint/contracts/animation";
import {
  curveOf,
  durationOf,
  springAt,
  springPhysics,
  springSettleMs,
} from "./animation.ts";
import type { Change } from "./page-change.ts";

const round = (n: number, places = 3) => Number(n.toFixed(places));

/** What a change's code says: the element pressed, the pages and where the press goes. */
export interface ChangeNames {
  /** Where the app goes: the next page's URL, or the link as written. */
  readonly href: string;
  /** The page left. */
  readonly page: string;
  /** The element pressed. */
  readonly pressed: string;
  /** The page shown next. */
  readonly to: string;
}

/** How many points a spring's `linear()` easing is drawn with. */
const SPRING_POINTS = 24;

/**
 * A transition as CSS: its length and timing function. A spring is drawn as a `linear()` easing
 * through its curve until it settles, which a bounce passes 1 on.
 */
const cssTiming = (t: Transition) => {
  if (t.type === "instant") {
    return { duration: "0ms", easing: "linear" };
  }
  if (t.type === "ease") {
    return {
      duration: `${Math.round(durationOf(t))}ms`,
      easing: `cubic-bezier(${curveOf(t).join(", ")})`,
    };
  }
  const physics = springPhysics(t);
  const length = springSettleMs(physics);
  const points = Array.from({ length: SPRING_POINTS + 1 }, (_, i) =>
    round(springAt((length * i) / SPRING_POINTS, physics))
  );
  points[SPRING_POINTS] = 1;
  return { duration: `${length}ms`, easing: `linear(${points.join(", ")})` };
};

/** Where a push moves a page out to (the old) and in from (the new), as CSS `translate`. */
const PUSH_CSS: Record<PushDirection, { from: string; to: string }> = {
  down: { from: "0 -100%", to: "0 100%" },
  left: { from: "100% 0", to: "-100% 0" },
  right: { from: "-100% 0", to: "100% 0" },
  up: { from: "0 100%", to: "0 -100%" },
};

/** The type a View Transition is started with, which its CSS is scoped to. */
const typeOf = (change: Change) =>
  change.style === "push" ? `push-${change.direction}` : "fade";

/** What a change does, said in a few words for the code's first line. */
const said = (change: Change) => {
  switch (change.style) {
    case "cut":
      return "at once";
    case "push":
      return `with a push ${change.direction}`;
    case "morph":
      return "with a morph, written as a fade";
    default:
      return "with a fade";
  }
};

/**
 * The change as the web writes it: the press starts a View Transition of the change's type around
 * the app's navigation (`goTo`, the router's), and CSS for that type moves the old page's and the
 * new page's pictures. A cut navigates alone.
 */
export const viewTransitionCode = (change: Change, names: ChangeNames) => {
  const head = `// Pressing ${names.pressed} on ${names.page} goes to ${names.to} ${said(change)}.`;
  const go = `goTo(${JSON.stringify(names.href)})`;
  if (change.style === "cut") {
    return [head, `onClick={() => ${go}}`].join("\n");
  }
  const type = typeOf(change);
  const { duration, easing } = cssTiming(change.transition);
  const lines = [
    head,
    "onClick={() =>",
    "  document.startViewTransition",
    `    ? document.startViewTransition({ update: () => ${go}, types: [${JSON.stringify(type)}] })`,
    `    : ${go}`,
    "}",
    "",
    "/* CSS */",
  ];
  const scope = `html:active-view-transition-type(${type})`;
  if (change.style === "push") {
    const way = PUSH_CSS[change.direction];
    lines.push(
      `${scope}::view-transition-old(root) {`,
      `  animation: ${duration} ${easing} both ${type}-out;`,
      "}",
      `${scope}::view-transition-new(root) {`,
      `  animation: ${duration} ${easing} both ${type}-in;`,
      "}",
      `@keyframes ${type}-out { to { translate: ${way.to}; } }`,
      `@keyframes ${type}-in { from { translate: ${way.from}; } }`
    );
  } else {
    lines.push(
      `${scope}::view-transition-old(root),`,
      `${scope}::view-transition-new(root) {`,
      `  animation-duration: ${duration};`,
      `  animation-timing-function: ${easing};`,
      "}"
    );
  }
  return lines.join("\n");
};

/** Reanimated's layout animations a change enters and exits with, by its style and direction. */
const REANIMATED_PUSH: Record<PushDirection, { enter: string; exit: string }> =
  {
    down: { enter: "SlideInUp", exit: "SlideOutDown" },
    left: { enter: "SlideInRight", exit: "SlideOutLeft" },
    right: { enter: "SlideInLeft", exit: "SlideOutRight" },
    up: { enter: "SlideInDown", exit: "SlideOutUp" },
  };

/** A layout animation tuned to a transition: a spring's physics, an ease's length and curve. */
const tuned = (builder: string, t: Transition) => {
  if (t.type === "instant") {
    return `${builder}.duration(0)`;
  }
  if (t.type === "spring") {
    const { damping, mass, stiffness } = springPhysics(t);
    return `${builder}.springify().damping(${round(damping, 2)}).mass(${mass}).stiffness(${round(stiffness, 2)})`;
  }
  return `${builder}.duration(${Math.round(durationOf(t))}).easing(Easing.bezier(${curveOf(t).join(", ")}))`;
};

/**
 * The change as React Native writes it with Reanimated: the next screen's root enters and the
 * page left's root exits with layout animations, the navigator's own animation turned off so
 * they are what moves. A cut has neither.
 */
export const reanimatedChangeCode = (change: Change, names: ChangeNames) => {
  const head = `// Pressing ${names.pressed} on ${names.page} goes to ${names.to} ${said(change)}.`;
  if (change.style === "cut") {
    return [
      head,
      '// The navigator changes the screen with no animation: animation: "none".',
    ].join("\n");
  }
  const { enter, exit } =
    change.style === "push"
      ? REANIMATED_PUSH[change.direction]
      : { enter: "FadeIn", exit: "FadeOut" };
  return [
    head,
    "// With the navigator's own animation off (animation: \"none\"), each screen's root moves.",
    "",
    `// ${names.page}`,
    `<Animated.View style={{ flex: 1 }} exiting={${tuned(exit, change.transition)}}>`,
    "",
    `// ${names.to}`,
    `<Animated.View style={{ flex: 1 }} entering={${tuned(enter, change.transition)}}>`,
  ].join("\n");
};
