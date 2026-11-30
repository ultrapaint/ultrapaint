import { describe, expect, it } from "vitest";
import {
  anchorOf,
  boundsOf,
  boxesOf,
  canvasFrames,
  drawnAtWidths,
  drawnFrame,
  FRAME_GAP,
  familyOf,
  frameBottom,
  frameRight,
  frameThemeOf,
  GRID,
  goneThemeOf,
  onGrid,
  overlapsOf,
  pictureFrameOf,
  pinnedFrames,
  placeArrivals,
  placeAtRowEnd,
  placeBeside,
  placeFrame,
  placeFrameAt,
  placeView,
  roomFor,
  roomForGrown,
  sizeFrame,
  viewIdFor,
  viewsAt,
} from "./canvas-layout.ts";
import type { FrameLayout, FrameView } from "./pages.ts";

const frame = (
  x: number,
  y: number,
  width = 1440,
  height = 900,
  views?: FrameView[]
): FrameLayout => ({
  height,
  preset: "custom",
  ...(views && { views }),
  width,
  x,
  y,
});

const view = (
  id: string,
  x: number,
  y: number,
  width = 390,
  height = 844
): FrameView => ({ height, id, width, x, y });

const overlap = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

describe("a frame's extent", () => {
  it.each([
    ["alone", frame(100, 50), 1540, 950],
    [
      "with a view beside it",
      frame(0, 0, 1440, 900, [view("w390", 1520, 0)]),
      1910,
      900,
    ],
    [
      "with a tall view under it",
      frame(0, 0, 1440, 900, [view("w390", 0, 980, 390, 2000)]),
      1440,
      2980,
    ],
  ])("%s", (_, f, right, bottom) => {
    expect(frameRight(f)).toBe(right);
    expect(frameBottom(f)).toBe(bottom);
  });

  it("gives a view's box on the canvas, counted from its frame", () => {
    expect(
      boxesOf(frame(100, 200, 1440, 900, [view("w390", 1520, 0)]))
    ).toEqual([
      { height: 900, width: 1440, x: 100, y: 200 },
      { height: 844, width: 390, x: 1620, y: 200 },
    ]);
  });
});

describe("a frame's bounds (boundsOf)", () => {
  it("is its own box alone, and takes in its views, one above it too", () => {
    expect(boundsOf(frame(100, 50))).toEqual({
      height: 900,
      width: 1440,
      x: 100,
      y: 50,
    });
    expect(
      boundsOf(
        frame(0, 0, 1440, 900, [view("w390", 1520, 0), view("w320", 0, -900)])
      )
    ).toEqual({ height: 1800, width: 1910, x: 0, y: -900 });
  });
});

describe("frames over other frames (overlapsOf)", () => {
  it("names the frames a moved one lies over, its views and theirs counted", () => {
    const frames = {
      a: frame(0, 0, 1440, 900, [view("w390", 1520, 0)]),
      // Under a's view, not under a.
      b: frame(1700, 400),
      // Over b's right side, past a's view.
      c: frame(3000, 0),
      // Its view reaches back over a.
      d: frame(0, 1000, 1440, 900, [view("w390", 0, -200)]),
    };
    expect(overlapsOf(frames, ["a"])).toEqual({ a: ["b", "d"] });
    expect(overlapsOf(frames, ["b", "c"])).toEqual({
      b: ["a", "c"],
      c: ["b"],
    });
  });

  it("lets frames that touch, or sit closer than the gap, be", () => {
    const frames = {
      a: frame(0, 0),
      // Its left edge on a's right one.
      b: frame(1440, 0),
      // A pixel under a.
      c: frame(0, 901),
    };
    expect(overlapsOf(frames, ["a", "b", "c"])).toEqual({});
  });

  it("checks only the frames that moved, against every other one", () => {
    const frames = { a: frame(0, 0), b: frame(100, 100), c: frame(200, 200) };
    expect(overlapsOf(frames, ["a"])).toEqual({ a: ["b", "c"] });
    expect(overlapsOf(frames, [])).toEqual({});
  });
});

