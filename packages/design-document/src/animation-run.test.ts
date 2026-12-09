import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { resolveAnimation } from "./animation-pose.ts";
import {
  animationKey,
  animationOfKey,
  animationsOfPage,
  changeProgressIn,
  changesOf,
  entranceOf,
  exitOf,
  inRun,
  inViewAt,
  morphOf,
  pageSegmentsOf,
  pagesOfAnimation,
  pressOf,
  type Run,
  runOf,
  savedOf,
  segmentPoseAt,
  stepRun,
  stillIn,
} from "./animation-run.ts";
import { CUT, changeOf } from "./page-change.ts";

/** A run's segments on pages; none for no run. */
const pagesIn = (run: Run | null) => (run ? pageSegmentsOf(run) : []);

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

  it("keeps an element's id whole whatever it holds, a hash mark too", () => {
    const press = pressOf("a#b.page.json", "buy#now");
    expect(animationOfKey(animationKey(press))).toEqual(press);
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
    expect(pagesIn(run)).toHaveLength(1);
    const [segment] = pagesIn(run);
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
    const [segment] = pagesIn(runOf(entranceOf(HOME), rootOf));
    const title = segment?.tracks.find((t) => t.id === "title");
    expect(
      segment && title && inRun({ ...segment, start: 1000 }, title)
    ).toEqual({ end: 1500, start: 1200 });
  });
});

