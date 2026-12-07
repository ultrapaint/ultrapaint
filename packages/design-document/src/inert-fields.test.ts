import type { AppComponentFile } from "@ultrapaint/contracts/components";
import type {
  DesignNode,
  DocOp,
  PageNode,
} from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { makeIdGenerator } from "./ids.ts";
import { inertFields } from "./inert-fields.ts";
import { drawnLayerOf } from "./instance-layers.ts";
import { applyOps } from "./ops.ts";
import { childrenOf, findNode } from "./tree.ts";

const text = (id: string): DesignNode => ({
  id,
  role: "paragraph",
  text: id,
  type: "text",
});

const page = (): PageNode => ({
  children: [
    { children: [text("a")], gap: 4, id: "row", type: "row" },
    { children: [text("b"), text("c")], id: "group", type: "group" },
    {
      component: "Shell",
      from: "#app",
      id: "shell",
      overrides: { title: { color: "red" } },
      type: "instance",
    },
  ],
  id: "root",
  type: "page",
});

/** The design system's breakpoints, smallest first. */
const BREAKPOINTS = ["sm", "md", "lg"];

/** No layer of an instance drawn: its main component is not read. */
const noLayers = () => null;

/** The fields the operations set that did nothing, on the page as they leave it. */
const inert = (
  ops: DocOp[],
  kindOf?: (layer: string) => string | undefined
) => {
  const { found, root } = applyOps(page(), ops, {
    canvas: false,
    next: makeIdGenerator(["root"]),
    ...(kindOf && { kindOf }),
  });
  return inertFields(found, root, BREAKPOINTS, noLayers);
};

/** The fields named, without why. */
const named = (ops: DocOp[], kindOf?: (layer: string) => string) =>
  inert(ops, kindOf).map(({ field, id }) => `${id}.${field}`);

/**
 * Shell, the app component the page's `shell` places: a title, a head holding one node, a body
 * holding two spaced 8 and 16 from sm, and a side holding two spaced 8 and 16 from md.
 */
const SHELL: AppComponentFile = {
  name: "Shell",
  origin: "app",
  properties: [],
  slots: [],
  tree: {
    children: [
      text("title"),
      { children: [text("logo")], id: "head", type: "row" },
      {
        at: { sm: { gap: 16 } },
        children: [text("x"), text("y")],
        gap: 8,
        id: "body",
        type: "row",
      },
      {
        at: { md: { gap: 16 } },
        children: [text("p"), text("q")],
        gap: 8,
        id: "side",
        type: "column",
      },
    ],
    id: "frame",
    type: "column",
  } as DesignNode,
  version: 1,
};

/** The app components the project has: Shell alone. */
const appFileOf = (name: string) => (name === "Shell" ? SHELL : undefined);

/**
 * What the operations set that did nothing, each instance's layers drawn as Shell draws them, on
 * the page as `before` left it.
 */
const drawnInert = (ops: DocOp[], before: DocOp[] = []) => {
  const start = applyOps(page(), before, {
    canvas: false,
    next: makeIdGenerator(["root"]),
  }).root;
  const { found, root } = applyOps(start, ops, {
    canvas: false,
    next: makeIdGenerator(["root"]),
  });
  return inertFields(found, root, BREAKPOINTS, drawnLayerOf(root, appFileOf));
};

/** The fields named, without why, each instance's layers drawn as Shell draws them. */
const drawnNamed = (ops: DocOp[], before: DocOp[] = []) =>
  drawnInert(ops, before).map(({ field, id }) => `${id}.${field}`);

/** An instance of `component` put in, its layers given `overrides`. */
const instanceOf = (
  id: string,
  overrides: Record<string, Record<string, unknown>>,
  component = "Shell"
) =>
  ({
    component,
    from: "#app",
    id,
    overrides,
    type: "instance",
  }) as DesignNode;

