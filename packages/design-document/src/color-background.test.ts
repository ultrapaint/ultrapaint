import type { ColorFamily } from "@ultrapaint/contracts/color-system";
import { contrastRatio } from "@ultrapaint/contracts/token-value";
import { describe, expect, it } from "vitest";
import { backgroundPalettes, themeOf, twinOf } from "./color-background.ts";
import { cssOf, oklchOf, type Palette } from "./color-palettes.ts";

const FAMILIES: ColorFamily[] = [
  { color: "#000000", kind: "neutral", name: "neutral" },
  // A mid tone that neither white nor a near-black ink reads on at 4.5:1.
  { color: "oklch(58% 0.12 250)", kind: "primary", name: "primary" },
  { color: "oklch(85% 0.17 85)", kind: "status", name: "warning" },
];

const palettesOn = (background: string, contrast?: number) => {
  const palettes = backgroundPalettes(FAMILIES, background, contrast);
  if (!palettes) {
    throw new Error(`${background} does not read`);
  }
  const get = (name: string): Palette => {
    const palette = palettes.get(name);
    if (!palette) {
      throw new Error(`no ${name}`);
    }
    return palette;
  };
  return {
    neutral: get("neutral"),
    primary: get("primary"),
    warning: get("warning"),
  };
};

const read = (a: Parameters<typeof cssOf>[0], b: Parameters<typeof cssOf>[0]) =>
  contrastRatio(cssOf(a), cssOf(b)) ?? 0;

const lightOf = (css: string) => {
  const color = oklchOf(css);
  if (!color) {
    throw new Error(css);
  }
  return color;
};

describe("themeOf", () => {
  it("calls a background light when dark text reads better on it", () => {
    expect(themeOf(lightOf("#f4f4f5"))).toBe("light");
    expect(themeOf(lightOf("#18181b"))).toBe("dark");
  });
});

describe("twinOf", () => {
  it("makes a light background's twin dark and a dark one's light, its hue kept", () => {
    const warm = lightOf("oklch(97% 0.01 70)");
    const twin = twinOf(warm);
    expect(themeOf(twin)).toBe("dark");
    expect(twin.h).toBeCloseTo(70, 1);
    expect(themeOf(twinOf(lightOf("#101014")))).toBe("light");
  });
});

describe("backgroundPalettes", () => {
  it("keeps the background as the page of its own theme and makes the other theme its twin", () => {
    const { neutral } = palettesOn("#101014");
    expect(cssOf(neutral.dark[0])).toBe(cssOf(lightOf("#101014")));
    expect(themeOf(neutral.light[0])).toBe("light");
  });

  it("reads its text on the page and every surface, at every contrast, whatever the background", () => {
    for (const background of [
      "#ffffff",
      "#f3efe6",
      "#1b1d24",
      "oklch(40% 0.08 250)",
    ]) {
      for (const contrast of [15, 30, 60, 100]) {
        const { neutral } = palettesOn(background, contrast);
        for (const theme of ["light", "dark"] as const) {
          const run = neutral[theme];
          for (const surface of [0, 50, 100, 200, 300] as const) {
            const at = `${background} at ${contrast}, ${theme}, on ${surface}`;
            expect(read(run[1000], run[surface]), at).toBeGreaterThanOrEqual(7);
            expect(read(run[900], run[surface]), at).toBeGreaterThanOrEqual(
              4.5
            );
            expect(read(run[600], run[surface]), at).toBeGreaterThanOrEqual(3);
          }
        }
      }
    }
  });

  it("sets the surfaces and text further apart the higher the contrast", () => {
    const low = palettesOn("#ffffff", 15).neutral.light;
    const high = palettesOn("#ffffff", 100).neutral.light;
    expect(read(high[400], high[0])).toBeGreaterThan(read(low[400], low[0]));
    expect(read(high[900], high[0])).toBeGreaterThan(read(low[900], low[0]));
  });

  it("keeps the quiet fill as far from a dark card as from a light page", () => {
    const { dark, light } = palettesOn("oklch(99% 0.002 75)").neutral;
    const onCard = Math.abs(dark[100].l - dark[50].l);
    const onPage = Math.abs(light[100].l - light[0].l);
    expect(onCard).toBeCloseTo(onPage, 3);
  });

  it("makes each family's fill one its ink reads on, its ink the page's darkest text or white", () => {
    for (const contrast of [15, 100]) {
      const { neutral, primary, warning } = palettesOn("#ffffff", contrast);
      const { 1000: darkInk } = neutral.light;
      for (const family of [primary, warning]) {
        for (const theme of ["light", "dark"] as const) {
          const { 700: fill } = family[theme];
          expect(
            Math.max(read(fill, lightOf("#ffffff")), read(fill, darkInk))
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("makes each family's text one that reads on the page and its quiet fill", () => {
    const { neutral, primary, warning } = palettesOn("#ffffff");
    for (const family of [primary, warning]) {
      for (const theme of ["light", "dark"] as const) {
        const run = family[theme];
        for (const under of [neutral[theme][0], run[200]]) {
          expect(read(run[900], under)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("is null when the background is no colour", () => {
    expect(backgroundPalettes(FAMILIES, "var(--page)")).toBeNull();
  });
});
