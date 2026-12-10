import { describe, expect, it } from "vitest";
import {
  boundsOf,
  handleModeOf,
  moveHandle,
  PathDataError,
  parsePath,
  splitSegment,
  writePath,
} from "./vector-path.ts";

describe("path data", () => {
  it("is read into anchors and written back unchanged", () => {
    for (const d of [
      "M0 0L10 0L10 10Z",
      "M0 0C5 0 10 5 10 10L0 10Z",
      "M0 0L10 0M20 20L30 30",
      "M1.5 -2.25L3 4",
    ]) {
      expect(writePath(parsePath(d))).toBe(d);
    }
  });

  it("reads relative, shorthand and compact commands as their absolute shapes", () => {
    expect(writePath(parsePath("m10 10 h10 v10 h-10 z"))).toBe(
      "M10 10L20 10L20 20L10 20Z"
    );
    expect(writePath(parsePath("M0 0 10 0 10 10"))).toBe("M0 0L10 0L10 10");
    expect(writePath(parsePath("M0,0C0,5,5,10,10,10S20,5,20,0"))).toBe(
      "M0 0C0 5 5 10 10 10C15 10 20 5 20 0"
    );
    expect(writePath(parsePath("M0 0Q10 0 10 10"))).toBe(
      "M0 0C6.667 0 10 3.333 10 10"
    );
    expect(writePath(parsePath("M.5.5l1-1"))).toBe("M0.5 0.5L1.5 -0.5");
  });

  it("reads an arc as cubics that reach its end", () => {
    const [sub] = parsePath("M0 10A10 10 0 0 1 20 10");
    expect(sub?.anchors).toHaveLength(3);
    expect(sub?.anchors.at(-1)).toMatchObject({ x: 20, y: 10 });
    expect(
      boundsOf(parsePath("M0 10a10 10 0 1 1 20 0a10 10 0 1 1-20 0z"))
    ).toEqual(
      expect.objectContaining({
        height: expect.closeTo(20, 3),
        width: expect.closeTo(20, 3),
      })
    );
  });

  it("folds a segment drawn back to the start into the close", () => {
    const [sub] = parsePath("M0 0L10 0L10 10L0 0Z");
    expect(sub?.anchors).toHaveLength(3);
    expect(sub?.closed).toBe(true);
  });

  it("names what does not parse", () => {
    expect(() => parsePath("L0 0")).toThrow(PathDataError);
    expect(() => parsePath("M0 0 L10")).toThrow('expected a number after "L"');
    expect(() => parsePath("M0 0 X")).toThrow('unexpected "X"');
  });

  it("measures the curve, not its handles", () => {
    expect(boundsOf(parsePath("M0 0C0 -10 10 -10 10 0"))).toEqual({
      height: 7.5,
      width: 10,
      x: 0,
      y: -7.5,
    });
  });
});

describe("handles", () => {
  it("reads a point's handle mode from where its handles are", () => {
    expect(handleModeOf({ x: 0, y: 0 })).toBe("none");
    expect(
      handleModeOf({ in: { x: -5, y: 0 }, out: { x: 5, y: 0 }, x: 0, y: 0 })
    ).toBe("mirror");
    expect(
      handleModeOf({ in: { x: -2, y: 0 }, out: { x: 5, y: 0 }, x: 0, y: 0 })
    ).toBe("angle");
    expect(
      handleModeOf({ in: { x: 0, y: 5 }, out: { x: 5, y: 0 }, x: 0, y: 0 })
    ).toBe("free");
  });

  it("moves the partner handle by the mode", () => {
    const a = { in: { x: -2, y: 0 }, out: { x: 5, y: 0 }, x: 0, y: 0 };
    expect(moveHandle(a, "out", { x: 0, y: 4 }, "mirror").in).toEqual({
      x: 0,
      y: -4,
    });
    expect(moveHandle(a, "out", { x: 0, y: 4 }, "angle").in).toEqual({
      x: 0,
      y: -2,
    });
    expect(moveHandle(a, "out", { x: 0, y: 4 }, "free").in).toEqual(a.in);
  });

  it("splits a curve where a point is added, keeping its shape", () => {
    const a = { out: { x: 0, y: -10 }, x: 0, y: 0 };
    const b = { in: { x: 10, y: -10 }, x: 10, y: 0 };
    const [, mid] = splitSegment(a, b, 0.5);
    expect(mid).toMatchObject({ x: 5, y: -7.5 });
  });
});
