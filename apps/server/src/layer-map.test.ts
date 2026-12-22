/**
 * A picture's layer map (ADR 0008): what is at a point of it, what each layer is said to be, and
 * the map written into a PNG and read back.
 */
import { assert, describe, it } from "@effect/vitest";
import { APP_FROM } from "@ultrapaint/contracts/component-names";
import type { ComponentFile } from "@ultrapaint/contracts/components";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { LayerBox } from "@ultrapaint/contracts/screenshots";
import {
  type DesignDrawn,
  LAYERS_CHUNK,
  layerMapIn,
  layerMapOf,
  layerMapText,
  layersAt,
  outside,
  pointOf,
  saidAt,
  saidOf,
} from "./layer-map.ts";
import { readPngText, withPngText } from "./png-text.ts";
import { TINY_PNG } from "./testing/pictures.ts";

const box = (
  id: string,
  [x, y, width, height]: readonly [number, number, number, number]
): LayerBox => ({
  box: { height, width, x, y },
  id,
  size: { height, width },
});

const page = (
  children: readonly DesignNode[],
  more: Partial<DesignNode> = {}
): DesignNode =>
  ({ children, id: "page", type: "page", ...more }) as DesignNode;

/** The map of a 200×100 picture of `root`, its layers drawn where `layers` says, back to front. */
const mapOf = (
  root: DesignNode,
  layers: readonly LayerBox[],
  from: Partial<DesignDrawn> = {}
) =>
  layerMapOf(
    {
      height: 100,
      layers: [box("page", [0, 0, 200, 100]), ...layers],
      width: 200,
    },
    {
      components: [],
      defaults: undefined,
      designSystem: null,
      of: "/orders at 200px wide",
      root,
      width: 200,
      ...from,
    }
  );

const idsAt = (map: ReturnType<typeof mapOf>, x: number, y: number) => {
  const { covered, front } = layersAt(map, { x, y });
  return {
    covered: covered.map(({ id }) => id),
    front: front.map(({ id }) => id),
  };
};

const save: DesignNode = {
  component: "Button",
  from: "@ultrapaint/system",
  id: "save",
  props: { variant: "default" },
  text: "Save",
  type: "instance",
};

describe("the layers at a point", () => {
  const bar: DesignNode = { children: [save], id: "bar", type: "row" };

  it("are the deepest first, then each layer it is in", () => {
    const map = mapOf(page([bar]), [
      box("bar", [0, 0, 200, 40]),
      box("save", [10, 10, 60, 20]),
    ]);
    assert.deepStrictEqual(idsAt(map, 20, 15), {
      covered: [],
      front: ["save", "bar", "page"],
    });
  });

  it("are the page alone on empty space", () => {
    const map = mapOf(page([bar]), [box("bar", [0, 0, 200, 40])]);
    assert.deepStrictEqual(idsAt(map, 20, 80), {
      covered: [],
      front: ["page"],
    });
  });

  it("take the left and top edges of a box, not its right and bottom ones", () => {
    const map = mapOf(page([bar]), [box("bar", [10, 10, 20, 20])]);
    assert.deepStrictEqual(idsAt(map, 10, 10).front, ["bar", "page"]);
    assert.deepStrictEqual(idsAt(map, 30, 10).front, ["page"]);
    assert.deepStrictEqual(idsAt(map, 10, 30).front, ["page"]);
  });

  it("start with the one painted last where two overlap, the other told apart as covered", () => {
    const note = (id: string): DesignNode => ({
      id,
      role: "paragraph",
      text: id,
      type: "text",
    });
    const map = mapOf(page([note("under"), note("over")]), [
      box("under", [0, 0, 50, 50]),
      box("over", [20, 20, 50, 50]),
    ]);
    assert.deepStrictEqual(idsAt(map, 30, 30), {
      covered: ["under"],
      front: ["over", "page"],
    });
    assert.include(saidAt(map, { x: 30, y: 30 }), "Covered there");
  });

  it("name a layer drawn twice there once, and keep the way out through one drawn elsewhere", () => {
    // A menu open over the page: its popup is the instance's too, and hangs out of its row.
    const map = mapOf(page([bar]), [
      box("bar", [0, 0, 200, 40]),
      box("save", [10, 10, 60, 20]),
      box("save", [10, 30, 100, 60]),
    ]);
    assert.deepStrictEqual(idsAt(map, 20, 60).front, ["save", "page"]);
    assert.deepStrictEqual(idsAt(map, 20, 30), {
      covered: [],
      front: ["save", "bar", "page"],
    });
  });

  it("say a few of many covered, and how many more there are", () => {
    const many = Array.from({ length: 9 }, (_, i) => `n${i}`);
    const map = mapOf(
      page(many.map((id) => ({ children: [], id, type: "group" }))),
      many.map((id) => box(id, [0, 0, 50, 50]))
    );
    const text = saidAt(map, { x: 5, y: 5 });
    assert.include(text, "and 2 more");
    assert.isBelow(text.length, 1200);
  });
});

