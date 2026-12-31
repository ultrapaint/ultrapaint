/**
 * The canvas and the Code tab cannot drift: over every page of the repository's fixtures and
 * designs, as they are and with overrides at the breakpoints, every declaration the canvas draws
 * a node with is set by a class the writer gives it, to the same value, as Tailwind itself
 * compiles that class at that width; and every property a class sets is one the canvas draws.
 * And the classes read back: what the class reader models of a node's declarations, written as
 * classes and read by it, comes back the same.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { StyleAt } from "@ultrapaint/contracts/node-style";
import { spacingStepOf } from "@ultrapaint/contracts/token-table";
import {
  breakpointsUsed,
  DEFAULT_BREAKPOINTS,
  resolveAtBreakpoint,
} from "@ultrapaint/design-document/breakpoints";
import {
  baseStyle,
  declarationsOf,
  makeStyleContext,
  nodeStyle,
  type ParentPlace,
  placeOf,
} from "@ultrapaint/design-document/css";
import { splitTop } from "@ultrapaint/design-document/css-split";
import {
  fillCss,
  fillLayers,
  type GradientLayer,
  placedInPercent,
  stopPositions,
} from "@ultrapaint/design-document/fill";
import { tokensIn } from "@ultrapaint/design-document/tokens";
import { childrenOf, walk } from "@ultrapaint/design-document/tree";
import { compile } from "tailwindcss";
import { beforeAll, describe, expect, it } from "vitest";
import { tailwindClasses } from "./node-classes.ts";
import { rulesOf, tailwindTheme } from "./testing.ts";
import { parseClass, printClass } from "./utilities.ts";

const ROOT = join(import.meta.dirname, "../../..");

/** The groups of `re` in `text`, or none. */
const groups = (re: RegExp, text: string): readonly (string | undefined)[] => {
  const match: RegExpExecArray | null = re.exec(text);
  return match === null ? [] : match.slice(1);
};
const PAGE_DIRS = ["docs/designs", "packages/style-tailwind-v4/src/fixtures"];
const UPPER_RE = /[A-Z]/g;
const TW_VAR_RE = /var\((--tw-[\w-]+)\)/g;
const PROPERTY_RE =
  /@property (--tw-[\w-]+)\s*\{[^}]*initial-value:\s*([^;]+);/g;
