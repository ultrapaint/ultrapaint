import { assert, describe, it } from "@effect/vitest";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { FrameLayout } from "@ultrapaint/contracts/pages";
import { drawnThemeOf, viewsOf } from "./services/drawn-views.ts";

/** A desktop page naming no theme, with a view of it as wide in each of these. */
const withViewsIn = (...themes: string[]): FrameLayout => ({
  height: 900,
  preset: "desktop",
  views: themes.map((theme, i) => ({
    height: 900,
    id: theme,
    theme,
    width: 1440,
    x: 1520 * (i + 1),
    y: 0,
  })),
  width: 1440,
  x: 0,
  y: 0,
});

const inThemes = (...themes: string[]) => ({ ...emptyDesignSystem(), themes });

/** A canvas whose page `home` is so framed, its pages in `theme` when it names one. */
const canvasOf = (home: FrameLayout, theme?: string) => ({
  frames: { home },
  ...(theme !== undefined && { defaults: { theme } }),
});

describe("the theme a view is drawn in (ADR 0011)", () => {
  const darkFirst = inThemes("dark", "light");

  it("is its own, then its canvas's, then the design system's default", () => {
    const inLight = { defaults: { theme: "light" } };
    assert.strictEqual(drawnThemeOf(darkFirst, inLight, "dark"), "dark");
    assert.strictEqual(drawnThemeOf(darkFirst, inLight, undefined), "light");
    assert.strictEqual(drawnThemeOf(darkFirst, {}, undefined), "dark");
  });

  it("is the default for one the design system does not have", () => {
    assert.strictEqual(drawnThemeOf(darkFirst, {}, "sepia"), "dark");
  });

  it("is light where the design system names no theme, and with none", () => {
    assert.strictEqual(
      drawnThemeOf(emptyDesignSystem(), {}, undefined),
      "light"
    );
    assert.strictEqual(drawnThemeOf(null, undefined, undefined), "light");
  });
});

describe("a page's views", () => {
  const darkFirst = inThemes("dark", "light");

  it("are one picture for the page and its view in the theme it is drawn in", () => {
    const layout = canvasOf(withViewsIn("dark", "light"));
    assert.deepStrictEqual(
      viewsOf(layout, "home", darkFirst).map((v) => v.drawnIn),
      ["dark", "light"]
    );
  });

  it("are the page and its view where the two are in different themes", () => {
    const layout = canvasOf(withViewsIn("dark"), "light");
    assert.deepStrictEqual(
      viewsOf(layout, "home", darkFirst).map((v) => v.drawnIn),
      ["light", "dark"]
    );
  });

  it("are the one asked for, drawn in the theme asked", () => {
    const layout = canvasOf(withViewsIn("light"));
    assert.deepStrictEqual(
      viewsOf(layout, "home", darkFirst, { theme: "light", width: 390 }),
      [{ drawnIn: "light", height: 900, theme: "light", width: 390 }]
    );
  });
});
