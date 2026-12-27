// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { typeOf } from "./drawn-type.ts";

const drawn = {
  color: "rgb(24, 24, 27)",
  fontFamily: '"Figtree Variable", sans-serif',
  fontSize: "22px",
  fontWeight: "700",
  letterSpacing: "normal",
  lineHeight: "33px",
};

describe("typeOf", () => {
  it("says a text's type as its fields write it: the first face, a named weight, ratios", () => {
    expect(typeOf({ ...drawn, letterSpacing: "-0.44px" })).toEqual({
      color: "rgb(24, 24, 27)",
      font: "Figtree Variable",
      lineHeight: "1.5",
      size: "22",
      tracking: "-0.02em",
      weight: "Bold",
    });
  });

  it("says Auto for a normal line height and 0 for normal tracking", () => {
    expect(typeOf({ ...drawn, lineHeight: "normal" })).toMatchObject({
      lineHeight: "Auto",
      tracking: "0",
    });
  });
});
