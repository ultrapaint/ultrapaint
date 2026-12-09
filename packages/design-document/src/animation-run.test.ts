import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { resolveAnimation } from "./animation-pose.ts";
import {
  animationKey,
  animationOfKey,
  animationsOfPage,
  entranceOf,
  exitOf,
  inRun,
  pagesOfAnimation,
  pressOf,
  runOf,
  segmentPoseAt,
  stillIn,
} from "./animation-run.ts";

const fading = (id: string, delay = 0, children: DesignNode[] = []) =>
  ({
    animation: {
      delay,
      from: { opacity: 0 },
      transition: { duration: 300, type: "ease" },
    },
    children,
    id,
    type: "group",
  }) as DesignNode;

const still = (id: string, children: DesignNode[] = []) =>
  ({ children, id, type: "group" }) as DesignNode;

const pageWith = (children: DesignNode[]) =>
  ({ children, id: "root", type: "page" }) as DesignNode;

const HOME = "main/home.page.json";

const home = pageWith([
  still("header", [still("logo"), fading("title", 200)]),
  fading("card"),
  still("footer"),
]);

const docs: Record<string, DesignNode> = { [HOME]: home };
const rootOf = (page: string) => docs[page];

describe("an animation's key", () => {
  it("names a page's entrance, and reads back as it", () => {
    const entrance = entranceOf(HOME);
    expect(animationKey(entrance)).toBe("entrance:main/home.page.json");
    expect(animationOfKey(animationKey(entrance))).toEqual(entrance);
  });

  it("names a press by its page and the element pressed, and a page's exit", () => {
    for (const animation of [pressOf(HOME, "buy"), exitOf(HOME)]) {
      expect(animationOfKey(animationKey(animation))).toEqual(animation);
    }
    expect(animationKey(pressOf(HOME, "buy"))).toBe(
      "press:main/home.page.json#buy"
    );
    expect(animationOfKey("press:a#b.page.json#buy")).toEqual(
      pressOf("a#b.page.json", "buy")
    );
  });

  it("reads nothing from a key of no animation", () => {
    expect(animationOfKey("entrance:")).toBeNull();
    expect(animationOfKey("exit:")).toBeNull();
    expect(animationOfKey("press:main/home.page.json")).toBeNull();
    expect(animationOfKey("press:main/home.page.json#")).toBeNull();
    expect(animationOfKey("press:#buy")).toBeNull();
    expect(animationOfKey("hover:main/home.page.json")).toBeNull();
    expect(animationOfKey("")).toBeNull();
  });
});

describe("pagesOfAnimation", () => {
  it("is the entrance's one page", () => {
    expect(pagesOfAnimation(entranceOf(HOME))).toEqual([HOME]);
  });
});

describe("runOf an entrance", () => {
  it("plays its page's tracks as one segment from the start, as long as its timeline", () => {
    const run = runOf(entranceOf(HOME), rootOf);
    expect(run?.segments).toHaveLength(1);
    const [segment] = run?.segments ?? [];
    expect(segment).toMatchObject({ kind: "page", page: HOME, start: 0 });
    expect(segment?.tracks.map((t) => t.id)).toEqual(["card", "title"]);
    expect(segment?.length).toBe(500);
    expect(run?.length).toBe(500);
  });

  it("is no run for a page where nothing moves, or a page not read", () => {
    const quiet = pageWith([still("a")]);
    expect(runOf(entranceOf("main/still.page.json"), () => quiet)).toBeNull();
    expect(runOf(entranceOf("main/gone.page.json"), rootOf)).toBeNull();
  });
});

describe("inRun", () => {
  it("places a track in its run from its segment's start", () => {
    const [segment] = runOf(entranceOf(HOME), rootOf)?.segments ?? [];
    const title = segment?.tracks.find((t) => t.id === "title");
    expect(
      segment && title && inRun({ ...segment, start: 1000 }, title)
    ).toEqual({ end: 1500, start: 1200 });
  });
});

