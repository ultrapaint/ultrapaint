import { isVariantKey } from "@ultrapaint/contracts/component-names";
import type { AppComponentFile } from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { appComponentFrom, expandAppInstance } from "./app-components.ts";
import {
  DEFAULT_BREAKPOINTS,
  resolveAtBreakpoint,
  resolveHolding,
  upTo,
} from "./breakpoints.ts";
import { makeStyleContext, nodeStyle, type ParentPlace } from "./css.ts";
import { makeIdGenerator } from "./ids.ts";
import { detachedOf } from "./instance-place.ts";
import {
  FREE,
  type PlaceByBreakpoint,
  parentPlaceHolding,
  placeAt,
} from "./parent-place.ts";
import { withPartsMoved } from "./properties-around.ts";
import { childrenOf, findNode, walk } from "./tree.ts";

const SOURCES = {
  breakpoints: DEFAULT_BREAKPOINTS,
  catalogue: [],
  fileOf: () => undefined,
};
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
) =>
  detachedOf(file, node, makeIdGenerator(), {
    breakpoints,
    placeAt: (holding) => placeAt(place, holding),
  }).tree;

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

/** What each layer under the root shows at the base and each breakpoint: its style and contents. */
const layersShown = (trees: readonly DesignNode[]) =>
  trees.map((tree) =>
    Array.from(walk(tree))
      .slice(1)
      .map((node) => [
        nodeStyle(node, { ...makeStyleContext(null), ...FREE }),
        "text" in node ? node.text : undefined,
        "src" in node ? node.src : undefined,
        "props" in node ? node.props : undefined,
      ])
  );

const withoutIds = (tree: DesignNode): unknown =>
  JSON.parse(JSON.stringify(tree, (key, v) => (key === "id" ? undefined : v)));

/** A tree inside another node, for `layersShown` to show its root too. */
const aroundRoot = (root: DesignNode): DesignNode => ({
  children: [root],
  id: "around",
  type: "column",
});

/** The layers of an instance as the canvas draws them: with its properties' values there. */
const layersOnCanvas = (file: AppComponentFile, node: InstanceNode) =>
  layersShown(
    LEVELS.map((name) =>
      resolveAtBreakpoint(
        expandAppInstance(
          file,
          resolveAtBreakpoint(node, DEFAULT_BREAKPOINTS, name) as InstanceNode
        ).tree,
        DEFAULT_BREAKPOINTS,
        name
      )
    )
  );

