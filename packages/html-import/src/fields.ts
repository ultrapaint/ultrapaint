/**
 * A node's fields from an element's style (ADR 0010): its size and bounds, its spacing, fill,
 * border, corners, shadow and opacity, a stack's alignment and gap, and a text's settings, every
 * value written as the design system's token where it has one. What a field cannot hold is
 * counted in the warnings. Pure.
 */
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import {
  BORDER_SIDES,
  type BorderSide,
  type BorderStyle,
  type BoxBorder,
  type CrossAlign,
  type MainAlign,
  type Padding,
  type Size,
  type TextAlign,
} from "@ultrapaint/contracts/document";
import type { DeclaredValue } from "@ultrapaint/contracts/node-style";
import { spacingStepOf, tokenOf } from "@ultrapaint/contracts/token-table";
import { parseColor, ROOT_PX, toPx } from "@ultrapaint/contracts/token-value";
import { borderOfSides, CSS_SIDE } from "@ultrapaint/design-document/border";
import { JUSTIFY } from "@ultrapaint/design-document/css";
import { isToken, tokenName } from "@ultrapaint/design-document/tokens";
import { type ElementStyle, isUnset } from "./element-style.ts";
import type { PerAxis, Place } from "./markup.ts";
import type { Values } from "./values.ts";
import type { Warn } from "./warnings.ts";

/** How a node's parent lays it out, which says what growing and stretching fill. */
export type Layout = "row" | "column" | "group";

const ITEMS: Readonly<Record<string, CrossAlign>> = {
  baseline: "baseline",
  center: "center",
  end: "end",
  "flex-end": "end",
  "flex-start": "start",
  start: "start",
  stretch: "stretch",
};
/** `justify-content` as a stack's alignment: the format's own words, `JUSTIFY` the other way. */
const ALIGN: Readonly<Record<string, MainAlign>> = {
  ...(Object.fromEntries(
    Object.entries(JUSTIFY).map(([k, v]) => [v, k])
  ) as Record<string, MainAlign>),
  end: "end",
  "space-evenly": "around",
  start: "start",
};
const TEXT_ALIGN: Readonly<Record<string, TextAlign>> = {
  center: "center",
  end: "end",
  left: "start",
  right: "end",
  start: "start",
};
const BORDER_STYLES: readonly BorderStyle[] = ["solid", "dashed", "dotted"];
const WEIGHTS: Readonly<Record<string, number>> = { bold: 700, normal: 400 };
/** The whole of a parent but for some lengths, as the code writes a filling child's width beside its margins. */
const WHOLE_BUT_RE = /^calc\(100% - (.+)\)$/;
/** Between two lengths taken off, not inside one. */
const TAKEN_OFF_RE = / - (?![^(]*\))/;
/** A step of the spacing scale as a length: Tailwind has no variable for each. */
const STEP_RE = /^calc\(var\(--spacing(?:, ?[^)]*)?\) \* (-?[\d.]+)\)$/;
/** A token by its variable, its value beside it or not: `var(--spacing-gutter, 18px)`. */
const VAR_RE = /^var\(--([\w-]+)(?:, ?.*)?\)$/;
const HUGS = new Set(["fit-content", "max-content", "min-content"]);
export const URL_RE = /url\(/i;
const LAYER_SPLIT_RE = /,(?![^(]*\))/;
const NUMBER_RE = /^-?\d*\.?\d+$/;
/** A line height the format reads as a multiple of the size, as a number: one below 4. */
const MULTIPLE_BELOW = 4;
/** The largest radius, a full one: Tailwind's `rounded-full`, as the editor writes it. */
const FULL_RADIUS = 9999;

const compact = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined)
  ) as T;

/** A number written as a string, `"1.5"`, as a number; anything else as it is. */
const numeric = (value: DeclaredValue | undefined) =>
  typeof value === "string" && NUMBER_RE.test(value) ? Number(value) : value;

/**
 * A line height as the format holds it: pixels keep their unit, as a bare number below 4 is a
 * multiple of the size there; a multiple written as one (`"1.5"`) a number; a token as it is.
 */
const leadingOf = (value: DeclaredValue) => {
  if (typeof value === "number") {
    return `${value}px`;
  }
  // The format reads a number of 4 or more as pixels: a larger multiple stays as written.
  const multiple = numeric(value);
  return typeof multiple === "number" && multiple >= MULTIPLE_BELOW
    ? value
    : multiple;
};

/** The fields every node has, as a box's. */
export type BoxFields = ReturnType<ReturnType<typeof makeFields>["box"]>;