const PROPERTY_BLOCK_RE = /@property[^{]*\{[^}]*\}/g;
const FALLBACK_RE = /var\(--[\w.-]+,/;
const VARIABLE_RE = /^var\((--[\w.-]+)\)$/;
const COMMA_RE = /,\s*/g;
const THEME_RE = /(--[\w.-]+)\s*:\s*([^;]+);/g;
const SPACES_RE = /\s+/g;
const PX_RE = /^(-?[\d.]+)(px|rem)$/;
const STEP_RE = /^calc\(var\(--spacing\) \* (-?[\d.]+)\)$/;

const ds = {
  ...emptyDesignSystem(),
  typography: {
    fonts: [],
    sizes: [{ lineHeight: "1.75rem", name: "text-lg", value: "1.125rem" }],
    styles: [
      {
        name: "Title",
        role: "heading" as const,
        size: "$text-lg",
        weight: 700,
      },
      {
        group: "body" as const,
        lineHeight: "$leading-relaxed",
        name: "Body lg",
        role: "paragraph" as const,
        size: "$text-lg",
        weight: "$font-weight-normal",
      },
    ],
    weights: [],
  },
};
const writer = tailwindClasses(ds);
const breakpoints = DEFAULT_BREAKPOINTS;

/** The style context of a node by where it sits: the design system is the same throughout. */
const context = makeStyleContext(ds);
const contextOf = (place: ParentPlace) => ({ ...context, ...place });
const minOf = (name: string | null) =>
  breakpoints.find((b) => b.name === name)?.min ?? 0;

/** Values a property starts at, which need no class. */
const INITIAL: Record<string, string> = {
  "border-color": "currentColor",
  "flex-direction": "row",
  "flex-grow": "0",
  "flex-wrap": "nowrap",
};

/** The properties a shorthand sets, so both sides are compared property by property. */
const LONGHANDS: Record<string, readonly string[]> = {
  flex: ["flex-grow", "flex-shrink", "flex-basis"],
  margin: ["margin-top", "margin-right", "margin-bottom", "margin-left"],
  "margin-block": ["margin-top", "margin-bottom"],
  "margin-inline": ["margin-left", "margin-right"],
  padding: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  "padding-block": ["padding-top", "padding-bottom"],
  "padding-inline": ["padding-left", "padding-right"],
};

/**
 * What the canvas's `background` is in Tailwind: a colour, an image for a gradient or a picture
 * with its place, size and repeat, or the shorthand for a fill the editor cannot read.
 */
const BACKGROUNDS = [
  "background-color",
  "background-image",
  "background-position",
  "background-size",
  "background-repeat",
  "background",
];
const PERCENT_ENCODED_RE = /%[0-9A-F]{2}/i;

const kebab = (property: string) =>
  property.replace(UPPER_RE, (c) => `-${c.toLowerCase()}`);

/**
 * `var(--x, fallback)` as `var(--x)`; `var(--tw-…, fallback)` as what the classes set it to,
 * else its fallback.
 */
const withoutFallbacks = (
  value: string,
  custom: ReadonlyMap<string, string> = new Map()
): string => {
  let out = value;
  for (;;) {
    const at = out.search(FALLBACK_RE);
    if (at < 0) {
      return out;
    }
    const comma = out.indexOf(",", at);
    let depth = 1;
    let end = comma + 1;
    for (; end < out.length && depth > 0; end += 1) {
      if (out[end] === "(") {
        depth += 1;
      } else if (out[end] === ")") {
        depth -= 1;
      }
    }
    const name = out.slice(at + 4, comma);
    const replaced = name.startsWith("--tw-")
      ? (custom.get(name) ?? out.slice(comma + 1, end - 1).trim())
      : `var(${name})`;
    out = `${out.slice(0, at)}${replaced}${out.slice(end)}`;
  }
};

/**
 * Tailwind's own variables as the classes set them, else as they start (`@property`); `levels`
 * deep, for a gradient's stops, which are variables of variables.
 */
const withTailwindVariables = (
  value: string,
  custom: ReadonlyMap<string, string>,
  initial: ReadonlyMap<string, string>,
  levels = 1
) => {
  let out = value;
  for (let depth = 0; depth < levels; depth += 1) {
    const next = withoutFallbacks(out, custom).replace(
      TW_VAR_RE,
      (whole, name: string) => custom.get(name) ?? initial.get(name) ?? whole
    );
    if (next === out) {
      return out;
    }
    out = next;
  }
  return out;
};

/** How a gradient runs where it says nothing, spelled out: down, an ellipse, from the top. */
const defaultHead = (layer: GradientLayer): Partial<GradientLayer> => {
  switch (layer.shape) {
    case "linear":
      return layer.angle === undefined && layer.side === undefined
        ? { side: "to bottom" }
        : {};
    case "radial":
      return { geometry: layer.geometry ?? "ellipse" };
    default:
      return { angle: layer.angle ?? 0 };
  }
};

/**
 * A fill with each gradient's stops where CSS draws them and how it runs spelled out, so that
 * `red, blue` and Tailwind's `to bottom, red 0%, blue 100%` compare the same; one with a stop
 * placed in a length, as written.
 */
const placedStops = (value: string): string => {
  const layers = fillLayers(value);
  const unplaceable = layers.some(
    (l) =>
      l.kind === "css" ||
      (l.kind === "gradient" && !placedInPercent(l.stops, l.shape))
  );
  if (unplaceable) {
    return value;
  }
  const placed = layers.map((layer) => {
    // A class says a space or a bracket in a file's path as the URL does (ADR 0009).
    if (layer.kind === "image") {
      return {
        ...layer,
        src: PERCENT_ENCODED_RE.test(layer.src)
          ? decodeURIComponent(layer.src)
          : layer.src,
      };
    }
    if (layer.kind !== "gradient") {
      return layer;
    }
    const at = stopPositions(layer.stops, layer.shape);
    return {
      ...layer,
      ...defaultHead(layer),
      stops: layer.stops.map((s, i) => ({ ...s, position: `${at[i]}%` })),
    };
  });
  return fillCss(placed) ?? value;
};

/** The shadow Tailwind's empty slots hold (`--tw-ring-shadow` and the others, unset). */
const NO_SHADOW = "0 0 #0000";
const SHADOW_TOKEN_RE = /var\((--shadow-[\w.-]+)\)/g;

/**
 * A box-shadow as both sides say it: Tailwind's slots (`--tw-inset-shadow`, `--tw-shadow`) as the
 * classes set them, the empty ones left out, and a shadow token of its theme as its value, which
 * a named utility (`shadow-md`) writes out where the canvas names the variable.
 */
const shadowValue = (
  value: string,
  custom: ReadonlyMap<string, string>,
  tailwind: {
    readonly initial: ReadonlyMap<string, string>;
    readonly theme: ReadonlyMap<string, string>;
  }
) =>
  splitTop(
    withTailwindVariables(value, custom, tailwind.initial, 3).replace(
      SHADOW_TOKEN_RE,
      (whole, name: string) => tailwind.theme.get(name) ?? whole
    ),
    ","
  )
    .filter((shadow) => shadow !== NO_SHADOW)
    .join(", ");

/** A value both sides can be compared by; null when it cannot be worked out here. */
const worked = (
  property: string,
  value: string,
  tailwind: {
    readonly initial: ReadonlyMap<string, string>;
    readonly theme: ReadonlyMap<string, string>;
  },
  custom: ReadonlyMap<string, string> = new Map()
): string | null => {
  const background =
    property === "background" || property === "background-image";
  let v = (
    property === "box-shadow"
      ? shadowValue(value.trim(), custom, tailwind)
      : withTailwindVariables(
          value.trim(),
          custom,
          tailwind.initial,
          background ? 8 : 1
        )
  )
    .replace(SPACES_RE, " ")
    // Tailwind's filter slots left empty (`var(--tw-backdrop-sepia,)`) leave their spaces.
    .trim();
  const [named] = groups(VARIABLE_RE, v);
  // A weight of Tailwind's theme is its number: `font-bold` is 700.
  if (named?.startsWith("--font-weight-")) {
    v = tailwind.theme.get(named) ?? v;
  }
  const [step] = groups(
    STEP_RE,
    v === "var(--spacing)" ? "calc(var(--spacing) * 1)" : v
  );
  if (step !== undefined) {
    return `${Number(step) * 4}px`;
  }
  const [amount, unit] = groups(PX_RE, v);
  if (amount !== undefined) {
    return `${Number(amount) * (unit === "rem" ? 16 : 1)}px`;
  }
  if (v === "0") {
    return "0px";
  }
  if (property === "opacity" && v.endsWith("%")) {
    return String(Number(v.slice(0, -1)) / 100);
  }
  if (v.includes("--tw-") || v.includes("calc(") || v.includes("infinity")) {
    return null;
  }
  if (background) {
    v = placedStops(v);
  }
  return v.replace(COMMA_RE, ",").toLowerCase();
};

/**
 * `worked`, each value read once: only one that names a variable of Tailwind's own turns on the
 * classes beside it.
 */
const normals = new Map<string, string | null>();
const normal: typeof worked = (property, value, tailwind, custom) => {
  if (value.includes("--tw-")) {
    return worked(property, value, tailwind, custom);
  }
  const key = `${property}:${value}`;
  let known = normals.get(key);
  if (known === undefined) {
    known = worked(property, value, tailwind);
    normals.set(key, known);
  }
  return known;
};

/** A class's variants, and its utility as Tailwind names the rule it compiles; each read once. */
const splits = new Map<
  string,
  { readonly utility: string; readonly variants: readonly string[] }
>();
const split = (cls: string) => {
  const known = splits.get(cls);
  if (known) {
    return known;
  }
  const { variants, ...utility } = parseClass(cls);
  const made = { utility: printClass(utility), variants };
  splits.set(cls, made);
  return made;
};

/** Whether a class applies at a width, and from which width it takes over. */
const appliesAt = (variants: readonly string[], width: number) =>
  variants.every((v) =>
    v.startsWith("max-") ? width < minOf(v.slice(4)) : width >= minOf(v)
  );
const fromWidth = (variants: readonly string[]) =>
  Math.max(0, ...variants.filter((v) => !v.startsWith("max-")).map(minOf));

/** Deterministic overrides at the breakpoints, so the classes of every width are checked. */
const withOverrides = (root: DesignNode): DesignNode => {
  let n = 0;
  const visit = (node: DesignNode): DesignNode => {
    const k = n;
    n += 1;
    const kids = childrenOf(node).map(visit);
    const out: Record<string, unknown> = {
      ...node,
      ...("children" in node && { children: kids }),
    };
    const at: Record<string, Record<string, unknown>> = {};
    const stack = node.type === "row" || node.type === "column";
    switch (k % 7) {
      case 0:
        if (stack) {
          at.md = { gap: 24, type: node.type === "row" ? "column" : "row" };
        }
        break;
      case 1:
        at.lg = { hidden: true };
        if (node.type !== "text") {
          // A picture over a colour, then one at its own size whose fit the first's bounds
          // (ADR 0009).
          at.md = {
            fill: 'url("assets/a (b).png") center / cover no-repeat, $color-muted-foreground',
          };
          at.xl = { fill: "url(assets/tile.png)" };
        }
        break;
      case 2:
        at.md = {
          // A gradient placed in pixels, which no named utility says (ADR 0009).
          fill: "linear-gradient(90deg, $color-primary 10px, transparent 40px)",
          padding: { left: 8, right: 8 },
          width: node.width === "fill" ? "hug" : "fill",
        };
        break;
      case 3:
        out.hidden = true;
        at.md = { hidden: false };
        if (node.type !== "text") {
          // A wash over a picture over a colour: the shorthand (ADR 0009).
          at.md.fill =
            "linear-gradient(in oklab, $color-primary, transparent), url(assets/hero.png) center / 100% 100% no-repeat, $color-muted-foreground";
        }
        break;
      case 4:
        if (node.type === "text") {
          out.textStyle = "Title";
          at.lg = { size: "$text-lg" };
        } else {
          // A drop shadow token under an inner raw one, written as one list.
          // A frosted surface: a translucent fill and the design's blur behind it.
          at.sm = {
            backdropBlur: "$blur-md",
            fill: "$color-primary",
            radius: 8,
            shadow: "inset 0 1px 0 #ffffff, $shadow-md",
          };
          at.lg = { backdropBlur: 10 };
        }
        break;
      case 5:
        // A gradient Tailwind names, of tokens, then another of another shape over a colour
        // (ADR 0009).
        at.md = {
          fill: "linear-gradient(45deg in oklab, $color-primary, $color-muted-foreground 40%, transparent)",
          height: node.height === "fill" ? 40 : "fill",
          order: -1,
        };
        at.xl = {
          fill: "conic-gradient(from 90deg in oklch, $color-primary 0deg, transparent 90deg), $color-muted-foreground",
          height: "hug",
        };
        break;
      default:
        if (node.type === "text") {
          out.textStyle = "Body lg";
          at.md = { color: "$color-muted-foreground", weight: 600 };
        } else {
          at.md = {
            border: { style: "dashed", width: 2 },
            // A gradient that says neither its direction nor its colour space.
            fill: "linear-gradient($color-primary, transparent)",
            opacity: 0.5,
          };
        }
    }
    if (node.type === "text") {
      // A text's case, text wrap and lines, and each default at a breakpoint over a base that sets
      // another: what takes the base's away.
      switch (k % 4) {
        case 0:
          out.case = "upper";
          out.lines = 1;
          at.md = { ...at.md, case: "none" };
          at.lg = { ...at.lg, lines: "all" };
          break;
        case 1:
          out.textWrap = "balance";
          out.lines = 2;
          at.md = { ...at.md, lines: "all", textWrap: "wrap" };
          break;
        case 2:
          out.textWrap = "none";
          at.md = { ...at.md, lines: 3 };
          at.xl = { ...at.xl, lines: "all" };
          break;
        default:
          out.case = "lower";
          at.lg = { ...at.lg, lines: 1, textWrap: "balance" };
      }
    }
    if (Object.keys(at).length > 0) {
      out.at = at;
    }
    return out as unknown as DesignNode;
  };
  return visit(root);
};

const pages = (): { file: string; root: DesignNode }[] =>
  PAGE_DIRS.flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true })
      .map(String)
      .filter((file) => file.endsWith(".page.json"))
      .sort()
      .map((file) => ({
        file: `${dir}/${file}`,
        root: JSON.parse(readFileSync(join(ROOT, dir, file), "utf8")).root,
      }))
  );

