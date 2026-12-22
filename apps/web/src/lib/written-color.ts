/**
 * A colour picked, written the way the value it replaces was (ADR 0023): `#3B82F6` stays a hex,
 * `oklch(62.3% 0.188 259.8)` an `oklch()` with its lightness a percentage. No colour is narrowed
 * to fit: one a notation of sRGB has no room for is written as `oklch()`, and a colour that did
 * not change keeps its text.
 */
import {
  type Color,
  type ColorFormat,
  type ColorGamut,
  colorDistance,
  formatColor,
  isInGamut,
} from "@ui-sdk/core/color";
import {
  formatNumber,
  parseColor,
  toOklch,
  toWideRgb,
  type WideRgbSpace,
} from "@ultrapaint/contracts/token-value";

export type { Color } from "@ui-sdk/core/color";

/** Nearer than this in OKLab is one colour: under the smallest step of a channel. */
const SAME = 1e-4;

const HEX_RE = /^#/;
const UPPER_RE = /[A-F]/;
const NAME_RE = /^(?:color\(\s*)?([a-z][\w-]*).*$/s;
const PERCENT_FIRST_RE = /\(\s*[\d.]+%/;
const PERCENT_ALPHA_RE = /\/\s*[\d.]+%\s*\)$/;
const FIRST_NUMBER_RE = /\(([\d.]+)/;
const ALPHA_RE = / \/ ([\d.]+)\)$/;

/** The notations a colour is written back in, by the name CSS writes them under. */
const FORMATS: Partial<Record<string, ColorFormat>> = {
  "display-p3": "display-p3",
  hsl: "hsl",
  hsla: "hsl",
  hwb: "hwb",
  lab: "lab",
  lch: "lch",
  oklab: "oklab",
  oklch: "oklch",
  rgb: "srgb",
  rgba: "srgb",
  "srgb-linear": "srgb-linear",
  xyz: "xyz-d65",
  "xyz-d50": "xyz-d50",
  "xyz-d65": "xyz-d65",
};
/** The wide RGB spaces ui-sdk does not write. */
const WIDE_SPACES: readonly WideRgbSpace[] = [
  "a98-rgb",
  "prophoto-rgb",
  "rec2020",
];
const SRGB_FORMATS: readonly ColorFormat[] = ["hex", "srgb", "hsl", "hwb"];
/** Fewer digits where a value is a byte or a percentage: `rgb(59 130 246)`, `hsl(217.2 91.2% 59.8%)`. */
const PRECISION: Partial<Record<ColorFormat, number>> = {
  hsl: 4,
  hwb: 4,
  srgb: 3,
};

const nameOf = (like: string) => like.toLowerCase().replace(NAME_RE, "$1");

/** The notation a value is in: hex where it is a name, or no colour. */
const formatOf = (like: string): ColorFormat => {
  if (HEX_RE.test(like) || !parseColor(like)) {
    return "hex";
  }
  // The wide spaces, which `inWideSpace` writes, hold any colour as `oklch()` does.
  return FORMATS[nameOf(like)] ?? (like.includes("(") ? "oklch" : "hex");
};

/** `color` in the wide RGB space `like` is in; null when it is in none of them. */
const inWideSpace = (color: Color, like: string): string | null => {
  const space = WIDE_SPACES.find((s) => s === nameOf(like));
  const xyz = space && parseColor(formatColor(color, "xyz-d65"));
  if (!xyz) {
    return null;
  }
  const channels = toWideRgb(space, xyz).map((n) => formatNumber(n, 5));
  const alpha = color.alpha < 1 ? ` / ${formatNumber(color.alpha)}` : "";
  return `color(${space} ${channels.join(" ")}${alpha})`;
};

const percent = (n: string, of: number) =>
  `${Number(((Number(n) / of) * 100).toFixed(2))}%`;

/** A function's small habits kept: commas, a lightness or an opacity as a percentage. */
const inTheWayOf = (css: string, format: ColorFormat, like: string) => {
  if (like.includes(",")) {
    const alpha = ALPHA_RE.test(css);
    const listed = css.replace(" / ", " ").replaceAll(" ", ", ");
    return alpha ? listed.replace("(", "a(") : listed;
  }
  let out = css;
  if (PERCENT_FIRST_RE.test(like) && ["oklch", "oklab"].includes(format)) {
    out = out.replace(FIRST_NUMBER_RE, (_, n: string) => `(${percent(n, 1)}`);
  } else if (PERCENT_FIRST_RE.test(like) && ["lab", "lch"].includes(format)) {
    out = out.replace(FIRST_NUMBER_RE, (_, n: string) => `(${percent(n, 100)}`);
  }
  return PERCENT_ALPHA_RE.test(like)
    ? out.replace(ALPHA_RE, (_, n: string) => ` / ${percent(n, 1)})`)
    : out;
};

/** A value as the picker holds one, in OKLCH: black where it is no colour the editor reads. */
export const fromCss = (css: string | undefined): Color => {
  const color = parseColor(css ?? "");
  return color
    ? { alpha: color.alpha, coords: [...toOklch(color)], space: "oklch" }
    : { alpha: 1, coords: [0, 0, 0], space: "oklch" };
};

/** A colour as the picker takes one: all of it, whatever it is written as elsewhere. */
export const asOklch = (color: Color): string => formatColor(color, "oklch");

/** `color`, written as `like` is. */
export const writtenLike = (color: Color, like: string | undefined): string => {
  const text = like?.trim() ?? "";
  const before = parseColor(text) && fromCss(text);
  if (
    before &&
    Math.abs(before.alpha - color.alpha) < SAME &&
    colorDistance(before, color) < SAME
  ) {
    return text;
  }
  const wide = inWideSpace(color, text);
  if (wide) {
    return wide;
  }
  const format = formatOf(text);
  if (SRGB_FORMATS.includes(format) && !isInGamut(color, "srgb")) {
    return formatColor(color, "oklch");
  }
  const css = formatColor(color, format, { precision: PRECISION[format] });
  if (format === "hex") {
    return UPPER_RE.test(text) && HEX_RE.test(text) ? css.toUpperCase() : css;
  }
  return inTheWayOf(css, format, text);
};

/**
 * The colours a picker keeps to while a value is dragged: sRGB's for a notation that writes no
 * other, so the notation stays, and Display P3's for the rest. False, no edge at all, for a value
 * already past them, which opening the picker must not pull in.
 */
export const pickingIn = (like: string | undefined): ColorGamut | false => {
  const text = like?.trim() ?? "";
  if (SRGB_FORMATS.includes(formatOf(text))) {
    return "srgb";
  }
  return isInGamut(fromCss(text), "p3") ? "p3" : false;
};