describe("segmentPoseAt", () => {
  const run = runOf(entranceOf(HOME), rootOf);
  const [segment] = run?.segments ?? [];
  const resolved = [
    resolveAnimation(
      {
        delay: 200,
        from: { opacity: 0 },
        transition: { curve: [0, 0, 1, 1], duration: 300, type: "ease" },
      },
      0,
      { color: () => undefined, designed: () => undefined }
    ),
  ];

  it("poses an element at the run's time", () => {
    expect(
      segment && segmentPoseAt(segment, resolved, 350).opacity
    ).toBeCloseTo(0.5);
  });

  it("holds it where it starts before the run starts, and at rest once the segment is over", () => {
    expect(segment && segmentPoseAt(segment, resolved, -100).opacity).toBe(0);
    expect(segment && segmentPoseAt(segment, resolved, 10_000).opacity).toBe(1);
  });
});

describe("stillIn", () => {
  it("names the outermost nodes the segment moves nothing of, around what moves", () => {
    const [segment] = runOf(entranceOf(HOME), rootOf)?.segments ?? [];
    expect(segment && stillIn(segment, home)).toEqual(["logo", "footer"]);
  });

  it("leaves alone what is inside a moving node", () => {
    const page = pageWith([fading("card", 0, [still("label")])]);
    const [segment] = runOf(entranceOf("p"), () => page)?.segments ?? [];
    expect(segment && stillIn(segment, page)).toEqual([]);
  });
});

/** A node whose animation is set off by `on`, fading in over 300 ms after `delay`. */
const fadingOn = (
  id: string,
  on: "leave" | { press: string } | undefined,
  delay = 0
) =>
  ({
    animation: {
      delay,
      from: { opacity: 0 },
      on,
      transition: { duration: 300, type: "ease" },
    },
    children: [],
    id,
    type: "group",
  }) as DesignNode;

const CART = "main/cart.page.json";

const cart = pageWith([
  fading("title"),
  still("buy"),
  fadingOn("toast", { press: "buy" }, 100),
  fadingOn("check", { press: "buy" }),
  still("back"),
  fadingOn("menu", { press: "back" }),
  fadingOn("sheet", { press: "gone" }),
  fadingOn("list", "leave", 50),
]);

describe("a page's animations", () => {
  it("are its entrance, a press per element whose press moves something, in the tree's order, then its exit", () => {
    expect(animationsOfPage(CART, cart)).toEqual([
      entranceOf(CART),
      pressOf(CART, "buy"),
      pressOf(CART, "back"),
      exitOf(CART),
    ]);
  });

  it("are none on a page where nothing moves, and no entrance where only a press moves", () => {
    expect(animationsOfPage("p", pageWith([still("a")]))).toEqual([]);
    const pressing = pageWith([
      still("buy"),
      fadingOn("toast", { press: "buy" }),
    ]);
    expect(animationsOfPage("p", pressing)).toEqual([pressOf("p", "buy")]);
  });
});

describe("runOf a press and an exit", () => {
  const run = (animation: Parameters<typeof runOf>[0]) =>
    runOf(animation, (page) => (page === CART ? cart : undefined));

  it("plays the tracks a press sets off, from the press, as their own segment", () => {
    const pressed = run(pressOf(CART, "buy"));
    expect(pressed?.segments).toHaveLength(1);
    const [segment] = pressed?.segments ?? [];
    expect(segment).toMatchObject({
      on: { kind: "press", node: "buy" },
      page: CART,
      start: 0,
    });
    expect(segment?.tracks.map((t) => [t.id, t.start])).toEqual([
      ["check", 0],
      ["toast", 100],
    ]);
    expect(pressed?.length).toBe(400);
  });

  it("plays only the entering tracks in an entrance, and the leaving ones in an exit", () => {
    expect(
      run(entranceOf(CART))?.segments.flatMap((s) => s.tracks.map((t) => t.id))
    ).toEqual(["title"]);
    const left = run(exitOf(CART));
    expect(left?.segments.flatMap((s) => s.tracks.map((t) => t.id))).toEqual([
      "list",
    ]);
    expect(left?.length).toBe(350);
  });

  it("is no run for a press that sets nothing off", () => {
    expect(run(pressOf(CART, "title"))).toBeNull();
  });

  it("dims what the press does not move, the entrance's movers among them", () => {
    const [segment] = run(pressOf(CART, "buy"))?.segments ?? [];
    expect(segment && stillIn(segment, cart)).toEqual([
      "title",
      "buy",
      "back",
      "menu",
      "sheet",
      "list",
    ]);
  });
});
