/**
 * An element's style, what an element of pasted markup sets with its classes and its inline
 * style, as one set of declarations (ADR 0010): the classes as the style system's class reader reads them, the inline
 * style over them field by field. Both come in many shapes, a shorthand or its longhands, a corner
 * or a side each: both are taken apart into the same components, met, then folded into one, so
 * the rules that make fields read one property per field (`padding*` and `border*` side by side,
 * `borderRadius` once for every corner, `background` with its image). A length in pixels is a
 * number. Pure, and reads the DOM it is given.
 */
import type {
  ClassReader,
  DeclaredValue,
} from "@ultrapaint/contracts/node-style";
import { parseColor, parseLength } from "@ultrapaint/contracts/token-value";
import { isToken } from "@ultrapaint/design-document/tokens";
import type { PerAxis, Start } from "./markup.ts";
import type { Warn } from "./warnings.ts";

/** An element's style: what its classes and inline style set, one property per field. */
export type ElementStyle = Partial<Record<string, DeclaredValue>>;

const KEBAB_RE = /-([a-z])/g;
const SPACES_RE = /\s+/;
const UNSET = new Set(["", "initial", "inherit", "unset", "revert"]);
const SIDES = ["Top", "Right", "Bottom", "Left"] as const;
const CORNERS = ["TopLeft", "TopRight", "BottomRight", "BottomLeft"] as const;
const BORDER_PARTS = ["Width", "Style", "Color"] as const;
/**
 * Resets that set a property to where it starts rather than to what it inherits: `initial`. A
 * `revert` rolls back to the browser's own value, which for a text setting is to inherit.
 */
const RESET_TO_INITIAL = new Set(["initial"]);
/** Where each text setting starts, which an inline `initial` sets it back to. */
const INITIAL_TEXT: Readonly<Partial<Record<string, string>>> = {
  color: "initial",
  fontFamily: "initial",
  fontSize: "medium",
  fontWeight: "normal",
  letterSpacing: "normal",
  lineHeight: "normal",
  textAlign: "start",
};

const camel = (property: string) =>
  property.replace(KEBAB_RE, (_, c: string) => c.toUpperCase());

/** A value as the rules read it: pixels as a number, anything else as written. */
const pixelsOrCss = (value: DeclaredValue): DeclaredValue => {
  if (typeof value === "number") {
    return value;
  }
  const length = parseLength(value);
  return length?.unit === "px" ? length.value : value.trim();
};

/** One to four values of a box shorthand, side by side: `4px 8px` is 4, 8, 4, 8. */
const boxSides = (value: DeclaredValue): DeclaredValue[] => {
  const parts =
    typeof value === "number" ? [value] : value.trim().split(SPACES_RE);
  const [top = 0, right = top, bottom = top, left = right] =
    parts.map(pixelsOrCss);
  return [top, right, bottom, left];
};

/** The same value on every one of `names`, or undefined when they differ or one is not set. */
const allTheSame = (look: ElementStyle, names: readonly string[]) => {
  const [first, ...rest] = names.map((name) => look[name]);
  return first !== undefined && rest.every((v) => v === first)
    ? first
    : undefined;
};

const BOXES = new Set(["padding", "margin", "inset"]);
const BORDER_WHOLE = new Set(BORDER_PARTS.map((part) => `border${part}`));
const LAYER_SPLIT_RE = /,(?![^(]*\))/;

/** A box shorthand's property for one side: `paddingTop`, but `top` for the inset. */
const sideName = (box: string, side: (typeof SIDES)[number]) =>
  box === "inset" ? side.toLowerCase() : `${box}${side}`;

/** A fill as its image over its colour: the colour is its last layer, when that is one. */
const backgroundParts = (value: DeclaredValue): ElementStyle => {
  const layers = String(value)
    .split(LAYER_SPLIT_RE)
    .map((layer) => layer.trim());
  const last = layers.at(-1) ?? "";
  const colour =
    parseColor(last) !== null || isToken(last) || last === "transparent";
  const images = colour ? layers.slice(0, -1) : layers;
  return {
    ...(colour ? { backgroundColor: last } : {}),
    ...(images.length > 0 ? { backgroundImage: images.join(", ") } : {}),
  };
};

