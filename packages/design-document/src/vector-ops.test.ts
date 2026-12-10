import type { DesignNode, VectorNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { makeIdGenerator } from "./ids.ts";
import { applyOps, DocumentOpError } from "./ops.ts";
import { canvasRoot, childrenOf, findNode } from "./tree.ts";

const square = (
  id: string,
  x: number,
  y: number,
  size: number,
  fill?: string
): VectorNode => ({
  ...(fill ? { fill } : {}),
  height: size,
  id,
  shape: { kind: "rectangle" },
  type: "vector",
  width: size,
  x,
  y,
});

const onCanvas = (...nodes: DesignNode[]) => canvasRoot(nodes);
const options = () => ({ canvas: true, next: makeIdGenerator(["canvas"]) });

describe("combining vectors", () => {
  it("makes them the shapes of one vector where the first was, in its paint", () => {
    const { root, created } = applyOps(
      onCanvas(
        square("a", 100, 100, 50, "$color-primary"),
        square("b", 130, 120, 40, "#f00")
      ),
      [{ ids: ["b", "a"], op: "combine", operation: "subtract" }],
      options()
    );
    const [id] = created;
    const combined = findNode(root, id ?? "") as VectorNode;
    expect(combined).toMatchObject({
      combine: "subtract",
      fill: "$color-primary",
      height: 60,
      viewBox: "0 0 70 60",
      width: 70,
      x: 100,
      y: 100,
    });
    expect(combined.children?.map((c) => [c.id, c.x, c.y])).toEqual([
      ["a", 0, 0],
      ["b", 30, 20],
    ]);
    expect(childrenOf(root)).toHaveLength(1);
  });

  it("refuses what is not a vector", () => {
    const text: DesignNode = {
      id: "t",
      role: "paragraph",
      text: "Hi",
      type: "text",
    };
    expect(() =>
      applyOps(
        onCanvas(square("a", 0, 0, 10), text),
        [{ ids: ["a", "t"], op: "combine", operation: "union" }],
        options()
      )
    ).toThrow("only vectors are combined: t is a text");
  });

  it("refuses vectors in different parents", () => {
    const group: DesignNode = {
      children: [square("b", 0, 0, 10)],
      id: "g",
      type: "group",
    };
    expect(() =>
      applyOps(
        onCanvas(square("a", 0, 0, 10), group),
        [{ ids: ["a", "b"], op: "combine", operation: "union" }],
        options()
      )
    ).toThrow("only vectors side by side in the same parent can be combined");
  });

  it("flattens a combined vector into one vector of its result", () => {
    const combined = applyOps(
      onCanvas(square("a", 0, 0, 100), square("b", 50, 0, 100)),
      [{ ids: ["a", "b"], op: "combine", operation: "union" }],
      options()
    );
    const id = combined.created[0] ?? "";
    const { root } = applyOps(
      combined.root,
      [{ id, op: "flatten" }],
      options()
    );
    const flat = findNode(root, id) as VectorNode;
    expect(flat.combine).toBeUndefined();
    expect(flat.children).toBeUndefined();
    expect(flat.paths).toHaveLength(1);
    expect(flat).toMatchObject({ height: 100, width: 150, x: 0, y: 0 });
  });
});

describe("turning curves into rounded corners", () => {
  it("gives a flattened rounded square its corners back, in one operation", () => {
    const flat = applyOps(
      onCanvas({ ...square("a", 0, 0, 100), radius: 16 }),
      [{ id: "a", op: "flatten" }],
      options()
    );
    const { root } = applyOps(
      flat.root,
      [{ id: "a", op: "cornersFromCurves" }],
      options()
    );
    const [path] = (findNode(root, "a") as VectorNode).paths ?? [];
    expect(path?.d).toBe("M0 0L100 0L100 100L0 100Z");
    expect(path?.corners).toEqual({ "0": 16, "1": 16, "2": 16, "3": 16 });
  });

  it("is refused on a shape, which has its radius already", () => {
    expect(() =>
      applyOps(
        onCanvas(square("a", 0, 0, 100)),
        [{ id: "a", op: "cornersFromCurves" }],
        options()
      )
    ).toThrow("a is a shape or combined: flatten it first");
  });
});

describe("a vector's path data", () => {
  it("is refused when it does not read, naming the vector and the path", () => {
    const run = () =>
      applyOps(
        onCanvas(),
        [
          {
            node: {
              height: 24,
              id: "logo",
              paths: [{ d: "M0 0L24 0Z" }, { d: "M0 0 L 12" }],
              type: "vector",
              width: 24,
            },
            op: "insert",
            parent: null,
          },
        ],
        options()
      );
    expect(run).toThrow(DocumentOpError);
    expect(run).toThrow(
      'vector logo, path 1: expected a number after "L" at character 10'
    );
  });

  it("is changed by an update, as any field", () => {
    const { root } = applyOps(
      onCanvas({
        height: 10,
        id: "v",
        paths: [{ d: "M0 0L10 0" }],
        type: "vector",
        width: 10,
        x: 0,
        y: 0,
      }),
      [{ id: "v", op: "update", set: { paths: [{ d: "M0 0L10 10" }] } }],
      options()
    );
    expect((findNode(root, "v") as VectorNode).paths).toEqual([
      { d: "M0 0L10 10" },
    ]);
  });
});
