import type { AppComponentFile } from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import {
  appComponentCycle,
  appComponentFrom,
  componentsDrawn,
  componentsPlaced,
  expandAppInstance,
} from "./app-components.ts";
import { makeIdGenerator } from "./ids.ts";
import { childrenOf } from "./tree.ts";

const PLAN: AppComponentFile = {
  name: "Plan",
  origin: "app",
  properties: [
    { default: "Pro", kind: "text", name: "title", targets: [{ node: "t" }] },
    {
      default: "outline",
      kind: "choice",
      members: ["outline", "primary"],
      name: "tone",
      targets: [{ node: "b", prop: "variant" }],
    },
    { default: true, kind: "boolean", name: "badge", targets: [{ node: "g" }] },
  ],
  slots: [{ default: true, name: "body", node: "s" }],
  tree: {
    children: [
      {
        at: { md: { size: 24 }, "tone=primary": { color: "red" } },
        id: "t",
        role: "heading",
        text: "Title",
        type: "text",
      },
      { id: "g", role: "paragraph", text: "New", type: "text" },
      {
        component: "Button",
        from: "@ultrapaint/system",
        id: "b",
        text: "Buy",
        type: "instance",
      },
      {
        children: [{ id: "x", role: "paragraph", text: "…", type: "text" }],
        id: "s",
        type: "column",
      },
    ],
    id: "root",
    type: "column",
  },
  version: 1,
};

const instance = (fields: Partial<InstanceNode> = {}): InstanceNode => ({
  component: "Plan",
  from: "#app",
  id: "plan",
  type: "instance",
  ...fields,
});

describe("expandAppInstance", () => {
  it("draws the tree with the instance's values, its choice's overrides and its children in their slots", () => {
    const { filled, tree } = expandAppInstance(
      PLAN,
      instance({
        children: [
          { id: "mine", role: "paragraph", text: "Mine", type: "text" },
        ],
        props: { badge: false, title: "Team", tone: "primary" },
      })
    );
    expect(tree).toMatchObject({
      children: [
        // A breakpoint's override stays; the variant's is laid over the node.
        { at: { md: { size: 24 } }, color: "red", text: "Team" },
        { hidden: true },
        { props: { variant: "primary" } },
        { children: [{ id: "mine", text: "Mine" }], id: "s" },
      ],
    });
    expect([...filled]).toEqual(["mine"]);
  });

  it("draws the defaults where the instance sets nothing, and a member it lacks as the default", () => {
    const { tree } = expandAppInstance(
      PLAN,
      instance({ props: { tone: "x" } })
    );
    expect(tree).toMatchObject({
      children: [
        { text: "Pro" },
        { hidden: false },
        { props: { variant: "outline" } },
        { children: [{ id: "x" }] },
      ],
    });
  });
});

describe("an instance's overrides (ADR 0015)", () => {
  it("lay a field over a layer, the main component's other fields kept", () => {
    const { tree } = expandAppInstance(
      PLAN,
      instance({ overrides: { g: { color: "blue", text: "Hot" } } })
    );
    expect(childrenOf(tree)[1]).toMatchObject({
      color: "blue",
      hidden: false,
      role: "paragraph",
      text: "Hot",
    });
    expect(childrenOf(tree)[0]).toMatchObject({ text: "Pro" });
  });

  it("win over what the chosen member sets, the main's breakpoints kept beside theirs", () => {
    const { tree } = expandAppInstance(
      PLAN,
      instance({
        overrides: {
          t: { at: { lg: { size: 40 }, md: { weight: 700 } }, color: "green" },
        },
        props: { tone: "primary" },
      })
    );
    expect(childrenOf(tree)[0]).toMatchObject({
      at: { lg: { size: 40 }, md: { size: 24, weight: 700 } },
      color: "green",
    });
  });

  it("set a nested instance's props over its own, and hand it the overrides of its layers", () => {
    const { tree } = expandAppInstance(
      PLAN,
      instance({
        overrides: {
          b: { props: { size: "sm" } },
          "b/label": { color: "red" },
          "b/label/deeper": { hidden: true },
        },
      })
    );
    expect(childrenOf(tree)[2]).toMatchObject({
      id: "b",
      overrides: { label: { color: "red" }, "label/deeper": { hidden: true } },
      props: { size: "sm", variant: "outline" },
    });
  });

  it("take a nested instance's prop out where they set it to null (ADR 0015)", () => {
    const { tree } = expandAppInstance(
      PLAN,
      instance({
        overrides: { b: { component: "Badge", props: { variant: null } } },
      })
    );
    expect(childrenOf(tree)[2]).toMatchObject({
      component: "Badge",
      props: {},
    });
    expect(childrenOf(tree)[2]).not.toHaveProperty("props.variant");
  });

  it("turn a container's kind, never a text's", () => {
    const { tree } = expandAppInstance(
      PLAN,
      instance({ overrides: { g: { type: "row" }, s: { type: "row" } } })
    );
    expect(childrenOf(tree)[1]?.type).toBe("text");
    expect(childrenOf(tree)[3]?.type).toBe("row");
  });

  it("never turn a container into anything but a container", () => {
    const { tree } = expandAppInstance(
      PLAN,
      instance({ overrides: { s: { type: "text" } } })
    );
    expect(childrenOf(tree)[3]?.type).toBe("column");
  });

  it("hand a nested instance a container's new kind for its layer", () => {
    const { tree } = expandAppInstance(
      PLAN,
      instance({ overrides: { "b/body": { type: "row" } } })
    );
    expect(childrenOf(tree)[2]).toMatchObject({
      overrides: { body: { type: "row" } },
    });
  });

  it("are left out for a layer the main component no longer has", () => {
    const { tree } = expandAppInstance(
      PLAN,
      instance({ overrides: { gone: { color: "red" } } })
    );
    expect(childrenOf(tree).map((layer) => layer.id)).toEqual([
      "t",
      "g",
      "b",
      "s",
    ]);
    expect(
      childrenOf(tree).some(
        (layer) => "color" in layer && layer.color === "red"
      )
    ).toBe(false);
  });
});