const layersDetached = (tree: DesignNode) =>
  layersShown(
    LEVELS.map((name) => resolveAtBreakpoint(tree, DEFAULT_BREAKPOINTS, name))
  );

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

  it("keeps the look set at a breakpoint the design system does not name, but for a vector's fill and corners", () => {
    const placed = instance({
      at: { tablet: { opacity: 0.5, radius: "50%" } },
    });
    expect(detach(componentOf({}), placed).at).toEqual(placed.at);
    const icon = componentOf({
      paths: [{ d: "M0 0h8" }],
      type: "vector",
      viewBox: "0 0 8 8",
    } as Partial<DesignNode>);
    expect(detach(icon, placed).at).toEqual({ tablet: { opacity: 0.5 } });
  });

  it("keeps the look the instance sets itself over the root's, at every breakpoint", () => {
    const file = componentOf({
      at: { lg: { fill: "red", opacity: 0.9, shadow: "none" } },
      fill: "white",
      gap: 4,
      opacity: 1,
      shadow: "0 1px 2px black",
    });
    const placed = instance({
      at: { md: { fill: "black", radius: 8 } },
      opacity: 0.5,
      rotate: 3,
    });
    const tree = detach(file, placed);
    expect(tree).toMatchObject({
      at: { lg: { shadow: "none" }, md: { fill: "black", radius: 8 } },
      fill: "white",
      gap: 4,
      opacity: 0.5,
      rotate: 3,
    });
    expect(asDetached(tree, IN_COLUMN)).toEqual(
      onCanvas(file, placed, IN_COLUMN)
    );
  });

  it("lays padding and a border the instance sets on one side over the root's others", () => {
    const tree = detach(
      componentOf({ border: { color: "red" }, padding: 16 }),
      instance({
        at: { md: { border: { bottom: { width: 4 } } } },
        padding: { top: 24 },
      })
    );
    expect(tree).toMatchObject({
      at: {
        md: {
          border: {
            bottom: { width: 4 },
            left: { color: "red" },
            right: { color: "red" },
            top: { color: "red" },
          },
        },
      },
      border: { color: "red" },
      padding: { bottom: 16, left: 16, right: 16, top: 24 },
    });
    expect(
      detach(componentOf({ padding: { top: 4 } }), instance({ padding: 12 }))
    ).toMatchObject({ padding: 12 });
  });

  it("lays the look a nested instance sets in an outer variant over the root's", () => {
    const tree = detach(
      componentOf({ border: { color: "red" }, padding: 16 }),
      instance({
        at: {
          "size=lg": {
            border: { bottom: { width: 4 } },
            padding: { top: 24 },
          },
        },
      })
    );
    expect(tree.at).toEqual({
      "size=lg": {
        border: {
          bottom: { width: 4 },
          left: { color: "red" },
          right: { color: "red" },
          top: { color: "red" },
        },
        padding: { bottom: 16, left: 16, right: 16, top: 24 },
      },
    });
  });

  it("stays clipped where the root is, whatever the instance says", () => {
    const tree = detach(componentOf({ clip: true }), instance({ clip: false }));
    expect(tree).toMatchObject({ clip: true });
  });

  it("gives a tinted image the instance's fill as its tint, and leaves a vector its own", () => {
    const image = { src: "a.svg", tint: "red", type: "image" };
    expect(
      detach(componentOf(image), instance({ fill: "blue" }))
    ).toMatchObject({ tint: "blue" });
    const vector = { fill: "red", type: "vector" };
    expect(
      detach(componentOf(vector), instance({ fill: "blue" }))
    ).toMatchObject({ fill: "red" });
  });

  it("plays the animation the instance has of its own", () => {
    const animation = {
      from: { opacity: 0 },
      transition: { duration: 0.2, type: "tween" },
    } as unknown as InstanceNode["animation"];
    expect(detach(componentOf({}), instance({ animation }))).toMatchObject({
      animation,
    });
  });

  /** A tile whose size, title, badge and button are its instance's to set. */
  const sized: AppComponentFile = {
    ...componentOf({
      at: { lg: { fill: "white" }, "size=lg": { gap: 16, padding: 24 } },
      children: [
        {
          at: { "size=lg": { size: 24 }, xl: { color: "gray" } },
          id: "title",
          role: "heading",
          size: 14,
          text: "Title",
          type: "text",
        },
        { children: [], fill: "red", hidden: true, id: "badge", type: "group" },
        { id: "photo", src: "small.png", type: "image" },
        {
          component: "Button",
          from: "#app",
          id: "button",
          props: { label: "Go", tone: "quiet" },
          type: "instance",
        },
      ],
      gap: 4,
    }),
    properties: [
      { default: "sm", kind: "choice", members: ["sm", "lg"], name: "size" },
      {
        default: "Title",
        kind: "text",
        name: "title",
        targets: [{ node: "title" }],
      },
      {
        default: false,
        kind: "boolean",
        name: "badge",
        targets: [{ node: "badge" }],
      },
      {
        default: "small.png",
        kind: "image",
        name: "photo",
        targets: [{ node: "photo" }],
      },
      {
        default: "quiet",
        kind: "text",
        name: "tone",
        targets: [{ node: "button", prop: "tone" }],
      },
    ],
  };

  it("keeps each layer's look where the instance takes another variant from a breakpoint", () => {
    const placed = instance({ at: { md: { props: { size: "lg" } } } });
    const tree = detach(sized, placed);
    expect(tree).toMatchObject({
      at: { lg: { fill: "white" }, md: { gap: 16, padding: 24 } },
      children: [
        { at: { md: { size: 24 }, xl: { color: "gray" } }, size: 14 },
        {},
        {},
        {},
      ],
      gap: 4,
    });
    expect(asDetached(tree, IN_COLUMN)).toEqual(
      LEVELS.map((name) =>
        styleAt(
          expandAppInstance(
            sized,
            resolveAtBreakpoint(
              placed,
              DEFAULT_BREAKPOINTS,
              name
            ) as InstanceNode
          ).tree,
          IN_COLUMN,
          name
        )
      )
    );
    expect(layersDetached(tree)).toEqual(layersOnCanvas(sized, placed));
  });

  it("changes a text, a picture, a layer shown and a nested instance where a property does, twice", () => {
    const placed = instance({
      at: {
        lg: { props: { badge: false, title: "Title" } },
        md: {
          props: {
            badge: true,
            photo: "big.png",
            title: "Longer",
            tone: "loud",
          },
        },
      },
    });
    const tree = detach(sized, placed);
    expect(childrenOf(tree)).toMatchObject([
      { at: { lg: { text: "Title" }, md: { text: "Longer" } }, text: "Title" },
      { at: { lg: { hidden: true }, md: { hidden: false } }, hidden: true },
      { at: { md: { src: "big.png" } }, src: "small.png" },
      {
        at: { md: { props: { tone: "loud" } } },
        component: "Button",
        props: { label: "Go", tone: "quiet" },
        type: "instance",
      },
    ]);
    expect(childrenOf(tree)[3]?.at).toEqual({
      md: { props: { tone: "loud" } },
    });
    expect(layersDetached(tree)).toEqual(layersOnCanvas(sized, placed));
    expect(new Set(Array.from(walk(tree), (node) => node.id)).size).toBe(5);
  });

  it("gives each layer an id of its own where the component says one twice", () => {
    const twice = (id: string, gap: number): DesignNode => ({
      at: { "size=lg": { gap: gap * 2 } },
      children: [],
      gap,
      id,
      type: "row",
    });
    const tree = detach(
      {
        ...sized,
        tree: {
          ...twice("root", 1),
          children: [twice("a", 2), twice("a", 3)],
        } as DesignNode,
      },
      instance({ at: { md: { props: { size: "lg" } } } })
    );
    expect(childrenOf(tree)).toMatchObject([
      { at: { md: { gap: 4 } }, gap: 2 },
      { at: { md: { gap: 6 } }, gap: 3 },
    ]);
    expect(new Set(Array.from(walk(tree), (node) => node.id)).size).toBe(3);
  });

  it("writes nothing at a breakpoint for a property whose value there is the same", () => {
    const same = detach(
      sized,
      instance({ at: { md: { props: { size: "sm", title: "Title" } } } })
    );
    const plain = detach(sized, instance());
    expect(layersDetached(same)).toEqual(layersDetached(plain));
    expect(same.at).toEqual(plain.at);
    expect(childrenOf(same).map((n) => n.at)).toEqual(
      childrenOf(plain).map((n) => n.at)
    );
  });

  it("leaves a text with runs its words, which the property does not change", () => {
    const file = {
      ...sized,
      tree: {
        children: [
          {
            id: "title",
            role: "paragraph",
            runs: [{ text: "The " }, { link: "/terms", text: "terms" }],
            text: "The terms",
            type: "text",
          },
        ],
        id: "root",
        type: "row",
      } as DesignNode,
    };
    const [text] = childrenOf(
      detach(file, instance({ at: { md: { props: { title: "Other" } } } }))
    );
    expect(text).not.toHaveProperty("at");
  });

  it("keeps the contents of its slots as the page has them, their breakpoints too", () => {
    const file: AppComponentFile = {
      ...sized,
      slots: [{ default: true, name: "body", node: "badge" }],
    };
    const mine: DesignNode = {
      at: { lg: { gap: 2 } },
      children: [],
      id: "mine",
      type: "row",
    };
    const tree = detach(
      file,
      instance({ at: { md: { props: { size: "lg" } } }, children: [mine] })
    );
    expect(childrenOf(childrenOf(tree)[1] as DesignNode)).toEqual([mine]);
  });

  it("sets what draws as none where a variant no longer has a field the smaller width's had", () => {
    const file: AppComponentFile = {
      ...componentOf({
        at: {
          "size=sm": {
            border: { color: "red" },
            maxWidth: 200,
            minHeight: 40,
            opacity: 0.5,
            padding: 8,
            width: "fill",
          },
        },
        children: [
          {
            at: {
              "size=sm": {
                case: "upper",
                color: "red",
                textStyle: "label",
                width: "fill",
              },
            },
            id: "title",
            role: "paragraph",
            text: "Title",
            type: "text",
          },
          {
            at: { "size=sm": { props: { icon: "plus" }, width: 40 } },
            component: "Button",
            from: "#app",
            id: "button",
            type: "instance",
          },
        ],
        type: "column",
      }),
      properties: [
        { default: "sm", kind: "choice", members: ["sm", "lg"], name: "size" },
      ],
    };
    const placed = instance({ at: { md: { props: { size: "lg" } } } });
    const tree = detach(file, placed, IN_ROW);
    expect(tree.at).toEqual({
      md: {
        border: { width: 0 },
        maxWidth: "none",
        minHeight: "auto",
        opacity: 1,
        padding: 0,
        width: "hug",
      },
    });
    const [title, button] = childrenOf(tree);
    // A text style has no value that takes it away: the smaller width's stays.
    expect(title?.at).toEqual({ md: { case: "none", color: "inherit" } });
    expect(title).toMatchObject({ textStyle: "label", width: "fill" });
    expect(button?.at).toEqual({
      md: { props: { icon: null }, width: "fill" },
    });
    expect(detach(file, placed, IN_COLUMN).at?.md).not.toHaveProperty("width");
  });

  it("gives a page its screen's height and a tinted image its parent's width where a variant's limit ends", () => {
    const file: AppComponentFile = {
      ...sized,
      tree: {
        at: { "size=sm": { minHeight: 1200 } },
        children: [
          {
            alt: "",
            at: { "size=sm": { maxWidth: 20 } },
            id: "logo",
            src: "logo.svg",
            tint: "red",
            type: "image",
            width: 200,
          },
        ],
        id: "root",
        type: "page",
      },
    };
    const placed = instance({
      at: { lg: { props: { size: "lg" } } },
      props: { size: "sm" },
    });
    const tree = detach(file, placed);
    expect(layersDetached(tree)).toEqual(layersOnCanvas(file, placed));
    expect(tree).toMatchObject({ at: { lg: { minHeight: 0 } } });
    expect(styleAt(tree, FREE, "md").minHeight).toBe("max(1200px, 100vh)");
    expect(styleAt(tree, FREE, "lg").minHeight).toBe("max(0px, 100vh)");
  });

  it("leaves a nested instance the fill, padding and corners of a smaller width's variant", () => {
    const file: AppComponentFile = {
      ...sized,
      tree: {
        children: [
          {
            at: {
              "size=lg": {
                fill: "red",
                padding: 8,
                radius: 4,
                shadow: "0 1px 2px black",
              },
            },
            component: "Button",
            from: "#app",
            id: "button",
            type: "instance",
          },
        ],
        id: "root",
        type: "row",
      },
    };
    const [button] = childrenOf(
      detach(
        file,
        instance({
          at: { lg: { props: { size: "sm" } }, md: { props: { size: "lg" } } },
        })
      )
    );
    // None of its own would take away what its component gives it, which is not known here.
    expect(button?.at).toEqual({
      lg: { shadow: "none" },
      md: { fill: "red", padding: 8, radius: 4, shadow: "0 1px 2px black" },
    });
  });

  /** A component with two choices, which a tile is inside. */
  const panel: AppComponentFile = {
    ...componentOf({}),
    name: "Panel",
    properties: [
      { default: "sm", kind: "choice", members: ["sm", "lg"], name: "size" },
      {
        default: "quiet",
        kind: "choice",
        members: ["quiet", "loud"],
        name: "tone",
      },
    ],
  };

  const detachInside = (
    file: AppComponentFile,
    node: InstanceNode,
    within = panel,
    around: object = { type: "column" }
  ) => {
    const parent = {
      children: [node],
      id: "panel",
      ...around,
    } as unknown as DesignNode;
    return detachedOf(file, node, makeIdGenerator(), {
      breakpoints: DEFAULT_BREAKPOINTS,
      placeAt: (holding) =>
        parentPlaceHolding([parent, node], SOURCES, holding),
      within,
    }).tree;
  };

  /** Every variant of the panel at the base and each breakpoint, as the canvas lays them. */
  const IN_PANEL = ["size=sm", "size=lg"].flatMap((size) =>
    ["tone=quiet", "tone=loud"].flatMap((tone) =>
      LEVELS.map((name) => [size, tone, ...upTo(DEFAULT_BREAKPOINTS, name)])
    )
  );

  /** The root and the layers of a tile as the canvas draws them in every variant of the panel. */
  const inPanelOnCanvas = (file: AppComponentFile, node: InstanceNode) =>
    layersShown(
      IN_PANEL.map((holds) => {
        const placed = resolveHolding(node, holds) as InstanceNode;
        const { tree } = expandAppInstance(file, placed);
        return aroundRoot(
          resolveHolding(
            tree,
            holds.filter((key) => !isVariantKey(key))
          )
        );
      })
    );

  const inPanelDetached = (tree: DesignNode) =>
    layersShown(
      IN_PANEL.map((holds) => aroundRoot(resolveHolding(tree, holds)))
    );

  it("keeps each layer's look where the component around it gives it another variant in one of its own", () => {
    const placed = instance({ at: { "size=lg": { props: { size: "lg" } } } });
    const tree = detachInside(sized, placed);
    expect(tree).toMatchObject({
      at: { lg: { fill: "white" }, "size=lg": { gap: 16, padding: 24 } },
      children: [
        { at: { "size=lg": { size: 24 }, xl: { color: "gray" } }, size: 14 },
        {},
        {},
        {},
      ],
      gap: 4,
    });
    expect(inPanelDetached(tree)).toEqual(inPanelOnCanvas(sized, placed));
  });

  it("changes a text, a picture, a layer shown and a nested instance in a variant of the component around it", () => {
    const placed = instance({
      at: {
        "size=lg": { props: { photo: "big.png", title: "Longer" } },
        "tone=loud": { props: { badge: true, tone: "loud" } },
      },
    });
    const tree = detachInside(sized, placed);
    const [title, badge, photo, button] = childrenOf(tree);
    expect(title).toMatchObject({
      at: { "size=lg": { text: "Longer" } },
      text: "Title",
    });
    expect(badge).toMatchObject({
      at: { "tone=loud": { hidden: false } },
      hidden: true,
    });
    expect(photo?.at).toEqual({ "size=lg": { src: "big.png" } });
    expect(button).toMatchObject({
      at: { "tone=loud": { props: { tone: "loud" } } },
      component: "Button",
      props: { label: "Go", tone: "quiet" },
      type: "instance",
    });
    expect(inPanelDetached(tree)).toEqual(inPanelOnCanvas(sized, placed));
  });

  it("holds a breakpoint's value over a variant's, where the base has the breakpoint's already", () => {
    const placed = instance({
      at: {
        md: { props: { size: "sm", title: "Title" } },
        "size=lg": { props: { size: "lg", title: "Longer" } },
      },
    });
    const file = {
      ...sized,
      tree: { ...sized.tree, padding: 0 } as DesignNode,
    };
    const tree = detachInside(file, placed);
    expect(childrenOf(tree)[0]?.at).toEqual({
      md: { size: 14, text: "Title" },
      "size=lg": { size: 24, text: "Longer" },
      xl: { color: "gray" },
    });
    expect(inPanelDetached(tree)).toEqual(inPanelOnCanvas(file, placed));
  });

  it("lays one property's variant over another's in the order the component around it has them", () => {
    const placed = instance({
      // The other way round from the component's.
      at: Object.fromEntries([
        ["tone=loud", { props: { title: "Loud" } }],
        ["tone=quiet", { props: { title: "Title" } }],
        ["size=lg", { props: { title: "Large" } }],
      ]),
    });
    const tree = detachInside(sized, placed);
    expect(inPanelDetached(tree)).toEqual(inPanelOnCanvas(sized, placed));
  });

  it("sets what draws as none in a variant where a field no longer holds", () => {
    const file: AppComponentFile = {
      ...componentOf({
        at: { "size=sm": { maxWidth: 200, opacity: 0.5, padding: 8 } },
        children: [
          {
            at: { "size=sm": { props: { icon: "plus" } } },
            component: "Button",
            from: "#app",
            id: "button",
            type: "instance",
          },
          {
            alt: "",
            at: { "size=sm": { maxWidth: 20 } },
            id: "logo",
            src: "logo.svg",
            tint: "red",
            type: "image",
          },
        ],
      }),
      properties: [
        { default: "sm", kind: "choice", members: ["sm", "lg"], name: "size" },
      ],
    };
    const tree = detachInside(
      file,
      instance({ at: { "size=lg": { props: { size: "lg" } } } })
    );
    expect(tree.at).toEqual({
      "size=lg": { maxWidth: "none", opacity: 1, padding: 0 },
    });
    expect(childrenOf(tree).map(({ at }) => at)).toEqual([
      { "size=lg": { props: { icon: null } } },
      { "size=lg": { maxWidth: "100%" } },
    ]);
  });

  it("leaves out a property set in a variant that one of the component around it sets in all", () => {
    const placed = instance({
      at: { "size=lg": { props: { title: "Longer" } } },
    });
    const within: AppComponentFile = {
      ...panel,
      properties: [
        ...panel.properties,
        {
          default: "Title",
          kind: "text",
          name: "heading",
          targets: [{ node: "i1", prop: "title" }],
        },
      ],
    };
    const [title] = childrenOf(detachInside(sized, placed, within));
    expect(title).toMatchObject({ text: "Title" });
    expect(title?.at).toEqual({ xl: { color: "gray" } });
  });

  it("writes only its place and look in a variant that sets no property, or the same value", () => {
    const own = {
      "size=lg": { opacity: 0.5, width: "fill" },
      "tone=loud": { padding: 8 },
    } as const;
    const plain = detachInside(sized, instance({ at: own }));
    expect(plain.at).toEqual({ lg: { fill: "white" }, ...own });
    const same = detachInside(
      sized,
      instance({
        at: {
          "size=lg": { ...own["size=lg"], props: { title: "Title" } },
          "tone=loud": { ...own["tone=loud"], props: { size: "sm" } },
        },
      })
    );
    expect(withoutIds(same)).toEqual(withoutIds(plain));
  });

  it("is sized against the parent the component around it draws in each variant", () => {
    const file: AppComponentFile = {
      ...sized,
      tree: {
        at: { "size=sm": { width: 200 } },
        children: [],
        id: "root",
        type: "row",
      },
    };
    const placed = instance({ at: { "size=lg": { props: { size: "lg" } } } });
    const detachIn = (at: object) =>
      detachInside(file, placed, panel, { at, type: "column" }).at;
    // Where a column stretches its children, one without a width fills it.
    expect(detachIn({})).toEqual({ "size=lg": { width: "fill" } });
    expect(detachIn({ "size=lg": { crossAlign: "center" } })).toEqual({
      "size=lg": { width: "hug" },
    });
  });

  it("keeps its width where a later variant or a breakpoint gives the parent its direction back", () => {
    const file = componentOf({ width: 200 });
    const placed = instance({
      at: {
        "size=lg": { props: { title: "Large" } },
        "tone=loud": { props: { title: "Loud" } },
      },
      width: "fill",
    });
    const detachIn = (at: object) =>
      detachInside(file, placed, panel, { at, type: "column" }).at;
    const row = { type: "row" };
    const column = { type: "column" };
    expect(detachIn({ "size=lg": row, "tone=loud": column })).toMatchObject({
      "size=lg": { width: "fill" },
      "tone=loud": { width: 200 },
    });
    expect(detachIn({ md: column, "size=lg": row })).toMatchObject({
      md: { width: 200 },
      "size=lg": { width: "fill" },
    });
  });
});

