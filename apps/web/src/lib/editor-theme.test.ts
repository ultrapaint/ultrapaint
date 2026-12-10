import { readFileSync } from "node:fs";
import { contrastRatio } from "@ultrapaint/contracts/token-value";
import { describe, expect, it } from "vitest";
import {
  EDITOR_CONTRAST,
  editorColors,
  editorColorsCss,
  editorThemeCss,
} from "./editor-theme.ts";

const ACCENTS = ["ultramarine", "teal", "green", "orange", "graphite"] as const;

describe("the editor's colours", () => {
  it("are the stylesheet the colour system makes", () => {
    const written = readFileSync(
      new URL("../theme.css", import.meta.url),
      "utf8"
    );
    expect(written).toBe(editorThemeCss());
  });

  it("set their text in three levels plainly apart, in each theme, at every contrast", () => {
    for (const contrast of [
      EDITOR_CONTRAST.min,
      EDITOR_CONTRAST.default,
      EDITOR_CONTRAST.max,
    ]) {
      for (const c of Object.values(editorColors("ultramarine", contrast))) {
        const on = (text: string) => contrastRatio(text, c.background) ?? 0;
        expect(on(c.foreground)).toBeGreaterThanOrEqual(10);
        expect(on(c["muted-foreground"])).toBeGreaterThanOrEqual(4.5);
        expect(on(c["faint-foreground"])).toBeGreaterThanOrEqual(3);
        expect(on(c["muted-foreground"])).toBeLessThan(on(c.foreground));
        expect(on(c["faint-foreground"])).toBeLessThan(
          on(c["muted-foreground"])
        );
      }
    }
  });

  it("read firmer at a higher contrast", () => {
    const low = editorColors("ultramarine", EDITOR_CONTRAST.default);
    const high = editorColors("ultramarine", 70);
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
    const css = editorColorsCss("teal", 60);
    expect(css).toContain("html:root:not(.dark) {");
    expect(css).toContain("html:root.dark {");
  });

  it("take each accent as the primary, its text readable on it", () => {
    for (const accent of ACCENTS) {
      for (const c of Object.values(
        editorColors(accent, EDITOR_CONTRAST.default)
      )) {
        expect(
          contrastRatio(c["primary-foreground"], c.primary)
        ).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.ring, c.background)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