/**
 * A node at every level the page sets anything at: what the canvas draws there, by longhand,
 * and the properties its base style sets itself, which need no class.
 */
interface Written {
  readonly at: readonly {
    readonly canvas: ReadonlyMap<string, string>;
    /** The page's frame, whose height stands for the screen's. */
    readonly isPage: boolean;
    readonly ownBase: ReadonlySet<string>;
    readonly width: number;
  }[];
  readonly classes: readonly string[];
  readonly where: string;
}

const FREE: ParentPlace = { parent: "free" };

const writtenNodes = (file: string, root: DesignNode): Written[] => {
  const levels = [
    null,
    ...breakpointsUsed(root, breakpoints).map((b) => b.name),
  ];
  const trees = levels.map((name) => {
    const tree = resolveAtBreakpoint(root, breakpoints, name);
    const places = new Map<string, ParentPlace>([[tree.id, FREE]]);
    const nodes = new Map<string, DesignNode>();
    for (const node of walk(tree)) {
      nodes.set(node.id, node);
      for (const child of childrenOf(node)) {
        places.set(child.id, placeOf(node, places.get(node.id) ?? FREE));
      }
    }
    return { nodes, places, width: minOf(name) };
  });
  return Array.from(walk(root), (node) => {
    const at = trees.map(({ nodes, places, width }) => ({
      node: nodes.get(node.id) ?? node,
      place: places.get(node.id) ?? FREE,
      width,
    }));
    const styles = at.map(
      (level, i): StyleAt => ({
        breakpoint: levels[i] ?? null,
        declarations: declarationsOf(level.node, contextOf(level.place)),
      })
    );
    return {
      at: at.map(({ node: drawnNode, place, width }) => {
        const drawn = nodeStyle(drawnNode, contextOf(place));
        const base = baseStyle(drawnNode);
        return {
          canvas: longhands(
            Object.entries(drawn).map(([p, v]) => [kebab(p), v] as const)
          ),
          isPage: drawnNode.type === "page",
          ownBase: new Set(
            Object.entries(base)
              .filter(([p, v]) => drawn[p] === v)
              .flatMap(([p]) => [
                ...longhands([[kebab(p), base[p] ?? ""]]).keys(),
              ])
          ),
          width,
        };
      }),
      classes: writer.classes(styles),
      where: `${file} ${node.id}`,
    };
  });
};