describe("the canvas's grid", () => {
  it("is 8 pixels, and a value goes to its nearest line, either way", () => {
    expect(GRID).toBe(8);
    expect([onGrid(11), onGrid(12), onGrid(-3), onGrid(-5)]).toEqual([
      8, 16, 0, -8,
    ]);
    expect(Object.is(onGrid(-3), -0)).toBe(false);
  });
});

describe("placeFrame", () => {
  const size = { height: 600, preset: "custom", width: 400 } as const;

  it.each([
    ["an empty canvas", {}, 0],
    ["one frame", { a: frame(0, 0) }, 1440 + FRAME_GAP],
    [
      "a frame with views beside it",
      { a: frame(0, 0, 1440, 900, [view("w390", 1520, 0)]) },
      1520 + 390 + FRAME_GAP,
    ],
    [
      "the rightmost frame further down, behind a frame with views",
      {
        a: frame(0, 0, 1440, 900, [
          view("w390", 1520, 0),
          view("w800", 1990, 0, 800),
        ]),
        b: frame(2000, 2000, 390),
      },
      1990 + 800 + FRAME_GAP,
    ],
  ])("on %s, past every frame and view", (_, frames, x) => {
    expect(placeFrame(frames, size)).toEqual({ ...size, x, y: 0 });
  });

  it("never lands a new frame on a page or any of its views", () => {
    const frames: Record<string, FrameLayout> = {
      a: frame(0, 0, 1440, 900, [
        view("w390", 1520, 0),
        view("w768", 0, 980, 768, 1024),
      ]),
      b: frame(-3000, 400, 800, 600, [view("w2400", 900, -400, 2400, 900)]),
      c: frame(500, 3000, 390, 844, [view("w1920", 470, 0, 1920, 1080)]),
    };
    for (const width of [200, 1440, 8000]) {
      const placed = placeFrame(frames, {
        height: 5000,
        preset: "custom",
        width,
      });
      for (const f of Object.values(frames)) {
        for (const box of boxesOf(f)) {
          expect(overlap(placed, box)).toBe(false);
        }
      }
    }
  });
});

describe("placeFrameAt", () => {
  const home = frame(0, 0, 1440, 900, [view("w390", 1520, 0)]);
  // Where a copy of Home goes beside it: a gap past its view.
  const beside = 1520 + 390 + FRAME_GAP;

  it.each([
    ["nothing", { home }, beside],
    [
      "a page further down",
      { home, low: frame(beside, 900 + FRAME_GAP) },
      beside,
    ],
    [
      "a page there",
      { home, pricing: frame(beside, 0) },
      beside + 1440 + FRAME_GAP,
    ],
    [
      "a page closer than the gap",
      { home, pricing: frame(beside + 1440 + FRAME_GAP - 1, 0, 400) },
      beside + 1440 + FRAME_GAP - 1 + 400 + FRAME_GAP,
    ],
    [
      "another page's view",
      {
        home,
        low: frame(0, 2000, 1440, 900, [view("w390", beside, -1500)]),
      },
      beside + 390 + FRAME_GAP,
    ],
    [
      "a page where the frame's own view would be",
      { home, phone: frame(beside + 1520, 0, 390, 844) },
      beside + 1520 + 390 + FRAME_GAP,
    ],
  ])("beside a page, with %s there", (_, frames, x) => {
    expect(placeFrameAt(frames, { ...home, x: beside })).toEqual({
      ...home,
      x,
      y: 0,
    });
  });

  it("keeps the spot asked for when nothing is in its way", () => {
    const spot = { ...frame(0, 900 + FRAME_GAP), preset: "desktop" as const };
    expect(placeFrameAt({ home }, spot)).toBe(spot);
  });
});

