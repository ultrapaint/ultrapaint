// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { describe, expect, it } from "vitest";
import { closesAt, penNode, smoothAt } from "./pen-tool.ts";

const corners = [
  { x: 10, y: 10 },
  { x: 60, y: 10 },
  { x: 60, y: 40 },
];

describe("the Pen (ADR 0027)", () => {
  it("closes the path on a press over its first point, once it has a segment", () => {
    expect(closesAt(corners, { x: 12, y: 11 })).toBe(true);
    expect(closesAt(corners, { x: 40, y: 40 })).toBe(false);
    expect(closesAt(corners.slice(0, 1), { x: 10, y: 10 })).toBe(false);
  });

  it("pulls mirrored handles out of a point dragged", () => {
    expect(smoothAt({ x: 10, y: 10 }, { x: 20, y: 15 })).toEqual({
      in: { x: 0, y: 5 },
      out: { x: 20, y: 15 },
      x: 10,
      y: 10,
    });
  });

  it("makes a closed path a filled vector, sized to what it covers and placed where it was drawn", () => {
    const made = penNode({ anchors: corners, closed: true });
    expect(made?.at).toEqual({ x: 10, y: 10 });
    expect(made?.node).toMatchObject({
      height: 30,
      paths: [{ d: "M0 0L50 0L50 30Z" }],
      type: "vector",
      viewBox: "0 0 50 30",
      width: 50,
    });
    expect(made?.node).not.toHaveProperty("stroke");
  });

  it("makes an open path a stroked vector without a fill", () => {
    expect(penNode({ anchors: corners, closed: false })?.node).toMatchObject({
      fill: "none",
      paths: [{ d: "M0 0L50 0L50 30" }],
      strokeWidth: 1,
    });
  });
});
