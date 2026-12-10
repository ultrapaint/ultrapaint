import type { VectorNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import {
  deletePoints,
  dragHandle,
  handlesShown,
  keyOf,
  layerOf,
  movePoints,
  selectedPointsText,
  setHandleMode,
  setRadius,
  toggleSmooth,
  writeLayer,
} from "./vector-edit-model.ts";

/** A triangle in a 100 × 100 view box, drawn at its own size. */
const triangle: VectorNode = {
  height: 100,
  id: "mark",
  paths: [{ d: "M0 0L100 0L100 100Z" }],
  type: "vector",
  viewBox: "0 0 100 100",
  width: 100,
};
const box = { height: 100, width: 100, x: 0, y: 0 };
const point = (anchor: number) => keyOf({ anchor, layer: 0, path: 0, sub: 0 });

describe("editing a vector's points (ADR 0027)", () => {
  it("reads the path's anchors and writes them back unchanged", () => {
    const layer = layerOf(triangle, box);
    expect(layer.paths[0]?.subpaths[0]?.anchors).toHaveLength(3);
    expect(writeLayer(layer)).toMatchObject({
      paths: [{ d: "M0 0L100 0L100 100Z" }],
      shape: null,
      viewBox: "0 0 100 100",
    });
  });

  it("moves the selected points only", () => {
    const [moved] = movePoints(
      [layerOf(triangle, box)],
      new Set([point(1)]),
      -50,
      10
    );
    expect(moved && writeLayer(moved)).toMatchObject({
      paths: [{ d: "M0 0L50 10L100 100Z" }],
    });
  });

  it("deletes a point and closes the path over the gap", () => {
    const square: VectorNode = {
      ...triangle,
      paths: [{ d: "M0 0L100 0L100 100L0 100Z" }],
    };
    const [left] = deletePoints([layerOf(square, box)], new Set([point(2)]));
    expect(left && writeLayer(left)).toMatchObject({
      paths: [{ d: "M0 0L100 0L0 100Z" }],
    });
  });

  it("keeps a point's own corner radius beside the path data, by its index in the path", () => {
    const [rounded] = setRadius(
      [layerOf(triangle, box)],
      new Set([point(1)]),
      8
    );
    expect(rounded && writeLayer(rounded)).toMatchObject({
      paths: [{ corners: { "1": 8 }, d: "M0 0L100 0L100 100Z" }],
    });
  });

  it("turns a corner into a smooth point, with handles", () => {
    const [smooth] = toggleSmooth([layerOf(triangle, box)], {
      anchor: 1,
      layer: 0,
      path: 0,
      sub: 0,
    });
    const anchor = smooth?.paths[0]?.subpaths[0]?.anchors[1];
    expect(anchor?.in).toBeDefined();
    expect(anchor?.out).toBeDefined();
  });

  it("says the selected points for an agent: the vector, the path, the index and where", () => {
    const layers = setRadius([layerOf(triangle, box)], new Set([point(2)]), 4);
    expect(selectedPointsText(layers, new Set([point(2), point(0)]))).toBe(
      [
        "- #mark, paths[0], point 0 at (0, 0)",
        "- #mark, paths[0], point 2 at (100, 100), corner radius 4",
      ].join("\n")
    );
    expect(selectedPointsText(layers, new Set())).toBe("");
  });

  /** An arch: a smooth top point between two corners whose handles lead into it. */
  const arch: VectorNode = {
    ...triangle,
    paths: [{ d: "M0 50C0 20 20 0 50 0C80 0 100 20 100 50L50 100Z" }],
  };
  const top = { anchor: 1, layer: 0, path: 0, sub: 0 };
  const anchorOf = (layers: ReturnType<typeof dragHandle>, i: number) =>
    layers[0]?.paths[0]?.subpaths[0]?.anchors[i];

  it("shows the selected point's handles, and faintly its neighbours'", () => {
    const shown = handlesShown([layerOf(arch, box)], new Set([point(1)]));
    expect(shown.map((h) => [h.ref.anchor, h.which, h.faint, h.to])).toEqual([
      [1, "in", false, { x: 20, y: 0 }],
      [1, "out", false, { x: 80, y: 0 }],
      [0, "out", true, { x: 0, y: 20 }],
      [2, "in", true, { x: 100, y: 20 }],
    ]);
  });

  it("mirrors the partner handle of a mirrored point as one is dragged", () => {
    const dragged = dragHandle([layerOf(arch, box)], top, "out", {
      x: 90,
      y: 10,
    });
    expect(anchorOf(dragged, 1)?.in).toEqual({ x: 10, y: -10 });
  });

  it("leaves the partner handle where it is when Alt breaks the mirror", () => {
    const dragged = dragHandle(
      [layerOf(arch, box)],
      top,
      "out",
      { x: 90, y: 10 },
      true
    );
    expect(anchorOf(dragged, 1)?.in).toEqual({ x: 20, y: 0 });
  });

  it("sets the selected points' handle mode: none takes the handles away", () => {
    const set = setHandleMode(
      [layerOf(arch, box)],
      new Set([point(1)]),
      "none"
    );
    expect(anchorOf(set, 1)).toEqual({ x: 50, y: 0 });
  });

  it("sets the selected points' handle mode: mirror evens the handles out", () => {
    const uneven: VectorNode = {
      ...triangle,
      paths: [{ d: "M0 50C0 20 30 0 50 0C60 0 100 20 100 50L50 100Z" }],
    };
    const set = setHandleMode(
      [layerOf(uneven, box)],
      new Set([point(1)]),
      "mirror"
    );
    expect(anchorOf(set, 1)?.in).toEqual({ x: 40, y: 0 });
  });
});
