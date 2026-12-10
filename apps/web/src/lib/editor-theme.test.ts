import { readFileSync } from "node:fs";
import { contrastRatio } from "@ultrapaint/contracts/token-value";
import { describe, expect, it } from "vitest";
import {
  EDITOR_CONTRAST,
  editorColors,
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

  it("set their text in three levels plainly apart, in each theme", () => {
    for (const theme of ["light", "dark"] as const) {
      const c = editorColors("ultramarine", EDITOR_CONTRAST.default, theme);
      const on = (text: string) => contrastRatio(text, c.background) ?? 0;
      expect(on(c.foreground)).toBeGreaterThanOrEqual(15);
      expect(on(c["muted-foreground"])).toBeGreaterThanOrEqual(6.5);
      expect(on(c["faint-foreground"])).toBeGreaterThanOrEqual(3);
      expect(on(c["muted-foreground"])).toBeLessThan(on(c.foreground));
      expect(on(c["faint-foreground"])).toBeLessThan(on(c["muted-foreground"]));
    }
  });

  it("read firmer with More contrast", () => {
    for (const theme of ["light", "dark"] as const) {
      const base = editorColors("ultramarine", EDITOR_CONTRAST.default, theme);
      const more = editorColors("ultramarine", EDITOR_CONTRAST.more, theme);
      for (const role of [
        "muted-foreground",
        "faint-foreground",
        "border",
      ] as const) {
        expect(contrastRatio(more[role], more.background)).toBeGreaterThan(
          contrastRatio(base[role], base.background) ?? 0
        );
      }
    }
  });

  it("take each accent as the primary, its text readable on it", () => {
    for (const accent of ACCENTS) {
      for (const theme of ["light", "dark"] as const) {
        const c = editorColors(accent, EDITOR_CONTRAST.default, theme);
        expect(
          contrastRatio(c["primary-foreground"], c.primary)
        ).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.ring, c.background)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