describe("the properties of the component around a detached instance", () => {
  const text = (id: string, fields: object = {}) => ({
    id,
    role: "paragraph",
    text: id,
    type: "text",
    ...fields,
  });

  /** A button in a card: a label, a picture, a badge shown or not, a tone, and an icon inside it. */
  const button: AppComponentFile = {
    name: "Button",
    origin: "app",
    properties: [
      {
        default: "Label",
        kind: "text",
        name: "label",
        targets: [{ node: "label" }],
      },
      {
        default: "plain.png",
        kind: "image",
        name: "picture",
        targets: [{ node: "picture" }],
      },
      {
        default: false,
        kind: "boolean",
        name: "isNew",
        targets: [{ node: "badge" }],
      },
      {
        default: "quiet",
        kind: "choice",
        members: ["quiet", "loud", "plain"],
        name: "tone",
        targets: [{ node: "icon", prop: "tone" }],
      },
      {
        default: "star",
        kind: "text",
        name: "glyph",
        targets: [{ node: "icon", prop: "glyph" }],
      },
      { default: "Tag", kind: "text", name: "tag", targets: [{ node: "tag" }] },
    ],
    slots: [{ default: true, name: "extra", node: "extra" }],
    tree: {
      at: { md: { gap: 12 }, "tone=loud": { fill: "red", padding: 8 } },
      children: [
        text("label", {
          at: { "tone=loud": { size: 20 }, "tone=plain": { size: 12 } },
          size: 14,
        }),
        { alt: "", id: "picture", src: "none.png", type: "image" },
        text("badge"),
        { component: "Icon", from: "#app", id: "icon", type: "instance" },
        { children: [], id: "extra", type: "row" },
        {
          component: "Badge",
          from: "@ultrapaint/system",
          id: "tag",
          type: "instance",
        },
      ],
      fill: "white",
      gap: 4,
      id: "root",
      padding: 4,
      type: "row",
    } as unknown as DesignNode,
    version: 1,
  };
  const icon: AppComponentFile = {
    name: "Icon",
    origin: "app",
    properties: [
      {
        default: "dot",
        kind: "text",
        name: "glyph",
        targets: [{ node: "glyph" }],
      },
      {
        default: "plain",
        kind: "choice",
        members: ["quiet", "loud", "plain"],
        name: "tone",
      },
    ],
    slots: [],
    tree: text("glyph", {
      at: { "tone=loud": { color: "white" }, "tone=quiet": { color: "gray" } },
    }) as unknown as DesignNode,
    version: 1,
  };

  /** A card with a button in it and these properties. */
  const cardWith = (
    properties: AppComponentFile["properties"],
    nested: object = {},
    slots: AppComponentFile["slots"] = []
  ): AppComponentFile => ({
    name: "Card",
    origin: "app",
    properties,
    slots,
    tree: {
      children: [
        text("heading"),
        {
          component: "Button",
          from: "#app",
          id: "button",
          type: "instance",
          ...nested,
        },
      ],
      id: "card",
      type: "column",
    } as unknown as DesignNode,
    version: 1,
  });

  const setting = (
    name: string,
    kind: "boolean" | "image" | "text",
    first: boolean | string,
    ...targets: readonly { readonly node: string; readonly prop?: string }[]
  ) => ({ default: first, kind, name, targets });
  const choosing = (
    name: string,
    members: readonly string[],
    prop: string
  ) => ({
    default: members[0] ?? "",
    kind: "choice" as const,
    members,
    name,
    targets: [{ node: "button", prop }],
  });

  /** The card's file after its button is detached: as the server does, it lets go of nodes gone. */
  const afterDetach = (card: AppComponentFile): AppComponentFile => {
    const [heading, placed, ...rest] = childrenOf(card.tree) as [
      DesignNode,
      InstanceNode,
      ...DesignNode[],
    ];
    const { moved, tree: detached } = detachedOf(
      button,
      placed,
      makeIdGenerator(),
      {
        breakpoints: DEFAULT_BREAKPOINTS,
        placeAt: (holding) =>
          parentPlaceHolding([card.tree, placed], SOURCES, holding),
        within: card,
      }
    );
    const tree = {
      ...card.tree,
      children: [heading, detached, ...rest],
    } as DesignNode;
    const file = withPartsMoved(card, moved ? [moved] : [], tree);
    return {
      ...file,
      properties: file.properties.map((property) => ({
        ...property,
        targets: property.targets?.filter(({ node }) => findNode(tree, node)),
      })),
      tree,
    };
  };

  /** What is drawn of a tree at a breakpoint, its components too: each layer's style and contents. */
  const drawnAt = (node: DesignNode, name: string | null): unknown[] => {
    const at = resolveAtBreakpoint(node, DEFAULT_BREAKPOINTS, name);
    const file =
      at.type === "instance"
        ? [button, icon].find((f) => f.name === at.component)
        : undefined;
    if (at.hidden === true) {
      return ["hidden"];
    }
    if (file) {
      return drawnAt(expandAppInstance(file, at as InstanceNode).tree, name);
    }
    return [
      nodeStyle(at, { ...makeStyleContext(null), ...FREE }),
      "text" in at ? at.text : undefined,
      "src" in at ? at.src : undefined,
      ...childrenOf(node).map((child) => drawnAt(child, name)),
    ];
  };

  /** A page's card with these values, as it is drawn at every breakpoint. */
  const onPage = (card: AppComponentFile, props: InstanceNode["props"]) =>
    LEVELS.map((name) =>
      drawnAt(
        expandAppInstance(card, {
          component: "Card",
          from: "#app",
          id: "mine",
          props,
          type: "instance",
        }).tree,
        name
      )
    );

  /** A card with its button detached, and each card with these values, drawn before and now. */
  const detachedIn = (
    card: AppComponentFile,
    values: readonly NonNullable<InstanceNode["props"]>[]
  ) => {
    const after = afterDetach(card);
    const all = [{}, ...values];
    return {
      after,
      before: all.map((props) => onPage(card, props)),
      now: all.map((props) => onPage(after, props)),
    };
  };

  const targetsOf = (card: AppComponentFile, name: string) =>
    card.properties.find((p) => p.name === name)?.targets;
  const layersOf = (card: AppComponentFile) =>
    childrenOf(childrenOf(card.tree)[1] as DesignNode);

  it("goes on giving every card its own text, over the one the button had", () => {
    const { after, before, now } = detachedIn(
      cardWith(
        [setting("action", "text", "Open", { node: "button", prop: "label" })],
        { props: { label: "Own words" } }
      ),
      [{ action: "Book a table" }, { action: "" }]
    );
    expect(now).toEqual(before);
    const [label] = layersOf(after);
    expect(label).toMatchObject({ text: "Open" });
    expect(targetsOf(after, "action")).toEqual([{ node: label?.id }]);
  });

  it("goes on setting its other layers, in the order it had them", () => {
    const { after, before, now } = detachedIn(
      cardWith([
        setting(
          "action",
          "text",
          "Open",
          { node: "button", prop: "label" },
          { node: "heading" }
        ),
      ]),
      [{ action: "Book" }]
    );
    expect(now).toEqual(before);
    expect(targetsOf(after, "action")).toEqual([
      { node: layersOf(after)[0]?.id },
      { node: "heading" },
    ]);
  });

  it("goes on showing a layer and hiding the button", () => {
    const { before, now } = detachedIn(
      cardWith([
        setting("marked", "boolean", true, { node: "button", prop: "isNew" }),
        setting("button shown", "boolean", true, { node: "button" }),
      ]),
      [
        { marked: false },
        { "button shown": false },
        { "button shown": false, marked: false },
      ]
    );
    expect(now).toEqual(before);
  });

  it("goes on giving a picture, as one: the editor makes it a text", () => {
    const { after, before, now } = detachedIn(
      cardWith([
        setting("photo", "text", "a.png", { node: "button", prop: "picture" }),
      ]),
      [{ photo: "b.png" }]
    );
    expect(now).toEqual(before);
    expect(after.properties.find((p) => p.name === "photo")?.kind).toBe(
      "image"
    );
  });

  it("leaves alone a picture of the card that the text made from the button's set nothing in", () => {
    const card = cardWith([
      setting(
        "photo",
        "text",
        "a.png",
        { node: "button", prop: "picture" },
        { node: "hero" }
      ),
    ]);
    const hero = { alt: "", id: "hero", src: "hero.png", type: "image" };
    const { after, before, now } = detachedIn(
      {
        ...card,
        tree: {
          ...card.tree,
          children: [...childrenOf(card.tree), hero],
        } as DesignNode,
      },
      [{ photo: "b.png" }]
    );
    expect(now).toEqual(before);
    expect(targetsOf(after, "photo")).toEqual([
      { node: layersOf(after)[1]?.id },
    ]);
  });

  it("makes a choice of the button's look one of the card's variants", () => {
    const { after, before, now } = detachedIn(
      cardWith([choosing("emphasis", ["quiet", "loud", "plain"], "tone")], {
        at: { "emphasis=loud": { props: { label: "Loud" } } },
        props: { tone: "plain" },
      }),
      [{ emphasis: "loud" }, { emphasis: "plain" }]
    );
    expect(now).toEqual(before);
    expect(childrenOf(after.tree)[1]?.at).toEqual({
      "emphasis=loud": { fill: "red", padding: 8 },
      md: { gap: 12 },
    });
  });

  it("goes on setting a component nested deeper, which stays an instance", () => {
    const { after, before, now } = detachedIn(
      cardWith([
        choosing("emphasis", ["quiet", "loud"], "tone"),
        setting("glyph", "text", "sun", { node: "button", prop: "glyph" }),
      ]),
      [{ emphasis: "loud" }, { emphasis: "loud", glyph: "moon" }]
    );
    expect(now).toEqual(before);
    const [, , , inner] = layersOf(after);
    expect(inner).toMatchObject({
      props: { glyph: "sun", tone: "quiet" },
      type: "instance",
    });
    expect(inner).not.toHaveProperty("at");
    expect(targetsOf(after, "glyph")).toEqual([
      { node: inner?.id, prop: "glyph" },
    ]);
    expect(targetsOf(after, "emphasis")).toEqual([
      { node: inner?.id, prop: "tone" },
    ]);
  });

  it("goes on setting the words of a system component nested deeper", () => {
    const { after, before, now } = detachedIn(
      cardWith(
        [setting("tagged", "text", "New", { node: "button", prop: "tag" })],
        { at: { lg: { props: { tag: "Wide" } } } }
      ),
      [{ tagged: "Sold out" }]
    );
    expect(now).toEqual(before);
    const tag = layersOf(after).at(-1);
    expect(tag).toMatchObject({
      at: { lg: { text: "Wide" } },
      text: "New",
      type: "instance",
    });
    expect(targetsOf(after, "tagged")).toEqual([{ node: tag?.id }]);
  });

  it("keeps a breakpoint's value over every card's own, though it is the default", () => {
    const { after, before, now } = detachedIn(
      cardWith(
        [
          setting("action", "text", "Open", { node: "button", prop: "label" }),
          setting("marked", "boolean", false, {
            node: "button",
            prop: "isNew",
          }),
          choosing("emphasis", ["quiet", "loud"], "tone"),
        ],
        {
          at: {
            lg: { props: { isNew: null } },
            md: { props: { label: "Open", tone: "quiet" } },
            xl: { props: { label: null } },
          },
        }
      ),
      [
        { action: "Book" },
        { action: "Book", emphasis: "loud", marked: true },
        { emphasis: "loud" },
      ]
    );
    expect(now).toEqual(before);
    expect(layersOf(after)[0]?.at).toMatchObject({
      md: { text: "Open" },
      xl: { text: "Label" },
    });
  });

  it("draws the last of two properties that set the button alike, and lets go of the other", () => {
    const { after, before, now } = detachedIn(
      cardWith([
        setting("first", "text", "One", { node: "button", prop: "label" }),
        setting("last", "text", "Two", { node: "button", prop: "label" }),
      ]),
      [{ first: "Mine" }, { last: "Mine" }]
    );
    expect(now).toEqual(before);
    expect(targetsOf(after, "first")).toEqual([]);
    expect(targetsOf(after, "last")).toEqual([
      { node: layersOf(after)[0]?.id },
    ]);
  });

  it("lets go of a property that what the button changes of its layer wins over", () => {
    const { after, before, now } = detachedIn(
      cardWith(
        [setting("action", "text", "Open", { node: "button", prop: "label" })],
        { overrides: { label: { text: "Always" } } }
      ),
      [{ action: "Book" }]
    );
    expect(now).toEqual(before);
    expect(layersOf(after)[0]).toMatchObject({ text: "Always" });
    expect(targetsOf(after, "action")).toEqual([]);
  });

  it("keeps the slot the button was, as the one in its layers", () => {
    const card = cardWith([], { children: [text("inside")] }, [
      { name: "action", node: "button" },
    ]);
    const after = afterDetach(card);
    expect(after.slots).toEqual([
      { name: "action", node: layersOf(after)[4]?.id },
    ]);
  });
});
