import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import { describe, expect, it } from "vitest";
import {
  darkNeutrals,
  givesRole,
  onDarkPaper,
  paperIn,
  roleIn,
} from "./paper.ts";

/** A design system of these themes and one group of tokens, each its default's and its others'. */
const system = (
  themes: readonly string[],
  tokens: readonly {
    name: string;
    value: string;
    values?: Record<string, string>;
  }[] = [],
  more: Partial<DesignSystem> = {}
): DesignSystem => ({
  ...emptyDesignSystem(),
  colors: [{ name: "Colours", tokens: [...tokens] }],
  themes: [...themes],
  ...more,
});
const BACKGROUND = {
  name: "color-background",
  value: "#fdf6e3",
  values: { dark: "#101820" },
};
const LOOK_DARK = "#09090b";

describe("the paper's colour (ADR 0011)", () => {
  it("is white in a light theme, whatever the design's background is", () => {
    expect(paperIn(system(["light", "dark"], [BACKGROUND]), "light")).toBe(
      "#ffffff"
    );
  });

  it("is the design's background in a dark theme", () => {
    expect(paperIn(system(["light", "dark"], [BACKGROUND]), "dark")).toBe(
      "#101820"
    );
  });

  it("is the design's default background in a default theme that is dark by another name", () => {
    const night = { name: "color-background", value: "#0b1026" };
    expect(paperIn(system(["midnight-dark"], [night]), "midnight-dark")).toBe(
      "#0b1026"
    );
  });

  it("is the token's of a detailed system that has the role", () => {
    const detailed = system(
      ["light", "dark"],
      [{ ...BACKGROUND, name: "background-color-default" }],
      { tokenPreset: "detailed" }
    );
    expect(paperIn(detailed, "dark")).toBe("#101820");
  });

  it.each<[string, DesignSystem | null, string]>([
    ["no design system", null, "dark"],
    ["one without a background", system(["light", "dark"]), "dark"],
    [
      "one whose background has no value",
      system(["light", "dark"], [{ name: "color-background", value: "" }]),
      "dark",
    ],
    [
      "one without a background, in a dark theme of another name",
      system(["light", "midnight-dark"]),
      "midnight-dark",
    ],
    // The frames declare nothing of the design's for it, so the look's dark colours win there.
    [
      "one that neither lists `dark` nor has a value in it",
      system(["light"], [{ name: "color-background", value: "#fdf6e3" }]),
      "dark",
    ],
  ])("is the default look's dark one with %s", (_, ds, theme) => {
    expect(paperIn(ds, theme)).toBe(LOOK_DARK);
  });

  it.each(["dark", "midnight-dark"])(
    "is the default look's for a colour only the look has, or for none there is, in %s",
    (theme) => {
      const named = (value: string) =>
        system([theme], [{ name: "color-background", value }]);
      expect(paperIn(named("var(--color-popover)"), theme)).toBe("#18181b");
      expect(paperIn(named("$color-popover"), theme)).toBe("#18181b");
      expect(paperIn(named("var(--color-dusk)"), theme)).toBe(LOOK_DARK);
      expect(paperIn(named("var(--color-dusk, #101820)"), theme)).toBe(
        "#101820"
      );
    }
  );
});

describe("the text colour of a theme", () => {
  const text = {
    name: "color-foreground",
    value: "#1f2430",
    values: { dark: "#e8e2d0" },
  };

  it("is the design's in that theme", () => {
    const own = system(["light", "dark"], [text]);
    expect(givesRole(own, "color-foreground")).toBe(true);
    expect(roleIn(own, "color-foreground", "light")).toBe("#1f2430");
    expect(roleIn(own, "color-foreground", "dark")).toBe("#e8e2d0");
  });

  it("is the default look's where the design has none", () => {
    const bare = system(["light", "dark"]);
    expect(givesRole(bare, "color-foreground")).toBe(false);
    expect(roleIn(bare, "color-foreground", "light")).toBe("#09090b");
    expect(roleIn(bare, "color-foreground", "dark")).toBe("#fafafa");
  });
});

describe("the default look's dark colours on the paper of a dark theme of another name", () => {
  it("are those the design system gives no value", () => {
    const declared = darkNeutrals(
      system(["light", "midnight-dark"], [BACKGROUND]),
      "midnight-dark"
    );
    expect(declared).toMatchObject({
      "--color-foreground": "#fafafa",
      "--color-muted": "#27272a",
    });
    expect(declared).not.toHaveProperty("--color-background");
  });

  it.each(["dark", "light"])(
    "are none in `%s`, which the look has",
    (theme) => {
      expect(darkNeutrals(system(["light", "dark"]), theme)).toEqual({});
    }
  );
});

describe("a page on dark paper", () => {
  const page = { children: [], id: "home", type: "page" as const };

  it("is one with no fill, in a dark theme", () => {
    expect(onDarkPaper(page, undefined, "dark")).toBe(true);
    expect(onDarkPaper(page, {}, "midnight-dark")).toBe(true);
  });

  it.each<[string, Parameters<typeof onDarkPaper>]>([
    ["one in a light theme", [page, undefined, "light"]],
    ["one with a fill", [{ ...page, fill: "#222222" }, undefined, "dark"]],
    ["one whose canvas gives it a fill", [page, { fill: "#222222" }, "dark"]],
    ["an element", [{ ...page, type: "row" }, undefined, "dark"]],
    ["none", [null, undefined, "dark"]],
  ])("is not %s", (_, args) => {
    expect(onDarkPaper(...args)).toBe(false);
  });
});