describe("inertFields", () => {
  it("names a field the node's type does not have, its own and at a breakpoint", () => {
    expect(
      inert([{ id: "group", op: "update", set: { fill: "#fff", gap: 8 } }])
    ).toEqual([{ field: "gap", id: "group", why: "a group has no gap" }]);
    expect(
      inert([{ at: "md", id: "b", op: "update", set: { gap: 8, size: 20 } }])
    ).toEqual([{ field: "at.md.gap", id: "b", why: "a text has no gap" }]);
  });

  it("names a border side by side given a colour or a width of its own, which it draws on no side (ADR 0009)", () => {
    expect(
      inert([
        {
          id: "row",
          op: "update",
          set: { border: { bottom: { width: 1 }, color: "#e5e5e5" } },
        },
      ])
    ).toEqual([
      {
        field: "border",
        id: "row",
        why: 'a border side by side takes its color and width on each side: {"bottom": {"color", "width"}}',
      },
    ]);
    expect(
      inert([
        {
          id: "row",
          op: "update",
          set: { border: { bottom: { color: "#e5e5e5", width: 1 } } },
        },
      ])
    ).toEqual([]);
  });

  it("names a field an instance's layer does not have, by its kind as its main component draws it", () => {
    expect(
      inert(
        [{ id: "shell/title", op: "update", set: { color: "blue", gap: 8 } }],
        (layer) => (layer === "shell/title" ? "text" : undefined)
      )
    ).toEqual([
      { field: "gap", id: "shell/title", why: "a text layer has no gap" },
    ]);
  });

  it("names a gap or a wrap on a stack holding one node or none, as the call leaves it", () => {
    expect(
      inert([{ id: "row", op: "update", set: { gap: 8, wrap: true } }])
    ).toEqual([
      { field: "gap", id: "row", why: "the row holds one node: gap needs two" },
      {
        field: "wrap",
        id: "row",
        why: "the row holds one node: wrap needs two",
      },
    ]);
    expect(
      named([
        { id: "row", op: "update", set: { gap: 8 } },
        { node: text("x"), op: "insert", parent: "row" },
      ])
    ).toEqual([]);
  });

  it("names a breakpoint's value that is the node's own", () => {
    expect(
      inert([{ at: "md", id: "row", op: "update", set: { gap: 4 } }])
    ).toContainEqual({
      field: "at.md.gap",
      id: "row",
      why: "the same as its own gap",
    });
  });

  it("names no breakpoint value equal to the node's own that brings it back above a smaller breakpoint's", () => {
    expect(
      named([
        { id: "b", op: "update", set: { size: 20 } },
        { at: "sm", id: "b", op: "update", set: { size: 16 } },
        { at: "md", id: "b", op: "update", set: { size: 20 } },
      ])
    ).toEqual([]);
  });

  it("names a breakpoint value equal to the node's own however a larger breakpoint sets it", () => {
    expect(
      named([
        { id: "b", op: "update", set: { size: 20 } },
        { at: "lg", id: "b", op: "update", set: { size: 32 } },
        { at: "md", id: "b", op: "update", set: { size: 20 } },
      ])
    ).toEqual(["b.at.md.size"]);
  });

  it("judges a breakpoint value by the nearest smaller breakpoint that sets the field", () => {
    expect(
      named([
        { id: "b", op: "update", set: { size: 20 } },
        { at: "sm", id: "b", op: "update", set: { size: 16 } },
        { at: "md", id: "b", op: "update", set: { size: 20 } },
        { at: "lg", id: "b", op: "update", set: { size: 20 } },
      ])
    ).toEqual(["b.at.lg.size"]);
  });

  it("names no value at a breakpoint the design system does not name", () => {
    expect(
      named([
        { id: "b", op: "update", set: { size: 20 } },
        { at: "tv", id: "b", op: "update", set: { size: 20 } },
      ])
    ).toEqual([]);
  });

  it("names a value the node already had, and a null on a field it did not have", () => {
    expect(
      inert([{ id: "b", op: "update", set: { fill: null, text: "b" } }])
    ).toEqual([
      { field: "fill", id: "b", why: "it has no fill to take off" },
      { field: "text", id: "b", why: "already set to that" },
    ]);
  });

  it("judges each value against the node as its operation found it", () => {
    expect(
      named([
        { id: "b", op: "update", set: { size: 8 } },
        { id: "b", op: "update", set: { size: 8 } },
      ])
    ).toEqual(["b.size"]);
    expect(
      named([
        { id: "b", op: "update", set: { text: "B" } },
        { id: "b", op: "update", set: { text: "b" } },
      ])
    ).toEqual([]);
  });

  it("names nothing for a change that took, nor a field the page held that the call did not set", () => {
    expect(
      named([
        { id: "row", op: "update", set: { fill: "#fff" } },
        { at: "md", id: "b", op: "update", set: { size: 20 } },
      ])
    ).toEqual([]);
  });

  it("names a position on a node that no group places, and none on a group's child (ADR 0009)", () => {
    expect(
      inert([
        { id: "a", op: "update", set: { x: 10, y: 4 } },
        { id: "b", op: "update", set: { x: 10, y: 4 } },
      ])
    ).toEqual([
      {
        field: "x",
        id: "a",
        why: "its parent is a row: only a group places a node at x and y",
      },
      {
        field: "y",
        id: "a",
        why: "its parent is a row: only a group places a node at x and y",
      },
    ]);
  });

  it("names the fields of an inserted or replacing tree by the ids they have on the page", () => {
    const tree = (id: string): DesignNode =>
      ({
        children: [
          {
            children: [text(`${id}-t`)],
            gap: 8,
            id: `${id}-col`,
            type: "column",
          },
        ],
        gap: 8,
        id,
        type: "group",
      }) as DesignNode;
    const { created, found, root } = applyOps(
      page(),
      [
        { node: tree("group"), op: "insert", parent: null },
        { ids: ["row"], node: tree("fresh"), op: "replace" },
      ],
      { canvas: false, next: makeIdGenerator(["root"]) }
    );
    const [copy = "", fresh = ""] = created;
    expect(copy).not.toBe("group");
    const [column] = childrenOf(findNode(root, copy) as DesignNode);
    expect(inertFields(found, root, BREAKPOINTS, noLayers)).toEqual([
      { field: "gap", id: copy, why: "a group has no gap" },
      {
        field: "gap",
        id: column?.id,
        why: "the column holds one node: gap needs two",
      },
      { field: "gap", id: fresh, why: "a group has no gap" },
      {
        field: "gap",
        id: "fresh-col",
        why: "the column holds one node: gap needs two",
      },
    ]);
  });

  /** What the nodes put in at the top of the page set that did nothing. */
  const insertedInert = (node: DesignNode) => {
    const { found, root } = applyOps(
      page(),
      [{ node, op: "insert", parent: null }],
      { canvas: false, next: makeIdGenerator(["root"]) }
    );
    return inertFields(found, root, BREAKPOINTS, noLayers);
  };

  it("names children on a node put in that holds none", () => {
    expect(
      insertedInert({ ...text("leaf"), children: [] } as unknown as DesignNode)
    ).toEqual([
      { field: "children", id: "leaf", why: "a text has no children" },
    ]);
  });

  it("names a breakpoint's value of a node put in that is its own", () => {
    expect(
      insertedInert({
        at: { md: { gap: 8 } },
        children: [text("x"), text("y")],
        gap: 8,
        id: "pair",
        type: "row",
      })
    ).toEqual([
      { field: "at.md.gap", id: "pair", why: "the same as its own gap" },
    ]);
  });

  it("names no layer's breakpoint value equal to its instance override's own when its main component cannot be read, which may set it otherwise there", () => {
    expect(
      named([
        { at: "sm", id: "shell/title", op: "update", set: { color: "red" } },
        { at: "md", id: "shell/title", op: "update", set: { color: "red" } },
      ])
    ).toEqual([]);
  });

  describe("a layer of an instance, as its instance draws it", () => {
    it("names a gap or a wrap on a layer holding one node, by the layer's id", () => {
      expect(
        drawnInert([
          { id: "shell/head", op: "update", set: { gap: 8, wrap: true } },
        ])
      ).toEqual([
        {
          field: "gap",
          id: "shell/head",
          why: "the row holds one node: gap needs two",
        },
        {
          field: "wrap",
          id: "shell/head",
          why: "the row holds one node: wrap needs two",
        },
      ]);
    });

    it("names no gap on a layer holding two nodes", () => {
      expect(
        drawnNamed([{ id: "shell/body", op: "update", set: { gap: 12 } }])
      ).toEqual([]);
    });

    it("names a field the layer's kind lacks, by the kind its main component draws it as", () => {
      expect(
        drawnInert([{ id: "shell/title", op: "update", set: { gap: 8 } }])
      ).toEqual([
        { field: "gap", id: "shell/title", why: "a text layer has no gap" },
      ]);
    });

    it("names a breakpoint value equal to the layer's own from its main component", () => {
      expect(
        drawnInert([
          { at: "sm", id: "shell/side", op: "update", set: { gap: 8 } },
        ])
      ).toEqual([
        {
          field: "at.sm.gap",
          id: "shell/side",
          why: "the same as its own gap",
        },
      ]);
    });

    it("names a breakpoint value equal to the layer's own from its instance override", () => {
      expect(
        drawnNamed([
          { at: "sm", id: "shell/title", op: "update", set: { color: "red" } },
        ])
      ).toEqual(["shell/title.at.sm.color"]);
    });

    it("names a breakpoint value its main component already sets there", () => {
      expect(
        drawnInert([
          { at: "md", id: "shell/side", op: "update", set: { gap: 16 } },
        ])
      ).toEqual([
        {
          field: "at.md.gap",
          id: "shell/side",
          why: "its main component already sets that at md",
        },
      ]);
    });

    it("names no breakpoint value equal to the layer's own where its main component sets the field otherwise below", () => {
      expect(
        drawnNamed([
          { at: "md", id: "shell/body", op: "update", set: { gap: 8 } },
        ])
      ).toEqual([]);
    });

    it("names no breakpoint value equal to the layer's own where its main component sets the field otherwise there", () => {
      expect(
        drawnNamed([
          { at: "md", id: "shell/side", op: "update", set: { gap: 8 } },
        ])
      ).toEqual([]);
    });

    it("names no breakpoint value bringing back its main component's there over another its instance override held", () => {
      expect(
        drawnNamed(
          [{ at: "md", id: "shell/side", op: "update", set: { gap: 16 } }],
          [{ at: "md", id: "shell/side", op: "update", set: { gap: 12 } }]
        )
      ).toEqual([]);
    });

    it("names a field inside an inserted instance's overrides that its layer's kind lacks, by the layer's id on the page", () => {
      const { created, found, root } = applyOps(
        page(),
        [
          {
            node: instanceOf("shell", { title: { gap: 8 } }),
            op: "insert",
            parent: null,
          },
        ],
        { canvas: false, next: makeIdGenerator(["root"]) }
      );
      const [copy = ""] = created;
      expect(copy).not.toBe("shell");
      expect(
        inertFields(found, root, BREAKPOINTS, drawnLayerOf(root, appFileOf))
      ).toEqual([
        { field: "gap", id: `${copy}/title`, why: "a text layer has no gap" },
      ]);
    });

    it("names a field inside a replacing instance's overrides as an inserted one's", () => {
      expect(
        drawnNamed([
          {
            ids: ["row"],
            node: instanceOf("fresh", { title: { gap: 8 } }),
            op: "replace",
          },
        ])
      ).toEqual(["fresh/title.gap"]);
    });

    it("names an inserted instance's gap on a layer holding one node", () => {
      expect(
        drawnInert([
          {
            node: instanceOf("fresh", { head: { gap: 8 } }),
            op: "insert",
            parent: null,
          },
        ])
      ).toEqual([
        {
          field: "gap",
          id: "fresh/head",
          why: "the row holds one node: gap needs two",
        },
      ]);
    });

    it("names an inserted instance's breakpoint value equal to its layer's own", () => {
      expect(
        drawnInert([
          {
            node: instanceOf("fresh", { side: { at: { sm: { gap: 8 } } } }),
            op: "insert",
            parent: null,
          },
        ])
      ).toEqual([
        {
          field: "at.sm.gap",
          id: "fresh/side",
          why: "the same as its own gap",
        },
      ]);
    });

    it("names no field of an inserted instance's overrides for being its main component's value, nothing having been there before", () => {
      expect(
        drawnNamed([
          {
            node: instanceOf("fresh", { side: { gap: 8 } }),
            op: "insert",
            parent: null,
          },
        ])
      ).toEqual([]);
    });

    it("names nothing inside the overrides of an instance whose component the project lacks", () => {
      expect(
        drawnNamed([
          {
            node: instanceOf("lost", { title: { gap: 8 } }, "Missing"),
            op: "insert",
            parent: null,
          },
        ])
      ).toEqual([]);
    });

    it("names nothing inside an inserted instance's overrides for a layer its component lacks", () => {
      expect(
        drawnNamed([
          {
            node: instanceOf("fresh", { nowhere: { gap: 8 } }),
            op: "insert",
            parent: null,
          },
        ])
      ).toEqual([]);
    });
  });
});
