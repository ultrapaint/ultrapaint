import type { AppComponentFile } from "@ultrapaint/contracts/components";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { layerPath } from "./instance-layers.ts";
import {
  type PlaceSources,
  parentPlaceHolding,
  parentPlaceOf,
} from "./parent-place.ts";
import { canvasRoot } from "./tree.ts";

const sources = (files: readonly AppComponentFile[] = []): PlaceSources => ({
  breakpoints: [
    { min: 640, name: "sm" },
    { min: 768, name: "md" },
    { min: 1024, name: "lg" },
  ],
  catalogue: [
    {
      category: "Overlay",
      importFrom: "@ultrapaint/system",
      name: "Dialog",
      props: [],
      slots: [
        { holds: "nodes", label: "Footer", layout: "row", name: "footer" },
      ],
      variants: {},
    },
  ],
  fileOf: (name) => files.find((f) => f.name === name),
});

const dot = (fields: object = {}) =>
  ({
    id: "dot",
    role: "paragraph",
    text: "",
    type: "text",
    ...fields,
  }) as DesignNode;

const box = (id: string, fields: object, ...children: DesignNode[]) =>
  ({ children, id, type: "column", ...fields }) as DesignNode;

/** Where the node `id` of a tree sits. */
const placeIn = (
  root: DesignNode,
  id = "dot",
  files: readonly AppComponentFile[] = []
) => {
  const from = sources(files);
  return parentPlaceOf(layerPath(root, id, from.fileOf) ?? [], from);
};

describe("parentPlaceOf", () => {
  it("places a group's child, and lays out a node on the canvas's top level free, though the canvas holds its nodes in a group (ADR 0009)", () => {
    const placed = dot({ x: 10, y: 20 });
    expect(placeIn(box("g", { type: "group" }, placed))).toEqual({
      parent: "group",
    });
    expect(placeIn(canvasRoot([placed]))).toEqual({ parent: "free" });
    expect(placeIn(placed)).toEqual({ parent: "free" });
    expect(parentPlaceOf([], sources())).toEqual({ parent: "free" });
  });

  it("says how the parent aligns, and has a height of its own through what holds it", () => {
    const filling = { crossAlign: "center", height: "fill" };
    const column = box(
      "column",
      filling,
      box("row", { ...filling, type: "row" }, dot())
    );
    const page = box("page", { height: "fill", type: "page" }, column);
    expect(placeIn(page)).toEqual({
      across: "center",
      hugs: true,
      parent: "row",
      tall: true,
    });
    expect(placeIn(column)).toEqual({
      across: "center",
      hugs: true,
      parent: "row",
    });
  });

  it("has no height of its own in a row where a margin takes the free room", () => {
    const row = (margin: object) =>
      box(
        "outer",
        { height: 400, type: "row" },
        box("row", { crossAlign: "center", margin, type: "row" }, dot())
      );
    expect(placeIn(row({ left: "auto" }))).toMatchObject({ tall: true });
    expect(placeIn(row({ top: "auto" }))).not.toHaveProperty("tall");
  });

  it.each([
    ["says it hugs", { width: "hug" }, {}, true],
    ["starts in its column", {}, { crossAlign: "start" }, true],
    ["is in another row", {}, { type: "row" }, true],
    ["has a margin that takes the free room", { margin: "0 auto" }, {}, true],
    ["is stretched", {}, {}, undefined],
    ["fills", { width: "fill" }, { crossAlign: "start" }, undefined],
    ["has a minimum", { minWidth: 500, width: "hug" }, {}, undefined],
    ["has a maximum", { maxWidth: 240, width: "hug" }, {}, undefined],
    [
      "has limits set to none",
      { maxWidth: "none", minWidth: "auto", width: "hug" },
      {},
      true,
    ],
  ])(
    "tells whether a row's width follows its content: one that %s",
    (_, fields, outer, hugs) => {
      const row = box("row", { type: "row", ...fields }, dot());
      expect(placeIn(box("outer", outer, row)).hugs).toBe(hugs);
    }
  );

  it("starts over in the slot an instance's child fills", () => {
    const dialog = {
      children: [dot({ slot: "footer" })],
      component: "Dialog",
      from: "@ultrapaint/system",
      id: "d",
      type: "instance",
    } as DesignNode;
    expect(placeIn(dialog)).toEqual({ parent: "row" });
  });

  it("changes at the breakpoints where a parent does, and only there", () => {
    const column = box(
      "column",
      {
        at: {
          lg: { gap: 8 },
          md: { crossAlign: "stretch" },
          sm: { gap: 4 },
        },
        crossAlign: "center",
      },
      dot()
    );
    expect(placeIn(column)).toEqual({
      across: "center",
      at: { md: { across: "stretch", parent: "column" } },
      parent: "column",
    });
  });
});

