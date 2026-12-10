import type { VectorNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { cornersFromCurves } from "./vector-corners.ts";
import { drawVector, pathsOfVector } from "./vector-draw.ts";
import {
  type Point,
  parsePath,
  pointOnSegment,
  segmentsOf,
} from "./vector-path.ts";

/** Every outline a vector draws, each segment sampled finely, in its box's pixels. */
const outlines = (node: VectorNode): Point[][] =>
  drawVector(node).paths.flatMap((p) =>
    parsePath(p.d).map((s) =>
      segmentsOf({ ...s, closed: true }).flatMap(([a, b]) =>
        Array.from({ length: 32 }, (_, i) => pointOnSegment(a, b, i / 32))
      )
    )
  );

const distanceToLine = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)
    )
  );
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

/** How far apart two vectors' drawings are at most, either way. */
const farthestApart = (a: VectorNode, b: VectorNode) => {
  const from = (points: Point[][], to: Point[][]) =>
    Math.max(
      0,
      ...points
        .flat()
        .map((p) =>
          Math.min(
            ...to.flatMap((line) =>
              line.map((q, i) =>
                distanceToLine(p, q, line[(i + 1) % line.length] as Point)
              )
            )
          )
        )
    );
  const [lines0, lines1] = [outlines(a), outlines(b)];
  return Math.max(from(lines0, lines1), from(lines1, lines0));
};

const card: VectorNode = {
  height: 100,
  id: "card",
  radius: 12,
  shape: { kind: "rectangle" },
  type: "vector",
  width: 200,
};

describe("turning curves into rounded corners", () => {
  it("gives a flattened rectangle its corners back, at the radius it had", () => {
    const flat = pathsOfVector(card, { bakeCorners: true });
    const { node, points, turned } = cornersFromCurves(flat);
    expect(turned).toBe(4);
    expect(parsePath(node.paths?.[0]?.d ?? "")[0]?.anchors).toHaveLength(4);
    const radii = Object.values(node.paths?.[0]?.corners ?? {});
    expect(radii).toHaveLength(4);
    for (const r of radii) {
      expect(Math.abs(r - 12)).toBeLessThan(0.5);
    }
    expect(points).toHaveLength(4);
    expect(farthestApart(flat, node)).toBeLessThan(0.5);
  });

  it("keeps the radius round when the vector is resized after", () => {
    const { node } = cornersFromCurves(
      pathsOfVector(card, { bakeCorners: true })
    );
    const wide = drawVector({ ...node, width: 400 });
    const [s] = parsePath(wide.paths[0]?.d ?? "");
    // The top edge is straight from x 12 to x 388: the corner is not stretched with the box.
    const xs = (s?.anchors ?? []).filter((a) => a.y === 0).map((a) => a.x);
    expect(Math.min(...xs)).toBeCloseTo(12, 1);
    expect(Math.max(...xs)).toBeCloseTo(388, 1);
  });

  it("turns a pill's ends, where the straight sides meet the curves end to end", () => {
    const flat = pathsOfVector(
      { ...card, height: 40, radius: 20 },
      { bakeCorners: true }
    );
    const { node, turned } = cornersFromCurves(flat);
    expect(turned).toBe(4);
    expect(farthestApart(flat, node)).toBeLessThan(0.5);
  });

  it("turns only the corners asked for, by any point of their curve", () => {
    const flat = pathsOfVector(card, { bakeCorners: true });
    // The flattened top-left corner is points 0 and 1: its curve's two ends.
    const { node, turned } = cornersFromCurves(flat, [{ path: 0, point: 1 }]);
    expect(turned).toBe(1);
    expect(parsePath(node.paths?.[0]?.d ?? "")[0]?.anchors).toHaveLength(7);
    expect(node.paths?.[0]?.corners).toEqual({ "0": 12 });
    expect(farthestApart(flat, node)).toBeLessThan(0.5);
  });

  it("works in the box's pixels when the view box is scaled", () => {
    const flat = pathsOfVector(card, { bakeCorners: true });
    const scaled = { ...flat, viewBox: "0 0 100 50" };
    const halved = {
      ...scaled,
      paths: [
        {
          d: "M0 6C0 2.686 2.686 0 6 0L94 0C97.314 0 100 2.686 100 6L100 44C100 47.314 97.314 50 94 50L6 50C2.686 50 0 47.314 0 44Z",
        },
      ],
    };
    const { node, turned } = cornersFromCurves(halved);
    expect(turned).toBe(4);
    for (const r of Object.values(node.paths?.[0]?.corners ?? {})) {
      expect(Math.abs(r - 12)).toBeLessThan(0.5);
    }
    expect(farthestApart(halved, node)).toBeLessThan(0.5);
  });

  it("reads the corners an SVG draws with arcs", () => {
    const arcs: VectorNode = {
      height: 100,
      id: "arcs",
      paths: [
        {
          d: "M10 0H90A10 10 0 0 1 100 10V90A10 10 0 0 1 90 100H10A10 10 0 0 1 0 90V10A10 10 0 0 1 10 0Z",
        },
      ],
      type: "vector",
      viewBox: "0 0 100 100",
      width: 100,
    };
    expect(cornersFromCurves(arcs).node.paths?.[0]?.corners).toEqual({
      "0": 10,
      "1": 10,
      "2": 10,
      "3": 10,
    });
  });

  it("reads a triangle's sharp corners, each at the radius it was drawn with", () => {
    const triangle = pathsOfVector(
      {
        height: 80,
        id: "t",
        paths: [{ corners: { "0": 6 }, d: "M50 0L100 80L0 80Z" }],
        radius: 9,
        type: "vector",
        viewBox: "0 0 100 80",
        width: 100,
      },
      { bakeCorners: true }
    );
    const { node, turned } = cornersFromCurves(triangle);
    expect(turned).toBe(3);
    expect(node.paths?.[0]?.corners).toEqual({ "0": 6, "1": 9, "2": 9 });
    expect(farthestApart(triangle, node)).toBeLessThan(0.5);
  });

  it("leaves a curve that is not a corner's arc as it was, and does not count it", () => {
    const wave: VectorNode = {
      height: 100,
      id: "wave",
      paths: [{ d: "M0 0L100 0L100 100C70 40 30 160 0 100Z" }],
      type: "vector",
      viewBox: "0 0 100 100",
      width: 100,
    };
    const { node, turned } = cornersFromCurves(wave);
    expect(turned).toBe(0);
    expect(node.paths).toBe(wave.paths);
  });

  it("leaves old vectors with their own corners as they are", () => {
    const sharp: VectorNode = {
      height: 10,
      id: "s",
      paths: [{ corners: { "1": 3 }, d: "M0 0L10 0L10 10L0 10Z" }],
      type: "vector",
      width: 10,
    };
    expect(cornersFromCurves(sharp)).toEqual({
      node: sharp,
      points: [],
      turned: 0,
    });
  });
});
