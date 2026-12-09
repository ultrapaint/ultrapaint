/**
 * An element's animations as code that moves the same way in an app (ADR 0012): React Native
 * Reanimated's, or Motion for React's. Each animation is a progress along its stops (0 at `from`,
 * 1 at `to`) driven by its transition, its repeat and its delay, and each field it moves is
 * interpolated from it over that field's stops: the pose the editor draws (`poseAt`) in code.
 * What sets each off is written too: entering plays as the screen does, a press from a `play()`
 * the pressed element calls, and leaving as the element's exit (Reanimated's `exiting`, Motion's
 * `exit`), each of its fields animated over its stops.
 */
import type { Animation } from "@ultrapaint/contracts/animation";
import {
  curveOf,
  durationOf,
  repeatOf,
  springPhysics,
  triggerOf,
} from "./animation.ts";
import {
  COLOR_FIELDS,
  type Field,
  type FieldStops,
  perspectiveOf,
  type Resolved,
  type Rgba,
  rgbaCss,
  stopTimes,
} from "./animation-pose.ts";
import { type NumberFormat, numberFormatOf } from "./number-format.ts";

const round = (n: number, places = 2) => Number(n.toFixed(places));

const seconds = (ms: number) => round(ms / 1000, 3);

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

const capital = (word: string) => word[0]?.toUpperCase() + word.slice(1);

const ESCAPED_RE = /[`\\$]/g;

/** Words put in a template literal as they read. */
const inTemplate = (text: string) => text.replace(ESCAPED_RE, (c) => `\\${c}`);

const literal = (field: Field, value: unknown) => {
  if (Array.isArray(value)) {
    return JSON.stringify(rgbaCss(value as unknown as Rgba));
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  return String(round(value as number, field === "opacity" ? 3 : 2));
};

const list = (values: readonly unknown[], field: Field) =>
  `[${values.map((v) => literal(field, v)).join(", ")}]`;

const times = (stops: FieldStops<unknown>) =>
  `[${stops.times.map((t) => round(t, 3)).join(", ")}]`;

/** The animated element's variables: its progress, one per animation, and its own name. */
interface Names {
  readonly base: string;
  readonly progress: (index: number) => string;
}

const namesOf = (name: string, count: number): Names => {
  const base = camel(name);
  return {
    base,
    progress: (i) => (count > 1 ? `${base}${i + 1}` : base),
  };
};

/** The order triggers set tracks off in: entering, then a press, then leaving. */
const TRIGGER_ORDER = { enter: 0, leave: 2, press: 1 } as const;

const triggerRank = (r: Resolved) => TRIGGER_ORDER[triggerOf(r.animation).kind];

/**
 * Which animation holds each field: the code reads the field from the one that started last, as
 * the editor draws it. Several on one field are chosen between in order of their starts, a press's
 * after the entrance's.
 */
const holdersOf = (resolved: readonly Resolved[], field: Field) =>
  resolved
    .filter((r) => r.fields[field])
    .sort(
      (a, b) =>
        triggerRank(a) - triggerRank(b) ||
        a.start - b.start ||
        a.index - b.index
    );

/** A press's tracks: those the press of element `node` sets off. */
interface Pressed {
  readonly node: string;
  readonly resolved: readonly Resolved[];
}

/**
 * An element's tracks by what sets them off: those driven by a progress (entering, and each press
 * in the order its first track comes), and those its exit animates.
 */
const byTrigger = (resolved: readonly Resolved[]) => {
  const presses: Pressed[] = [];
  for (const r of resolved) {
    const trigger = triggerOf(r.animation);
    if (trigger.kind !== "press") {
      continue;
    }
    const same = presses.find((p) => p.node === trigger.node);
    if (same) {
      (same.resolved as Resolved[]).push(r);
    } else {
      presses.push({ node: trigger.node, resolved: [r] });
    }
  }
  const kind = (r: Resolved) => triggerOf(r.animation).kind;
  return {
    entering: resolved.filter((r) => kind(r) === "enter"),
    leaving: resolved.filter((r) => kind(r) === "leave"),
    played: resolved.filter((r) => kind(r) !== "leave"),
    presses,
  };
};

const DECLARED_RE = /^const (\w+)/gm;

/** The names the code declares at its top level: what a name added to it must not be. */
const declaredIn = (lines: readonly string[]) =>
  new Set([...lines.join("\n").matchAll(DECLARED_RE)].map((m) => m[1]));

/**
 * The `play()` each press calls, its pressed element's handler named above it: `play` alone, or
 * one per pressed element, named after it; numbered from 2 when the name is taken, by another
 * press's or by anything else the code declares (`taken`).
 */
const playFunctions = (
  presses: readonly Pressed[],
  context: CodeContext,
  handler: string,
  body: (r: Resolved) => readonly string[],
  taken: Set<string | undefined>
) =>
  presses.flatMap(({ node, resolved }) => {
    const said = context.nameOf?.(node) ?? node;
    const base =
      presses.length > 1
        ? `play${capital(camel(said).replace(ELEMENT_RE, ""))}`
        : "play";
    let name = base;
    for (let n = 2; taken.has(name); n += 1) {
      name = `${base}${n}`;
    }
    taken.add(name);
    return [
      `// ${said}'s ${handler} calls it:`,
      `const ${name} = () => {`,
      ...resolved.flatMap(body).map((line) => `  ${line}`),
      "};",
    ];
  });