describe("canvasFrames", () => {
  it("keeps saved frames and puts the others in a row past them, in the pages' order", () => {
    const saved = {
      "pricing.page.json": frame(1000, 50, 400, 500, [view("w390", 480, 0)]),
    };
    const frames = canvasFrames(
      ["home.page.json", "pricing.page.json", "draft.page.json"],
      saved
    );
    expect(Object.keys(frames)).toEqual([
      "pricing.page.json",
      "home.page.json",
      "draft.page.json",
    ]);
    expect(frames["pricing.page.json"]).toBe(saved["pricing.page.json"]);
    // Past the saved frame's view, then one past the other.
    const first = 1000 + 480 + 390 + FRAME_GAP;
    expect(frames["home.page.json"]).toEqual({
      height: 900,
      preset: "desktop",
      width: 1440,
      x: first,
      y: 0,
    });
    expect(frames["draft.page.json"]).toMatchObject({
      x: first + 1440 + FRAME_GAP,
    });
  });

  it("leaves out frames the layout keeps for pages that are gone", () => {
    expect(
      canvasFrames(["home.page.json"], { "gone.page.json": frame(0, 0) })
    ).toEqual({
      "home.page.json": {
        height: 900,
        preset: "desktop",
        width: 1440,
        x: 0,
        y: 0,
      },
    });
  });

  it("gives the frame one page is drawn in", () => {
    const saved = { "home.page.json": frame(0, 0) };
    const paths = ["home.page.json", "a.page.json", "b.page.json"];
    expect(drawnFrame(paths, saved, "home.page.json")).toBe(
      saved["home.page.json"]
    );
    expect(drawnFrame(paths, saved, "b.page.json").x).toBe(
      2 * (1440 + FRAME_GAP)
    );
    // A page the list does not have yet goes after the others.
    expect(drawnFrame(paths, saved, "new.page.json").x).toBe(
      3 * (1440 + FRAME_GAP)
    );
  });
});

describe("pinnedFrames", () => {
  it("keeps the saved frames and saves each page with none where it is drawn", () => {
    const saved = {
      "gone.page.json": frame(0, 4000),
      "home.page.json": frame(0, 0),
    };
    expect(pinnedFrames(["home.page.json", "plans.page.json"], saved)).toEqual({
      ...saved,
      "plans.page.json": {
        height: 900,
        preset: "desktop",
        width: 1440,
        x: 1440 + FRAME_GAP,
        y: 0,
      },
    });
  });
});

describe("placeArrivals", () => {
  const home = frame(0, 0, 1440, 900, [view("w390", 1520, 0)]);

  it("keeps each frame at its place when it lies over nothing there", () => {
    const low = frame(0, 2000);
    // Closer than the gap to Home's view, but over nothing.
    const near = frame(1520 + 390 + 10, 0, 400);
    expect(placeArrivals({ home }, { low, near })).toEqual({ low, near });
  });

  it("puts a frame that would lie over a frame or its views past everything", () => {
    expect(
      placeArrivals({ home }, { onView: frame(1600, 100, 400, 400) })
    ).toEqual({ onView: frame(1520 + 390 + FRAME_GAP, 0, 400, 400) });
  });

  it("places them in turn, each against those placed before it", () => {
    const placed = placeArrivals(
      { home },
      { a: frame(0, 2000), b: frame(100, 2100) }
    );
    expect(placed.a).toEqual(frame(0, 2000));
    expect(placed.b).toEqual(frame(1520 + 390 + FRAME_GAP, 0));
  });
});

describe("a new frame beside a page (placeBeside, UP-171)", () => {
  const phone = { height: 844, preset: "custom", width: 390 } as const;
  // Sign in, its view, then Plans and Pricing on its row; Footer on the row below.
  const signIn = frame(0, 0, 1440, 900, [view("w390", 1520, 0)]);
  const plans = frame(2400, 0);
  const pricing = frame(3920, 0);
  const footer = frame(2400, 1200);

  it("lands a gap past the anchor's bounds, level with its top, on the grid", () => {
    const off = frame(3, 101, 1437, 900);
    expect(placeBeside({ off }, "off", "new", phone).frame).toEqual({
      ...phone,
      x: 1520,
      y: 101,
    });
  });

  it("slides the frames on the row past it by one distance, each with its views, keeping their gaps", () => {
    const withView = frame(2400, 0, 1440, 900, [view("w390", 1520, 0)]);
    const { frame: placed, slid } = placeBeside(
      { footer, plans: withView, pricing: frame(4400, 0), signIn },
      "signIn",
      "new",
      phone
    );
    // A gap past Sign in's view, on the grid's nearest line.
    const x = onGrid(1910 + FRAME_GAP);
    expect(placed).toEqual({ ...phone, x, y: 0 });
    // Plans goes a gap past the new frame; Pricing, which its view would crowd, as far.
    const by = x + 390 + FRAME_GAP - 2400;
    expect(slid).toEqual({
      plans: { ...withView, x: 2400 + by },
      pricing: frame(4400 + by, 0),
    });
  });

  it("leaves the frames of other rows, and a row with room, where they are", () => {
    expect(
      placeBeside({ footer, pricing, signIn }, "signIn", "new", phone).slid
    ).toEqual({});
  });

  it("counts a frame a few pixels off level as on the row", () => {
    const { slid } = placeBeside(
      { plans: frame(2000, 8), signIn },
      "signIn",
      "new",
      phone
    );
    expect(Object.keys(slid)).toEqual(["plans"]);
  });

  it("goes past everything, nothing slid, when it would still lie over a frame on another row", () => {
    // A frame on the row above, its view reaching down into the spot.
    const above = frame(1990, -1500, 400, 400, [
      view("w390", 0, 500, 390, 1500),
    ]);
    const frames = { above, plans, signIn };
    expect(placeBeside(frames, "signIn", "new", phone)).toEqual({
      frame: placeFrame(frames, phone),
      slid: {},
    });
  });
});

