/**
 * A box's border side by side (ADR 0170): every reader and writer of the format takes it through
 * these, the one form and the sides form alike. A side left out has no border; a side drawn has a
 * width of 1 and the text's colour unless it says otherwise, as a border on every side has.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  BORDER_SIDES,
  type BorderSide,
  type BorderSideName,
  type BorderSides,
  type BorderStyle,
  type BoxBorder,
} from "@ultrapaint/contracts/document";
import { isRecord, sameJson } from "./tree.ts";

/** Each side's name in a CSS property: `borderBottomWidth`. */
export const CSS_SIDE: Readonly<
  Record<BorderSideName, "Top" | "Right" | "Bottom" | "Left">
> = { bottom: "Bottom", left: "Left", right: "Right", top: "Top" };

/** Whether a border is written side by side: it names a side. */
export const isBorderSides = (border: unknown): border is BorderSides =>
  isRecord(border) && BORDER_SIDES.some((side) => border[side] !== undefined);

/** A border's colour and width with what is left out dropped. */
const sideOf = (color: unknown, width: unknown): BorderSide => ({
  ...(color !== undefined && { color: color as string }),
  ...(width !== undefined && { width: width as string | number }),
});

/**
 * Each side a border draws, and its style, the one form spread over its four sides; none for no
 * border. Read off JSON as a page holds it.
 */
export const borderSidesOf = (border: unknown): BorderSides => {
  if (!isRecord(border)) {
    return {};
  }
  const style = border.style as BorderStyle | undefined;
  const out: Record<string, unknown> = style === undefined ? {} : { style };
  for (const side of BORDER_SIDES) {
    const own = isBorderSides(border)
      ? border[side]
      : sideOf(border.color, border.width);
    if (isRecord(own)) {
      out[side] = sideOf(own.color, own.width);
    }
  }
  return out as BorderSides;
};

/**
 * A border as it is written: one border when every side is drawn alike, else the sides it draws,
 * and `null` when it draws none.
 */
export const borderOfSides = (sides: BorderSides): BoxBorder | null => {
  const drawn = BORDER_SIDES.filter((side) => sides[side] !== undefined);
  if (drawn.length === 0) {
    return null;
  }
  const style = sides.style === undefined ? {} : { style: sides.style };
  const [first] = drawn.map((side) => sides[side]);
  if (
    drawn.length === BORDER_SIDES.length &&
    drawn.every((side) => sameJson(sides[side], first))
  ) {
    return { ...first, ...style };
  }
  return Object.fromEntries([
    ...Object.entries(style),
    ...drawn.map((side) => [side, sides[side]]),
  ]) as BoxBorder;
};

/**
 * A border with a field of these sides set, or taken off with `null`; a side not drawn is drawn
 * by a value, as a border's side is, and left undrawn by a `null`. Each other side keeps what it
 * had.
 */
export const withBorderSides = (
  border: unknown,
  sides: readonly BorderSideName[],
  field: "color" | "width",
  value: JsonValue
): BoxBorder | null => {
  const next: Record<string, unknown> = { ...borderSidesOf(border) };
  for (const side of sides) {
    if (value === null && next[side] === undefined) {
      continue;
    }
    const own: Record<string, unknown> = { ...(next[side] as BorderSide) };
    if (value === null) {
      delete own[field];
    } else {
      own[field] = value;
    }
    next[side] = own;
  }
  return borderOfSides(next as BorderSides);
};

/** What a border side by side holds that none of its sides draws: a colour or a width of its own. */
export const strayOfSides = (border: unknown): readonly string[] =>
  isBorderSides(border)
    ? ["color", "width"].filter(
        (key) => (border as Record<string, unknown>)[key] !== undefined
      )
    : [];

/**
 * A border side by side whose four sides agree written as one border (`borderOfSides`); anything
 * else as it is, a stray colour or width kept for the inert fields to name.
 */
export const settleBorder = (border: unknown): unknown =>
  isBorderSides(border) && strayOfSides(border).length === 0
    ? borderOfSides(borderSidesOf(border))
    : border;

/**
 * Where a border holds a colour, by the path the checks name it with, and what it holds there:
 * `color` for a border on every side, `bottom.color` for each side drawn.
 */
export const borderColours = (
  border: unknown
): readonly (readonly [string, unknown])[] => {
  if (isBorderSides(border)) {
    return BORDER_SIDES.flatMap((side) => {
      const drawn = border[side];
      return drawn === undefined
        ? []
        : [[`${side}.color`, drawn.color] as const];
    });
  }
  return isRecord(border) ? [["color", border.color]] : [];
};