const ELEMENT_RE = /^element(?=[A-Z0-9])/;

// ── Reanimated ───────────────────────────────────────────────────────────────────────────────

/** One play of a transition towards `target` (0 or 1) through the animation's stops. */
const reanimatedPlay = (animation: Animation, target: 0 | 1) => {
  const t = animation.transition;
  if (t.type === "spring") {
    const { damping, mass, stiffness } = springPhysics(t);
    return `withSpring(${target}, { damping: ${round(damping)}, mass: ${mass}, stiffness: ${round(stiffness)} })`;
  }
  if (t.type === "instant") {
    return `withTiming(${target}, { duration: 0 })`;
  }
  const easing = `Easing.bezier(${curveOf(t).join(", ")})`;
  const length = durationOf(t);
  const stops = stopTimes(animation.via);
  const way = target === 1 ? stops.slice(1) : [...stops].reverse().slice(1);
  let from = target === 1 ? 0 : 1;
  const steps = way.map((to) => {
    const step = `withTiming(${round(to, 3)}, { duration: ${round(Math.abs(to - from) * length, 0)}, easing: ${easing} })`;
    from = to;
    return step;
  });
  return steps.length === 1
    ? (steps[0] as string)
    : `withSequence(${steps.join(", ")})`;
};

const hold = (target: 0 | 1, gap: number) =>
  `withDelay(${round(gap, 0)}, withTiming(${target}, { duration: 0 }))`;

/** The Reanimated call that drives an animation's progress: its plays, repeats and delay. */
export const reanimatedDrive = (animation: Animation) => {
  const { count, gap, mirror } = repeatOf(animation);
  const forward = reanimatedPlay(animation, 1);
  const plays = count === Number.POSITIVE_INFINITY ? -1 : count;
  let call = forward;
  if (count > 1 && mirror) {
    const back = reanimatedPlay(animation, 0);
    const cycle = [
      forward,
      ...(gap > 0 ? [hold(1, gap)] : []),
      back,
      ...(gap > 0 ? [hold(0, gap)] : []),
    ];
    const pairs = plays === -1 ? -1 : Math.floor(plays / 2);
    call = `withRepeat(withSequence(${cycle.join(", ")}), ${pairs})`;
    if (plays !== -1 && plays % 2 === 1) {
      call = `withSequence(${call}, ${forward})`;
    }
  } else if (count > 1) {
    const cycle = [
      "withTiming(0, { duration: 0 })",
      forward,
      ...(gap > 0 ? [hold(1, gap)] : []),
    ];
    call = `withRepeat(withSequence(${cycle.join(", ")}), ${plays})`;
  }
  const delay = animation.delay ?? 0;
  return delay > 0 ? `withDelay(${round(delay, 0)}, ${call})` : call;
};

/** One field interpolated from its animation's progress, in Reanimated. */
const reanimatedValue = (
  progress: string,
  field: Field,
  stops: FieldStops<unknown>
) => {
  if (COLOR_FIELDS.includes(field as (typeof COLOR_FIELDS)[number])) {
    return `interpolateColor(${progress}.value, ${times(stops)}, ${list(stops.values, field)})`;
  }
  const clamp = field === "opacity" ? ", Extrapolation.CLAMP" : "";
  return `interpolate(${progress}.value, ${times(stops)}, ${list(stops.values, field)}${clamp})`;
};

