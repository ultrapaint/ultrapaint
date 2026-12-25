/**
 * The type scale a new application starts from, Tailwind's: each size with its line height. The
 * default look lists it (`default-look.ts`), and a component's text takes from it the line height
 * of its size, as `text-sm` gives both in the application (ADR 0015).
 */
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import { lineHeightName, variableOf } from "@ultrapaint/contracts/token-table";
import {
  parseNumber,
  ROOT_PX,
  resolveCalc,
  toPx,
} from "@ultrapaint/contracts/token-value";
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

const pixelsOf = (size: string | number): number | null =>
  typeof size === "string" ? toPx(size) : size;

/**
 * The line height of a look's font size: its token's, or the scale's. It is a share of the size
 * where one can be told, so that a larger text in the part (the page's own, or the part's in a
 * variant) is not set on the smaller one's lines; the length it is where the size changes with the
 * theme, as the share would. Undefined for a size of neither, which adds nothing.
 */
export const lineHeightOf =
  (designSystem: DesignSystem | null) =>
  (size: string | number): string | undefined => {
    if (!isToken(size)) {
      const px = pixelsOf(size);
      const step = TYPE_SCALE.find((s) => s.size * ROOT_PX === px);
      return step && `calc(${step.lineHeight} / ${step.size})`;
    }
    const name = tokenName(size);
    const token = designSystem?.typography.sizes.find((t) => t.name === name);
    if (!token?.lineHeight) {
      return;
    }
    // Tailwind writes a share as a sum: `calc(1.25 / 0.875)`.
    const lineHeight = resolveCalc(token.lineHeight) ?? token.lineHeight;
    if (parseNumber(lineHeight) !== null) {
      return token.lineHeight;
    }
    const [line, text] = [pixelsOf(lineHeight), pixelsOf(token.value)];
    const isOneSize = Object.keys(token.values ?? {}).length === 0;
    return line && text && isOneSize
      ? `calc(${line} / ${text})`
      : `var(${variableOf(lineHeightName(name))})`;
  };
