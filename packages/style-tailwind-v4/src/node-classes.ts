/**
 * A node's look as Tailwind v4 utilities (ADR 0013): the classes the inspector's Code tab writes
 * and the rules agents implement a page by (`code-rules.ts`) describe. What a node's fields mean
 * is `@ultrapaint/design-document/css`'s, which gives the node's declarations at each breakpoint
 * with tokens kept by name; this writes each declaration as the utility that sets it, several as
 * the one that sets them all (`flex-1`, `px-2`, `text-lg` with its line height), CSS no utility
 * says as an arbitrary property (`[mask-size:100%_100%]`), and the breakpoints as Tailwind's
 * variants (`md:`, `max-md:`). The JSX around the classes is the design document's own
 * (`@ultrapaint/design-document/code`). Pure.
 */
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type {
  ClassWriter,
  Declarations,
  DeclaredValue,
  StyleAt,
} from "@ultrapaint/contracts/node-style";
import {
  lineHeightName,
  spacingBasePx,
  spacingStepAt,
  variableOf,
} from "@ultrapaint/contracts/token-table";
import { blurOfFilter, ORIGIN_CSS } from "@ultrapaint/design-document/css";
import {
  type FillLayer,
  type FillStop,
  fillCss,
  fillLayers,
  type GradientLayer,
  gradientHeadCss,
  type ImageFit,
  type ImageLayer,
  placedInPercent,
  resolveFillTokens,
  SIDE_DEGREES,
  stopPositions,
} from "@ultrapaint/design-document/fill";
import { shadowsOf } from "@ultrapaint/design-document/shadow";
import { isToken, tokenName } from "@ultrapaint/design-document/tokens";
import {
  BORDER_SIDE_UTILITIES,
  COLOR_KEYWORDS,
  colorNamespaces,
  lengthKeywords,
  POSITION_UTILITIES,
  printArbitrary,
  printClass,
  weightStepOf,
} from "./utilities.ts";

const UPPER_RE = /[A-Z]/g;
const NUMBER_RE = /^-?\d*\.?\d+$/;
const KEYWORD_HEAD_RE = /^(?:flex|space)-/;

/** Values a declaration starts at, which need no class: a reset leaves them so. */
const INITIAL: Record<string, string> = {
  borderColor: "currentColor",
  flexDirection: "row",
  flexGrow: "0",
  flexWrap: "nowrap",
};

/** A utility and the properties it sets, which say what a breakpoint's class takes over from. */
interface Utility {
  readonly cls: string;
  readonly sets: readonly string[];
}

interface Scale {
  /** Pixels of one spacing step, `--spacing`. */
  readonly step: number;
}

/** The declarations of a node not written yet, which a utility setting several takes from. */
type Rest = Map<string, DeclaredValue>;

type Rule = (value: DeclaredValue, rest: Rest, scale: Scale) => Utility[];

const one = (cls: string, ...sets: string[]): Utility[] => [{ cls, sets }];

/** CSS in an arbitrary value, with the type Tailwind is to read it as when it could read another. */
const arbitrary = (prefix: string, value: string, type?: string) =>
  `${prefix}-${printArbitrary(value, type)}`;

/** A declared value as CSS: a token as its variable, a number as pixels. */
const cssOf = (value: DeclaredValue): string => {
  if (typeof value === "number") {
    return `${value}px`;
  }
  return isToken(value) ? `var(${variableOf(tokenName(value))})` : value;
};

/** A declaration no utility says, as Tailwind's arbitrary property: `[mask-size:100%_100%]`. */
const arbitraryProperty = (
  property: string,
  value: DeclaredValue
): Utility[] => {
  const name = property.replace(UPPER_RE, (c) => `-${c.toLowerCase()}`);
  return one(printArbitrary(cssOf(value), name), property);
};

/**
 * A token as a utility. A token of the namespace the utility reads (`$color-primary` for `bg`)
 * is the utility Tailwind generates from it, `bg-primary`; one of another namespace is still
 * the variable, `bg-(--radius-lg)`, with the type Tailwind is to read it as when it could read
 * another (`text-(length:--x)` is a size, not a colour).
 */
const fromToken = (
  prefix: string,
  token: string,
  namespaces: readonly string[],
  type?: string
) => {
  const name = tokenName(token);
  const namespace = namespaces.find((ns) => name.startsWith(`${ns}-`));
  if (namespace !== undefined) {
    return `${prefix}-${name.slice(namespace.length + 1)}`;
  }
  return type === undefined
    ? `${prefix}-(--${name})`
    : `${prefix}-(${type}:--${name})`;
};

/**
 * A length on the spacing scale: a number is the step it lands on (16 over a 4px base is `4`)
 * and pixels only when it is off the scale, which is what brackets say, as the briefing asks of
 * agents. A keyword only where the utility takes it (`w-full`, but `gap-[100%]`).
 */
