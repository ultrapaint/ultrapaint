import type { ColorSystem } from "@ultrapaint/contracts/color-system";
import { colorTemplate } from "@ultrapaint/design-document/color-system";
import { describe, expect, it } from "vitest";
import {
  withFamily,
  withMethod,
  withNewFamily,
  withoutFamily,
} from "./color-system-choices.ts";

const custom = colorTemplate("custom").system;
const names = (system: ColorSystem) => system.families.map((f) => f.name);

describe("withNewFamily", () => {
  it("adds the first usual status not taken, after the primary and the statuses", () => {
    const one = withNewFamily(custom, "status");
    expect(names(one)).toEqual(["neutral", "primary", "danger"]);
    const two = withNewFamily(withNewFamily(one, "accent"), "status");
    expect(names(two)).toEqual([
      "neutral",
      "primary",
      "danger",
      "warning",
      "blue",
    ]);
    expect(two.families.at(3)).toMatchObject({
      color: "oklch(65% 0.2 80)",
      kind: "status",
    });
  });

  it("numbers a family once the usual names are taken", () => {
    let system = custom;
    for (let i = 0; i < 11; i += 1) {
      system = withNewFamily(system, "accent");
    }
    expect(names(system).slice(-2)).toEqual(["accent-2", "accent-3"]);
  });
});

describe("withoutFamily", () => {
  it("takes out a status or an accent, never the neutral or the primary", () => {
    const one = withNewFamily(custom, "status");
    expect(names(withoutFamily(one, "danger"))).toEqual(names(custom));
    expect(withoutFamily(one, "primary")).toEqual(one);
    expect(withoutFamily(one, "neutral")).toEqual(one);
  });
});

describe("withFamily", () => {
  it("changes the family named and no other", () => {
    const changed = withFamily(custom, "primary", { usage: "The main action" });
    expect(changed.families.at(1)?.usage).toBe("The main action");
    expect(changed.families.at(0)).toEqual(custom.families.at(0));
    const { usage: _usage, ...bare } = custom.families.at(1) ?? {};
    const back = withFamily(changed, "primary", { usage: undefined });
    expect(back.families.at(1)).toEqual(bare);
    expect(Object.keys(back.families.at(1) ?? {})).not.toContain("usage");
  });
});

describe("withMethod", () => {
  it("fills in a white page and the usual contrast from a background, and keeps them back", () => {
    const background = withMethod(custom, "background");
    expect(background).toMatchObject({
      background: "#ffffff",
      contrast: 30,
      method: "background",
    });
    const dark = { ...background, background: "#111111" };
    expect(withMethod(withMethod(dark, "seeds"), "background").background).toBe(
      "#111111"
    );
  });

  it("fills in the mixed scale from seeds", () => {
    const inputs = colorTemplate("three-inputs").system;
    expect(withMethod(inputs, "seeds")).toMatchObject({
      chroma: "max",
      method: "seeds",
      scale: "mixed",
    });
    expect(withMethod(inputs, "background")).toBe(inputs);
  });
});