/** One declaration as the components the classes' and the inline style's meet in. */
const components = (property: string, value: DeclaredValue): ElementStyle => {
  if (BOXES.has(property)) {
    const sides = boxSides(value);
    return Object.fromEntries(
      SIDES.map((side, i) => [sideName(property, side), sides[i] ?? 0])
    );
  }
  if (property === "gap") {
    const [row = 0, column = row] = boxSides(value);
    return { columnGap: column, rowGap: row };
  }
  if (BORDER_WHOLE.has(property)) {
    const part = property.slice("border".length);
    return Object.fromEntries(
      SIDES.map((side) => [`border${side}${part}`, value])
    );
  }
  if (property === "borderRadius") {
    return Object.fromEntries(
      CORNERS.map((corner) => [`border${corner}Radius`, value])
    );
  }
  if (property === "background") {
    return backgroundParts(value);
  }
  return { [property]: value };
};

/**
 * Declarations as components, so the classes' and the inline style's meet field by field: a box
 * shorthand as its sides, a gap as its two axes, a whole border and radius as each side's and
 * corner's, a fill as its image and its colour. Pixels are a number.
 */
const expanded = (declared: ElementStyle): ElementStyle => {
  const out: ElementStyle = {};
  for (const [property, value] of Object.entries(declared)) {
    if (value !== undefined) {
      Object.assign(out, components(property, pixelsOrCss(value)));
    }
  }
  return out;
};

/** The components a fold writes again as one property, which the folded style leaves out. */
const FOLDED = new Set([
  "backgroundImage",
  "backgroundColor",
  ...CORNERS.map((corner) => `border${corner}Radius`),
]);

/**
 * A corner's radii as one value where they agree; warned where they do not. A border stays side
 * by side, as the page format holds it (ADR 0009).
 */
const cornersOf = (look: ElementStyle, warn: Warn): ElementStyle => {
  const names = CORNERS.map((corner) => `border${corner}Radius`);
  if (names.every((name) => look[name] === undefined)) {
    return {};
  }
  const same = allTheSame(look, names);
  if (same === undefined) {
    warn("corners");
    return {};
  }
  return { borderRadius: same };
};

/** A fill's image over its colour, as one `background`. */
const backgroundOf = (look: ElementStyle): ElementStyle => {
  const layers = [look.backgroundImage, look.backgroundColor].filter(
    (v): v is DeclaredValue => v !== undefined && v !== "none"
  );
  return layers.length > 0 ? { background: layers.join(", ") } : {};
};

/**
 * Components folded so each field the rules read has one property: a corner's radii into one
 * where they agree (warned where they do not), a fill's image and colour into `background`.
 * Padding, margin, the inset and a border stay side by side.
 */
const folded = (look: ElementStyle, warn: Warn): ElementStyle => ({
  ...Object.fromEntries(
    Object.entries(look).filter(([property]) => !FOLDED.has(property))
  ),
  ...cornersOf(look, warn),
  ...backgroundOf(look),
});

/** An element's inline style: the longhands the DOM expands it into, and those it resets. */
const inlineOf = (
  element: Element
): { readonly reset: ReadonlySet<string>; readonly set: ElementStyle } => {
  const style = (element as HTMLElement).style as
    | CSSStyleDeclaration
    | undefined;
  const set: ElementStyle = {};
  const reset = new Set<string>();
  for (let i = 0; i < (style?.length ?? 0); i += 1) {
    const property = style?.item(i) ?? "";
    const value = (style?.getPropertyValue(property) ?? "").trim();
    if (property.startsWith("--")) {
      continue;
    }
    const name = camel(property);
    const initial = INITIAL_TEXT[name];
    if (initial !== undefined && RESET_TO_INITIAL.has(value)) {
      // A text setting set back to its start is that, never what the elements around it set.
      set[name] = initial;
    } else if (UNSET.has(value)) {
      // `initial` and its like take back what a class set; a text setting then inherits.
      for (const part of Object.keys(components(name, 0))) {
        reset.add(part);
      }
    } else {
      set[camel(property)] = value;
    }
  }
  return { reset, set };
};