const spacing = (
  prefix: string,
  value: DeclaredValue,
  scale: Scale
): string => {
  if (typeof value === "number") {
    const step = spacingStepAt(value, scale.step);
    return step === null
      ? arbitrary(prefix, `${value}px`)
      : `${prefix}-${step}`;
  }
  if (value.trim() === "0") {
    return `${prefix}-0`;
  }
  const keyword = lengthKeywords(prefix).keyword(value);
  if (keyword !== undefined) {
    return `${prefix}-${keyword}`;
  }
  return isToken(value)
    ? fromToken(prefix, value, ["spacing", "container"])
    : arbitrary(prefix, value);
};

/** A spacing class that may go below zero, as a margin can: `-mt-2`. */
const signedSpacing = (
  prefix: string,
  value: DeclaredValue,
  scale: Scale
): string =>
  typeof value === "number" && value < 0
    ? `-${spacing(prefix, -value, scale)}`
    : spacing(prefix, value, scale);

const length =
  (prefix: string, property: string): Rule =>
  (value, _rest, scale) =>
    one(spacing(prefix, value, scale), property);

const color =
  (prefix: string, property: string): Rule =>
  (value) => {
    const text = String(value).trim();
    const keyword = COLOR_KEYWORDS.keyword(text);
    if (keyword !== undefined) {
      return one(`${prefix}-${keyword}`, property);
    }
    return one(
      isToken(text)
        ? fromToken(
            prefix,
            text,
            // A token's prefix without its dash is the namespace `fromToken` takes.
            colorNamespaces(prefix).map((ns) => ns.slice(0, -1))
          )
        : arbitrary(prefix, text),
      property
    );
  };

// ---- A fill in layers (ADR 0009) ----

/**
 * What each part of a fill sets, as the breakpoints compare them: a gradient's stops each on its
 * own, so that a breakpoint's fill with no middle stop bounds the one of the base.
 */