/**
 * A field read from whichever of its animations started last: a later one holds it once its
 * progress has left 0, in the order they start.
 */
const heldValue = (
  holders: readonly Resolved[],
  field: Field,
  names: Names,
  value: (progress: string, stops: FieldStops<unknown>) => string,
  started: (progress: string) => string,
  atRest: (value: unknown) => string = (v) => literal(field, v)
) => {
  const parts = holders.map((r) => ({
    progress: names.progress(r.index),
    stops: r.fields[field] as FieldStops<unknown>,
  }));
  const [first, ...later] = parts;
  const rest = restBefore(holders, field);
  if (!first) {
    return "";
  }
  const before =
    rest === undefined
      ? value(first.progress, first.stops)
      : `${started(first.progress)} ? ${value(first.progress, first.stops)} : ${atRest(rest)}`;
  return later.reduceRight(
    (earlier, p) =>
      `${started(p.progress)} ? ${value(p.progress, p.stops)} : ${earlier}`,
    before
  );
};

/**
 * What a field is before any of its holders plays, when only presses move it: as designed, as
 * the editor draws it until the press. Undefined when an entrance holds it first (its start pose
 * waits for it) or its designed value is not known.
 */
const restBefore = (holders: readonly Resolved[], field: Field) => {
  const [first] = holders;
  return first && triggerOf(first.animation).kind === "press"
    ? first.rest?.[field]
    : undefined;
};

const RN_TRANSFORM: Partial<Record<Field, string>> = {
  rotate: "rotate",
  rotateX: "rotateX",
  rotateY: "rotateY",
  scale: "scale",
  scaleX: "scaleX",
  scaleY: "scaleY",
  x: "translateX",
  y: "translateY",
};

const RN_STYLE: Partial<Record<Field, string>> = {
  borderColor: "borderColor",
  color: "color",
  fill: "backgroundColor",
  height: "height",
  opacity: "opacity",
  radius: "borderRadius",
  width: "width",
};

/** In the order a transform list turns them: moved, turned, then scaled. */
const TRANSFORM_ORDER: readonly Field[] = [
  "x",
  "y",
  "rotate",
  "rotateX",
  "rotateY",
  "scale",
  "scaleX",
  "scaleY",
];

const DEGREES = new Set<Field>(["rotate", "rotateX", "rotateY"]);

/** A text's words from its stops: the stop reached holds until the next. */
const switchedText = (
  progress: string,
  stops: FieldStops<unknown>,
  read: (p: string) => string,
  write: (words: string) => string = (words) => JSON.stringify(words)
) => {
  const pairs = stops.times.map((t, i) => ({ t, v: String(stops.values[i]) }));
  const [first, ...rest] = pairs;
  // The latest stop reached is tested first, so the words held are the last ones passed.
  return rest.reduce(
    (earlier, { t, v }) =>
      `${read(progress)} >= ${round(t, 3)} ? ${write(v)} : ${earlier}`,
    write(first?.v ?? "")
  );
};

const countWords = (number: string, format: NumberFormat) => {
  const group = format.group
    ? `.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ${JSON.stringify(format.group)})`
    : "";
  const fraction =
    format.decimals > 0
      ? `\${${JSON.stringify(format.decimal)}}\${fraction}`
      : "";
  return {
    lines: [
      `const [whole, fraction] = Math.abs(${number}).toFixed(${format.decimals}).split(".");`,
      `return \`${inTemplate(format.prefix)}\${${number} < 0 ? "-" : ""}\${whole${group}}${fraction}${inTemplate(format.suffix)}\`;`,
    ],
  };
};

/** A function, in the code, writing the count `n` with a text's decimals and separators. */
const NUMBER_IN_WORDS = [
  "const written = (decimals: number, group: string, decimal: string) => {",
  '  const [whole, fraction] = Math.abs(n).toFixed(decimals).split(".");',
  `  return \`\${n < 0 ? "-" : ""}\${whole.replace(/\\B(?=(\\d{3})+(?!\\d))/g, group)}\${fraction ? decimal + fraction : ""}\`;`,
  "};",
];

