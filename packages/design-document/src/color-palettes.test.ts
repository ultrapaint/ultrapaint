import type { ColorFamily } from "@ultrapaint/contracts/color-system";
import { contrastRatio } from "@ultrapaint/contracts/token-value";
import { describe, expect, it } from "vitest";
import {
  cssOf,
  maxChroma,
  oklchOf,
  PALETTE_STEPS,
  seedPalettes,
} from "./color-palettes.ts";

const family = (
  name: string,
  color: string,
  extra: Partial<ColorFamily> = {}
): ColorFamily => ({ color, kind: "accent", name, ...extra });

const paletteOf = (f: ColorFamily, options = {}) => {
  const palette = seedPalettes([f], options).get(f.name);
  if (!palette) {
    throw new Error(`no palette for ${f.name}`);
  }
  return palette;
};

describe("maxChroma", () => {
  it("is wider in Display P3 than in sRGB", () => {
    expect(maxChroma(0.6, 145, "display-p3")).toBeGreaterThan(
      maxChroma(0.6, 145, "srgb")
    );
  });

  it("is nothing for black or white", () => {
    expect(maxChroma(0, 145, "display-p3")).toBe(0);
    expect(maxChroma(1, 145, "display-p3")).toBe(0);
  });
});

describe("seedPalettes", () => {
  it("steps a seed into twelve steps, 0 to 1000, in light and dark", () => {
    const palette = paletteOf(family("blue", "oklch(65% 0.2 250)"));
    expect(Object.keys(palette.light).map(Number)).toEqual([...PALETTE_STEPS]);
    expect(Object.keys(palette.dark).map(Number)).toEqual([...PALETTE_STEPS]);
  });

  it("keeps the seed's lightness and hue at 700, as colourful as P3 draws it", () => {
    const { light } = paletteOf(family("blue", "oklch(65% 0.05 250)"));
    expect(light[700].l).toBeCloseTo(0.65, 3);
    expect(light[700].h).toBeCloseTo(250, 1);
    expect(light[700].c).toBeCloseTo(maxChroma(0.65, 250, "display-p3"), 3);
  });

  it("takes the family's share of that chroma", () => {
    const full = paletteOf(family("blue", "oklch(65% 0.2 250)")).light[700].c;
    const half = paletteOf(family("blue", "oklch(65% 0.2 250)", { chroma: 50 }))
      .light[700].c;
    expect(half).toBeCloseTo(full / 2, 4);
  });

  it("gives every hue the same lightness at its backgrounds and borders", () => {
    const { light } = paletteOf(family("yellow", "oklch(90% 0.2 95)"));
    const { light: dark } = paletteOf(family("blue", "oklch(40% 0.2 250)"));
    for (const step of [0, 50, 100, 200, 300, 400, 500] as const) {
      expect(light[step].l).toBeCloseTo(dark[step].l, 6);
    }
  });

  it("makes the light theme's page white and its text dark, the dark theme's the other way", () => {
    const { dark, light } = paletteOf(
      family("neutral", "oklch(50% 0 0)", { chroma: 0, kind: "neutral" })
    );
    expect(cssOf(light[50])).toBe("oklch(100% 0 0)");
    expect(light[1000].l).toBeLessThan(0.2);
    expect(dark[0].l).toBeLessThan(0.2);
    expect(dark[1000].l).toBeGreaterThan(0.9);
  });

  it("puts the even table's steps five apart at 4.5:1 or more, for any two hues", () => {
    const red = paletteOf(family("red", "oklch(60% 0.25 25)"), {
      scale: "even",
    });
    const teal = paletteOf(family("teal", "oklch(80% 0.15 180)"), {
      scale: "even",
    });
    for (const step of [100, 200, 300, 400, 500] as const) {
      const far = (step + 500) as 600;
      expect(
        contrastRatio(cssOf(red.light[step]), cssOf(teal.light[far]))
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("with even chroma, makes every family as colourful as the least of them can be", () => {
    const palettes = seedPalettes(
      [
        family("yellow", "oklch(90% 0.2 95)"),
        family("blue", "oklch(45% 0.2 264)"),
      ],
      { chroma: "even" }
    );
    const yellow = palettes.get("yellow")?.light[700].c ?? 0;
    const blue = palettes.get("blue")?.light[700].c ?? 0;
    expect(yellow).toBeCloseTo(blue, 4);
    expect(yellow).toBeCloseTo(
      Math.min(
        maxChroma(0.9, 95, "display-p3"),
        maxChroma(0.45, 264, "display-p3")
      ),
      3
    );
  });

  it("steps the dark theme from its own seed when the family has one", () => {
    const { dark, light } = paletteOf(
      family("blue", "oklch(45% 0.2 250)", { darkColor: "oklch(70% 0.2 200)" })
    );
    expect(light[700].h).toBeCloseTo(250, 1);
    expect(dark[700].h).toBeCloseTo(200, 1);
    expect(dark[700].l).toBeCloseTo(0.7, 3);
  });

  it("holds every step inside the Display P3 gamut at its own lightness", () => {
    for (const scale of ["mixed", "even"] as const) {
      const palette = paletteOf(family("lime", "oklch(85% 0.3 125)"), {
        scale,
      });
      for (const theme of [palette.light, palette.dark]) {
        for (const step of PALETTE_STEPS) {
          const { c, h, l } = theme[step];
          expect(c, `${scale} ${step}`).toBeLessThanOrEqual(
            maxChroma(l, h, "display-p3") + 1e-9
          );
        }
      }
    }
  });

  it("leaves out a family whose colour does not read", () => {
    expect(seedPalettes([family("x", "var(--x)")], {}).size).toBe(0);
  });
});

describe("oklchOf", () => {
  it("reads any CSS colour as OKLCH", () => {
    expect(oklchOf("#ffffff")?.l).toBeCloseTo(1, 3);
  });

  it("is null for what is no colour", () => {
    expect(oklchOf("nope")).toBeNull();
  });
});