/**
 * What an element sets: its classes read by the style system's reader, the classes it could not
 * read said in the warnings, then its inline style over them, component by component, a reset
 * (`initial`) taking a class's value back.
 */
export const styleOf = (
  element: Element,
  classes: ClassReader,
  warn: Warn
): ElementStyle => {
  const reading = classes.read([...element.classList]);
  warn("variant", reading.variants.length);
  warn("unread", reading.unread.length);
  const inline = inlineOf(element);
  const merged = Object.fromEntries(
    Object.entries({
      ...expanded(reading.declarations),
      ...expanded(inline.set),
    }).filter(([name]) => !inline.reset.has(name))
  );
  return folded(merged, warn);
};

const FLEX = new Set(["flex", "inline-flex"]);
const GRID = new Set(["grid", "inline-grid"]);
/** Displays that put an inline element on a line of its own. */
const BLOCKS = new Set(["block", "flow-root", "table", ...FLEX, ...GRID]);

/** Whether it lays its children out as a flex. */
export const isFlex = (style: ElementStyle) => FLEX.has(String(style.display));

/** Whether it lays its children out as a grid. */
export const isGrid = (style: ElementStyle) => GRID.has(String(style.display));

/** Whether its display puts it on a line of its own, whatever its tag. */
export const isBlock = (style: ElementStyle) =>
  BLOCKS.has(String(style.display));

/** Whether it is positioned absolutely, out of the flow. */
export const isAbsolute = (style: ElementStyle) =>
  style.position === "absolute" || style.position === "fixed";

/** Whether what is placed in it is placed from its edges, as its own position says. */
export const isPositioned = (style: ElementStyle) =>
  style.position !== undefined && style.position !== "static";

/** How a container puts its items at its start, or spreads them from there. */
const AT_START = new Set([
  "baseline",
  "flex-start",
  "left",
  "normal",
  "space-between",
  "start",
  "stretch",
]);

const startOf = (...values: (DeclaredValue | undefined)[]): Start => {
  const said = values.filter((value) => value !== undefined).map(String);
  if (said.every((value) => AT_START.has(value))) {
    return "start";
  }
  return said.every((value) => value === "center") ? "middle" : null;
};

/** Where a container puts what it holds along each axis, as its own style says. */
export const beginsAt = (style: ElementStyle): PerAxis<Start> => {
  const { alignContent, alignItems, justifyContent, justifyItems } = style;
  if (isGrid(style)) {
    const both = [style.placeContent, style.placeItems];
    return {
      x: startOf(justifyContent, justifyItems, ...both),
      y: startOf(alignContent, alignItems, ...both),
    };
  }
  if (!isFlex(style)) {
    return { x: startOf(style.textAlign), y: "start" };
  }
  const direction = String(style.flexDirection ?? "row");
  const along = direction.endsWith("-reverse") ? null : startOf(justifyContent);
  const across = startOf(alignItems);
  return direction.startsWith("column")
    ? { x: across, y: along }
    : { x: along, y: across };
};

const SIDE_NAMES = ["top", "right", "bottom", "left"];
const OWN_PLACES = ["alignSelf", "justifySelf", "placeSelf", "order"];

/** Whether an item's own style takes it from where its container puts it. */
export const isMoved = (style: ElementStyle): boolean =>
  OWN_PLACES.some((name) => !isUnset(style[name])) ||
  (isPositioned(style) &&
    !isAbsolute(style) &&
    SIDE_NAMES.some((name) => !isUnset(style[name])));

/** Whether a value sets nothing: none, `0`, `auto`. */
export const isUnset = (value: DeclaredValue | undefined) =>
  value === undefined ||
  value === 0 ||
  value === "0" ||
  value === "none" ||
  value === "auto";
