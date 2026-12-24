/** How a field's values read as text, and how one that writes them its own way reads them back. */
import type { JsonValue } from "@ultrapaint/contracts/base";
import { isToken, tokenName } from "@ultrapaint/design-document/tokens";

/**
 * How a field writes its values and reads them back, where they are shown as something else than
 * what is saved: an opacity saved as `0.4` is `40%`.
 */
export interface ValueWriting {
  /** The value typed, or null for what is none of the field's. */
  readonly read: (typed: string) => JsonValue;
  /** The value as every part of the field shows it. */
  readonly text: (value: JsonValue) => string;
}

/** How a value reads in a field: a token by its name, pixels as a number. */
export const displayOf = (value: JsonValue | undefined): string => {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value === "number") {
    return String(Math.round(value * 100) / 100);
  }
  return isToken(value) ? tokenName(value) : String(value);
};
