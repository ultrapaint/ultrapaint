import { describe, expect, it } from "vitest";
import { OPACITY_OPTIONS, opacityOf, opacityText } from "./opacity.ts";

describe("an opacity as text", () => {
  it.each([
    [1, "100%"],
    [0.4, "40%"],
    [0.33, "33%"],
    [0.07, "7%"],
    [0, "0%"],
  ])("writes %d as %s", (opacity, text) => {
    expect(opacityText(opacity)).toBe(text);
  });

  it("has as many decimals as its share needs, two at most", () => {
    expect(opacityText(0.125)).toBe("12.5%");
    expect(opacityText(0.3333)).toBe("33.33%");
    expect(opacityText(0.333_33)).toBe("33.33%");
  });

  it("is the token's name when a token gives it", () => {
    expect(opacityText("$opacity-muted")).toBe("opacity-muted");
  });
});

describe("an opacity typed", () => {
  it.each(["40", "40%", "40 %", "0.4", ".4"])(
    "is the same opacity as %s",
    (typed) => {
      expect(opacityOf(typed)).toBe(0.4);
    }
  );

  it("is a fraction up to 1 and a percentage above it", () => {
    expect(opacityOf("1")).toBe(1);
    expect(opacityOf("0")).toBe(0);
    expect(opacityOf("100")).toBe(1);
    expect(opacityOf("12.5")).toBe(0.125);
    expect(opacityOf("0.33333333")).toBe(0.333_333_33);
  });

  it("is a percentage whatever its number with a % after it", () => {
    expect(opacityOf("1%")).toBe(0.01);
    expect(opacityOf("0.4%")).toBe(0.004);
    expect(opacityOf("1.1%")).toBe(0.011);
  });

  it("is held between nothing and all of it", () => {
    expect(opacityOf("-20")).toBe(0);
    expect(opacityOf("250")).toBe(1);
    expect(opacityOf("250%")).toBe(1);
  });

  it("is none for what is no opacity", () => {
    for (const typed of ["", "%", "$color-brand", "half", "4x"]) {
      expect(opacityOf(typed)).toBeNull();
    }
  });

  it.each([1, 0.4, 0.33, 0.125, 0.01, 0])(
    "gives %d back from its own text",
    (opacity) => {
      expect(opacityOf(opacityText(opacity))).toBe(opacity);
    }
  );

  it("is each option the field offers, as its label and as its value", () => {
    const offered = [1, 0.9, 0.75, 0.5, 0.25, 0.1, 0];
    expect(OPACITY_OPTIONS.map((o) => opacityOf(o.value))).toEqual(offered);
    expect(OPACITY_OPTIONS.map((o) => opacityOf(o.label))).toEqual(offered);
  });
});