describe("segmentPoseAt", () => {
  const run = runOf(entranceOf(HOME), rootOf);
  const [segment] = pagesIn(run);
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

describe("segmentPoseAt of a track that plays for ever", () => {
  it("goes on moving past the segment's length", () => {
    const loop = [
      resolveAnimation(
        {
          from: { opacity: 0 },
          repeat: {},
          transition: { curve: [0, 0, 1, 1], duration: 300, type: "ease" },
        },
        0,
        { color: () => undefined, designed: () => undefined }
      ),
    ];
    const segment = {
      kind: "page" as const,
      length: 300,
      on: { kind: "enter" as const },
      page: HOME,
      start: 0,
      tracks: [],
    };
    expect(segmentPoseAt(segment, loop, 450).opacity).toBeCloseTo(0.5);
  });
});

describe("a press of an element that is not on its page", () => {
  const orphan = pageWith([
    {
      animation: {
        from: { opacity: 0 },
        on: { press: "gone" },
        transition: { duration: 200, type: "ease" },
      },
      id: "toast",
      role: "paragraph",
      text: "Added",
      type: "text",
    },
  ]);

  it("plays nothing, opened on its own", () => {
    expect(runOf(pressOf(HOME, "gone"), () => orphan)).toBeNull();
  });

  it("plays nothing in a saved animation, its press still taking its time", () => {
    const run = runOf(savedOf("s"), () => orphan, {
      pageOfLink: () => null,
      saved: () => ({ presses: [{ after: 300, node: "gone" }], start: HOME }),
    });
    expect(pagesIn(run)).toEqual([]);
    expect(run?.presses.map((p) => p.at)).toEqual([300]);
    expect(run?.length).toBe(300);
  });
});

describe("stillIn", () => {
  it("names the outermost nodes the segment moves nothing of, around what moves", () => {
    const [segment] = pagesIn(runOf(entranceOf(HOME), rootOf));
    expect(segment && stillIn(segment, home)).toEqual(["logo", "footer"]);
  });

  it("leaves alone what is inside a moving node", () => {
    const page = pageWith([fading("card", 0, [still("label")])]);
    const [segment] = pagesIn(runOf(entranceOf("p"), () => page));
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
    expect(pagesIn(pressed)).toHaveLength(1);
    const [segment] = pagesIn(pressed);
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
      pagesIn(run(entranceOf(CART))).flatMap((s) => s.tracks.map((t) => t.id))
    ).toEqual(["title"]);
    const left = run(exitOf(CART));
    expect(pagesIn(left).flatMap((s) => s.tracks.map((t) => t.id))).toEqual([
      "list",
    ]);
    expect(left?.length).toBe(350);
  });

  it("is no run for a press that sets nothing off", () => {
    expect(run(pressOf(CART, "title"))).toBeNull();
  });

  it("dims what the press does not move, the entrance's movers among them", () => {
    const [segment] = pagesIn(run(pressOf(CART, "buy")));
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

const BAG = "main/bag.page.json";
const PAID = "main/paid.page.json";
const RECEIPT = "main/receipt.page.json";

/** A node leading to `link`, changing the page as `pageChange` says. */
const linking = (id: string, link: string, pageChange?: unknown) =>
  ({ children: [], id, link, pageChange, type: "group" }) as DesignNode;

const bag = pageWith([
  fading("title"),
  still("note"),
  linking("buy", "paid.page.json", {
    style: "push",
    transition: { curve: [0, 0, 1, 1], duration: 200, type: "ease" },
  }),
  fadingOn("toast", { press: "buy" }, 100),
  fadingOn("list", "leave", 50),
  linking("help", "https://example.com"),
]);

const paid = pageWith([
  fading("hero"),
  linking("next", "/receipt", {
    style: "fade",
    transition: { duration: 250, type: "ease" },
  }),
  linking("done", "back"),
]);

const receipt = pageWith([fading("total", 100)]);

const trees: Record<string, DesignNode> = {
  [BAG]: bag,
  [PAID]: paid,
  [RECEIPT]: receipt,
};
const leadsTo: Record<string, string> = {
  "/receipt": RECEIPT,
  "paid.page.json": PAID,
};

/** The run of a saved animation starting on the bag and pressing `presses` in turn. */
const savedRun = (presses: { node: string; after?: number }[]) =>
  runOf(savedOf("checkout"), (page) => trees[page], {
    pageOfLink: (_page, link) => leadsTo[link] ?? null,
    saved: (id) => (id === "checkout" ? { presses, start: BAG } : null),
  });

describe("a saved animation", () => {
  it("is named by its id, and reads back as it", () => {
    expect(animationKey(savedOf("checkout"))).toBe("saved:checkout");
    expect(animationOfKey("saved:checkout")).toEqual(savedOf("checkout"));
    expect(animationOfKey("saved:")).toBeNull();
  });

  it("plays its start's entrance, then a press after its wait, the leaving page's exit, the page change and the next page's entrance", () => {
    const run = savedRun([{ after: 200, node: "buy" }]);
    expect(
      run?.segments.map((s) =>
        s.kind === "page"
          ? [s.page, s.on.kind, s.start, s.length]
          : ["change", s.from, s.to, s.start, s.length]
      )
    ).toEqual([
      [BAG, "enter", 0, 300],
      [BAG, "press", 500, 400],
      [BAG, "leave", 900, 350],
      ["change", BAG, PAID, 1250, 200],
      [PAID, "enter", 1450, 300],
    ]);
    expect(run?.length).toBe(1750);
    expect(run?.pages).toEqual([BAG, PAID]);
    expect(run?.presses).toEqual([
      { after: 200, at: 500, index: 0, node: "buy", page: BAG },
    ]);
  });

  it("goes on across three pages, each press timed from the end of the part before it", () => {
    const run = savedRun([{ after: 200, node: "buy" }, { node: "next" }]);
    expect(run?.pages).toEqual([BAG, PAID, RECEIPT]);
    expect(run?.presses.map((p) => [p.node, p.page, p.at])).toEqual([
      ["buy", BAG, 500],
      ["next", PAID, 1750],
    ]);
    const changes = run ? changesOf(run) : [];
    expect(changes.map((c) => [c.from, c.to, c.start, c.length])).toEqual([
      [BAG, PAID, 1250, 200],
      [PAID, RECEIPT, 1750, 250],
    ]);
    // The receipt's entrance counts its delay from its own start.
    const last = run?.segments.at(-1);
    expect(last).toMatchObject({ page: RECEIPT, start: 2000 });
    expect(run?.length).toBe(2400);
  });

  it("stays on its page for a press that leads nowhere, and ends at one that leads out of the pages", () => {
    const run = savedRun([
      { node: "note" },
      { node: "help" },
      { after: 100, node: "buy" },
    ]);
    expect(run?.pages).toEqual([BAG]);
    expect(run?.presses.map((p) => p.node)).toEqual(["note", "help"]);
    expect(run && changesOf(run)).toEqual([]);
    expect(
      pagesOfAnimation(savedOf("checkout"), (page) => trees[page], {
        pageOfLink: (_page, link) => leadsTo[link] ?? null,
        saved: () => ({ presses: [{ node: "help" }], start: BAG }),
      })
    ).toEqual([BAG]);
  });

  it("stays on its page, with no exit and no change, for a press that leads to the page it is on", () => {
    const looping = pageWith([
      fadingOn("list", "leave", 50),
      linking("top", "bag.page.json", {
        style: "fade",
        transition: { duration: 250, type: "ease" },
      }),
    ]);
    const run = runOf(savedOf("loop"), () => looping, {
      pageOfLink: () => BAG,
      saved: () => ({ presses: [{ node: "top" }], start: BAG }),
    });
    expect(run?.pages).toEqual([BAG]);
    expect(run?.presses.map((p) => p.node)).toEqual(["top"]);
    expect(run && changesOf(run)).toEqual([]);
    expect(pagesIn(run).map((s) => s.on.kind)).toEqual([]);
  });

  it("keeps a cut as a page change of no length, which a person sees at once", () => {
    const cutting = pageWith([linking("go", "paid.page.json")]);
    const run = runOf(savedOf("s"), (page) => (page === BAG ? cutting : paid), {
      pageOfLink: (_page, link) => leadsTo[link] ?? null,
      saved: () => ({ presses: [{ after: 300, node: "go" }], start: BAG }),
    });
    const [change] = run ? changesOf(run) : [];
    expect(change).toMatchObject({ length: 0, start: 300 });
    expect(run && inViewAt(run, 299).map((v) => v.page)).toEqual([BAG]);
    expect(run && inViewAt(run, 300).map((v) => v.page)).toEqual([PAID]);
  });

  it("shows the page it is on, and both pages while one changes into the next", () => {
    const run = savedRun([{ after: 200, node: "buy" }]);
    if (!run) {
      throw new Error("no run");
    }
    expect(inViewAt(run, 1000)).toEqual([
      { page: BAG, pose: { opacity: 1, x: 0, y: 0 } },
    ]);
    // Halfway through the push, on a straight curve.
    expect(inViewAt(run, 1350)).toEqual([
      { page: BAG, pose: { opacity: 1, x: -0.5, y: 0 } },
      { page: PAID, pose: { opacity: 1, x: 0.5, y: 0 } },
    ]);
    expect(inViewAt(run, 1500).map((v) => v.page)).toEqual([PAID]);
  });

  it("plays its pages and presses when nothing on them moves", () => {
    const quiet = pageWith([
      { id: "note", role: "paragraph", text: "Hi", type: "text" } as DesignNode,
    ]);
    const played = runOf(savedOf("s"), () => quiet, {
      pageOfLink: () => null,
      saved: () => ({ presses: [{ after: 600, node: "note" }], start: BAG }),
    });
    expect(played?.segments).toEqual([]);
    expect(played?.pages).toEqual([BAG]);
    expect(played?.length).toBe(600);
    expect(played?.presses.map((p) => p.at)).toEqual([600]);
  });

  it("is no run and passes through no page when the canvas has none of its id", () => {
    expect(
      runOf(savedOf("gone"), (page) => trees[page], {
        pageOfLink: () => null,
        saved: () => null,
      })
    ).toBeNull();
    expect(pagesOfAnimation(savedOf("gone"))).toEqual([]);
  });

  it("dims on each page what none of the page's parts moves", () => {
    const run = savedRun([{ after: 200, node: "buy" }]);
    const onBag = (run ? pageSegmentsOf(run) : []).filter(
      (s) => s.page === BAG
    );
    expect(stillIn({ tracks: onBag.flatMap((s) => s.tracks) }, bag)).toEqual([
      "note",
      "buy",
      "help",
    ]);
  });
});

/** A run's segments, each as its page, trigger, start and length, or its change's pages. */
const shapeOf = (played: { segments: Run["segments"] }) =>
  played.segments.map((s) =>
    s.kind === "page"
      ? [s.page, s.on.kind, s.start, s.length]
      : ["change", s.from, s.to, s.start, s.length]
  );

const PUSH = changeOf({
  style: "push",
  transition: { curve: [0, 0, 1, 1], duration: 200, type: "ease" },
});

describe("the presentation's run", () => {
  const read = (page: string) => trees[page];

  it("opens on a page with its entrance, from the time it opens", () => {
    const played = stepRun(null, { kind: "open", page: PAID }, 0, read);
    expect(shapeOf(played)).toEqual([[PAID, "enter", 0, 300]]);
    expect(played.pages).toEqual([PAID]);
    expect(played.length).toBe(300);
  });

  it("plays a press over what its page still plays, from the press", () => {
    const opened = stepRun(null, { kind: "open", page: BAG }, 0, read);
    const pressed = stepRun(
      opened,
      { kind: "press", nodes: ["root", "buy"], page: BAG },
      150,
      read
    );
    expect(shapeOf(pressed)).toEqual([
      [BAG, "enter", 0, 300],
      [BAG, "press", 150, 400],
    ]);
    expect(pressed.length).toBe(550);
  });

  it("goes to another page: the press, then the leaving page's exit, the page change and the next page's entrance", () => {
    const opened = stepRun(null, { kind: "open", page: BAG }, 0, read);
    const gone = stepRun(
      opened,
      {
        change: PUSH,
        from: BAG,
        kind: "go",
        node: "buy",
        nodes: ["buy"],
        reverse: false,
        to: PAID,
      },
      1000,
      read
    );
    expect(shapeOf(gone)).toEqual([
      [BAG, "enter", 0, 300],
      [BAG, "press", 1000, 400],
      [BAG, "leave", 1400, 350],
      ["change", BAG, PAID, 1750, 200],
      [PAID, "enter", 1950, 300],
    ]);
    expect(gone.pages).toEqual([BAG, PAID]);
    expect(gone.length).toBe(2250);
  });

  it("lets go of the pages left behind, so a page gone back to enters afresh", () => {
    const there = stepRun(
      stepRun(null, { kind: "open", page: BAG }, 0, read),
      {
        change: PUSH,
        from: BAG,
        kind: "go",
        node: "buy",
        nodes: [],
        reverse: false,
        to: PAID,
      },
      400,
      read
    );
    const back = stepRun(
      there,
      {
        change: PUSH,
        from: PAID,
        kind: "go",
        node: null,
        nodes: [],
        reverse: true,
        to: BAG,
      },
      1500,
      read
    );
    expect(shapeOf(back)).toEqual([
      [PAID, "enter", 950, 300],
      ["change", PAID, BAG, 1500, 200],
      [BAG, "enter", 1700, 300],
    ]);
    expect(back.pages).toEqual([PAID, BAG]);
  });

  it("cuts at once when the change is a cut, and plays nothing on a page where nothing moves", () => {
    const quiet = pageWith([still("note")]);
    const gone = stepRun(
      null,
      {
        change: CUT,
        from: BAG,
        kind: "go",
        node: null,
        nodes: [],
        reverse: false,
        to: PAID,
      },
      0,
      (page) => (page === PAID ? quiet : undefined)
    );
    expect(shapeOf(gone)).toEqual([["change", BAG, PAID, 0, 0]]);
    expect(inViewAt(gone, 0).map((v) => v.page)).toEqual([PAID]);
  });

  it("plays a change back from its end, the page arrived at drawn under the page left", () => {
    const back = stepRun(
      null,
      {
        change: PUSH,
        from: PAID,
        kind: "go",
        node: null,
        nodes: [],
        reverse: true,
        to: BAG,
      },
      0,
      () => undefined
    );
    // A quarter of the way back along a straight curve: the push three quarters done.
    const [under, over] = inViewAt(back, 50);
    expect(under?.page).toBe(BAG);
    expect(under?.pose.x).toBeCloseTo(-0.75);
    expect(over?.page).toBe(PAID);
    expect(over?.pose.x).toBeCloseTo(0.25);
    expect(inViewAt(back, 200)).toEqual([
      { page: BAG, pose: { opacity: 1, x: 0, y: 0 } },
    ]);
  });
});

describe("a morph in a run", () => {
  const list: DesignNode = {
    children: [{ children: [], id: "card", name: "Card", type: "column" }],
    id: "root",
    type: "page",
  };
  const detail: DesignNode = {
    children: [{ children: [], id: "hero", name: "Card", type: "column" }],
    id: "root",
    type: "page",
  };
  const MORPH = changeOf({
    style: "morph",
    transition: { curve: [0, 0, 1, 1], duration: 200, type: "ease" },
  });
  const read = (page: string) => (page === BAG ? list : detail);
  const go = (reverse: boolean) =>
    stepRun(
      null,
      {
        change: MORPH,
        from: reverse ? PAID : BAG,
        kind: "go",
        node: reverse ? null : "buy",
        nodes: [],
        reverse,
        to: reverse ? BAG : PAID,
      },
      0,
      () => undefined
    );

  it("names its old page, its new page and the elements both share", () => {
    const [change] = changesOf(go(false));
    expect(change && morphOf(change, read)).toEqual({
      next: PAID,
      old: BAG,
      pairs: [{ from: "card", to: "hero", within: null }],
    });
  });

  it("keeps its pages the way the link went when played back, its progress running back", () => {
    const [change] = changesOf(go(true));
    expect(change && morphOf(change, read)).toMatchObject({
      next: PAID,
      old: BAG,
    });
    expect(change && changeProgressIn(change, 50)).toBeCloseTo(0.75);
    // The page left is the morph's new page, drawn over the one arrived at.
    expect(inViewAt(go(true), 50).map((v) => v.page)).toEqual([BAG, PAID]);
  });

  it("is no morph for another change", () => {
    const [change] = changesOf(
      stepRun(
        null,
        {
          change: PUSH,
          from: BAG,
          kind: "go",
          node: null,
          nodes: [],
          reverse: false,
          to: PAID,
        },
        0,
        () => undefined
      )
    );
    expect(change && morphOf(change, read)).toBeNull();
  });
});