/** Words with the count written where their number is, or the words as they are without one. */
const countIn = (words: string) => {
  const format = numberFormatOf(words);
  if (!format) {
    return JSON.stringify(words);
  }
  const call = `written(${format.decimals}, ${JSON.stringify(format.group)}, ${JSON.stringify(format.decimal)})`;
  return `\`${inTemplate(format.prefix)}\${${call}}${inTemplate(format.suffix)}\``;
};

/**
 * What a count or a text change needs besides the fields: the text it counts in; and what a press
 * needs, the names of the elements of the page.
 */
export interface CodeContext {
  /** How the text writes its number, for a count. */
  readonly count?: NumberFormat;
  /** The name of an element of the element's page, by its id: the one whose press plays a track. */
  readonly nameOf?: (id: string) => string | undefined;
}

/** The element's animations as React Native Reanimated code. */
export const reanimatedCode = (
  name: string,
  resolved: readonly Resolved[],
  context: CodeContext = {}
) => {
  const { entering, leaving, played, presses } = byTrigger(resolved);
  const names = namesOf(name, played.length);
  const v = names.base;
  const started = (p: string) => `${p}.value !== 0`;
  const fieldValue = (field: Field) =>
    heldValue(
      holdersOf(played, field),
      field,
      names,
      (p, stops) => reanimatedValue(p, field, stops),
      started
    );
  const moved = (field: Field) => holdersOf(played, field).length > 0;
  const style = Object.entries(RN_STYLE)
    .filter(([field]) => moved(field as Field))
    .map(([field, key]) => `${key}: ${fieldValue(field as Field)}`);
  const transform = TRANSFORM_ORDER.filter(moved).map((field) =>
    DEGREES.has(field)
      ? `{ ${RN_TRANSFORM[field]}: \`\${${fieldValue(field)}}deg\` }`
      : `{ ${RN_TRANSFORM[field]}: ${fieldValue(field)} }`
  );
  if (moved("rotateX") || moved("rotateY")) {
    transform.unshift(`{ perspective: ${perspectiveOf(played)} }`);
  }
  if (transform.length > 0) {
    style.push(`transform: [\n      ${transform.join(",\n      ")},\n    ]`);
  }
  const lines = [
    `// ${name}`,
    ...played.map(
      (r) => `const ${names.progress(r.index)} = useSharedValue(0);`
    ),
  ];
  if (style.length > 0) {
    lines.push(
      `const ${v}Style = useAnimatedStyle(() => ({`,
      ...style.map((line) => `    ${line},`),
      "}));"
    );
  }
  const words = textCode(played, names, context, (p) => `${p}.value`);
  if (words) {
    lines.push(
      `const ${v}Text = useDerivedValue(() => {`,
      ...words.map((line) => `  ${line}`),
      "});",
      "// Shown on the UI thread by an Animated.createAnimatedComponent(TextInput), editable={false}:",
      `const ${v}TextProps = useAnimatedProps(() => ({ text: ${v}Text.value, defaultValue: ${v}Text.value }));`
    );
  }
  if (entering.length > 0) {
    lines.push(
      "// When the screen plays:",
      ...entering.map(
        (r) =>
          `${names.progress(r.index)}.value = ${reanimatedDrive(r.animation)};`
      )
    );
  }
  const exiting = reanimatedExiting(v, leaving);
  lines.push(
    ...playFunctions(
      presses,
      context,
      "onPress",
      (r) => [
        `${names.progress(r.index)}.value = 0;`,
        `${names.progress(r.index)}.value = ${reanimatedDrive(r.animation)};`,
      ],
      declaredIn([...lines, ...exiting])
    ),
    ...exiting
  );
  return lines.join("\n");
};

/** A field's value as Reanimated's style takes it: a turn in degrees, a colour as CSS. */
const reanimatedLiteral = (field: Field, value: unknown) =>
  DEGREES.has(field) ? `"${round(value as number)}deg"` : literal(field, value);

/**
 * The steps of one play of a field through its stops, forward from its first stop or back from
 * its last: an ease from stop to stop, a spring to each, an instant to its end.
 */
