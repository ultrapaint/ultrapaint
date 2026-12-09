import { describe, expect, it } from "vitest";
import { CANVAS_LIMITS, cropOf, drawnScale } from "./picture-size.ts";

describe("drawnScale", () => {
  it("is the scale asked while the picture fits in a canvas", () => {
    expect(drawnScale({ height: 900, width: 1440 }, 4)).toBe(4);
  });

  it("is less for a picture longer than a canvas's side", () => {
    // 1440 × 10,000 at 4× is 40,000 pixels tall: drawn 32,767 tall.
    const scale = drawnScale({ height: 10_000, width: 1440 }, 4);
    expect(scale).toBeCloseTo(CANVAS_LIMITS.side / 10_000);
    expect(Math.round(10_000 * scale)).toBe(CANVAS_LIMITS.side);
  });

  it("is less for a picture of more pixels than a canvas holds, though each side fits", () => {
    // 6000 × 6000 at 4× is 24,000 a side, within the side, but 576 million pixels in all.
    const scale = drawnScale({ height: 6000, width: 6000 }, 4);
    expect(6000 * scale * 6000 * scale).toBeCloseTo(CANVAS_LIMITS.area);
  });
});

describe("cropOf", () => {
  const origin = { height: 1000, width: 1000, x: 0, y: 0 };
  const node = { height: 50, width: 100, x: 200, y: 400 };

  it("cuts the node at the scale asked from a picture drawn at it", () => {
    expect(cropOf(node, origin, { height: 4000, width: 4000 }, 4)).toEqual({
      height: 200,
      width: 400,
      x: 800,
      y: 1600,
    });
  });

  it("cuts the node at the scale drawn from a picture drawn smaller than asked", () => {
    // Asked at 4×, drawn at 2×: the node is where 2× puts it, at 2× its size.
    expect(cropOf(node, origin, { height: 2000, width: 2000 }, 4)).toEqual({
      height: 100,
      width: 200,
      x: 400,
      y: 800,
    });
  });

  it("keeps the cut inside the picture, and is null for a node outside it", () => {
    expect(
      cropOf({ ...node, x: 950 }, origin, { height: 1000, width: 1000 }, 1)
    ).toEqual({ height: 50, width: 50, x: 950, y: 400 });
    expect(
      cropOf({ ...node, x: 1200 }, origin, { height: 1000, width: 1000 }, 1)
    ).toBeNull();
  });
});
