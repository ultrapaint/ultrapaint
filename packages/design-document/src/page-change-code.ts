/**
 * A page change as code (ADR 0012): for the web, a View Transition the press starts, its type
 * naming the change so its CSS holds for it alone; for React Native, Reanimated's entering and
 * exiting layout animations on the two screens' roots. Both move on the same transition the
 * editor plays (`springPhysics`, the ease's curve), so the change looks in the app as it does on
 * the Stage. A cut is a plain navigation in either. A morph names each element both pages share
 * the same on either page: a `view-transition-name` the View Transition moves from one to the
 * other, and Reanimated's shared transition tag.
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
  /**
   * A morph's elements both pages share, each as named on the page left (`from`) and on the page
   * shown next (`to`), in the next page's order.
   */
  readonly shared?: readonly { readonly from: string; readonly to: string }[];
  /** The page shown next. */
  readonly to: string;
}

/** Names a view transition or a tag cannot take: CSS's own keywords. */
const RESERVED = new Set(["auto", "match-element", "none", "root"]);
const NOT_A_WORD = /[^a-z0-9]+/g;
const EDGE_DASHES = /^-+|-+$/g;
const STARTS_WITH_A_LETTER = /^[a-z]/;

/**
 * The name each shared element goes by on both pages, from its name on the page left: lower case
 * words joined by hyphens, each its own.
 */
const tagsOf = (shared: ChangeNames["shared"] = []) => {
  const used = new Set<string>();
  return shared.map((pair, i) => {
    const words = pair.from
      .normalize("NFKD")
      .toLowerCase()
      .replace(NOT_A_WORD, "-")
      .replace(EDGE_DASHES, "");
    const base = STARTS_WITH_A_LETTER.test(words) ? words : `shared-${i + 1}`;
    let tag = base;
    for (let n = 2; used.has(tag) || RESERVED.has(tag); n += 1) {
      tag = `${base}-${n}`;
    }
    used.add(tag);
    return { ...pair, tag };
  });
};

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

/** A prime under 2³¹: a hash kept below it stays exact through each step. */
const HASH_PRIME = 2_147_483_647;

/** A short name that is the same for the same words, in base 36. */
const shortHash = (words: string) => {
  let hash = 7;
  for (let i = 0; i < words.length; i += 1) {
    hash = (hash * 31 + words.charCodeAt(i)) % HASH_PRIME;
  }
  return hash.toString(36);
};

/**
 * The type a View Transition is started with, which its CSS is scoped to: the change's style and
 * a name for its timing, so that two links changing the same way on other timings keep their own
 * CSS in one app, and links timed alike share it.
 */
const typeOf = (change: Change, timing: ReturnType<typeof cssTiming>) => {
  const timed = shortHash(`${timing.duration} ${timing.easing}`);
  switch (change.style) {
    case "push":
      return `push-${change.direction}-${timed}`;
    case "morph":
      return `morph-${timed}`;
    default:
      return `fade-${timed}`;
  }
};

/** What a change does, said in a few words for the code's first line. */
const said = (change: Change, names: ChangeNames) => {
  switch (change.style) {
    case "cut":
      return "at once";
    case "push":
      return `with a push ${change.direction}`;
    case "morph":
      return names.shared?.length
        ? "with a morph"
        : "with a morph, a fade as the pages share nothing";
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
  const head = `// Pressing ${names.pressed} on ${names.page} goes to ${names.to} ${said(change, names)}.`;
  const go = `goTo(${JSON.stringify(names.href)})`;
  if (change.style === "cut") {
    return [head, `onClick={() => ${go}}`].join("\n");
  }
  const timing = cssTiming(change.transition);
  const { duration, easing } = timing;
  const type = typeOf(change, timing);
  const tags = change.style === "morph" ? tagsOf(names.shared) : [];
  const lines = [
    head,
    "onClick={() =>",
    "  document.startViewTransition",
    `    ? document.startViewTransition({ update: () => ${go}, types: [${JSON.stringify(type)}] })`,
    `    : ${go}`,
    "}",
  ];
  if (tags.length > 0) {
    lines.push(
      "",
      "// Each element both pages share, marked the same on either page:",
      ...tags.map(
        (t) =>
          `// ${t.from} on ${names.page} and ${t.to} on ${names.to}: data-morph=${JSON.stringify(t.tag)}`
      )
    );
  }
  lines.push("", "/* CSS */");
  const scope = `html:active-view-transition-type(${type})`;
  if (tags.length > 0) {
    lines.push(
      ...tags.map(
        (t) =>
          `${scope} [data-morph=${JSON.stringify(t.tag)}] { view-transition-name: ${t.tag}; }`
      ),
      `${scope}::view-transition-group(*),`,
      `${scope}::view-transition-old(*),`,
      `${scope}::view-transition-new(*) {`,
      `  animation-duration: ${duration};`,
      `  animation-timing-function: ${easing};`,
      "}"
    );
  } else if (change.style === "push") {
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
  const head = `// Pressing ${names.pressed} on ${names.page} goes to ${names.to} ${said(change, names)}.`;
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
  const tags = change.style === "morph" ? tagsOf(names.shared) : [];
  const shared = (name: string) =>
    `<Animated.View sharedTransitionTag=${JSON.stringify(name)} sharedTransitionStyle={morph}>`;
  return [
    head,
    tags.length > 0
      ? "// With the navigator's own animation off (animation: \"none\"), each screen's root fades and each element both share moves from one to the other."
      : "// With the navigator's own animation off (animation: \"none\"), each screen's root moves.",
    ...(tags.length > 0
      ? ["", ...sharedTransitionCode(change.transition)]
      : []),
    "",
    `// ${names.page}`,
    `<Animated.View style={{ flex: 1 }} exiting={${tuned(exit, change.transition)}}>`,
    ...tags.flatMap((t) => [`// ${t.from}`, shared(t.tag)]),
    "",
    `// ${names.to}`,
    `<Animated.View style={{ flex: 1 }} entering={${tuned(enter, change.transition)}}>`,
    ...tags.flatMap((t) => [`// ${t.to}`, shared(t.tag)]),
  ].join("\n");
};

/** What a shared element's box moves with in Reanimated: the change's spring, ease or none. */
const settleTo = (value: string, t: Transition) => {
  if (t.type === "spring") {
    const { damping, mass, stiffness } = springPhysics(t);
    return `withSpring(${value}, { damping: ${round(damping, 2)}, mass: ${mass}, stiffness: ${round(stiffness, 2)} })`;
  }
  const timing =
    t.type === "instant"
      ? "{ duration: 0 }"
      : `{ duration: ${Math.round(durationOf(t))}, easing: Easing.bezier(${curveOf(t).join(", ")}) }`;
  return `withTiming(${value}, ${timing})`;
};

/** Reanimated's shared transition a morph moves each shared element's box with. */
const sharedTransitionCode = (t: Transition) => [
  "const morph = SharedTransition.custom((values) => {",
  '  "worklet";',
  "  return {",
  ...(
    [
      ["originX", "targetOriginX"],
      ["originY", "targetOriginY"],
      ["width", "targetWidth"],
      ["height", "targetHeight"],
    ] as const
  ).map(
    ([field, target]) => `    ${field}: ${settleTo(`values.${target}`, t)},`
  ),
  "  };",
  "});",
];
