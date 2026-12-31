/**
 * The soft shadows around a box, as they are seen (ADR 0017): which one shows most over what it
 * falls on, and whether any does. Pure: `record.ts` says how much of each is seen on each side.
 */

import { SIDES_AROUND, type SideAround } from "./cells.ts";
import { channels, fadedTo, sameColour, seenOver } from "./colours.ts";
import type { BoxShadow, CastShadow } from "./record.ts";

/** What a shadow is taken to lie on where that is a picture or a gradient, not one known colour. */
const UNKNOWN = "#808080";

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
  readonly sides: readonly SideAround[];
}

/**
 * The soft shadows of a box drawn at `opacity`, as they are seen over the colour `behindAt` each of
 * its sides, where that is one. Undefined where none is told from what is behind.
 */
export const seenShadowOf = (
  { cast }: BoxShadow,
  behindAt: (side: SideAround) => string | undefined,
  opacity = 1
): SeenShadow | undefined => {
  const under = SIDES_AROUND.map((side) => {
    const behind = behindAt(side);
    // What shows through it is not known either.
    return (
      seenOver(behind?.startsWith("#") ? behind : UNKNOWN, UNKNOWN) ?? UNKNOWN
    );
  });
  const over = ({ css, seen }: CastShadow, side: SideAround, on: string) =>
    seenOver(fadedTo(shadowColourOf(css), seen[side] ?? 0), on) ?? on;
  /** What is seen at `side` of `drawn` there, which is as faint as the box. */
  const fainter = (drawn: string, side: SideAround) =>
    seenOver(fadedTo(drawn, opacity), under[side] as string) ?? drawn;
  const sides = SIDES_AROUND.filter(
    (side) =>
      !sameColour(
        fainter(
          cast.reduceRight(
            (on, shadow) => over(shadow, side, on),
            under[side] as string
          ),
          side
        ),
        under[side]
      )
  );
  if (sides.length === 0) {
    return;
  }
  /** How far from what is behind the box a shadow by itself is, on the side it shows most. */
  const strengthOf = (shadow: CastShadow) =>
    Math.max(
      ...sides.flatMap((side) => {
        const on = under[side] as string;
        const from = channels(on);
        return channels(fainter(over(shadow, side, on), side)).map((v, k) =>
          Math.abs(v - (from[k] ?? 0))
        );
      })
    );
  const strengths = cast.map(strengthOf);
  const most = strengths.indexOf(Math.max(...strengths));
  return { css: (cast[most] as CastShadow).css, sides };
};