/**
 * The nodes that differ in what the canvas draws or the classes they are written with, the
 * first of each: most nodes of the pages repeat another's style, and checking it again says
 * nothing new.
 */
const distinct = (all: readonly Written[]): Written[] => {
  const seen = new Set<string>();
  return all.filter((w) => {
    const key = JSON.stringify([
      w.classes,
      w.at.map((level) => [
        [...level.canvas],
        [...level.ownBase],
        level.isPage,
        level.width,
      ]),
    ]);
    const fresh = !seen.has(key);
    seen.add(key);
    return fresh;
  });
};

/** Whether a value is several, `8px 16px`, rather than one, `calc(var(--spacing) * 4)`. */
const spacedAtTop = (value: string) => {
  let depth = 0;
  for (const char of value) {
    if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
    } else if (char === " " && depth === 0) {
      return true;
    }
  }
  return false;
};

/** A side's declarations, shorthands as their longhands (a value split across them). */
const longhands = (
  declarations: Iterable<readonly [string, string]>
): Map<string, string> => {
  const out = new Map<string, string>();
  for (const [property, value] of declarations) {
    if (property.startsWith("--")) {
      continue;
    }
    const parts = LONGHANDS[property];
    const single = !spacedAtTop(value.trim());
    if (parts && (single || property === "flex")) {
      for (const part of parts) {
        out.set(part, property === "flex" ? "" : value);
      }
    } else {
      out.set(property, value);
    }
  }
  return out;
};

