import "../testing/fake-browser.ts";
import { RequestError } from "@ultrapaint/client-runtime/connection";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { CanvasLayout, Page } from "@ultrapaint/contracts/pages";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { undoOrRedo } from "../lib/shortcuts.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { until } from "../testing/until.ts";
import { useDocuments } from "./documents.ts";
import { useEditor } from "./editor.ts";
import { nodeFrameOf, viewFrameOf } from "./frame-ref.ts";
import {
  addView,
  applyLayout,
  computeFrames,
  frameThemeIn,
  layoutSaved,
  pageCanvasFrames,
  placePicked,
  removeView,
  setFrame,
  setPageTheme,
  showFrame,
  themeToSay,
  themeViewsOf,
} from "./page-layout.ts";
import { useProject } from "./project.ts";
import { selectMany } from "./selection.ts";
import { caughtUp, followServer } from "./server-data.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const page = (
  id: string,
  extra: Partial<Page> = {},
  canvas = "main"
): Page => ({
  canvas,
  file: `designs/${id}`,
  id,
  name: id,
  path: id,
  ...extra,
});

const home = page("home.page.json", { route: "/" });
const pricing = page("pricing.page.json", { route: "/pricing" });
const draft = page("draft.page.json");
const other = page("about.page.json", { route: "/about" }, "other");

const layoutOf = (frames: CanvasLayout["frames"] = {}): CanvasLayout => ({
  frames,
  version: 1,
});

const initial = useEditor.getState();

