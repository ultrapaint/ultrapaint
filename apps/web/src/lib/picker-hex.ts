import { hexOf, parseColor } from "@ultrapaint/contracts/token-value";

/** A colour as a colour picker takes it: `#rrggbb`, or black for what is no colour. */
export const pickerHex = (css: string | undefined) => {
  const color = css ? parseColor(css) : null;
  return color ? hexOf(color).slice(0, 7) : "#000000";
};