/**
 * Tailwind's utilities with its own theme and the tokens the pages name, as the application's
 * stylesheet declares them (their values do not matter: classes are compared by variable).
 */
const compiled = async (
  utilities: readonly string[],
  tokens: ReadonlySet<string>
) => {
  const themeCss = tailwindTheme();
  const theme = new Map(
    Array.from(themeCss.matchAll(THEME_RE), (m) => [m[1] ?? "", m[2] ?? ""])
  );
  const declared = [...tokens]
    .filter((name) => !theme.has(`--${name}`) && spacingStepOf(name) === null)
    .map((name) => `--${name}: ${name.startsWith("color-") ? "#000" : "1px"};`);
  const css = await compile(
    `${themeCss}\n@theme { ${declared.join(" ")} }\n@tailwind utilities;`,
    {}
  );
  const built = css.build([...utilities]);
  const initial = new Map(
    Array.from(built.matchAll(PROPERTY_RE), (m) => [
      m[1] ?? "",
      (m[2] ?? "").trim(),
    ])
  );
  const out = built
    .split("@layer properties {")[0]
    ?.replace(PROPERTY_BLOCK_RE, "");
  const sets = new Map(
    Array.from(rulesOf(out ?? ""), ([utility, rule]) => [
      utility,
      { all: rule, long: longhands(rule) },
    ])
  );
  return { initial, sets, theme };
};

