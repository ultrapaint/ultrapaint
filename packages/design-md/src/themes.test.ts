import { describe, expect, it } from "vitest";
import { inWords, shippedThemes, themesLine, withThemes } from "./themes.ts";

const COLORS = `---
version: alpha
name: Shop
---

## Overview

A shop.

## Colors

Warm neutrals, one blue for action.

## Typography

Inter.
`;

describe("the themes line (ADR 0011)", () => {
  it("names the themes, the default first", () => {
    expect(themesLine(["light", "dark", "dim"])).toBe(
      "Themes: light, dark and dim. Every screen is designed for each."
    );
  });

  it("is drafted first in the Colors section, the authors' prose kept", () => {
    expect(withThemes(COLORS, ["light", "dark"])).toContain(
      "## Colors\n\nThemes: light and dark. Every screen is designed for each.\n\nWarm neutrals, one blue for action.\n"
    );
  });

  it("leaves the sections after it as they are", () => {
    expect(withThemes(COLORS, ["light", "dark"])).toContain(
      "## Typography\n\nInter."
    );
  });

  it("reads back as the themes written", () => {
    expect(shippedThemes(withThemes(COLORS, ["light", "dark", "dim"]))).toEqual(
      ["light", "dark", "dim"]
    );
  });

  it("reads back a product that ships one theme of those it has", () => {
    const light = COLORS.replace(
      "Warm neutrals",
      "Themes: light only. Dark is not shipped yet.\n\nWarm neutrals"
    );
    expect(shippedThemes(light)).toEqual(["light"]);
  });

  it("is the authors' once there: never written over, whatever the themes", () => {
    const light = COLORS.replace(
      "Warm neutrals",
      "Themes: light only.\n\nWarm neutrals"
    );
    expect(withThemes(light, ["light", "dark", "dim"])).toBe(light);
  });

  it("adds a Colors section where the format orders it when there is none", () => {
    const written = withThemes(
      "## Overview\n\nA shop.\n\n## Typography\n\nInter.\n",
      ["light", "dark"]
    );
    expect([
      written.indexOf("## Overview") < written.indexOf("## Colors"),
      written.indexOf("## Colors") < written.indexOf("## Typography"),
      shippedThemes(written),
    ]).toEqual([true, true, ["light", "dark"]]);
  });

  it.each(["Color", "Colour", "Colours"])(
    "writes the themes in a section headed %s, and adds no Colors beside it",
    (heading) => {
      const written = withThemes(
        `## ${heading}\n\nInk on paper.\n\n## Typography\n\nInter.\n`,
        ["light", "dark"]
      );
      expect(written.match(/^## .*$/gm)).toEqual([
        `## ${heading}`,
        "## Typography",
      ]);
      expect(shippedThemes(written)).toEqual(["light", "dark"]);
    }
  );

  it("writes nothing for a design system of one theme", () => {
    expect(withThemes(COLORS, ["light"])).toBe(COLORS);
  });

  it("lists in words, the last after and", () => {
    expect([
      inWords(["a"]),
      inWords(["a", "b"]),
      inWords(["a", "b", "c"]),
    ]).toEqual(["a", "a and b", "a, b and c"]);
  });
});