/** A row whose place and look both change at `lg`, and whose place alone does at `md`. */
const CHECK_ROW: DesignNode = {
  at: {
    lg: { gap: 16, hidden: false, minHeight: 44, width: 400 },
    md: { margin: { top: 8 } },
    xl: { gap: 24 },
  },
  children: [{ id: "c", role: "paragraph", text: "Done", type: "text" }],
  gap: 8,
  id: "r1",
  minHeight: 60,
  type: "row",
  width: "fill",
};

const COLUMN: DesignNode = { children: [], id: "col", type: "column" };

describe("appComponentFrom", () => {
  it("leaves where the layer sat on the instance at every breakpoint, and its look in the component", () => {
    const { file, instance: made } = appComponentFrom(
      "CheckRow",
      [CHECK_ROW],
      COLUMN,
      makeIdGenerator()
    );
    expect(made).toEqual({
      at: {
        lg: { hidden: false, minHeight: 44, width: 400 },
        md: { margin: { top: 8 } },
      },
      component: "CheckRow",
      from: "#app",
      id: "r1",
      minHeight: 60,
      type: "instance",
      width: "fill",
    });
    expect(file.tree).toEqual({
      at: { lg: { gap: 16 }, xl: { gap: 24 } },
      children: [{ id: "c", role: "paragraph", text: "Done", type: "text" }],
      gap: 8,
      id: "r1",
      type: "row",
    });
  });

  it("leaves the layer's order on the instance at every breakpoint, one of 0 too", () => {
    const { file, instance: made } = appComponentFrom(
      "Tag",
      [
        {
          at: { lg: { order: 0 }, md: { gap: 16, order: -1 } },
          children: [],
          id: "r1",
          order: 2,
          type: "row",
        },
      ],
      COLUMN,
      makeIdGenerator()
    );
    expect(made).toMatchObject({
      at: { lg: { order: 0 }, md: { order: -1 } },
      order: 2,
    });
    expect(file.tree).toEqual({
      at: { md: { gap: 16 } },
      children: [],
      id: "r1",
      type: "row",
    });
  });

  it("leaves no breakpoint on the side that sets nothing at one", () => {
    const sized = appComponentFrom(
      "Sized",
      [{ at: { lg: { width: 400 } }, children: [], id: "a", type: "row" }],
      COLUMN,
      makeIdGenerator()
    );
    expect(sized.file.tree).not.toHaveProperty("at");
    const styled = appComponentFrom(
      "Styled",
      [{ at: { lg: { gap: 16 } }, children: [], id: "a", type: "row" }],
      COLUMN,
      makeIdGenerator()
    );
    expect(styled.instance).not.toHaveProperty("at");
  });

  it("keeps the size and the order of each of several layers at every breakpoint", () => {
    const last: DesignNode = {
      ...CHECK_ROW,
      at: { lg: { order: 0, width: 400 } },
      id: "r2",
      order: 2,
    };
    const { file, instance: made } = appComponentFrom(
      "Rows",
      [CHECK_ROW, last],
      COLUMN,
      makeIdGenerator()
    );
    expect(childrenOf(file.tree)).toEqual([CHECK_ROW, last]);
    expect(made).not.toHaveProperty("at");
    expect(made).not.toHaveProperty("order");
  });
});

describe("appComponentCycle", () => {
  it("finds a component that places itself through another", () => {
    const placing = (name: string, inner: string): AppComponentFile => ({
      ...PLAN,
      name,
      tree: {
        children: [
          { component: inner, from: "#app", id: "i", type: "instance" },
        ],
        id: "r",
        type: "row",
      },
    });
    expect(appComponentCycle([placing("A", "B"), placing("B", "A")])).toEqual([
      "A",
      "B",
      "A",
    ]);
    expect(appComponentCycle([placing("A", "B"), PLAN])).toBeNull();
  });

  it("finds a way round the component named, whatever other one there is first", () => {
    const placing = (name: string, inner: string): AppComponentFile => ({
      ...PLAN,
      name,
      tree: { component: inner, from: "#app", id: "i", type: "instance" },
    });
    const files = [
      placing("Loop", "Loop"),
      placing("A", "B"),
      placing("B", "A"),
    ];
    expect(appComponentCycle(files)).toEqual(["Loop", "Loop"]);
    expect(appComponentCycle(files, "B")).toEqual(["B", "A", "B"]);
    expect(
      appComponentCycle([placing("Loop", "Loop"), PLAN], PLAN.name)
    ).toBeNull();
  });
});

describe("componentsDrawn", () => {
  const placing = (component: string): AppComponentFile["tree"] => ({
    children: [{ component, from: "#app", id: "i", type: "instance" }],
    id: "r",
    type: "row",
  });

  it("names what a tree places and what that places in turn, once round a cycle", () => {
    const files = [
      { ...PLAN, name: "Outer", tree: placing("Inner") },
      { ...PLAN, name: "Inner", tree: placing("Outer") },
      PLAN,
    ];
    expect([
      ...componentsDrawn(componentsPlaced(placing("Outer")), files),
    ]).toEqual(["Outer", "Inner"]);
    expect([
      ...componentsDrawn(componentsPlaced(placing("Plan")), files),
    ]).toContain("Button");
    expect([...componentsDrawn(componentsPlaced(null), files)]).toEqual([]);
  });
});
