import type { AppComponentFile } from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { appComponentFrom } from "./app-components.ts";
import { DEFAULT_BREAKPOINTS, resolveAtBreakpoint } from "./breakpoints.ts";
import { makeStyleContext, nodeStyle, type ParentPlace } from "./css.ts";
import { makeIdGenerator } from "./ids.ts";
import { detachedOf } from "./instance-place.ts";
import { FREE, type PlaceByBreakpoint } from "./parent-place.ts";
import { childrenOf } from "./tree.ts";

const IN_COLUMN: PlaceByBreakpoint = { parent: "column" };
const IN_ROW: PlaceByBreakpoint = { parent: "row" };

/** The component whose root a test gives its own size, look and breakpoints. */
const componentOf = (root: object): AppComponentFile => ({
  name: "Tile",
  origin: "app",
  properties: [],
  slots: [],
  tree: { children: [], id: "root", type: "row", ...root } as DesignNode,
  version: 1,
});

const instance = (fields: Partial<InstanceNode> = {}): InstanceNode => ({
  component: "Tile",
  from: "#app",
  id: "i1",
  type: "instance",
  ...fields,
});

const detach = (
  file: AppComponentFile,
  node: InstanceNode,
  place = IN_COLUMN,
  breakpoints = DEFAULT_BREAKPOINTS
) => detachedOf(file, node, makeIdGenerator(), { breakpoints, place });

const styleAt = (node: DesignNode, place: ParentPlace, name: string | null) =>
  nodeStyle(resolveAtBreakpoint(node, DEFAULT_BREAKPOINTS, name), {
    ...makeStyleContext(null),
    ...place,
  });

const LEVELS = [null, ...DEFAULT_BREAKPOINTS.map((b) => b.name)];

/** The styles of an instance's box as the canvas draws it, at the base and each breakpoint. */
const onCanvas = (
  file: AppComponentFile,
  node: InstanceNode,
  place: ParentPlace
) =>
  LEVELS.map((name) => ({
    ...styleAt(file.tree, FREE, name),
    ...styleAt(node, place, name),
  }));

const asDetached = (node: DesignNode, place: ParentPlace) =>
  LEVELS.map((name) => styleAt(node, place, name));