interface Setter {
  readonly cls: string;
  readonly from: number;
  readonly value: string;
}

/** The class of the widest variant setting a property; none where two tie. */
const winnerOf = (setters: readonly Setter[]): Setter | undefined => {
  const top = Math.max(...setters.map((s) => s.from));
  const winners = setters.filter((s) => s.from === top);
  return winners.length === 1 ? winners[0] : undefined;
};

/**
 * What Tailwind's classes draw for the canvas's `background`: the image a class sets over the
 * colour another sets, as one fill says a gradient over a colour.
 */
const backgroundWinner = (
  setBy: ReadonlyMap<string, readonly Setter[]>
): Setter | undefined => {
  const [image, color, whole, position, size, repeat] = [
    "background-image",
    "background-color",
    "background",
    "background-position",
    "background-size",
    "background-repeat",
  ].map((p) => {
    const setters = setBy.get(p) ?? [];
    return setters.length === 0 ? null : (winnerOf(setters) ?? undefined);
  });
  if (
    [image, color, whole, position, size, repeat].some((s) => s === undefined)
  ) {
    return undefined;
  }
  // The shorthand sets both, and wins over what it is as wide as or wider than.
  if (whole && whole.from >= Math.max(image?.from ?? 0, color?.from ?? 0)) {
    return whole;
  }
  // A picture's place, size and repeat, as one layer of the shorthand says them (ADR 0009).
  const placing = [position, size, repeat].filter((s) => s);
  const picture = image && {
    cls: [image, ...placing].map((s) => s?.cls).join(" "),
    from: Math.max(image.from, ...placing.map((s) => s?.from ?? 0)),
    value: [
      image.value,
      position?.value,
      size && `/ ${size.value}`,
      repeat?.value,
    ]
      .filter((v) => v)
      .join(" "),
  };
  if (picture && color) {
    return {
      cls: `${picture.cls} ${color.cls}`,
      from: Math.max(picture.from, color.from),
      value: `${picture.value}, ${color.value}`,
    };
  }
  return picture ?? color ?? undefined;
};

