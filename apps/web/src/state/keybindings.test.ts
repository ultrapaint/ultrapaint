import { describe, expect, it } from "vitest";
import { overridesOf } from "./keybindings.ts";

describe("overridesOf", () => {
  it("reads keys saved for the prototype as the presentation's", () => {
    expect(overridesOf({ "workspace:prototype": ["Alt+2"] })).toEqual({
      "workspace:presentation": ["Alt+2"],
    });
  });

  it("reads keys saved for the Prototype place as the Animations place's", () => {
    expect(overridesOf({ "panel:prototype": ["Alt+5"] })).toEqual({
      "panel:animations": ["Alt+5"],
    });
  });

  it("drops keys it cannot read", () => {
    expect(overridesOf({ "workspace:design": [42] })).toEqual({});
  });
});