const BG_COLOR = "backgroundColor";
const BG_IMAGE = "backgroundImage";
/** What the `background` shorthand sets besides, which no gradient's utilities do. */
const BG_REST = ["backgroundPosition", "backgroundSize", "backgroundRepeat"];
const VAR_RE = /^var\(/i;
/** What would make a file's `url()` quoted: a space, a bracket, a quote, a backslash. */
const QUOTED_URL_RE = /[\s()'"\\]/g;

/**
 * A side or corner as Tailwind's `bg-linear-to-*` names it, by the angle the codec gives it:
 * `to top right` is `tr`.
 */
const SIDE_SUFFIX: Readonly<Record<number, string>> = {
  0: "t",
  45: "tr",
  90: "r",
  135: "br",
  180: "b",
  225: "bl",
  270: "l",
  315: "tl",
};

/** The colour spaces Tailwind names as a gradient's modifier; its default, oklab, needs none. */
const NAMED_SPACES = new Set(["srgb", "hsl", "oklch"]);
const INTEGER_RE = /^-?\d+$/;

/** A gradient's colour space as a modifier of its utility: `/oklch`, `/[in_display-p3]`. */
const modifierOf = (interpolation: string) => {
  if (interpolation === "oklab") {
    return "";
  }
  return NAMED_SPACES.has(interpolation)
    ? `/${interpolation}`
    : `/${printArbitrary(`in ${interpolation}`)}`;
};

/** A whole number of degrees as a utility's value, below zero as its negative: `-bg-conic-45`. */
const degreesClass = (prefix: string, angle: number, modifier: string) =>
  angle < 0
    ? `-${prefix}-${-angle}${modifier}`
    : `${prefix}-${angle}${modifier}`;

/**
 * A gradient's own utility where Tailwind names one for how it runs (`bg-linear-45`,
 * `bg-linear-to-r`, `bg-radial`, `bg-conic-90`), the colour space as its modifier; none for an
 * angle in a fraction of a degree, a radial one's shape or a conic one's centre.
 */
const namedPosition = (
  layer: GradientLayer,
  interpolation: string
): string | null => {
  const { angle, geometry, shape, side } = layer;
  if (angle !== undefined && !INTEGER_RE.test(String(angle))) {
    return null;
  }
  const modifier = modifierOf(interpolation);
  if (shape === "linear") {
    const suffix = SIDE_SUFFIX[SIDE_DEGREES[side ?? "to bottom"] ?? -1];
    if (angle !== undefined) {
      return degreesClass("bg-linear", angle, modifier);
    }
    return suffix === undefined ? null : `bg-linear-to-${suffix}${modifier}`;
  }
  if (geometry !== undefined) {
    return null;
  }
  if (shape === "radial") {
    return `bg-radial${modifier}`;
  }
  return angle === undefined || angle === 0
    ? `bg-conic${modifier}`
    : degreesClass("bg-conic", angle, modifier);
};

/**
 * The utility that sets how a gradient runs. One that names its colour space is Tailwind's own
 * (`bg-linear-45`, `bg-radial`, `bg-conic-90/oklch`), which mixes in oklab unless told otherwise;
 * one that names none is mixed as CSS mixes it, which only an arbitrary value says
 * (`bg-linear-[90deg]`).
 */
const gradientPosition = (layer: GradientLayer): string =>
  (layer.interpolation === undefined
    ? null
    : namedPosition(layer, layer.interpolation)) ??
  `bg-${layer.shape}-${printArbitrary(withVariables(gradientHeadCss(layer, true)))}`;

/** A fill's tokens as the variables Tailwind declares them as, for an arbitrary value. */
const withVariables = (css: string) =>
  resolveFillTokens(css, (name) => `var(${variableOf(name)})`);

/**
 * A colour of a fill as its utility reads it: a token by its name, anything else as CSS whose
 * tokens are their variables, as the canvas draws a fill (`color-mix(in srgb, $color-primary
 * 50%, …)`).
 */
const fillColorCss = (value: string) =>
  isToken(value) ? value : withVariables(value);

/** A stop's colour as its utility: `from-primary`, `via-transparent`, `to-[#ff0000]`. */
const stopColor = (prefix: string, raw: string) => {
  const value = fillColorCss(raw);
  const keyword = COLOR_KEYWORDS.keyword(value);
  if (keyword !== undefined) {
    return `${prefix}-${keyword}`;
  }
  return isToken(value)
    ? fromToken(
        prefix,
        value,
        colorNamespaces(prefix).map((ns) => ns.slice(0, -1))
      )
    : arbitrary(prefix, value);
};

/** Where Tailwind puts each of `from`, `via` and `to` unless told: 0%, 50% and 100%. */
const DEFAULT_AT: Record<string, number> = { from: 0, to: 100, via: 50 };

/**
 * A gradient of two or three stops placed in percent as Tailwind's own utilities; null for one
 * they cannot say.
 */
const namedGradient = (layer: GradientLayer): Utility[] | null => {
  const { stops } = layer;
  if (stops.length > 3 || !placedInPercent(stops, layer.shape)) {
    return null;
  }
  const drawn = stopPositions(stops, layer.shape);
  const names = stops.length === 2 ? ["from", "to"] : ["from", "via", "to"];
  const stopUtilities = (gradientStop: FillStop, i: number): Utility[] => {
    const part = names[i] ?? "to";
    const position = drawn[i] ?? 0;
    const hue = one(stopColor(part, gradientStop.color), `gradient-${part}`);
    if (position === DEFAULT_AT[part]) {
      return hue;
    }
    // Tailwind's bare position takes no number below zero.
    const cls =
      Number.isInteger(position) && position >= 0
        ? `${part}-${position}%`
        : arbitrary(part, `${position}%`);
    return [...hue, ...one(cls, `gradient-${part}-position`)];
  };
  return [
    ...one(gradientPosition(layer), BG_IMAGE),
    ...stops.flatMap(stopUtilities),
  ];
};

/** An image's fit as Tailwind's `background-size` utility. */
const BG_SIZES: Record<ImageFit, string> = {
  contain: "bg-contain",
  cover: "bg-cover",
  fill: "bg-size-[100%_100%]",
};

/** A character as a URL writes it, in UTF-8: `(` is `%28`, a no-break space `%C2%A0`. */
const percentEncoded = (c: string) =>
  Array.from(
    new TextEncoder().encode(c),
    (byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`
  ).join("");

/**
 * A layer with its file as a class can hold it, unquoted: a space, a bracket, a quote or a
 * backslash written as the URL says it (`%20`, `%28`). Tailwind keeps an underscore inside a
 * `url()`, and a quote in a class is escaped by JSX and HTML, which Tailwind's scanner does not
 * undo.
 */
const forClass = (layer: FillLayer): FillLayer =>
  layer.kind === "image"
    ? { ...layer, src: layer.src.replace(QUOTED_URL_RE, percentEncoded) }
    : layer;

/**
 * An image (ADR 0009) as Tailwind's own utilities: its file, `bg-[url(…)]`, then, at a fit,
 * `bg-center`, its size and `bg-no-repeat`.
 */
const namedImage = (layer: ImageLayer): Utility[] => [
  ...one(
    arbitrary("bg", fillCss([{ kind: "image", src: layer.src }]) ?? ""),
    BG_IMAGE
  ),
  ...(layer.fit === undefined
    ? []
    : [
        ...one("bg-center", "backgroundPosition"),
        ...one(BG_SIZES[layer.fit], "backgroundSize"),
        ...one("bg-no-repeat", "backgroundRepeat"),
      ]),
];

/** A fill's colour, under its gradients or alone, as its `bg` utility. */
const bgColor = (value: string) =>
  color("bg", BG_COLOR)(fillColorCss(value), new Map(), { step: 0 });

/**
 * A fill (ADR 0009): a colour as its `bg` utility; a gradient, over a colour or not, as Tailwind's
 * gradient utilities (`bg-linear-to-r from-primary to-accent`); what they cannot say (more stops
 * than from, via and to hold, several gradients) as one arbitrary `bg-[…]`, its tokens as their
 * variables; an image as `bg-[url(…)]` and its fit's utilities, or, among other images, in the
 * shorthand (ADR 0009); a fill the editor cannot read, as it is.
 */
const background: Rule = (value) => {
  const layers = fillLayers(String(value)).map(forClass);
  const [only] = layers;
  if (layers.length === 1 && only?.kind === "color") {
    return bgColor(only.color);
  }
  const bottom = layers.at(-1);
  const images = bottom?.kind === "color" ? layers.slice(0, -1) : layers;
  // A variable under images may hold another image as well as a colour.
  const varUnder =
    layers.length > 1 && bottom?.kind === "color" && VAR_RE.test(bottom.color);
  // A picture among other images: only the shorthand says each one's size, place and repeat.
  const imageAmongImages =
    images.length > 1 && images.some((l) => l.kind === "image");
  if (
    layers.length === 0 ||
    layers.some((l) => l.kind === "css") ||
    varUnder ||
    imageAmongImages
  ) {
    // Tailwind reads `bg-[…]` as a colour or as images, never as images over a colour. A fill
    // with a picture is written from its layers, its files as a class holds them.
    const pictured =
      layers.some((l) => l.kind === "image") &&
      !layers.some((l) => l.kind === "css");
    return one(
      printArbitrary(
        withVariables(pictured ? (fillCss(layers) ?? "") : String(value)),
        "background"
      ),
      BG_COLOR,
      BG_IMAGE,
      ...BG_REST
    );
  }
  const under = bottom?.kind === "color" ? bgColor(bottom.color) : [];
  const [first] = images;
  if (images.length === 1 && first?.kind === "image") {
    return [...namedImage(first), ...under];
  }
  const named =
    images.length === 1 && first?.kind === "gradient"
      ? namedGradient(first)
      : null;
  if (named) {
    return [...named, ...under];
  }
  // A colour above the bottom one is an image, a gradient of that colour alone.
  const css = fillCss(images, { bottom: false }) ?? "";
  return [...one(arbitrary("bg", withVariables(css)), BG_IMAGE), ...under];
};

/**
 * A keyword Tailwind names a utility after, of `values` (`items-center`, `justify-between` for
 * `space-between`, `items-start` for `flex-start`); anything else as CSS.
 */
const named =
  (property: string, prefix: string, values: string): Rule =>
  (value) => {
    const text = String(value);
    return values.split(" ").includes(text)
      ? one(`${prefix}-${text.replace(KEYWORD_HEAD_RE, "")}`, property)
      : arbitraryProperty(property, value);
  };

// ---- Shorthands ----

const SIDES = ["Top", "Right", "Bottom", "Left"] as const;
type Side = (typeof SIDES)[number];

/**
 * Padding (`p`) or margin (`m`) side by side: one class for every side, one per axis, else one
 * per side. The first side met takes the others.
 */
const sides =
  (property: "padding" | "margin", letter: "p" | "m", side: Side): Rule =>
  (value, rest, scale) => {
    const at: Partial<Record<Side, DeclaredValue>> = { [side]: value };
    for (const other of SIDES) {
      const name = `${property}${other}`;
      const v = rest.get(name);
      if (v !== undefined) {
        at[other] = v;
        rest.delete(name);
      }
    }
    const cls = (suffix: string, v: DeclaredValue, ...over: Side[]) =>
      one(
        signedSpacing(`${letter}${suffix}`, v, scale),
        ...over.map((s) => `${property}${s}`)
      );
    /** Two opposite sides: one class when they are the same, else one each (`pl`, `pr`). */
    const pair = (suffix: string, a: Side, b: Side): Utility[] => {
      const [first, second] = [at[a], at[b]];
      if (first !== undefined && first === second) {
        return cls(suffix, first, a, b);
      }
      return [
        ...(first === undefined
          ? []
          : cls(a[0]?.toLowerCase() ?? "", first, a)),
        ...(second === undefined
          ? []
          : cls(b[0]?.toLowerCase() ?? "", second, b)),
      ];
    };
    const { Bottom: bottom, Left: left, Right: right, Top: top } = at;
    if (top !== undefined && top === bottom && left === top && right === top) {
      return cls("", top, ...SIDES);
    }
    return [...pair("x", "Left", "Right"), ...pair("y", "Top", "Bottom")];
  };

const sideRules = (property: "padding" | "margin", letter: "p" | "m") =>
  Object.fromEntries(
    SIDES.map((side) => [`${property}${side}`, sides(property, letter, side)])
  );

/** Padding or margin on every side at once: `p-4`, `-m-2`. */
const sidesAtOnce =
  (property: "padding" | "margin", letter: "p" | "m"): Rule =>
  (value, _rest, scale) =>
    one(
      signedSpacing(letter, value, scale),
      ...SIDES.map((side) => `${property}${side}`)
    );

/** `flex-1` for what grows into the free room; `shrink-0` for what does not shrink. */
const flex =
  (property: "flexBasis" | "flexGrow" | "flexShrink"): Rule =>
  (value, rest) => {
    const of = (name: string) =>
      name === property ? String(value) : String(rest.get(name));
    if (
      of("flexGrow") === "1" &&
      of("flexShrink") === "1" &&
      of("flexBasis") === "0%"
    ) {
      rest.delete("flexBasis");
      rest.delete("flexGrow");
      rest.delete("flexShrink");
      return one("flex-1", "flexGrow", "flexShrink", "flexBasis");
    }
    return property === "flexShrink" && value === "0"
      ? one("shrink-0", property)
      : arbitraryProperty(property, value);
  };

/** A border's width as the utility of `prefix` (`border`, `border-t`), Tailwind's own. */
const borderWidthClass = (prefix: string, value: DeclaredValue): string => {
  if (value === 1) {
    return prefix;
  }
  if (typeof value === "number") {
    // Tailwind has a utility for a whole number of pixels only.
    return Number.isInteger(value) && value >= 0
      ? `${prefix}-${value}`
      : arbitrary(prefix, `${value}px`);
  }
  return isToken(value)
    ? `${prefix}-(length:--${tokenName(value)})`
    : arbitrary(prefix, value);
};

/** A border's width, its style with it when it is solid, Tailwind's own. */
const borderWidth: Rule = (value, rest) => {
  if (rest.get("borderStyle") === "solid") {
    rest.delete("borderStyle");
  }
  return one(borderWidthClass("border", value), "borderWidth", "borderStyle");
};

/**
 * The sides holding one value each as the fewest utilities: every side alike as one, then each
 * axis whose two sides are alike, then each side left (`border-x`, `border-t`).
 */
const sideGroups = (
  values: Partial<Record<Side, DeclaredValue>>
): (readonly [string, DeclaredValue, readonly Side[]])[] => {
  const left = new Set(SIDES.filter((side) => values[side] !== undefined));
  const out: (readonly [string, DeclaredValue, readonly Side[]])[] = [];
  for (const [suffix, group] of BORDER_SIDE_UTILITIES) {
    const [first] = group;
    const value = first === undefined ? undefined : values[first];
    if (
      value !== undefined &&
      group.every((side) => left.has(side) && values[side] === value)
    ) {
      out.push([suffix, value, group]);
      for (const side of group) {
        left.delete(side);
      }
    }
  }
  return out;
};

/**
 * A border side by side (ADR 0009): the first side's declaration met takes every side's, written
 * as each side's width, the style once for the whole box (Tailwind has no style per side; a solid
 * one is the width utility's own), then each side's colour.
 */
const borderSide =
  (property: string): Rule =>
  (value, rest, scale) => {
    const of = (name: string) => (name === property ? value : rest.get(name));
    const parts = (part: string) =>
      Object.fromEntries(
        SIDES.flatMap((side) => {
          const v = of(`border${side}${part}`);
          return v === undefined ? [] : [[side, v]];
        })
      ) as Partial<Record<Side, DeclaredValue>>;
    const widths = parts("Width");
    const styles = parts("Style");
    const colors = parts("Color");
    for (const side of SIDES) {
      for (const part of BORDER_PARTS) {
        rest.delete(`border${side}${part}`);
      }
    }
    const out: Utility[] = sideGroups(widths).flatMap(
      ([suffix, width, group]) =>
        one(
          borderWidthClass(`border${suffix}`, width),
          ...group.flatMap((side) => [
            `border${side}Width`,
            `border${side}Style`,
          ])
        )
    );
    const style = Object.values(styles).find((s) => s !== "solid");
    if (style !== undefined) {
      const [written] = borderStyle(style, rest, scale);
      if (written !== undefined) {
        out.push({
          cls: written.cls,
          sets: SIDES.map((side) => `border${side}Style`),
        });
      }
    }
    for (const [suffix, colour, group] of sideGroups(colors)) {
      const [written] =
        colour === INITIAL.borderColor
          ? []
          : color(`border${suffix}`, "borderColor")(colour, rest, scale);
      if (written !== undefined) {
        out.push({
          cls: written.cls,
          sets: group.map((side) => `border${side}Color`),
        });
      }
    }
    return out;
  };

const BORDER_PARTS = ["Width", "Style", "Color"] as const;

const borderStyle = named("borderStyle", "border", "dashed dotted solid");

/** The rule of each side's border declaration (`borderTopWidth`), all of them `borderSide`. */
const borderSideRules = Object.fromEntries(
  SIDES.flatMap((side) =>
    BORDER_PARTS.map((part) => {
      const property = `border${side}${part}`;
      return [property, borderSide(property)];
    })
  )
);

/** A font size, with the line height of its token when that is the line height. */
const fontSize: Rule = (value, rest) => {
  if (typeof value === "number") {
    return one(arbitrary("text", `${value}px`), "fontSize");
  }
  if (!isToken(value)) {
    return one(arbitrary("text", value, "length"), "fontSize");
  }
  const cls = fromToken("text", value, ["text"], "length");
  // Tailwind's `text-lg` sets the line height its size is paired with; a variable sets none.
  const paired = `$${lineHeightName(tokenName(value))}`;
  if (!cls.includes("(") && rest.get("lineHeight") === paired) {
    rest.delete("lineHeight");
    return one(cls, "fontSize", "lineHeight");
  }
  return one(cls, "fontSize");
};

const fontWeight: Rule = (value) => {
  const text = String(value);
  if (NUMBER_RE.test(text)) {
    const name = weightStepOf(Number(text));
    return one(
      name === undefined ? arbitrary("font", text) : `font-${name}`,
      "fontWeight"
    );
  }
  return one(
    isToken(text)
      ? fromToken("font", text, ["font-weight"])
      : arbitrary("font", text, "weight"),
    "fontWeight"
  );
};

const fontFamily: Rule = (value) => {
  const text = String(value);
  return one(
    isToken(text)
      ? fromToken("font", text, ["font"], "family-name")
      : arbitrary("font", text, "family-name"),
    "fontFamily"
  );
};

const lineHeight: Rule = (value, _rest, scale) => {
  if (typeof value === "number") {
    return one(spacing("leading", value, scale), "lineHeight");
  }
  return one(
    isToken(value)
      ? fromToken("leading", value, ["leading"])
      : arbitrary("leading", value),
    "lineHeight"
  );
};

const letterSpacing: Rule = (value) => {
  if (typeof value === "number") {
    return one(arbitrary("tracking", `${value}px`), "letterSpacing");
  }
  return one(
    isToken(value)
      ? fromToken("tracking", value, ["tracking"])
      : arbitrary("tracking", value),
    "letterSpacing"
  );
};

const radius: Rule = (value) => {
  if (typeof value === "number") {
    if (value === 0) {
      return one("rounded-none", "borderRadius");
    }
    return one(
      value >= 9999 ? "rounded-full" : arbitrary("rounded", `${value}px`),
      "borderRadius"
    );
  }
  return one(
    isToken(value)
      ? fromToken("rounded", value, ["radius"])
      : arbitrary("rounded", value),
    "borderRadius"
  );
};

/**
 * A shadow: one as its utility, a token of the `shadow` namespace by its name (`shadow-md`); several
 * as one arbitrary `shadow-[…]` in their order, each token as its variable. Tailwind's own pairs
 * (`shadow-md inset-shadow-sm`) hold one drop and one inner shadow, the inner always on top.
 */
const shadow: Rule = (value) => {
  const text = String(value).trim();
  if (text === "none") {
    return one("shadow-none", "boxShadow");
  }
  const shadows = shadowsOf(text);
  if (shadows.length > 1) {
    return one(arbitrary("shadow", shadows.map(cssOf).join(", ")), "boxShadow");
  }
  const [only = text] = shadows;
  return one(
    isToken(only)
      ? fromToken("shadow", only, ["shadow"])
      : arbitrary("shadow", only),
    "boxShadow"
  );
};

/**
 * A blur behind a box, `blur(…)` as `declarationsOf` says it: a token of the `blur` namespace by
 * its step (`backdrop-blur-md`, which Tailwind reads from `--blur-md`), another token as its
 * variable, a length in brackets, and no blur as `backdrop-blur-none`. Any other filter is CSS.
 */
const backdropFilter: Rule = (value) => {
  const text = String(value).trim();
  if (text === "none") {
    return one("backdrop-blur-none", "backdropFilter");
  }
  const blur = blurOfFilter(text);
  if (blur === undefined) {
    return arbitraryProperty("backdropFilter", value);
  }
  return one(
    isToken(blur)
      ? fromToken("backdrop-blur", blur, ["blur"])
      : arbitrary("backdrop-blur", blur),
    "backdropFilter"
  );
};

const opacity: Rule = (value) => {
  const text = String(value);
  return NUMBER_RE.test(text)
    ? one(`opacity-${Math.round(Number(text) * 100)}`, "opacity")
    : arbitraryProperty("opacity", value);
};

const NUMBER_DEG_RE = /^(-?\d+(?:\.\d+)?)deg$/;

/** A turn: Tailwind's own step where it is a whole positive number of degrees, else in brackets. */
const turn: Rule = (value) => {
  const text = String(value);
  const match: RegExpExecArray | null = NUMBER_DEG_RE.exec(text);
  const degrees = match?.[1];
  if (
    degrees !== undefined &&
    Number.isInteger(Number(degrees)) &&
    Number(degrees) >= 0
  ) {
    return one(`rotate-${degrees}`, "rotate");
  }
  return one(arbitrary("rotate", text), "rotate");
};

/** A scale as a number, in brackets: Tailwind's steps are percentages of each axis. */
const scaled: Rule = (value) => {
  const text = String(value);
  return NUMBER_RE.test(text)
    ? one(arbitrary("scale", text), "scale")
    : arbitraryProperty("scale", value);
};

/** An origin, by the name of Tailwind's `origin-*` that writes it. */
const origin: Rule = (value) => {
  const name = Object.entries(ORIGIN_CSS).find(([, css]) => css === value)?.[0];
  return name === undefined
    ? arbitraryProperty("transformOrigin", value)
    : one(`origin-${name.replace(" ", "-")}`, "transformOrigin");
};

const order: Rule = (value) => {
  const text = String(value);
  if (!NUMBER_RE.test(text)) {
    return arbitraryProperty("order", value);
  }
  const n = Number(text);
  return one(n < 0 ? `-order-${-n}` : `order-${n}`, "order");
};

/** How a box is positioned: `relative`, `absolute`, `static`, Tailwind's own names. */
const position: Rule = (value) => {
  const text = String(value);
  return POSITION_UTILITIES.includes(text)
    ? one(text, "position")
    : arbitraryProperty("position", value);
};

const display: Rule = (value) => {
  if (value === "none") {
    return one("hidden", "display");
  }
  return value === "block" || value === "flex"
    ? one(value, "display")
    : arbitraryProperty("display", value);
};

/** The properties a text's cut sets, which the utilities of a cut set together. */
const CUTS: readonly {
  readonly cls: (of: (name: string) => string | undefined) => string | null;
  readonly sets: Readonly<Record<string, string | null>>;
}[] = [
  // One line, with an ellipsis.
  {
    cls: () => "truncate",
    sets: {
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
  },
  // A clamp to that many lines; Tailwind takes any whole number.
  {
    cls: (of) => `line-clamp-${of("WebkitLineClamp")}`,
    sets: {
      display: "-webkit-box",
      overflow: "hidden",
      WebkitBoxOrient: "vertical",
      WebkitLineClamp: null,
    },
  },
  {
    cls: () => "line-clamp-none",
    sets: {
      display: "block",
      overflow: "visible",
      WebkitBoxOrient: "horizontal",
      WebkitLineClamp: "unset",
    },
  },
];

/** The line drawn under a text's words: `underline`, and `no-underline` for none. */
const TEXT_DECORATION_LINE: Record<string, string> = {
  none: "no-underline",
  underline: "underline",
};

const TEXT_TRANSFORM: Record<string, string> = {
  lowercase: "lowercase",
  none: "normal-case",
  uppercase: "uppercase",
};

const WHOLE_RE = /^\d+$/;

/** What a property says alone, where no cut takes it. */
const ALONE: Record<string, Rule> = {
  overflow: named("overflow", "overflow", "auto clip hidden scroll visible"),
  textOverflow: named("textOverflow", "text", "clip ellipsis"),
  whiteSpace: named(
    "whiteSpace",
    "whitespace",
    "break-spaces normal nowrap pre pre-line pre-wrap"
  ),
};

/**
 * A text's cut: `truncate` for the three declarations of one line together, `line-clamp-n` for
 * the four of a clamp, `line-clamp-none` for the four that take a clamp away, each taking the
 * properties it covers from the rest as the padding sides do; a property no cut takes, alone.
 */
const cut =
  (property: string): Rule =>
  (value, rest, scale) => {
    const of = (name: string) => {
      if (name === property) {
        return String(value);
      }
      const v = rest.get(name);
      return v === undefined ? undefined : String(v);
    };
    for (const { cls, sets } of CUTS) {
      const names = Object.keys(sets);
      const matches =
        names.includes(property) &&
        names.every((name) => {
          const want = sets[name];
          const has = of(name);
          return want === null
            ? has !== undefined && WHOLE_RE.test(has)
            : has === want;
        });
      const written = matches ? cls(of) : null;
      if (written !== null) {
        for (const name of names) {
          rest.delete(name);
        }
        return one(written, ...names);
      }
    }
    const alone = property === "display" ? display : ALONE[property];
    return alone
      ? alone(value, rest, scale)
      : arbitraryProperty(property, value);
  };

/** Each property a node's declarations set, as the utilities that write it. */
const RULES: Record<string, Rule> = {
  alignItems: named(
    "alignItems",
    "items",
    "baseline center flex-end flex-start stretch"
  ),
  alignSelf: named("alignSelf", "self", "center flex-end flex-start stretch"),
  backdropFilter,
  background,
  borderColor: color("border", "borderColor"),
  borderRadius: radius,
  borderStyle,
  borderWidth,
  ...borderSideRules,
  boxShadow: shadow,
  color: color("text", "color"),
  display: cut("display"),
  flexBasis: flex("flexBasis"),
  flexDirection: (value) =>
    value === "column"
      ? one("flex-col", "flexDirection")
      : arbitraryProperty("flexDirection", value),
  flexGrow: flex("flexGrow"),
  flexShrink: flex("flexShrink"),
  flexWrap: named("flexWrap", "flex", "wrap"),
  fontFamily,
  fontSize,
  fontWeight,
  gap: length("gap", "gap"),
  height: length("h", "height"),
  justifyContent: named(
    "justifyContent",
    "justify",
    "center flex-end flex-start space-around space-between"
  ),
  left: (value, _rest, scale) =>
    one(signedSpacing("left", value, scale), "left"),
  letterSpacing,
  lineHeight,
  margin: sidesAtOnce("margin", "m"),
  maskPosition: named("maskPosition", "mask", "center"),
  maskRepeat: named("maskRepeat", "mask", "no-repeat"),
  maskSize: named("maskSize", "mask", "contain cover"),
  maxHeight: length("max-h", "maxHeight"),
  maxWidth: length("max-w", "maxWidth"),
  minHeight: length("min-h", "minHeight"),
  minWidth: length("min-w", "minWidth"),
  objectFit: named("objectFit", "object", "contain cover fill"),
  opacity,
  order,
  overflow: cut("overflow"),
  padding: sidesAtOnce("padding", "p"),
  position,
  rotate: turn,
  scale: scaled,
  ...sideRules("padding", "p"),
  ...sideRules("margin", "m"),
  textAlign: named("textAlign", "text", "center left right"),
  textDecorationLine: (value) => {
    const cls = TEXT_DECORATION_LINE[String(value)];
    return cls === undefined
      ? arbitraryProperty("textDecorationLine", value)
      : one(cls, "textDecorationLine");
  },
  textOverflow: cut("textOverflow"),
  textTransform: (value) => {
    const cls = TEXT_TRANSFORM[String(value)];
    return cls === undefined
      ? arbitraryProperty("textTransform", value)
      : one(cls, "textTransform");
  },
  textWrap: named("textWrap", "text", "balance nowrap pretty wrap"),
  top: (value, _rest, scale) => one(signedSpacing("top", value, scale), "top"),
  transformOrigin: origin,
  WebkitBoxOrient: cut("WebkitBoxOrient"),
  WebkitLineClamp: cut("WebkitLineClamp"),
  whiteSpace: cut("whiteSpace"),
  width: length("w", "width"),
};

/** A node's declarations at one level as utilities, in the order they are declared. */
const utilitiesOf = (declarations: Declarations, scale: Scale): Utility[] => {
  const rest: Rest = new Map(Object.entries(declarations));
  const out: Utility[] = [];
  for (const [property, value] of Object.entries(declarations)) {
    if (!rest.has(property)) {
      continue;
    }
    rest.delete(property);
    if (INITIAL[property] === String(value)) {
      continue;
    }
    const rule = RULES[property];
    out.push(
      ...(rule ? rule(value, rest, scale) : arbitraryProperty(property, value))
    );
  }
  return out;
};

// ---- Breakpoints ----

/** A utility from the level it starts at up to the one it stops at (null: every one above). */
interface Run {
  end: number | null;
  readonly start: number;
  /** Utilities it took over from, which stop where it does. */
  readonly under: Run[];
  readonly utility: Utility;
}

const stop = (run: Run, at: number) => {
  if (run.end === null) {
    run.end = at;
  }
  for (const under of run.under) {
    stop(under, at);
  }
};

/**
 * A node's utilities at every level as one list, mobile-first (ADR 0011): the base's as they
 * are, then what each breakpoint adds with its variant (`md:gap-6`). A utility a breakpoint drops
 * goes on under those that set everything it set (`gap-4` under `md:gap-6`), and is bounded
 * otherwise (`max-md:flex-col`, `md:max-lg:hidden`).
 */
const responsive = (
  levels: readonly (string | null)[],
  sets: readonly (readonly Utility[])[]
): string[] => {
  const runs: Run[] = [];
  const active = new Map<string, Run>();
  sets.forEach((set, level) => {
    const now = new Set(set.map((u) => u.cls));
    const added = set
      .filter((u) => !active.has(u.cls))
      .map((utility): Run => ({ end: null, start: level, under: [], utility }));
    const covered = new Set(added.flatMap((run) => run.utility.sets));
    for (const run of [...active.values()]) {
      if (now.has(run.utility.cls)) {
        continue;
      }
      active.delete(run.utility.cls);
      const { sets: its } = run.utility;
      if (its.every((p) => covered.has(p))) {
        for (const over of added) {
          if (over.utility.sets.some((p) => its.includes(p))) {
            over.under.push(run);
          }
        }
      } else {
        stop(run, level);
      }
    }
    for (const run of added) {
      runs.push(run);
      active.set(run.utility.cls, run);
    }
  });
  return runs.map(({ end, start, utility }) =>
    printClass({
      utility: utility.cls,
      variants: [
        ...(start === 0 ? [] : [`${levels[start]}`]),
        ...(end === null ? [] : [`max-${levels[end]}`]),
      ],
    })
  );
};

/** How Tailwind v4 writes a design's nodes, its spacing step made once. */
export const tailwindClasses = (
  ds: DesignSystem | null | undefined
): ClassWriter => {
  const scale = { step: spacingBasePx(ds?.spacing.base) };
  return {
    classes: (styles: readonly StyleAt[]) =>
      responsive(
        styles.map((s) => s.breakpoint),
        styles.map((s) => utilitiesOf(s.declarations, scale))
      ),
  };
};