describe("the frame a new frame goes after (anchorOf)", () => {
  const home = frame(0, 0);
  const open = frame(1520, 0);
  const empty = frame(3040, 8);
  const other = frame(4560, 0);

  it("is the source, past the run of its followers on its row", () => {
    const frames = { empty, home, open, other };
    expect(anchorOf(frames, "home", [])).toBe("home");
    expect(anchorOf(frames, "home", ["open", "empty"])).toBe("empty");
    // A frame that does not follow ends the run.
    expect(anchorOf(frames, "home", ["empty"])).toBe("home");
  });
});

describe("a state at the end of its page's row (placeAtRowEnd)", () => {
  it("goes a gap past every frame on the row, one a little off level too", () => {
    const home = frame(0, 0);
    const placed = placeAtRowEnd(
      { home, low: frame(5000, 1200), off: frame(1600, 16) },
      "home",
      home
    );
    expect(placed).toEqual(frame(1600 + 1440 + FRAME_GAP, 0));
  });
});

describe("room made for a frame grown (roomForGrown, UP-171)", () => {
  const home = frame(0, 0);
  const plans = frame(1520, 0);
  const pricing = frame(3040, 0);
  const low = frame(1520, 1200);

  it("slides the row past a frame grown over it", () => {
    const grown = { ...home, width: 2000 };
    expect(
      roomForGrown({ home, low, plans, pricing }, "home", grown, [])
    ).toEqual({
      onto: [],
      slid: { plans: frame(2080, 0), pricing: frame(3600, 0) },
    });
  });

  it("moves nothing for a frame shrunk", () => {
    expect(
      roomForGrown({ home, plans }, "home", { ...home, width: 800 }, []).slid
    ).toEqual({});
  });

  it("moves nothing on the row below for a frame made taller over it", () => {
    const below = frame(0, 1000);
    expect(
      roomForGrown(
        { below, home, low: frame(1520, 1000) },
        "home",
        { ...home, height: 1500 },
        []
      ).slid
    ).toEqual({});
  });

  it("never slides a frame the call places, and names one a slide would land on", () => {
    const grown = { ...home, width: 2000 };
    expect(
      roomForGrown({ home, plans, pricing }, "home", grown, ["pricing"])
    ).toEqual({ onto: ["pricing"], slid: {} });
  });
});