describe("detachedOf", () => {
  it("gives back the layer a component was made of, its breakpoints too", () => {
    const row: DesignNode = {
      at: {
        lg: { gap: 16, hidden: false, minHeight: 44, order: 0, width: 400 },
        md: { margin: { top: 8 }, order: -1 },
        xl: { gap: 24 },
      },
      children: [{ id: "c", role: "paragraph", text: "Done", type: "text" }],
      gap: 8,
      id: "r1",
      minHeight: 60,
      order: 2,
      type: "row",
      width: "fill",
    };
    const { file, instance: made } = appComponentFrom(
      "Tile",
      [row],
      { children: [], id: "col", type: "column" },
      makeIdGenerator()
    );
    const back = detach(file, made);
    expect(back).toEqual({
      ...row,
      children: [{ ...childrenOf(row)[0], id: childrenOf(back)[0]?.id }],
      id: back.id,
    });
  });

  const titled = componentOf({
    children: [{ id: "t", role: "heading", text: "Title", type: "text" }],
  });

  it("gives the component's nodes new ids", () => {
    const tree = detach(titled, instance());
    expect(tree.id).not.toBe("root");
    expect(childrenOf(tree)[0]?.id).not.toBe("t");
  });

  it("keeps what the instance overrides", () => {
    const tree = detach(
      titled,
      instance({ overrides: { t: { text: "Hot" } } })
    );
    expect(childrenOf(tree)[0]).toMatchObject({ text: "Hot" });
  });

  it("keeps the page's own children in the slot they fill, under their ids", () => {
    const file: AppComponentFile = {
      ...componentOf({ children: [{ children: [], id: "s", type: "column" }] }),
      slots: [{ default: true, name: "body", node: "s" }],
    };
    const mine: DesignNode = {
      id: "mine",
      role: "paragraph",
      text: "Mine",
      type: "text",
    };
    const [body] = childrenOf(detach(file, instance({ children: [mine] })));
    expect(childrenOf(body as DesignNode)[0]?.id).toBe("mine");
  });

  it("keeps the instance's size where the root sets another at a larger breakpoint", () => {
    const file = componentOf({
      at: { lg: { gap: 16, minHeight: 44, width: 400 }, xl: { gap: 24 } },
    });
    const placed = instance({ minHeight: 60 });
    const tree = detach(file, placed);
    expect(tree).toMatchObject({
      at: { lg: { gap: 16, width: 400 }, xl: { gap: 24 } },
      minHeight: 60,
    });
    expect(tree.at?.lg).not.toHaveProperty("minHeight");
    expect(asDetached(tree, IN_COLUMN)).toEqual(
      onCanvas(file, placed, IN_COLUMN)
    );
  });

  it("holds a size set from a breakpoint at the larger ones, and the root's below it", () => {
    const file = componentOf({
      at: { lg: { width: 400 }, xl: { width: 480 } },
      width: 200,
    });
    const placed = instance({ at: { md: { width: 320 } } });
    const tree = detach(file, placed);
    expect(tree).toMatchObject({ at: { md: { width: 320 } }, width: 200 });
    expect(asDetached(tree, IN_COLUMN)).toEqual(
      onCanvas(file, placed, IN_COLUMN)
    );
  });

  it("reads the breakpoints in the design system's order, whatever their names say", () => {
    const tree = detach(
      componentOf({ at: { compact: { width: 400 }, wide: { width: 200 } } }),
      instance({ at: { compact: { width: 320 } } }),
      IN_COLUMN,
      [
        { min: 500, name: "wide" },
        { min: 900, name: "compact" },
      ]
    );
    expect(tree.at).toEqual({ compact: { width: 320 }, wide: { width: 200 } });
  });

  it("keeps a margin the instance sets on one side and the root's on the others", () => {
    const sides = detach(
      componentOf({ at: { lg: { margin: "8px 16px" } }, margin: { left: 4 } }),
      instance({ margin: { top: 24 } })
    );
    expect(sides).toMatchObject({
      at: {
        lg: {
          margin: { bottom: "8px", left: "16px", right: "16px", top: 24 },
        },
      },
      margin: { left: 4, top: 24 },
    });
  });

  it("puts a margin the instance sets on every side over the root's on one", () => {
    const whole = detach(
      componentOf({ at: { lg: { margin: { left: 4 } } } }),
      instance({ margin: 12 })
    );
    expect(whole).toMatchObject({ margin: 12 });
    expect(whole.at).toBeUndefined();
  });

  it("keeps the width the root fixes under an instance that fills across its parent", () => {
    const file = componentOf({ at: { lg: { width: 400 } } });
    const placed = instance({ width: "fill" });
    expect(detach(file, placed)).toMatchObject({
      at: { lg: { width: 400 } },
      width: "fill",
    });
  });

  it("drops the width the root fixes under an instance that fills along its parent", () => {
    const file = componentOf({ at: { lg: { width: 400 } } });
    const tree = detach(file, instance({ width: "fill" }), IN_ROW);
    expect(tree).toMatchObject({ width: "fill" });
    expect(tree.at).toBeUndefined();
  });

  it("keeps the width the root fixes from a breakpoint in a row as wide as its content", () => {
    const file = componentOf({ at: { lg: { width: 400 } } });
    const tree = detach(file, instance({ width: "fill" }), {
      hugs: true,
      parent: "row",
    });
    expect(tree).toMatchObject({ at: { lg: { width: 400 } }, width: "fill" });
  });

  it("reads a filling width by what the parent is at each breakpoint", () => {
    expect(
      detach(componentOf({ width: 400 }), instance({ width: "fill" }), {
        ...IN_COLUMN,
        at: { md: IN_ROW, xl: IN_COLUMN },
      })
    ).toMatchObject({
      at: { md: { width: "fill" }, xl: { width: 400 } },
      width: 400,
    });
  });

  it("drops the root's minimum where the instance grows into the free room", () => {
    const file = componentOf({ minWidth: 200 });
    const placed = instance({ at: { md: { width: "fill" } }, width: 300 });
    const tree = detach(file, placed, IN_ROW);
    expect(tree).toMatchObject({
      at: { md: { minWidth: 0, width: "fill" } },
      minWidth: 200,
      width: 300,
    });
    expect(
      detach(file, instance({ width: "fill" }), IN_ROW)
    ).not.toHaveProperty("minWidth");
  });

  it("stays hidden where the root is, and is hidden where the instance is", () => {
    const placed = instance({ at: { lg: { hidden: true } }, hidden: false });
    expect(
      detach(
        componentOf({ at: { md: { hidden: false } }, hidden: true }),
        placed
      )
    ).toMatchObject({
      at: { lg: { hidden: true }, md: { hidden: false } },
      hidden: true,
    });
  });

  it("keeps the instance's order over the root's, and the root's where it sets none", () => {
    const file = componentOf({ at: { lg: { order: 3 } }, order: 2 });
    const placed = instance({ at: { md: { order: 0 } } });
    const tree = detach(file, placed, IN_ROW);
    expect(tree).toMatchObject({ at: { md: { order: 0 } }, order: 2 });
    expect(tree.at).not.toHaveProperty("lg");
    expect(asDetached(tree, IN_ROW)).toEqual(onCanvas(file, placed, IN_ROW));
  });

  it("leaves out a position of the root's own", () => {
    const tree = detach(componentOf({ x: 10, y: 10 }), instance(), {
      parent: "group",
    });
    expect(tree).not.toHaveProperty("x");
    expect(tree).not.toHaveProperty("y");
  });

  it("keeps what is set at a breakpoint the design system does not name", () => {
    const tree = detach(
      componentOf({ at: { tablet: { gap: 4, width: 90 } } }),
      instance({ at: { tablet: { width: 80 } } })
    );
    expect(tree.at).toEqual({ tablet: { gap: 4, width: 80 } });
  });
});
