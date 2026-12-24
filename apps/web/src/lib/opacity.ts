/**
 * An opacity as the editor writes it and reads it: a percentage on every surface, whatever it is
 * saved as, which is a number from 0 to 1.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { StyleOption } from "../components/style-combobox.tsx";
import { displayOf, type ValueWriting } from "./value-writing.ts";

/** What is typed for an opacity: a number, with a `%` or not; `40px` is taken as `40`. */
const TYPED_RE = /^(-?\d*\.?\d+)\s*(%|px)?$/;

/** Past this many decimals no percentage is told from the next. */
const DECIMALS = 6;

/** An opacity from 0 to 1 as a percentage, with two decimals at most. */
export const percentOf = (opacity: number): number =>
  Math.round(opacity * 10_000) / 100;

/** An opacity as text, with two decimals at most: `40%`, `12.5%`; a token by its name. */
export const opacityText = (opacity: JsonValue): string =>
  typeof opacity === "number" ? `${percentOf(opacity)}%` : displayOf(opacity);

/**
 * The opacity typed, from 0 to 1, or null for what is none. With a `%` it is a percentage;
 * without one a number up to 1 is the fraction itself and a number above it a percentage, so
 * `0.4`, `40` and `40%` are one opacity and `1` is all of it.
 */
export const opacityOf = (typed: string): number | null => {
  const match: RegExpExecArray | null = TYPED_RE.exec(typed.trim());
  if (!match) {
    return null;
  }
  const n = Number(match[1]);
  const share =
    match[2] === "%" || n > 1 ? Number((n / 100).toFixed(DECIMALS)) : n;
  return Math.min(1, Math.max(0, share));
};

/** How a field of opacities writes them and reads what is typed. */
export const OPACITY_WRITING: ValueWriting = {
  read: opacityOf,
  text: opacityText,
};

/** The opacities an opacity field offers, a node's and a component's look's alike. */
export const OPACITY_OPTIONS: readonly StyleOption[] = [
  1, 0.9, 0.75, 0.5, 0.25, 0.1, 0,
].map((o) => ({ label: opacityText(o), value: String(o) }));