const reanimatedFieldSteps = (
  animation: Animation,
  field: Field,
  stops: FieldStops<unknown>,
  back: boolean
): string[] => {
  const t = animation.transition;
  const order = stops.values.map((_, i) => i);
  if (back) {
    order.reverse();
  }
  const at = (i: number) => reanimatedLiteral(field, stops.values[i]);
  const last = order.at(-1) ?? 0;
  if (t.type === "instant") {
    return [`withTiming(${at(last)}, { duration: 0 })`];
  }
  if (t.type === "spring") {
    const { damping, mass, stiffness } = springPhysics(t);
    return order
      .slice(1)
      .map(
        (i) =>
          `withSpring(${at(i)}, { damping: ${round(damping)}, mass: ${mass}, stiffness: ${round(stiffness)} })`
      );
  }
  const easing = `Easing.bezier(${curveOf(t).join(", ")})`;
  const length = durationOf(t);
  return order.slice(1).map((i, k) => {
    const from = stops.times[order[k] ?? 0] ?? 0;
    const span = Math.abs((stops.times[i] ?? 0) - from) * length;
    return `withTiming(${at(i)}, { duration: ${round(span, 0)}, easing: ${easing} })`;
  });
};

const sequenceOf = (steps: readonly string[]) =>
  steps.length === 1
    ? (steps[0] as string)
    : `withSequence(${steps.join(", ")})`;

/**
 * One field animated straight through its stops, as a layout animation takes it; then its repeat
 * (its gap left out) and its delay. A mirrored repeat through stops plays them back itself:
 * `withRepeat` reverses one animation, not a sequence.
 */
const reanimatedFieldDrive = (
  animation: Animation,
  field: Field,
  stops: FieldStops<unknown>
) => {
  const forward = reanimatedFieldSteps(animation, field, stops, false);
  let call = sequenceOf(forward);
  const { count, mirror } = repeatOf(animation);
  const plays = count === Number.POSITIVE_INFINITY ? -1 : count;
  if (count > 1 && mirror && forward.length > 1) {
    const back = reanimatedFieldSteps(animation, field, stops, true);
    const pairs = plays === -1 ? -1 : Math.floor(plays / 2);
    call = `withRepeat(${sequenceOf([...forward, ...back])}, ${pairs})`;
    if (plays !== -1 && plays % 2 === 1) {
      call = `withSequence(${[call, ...forward].join(", ")})`;
    }
  } else if (count > 1) {
    call = `withRepeat(${call}, ${plays}${mirror ? ", true" : ""})`;
  }
  const delay = animation.delay ?? 0;
  return delay > 0 ? `withDelay(${round(delay, 0)}, ${call})` : call;
};

/**
 * The tracks set off by its page leaving, as a Reanimated layout animation its view takes as
 * `exiting`: each field from where it rests, through its stops, on the track that holds it.
 */
const reanimatedExiting = (v: string, leaving: readonly Resolved[]) => {
  if (leaving.length === 0) {
    return [];
  }
  const initial: string[] = [];
  const animations: string[] = [];
  const initialTransform: string[] = [];
  const animatedTransform: string[] = [];
  const holderOf = (field: Field) => holdersOf(leaving, field).at(-1);
  for (const [field, key] of Object.entries(RN_STYLE) as [Field, string][]) {
    const holder = holderOf(field);
    const stops = holder?.fields[field] as FieldStops<unknown> | undefined;
    if (holder && stops) {
      initial.push(`${key}: ${reanimatedLiteral(field, stops.values[0])}`);
      animations.push(
        `${key}: ${reanimatedFieldDrive(holder.animation, field, stops)}`
      );
    }
  }
  const turned = TRANSFORM_ORDER.filter((f) => holderOf(f) !== undefined);
  if (turned.includes("rotateX") || turned.includes("rotateY")) {
    const perspective = `{ perspective: ${perspectiveOf(leaving)} }`;
    initialTransform.push(perspective);
    animatedTransform.push(perspective);
  }
  for (const field of turned) {
    const holder = holderOf(field) as Resolved;
    const stops = holder.fields[field] as FieldStops<unknown>;
    const key = RN_TRANSFORM[field];
    initialTransform.push(
      `{ ${key}: ${reanimatedLiteral(field, stops.values[0])} }`
    );
    animatedTransform.push(
      `{ ${key}: ${reanimatedFieldDrive(holder.animation, field, stops)} }`
    );
  }
  if (initialTransform.length > 0) {
    initial.push(`transform: [${initialTransform.join(", ")}]`);
    animations.push(`transform: [${animatedTransform.join(", ")}]`);
  }
  return [
    `// As it leaves the screen, its Animated.View's exiting={${v}Exiting}:`,
    `const ${v}Exiting = () => {`,
    `  "worklet";`,
    "  return {",
    `    initialValues: { ${initial.join(", ")} },`,
    `    animations: { ${animations.join(", ")} },`,
    "  };",
    "};",
    ...wordsStay(leaving),
  ];
};