beforeEach(() => {
  fakeApi.reset();
  fakeApi.respond("canvas.get", () => layoutOf());
  fakeApi.respond("documents.list", () => []);
  useProject.setState({
    canvases: [
      { home: "/", id: "main", name: "Main" },
      { home: "/about", id: "other", name: "Other" },
    ],
    info: { configured: true, storage: { mode: "managed" } },
    pages: [home, pricing, draft, other],
  });
  useEditor.setState(initial, true);
  useEditor.setState({ canvas: "main" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the frame of a node on the canvas (ADR 0011)", () => {
  const documents = useDocuments.getState();
  const CANVAS = canvasDocOf("main");
  const NOTE = nodeFrameOf("note");

  afterEach(() => {
    useDocuments.setState(documents, true);
  });

  const frameOfNode = (node: object) => {
    const root = {
      children: [
        { children: [], id: "note", type: "column", x: 10, y: 20, ...node },
      ],
      id: "canvas-root",
      type: "group",
    } as unknown as DesignNode;
    useDocuments.setState({
      docs: { [CANVAS]: { doc: CANVAS, hash: "c@0", root } },
    });
    return pageCanvasFrames()[NOTE];
  };

  // Tailwind's breakpoints: `md` from 768, `lg` from 1024.
  it.each([
    ["the height its breakpoint gives it", 900, { height: 300 }, 900, 300],
    ["what holds from a smaller one", 1100, { height: 300 }, 1100, 300],
    ["its own height below it", 700, { height: 300 }, 700, 100],
    // Which breakpoint it is at, its own width says.
    ["the width its breakpoint gives it", 900, { width: 1100 }, 1100, 100],
  ] as const)("is as large as it is drawn: %s", (_what, width, md, w, h) => {
    expect(
      frameOfNode({
        at: { lg: { gap: 4, height: undefined }, md },
        height: 100,
        width,
      })
    ).toEqual({ height: h, width: w, x: 10, y: 20 });
  });

  it("is measured where its breakpoint sizes it by its content", () => {
    useEditor.setState({ sizes: { [NOTE]: { height: 64, width: 900 } } });
    expect(
      frameOfNode({ at: { md: { height: "hug" } }, height: 100, width: 900 })
    ).toMatchObject({ height: 64, width: 900 });
  });

  it("is measured where it has no size of its own, an instance of a component", () => {
    useEditor.setState({ sizes: { [NOTE]: { height: 64, width: 900 } } });
    expect(frameOfNode({ component: "Card", type: "instance" })).toMatchObject({
      height: 64,
      width: 900,
    });
  });

  it("is the size a gesture holds it at", () => {
    useEditor.setState({ held: { [NOTE]: { height: 250, width: 800 } } });
    expect(
      frameOfNode({ at: { md: { height: 300 } }, height: 100, width: 900 })
    ).toEqual({ height: 250, width: 800, x: 10, y: 20 });
  });
});

describe("computeFrames", () => {
  it("keeps saved frames and lines the others up to their right", () => {
    const frames = computeFrames(
      [home, pricing, draft],
      layoutOf({
        [pricing.path]: {
          height: 500,
          preset: "custom",
          width: 400,
          x: 1000,
          y: 50,
        },
      })
    );
    expect(frames[pricing.id]).toEqual({
      height: 500,
      preset: "custom",
      width: 400,
      x: 1000,
      y: 50,
    });
    // Past the right edge of the saved one, a gap apart, in page order.
    expect(frames[home.id]).toMatchObject({ preset: "desktop", x: 1480, y: 0 });
    expect(frames[draft.id]).toMatchObject({ x: 1480 + 1440 + 80 });
  });

  it("draws a page's views as frames of their own, and lines the others past them", () => {
    const frames = computeFrames(
      [home, pricing],
      layoutOf({
        [pricing.path]: {
          height: 500,
          preset: "custom",
          views: [{ height: 844, id: "w390", width: 390, x: 480, y: 0 }],
          width: 400,
          x: 1000,
          y: 50,
        },
      })
    );
    expect(frames[viewFrameOf(pricing.id, "w390")]).toEqual({
      height: 844,
      preset: "custom",
      width: 390,
      x: 1480,
      y: 50,
    });
    expect(frames[home.id]).toMatchObject({ x: 1480 + 390 + 80 });
  });
});

describe("a page's views", () => {
  const desktop = (x: number, y = 0) => ({
    height: 900,
    preset: "desktop" as const,
    width: 1440,
    x,
    y,
  });
  const open = (frames: CanvasLayout["frames"]) =>
    useEditor.setState({
      frames: computeFrames([home, pricing], layoutOf(frames)),
    });
  const saved = async () => {
    await layoutSaved();
    const call = fakeApi.calls.findLast((c) => c.method === "canvas.set");
    return (call?.input as { frames: CanvasLayout["frames"] } | undefined)
      ?.frames;
  };

  it("addView puts a view right of the page and its views, named by its width", async () => {
    open({ [home.path]: desktop(0), [pricing.path]: desktop(0, 2000) });
    const first = addView(home.id, 390);
    const second = addView(home.id, 390, { height: 600 });
    expect([first, second]).toEqual([
      viewFrameOf(home.id, "w390"),
      viewFrameOf(home.id, "w390-2"),
    ]);
    expect((await saved())?.[home.path]?.views).toEqual([
      { height: 900, id: "w390", width: 390, x: 1520, y: 0 },
      { height: 600, id: "w390-2", width: 390, x: 1520 + 390 + 80, y: 0 },
    ]);
  });

  it("addView puts a view under the page when another page is to its right", () => {
    open({ [home.path]: desktop(0), [pricing.path]: desktop(1520) });
    addView(home.id, 768, { height: 1024 });
    expect(useEditor.getState().frames[viewFrameOf(home.id, "w768")]).toEqual({
      height: 1024,
      preset: "custom",
      width: 768,
      x: 0,
      y: 980,
    });
  });

  it("addView draws the page in another theme, named by it (ADR 0011)", async () => {
    open({ [home.path]: desktop(0), [pricing.path]: desktop(0, 2000) });
    const dark = addView(home.id, 1440, { theme: "dark" });
    const phone = addView(home.id, 390, { height: 844, theme: "dark" });
    expect([dark, phone]).toEqual([
      viewFrameOf(home.id, "dark"),
      viewFrameOf(home.id, "w390-dark"),
    ]);
    expect((await saved())?.[home.path]?.views).toEqual([
      { height: 900, id: "dark", theme: "dark", width: 1440, x: 1520, y: 0 },
      {
        height: 844,
        id: "w390-dark",
        theme: "dark",
        width: 390,
        x: 1520 + 1440 + 80,
        y: 0,
      },
    ]);
  });

  it("a view moved keeps its theme", async () => {
    open({
      [home.path]: {
        ...desktop(0),
        views: [
          {
            height: 900,
            id: "dark",
            theme: "dark",
            width: 1440,
            x: 1520,
            y: 0,
          },
        ],
      },
    });
    const view = viewFrameOf(home.id, "dark");
    const box = useEditor.getState().frames[view];
    if (!box) {
      throw new Error("no view drawn");
    }
    setFrame(view, { ...box, y: 400 });
    expect((await saved())?.[home.path]?.views).toEqual([
      { height: 900, id: "dark", theme: "dark", width: 1440, x: 1520, y: 400 },
    ]);
  });

  it("setPageTheme saves the page's theme, and null takes it off", async () => {
    open({ [home.path]: desktop(0) });
    setPageTheme(home.id, "dark");
    expect((await saved())?.[home.path]).toMatchObject({ theme: "dark" });
    setPageTheme(home.id, null);
    expect((await saved())?.[home.path]).not.toHaveProperty("theme");
  });
});

describe("a frame's theme (ADR 0011)", () => {
  const desktop = (x: number, y = 0) => ({
    height: 900,
    preset: "desktop" as const,
    width: 1440,
    x,
    y,
  });
  const themes = ["light", "dark", "dim"];
  const editorWith = (
    frame: CanvasLayout["frames"][string],
    canvas?: string
  ) => ({
    frames: computeFrames([home, pricing], layoutOf({ [home.path]: frame })),
    layout: {
      ...layoutOf(),
      ...(canvas === undefined ? {} : { defaults: { theme: canvas } }),
    },
  });
  const dim = {
    ...desktop(0),
    theme: "dim",
    views: [
      { height: 900, id: "dark", theme: "dark", width: 1440, x: 1520, y: 0 },
      { height: 844, id: "w390", width: 390, x: 3040, y: 0 },
    ],
  };

  it("frameThemeIn is a view's own", () => {
    expect(
      frameThemeIn(
        editorWith(dim, "light"),
        viewFrameOf(home.id, "dark"),
        themes
      )
    ).toBe("dark");
  });

  it("frameThemeIn is the page's for a view with none", () => {
    expect(
      frameThemeIn(
        editorWith(dim, "light"),
        viewFrameOf(home.id, "w390"),
        themes
      )
    ).toBe("dim");
  });

  it("frameThemeIn is the canvas's for a page with none", () => {
    expect(frameThemeIn(editorWith(dim, "light"), pricing.id, themes)).toBe(
      "light"
    );
  });

  it("frameThemeIn is the canvas's for a node beside the pages", () => {
    expect(frameThemeIn(editorWith(dim, "light"), "node:badge", themes)).toBe(
      "light"
    );
  });

  it("themeToSay names a page's theme off the default", () => {
    expect(
      themeToSay(editorWith({ ...desktop(0), theme: "dark" }), home.id, themes)
    ).toEqual({ gone: false, theme: "dark" });
  });

  it("themeToSay names a view's theme off its page's", () => {
    const light = {
      ...desktop(0),
      theme: "dark",
      views: [
        {
          height: 900,
          id: "light",
          theme: "light",
          width: 1440,
          x: 1520,
          y: 0,
        },
      ],
    };
    expect(
      themeToSay(editorWith(light), viewFrameOf(home.id, "light"), themes)
    ).toEqual({ gone: false, theme: "light" });
  });

  it("themeToSay says nothing of a view in its page's theme", () => {
    expect(
      themeToSay(editorWith(dim), viewFrameOf(home.id, "w390"), themes)
    ).toBeNull();
  });

  it("themeToSay says nothing of a page in the default", () => {
    expect(themeToSay(editorWith(dim), pricing.id, themes)).toBeNull();
  });

  it("themeToSay says nothing with one theme", () => {
    expect(
      themeToSay(editorWith({ ...desktop(0), theme: "light" }), home.id, [
        "light",
      ])
    ).toBeNull();
  });

  it("themeToSay names a view's theme the design system lacks as gone", () => {
    expect(
      themeToSay(editorWith(dim), viewFrameOf(home.id, "dark"), ["light"])
    ).toEqual({ gone: true, theme: "dark" });
  });

  it("themeViewsOf offers each other theme at the page's width and its views' widths", () => {
    const plain = {
      ...desktop(0),
      views: [{ height: 844, id: "w390", width: 390, x: 1520, y: 0 }],
    };
    expect(themeViewsOf(plain, ["light", "dark"], "light")).toEqual([
      { height: 900, theme: "dark", width: 1440 },
      { height: 844, theme: "dark", width: 390 },
    ]);
  });

  it("themeViewsOf offers no theme view the page has", () => {
    expect(themeViewsOf(dim, ["light", "dark", "dim"], "dim")).toEqual([
      { height: 900, theme: "light", width: 1440 },
      { height: 844, theme: "light", width: 390 },
      { height: 844, theme: "dark", width: 390 },
    ]);
  });

  it("themeViewsOf offers other themes at a width only a view in a theme is drawn at", () => {
    const darkPhone = {
      ...desktop(0),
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
    };
    expect(themeViewsOf(darkPhone, ["light", "dark", "dim"], "light")).toEqual([
      { height: 900, theme: "dark", width: 1440 },
      { height: 900, theme: "dim", width: 1440 },
      { height: 844, theme: "dim", width: 390 },
    ]);
  });

  it("themeViewsOf offers nothing with one theme", () => {
    expect(themeViewsOf(dim, ["light"], "light")).toEqual([]);
  });
});

describe("adding and taking away views", () => {
  const desktop = (x: number, y = 0) => ({
    height: 900,
    preset: "desktop" as const,
    width: 1440,
    x,
    y,
  });
  const open = (frames: CanvasLayout["frames"]) =>
    useEditor.setState({
      frames: computeFrames([home, pricing], layoutOf(frames)),
    });
  const saved = async () => {
    await layoutSaved();
    const call = fakeApi.calls.findLast((c) => c.method === "canvas.set");
    return (call?.input as { frames: CanvasLayout["frames"] } | undefined)
      ?.frames;
  };

  it("addView on a frame the canvas does not have adds nothing", () => {
    open({});
    expect(addView("nowhere.page.json", 390)).toBeNull();
  });

  it("removeView takes the view out, and a selection in it to the page's frame", async () => {
    open({
      [home.path]: {
        ...desktop(0),
        views: [{ height: 844, id: "w390", width: 390, x: 1520, y: 0 }],
      },
    });
    const view = viewFrameOf(home.id, "w390");
    selectMany([
      { frame: view, nodeId: "a" },
      { frame: view, nodeId: "b" },
    ]);
    removeView(view);
    const s = useEditor.getState();
    expect(s.frames[view]).toBeUndefined();
    expect(s.selection).toEqual({ frame: home.id, nodeId: "a" });
    expect(s.also).toEqual([{ frame: home.id, nodeId: "b" }]);
    expect((await saved())?.[home.path]).not.toHaveProperty("views");
  });
});

describe("applyLayout", () => {
  const moved = layoutOf({
    [home.path]: { height: 900, preset: "desktop", width: 1440, x: 300, y: 0 },
  });

  it("draws the open canvas's frames from a layout the server sent", () => {
    applyLayout("main", moved);
    const s = useEditor.getState();
    expect(s.layout).toBe(moved);
    expect(s.frames[home.id]).toMatchObject({ x: 300 });
    // Pricing, saved nowhere, is the first page past Home.
    expect(s.frames[pricing.id]).toMatchObject({ x: 300 + 1440 + 80 });
  });

  it("leaves the frames alone for another canvas", () => {
    applyLayout("other", moved);
    expect(useEditor.getState().frames).toEqual({});
  });
});

describe("saving the layout", () => {
  const desktop = (x: number, y = 0) => ({
    height: 900,
    preset: "desktop" as const,
    width: 1440,
    x,
    y,
  });
  // Every page of the canvas has its frame saved.
  const saved = layoutOf({
    [home.path]: desktop(0),
    [pricing.path]: desktop(0, 2000),
    [draft.path]: desktop(0, 6000),
  });
  const pushed = (frames: CanvasLayout["frames"]) =>
    fakeApi.emit("canvas", {
      canvas: "main",
      layout: layoutOf({ ...saved.frames, ...frames }),
    });
  const sets = () =>
    fakeApi.calls.filter((c) => c.method === "canvas.set").map((c) => c.input);
  const frameOf = (id: string) => useEditor.getState().frames[id];
  /** The answers to the saves sent, in order, held until the test gives them. */
  let answers: (() => void)[] = [];
  let stop: () => void = () => undefined;

  beforeEach(async () => {
    answers = [];
    fakeApi.respond("canvas.get", () => saved);
    fakeApi.respond(
      "canvas.set",
      () =>
        new Promise<void>((resolve) => {
          answers.push(resolve);
        })
    );
    stop = followServer({ report: () => undefined });
    await caughtUp();
    applyLayout("main", saved);
  });

  // A save left in flight would keep its page in the next test.
  afterEach(async () => {
    stop();
    vi.useRealTimers();
    for (const answer of answers) {
      answer();
    }
    await layoutSaved();
    useProject.setState({ error: null, settingsOpen: false });
  });

  it("saves a frame at once, sending only its page, as it was set", async () => {
    vi.useFakeTimers();
    setFrame(home.id, desktop(50));
    expect(sets()).toEqual([
      { canvas: "main", frames: { [home.path]: desktop(50) } },
    ]);
    // A gesture showing it elsewhere since saves nothing.
    showFrame(home.id, { ...desktop(50), x: 73.4 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sets()).toHaveLength(1);
  });

  it("sends the pages drawn where no frame is saved, so they stay where they are drawn", () => {
    applyLayout("main", layoutOf({ [home.path]: desktop(0) }));
    const drawn = useEditor.getState().frames;
    setFrame(home.id, desktop(5000));
    expect(sets()).toEqual([
      {
        canvas: "main",
        frames: {
          [draft.path]: drawn[draft.id],
          [home.path]: desktop(5000),
          [pricing.path]: drawn[pricing.id],
        },
      },
    ]);
  });

  it("follows a push for a page while another page's save is in flight", () => {
    setFrame(home.id, desktop(50));
    pushed({ [pricing.path]: desktop(3000, 2000) });
    expect(frameOf(pricing.id)).toMatchObject({ x: 3000 });
    expect(frameOf(home.id)).toMatchObject({ x: 50 });
    expect(useEditor.getState().layout.frames[home.path]).toEqual(desktop(50));
  });

  it("keeps a page where it was put while its save is in flight, and follows it once answered", async () => {
    setFrame(home.id, desktop(50));
    // Read before the save landed: the old place.
    pushed({});
    expect(frameOf(home.id)).toMatchObject({ x: 50 });
    answers[0]?.();
    await layoutSaved();
    expect(frameOf(home.id)).toMatchObject({ x: 50 });
    // An agent moved it since.
    pushed({ [home.path]: desktop(900) });
    expect(frameOf(home.id)).toMatchObject({ x: 900 });
  });

  it("keeps a page while a second save of it is in flight, the first answered", async () => {
    setFrame(home.id, desktop(50));
    // Asked now, it waits for the first save alone: the second is not on its way yet.
    const firstSaved = layoutSaved();
    setFrame(home.id, desktop(70));
    answers[0]?.();
    await firstSaved;
    pushed({ [home.path]: desktop(50) });
    expect(frameOf(home.id)).toMatchObject({ x: 70 });
    answers[1]?.();
    await layoutSaved();
  });

  it("undoes once the saves in flight are answered", async () => {
    vi.useFakeTimers();
    fakeApi.respond("edit.undo", () => null);
    setFrame(home.id, desktop(50));
    const undone = undoOrRedo(false);
    // An undo not sent has no signal: the fake clock's turn lets every promise job the undo
    // queued run first, and it is still waiting for the save.
    await vi.advanceTimersByTimeAsync(0);
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("edit.undo");
    answers[0]?.();
    await undone;
    expect(fakeApi.calls.map((c) => c.method).at(-1)).toBe("edit.undo");
  });

  /** A page and a node placed together, the answer held as a save's is. */
  const placeTogether = () => {
    fakeApi.respond(
      "canvas.place",
      () =>
        new Promise((resolve) => {
          answers.push(() => resolve({ changes: [] }));
        })
    );
    return placePicked(
      [[home.id, desktop(50)]],
      [{ id: "n1", op: "update", set: { x: 60 } }],
      "Move"
    );
  };

  it("undoes pages and nodes placed together once their save is answered (ADR 0024)", async () => {
    vi.useFakeTimers();
    fakeApi.respond("edit.undo", () => null);
    placeTogether();
    const undone = undoOrRedo(false);
    // As above: the undo is still waiting for the save.
    await vi.advanceTimersByTimeAsync(0);
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("edit.undo");
    answers[0]?.();
    await undone;
    expect(fakeApi.calls.map((c) => c.method).at(-1)).toBe("edit.undo");
  });

  it("keeps the place of a page placed with nodes over a push, whose theme it takes", async () => {
    const placing = placeTogether();
    pushed({ [home.path]: { ...desktop(0), theme: "dark" } });
    expect(frameOf(home.id)).toEqual({ ...desktop(50), theme: "dark" });
    answers[0]?.();
    await placing;
    expect(frameOf(home.id)).toEqual({ ...desktop(50), theme: "dark" });
  });

  it("puts the pages of a pick back when the project cannot be edited, as its nodes are", async () => {
    // A save on its way stays where it was sent, and is still the one to fall back from.
    setFrame(pricing.id, desktop(3000));
    useProject.setState((s) => ({ info: { ...s.info, configured: false } }));
    // As the gesture that ends here drew it.
    showFrame(home.id, desktop(50));
    await placeTogether();
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("canvas.place");
    expect(frameOf(home.id)).toEqual(desktop(0));
    expect(frameOf(pricing.id)).toMatchObject({ x: 3000 });
  });

  it("draws the pages where they are saved when their saves are refused, a push meanwhile kept, though the file cannot be read again", async () => {
    fakeApi.respond("canvas.get", () =>
      Promise.reject(new RequestError("conflict", "The file is half merged"))
    );
    const refusals: (() => void)[] = [];
    fakeApi.respond(
      "canvas.set",
      () =>
        new Promise<void>((_, reject) => {
          refusals.push(() =>
            reject(new RequestError("conflict", "The file changed"))
          );
        })
    );
    setFrame(home.id, desktop(50));
    setFrame(home.id, desktop(70));
    pushed({ [pricing.path]: desktop(3000, 2000) });
    refusals[0]?.();
    // Asked for once the first is refused, the second still on its way: it stays where it put it.
    await until(useProject, (s) => s.error === "The file changed");
    expect(frameOf(home.id)).toMatchObject({ x: 70 });
    refusals[1]?.();
    await layoutSaved();
    expect(frameOf(home.id)).toEqual(desktop(0));
    expect(frameOf(pricing.id)).toMatchObject({ x: 3000 });
  });
});