describe("sizeFrame", () => {
  const mobile: FrameLayout = {
    height: 844,
    preset: "mobile",
    views: [view("w1440", 470, 0, 1440, 900)],
    width: 390,
    x: 10,
    y: 20,
  };

  it.each([
    [
      "a preset",
      { preset: "desktop" },
      { height: 900, preset: "desktop", width: 1440 },
    ],
    [
      "pixels, over the frame's own",
      { height: 2400 },
      { height: 2400, preset: "custom", width: 390 },
    ],
    [
      "pixels over a preset",
      { preset: "tablet", width: 800 },
      { height: 1194, preset: "custom", width: 800 },
    ],
    [
      "nothing but views",
      { views: [] },
      { height: 844, preset: "mobile", width: 390 },
    ],
  ] as const)("to %s, where it is", (_, size, expected) => {
    expect(sizeFrame(mobile, size)).toMatchObject({
      ...expected,
      x: 10,
      y: 20,
    });
  });

  it("keeps its views unless widths are given, and drops them for none", () => {
    expect(sizeFrame(mobile, { height: 1000 }).views).toEqual(mobile.views);
    expect(sizeFrame(mobile, { views: [] })).not.toHaveProperty("views");
    expect(sizeFrame(mobile, { views: [1440.4, 800] }).views).toEqual([
      { height: 900, id: "w1440", width: 1440, x: 390 + FRAME_GAP, y: 0 },
      {
        height: 844,
        id: "w800",
        width: 800,
        x: 390 + FRAME_GAP + 1440 + FRAME_GAP,
        y: 0,
      },
    ]);
  });
});

describe("naming views", () => {
  it.each([
    [390, [], "w390"],
    [390.4, [], "w390"],
    [390, [{ id: "w390" }], "w390-2"],
    [390, [{ id: "w390" }, { id: "w390-2" }], "w390-3"],
    [768, [{ id: "w390" }], "w768"],
  ])("%s beside %j is %s", (width, taken, id) => {
    expect(viewIdFor(width, taken)).toBe(id);
  });

  it("keeps the id and height of a view it had at a width, once", () => {
    const before = [view("phone", 1520, 0, 390, 700)];
    expect(
      viewsAt([390, 390], before, { height: 900, width: 1440 }).map((v) => [
        v.id,
        v.height,
      ])
    ).toEqual([
      ["phone", 700],
      ["w390", 900],
    ]);
  });

  it("keeps a view's id and height when a new one would have taken its id", () => {
    // w390 was resized to 1440: the new 390 view must not take its id.
    const before = [view("w390", 1520, 0, 1440, 700)];
    expect(
      viewsAt([390, 1440], before, { height: 900, width: 1440 }).map((v) => [
        v.id,
        v.width,
        v.height,
      ])
    ).toEqual([
      ["w390-2", 390, 900],
      ["w390", 1440, 700],
    ]);
  });

  it.each([
    [390, [], "dark", "w390-dark"],
    [1440, [], "dark", "dark"],
    [1440, [{ id: "dark" }], "dark", "dark-2"],
    [390, [], "dark mode", "w390-darkmode"],
  ])("%s beside %j in %s is %s", (width, taken, theme, id) => {
    expect(viewIdFor(width, taken, { pageWidth: 1440, theme })).toBe(id);
  });

  it("keeps a view in a theme apart from one at the same width without", () => {
    const before = [
      view("w390", 1520, 0, 390, 700),
      { ...view("w390-dark", 1990, 0, 390, 600), theme: "dark" },
    ];
    expect(
      viewsAt(
        [{ theme: "dark", width: 390 }, 390, { theme: "dark", width: 1440 }],
        before,
        {
          height: 900,
          width: 1440,
        }
      ).map((v) => [v.id, v.theme, v.height])
    ).toEqual([
      ["w390-dark", "dark", 600],
      ["w390", undefined, 700],
      ["dark", "dark", 900],
    ]);
  });
});

describe("frameThemeOf", () => {
  const page: FrameLayout = {
    ...frame(0, 0),
    theme: "dim",
    views: [
      { ...view("dark", 1520, 0, 1440, 900), theme: "dark" },
      view("w390", 3040, 0, 390, 844),
    ],
  };
  const themes = ["light", "dark", "dim"];

  it("is a view's own theme", () => {
    expect(frameThemeOf(page, "dark", "light", themes)).toBe("dark");
  });

  it("is the page's for a view with none", () => {
    expect(frameThemeOf(page, "w390", "light", themes)).toBe("dim");
  });

  it("is the page's own for its frame", () => {
    expect(frameThemeOf(page, null, "light", themes)).toBe("dim");
  });

  it("is the canvas's for a page with none", () => {
    expect(frameThemeOf(frame(0, 0), null, "dark", themes)).toBe("dark");
  });

  it("is the canvas's for a page no layout places", () => {
    expect(frameThemeOf(undefined, null, "dark", themes)).toBe("dark");
  });

  it("names none when nothing does", () => {
    expect(frameThemeOf(frame(0, 0), null, undefined, themes)).toBeUndefined();
  });

  it("draws a page set to a theme the design system lacks in its default", () => {
    expect(frameThemeOf(page, null, undefined, ["light", "dark"])).toBe(
      "light"
    );
  });

  it("keeps a page's theme as named when no themes are given", () => {
    expect(frameThemeOf(page, null, undefined)).toBe("dim");
  });

  it("draws the canvas's theme as named, though the design system lacks it", () => {
    expect(frameThemeOf(frame(0, 0), null, "dark", ["light"])).toBe("dark");
  });
});

