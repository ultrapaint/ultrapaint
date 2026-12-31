/**
 * The soft shadows around a box, as they are seen (ADR 0017): which one shows most over what the box
 * lies on, and whether any does. Pure: `record.ts` says how much of each is seen on each side.
 */

import { channels, fadedTo, sameColour, seenOver } from "./colours.ts";
import type { BoxShadow, CastShadow } from "./record.ts";

/** What a shadow is taken to lie on where that is a picture or a gradient, not one known colour. */
const UNKNOWN = "#808080";

/** The sides of a box, from the top around, as `CastShadow.seen` has them. */
const SIDES = [0, 1, 2, 3] as const;
export type ShadowSide = (typeof SIDES)[number];

/** The colour of a shadow as it is written, `#00000033` of `0 4px 12px #00000033`. */
export const shadowColourOf = (css: string) => css.split(" ").at(-1) ?? "";

const sizesOf = (css: string) => {
  const [x = 0, y = 0, blur = 0, spread = 0] = css
    .split(" ")
    .slice(0, -1)
    .map(Number.parseFloat);
  return { blur, spread, x, y };
};

/** How far a shadow lies from its box, across and down. */
export const offsetOf = (css: string) => {
  const { x, y } = sizesOf(css);
  return { x, y };
};

/** How far out of its box a shadow reaches at most, in px. */
export const reachOf = (css: string) => {
  const { blur, spread, x, y } = sizesOf(css);
  return Math.max(Math.abs(x), Math.abs(y)) + blur + spread;
};

/** Whether a shadow has no blur, and so an edge. */
export const isSharp = (css: string) => sizesOf(css).blur === 0;

/** What is seen of a box's soft shadows: the one that shows most, and the sides any is seen on. */
export interface SeenShadow {
  readonly css: string;
  readonly sides: readonly ShadowSide[];
}

/**
 * The soft shadows of a box drawn at `opacity`, as they are seen over the colour `behind` it, where
 * that is one. Undefined where none is told from what is behind.
 */
export const seenShadowOf = (
  { cast }: BoxShadow,
  behind: string | undefined,
  opacity = 1
): SeenShadow | undefined => {
  const under = behind?.startsWith("#") ? behind : UNKNOWN;
  const over = ({ css, seen }: CastShadow, side: ShadowSide, on: string) =>
    seenOver(fadedTo(shadowColourOf(css), (seen[side] ?? 0) * opacity), on) ??
    on;
  const sides = SIDES.filter(
    (side) =>
      !sameColour(
        cast.reduceRight((on, shadow) => over(shadow, side, on), under),
        under
      )
  );
  if (sides.length === 0) {
    return;
  }
  const from = channels(under);
  /** How far from what is behind the box a shadow by itself is, on the side it shows most. */
  const strengthOf = (shadow: CastShadow) =>
    Math.max(
      ...SIDES.flatMap((side) =>
        channels(over(shadow, side, under)).map((v, k) =>
          Math.abs(v - (from[k] ?? 0))
        )
      )
    );
  const strengths = cast.map(strengthOf);
  const most = strengths.indexOf(Math.max(...strengths));
  return { css: (cast[most] as CastShadow).css, sides };
};
