import type { VectorNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import curvedCombinations from "./fixtures/curved-combinations.json" with {
  type: "json",
};
import {
  drawVector,
  fillsPoint,
  operandBoxes,
  paintRegion,
  pathsOfVector,
  unreadablePaths,
} from "./vector-draw.ts";
import {
  type Point,
  parsePath,
  pointOnSegment,
  type Subpath,
  segmentsOf,
} from "./vector-path.ts";

/** Each outline of path data as one closed polyline, each segment sampled `steps` times. */
const polylines = (d: string, steps = 32): Point[][] =>
  (parsePath(d) as Subpath[]).map((s) =>
    segmentsOf({ ...s, closed: true }).flatMap(([a, b]) =>
      Array.from({ length: steps }, (_, i) => pointOnSegment(a, b, i / steps))
    )
  );

/** Whether a point is filled by path data under a fill rule, its curves sampled finely. */
const fills = (
  d: string,
  p: Point,
  rule: "nonzero" | "evenodd" = "nonzero"
) => {
  let winding = 0;
  let crossings = 0;
  for (const line of polylines(d, 64)) {
    line.forEach((p0, i) => {
      const p1 = line[(i + 1) % line.length] as Point;
      if (p0.y <= p.y !== p1.y <= p.y) {
        const x = p0.x + ((p.y - p0.y) / (p1.y - p0.y)) * (p1.x - p0.x);
        if (x > p.x) {
          crossings += 1;
          winding += p1.y > p0.y ? 1 : -1;
        }
      }
    });
  }
  return rule === "evenodd" ? crossings % 2 === 1 : winding !== 0;
};

/** How far a point is from the straight line between `a` and `b`. */
const distanceToLine = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)
        );
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

/** How far the farthest point of either outline is from the other outline. */
const farthestApart = (d0: string, d1: string) => {
  const from = (points: Point[][], to: Point[][]) =>
    Math.max(
      0,
      ...points
        .flat()
        .map((p) =>
          Math.min(
            ...to.map((line) =>
              Math.min(
                ...line.map((a, i) =>
                  distanceToLine(p, a, line[(i + 1) % line.length] as Point)
                )
              )
            )
          )
        )
    );
  const [lines0, lines1] = [polylines(d0), polylines(d1)];
  return Math.max(from(lines0, lines1), from(lines1, lines0));
};

const disc = (id: string, x: number, y: number, size: number): VectorNode => ({
  height: size,
  id,
  shape: { kind: "ellipse" },
  type: "vector",
  width: size,
  x,
  y,
});

const combined = (combine: VectorNode["combine"]): VectorNode => ({
  children: [disc("a", 0, 0, 100), disc("b", 25, 25, 50)],
  combine,
  fill: "$color-primary",
  height: 100,
  id: "c",
  type: "vector",
  viewBox: "0 0 100 100",
  width: 100,
});

describe("a vector's drawing", () => {
  it("scales its paths from the view box into its box", () => {
    const drawing = drawVector({
      height: 48,
      id: "v",
      paths: [{ d: "M0 0L24 0L24 24Z" }],
      type: "vector",
      viewBox: "0 0 24 24",
      width: 48,
    });
    expect(drawing.paths[0]?.d).toBe("M0 0L48 0L48 48Z");
    expect(drawing.inPixels).toBe(true);
  });

  it("rounds a rectangle's corners in pixels, so they stay round at any size", () => {
    const wide: VectorNode = {
      height: 50,
      id: "r",
      radius: 10,
      shape: { kind: "rectangle" },
      type: "vector",
      width: 200,
    };
    const [path] = drawVector(wide).paths;
    // Each corner is two points 10px from where the corner was, on its two sides.
    expect(path?.d.startsWith("M0 10C")).toBe(true);
    expect(path?.d).toContain("L190 0C");
    expect(path?.d).toContain("200 10L200 40");
  });

  it("keeps a point's own radius over the vector's", () => {
    const [path] = drawVector({
      height: 100,
      id: "p",
      paths: [{ corners: { "1": 20 }, d: "M0 0L100 0L100 100L0 100Z" }],
      type: "vector",
      width: 100,
    }).paths;
    expect(path?.d).toBe("M0 0L80 0C91.046 0 100 8.954 100 20L100 100L0 100Z");
  });

  it("draws a star and a polygon around the box's centre", () => {
    const star = drawVector({
      height: 100,
      id: "s",
      shape: { kind: "star", points: 5 },
      type: "vector",
      width: 100,
    }).paths[0]?.d;
    expect(star?.split("L")).toHaveLength(10);
    expect(star?.startsWith("M50 0L")).toBe(true);
  });

  it("paints each path in its own colour, else the vector's", () => {
    const { paths } = drawVector({
      fill: "#000",
      height: 10,
      id: "v",
      paths: [{ d: "M0 0L1 1Z" }, { d: "M0 0L1 1Z", fill: "$color-accent" }],
      stroke: "#fff",
      strokeWidth: 2,
      type: "vector",
      width: 10,
    });
    expect(paths.map((p) => [p.fill, p.stroke, p.strokeWidth])).toEqual([
      ["#000", "#fff", 2],
      ["$color-accent", "#fff", 2],
    ]);
  });
});