describe("goneThemeOf", () => {
  const page: FrameLayout = {
    ...frame(0, 0),
    views: [{ ...view("sepia", 1520, 0, 1440, 900), theme: "sepia" }],
  };

  it("names a view's theme the design system lacks", () => {
    expect(goneThemeOf(page, "sepia", ["light", "dark"])).toBe("sepia");
  });

  it("names none for a page with no theme of its own", () => {
    expect(goneThemeOf(page, null, ["light", "dark"])).toBeUndefined();
  });

  it("names none for a theme there is", () => {
    expect(goneThemeOf(page, "sepia", ["light", "sepia"])).toBeUndefined();
  });
});

describe("pictureFrameOf (ADR 0178)", () => {
  const page: FrameLayout = {
    ...frame(0, 0),
    theme: "dim",
    views: [{ ...view("w390-dark", 1520, 0, 390, 844), theme: "dark" }],
  };

  it("is the page's frame in its own theme", () => {
    expect(pictureFrameOf(page)).toEqual({ frame: page, theme: "dim" });
  });

  it("is in the theme of the one view at the width asked", () => {
    expect(pictureFrameOf(page, 390).theme).toBe("dark");
  });

  it("is in the page's theme at a width no view is drawn at", () => {
    expect(pictureFrameOf(page, 768).theme).toBe("dim");
  });

  it("is the desktop's size for a page with no frame", () => {
    expect(pictureFrameOf(undefined)).toEqual({
      frame: { height: 900, width: 1440 },
      theme: undefined,
    });
  });
});

describe("sizeFrame's theme (ADR 0178)", () => {
  it("sets the page's own theme", () => {
    expect(sizeFrame(frame(0, 0), { theme: "dark" }).theme).toBe("dark");
  });

  it("takes it off for null", () => {
    expect(
      sizeFrame({ ...frame(0, 0), theme: "dark" }, { theme: null })
    ).not.toHaveProperty("theme");
  });

  it("keeps it when none is given", () => {
    expect(
      sizeFrame({ ...frame(0, 0), theme: "dark" }, { height: 1200 }).theme
    ).toBe("dark");
  });
});

describe("sizeFrame's views in a theme", () => {
  const page: FrameLayout = {
    ...frame(0, 0),
    views: [
      view("w390", 1520, 0, 390, 844),
      { ...view("dark", 1990, 0, 1440, 900), theme: "dark" },
    ],
  };

  it("keeps them when the views asked are widths alone", () => {
    expect(
      sizeFrame(page, { views: [768] }).views?.map((v) => [v.id, v.theme])
    ).toEqual([
      ["w768", undefined],
      ["dark", "dark"],
    ]);
  });

  it("sets them as asked when the views asked name a theme", () => {
    expect(
      sizeFrame(page, {
        views: [390, { theme: "dark", width: 390 }],
      }).views?.map((v) => v.id)
    ).toEqual(["w390", "w390-dark"]);
  });
});

describe("drawnAtWidths", () => {
  it("is false for a page without views", () => {
    expect(drawnAtWidths(frame(0, 0))).toBe(false);
  });

  it("is false for a page whose only view is in a theme at its width", () => {
    expect(
      drawnAtWidths({
        ...frame(0, 0),
        views: [{ ...view("dark", 1520, 0, 1440, 900), theme: "dark" }],
      })
    ).toBe(false);
  });

  it("is true for a page with a view at another width", () => {
    expect(
      drawnAtWidths({
        ...frame(0, 0),
        views: [view("w390", 1520, 0, 390, 844)],
      })
    ).toBe(true);
  });
});