describe("the canvas and the Code tab", () => {
  const roots = pages().flatMap(({ file, root }) => [
    { file, root },
    { file: `${file} (breakpoints)`, root: withOverrides(root) },
  ]);
  const all = roots.flatMap(({ file, root }) => writtenNodes(file, root));
  const written = distinct(all);
  const tokens = tokensIn([...roots.map((r) => r.root), ds]);
  let tailwind: Awaited<ReturnType<typeof compiled>>;

  beforeAll(async () => {
    const utilities = new Set(
      written.flatMap((w) => w.classes.map((cls) => split(cls).utility))
    );
    tailwind = await compiled([...utilities], tokens);
  });

  it("covers a node's every declaration with a class Tailwind gives the same value", () => {
    const problems: string[] = [];
    for (const { at, classes, where } of written) {
      for (const { canvas, isPage, ownBase, width } of at) {
        // Who sets each property at this width, the class of the widest variant winning.
        const setBy = new Map<
          string,
          { from: number; value: string; cls: string }[]
        >();
        // Tailwind's own variables the classes set (`--tw-leading`), the widest variant winning.
        const custom = new Map<string, string>();
        const customFrom = new Map<string, number>();
        for (const cls of classes) {
          const { utility, variants } = split(cls);
          if (!appliesAt(variants, width)) {
            continue;
          }
          const sets = tailwind.sets.get(utility);
          if (sets === undefined || sets.all.size === 0) {
            problems.push(`${where}: Tailwind generates nothing for ${cls}`);
            continue;
          }
          const from = fromWidth(variants);
          for (const [p, v] of sets.all) {
            if (p.startsWith("--tw-") && from >= (customFrom.get(p) ?? 0)) {
              custom.set(p, v);
              customFrom.set(p, from);
            }
          }
          for (const [p, v] of sets.long) {
            const list = setBy.get(p) ?? [];
            list.push({ cls, from, value: v });
            setBy.set(p, list);
          }
        }
        const check = (property: string, value: string) => {
          if (ownBase.has(property) || INITIAL[property] === value) {
            return;
          }
          const setters =
            property === "background"
              ? BACKGROUNDS.flatMap((p) => setBy.get(p) ?? [])
              : (setBy.get(property) ?? []);
          if (setters.length === 0) {
            problems.push(
              `${where} @${width}: ${property}: ${value} has no class (${classes.join(" ")})`
            );
            return;
          }
          const winner =
            property === "background"
              ? backgroundWinner(setBy)
              : winnerOf(setters);
          if (winner === undefined || winner.value === "") {
            return;
          }
          // The page's frame stands for the screen.
          const drawnValue =
            isPage && property === "min-height" && value === "100%"
              ? "100vh"
              : value;
          const a = normal(property, drawnValue, tailwind);
          const b = normal(property, winner.value, tailwind, custom);
          if (a !== null && b !== null && a !== b) {
            problems.push(
              `${where} @${width}: ${property} is ${value} on the canvas, ${winner.value} by ${winner.cls}`
            );
          }
        };
        for (const [property, value] of canvas) {
          check(property, value);
        }
        for (const property of setBy.keys()) {
          const drawnHere =
            canvas.has(property) ||
            (BACKGROUNDS.includes(property) && canvas.has("background"));
          if (!drawnHere) {
            problems.push(
              `${where} @${width}: ${property} is set by a class, not drawn (${classes.join(" ")})`
            );
          }
        }
      }
    }
    expect(problems.slice(0, 20)).toEqual([]);
    expect(all.length).toBeGreaterThan(4000);
  });
});