/** What an exit cannot animate: a text's words, which stay as they are while it leaves. */
const wordsStay = (leaving: readonly Resolved[]) =>
  leaving.some((r) => r.fields.text || r.fields.count)
    ? ["// Its words stay as they are while it leaves."]
    : [];

/** The body of the function that gives a text's words, or none when its words stay. */
const textCode = (
  resolved: readonly Resolved[],
  names: Names,
  context: CodeContext,
  read: (progress: string) => string
): string[] | undefined => {
  // Each read from whichever of its tracks started last, as the fields are.
  const started = (p: string) => `${read(p)} !== 0`;
  const texts = holdersOf(resolved, "text");
  const counts = holdersOf(resolved, "count");
  const number =
    counts.length > 0
      ? heldValue(
          counts,
          "count",
          names,
          (p, stops) =>
            `interpolate(${read(p)}, ${times(stops)}, ${list(stops.values, "count")})`,
          started
        )
      : undefined;
  if (texts.length > 0) {
    // Words holding a number show the count in it, written as those words write it.
    const write =
      number === undefined ? (said: string) => JSON.stringify(said) : countIn;
    const words = heldValue(
      texts,
      "text",
      names,
      (p, stops) => switchedText(p, stops, read, write),
      started,
      (v) => write(String(v))
    );
    return number === undefined
      ? [`return ${words};`]
      : [`const n = ${number};`, ...NUMBER_IN_WORDS, `return ${words};`];
  }
  if (number !== undefined && context.count) {
    return [`const n = ${number};`, ...countWords("n", context.count).lines];
  }
};
// ── Motion ───────────────────────────────────────────────────────────────────────────────────

/**
 * An animation's transition as Motion's options for its progress, or for a field animated over
 * its own stops' `times`: its repeat and delay with it.
 */
export const motionOptions = (
  animation: Animation,
  stops: readonly number[] | undefined = animation.via?.length
    ? stopTimes(animation.via)
    : undefined
) => {
  const t = animation.transition;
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
    if (stops && stops.length > 2) {
      parts.push(`times: [${stops.map((x) => round(x, 3)).join(", ")}]`);
    }
  } else {
    parts.push("duration: 0");
  }
  const { count, gap, mirror } = repeatOf(animation);
  if (count > 1) {
    parts.push(
      `repeat: ${count === Number.POSITIVE_INFINITY ? "Infinity" : count - 1}`
    );
    if (mirror) {
      parts.push(`repeatType: "mirror"`);
    }
    if (gap > 0) {
      parts.push(`repeatDelay: ${seconds(gap)}`);
    }
  }
  const delay = animation.delay ?? 0;
  if (delay > 0) {
    parts.push(`delay: ${seconds(delay)}`);
  }
  return `{ ${parts.join(", ")} }`;
};

const MOTION_STYLE: Partial<Record<Field, string>> = {
  borderColor: "borderColor",
  color: "color",
  fill: "backgroundColor",
  height: "height",
  opacity: "opacity",
  radius: "borderRadius",
  rotate: "rotate",
  rotateX: "rotateX",
  rotateY: "rotateY",
  scale: "scale",
  scaleX: "scaleX",
  scaleY: "scaleY",
  width: "width",
  x: "x",
  y: "y",
};

/** What an ease's progress is animated through: its stops, or straight to 1. */
const motionTarget = (animation: Animation) =>
  animation.transition.type === "ease" && animation.via?.length
    ? `[${stopTimes(animation.via)
        .map((t) => round(t, 3))
        .join(", ")}]`
    : "1";

