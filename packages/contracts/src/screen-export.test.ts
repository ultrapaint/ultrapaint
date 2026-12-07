import { describe, expect, it } from "vitest";
import type { FrameLayout, Page } from "./pages.ts";
import { screensOf } from "./screen-export.ts";

const page = (path: string): Page => ({
  canvas: "flow",
  file: `designs/flow/${path}`,
  id: `flow/${path}`,
  name: path,
  path,
});

const frame = (
  x: number,
  y: number,
  more: Partial<FrameLayout> = {}
): FrameLayout => ({
  height: 900,
  preset: "desktop",
  width: 1440,
  x,
  y,
  ...more,
});

const files = (screens: ReturnType<typeof screensOf>) =>
  screens.map((s) => s.file);

describe("screensOf", () => {
  it("numbers the pages in the canvas's reading order, rows top to bottom and each left to right, named after their files", () => {
    // Listed in another order than they read: the second row first, and right to left.
    const pages = [
      page("receipt.page.json"),
      page("pay.page.json"),
      page("basket.page.json"),
      page("settings/billing.page.json"),
    ];
    const saved = {
      "basket.page.json": frame(0, 40),
      "pay.page.json": frame(1520, 0, { height: 2000 }),
      "receipt.page.json": frame(0, 2100),
      "settings/billing.page.json": frame(1520, 2100),
    };
    expect(files(screensOf(pages, saved))).toEqual([
      "01-basket@1440.png",
      "02-pay@1440.png",
      "03-receipt@1440.png",
      "04-settings-billing@1440.png",
    ]);
  });

  it("leaves out a view in a theme of its own, the page in another theme (ADR 0011)", () => {
    const saved = {
      "home.page.json": frame(0, 0, {
        views: [
          {
            height: 844,
            id: "w390-dark",
            theme: "dark",
            width: 390,
            x: 1520,
            y: 0,
          },
        ],
      }),
    };
    expect(files(screensOf([page("home.page.json")], saved))).toEqual([
      "01-home@1440.png",
    ]);
  });

  it("takes a page at its frame's width and at each of its views' widths, each at its own height", () => {
    const saved = {
      "home.page.json": frame(0, 0, {
        views: [
          { height: 844, id: "w390", width: 390, x: 1520, y: 0 },
          { height: 1194, id: "w834", width: 834, x: 1990, y: 0 },
          // A second view at a width already taken adds no file of the same name.
          { height: 700, id: "w390-2", width: 390, x: 2900, y: 0 },
        ],
      }),
    };
    expect(
      screensOf([page("home.page.json")], saved).map(
        ({ file, height, width }) => ({ file, height, width })
      )
    ).toEqual([
      { file: "01-home@1440.png", height: 900, width: 1440 },
      { file: "01-home@390.png", height: 844, width: 390 },
      { file: "01-home@834.png", height: 1194, width: 834 },
    ]);
  });

  it("takes a page at the width given as tall as its view of that width, else as its frame", () => {
    const saved = {
      "home.page.json": frame(0, 0, {
        views: [{ height: 844, id: "w390", width: 390, x: 1520, y: 0 }],
      }),
    };
    const at = (width: number) =>
      screensOf([page("home.page.json")], saved, { width }).map(
        (s) => s.height
      );
    expect(at(390)).toEqual([844]);
    expect(at(800)).toEqual([900]);
  });

  it("takes only the pages picked, numbered among themselves, and at one width when given", () => {
    const pages = ["a", "b", "c"].map((n) => page(`${n}.page.json`));
    const saved = {
      "a.page.json": frame(0, 0),
      "b.page.json": frame(1520, 0),
      "c.page.json": frame(3040, 0),
    };
    expect(
      files(
        screensOf(pages, saved, {
          pages: ["flow/c.page.json", "flow/a.page.json"],
          width: 390,
        })
      )
    ).toEqual(["01-a@390.png", "02-c@390.png"]);
  });

  it("places a page the layout does not, and a state's page, where the editor draws them", () => {
    const pages = [page("orders.page.json"), page("orders@empty.page.json")];
    expect(
      files(screensOf(pages, { "orders.page.json": frame(0, 0) }))
    ).toEqual(["01-orders@1440.png", "02-orders-empty@1440.png"]);
  });
});