describe("combining", () => {
  const d = (node: VectorNode) => drawVector(node).paths[0]?.d ?? "";
  const centre = { x: 50, y: 50 };
  const band = { x: 15, y: 50 };
  const outside = { x: 2, y: 2 };

  it("subtracts a smaller disc from a disc as a ring", () => {
    const ring = d(combined("subtract"));
    expect(fills(ring, band, "evenodd")).toBe(true);
    expect(fills(ring, centre, "evenodd")).toBe(false);
    expect(fills(ring, outside, "evenodd")).toBe(false);
  });

  it("unites two discs as the larger, filled through", () => {
    expect(fills(d(combined("union")), centre, "evenodd")).toBe(true);
    expect(fills(d(combined("union")), band, "evenodd")).toBe(true);
  });

  it("intersects two discs as the smaller", () => {
    expect(fills(d(combined("intersect")), centre, "evenodd")).toBe(true);
    expect(fills(d(combined("intersect")), band, "evenodd")).toBe(false);
  });

  it("excludes where two discs overlap, leaving a ring", () => {
    expect(fills(d(combined("exclude")), centre, "evenodd")).toBe(false);
    expect(fills(d(combined("exclude")), band, "evenodd")).toBe(true);
  });

  it("closes every outline it makes, so a stroke joins all round", () => {
    for (const operation of ["union", "subtract", "exclude"] as const) {
      const outlines = d(combined(operation)).split("M").filter(Boolean);
      expect(outlines.length).toBeGreaterThan(0);
      for (const outline of outlines) {
        expect(outline.trim().endsWith("Z")).toBe(true);
      }
    }
  });

  it("keeps an operand's even–odd hole", () => {
    const framed: VectorNode = {
      children: [
        {
          fillRule: undefined,
          height: 100,
          id: "frame",
          paths: [
            {
              d: "M0 0L100 0L100 100L0 100ZM25 25L75 25L75 75L25 75Z",
              fillRule: "evenodd",
            },
          ],
          type: "vector",
          width: 100,
          x: 0,
          y: 0,
        } as VectorNode,
        disc("dot", 40, 40, 20),
      ],
      combine: "union",
      height: 100,
      id: "c",
      type: "vector",
      width: 100,
    };
    const result = d(framed);
    expect(fills(result, centre, "evenodd")).toBe(true);
    expect(fills(result, { x: 30, y: 30 }, "evenodd")).toBe(false);
    expect(fills(result, { x: 10, y: 10 }, "evenodd")).toBe(true);
  });

  it("is flattened into one vector of its result, in its paint", () => {
    const flat = pathsOfVector(combined("subtract"), { bakeCorners: true });
    expect(flat.combine).toBeUndefined();
    expect(flat.children).toBeUndefined();
    expect(flat.fill).toBe("$color-primary");
    expect(flat.viewBox).toBe("0 0 100 100");
    const [path] = flat.paths ?? [];
    expect(path?.fillRule).toBe("evenodd");
    expect(fills(path?.d ?? "", band, "evenodd")).toBe(true);
    expect(fills(path?.d ?? "", centre, "evenodd")).toBe(false);
  });

  // `drawn` is each combination as the boolean engine draws it without `patches/`.
  for (const { drawn, name, node } of curvedCombinations) {
    it(`${name} as the unpatched engine does, within half a pixel`, () => {
      expect(farthestApart(d(node as VectorNode), drawn)).toBeLessThan(0.5);
    });
  }

  it("turns a shape into its paths, keeping its radius live", () => {
    const opened = pathsOfVector(
      {
        height: 20,
        id: "r",
        radius: 4,
        shape: { kind: "rectangle" },
        type: "vector",
        width: 40,
      },
      { bakeCorners: false }
    );
    expect(opened.shape).toBeUndefined();
    expect(opened.radius).toBe(4);
    expect(opened.paths).toEqual([{ d: "M0 0L40 0L40 20L0 20Z" }]);
  });
});