/** The element's animations as Motion for React (`motion/react`). */
export const motionCode = (
  name: string,
  resolved: readonly Resolved[],
  context: CodeContext = {}
) => {
  const { entering, leaving, played, presses } = byTrigger(resolved);
  const names = namesOf(name, played.length);
  const v = names.base;
  const started = (p: string) => `${p}.get() !== 0`;
  const lines = [
    `// ${name}`,
    ...played.map(
      (r) => `const ${names.progress(r.index)} = useMotionValue(0);`
    ),
  ];
  const style: string[] = [];
  for (const [field, key] of Object.entries(MOTION_STYLE) as [
    Field,
    string,
  ][]) {
    const holders = holdersOf(played, field);
    if (holders.length === 0) {
      continue;
    }
    const own = `${v}${capital(key)}`;
    if (holders.length === 1 && restBefore(holders, field) === undefined) {
      const r = holders[0] as Resolved;
      const stops = r.fields[field] as FieldStops<unknown>;
      const clamp = field === "opacity" ? "" : ", { clamp: false }";
      lines.push(
        `const ${own} = useTransform(${names.progress(r.index)}, ${times(stops)}, ${list(stops.values, field)}${clamp});`
      );
    } else {
      const value = heldValue(
        holders,
        field,
        names,
        (p, stops) =>
          `transform(${p}.get(), ${times(stops)}, ${list(stops.values, field)})`,
        started
      );
      lines.push(`const ${own} = useTransform(() => ${value});`);
    }
    style.push(`${key}: ${own}`);
  }
  if (
    holdersOf(played, "rotateX").length + holdersOf(played, "rotateY").length >
    0
  ) {
    style.push(`transformPerspective: ${perspectiveOf(played)}`);
  }
  const words = textCode(played, names, context, (p) => `${p}.get()`);
  if (words) {
    lines.push(
      `const ${v}Text = useTransform(() => {`,
      ...words
        .map((line) => line.replace(/\binterpolate\(/g, "transform("))
        .map((line) => `  ${line}`),
      "});"
    );
  }
  if (entering.length > 0) {
    lines.push(
      "useEffect(() => {",
      "  const controls = [",
      ...entering.map(
        (r) =>
          `    animate(${names.progress(r.index)}, ${motionTarget(r.animation)}, ${motionOptions(r.animation)}),`
      ),
      "  ];",
      "  return () => controls.forEach((c) => c.stop());",
      "}, []);"
    );
  }
  lines.push(
    ...playFunctions(
      presses,
      context,
      "onClick",
      (r) => [
        `${names.progress(r.index)}.set(0);`,
        `animate(${names.progress(r.index)}, ${motionTarget(r.animation)}, ${motionOptions(r.animation)});`,
      ],
      declaredIn(lines)
    )
  );
  const exit = motionExit(leaving);
  const props = [
    ...(style.length > 0 ? [`style={{ ${style.join(", ")} }}`] : []),
    ...(exit ? [exit] : []),
  ];
  lines.push(
    "",
    ...(exit
      ? [
          "// It leaves inside <AnimatePresence>, which plays its exit before taking it off.",
          ...wordsStay(leaving),
        ]
      : []),
    `<motion.div${props.map((p) => ` ${p}`).join("")}>${words ? `{${v}Text}` : ""}</motion.div>`
  );
  return lines.join("\n");
};

/**
 * The tracks set off by its page leaving, as Motion's `exit`: each field's stops as keyframes on
 * the transition of the track that holds it, one transition for all when they share it.
 */
const motionExit = (leaving: readonly Resolved[]) => {
  const fields: string[] = [];
  const transitions: { key: string; options: string }[] = [];
  for (const [field, key] of Object.entries(MOTION_STYLE) as [
    Field,
    string,
  ][]) {
    const holder = holdersOf(leaving, field).at(-1);
    const stops = holder?.fields[field] as FieldStops<unknown> | undefined;
    if (holder && stops) {
      // Motion springs between two values only: a spring's stops are left out of it.
      const values =
        holder.animation.transition.type === "spring" && stops.values.length > 2
          ? [stops.values[0], stops.values.at(-1)]
          : stops.values;
      fields.push(`${key}: ${list(values, field)}`);
      transitions.push({
        key,
        options: motionOptions(holder.animation, stops.times),
      });
    }
  }
  if (fields.length === 0) {
    return;
  }
  const [first] = transitions;
  const shared = transitions.every((t) => t.options === first?.options);
  const transition = shared
    ? (first?.options ?? "{}")
    : `{ ${transitions.map((t) => `${t.key}: ${t.options}`).join(", ")} }`;
  if (
    holdersOf(leaving, "rotateX").length +
      holdersOf(leaving, "rotateY").length >
    0
  ) {
    fields.push(`transformPerspective: ${perspectiveOf(leaving)}`);
  }
  return `exit={{ ${fields.join(", ")}, transition: ${transition} }}`;
};