export const makeFields = (
  values: Values,
  designSystem: DesignSystem | null | undefined,
  warn: Warn
) => {
  /** A length in pixels, a token's own where it names one: `$spacing-4` on a 4px base is 16. */
  const pxOf = (value: DeclaredValue): number | null => {
    if (typeof value === "number") {
      return value;
    }
    if (!isToken(value)) {
      return toPx(value);
    }
    const name = tokenName(value);
    const step = spacingStepOf(name);
    if (step !== null) {
      return step * values.stepPx;
    }
    const css = tokenOf(designSystem, name)?.value;
    return css === undefined ? null : toPx(css);
  };

  /** Whether two lists of lengths add up to the same, one with no pixels of its own by its name. */
  const isSameLength = (
    some: readonly DeclaredValue[],
    others: readonly DeclaredValue[]
  ): boolean => {
    const [a, b] = [some, others].map((lengths) => ({
      px: lengths.reduce<number>((sum, length) => sum + (pxOf(length) ?? 0), 0),
      unknown: lengths
        .filter((length) => pxOf(length) === null)
        .map(String)
        .sort(),
    }));
    return a?.px === b?.px && a?.unknown.join("\n") === b?.unknown.join("\n");
  };

  /** Whether a size is the whole of its parent but for the box's own margins, as stretching is. */
  const isWholeButMargins = (
    value: DeclaredValue,
    margins: readonly (DeclaredValue | undefined)[]
  ): boolean => {
    const off = String(value).match(WHOLE_BUT_RE)?.[1];
    if (off === undefined) {
      return false;
    }
    /** A length written as CSS as the token it is, or a step's pixels. */
    const asWritten = (length: DeclaredValue): DeclaredValue => {
      const css = String(length);
      const step = css.match(STEP_RE)?.[1];
      if (step !== undefined) {
        return Number(step) * values.stepPx;
      }
      const name = css.match(VAR_RE)?.[1];
      return name === undefined ? length : `$${name}`;
    };
    return isSameLength(
      off.split(TAKEN_OFF_RE).map(asWritten),
      margins.filter((margin) => margin !== undefined).map(asWritten)
    );
  };

  /** One axis of a box: pixels, the room it fills, or its content's; else warned. */
  const sizeOf = (
    value: DeclaredValue | undefined,
    margins: readonly (DeclaredValue | undefined)[]
  ): Size | undefined => {
    if (value === undefined || value === "auto") {
      return;
    }
    if (value === "100%" || isWholeButMargins(value, margins)) {
      return "fill";
    }
    if (HUGS.has(String(value))) {
      return "hug";
    }
    const px = pxOf(value);
    if (px === null) {
      warn("size");
      return;
    }
    return px;
  };

  const sizes = (style: ElementStyle, parent: Layout) => {
    let width = sizeOf(style.width, [style.marginLeft, style.marginRight]);
    let height = sizeOf(style.height, [style.marginTop, style.marginBottom]);
    // Growing into the free room is filling the parent's main axis; stretching, its cross axis,
    // only where that axis is left to it, its size `auto` and neither of its margins `auto`.
    const grows = style.flexGrow !== undefined && Number(style.flexGrow) > 0;
    const stretches = (
      size: Size | undefined,
      margins: readonly ("Top" | "Right" | "Bottom" | "Left")[]
    ) =>
      style.alignSelf === "stretch" &&
      size === undefined &&
      margins.every((side) => style[`margin${side}`] !== "auto");
    if (parent === "row") {
      width = grows ? "fill" : width;
      height = stretches(height, ["Top", "Bottom"]) ? "fill" : height;
    } else if (parent === "column") {
      height = grows ? "fill" : height;
      width = stretches(width, ["Left", "Right"]) ? "fill" : width;
    }
    return { height, width };
  };

  /** Padding or margin side by side, one value for all four where they agree. */
  const spacingSides = (
    style: ElementStyle,
    property: "padding" | "margin"
  ): Padding | undefined => {
    const [top, right, bottom, left] = ["Top", "Right", "Bottom", "Left"].map(
      (side) => {
        const value = style[`${property}${side}`];
        if (value === "auto" && property === "margin") {
          // A margin of `auto` centres the box, which the format keeps.
          return value;
        }
        return value === undefined || isUnset(value)
          ? undefined
          : values.spacing(value);
      }
    );
    if ([top, right, bottom, left].every((v) => v === undefined)) {
      return;
    }
    if (top !== undefined && [right, bottom, left].every((v) => v === top)) {
      return top;
    }
    return compact({ bottom, left, right, top });
  };

  /** A fill's colour as the design system's token, its gradients as written, its images out. */
  const fillOf = (style: ElementStyle): string | undefined => {
    if (style.background === undefined) {
      return;
    }
    let fill = String(style.background);
    if (URL_RE.test(fill)) {
      warn("backgroundImage");
      fill = fill
        .split(LAYER_SPLIT_RE)
        .map((layer) => layer.trim())
        .filter((layer) => !URL_RE.test(layer))
        .join(", ");
    }
    if (fill === "" || fill === "transparent") {
      return;
    }
    return parseColor(fill) === null && !isToken(fill)
      ? fill
      : String(values.of("color", fill));
  };

  /**
   * A border side by side (ADR 0009): a side is drawn where it has a width and a line, as a
   * browser draws it. The style is the box's: sides of different styles are warned and drawn in
   * the first one's.
   */
  const borderOf = (style: ElementStyle): BoxBorder | undefined => {
    const sides: Record<string, BorderSide> = {};
    const lines: string[] = [];
    for (const side of BORDER_SIDES) {
      const name = `border${CSS_SIDE[side]}`;
      const width = style[`${name}Width`];
      const line = String(style[`${name}Style`] ?? "none");
      if (
        isUnset(width) ||
        width === undefined ||
        width === 0 ||
        line === "none" ||
        line === "hidden"
      ) {
        continue;
      }
      lines.push(line);
      const color = style[`${name}Color`];
      sides[side] = compact({
        color:
          color === undefined || color === "currentColor" || isUnset(color)
            ? undefined
            : String(values.of("color", color)),
        width: values.of("borderWidth", width),
      });
    }
    const [line] = lines;
    if (line === undefined) {
      return;
    }
    if (lines.some((l) => l !== line)) {
      warn("borderSides");
    }
    return (
      borderOfSides({
        ...sides,
        style: BORDER_STYLES.find((s) => s === line) ?? "solid",
      }) ?? undefined
    );
  };

  /** A corner's radius as a token of the design system's, a full one as it is. */
  const radiusOf = (radius: DeclaredValue | undefined) => {
    if (radius === undefined || isUnset(radius)) {
      return;
    }
    return radius === FULL_RADIUS ? radius : values.of("radius", radius);
  };

  /** The fields every node has: its size and bounds, spacing, fill, border, corners and shadow. */
  const box = (style: ElementStyle, parent: Layout) => {
    // A minimum of 0 binds nothing; a maximum of 0 holds the box shut.
    const bound = (value: DeclaredValue | undefined) =>
      isUnset(value) ? undefined : value;
    const maximum = (value: DeclaredValue | undefined) =>
      value === undefined || value === "none" ? undefined : value;
    const opacity = style.opacity === undefined ? 1 : Number(style.opacity);
    const shadow = style.boxShadow;
    return compact({
      ...sizes(style, parent),
      border: borderOf(style),
      fill: fillOf(style),
      margin: spacingSides(style, "margin"),
      maxHeight: maximum(style.maxHeight),
      maxWidth: maximum(style.maxWidth),
      minHeight: bound(style.minHeight),
      minWidth: bound(style.minWidth),
      opacity: opacity < 1 && opacity >= 0 ? opacity : undefined,
      padding: spacingSides(style, "padding"),
      radius: radiusOf(style.borderRadius),
      shadow:
        shadow === undefined || isUnset(shadow)
          ? undefined
          : String(values.of("shadow", shadow)),
    });
  };

  /** A stack's alignment on both axes, its gap along its axis and its wrap. */
  const stack = (style: ElementStyle, layout: "row" | "column") => {
    const gap = style[layout === "row" ? "columnGap" : "rowGap"];
    const wrap = style.flexWrap;
    return compact({
      align: ALIGN[String(style.justifyContent)],
      crossAlign: ITEMS[String(style.alignItems)],
      gap: gap === undefined || isUnset(gap) ? undefined : values.spacing(gap),
      wrap: wrap === "wrap" || wrap === "wrap-reverse" ? true : undefined,
    });
  };

  /** A weight as a token of the design system's, else a number: `bold` is 700. */
  const weightOf = (css: DeclaredValue | undefined) => {
    if (css === undefined || (typeof css === "string" && isToken(css))) {
      return css;
    }
    const text = String(css);
    const weight =
      WEIGHTS[text] ?? (NUMBER_RE.test(text) ? Number(text) : undefined);
    return weight === undefined
      ? undefined
      : numeric(values.of("fontWeight", String(weight)));
  };

  /** A colour as the design system's token, where one holds it. */
  const colorOf = (color: DeclaredValue) => String(values.of("color", color));

  /** A text's settings, each its own or the one it inherits, as the design system's tokens. */
  const text = (settings: ElementStyle) => {
    const size =
      settings.fontSize === undefined
        ? undefined
        : values.of("fontSize", settings.fontSize);
    // A type size token brings the line height it is paired with.
    const paired =
      typeof size === "string" && isToken(size)
        ? `$${tokenName(size)}--line-height`
        : undefined;
    const { color, fontFamily, letterSpacing, lineHeight, textAlign } =
      settings;
    return compact({
      align:
        textAlign === undefined ? undefined : TEXT_ALIGN[String(textAlign)],
      color:
        color === undefined || color === "currentColor"
          ? undefined
          : colorOf(color),
      font:
        fontFamily === undefined
          ? undefined
          : String(values.of("font", fontFamily)),
      lineHeight:
        lineHeight === undefined ||
        lineHeight === "normal" ||
        lineHeight === paired
          ? undefined
          : leadingOf(values.of("leading", lineHeight)),
      size,
      tracking:
        letterSpacing === undefined || letterSpacing === "normal"
          ? undefined
          : values.of("tracking", letterSpacing),
      weight: weightOf(settings.fontWeight),
    });
  };

  /**
   * Where an element positioned absolutely is drawn in its group (ADR 0009): its `left` and
   * `top` in pixels; one in another unit, or a box placed from the right or the bottom, at 0 and
   * warned.
   */
  const position = (style: ElementStyle): { x: number; y: number } => {
    const at = (value: DeclaredValue | undefined) =>
      value === undefined || value === "auto" ? undefined : pxOf(value);
    const x = at(style.left);
    const y = at(style.top);
    const unread =
      x === null ||
      y === null ||
      (style.left === undefined && !isUnset(style.right)) ||
      (style.top === undefined && !isUnset(style.bottom));
    if (unread) {
      warn("position");
    }
    return { x: Math.round(x ?? 0), y: Math.round(y ?? 0) };
  };

  /** A length in pixels; null for none. Any `em` is the same one for all, near enough the root's. */
  const lengthOf = (value: DeclaredValue | undefined) => {
    if (value === undefined) {
      return null;
    }
    return typeof value === "string" && !isToken(value)
      ? toPx(value, { em: ROOT_PX })
      : pxOf(value);
  };

  /** What some lengths leave of a whole one; null where any is not said in a length. */
  const leftOf = (
    whole: DeclaredValue | undefined,
    ...some: (DeclaredValue | undefined)[]
  ) =>
    some
      .map(lengthOf)
      .reduce<number | null>(
        (left, length) =>
          left === null || length === null ? null : left - length,
        lengthOf(whole)
      );

  /** Where a style places a box, from the left and the top of the box `around` it. */
  const placedAt = (
    style: ElementStyle,
    around: ElementStyle = {}
  ): PerAxis<Place> => {
    const isSaid = (value: DeclaredValue | undefined) =>
      value !== undefined && value !== "auto";
    const from = (
      near: DeclaredValue | undefined,
      far: DeclaredValue | undefined,
      own: DeclaredValue | undefined,
      whole: DeclaredValue | undefined
    ): Place => {
      if (near !== undefined && isSaid(near)) {
        return near === "50%" ? "middle" : pxOf(near);
      }
      return isSaid(far) ? leftOf(whole, far, own) : undefined;
    };
    return {
      x: from(style.left, style.right, style.width, around.width),
      y: from(style.top, style.bottom, style.height, around.height),
    };
  };

  /** How tall a style makes a box at least, in pixels: undefined where it does not say, null for no length. */
  const heightOf = ({ height, minHeight }: ElementStyle) => {
    const said = [height, minHeight].find(
      (value) => value !== undefined && value !== "auto"
    );
    return said === undefined ? undefined : pxOf(said);
  };

  /**
   * The room a style leaves on the left and at the top, in pixels: around a box, or in it. Null
   * for one that is no length, as `auto` is.
   */
  const roomOf = (
    style: ElementStyle,
    name: "margin" | "padding"
  ): PerAxis<number | null> => {
    const roomAt = (value: DeclaredValue | undefined) =>
      value === undefined ? 0 : pxOf(value);
    return {
      x: roomAt(style[`${name}Left`]),
      y: roomAt(style[`${name}Top`]),
    };
  };

  /**
   * How wide and how tall a style draws a box, in pixels, one placed from both edges of the box
   * `around` it as what they leave of that one; null where either is not said in a length.
   */
  const drawnSize = (
    style: ElementStyle,
    around?: ElementStyle
  ): { readonly height: number; readonly width: number } | null => {
    const { bottom, left, right, top } = style;
    const width =
      style.width === undefined
        ? leftOf(around?.width, left, right)
        : lengthOf(style.width);
    const height =
      style.height === undefined
        ? leftOf(around?.height, top, bottom)
        : lengthOf(style.height);
    return width === null || height === null ? null : { height, width };
  };

  return {
    box,
    colorOf,
    drawnSize,
    heightOf,
    placedAt,
    position,
    roomOf,
    stack,
    text,
  };
};