describe("the place of a node in an app component's instance (ADR 0015)", () => {
  const board: AppComponentFile = {
    name: "Board",
    origin: "app",
    properties: [],
    slots: [{ default: true, name: "lanes", node: "lanes" }],
    tree: box(
      "root",
      { type: "row" },
      box("lanes", { crossAlign: "center", type: "row", wrap: true })
    ),
    version: 1,
  };
  const instance = (fields: object = {}) =>
    ({
      children: [dot()],
      component: "Board",
      from: "#app",
      id: "b",
      type: "instance",
      ...fields,
    }) as DesignNode;

  it("is read where several keys hold at once, the later laid over the earlier", () => {
    const path = [
      box("root", {
        at: {
          md: { type: "column" },
          "size=lg": { type: "row" },
          "tone=loud": { crossAlign: "center" },
        },
      }),
      dot(),
    ];
    const held = (...keys: string[]) =>
      parentPlaceHolding(path, sources(), keys);
    expect(held()).toEqual({ parent: "column" });
    expect(held("size=lg")).toEqual({ parent: "row" });
    expect(held("size=lg", "tone=loud")).toEqual({
      across: "center",
      parent: "row",
    });
    expect(held("size=lg", "md")).toEqual({ parent: "column" });
  });

  it("is its slot's as the instance draws it: its height, its wrap and what the instance overrides", () => {
    expect(placeIn(instance(), "dot", [board])).toEqual({
      across: "center",
      hugs: true,
      parent: "row",
      tall: true,
      wraps: true,
    });
    const overrides = {
      lanes: {
        at: { md: { crossAlign: "stretch" } },
        crossAlign: "end",
        wrap: false,
      },
    };
    expect(placeIn(instance({ overrides }), "dot", [board])).toEqual({
      across: "end",
      at: {
        md: { across: "stretch", hugs: true, parent: "row", tall: true },
      },
      hugs: true,
      parent: "row",
      tall: true,
    });
  });

  it("is a layer's own parent's, in an instance inside an instance too", () => {
    const wall: AppComponentFile = {
      ...board,
      name: "Wall",
      slots: [],
      tree: box("wall", { crossAlign: "end" }, instance({ children: [] })),
    };
    const page = box(
      "page",
      { type: "page" },
      instance({ children: [], component: "Wall", id: "w" })
    );
    expect(placeIn(page, "w/b", [board, wall])).toEqual({
      across: "end",
      parent: "column",
    });
    expect(placeIn(page, "w/b/lanes", [board, wall])).toEqual({
      hugs: true,
      parent: "row",
    });
  });

  it("is what the member drawn at each breakpoint says, for a layer and for what a slot of it holds", () => {
    const toned: AppComponentFile = {
      ...board,
      name: "Toned",
      properties: [
        {
          default: "plain",
          kind: "choice",
          members: ["plain", "loud"],
          name: "tone",
        },
      ],
      tree: box(
        "root",
        { type: "row" },
        box(
          "lanes",
          { at: { "tone=loud": { crossAlign: "end" } }, crossAlign: "start" },
          dot({ id: "layer" })
        )
      ),
    };
    const toneAt = {
      at: { md: { props: { tone: "loud" } } },
      component: "Toned",
      props: { tone: "plain" },
    };
    const place = {
      across: "start",
      at: { md: { across: "end", parent: "column", tall: true } },
      parent: "column",
      tall: true,
    };
    expect(placeIn(instance(toneAt), "dot", [toned])).toMatchObject(place);
    const own = instance({ ...toneAt, children: [] });
    expect(placeIn(own, "b/layer", [toned])).toMatchObject(place);
  });

  it("is by the instance's size over the component's own at a breakpoint", () => {
    const sized: AppComponentFile = {
      ...board,
      tree: box("lanes", { at: { md: { height: "hug" } }, type: "row" }),
    };
    expect(placeIn(instance({ height: 300 }), "dot", [sized])).toEqual({
      parent: "row",
      tall: true,
    });
  });

  it("is its slot's in a component that holds itself, which draws nothing inside", () => {
    const loop: AppComponentFile = {
      ...board,
      name: "Loop",
      tree: box(
        "root",
        {},
        instance({
          children: [box("lanes", { crossAlign: "center" })],
          component: "Loop",
          id: "again",
        })
      ),
    };
    expect(
      placeIn(instance({ component: "Loop" }), "dot", [loop])
    ).toMatchObject({ across: "center", parent: "column" });
  });
});
