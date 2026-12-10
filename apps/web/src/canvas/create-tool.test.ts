// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { describe, expect, it } from "vitest";
import { boxOf, shapeNode } from "./create-tool.ts";

describe("the Shape tool (ADR 0027)", () => {
  it("draws a box whichever way it was dragged", () => {
    expect(boxOf({ x: 50, y: 50 }, { x: 10, y: 20 })).toEqual({
      height: 30,
      width: 40,
      x: 10,
      y: 20,
    });
  });

  it("keeps the sides equal with Shift", () => {
    expect(
      boxOf({ x: 0, y: 0 }, { x: 40, y: 10 }, { centre: false, equal: true })
    ).toEqual({
      height: 40,
      width: 40,
      x: 0,
      y: 0,
    });
  });

  it("draws from the centre with Alt", () => {
    expect(
      boxOf(
        { x: 100, y: 100 },
        { x: 120, y: 110 },
        { centre: true, equal: false }
      )
    ).toEqual({ height: 20, width: 40, x: 80, y: 90 });
  });

  it("makes a filled shape that stays a shape", () => {
    expect(
      shapeNode("ellipse", { height: 30, width: 40, x: 0, y: 0 })
    ).toMatchObject({
      height: 30,
      shape: { kind: "ellipse" },
      type: "vector",
      width: 40,
    });
  });

  it("makes a click a shape of the default size", () => {
    expect(
      shapeNode("rectangle", { height: 0, width: 0, x: 0, y: 0 })
    ).toMatchObject({ height: 100, width: 100 });
  });

  const lineBox = { height: 20, width: 60, x: 0, y: 0 };

  it("strokes a line and gives it no fill", () => {
    expect(shapeNode("line", lineBox)).toMatchObject({
      fill: "none",
      shape: { kind: "line" },
      strokeWidth: 1,
    });
  });

  it("draws a line up the other diagonal as a path", () => {
    expect(shapeNode("line", lineBox, true)).toMatchObject({
      paths: [{ d: "M0 20L60 0" }],
    });
  });
});
