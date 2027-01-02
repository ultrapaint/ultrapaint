import { readFileSync } from "node:fs";
import { contrastRatio } from "@ultrapaint/contracts/token-value";
import { describe, expect, it } from "vitest";
import {
  COLOR_PRESETS,
  type ColorPreset,
  colorPresetOf,
  EDITOR_CONTRAST,
  editorColors,
  editorColorsCss,
  editorThemeCss,
} from "./editor-theme.ts";

/** Paper at one contrast in both themes. */
const paperAt = (contrast: number): ColorPreset => {
  const paper = colorPresetOf("paper");
  return {
    dark: { ...paper.dark, contrast },
    light: { ...paper.light, contrast },
  };
};

/** The levels of text, from what is read first to what is found when looked for. */
const TEXT_ROLES = [
  "foreground",
  "base-foreground",
  "muted-foreground",
  "faint-foreground",
] as const;

describe("the editor's colours", () => {
  it("are the stylesheet the colour system makes", () => {
    const written = readFileSync(
      new URL("../theme.css", import.meta.url),
      "utf8"
    );
    expect(written).toBe(editorThemeCss());
  });

  it("set their text in four levels plainly apart, in each theme, at every contrast", () => {
    for (const contrast of [
      EDITOR_CONTRAST.min,
      EDITOR_CONTRAST.default,
      EDITOR_CONTRAST.max,
    ]) {
      for (const c of Object.values(editorColors(paperAt(contrast)))) {
        const on = (text: string) => contrastRatio(text, c.background) ?? 0;
        const levels = TEXT_ROLES.map((role) => on(c[role]));
        for (const [i, least] of [14, 9, 4.5, 3].entries()) {
          expect(levels[i]).toBeGreaterThanOrEqual(least);
        }
        for (const [i, level] of levels.slice(1).entries()) {
          expect((levels[i] ?? 0) / level).toBeGreaterThan(1.25);
        }
      }
    }
  });

  it("read firmer at a higher contrast", () => {
    const low = editorColors(paperAt(EDITOR_CONTRAST.default));
    const high = editorColors(paperAt(70));
    for (const theme of ["light", "dark"] as const) {
      for (const role of [
        "muted-foreground",
        "faint-foreground",
        "border",
      ] as const) {
        expect(
          contrastRatio(high[theme][role], high[theme].background)
        ).toBeGreaterThan(
          contrastRatio(low[theme][role], low[theme].background) ?? 0
        );
      }
    }
  });

  it("are written over theme.css's by the person's, whichever comes first", () => {
    const css = editorColorsCss(colorPresetOf("tide"));
    expect(css).toContain("html:root:not(.dark) {");
    expect(css).toContain("html:root.dark {");
  });

  it("make every colorPreset's text read in four levels, its accent the primary with its text readable on it", () => {
    for (const { colorPreset } of COLOR_PRESETS) {
      for (const c of Object.values(editorColors(colorPreset))) {
        const on = (text: string) => contrastRatio(text, c.background) ?? 0;
        expect(on(c.foreground)).toBeGreaterThanOrEqual(13);
        expect(on(c["base-foreground"])).toBeGreaterThanOrEqual(9);
        expect(on(c["muted-foreground"])).toBeGreaterThanOrEqual(4.5);
        expect(on(c["faint-foreground"])).toBeGreaterThanOrEqual(3);
        expect(
          contrastRatio(c["primary-foreground"], c.primary)
        ).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.ring, c.background)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("draw a dark theme given a light page in the page's dark twin", () => {
    const paper = colorPresetOf("paper");
    const { dark } = editorColors({
      ...paper,
      dark: { ...paper.dark, background: paper.light.background },
    });
    expect(contrastRatio(dark.background, "#000")).toBeLessThan(
      contrastRatio(dark.background, "#fff") ?? 0
    );
  });
});