describe("path data a vector holds", () => {
  it("is named, path by path, when it does not read", () => {
    expect(
      unreadablePaths({
        id: "v",
        paths: [{ d: "M0 0L1 1" }, { d: "M0 0 C1" }],
        type: "vector",
      })
    ).toEqual(['path 1: expected a number after "C" at character 8']);
  });
});

describe("a combined vector's shapes", () => {
  it("are placed where they are drawn, scaled with the vector", () => {
    expect(
      operandBoxes({ ...combined("subtract"), height: 200, width: 200 })
    ).toEqual([
      { box: { height: 200, width: 200, x: 0, y: 0 }, id: "a" },
      { box: { height: 100, width: 100, x: 50, y: 50 }, id: "b" },
    ]);
  });
});

describe("the paint bucket on a path", () => {
  const square = (from: number, to: number) =>
    `M${from} ${from}L${to} ${from}L${to} ${to}L${from} ${to}Z`;
  const inner = { x: 50, y: 50 };
  const outer = { x: 10, y: 10 };

  it("empties the region it is pressed in, making a hole", () => {
    const painted = paintRegion(
      parsePath(`${square(0, 100)}${square(25, 75)}`),
      "nonzero",
      inner
    );
    expect(painted?.filled).toBe(false);
    const after = painted?.subpaths ?? [];
    expect(fillsPoint(after, "nonzero", inner)).toBe(false);
    expect(fillsPoint(after, "nonzero", outer)).toBe(true);
  });

  it("empties a ring around an outline, keeping what the outline closes", () => {
    const painted = paintRegion(
      parsePath(`${square(0, 100)}${square(25, 75)}`),
      "nonzero",
      outer
    );
    const after = painted?.subpaths ?? [];
    expect(fillsPoint(after, "nonzero", outer)).toBe(false);
    expect(fillsPoint(after, "nonzero", inner)).toBe(true);
  });

  it("fills a hole back", () => {
    const painted = paintRegion(
      parsePath(`${square(0, 100)}${square(25, 75)}`),
      "evenodd",
      inner
    );
    expect(painted?.filled).toBe(true);
    const after = painted?.subpaths ?? [];
    expect(fillsPoint(after, "nonzero", inner)).toBe(true);
    expect(fillsPoint(after, "nonzero", outer)).toBe(true);
  });

  it("empties only where two outlines overlap when pressed there", () => {
    const painted = paintRegion(
      parsePath(`${square(0, 60)}${square(40, 100)}`),
      "nonzero",
      inner
    );
    const after = painted?.subpaths ?? [];
    expect(fillsPoint(after, "nonzero", inner)).toBe(false);
    expect(fillsPoint(after, "nonzero", outer)).toBe(true);
    expect(fillsPoint(after, "nonzero", { x: 90, y: 90 })).toBe(true);
  });

  it("paints nothing outside every outline", () => {
    expect(paintRegion(parsePath(square(0, 40)), "nonzero", inner)).toBeNull();
  });
});
