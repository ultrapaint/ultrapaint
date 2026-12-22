import {
  type Color,
  colorDistance,
  parseColor as read,
} from "@ui-sdk/core/color";
import { hexOf, parseColor } from "@ultrapaint/contracts/token-value";
import { describe, expect, it } from "vitest";
import { fromCss, pickingIn, writtenLike } from "./written-color.ts";

/** A colour picked in the picker, which holds every one in OKLCH. */
const picked = (l: number, c: number, h: number, alpha = 1): Color => ({
  alpha,
  coords: [l, c, h],
  space: "oklch",
});

/** Greener than sRGB shows, inside Display P3. */
const WIDE = picked(0.8, 0.28, 145);

const readBack = (css: string): Color => {
  const color = read(css);
  if (!color) {
    throw new Error(`${css} is not a colour`);
  }
  return color;
};

const OKLCH_RE = /^oklch\(/;
const HALF_HEX_RE = /^#[0-9a-f]{6}80$/;
const HALF_RE = / \/ 0\.5\)$/;
const HALF_LEGACY_RE = /^rgba\(\d+, \d+, \d+, 0\.5\)$/;
const HALF_PERCENT_RE = / \/ 50%\)$/;
const FUNCTION_NAME_END_RE = /[ (]/;

/** A value, and the notation a colour picked over it is written in. */
const NOTATIONS: [string, RegExp][] = [
  ["#3b82f6", /^#[0-9a-f]{6}$/],
  ["#3B82F6", /^#[0-9A-F]{6}$/],
  ["rebeccapurple", /^#[0-9a-f]{6}$/],
  ["rgb(59 130 246)", /^rgb\(\d+ \d+ \d+\)$/],
  ["rgba(59, 130, 246, 0.5)", /^rgb\(\d+, \d+, \d+\)$/],
  ["hsl(217 91% 60%)", /^hsl\([\d.]+ [\d.]+% [\d.]+%\)$/],
  ["hwb(217 23% 4%)", /^hwb\([\d.]+ [\d.]+% [\d.]+%\)$/],
  ["oklch(0.623 0.188 259.8)", /^oklch\(0\.\d+ 0\.\d+ [\d.]+\)$/],
  ["oklch(62.3% 0.188 259.8)", /^oklch\([\d.]+% 0\.\d+ [\d.]+\)$/],
  ["oklab(0.623 -0.03 -0.18)", /^oklab\(0\.\d+ -?0\.\d+ -?0\.\d+\)$/],
  ["lab(54 9 -65)", /^lab\([\d.]+ -?[\d.]+ -?[\d.]+\)$/],
  ["lch(54 66 278)", /^lch\([\d.]+ [\d.]+ [\d.]+\)$/],
  ["color(display-p3 0.3 0.5 0.9)", /^color\(display-p3 [\d. ]+\)$/],
  ["color(srgb-linear 0.3 0.5 0.9)", /^color\(srgb-linear [\d. ]+\)$/],
];

describe("a picked colour, written", () => {
  it.each(NOTATIONS)("keeps the notation of %s", (like, notation) => {
    const color = picked(0.6, 0.1, 30);
    const css = writtenLike(color, like);
    expect(css).toMatch(notation);
    // A byte a channel is the coarsest any of them writes.
    expect(colorDistance(readBack(css), color)).toBeLessThan(3e-3);
    // The editor's own reading of it is the same colour.
    const ours = parseColor(css);
    expect(ours && hexOf(ours)).toBe(
      writtenLike(color, "#000000").toLowerCase()
    );
  });

  it.each([
    "oklch(0.7 0.2 150)",
    "oklab(0.7 -0.1 0.1)",
    "lab(70 -60 40)",
    "lch(70 80 150)",
    "color(display-p3 0.3 0.8 0.4)",
  ])("keeps a wide colour whole in %s", (like) => {
    const css = writtenLike(WIDE, like);
    expect(css.split(FUNCTION_NAME_END_RE)[0]).toBe(
      like.split(FUNCTION_NAME_END_RE)[0]
    );
    expect(colorDistance(readBack(css), WIDE)).toBeLessThan(5e-4);
  });

  it.each(["rec2020", "a98-rgb", "prophoto-rgb"])(
    "keeps a wide colour whole in %s, which ui-sdk does not write",
    (space) => {
      const like = `color(${space} 0.3 0.7 0.2)`;
      const css = writtenLike(WIDE, like);
      expect(css.startsWith(`color(${space} `)).toBe(true);
      expect(colorDistance(fromCss(css), WIDE)).toBeLessThan(5e-4);
      expect(writtenLike({ ...WIDE, alpha: 0.5 }, like)).toBe(
        css.replace(")", " / 0.5)")
      );
    }
  );

  it.each(["#3b82f6", "rgb(59 130 246)", "hsl(217 91% 60%)", "", "nonsense"])(
    "writes a colour %s has no room for as oklch(), never a narrower one",
    (like) => {
      const css = writtenLike(WIDE, like);
      expect(css).toMatch(OKLCH_RE);
      expect(colorDistance(readBack(css), WIDE)).toBeLessThan(5e-4);
    }
  );

  it("writes hex where there is no colour to write like", () => {
    expect(writtenLike(picked(1, 0, 0), undefined)).toBe("#ffffff");
    expect(writtenLike(picked(1, 0, 0), "color-mix(in srgb, red, blue)")).toBe(
      "#ffffff"
    );
  });

  it("writes how opaque it is the way each notation does", () => {
    const half = picked(0.6, 0.1, 30, 0.5);
    expect(writtenLike(half, "#3b82f6")).toMatch(HALF_HEX_RE);
    expect(writtenLike(half, "rgb(1 2 3)")).toMatch(HALF_RE);
    expect(writtenLike(half, "rgba(1, 2, 3, 0.2)")).toMatch(HALF_LEGACY_RE);
    expect(writtenLike(half, "oklch(62% 0.1 30 / 20%)")).toMatch(
      HALF_PERCENT_RE
    );
  });

  it("gives back the text of a colour that did not change", () => {
    for (const like of [
      "#3B82F6",
      "rebeccapurple",
      "hsl(217deg 91.2% 59.8%)",
      "oklch(62.3% 0.188 259.8)",
      "color(rec2020 0.3 0.7 0.2)",
      "transparent",
    ]) {
      expect(writtenLike(fromCss(like), like)).toBe(like);
    }
  });

  it("tells a step of one channel from no change", () => {
    const like = "oklch(0.623 0.188 259.8)";
    expect(writtenLike(picked(0.624, 0.188, 259.8), like)).toBe(
      "oklch(0.624 0.188 259.8)"
    );
  });
});

describe("the colours a picker keeps to", () => {
  it("are sRGB's for a notation of sRGB, and Display P3's for one that goes wider", () => {
    expect(pickingIn("#3b82f6")).toBe("srgb");
    expect(pickingIn("hsl(217 91% 60%)")).toBe("srgb");
    expect(pickingIn("")).toBe("srgb");
    expect(pickingIn("oklch(0.6 0.1 30)")).toBe("p3");
    expect(pickingIn("color(display-p3 0.3 0.5 0.9)")).toBe("p3");
  });

  it("have no edge for a colour already past Display P3", () => {
    expect(pickingIn("oklch(0.8 0.35 145)")).toBe(false);
    expect(pickingIn("color(rec2020 0 1 0)")).toBe(false);
  });
});