describe("placeView", () => {
  const size = { height: 844, width: 390 };

  it("goes right of the frame and its views when nothing is there", () => {
    const frames = {
      home: frame(0, 0, 1440, 900, [view("w768", 1520, 0, 768, 1024)]),
    };
    expect(placeView(frames, "home", size)).toEqual({
      x: 1520 + 768 + FRAME_GAP,
      y: 0,
    });
  });

  it("goes below the page when another page is to its right", () => {
    const frames = { home: frame(0, 0), pricing: frame(1520, 0) };
    expect(placeView(frames, "home", size)).toEqual({
      x: 0,
      y: 900 + FRAME_GAP,
    });
  });

  it("goes further down past another page's view in the way", () => {
    const frames = {
      home: frame(100, 100),
      pricing: frame(1620, 100, 1440, 900, [
        view("w390", -1520, 900, 390, 500),
      ]),
    };
    // Pricing's view sits under Home, from 1000 to 1500 on the canvas.
    expect(placeView(frames, "home", size)).toEqual({
      x: 0,
      y: 1500 + FRAME_GAP - 100,
    });
  });
});

describe("familyOf", () => {
  const page = (canvas: string, path: string) => ({ canvas, path });
  const pages = [
    page("", "pricing.page.json"),
    page("", "pricing@bold.page.json"),
    page("", "pricing@open.page.json"),
    page("", "pricing-2.page.json"),
    page("", "settings/pricing.page.json"),
    page("other", "pricing.page.json"),
  ];

  it.each([
    ["a base page", "pricing.page.json"],
    ["a variant", "pricing@bold.page.json"],
    ["a state", "pricing@open.page.json"],
  ])(
    "of %s is its base with its variants and states, in its canvas",
    (_, path) => {
      expect(familyOf(pages, page("", path)).map((p) => p.path)).toEqual([
        "pricing.page.json",
        "pricing@bold.page.json",
        "pricing@open.page.json",
      ]);
    }
  );

  it("of a page in a folder is that folder's", () => {
    expect(familyOf(pages, page("", "settings/pricing.page.json"))).toEqual([
      page("", "settings/pricing.page.json"),
    ]);
  });
});

describe("room made for a block by shifting what is in the way (ADR 0147)", () => {
  const box = (x: number, y: number, width = 400, height = 300) => ({
    height,
    width,
    x,
    y,
  });
  // Variations beside a page at 0,0: two columns of 400, two rows, from x 1520.
  const block = box(1520, 0, 880, 1000);

  it("moves nothing when nothing crowds the block", () => {
    expect(roomFor(block, { far: box(3000, 0), under: box(0, 1100) })).toEqual(
      {}
    );
  });

  it("moves what crowds it right, past the block, by one distance", () => {
    // A frame at 1600 in the first row and one at 1520 in the second (the person's canvas).
    const room = roomFor(block, {
      below: box(1520, 900),
      menu: box(1600, 0),
      page: box(0, 0, 1440, 900),
    });
    expect(room).toEqual({ below: 960, menu: 960 });
    for (const [key, at] of [
      ["below", box(1520, 900)],
      ["menu", box(1600, 0)],
    ] as const) {
      expect(at.x + (room[key] ?? 0)).toBeGreaterThanOrEqual(
        block.x + block.width + FRAME_GAP
      );
    }
  });

  it("moves what lies right of a moved box with it, so the moved one lands on nothing", () => {
    const room = roomFor(block, {
      // In the row of the moved box but further on, past where the moved one lands: it stays.
      last: box(8000, 0),
      menu: box(1600, 0),
      // Clear of the block, but where the menu lands.
      next: box(2600, 0),
      // Under the block and left of it: nothing moves into it.
      under: box(0, 1200),
    });
    expect(room).toEqual({ menu: 880, next: 880 });
  });

  it("leaves a box left of the block in place, as it moves the boxes right", () => {
    expect(roomFor(block, { left: box(800, 0), menu: box(1600, 0) })).toEqual({
      menu: 880,
    });
  });
});
