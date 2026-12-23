import { describe, expect, it } from "vitest";
import { leastAround, roundEdges, scaledInto } from "./boxes.ts";

const box = (x: number, y: number, width: number, height: number) => ({
  height,
  width,
  x,
  y,
});

describe("a box in one that is sized", () => {
  it("keeps its share of the way across and down", () => {
    expect(
      scaledInto(
        box(10, 20, 30, 40),
        box(0, 0, 100, 100),
        box(-100, 0, 200, 50)
      )
    ).toEqual(box(-80, 10, 60, 20));
  });

  it("still meets the one beside it, whatever the size", () => {
    const from = box(0, 0, 100, 10);
    for (const width of [101, 117, 150, 199]) {
      const to = box(3, 0, width, 10);
      const left = scaledInto(box(0, 0, 33, 10), from, to);
      const right = scaledInto(box(33, 0, 67, 10), from, to);
      expect(left.x + left.width).toBe(right.x);
      expect(right.x + right.width).toBe(3 + width);
    }
  });
});

describe("a box on whole pixels", () => {
  it("keeps an edge that is on one", () => {
    expect(roundEdges(box(-30.5, 0.4, 130.5, 9.6))).toEqual(
      box(-30, 0, 130, 10)
    );
  });
});

describe("the least a box goes to with what is in it", () => {
  const around = box(0, 0, 1000, 500);

  it("is where the first thing in it reaches its own", () => {
    expect(
      leastAround(around, [
        { box: box(0, 0, 400, 500), least: 120 },
        { box: box(600, 0, 40, 20), least: 8 },
      ])
    ).toEqual({ height: 200, width: 300 });
  });

  it("is the size it has when one is at its least or under it", () => {
    expect(
      leastAround(around, [{ box: box(0, 0, 100, 250), least: 120 }])
    ).toEqual({ height: 240, width: 1000 });
  });
});
