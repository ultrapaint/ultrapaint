// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from "vitest";
import { layersIn } from "./layers.ts";
import { NODE_ATTRIBUTE } from "./preview.ts";

afterEach(() => document.body.replaceChildren());

type Place = readonly [x: number, y: number, width: number, height: number];

/** An element at the box a browser would give it, a node's when `id` says so. */
const box = (
  id: string | null,
  [x, y, width, height]: Place,
  css = "",
  ...children: Element[]
) => {
  const el = document.createElement("div");
  if (id !== null) {
    el.setAttribute(NODE_ATTRIBUTE, id);
  }
  el.style.cssText = css;
  el.getBoundingClientRect = () => new DOMRect(x, y, width, height);
  el.append(...children);
  return el;
};

/** The layers of a picture of `page`, 400 × 300, whole and at its own pixels unless told. */
const read = (
  page: Element,
  { crop = [0, 0, 400, 300] as Place, ratio = 1, zoom = 1 } = {}
) => {
  document.body.append(page);
  const [x, y, width, height] = crop;
  return layersIn(page, { crop: { height, width, x, y }, ratio, zoom });
};
const PAGE: Place = [0, 0, 400, 300];
const idsOf = ({ layers }: ReturnType<typeof read>) =>
  layers.map(({ id }) => id);
const boxOf = ({ layers }: ReturnType<typeof read>, id: string) =>
  layers.find((layer) => layer.id === id)?.box;

describe("the layers of a picture", () => {
  it("are every drawn node, a node before what is inside it, by where it is in the picture", () => {
    const button = box("button", [20, 30, 96, 36]);
    const page = box(
      "page",
      PAGE,
      "",
      box("row", [10, 20, 200, 60], "", button)
    );
    expect(read(page)).toEqual({
      height: 300,
      layers: [
        {
          box: { height: 300, width: 400, x: 0, y: 0 },
          id: "page",
          size: { height: 300, width: 400 },
        },
        {
          box: { height: 60, width: 200, x: 10, y: 20 },
          id: "row",
          size: { height: 60, width: 200 },
        },
        {
          box: { height: 36, width: 96, x: 20, y: 30 },
          id: "button",
          size: { height: 36, width: 96 },
        },
      ],
      width: 400,
    });
  });

  it("are in the picture's own pixels, whatever its scale and the canvas's zoom, and sized in the page's", () => {
    // The page is at half the zoom on the screen, away from its corner, and drawn at 2×.
    const button = box("button", [110, 65, 48, 18]);
    const page = box("page", [100, 50, 200, 150], "", button);
    const read2x = read(page, { crop: [0, 0, 800, 600], ratio: 2, zoom: 0.5 });
    expect(boxOf(read2x, "button")).toEqual({
      height: 72,
      width: 192,
      x: 40,
      y: 60,
    });
    expect(read2x.layers.at(-1)?.size).toEqual({ height: 36, width: 96 });
  });

  it("are counted from a crop's corner, and only as far as the crop shows them", () => {
    const page = box(
      "page",
      PAGE,
      "",
      box("title", [0, 0, 400, 20]),
      box("row", [10, 40, 200, 60], "", box("button", [20, 50, 96, 36]))
    );
    const crop = read(page, { crop: [20, 80, 400, 120], ratio: 2 });
    expect(idsOf(crop)).toEqual(["page", "row", "button"]);
    expect(boxOf(crop, "page")).toEqual({
      height: 120,
      width: 400,
      x: 0,
      y: 0,
    });
    expect(boxOf(crop, "button")).toEqual({
      height: 72,
      width: 192,
      x: 20,
      y: 20,
    });
  });

  it("stop where what holds them cuts them off, and are left out past it", () => {
    const list = box(
      "list",
      [0, 0, 100, 50],
      "overflow-x: hidden; overflow-y: hidden; border: 1px solid",
      box("first", [1, 1, 98, 30]),
      box("second", [1, 31, 98, 30]),
      box("third", [1, 61, 98, 30])
    );
    const layers = read(box("page", PAGE, "", list));
    expect(idsOf(layers)).toEqual(["page", "list", "first", "second"]);
    // Inside the list's border.
    expect(boxOf(layers, "second")).toEqual({
      height: 18,
      width: 98,
      x: 1,
      y: 31,
    });
    expect(layers.layers.at(-1)?.size).toEqual({ height: 30, width: 98 });
  });

  it("are not cut off by an element that does not place them", () => {
    const menu = box("menu", [10, 40, 80, 200], "position: absolute");
    const card = box(
      "card",
      [0, 0, 100, 50],
      "overflow-x: hidden; overflow-y: hidden",
      menu
    );
    expect(boxOf(read(box("page", PAGE, "", card)), "menu")?.height).toBe(200);
  });

  it("are cut off by the frame, a popup drawn over its edge included", () => {
    const popup = box("menu", [350, 250, 100, 100], "position: absolute");
    const page = box("page", PAGE, "position: relative", popup);
    expect(boxOf(read(page), "menu")).toEqual({
      height: 50,
      width: 50,
      x: 350,
      y: 250,
    });
  });

  it("are in the order they are painted: a popup over what comes after it in the page", () => {
    const select = box(
      "select",
      [0, 0, 100, 30],
      "",
      box("select", [0, 30, 100, 90], "position: absolute; z-index: 50")
    );
    const page = box(
      "page",
      PAGE,
      "",
      select,
      box("below", [0, 30, 400, 100], "", box("text", [0, 30, 50, 20]))
    );
    expect(idsOf(read(page))).toEqual([
      "page",
      "select",
      "below",
      "text",
      "select",
    ]);
  });

  it("keep what a stacking context holds together, whatever the levels inside it", () => {
    const low = box(
      "low",
      [0, 0, 100, 100],
      "position: relative; z-index: 1",
      box("deep", [0, 0, 50, 50], "position: absolute; z-index: 99")
    );
    const high = box("high", [0, 0, 80, 80], "position: relative; z-index: 2");
    const behind = box("behind", PAGE, "position: absolute; z-index: -1");
    expect(
      idsOf(read(box("page", PAGE, "isolation: isolate", high, low, behind)))
    ).toEqual(["page", "behind", "low", "deep", "high"]);
  });

  it("leave out what is not seen, and keep what is seen inside a hidden one", () => {
    const page = box(
      "page",
      PAGE,
      "",
      box("gone", [0, 0, 50, 50], "display: none", box("inGone", [0, 0, 9, 9])),
      box("clear", [0, 0, 50, 50], "opacity: 0", box("inClear", [0, 0, 9, 9])),
      box(
        "hidden",
        [0, 0, 50, 50],
        "visibility: hidden",
        box("shown", [0, 0, 9, 9], "visibility: visible")
      ),
      box("empty", [0, 0, 50, 0])
    );
    expect(idsOf(read(page))).toEqual(["page", "shown"]);
  });

  it("take a node with no box of its own by what it holds", () => {
    const wrapped = box(null, [10, 10, 60, 20]);
    const page = box(
      "page",
      PAGE,
      "",
      box("instance", [0, 0, 0, 0], "display: contents", wrapped)
    );
    expect(boxOf(read(page), "instance")).toEqual({
      height: 20,
      width: 60,
      x: 10,
      y: 10,
    });
  });
});
