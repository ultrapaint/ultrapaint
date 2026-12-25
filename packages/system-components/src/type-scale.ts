/**
 * The type scale a new application starts from, Tailwind's: each size with its line height. The
 * default look lists it (`default-look.ts`), and a component's text takes from it the line height
 * of its size, as `text-sm` gives both in the application (ADR 0015).
 */
import { lineHeightName } from "@ultrapaint/contracts/token-table";
import { parseNumber, ROOT_PX, toPx } from "@ultrapaint/contracts/token-value";
import type { StyleContext } from "@ultrapaint/design-document/css";
import { isToken, tokenName } from "@ultrapaint/design-document/tokens";

/** Sizes and line heights in rem. */
export const TYPE_SCALE: readonly {
  readonly lineHeight: number;
  readonly name: string;
  readonly size: number;
}[] = [
  { lineHeight: 1, name: "text-xs", size: 0.75 },
  { lineHeight: 1.25, name: "text-sm", size: 0.875 },
  { lineHeight: 1.5, name: "text-base", size: 1 },
  { lineHeight: 1.75, name: "text-lg", size: 1.125 },
  { lineHeight: 1.75, name: "text-xl", size: 1.25 },
  { lineHeight: 2, name: "text-2xl", size: 1.5 },
  { lineHeight: 2.25, name: "text-3xl", size: 1.875 },
  { lineHeight: 2.5, name: "text-4xl", size: 2.25 },
];

const pixelsOf = (size: string | number | undefined): number | null =>
  typeof size === "string" ? toPx(size) : (size ?? null);

/**
 * The line height of a look's font size: its token's, or the scale's. It is a share of the size,
 * never a length, so that a larger text in the part (the page's own, or the part's in a variant)
 * is not set on the smaller one's lines. Undefined for a size of neither, which adds nothing.
 */
export const lineHeightOf =
  ({ resolver }: StyleContext) =>
  (size: string | number): string | undefined => {
    if (!isToken(size)) {
      const px = pixelsOf(size);
      const step = TYPE_SCALE.find((s) => s.size * ROOT_PX === px);
      return step && `calc(${step.lineHeight} / ${step.size})`;
    }
    const name = tokenName(size);
    const lineHeight = resolver.valueOf(lineHeightName(name));
    if (lineHeight === undefined || parseNumber(lineHeight) !== null) {
      return lineHeight;
    }
    const [line, text] = [
      pixelsOf(lineHeight),
      pixelsOf(resolver.valueOf(name)),
    ];
    return line && text ? `calc(${line} / ${text})` : undefined;
  };