describe("what is said of a layer", () => {
  /** The line of a layer of a page that holds it. */
  const lineOf = (
    node: DesignNode,
    id = node.id,
    from: Partial<DesignDrawn> = {}
  ) => saidOf(mapOf(page([node]), [box(id, [10, 20, 60, 30])], from), id) ?? "";

  it("is a system component's props, and the fill, radius and text its look gives that variant", () => {
    const line = lineOf(save);
    assert.include(line, 'save Button "Save", instance of Button, 60×30');
    assert.include(line, "variant=default");
    assert.include(line, "fill $color-primary; radius $radius-md; text ");
    assert.include(line, " $color-primary-foreground");
    assert.include(line, "in the picture: 60×30 at 10,20");
  });

  it("is an instance's own fill over its component's", () => {
    assert.include(
      lineOf({ ...save, fill: "$color-accent" } as DesignNode),
      "fill $color-accent"
    );
  });

  it("is a text's style by name", () => {
    assert.include(
      lineOf({
        color: "$color-muted-foreground",
        id: "t",
        level: 2,
        role: "heading",
        text: "Orders",
        textStyle: "Heading md",
        type: "text",
      }),
      "t Orders, heading 2, 60×30: text style Heading md; set in $color-muted-foreground"
    );
  });

  it("is as the design has it at the width drawn", () => {
    const card: DesignNode = {
      at: { md: { fill: "$color-card" } },
      children: [],
      fill: "$color-muted",
      id: "card",
      type: "group",
    };
    assert.include(lineOf(card), "fill $color-muted");
    assert.include(lineOf(card, "card", { width: 800 }), "fill $color-card");
  });

  it("is a page's canvas's defaults where it sets none", () => {
    const map = mapOf(page([]), [], {
      defaults: { color: "$color-foreground", fill: "$color-background" },
    });
    const line = saidOf(map, "page") ?? "";
    assert.include(line, "fill $color-background");
    assert.include(line, "text $color-foreground");
  });

  it("is, inside an app component's instance, its component's layers as the instance draws them", () => {
    const shell: ComponentFile = {
      name: "Shell",
      origin: "app",
      properties: [
        {
          default: "Title",
          kind: "text",
          name: "title",
          targets: [{ node: "label" }],
        },
      ],
      slots: [{ default: true, name: "body", node: "main" }],
      tree: {
        children: [
          { id: "label", role: "paragraph", text: "Title", type: "text" },
          { children: [], id: "main", type: "column" },
        ],
        fill: "$color-sidebar",
        id: "root",
        type: "row",
      },
      version: 1,
    };
    const map = mapOf(
      page([
        {
          children: [save],
          component: "Shell",
          from: APP_FROM,
          id: "shell",
          props: { title: "Orders" },
          type: "instance",
        },
      ]),
      [
        box("shell", [0, 0, 200, 100]),
        box("shell/label", [0, 0, 60, 20]),
        box("shell/main", [60, 0, 140, 100]),
        box("save", [70, 10, 60, 20]),
      ],
      { components: [shell] }
    );
    assert.deepStrictEqual(idsAt(map, 80, 15).front, [
      "save",
      "shell/main",
      "shell",
      "page",
    ]);
    assert.include(saidOf(map, "shell") ?? "", "fill $color-sidebar");
    assert.include(saidOf(map, "shell/label") ?? "", "label Orders,");
  });

  it("is nothing of a layer the picture does not show", () => {
    assert.isNull(saidOf(mapOf(page([save]), []), "save"));
  });
});

describe("a point of a picture", () => {
  it("is two numbers and a comma between them", () => {
    assert.deepStrictEqual(pointOf("120,40"), { x: 120, y: 40 });
    assert.deepStrictEqual(pointOf(" 12.5 , 4 "), { x: 12.5, y: 4 });
    assert.isNull(pointOf("120"));
    assert.isNull(pointOf("a,b"));
  });

  it("outside it is refused with the picture's size, its right and bottom edges too", () => {
    const size = { height: 100, width: 200 };
    assert.isNull(outside(size, { x: 199, y: 99 }));
    assert.include(outside(size, { x: 200, y: 10 }) ?? "", "200×100");
    assert.include(outside(size, { x: 10, y: -1 }) ?? "", "200×100");
  });
});

describe("a layer map in a PNG", () => {
  const map = mapOf(page([save]), [box("save", [10, 10, 60, 20])]);

  it("is read back as it was written, the picture unchanged and beside its other texts", () => {
    const png = new Uint8Array(Buffer.from(TINY_PNG, "base64"));
    const keyed = withPngText(png, "ultrapaint", "key");
    const written = withPngText(keyed, LAYERS_CHUNK, layerMapText(map));
    assert.deepStrictEqual(
      layerMapIn(readPngText(written, LAYERS_CHUNK) ?? ""),
      map
    );
    assert.strictEqual(readPngText(written, "ultrapaint"), "key");
  });

  it("is null for a text that is no map", () => {
    assert.isNull(layerMapIn("not a map"));
    assert.isNull(layerMapIn(""));
  });
});
