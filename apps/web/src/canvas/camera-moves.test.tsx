// @vitest-environment happy-dom
/**
 * The canvas moved the ways a person moves it: the wheel, a drag that pans and lets go, the keys,
 * the browser's find in page; and what a screen reader hears of it.
 */
import "../testing/fake-browser.ts";
import type { FrameLayout, Page } from "@ultrapaint/contracts/pages";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useKeymap } from "../lib/keymap.ts";
import { useBoard } from "../state/board.ts";
import { canvasPoint, viewTarget, windowPoint } from "../state/camera.ts";
import { useCanvasPicks } from "../state/canvas-picks.ts";
import { useComments } from "../state/comments.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { usePreferences } from "../state/preferences.ts";
import { useProject } from "../state/project.ts";
import { select } from "../state/selection.ts";
import { useVariations } from "../state/variations.ts";
import { keyEventOf } from "../testing/key-events.ts";
import { CanvasGround } from "./canvas-ground.tsx";
import { useDrag } from "./drag.ts";
import { putBackGesture } from "./pointer-gesture.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME: Page = {
  canvas: "main",
  file: "designs/home.page.json",
  id: "home.page.json",
  name: "home",
  path: "home.page.json",
  route: "/",
};
/** A page so small that a fit of it alone would come far nearer than 400%. */
const SMALL: FrameLayout = {
  height: 20,
  preset: "custom",
  width: 20,
  x: 100,
  y: 100,
};

const FRAME_MS = 16;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);
/** A button of a panel beside the canvas. */
const beside = document.createElement("button");

/** The canvas, a bare element in the place of each frame. */
const Canvas = () => {
  useKeymap();
  const placed = useEditor((s) => s.frames);
  return (
    <CanvasGround background="page" onContextMenu={() => undefined}>
      {Object.keys(placed).map((id) => (
        <div data-frame={id} key={id} />
      ))}
    </CanvasGround>
  );
};

const ground = () => host.querySelector("[data-canvas]") as HTMLElement;
const view = () => useEditor.getState().view;
/** A pinch in, then most of the way out: what each step of it moves by. */
const STEPS = Array.from({ length: 800 }, (_, i) => (i < 300 ? -3 : 1));

/** `n` frames of the fake clock go by. */
const frames = (n: number) =>
  act(() => vi.advanceTimersByTime(n * FRAME_MS + 1));

const wheel = (init: {
  readonly ctrlKey?: boolean;
  readonly deltaX?: number;
  readonly deltaY?: number;
}) => {
  const e = new WheelEvent("wheel", { bubbles: true, cancelable: true });
  // happy-dom's wheel event is no mouse event: it has neither the pointer nor the keys held.
  for (const [key, value] of Object.entries({
    clientX: 300,
    clientY: 200,
    ctrlKey: false,
    deltaX: 0,
    deltaY: 0,
    ...init,
  })) {
    Object.defineProperty(e, key, { value });
  }
  act(() => {
    ground().dispatchEvent(e);
  });
  return e;
};

/** What holds the frames, moved and scaled by the view. */
const layer = () =>
  ground().firstElementChild?.firstElementChild as HTMLElement;
const inv = () => Number(layer().style.getPropertyValue("--inv"));

/** One frame of a pinch to `zoom`, in moves too small for a mouse wheel's notch. */
const zoomTo = (zoom: number) => {
  const deltaY = (-100 * Math.log(zoom / view().zoom)) / 4;
  for (let i = 0; i < 4; i += 1) {
    wheel({ ctrlKey: true, deltaY });
  }
  frames(1);
};

/** A pointer event at a point, on the fake clock, the button held but for a release. */
const pointer = (
  type: "pointerdown" | "pointermove" | "pointerup",
  x: number,
  y: number,
  button = 0
) => {
  const e = new PointerEvent(type, {
    bubbles: true,
    button: type === "pointermove" ? -1 : button,
    buttons: type === "pointerup" ? 0 : [1, 4][button],
    cancelable: true,
    clientX: x,
    clientY: y,
    pointerId: 1,
  });
  Object.defineProperty(e, "timeStamp", { value: performance.now() });
  act(() => {
    // A pointer that left the window is heard by it all the same.
    (type === "pointerdown" ? ground() : window).dispatchEvent(e);
  });
};

const press = (chord: string, { repeat = false } = {}) => {
  const e = new KeyboardEvent("keydown", {
    ...keyEventOf(chord, false),
    bubbles: true,
    cancelable: true,
    repeat,
  });
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(e);
  });
  return e;
};

/** A pan by `step` pixels a frame to the left, still held. */
const panLeft = (step: number, button = 0) => {
  pointer("pointerdown", 500, 200, button);
  for (let i = 1; i <= 6; i += 1) {
    frames(1);
    pointer("pointermove", 500 - i * step, 200, button);
  }
};
const throwLeft = () => {
  panLeft(30);
  pointer("pointerup", 320, 200);
};

const said = () =>
  document.querySelector('[data-ui-sdk-announcer=""]')?.textContent ?? "";

const preferences = usePreferences.getState();
const variations = useVariations.getState();
const comments = useComments.getState();
const drag = useDrag.getState();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
    // fake clock: a frame is a timer of the fake clock set above.
    setTimeout(() => cb(performance.now()), FRAME_MS)
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    bottom: 640,
    height: 600,
    left: 60,
    right: 1060,
    top: 40,
    width: 1000,
  } as DOMRect);
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main" }],
    pages: [HOME],
  });
  useDocuments.setState({ canvas: "main", docs: {} });
  useCanvasPicks.setState({ drawing: false, ids: [] });
  useEditor.setState({
    also: [],
    canvas: "main",
    frames: { [HOME.id]: SMALL },
    mode: "select",
    selection: null,
    spacePan: false,
    view: { x: 0, y: 0, zoom: 1 },
    workspace: "design",
  });
  usePreferences.setState({ ...preferences, motion: "full" });
  document.body.append(beside);
  act(() => root.render(<Canvas />));
});

afterEach(() => {
  act(() => putBackGesture());
  act(() => root.render(null));
  // What was to be said is said, so that the next test hears its own.
  act(() => vi.advanceTimersByTime(10_000));
  beside.remove();
  usePreferences.setState(preferences, true);
  useVariations.setState(variations, true);
  useComments.setState(comments, true);
  useDrag.setState(drag, true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a zoom by the wheel or a pinch", () => {
  it("keeps the point under the pointer there, over many steps in and out", () => {
    const at = canvasPoint(300, 200);
    for (const deltaY of STEPS) {
      wheel({ ctrlKey: true, deltaY });
      frames(1);
    }
    expect(view().zoom).not.toBe(1);
    const now = windowPoint(at.x, at.y);
    expect(now.x).toBeCloseTo(300, 6);
    expect(now.y).toBeCloseTo(200, 6);
  });

  it("goes no farther than 5% and no nearer than 25600%", () => {
    for (let i = 0; i < 80; i += 1) {
      wheel({ ctrlKey: true, deltaY: 39 });
      frames(1);
    }
    expect(view().zoom).toBe(0.05);
    for (let i = 0; i < 80; i += 1) {
      wheel({ ctrlKey: true, deltaY: -39 });
      frames(1);
    }
    expect(view().zoom).toBe(256);
  });

  it("is said once it rests, and a pan is not", () => {
    for (let i = 0; i < 10; i += 1) {
      wheel({ ctrlKey: true, deltaY: -10 });
      frames(1);
      expect(said()).toBe("");
    }
    act(() => vi.advanceTimersByTime(600));
    expect(said()).toBe(`Zoom ${Math.round(view().zoom * 100)}%`);
    act(() => vi.advanceTimersByTime(8000));
    wheel({ deltaY: 100 });
    act(() => vi.advanceTimersByTime(600));
    expect(said()).toBe("");
  });
});

describe("how closely the canvas follows a zoom that goes on", () => {
  /** `count` pages on screen at any zoom from 10% to 100%, a pixel apart under the pointer. */
  const pagesOnScreen = (count: number) => {
    const pages = Array.from({ length: count }, (_, i) => ({
      ...HOME,
      id: `page-${i}.page.json`,
      name: `page-${i}`,
      route: `/page-${i}`,
    }));
    act(() => {
      useProject.setState({ pages });
      useEditor.setState({
        frames: Object.fromEntries(
          pages.map((page, i) => [page.id, { ...SMALL, x: 240 + i, y: 160 }])
        ),
      });
    });
  };
  /** Zooms there in frames of 5%, and answers with the zooms the layer was drawn again at. */
  const drawnAgain = (zoom: number) => {
    const at: number[] = [];
    let promoted = layer().style.willChange;
    const step = zoom > view().zoom ? 1.05 : 1 / 1.05;
    for (
      let n = Math.log(zoom / view().zoom) / Math.log(step);
      n >= 1;
      n -= 1
    ) {
      zoomTo(view().zoom * step);
      if (promoted === "transform" && layer().style.willChange === "") {
        at.push(view().zoom);
      }
      promoted = layer().style.willChange;
    }
    return at;
  };

  it("is drawn again every half as far in, and its titles keep their size within 15%, with up to 100 pages on screen", () => {
    pagesOnScreen(100);
    zoomTo(1.05);
    zoomTo(1.25);
    expect(inv()).toBeCloseTo(1 / 1.25);
    zoomTo(1);
    expect(inv()).toBeCloseTo(1);
    expect(drawnAgain(1.9)).toHaveLength(1);
  });

  it("is left as it was drawn up to twice the size with more than 100, and is exact once the view rests", () => {
    pagesOnScreen(101);
    zoomTo(1.05);
    const before = inv();
    zoomTo(1.4);
    zoomTo(1.9);
    expect(inv()).toBe(before);
    expect(layer().style.willChange).toBe("transform");

    act(() => vi.advanceTimersByTime(300));
    expect(inv()).toBeCloseTo(1 / 1.9);
    expect(layer().style.willChange).toBe("");
  });

  it("is marked while a zoom, never a pan, of more than 100 goes on", () => {
    const marked = () => layer().hasAttribute("data-zooming-many");
    pagesOnScreen(100);
    zoomTo(1.05);
    expect(marked()).toBe(false);
    act(() => vi.advanceTimersByTime(300));

    pagesOnScreen(101);
    wheel({ deltaY: 20 });
    frames(1);
    expect(marked()).toBe(false);
    zoomTo(1.1);
    expect(marked()).toBe(true);
    act(() => vi.advanceTimersByTime(300));
    expect(marked()).toBe(false);
  });

  it("has its titles back at their size past twice and past half with more than 100", () => {
    pagesOnScreen(101);
    zoomTo(1.05);
    zoomTo(2.2);
    expect(inv()).toBeCloseTo(1 / 2.2);
    zoomTo(1.2);
    expect(inv()).toBeCloseTo(1 / 2.2);
    zoomTo(1);
    expect(inv()).toBeCloseTo(1);
  });

  it("has its titles back at their size within 15% once a zoom that began with more than 100 has a few on screen", () => {
    pagesOnScreen(300);
    drawnAgain(100);
    for (let i = 0; i < 12; i += 1) {
      zoomTo(view().zoom * 1.05);
      expect(Math.abs(Math.log(inv() * view().zoom))).toBeLessThanOrEqual(
        Math.log(1.15)
      );
    }
  });

  it("sharpens a page zoomed far into as closely as a canvas of few, once few are on screen", () => {
    pagesOnScreen(300);
    const zooms = drawnAgain(200);
    const last = zooms.slice(-3);
    expect((last[1] ?? 0) / (last[0] ?? 1)).toBeLessThan(1.7);
    expect((last[2] ?? 0) / (last[1] ?? 1)).toBeLessThan(1.7);
    expect(zooms[0] ?? 0).toBeGreaterThan(3);
  });

  it("waits, however long, for the browser to draw the last move", () => {
    pagesOnScreen(101);
    zoomTo(1.05);
    const slow: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
      slow.push(cb)
    );
    const draw = () => {
      for (const cb of slow.splice(0)) {
        act(() => cb(performance.now()));
      }
    };
    wheel({ ctrlKey: true, deltaY: -20 });
    draw();
    // The move is being drawn, and holds the browser up past a rest; another waits behind it.
    act(() => vi.advanceTimersByTime(900));
    expect(layer().style.willChange).toBe("transform");
    wheel({ ctrlKey: true, deltaY: -20 });
    draw();
    act(() => vi.advanceTimersByTime(100));
    expect(layer().style.willChange).toBe("transform");
    draw();
    act(() => vi.advanceTimersByTime(300));
    expect(layer().style.willChange).toBe("");
    expect(inv()).toBeCloseTo(1 / view().zoom);
  });
});

describe("what is around a page while the view moves", () => {
  const OTHER: Page = {
    ...HOME,
    id: "about.page.json",
    name: "about",
    route: "/about",
  };
  /** Home on screen, and another page this far to its right. */
  const pageAt = (x: number) =>
    act(() => {
      useProject.setState({ pages: [HOME, OTHER] });
      useEditor.setState({
        frames: { [HOME.id]: SMALL, [OTHER.id]: { ...SMALL, x } },
      });
    });
  /** The size a page's title is drawn for: `--inv` as the page's element has it. */
  const invOf = (page: Page) => {
    const el = ground().querySelector<HTMLElement>(
      `[data-frame="${page.id}"]`
    ) as HTMLElement;
    return Number(el.style.getPropertyValue("--inv") || inv());
  };
  const rest = () => act(() => vi.advanceTimersByTime(300));

  it("does not follow a zoom far off screen, and is exact once the view rests", () => {
    pageAt(5000);
    zoomTo(1.05);
    zoomTo(1.3);
    zoomTo(1.6);
    expect(invOf(HOME)).toBeCloseTo(1 / 1.6);
    expect(invOf(OTHER)).toBe(1);

    rest();
    expect(invOf(HOME)).toBeCloseTo(1 / 1.6);
    expect(invOf(OTHER)).toBeCloseTo(1 / 1.6);
  });

  it.each([
    ["a zoom out", () => zoomTo(0.3)],
    ["a pan", () => wheel({ deltaX: 3700 })],
  ])(
    "has the others' size once %s of the same gesture brings it near",
    (_, bring) => {
      pageAt(3000);
      zoomTo(1.05);
      zoomTo(1.4);
      expect(invOf(OTHER)).not.toBe(inv());
      bring();
      frames(1);
      expect(layer().style.willChange).toBe("transform");
      expect(invOf(OTHER)).toBe(inv());
      zoomTo(view().zoom * 1.3);
      expect(invOf(OTHER)).toBe(inv());
    }
  );

  it.each([
    [
      "moved aside onto the screen by open variations",
      () => useVariations.setState({ room: { [OTHER.id]: -4900 } }),
    ],
    [
      "that a comment's card hangs from, however far",
      () =>
        useComments.setState({
          draft: {
            element: null,
            frame: OTHER.id,
            nodeId: null,
            pageId: OTHER.id,
            x: 0,
            y: 0,
          },
        }),
    ],
    [
      "dragged on the canvas, which is where the pointer is",
      () =>
        useDrag.setState({
          dragged: {
            frame: OTHER.id,
            kind: "loose",
            nodeId: "x",
            origin: { x: 5000, y: 100 },
          },
        }),
    ],
  ])("has the others' size on one %s", (_, put) => {
    pageAt(5000);
    act(put);
    zoomTo(1.05);
    zoomTo(1.4);
    expect(invOf(OTHER)).toBe(invOf(HOME));
  });

  it("is let go of in time where it has grown since it was far", () => {
    pageAt(3000);
    zoomTo(1.05);
    zoomTo(1.4);
    zoomTo(4);
    // 700 pixels off screen, where what is around it reaches four times as far as it did.
    wheel({ deltaX: 3000 * 4 + view().x - 1000 - 700 });
    frames(1);
    expect(invOf(OTHER)).toBe(inv());
  });
});

describe("the zoom said", () => {
  it("is never that of a canvas opened while one goes on, whose own zoom is", () => {
    wheel({ ctrlKey: true, deltaY: -10 });
    frames(1);
    act(() =>
      useEditor.setState({ canvas: "other", view: { x: 0, y: 0, zoom: 3 } })
    );
    act(() => vi.advanceTimersByTime(100));
    wheel({ ctrlKey: true, deltaY: -10 });
    act(() => vi.advanceTimersByTime(600));
    expect(said()).toBe(`Zoom ${Math.round(view().zoom * 100)}%`);
    expect(view().zoom).toBeGreaterThan(3);
  });

  it("is never that of a board opened while one goes on", () => {
    wheel({ ctrlKey: true, deltaY: -10 });
    frames(1);
    act(() => {
      useBoard.setState({ open: { item: "color", view: "system" } });
      useEditor.setState({ view: { x: 0, y: 0, zoom: 3 } });
    });
    act(() => vi.advanceTimersByTime(600));
    expect(said()).toBe("");
    act(() => useBoard.setState({ open: null }));
  });
});

describe("the zoom keys", () => {
  it("zoom about the middle of the canvas, and say what they came to", () => {
    const middle = canvasPoint(560, 340);
    press("mod+=");
    expect(view().zoom).toBe(1.25);
    expect(canvasPoint(560, 340).x).toBeCloseTo(middle.x, 6);
    expect(canvasPoint(560, 340).y).toBeCloseTo(middle.y, 6);
    act(() => vi.advanceTimersByTime(600));
    expect(said()).toBe("Zoom 125%");
  });

  it.each([
    ["everything", "shift+1"],
    ["the selection", "shift+2"],
  ])("fit %s, no nearer than 400%", (_, chord) => {
    act(() => select({ frame: HOME.id, nodeId: "x" }));
    press(chord);
    frames(30);
    expect(view().zoom).toBe(4);
    // The page's middle is the canvas's.
    expect(windowPoint(110, 110)).toEqual({ x: 560, y: 340 });
  });
});

describe("a drag that pans", () => {
  it.each([
    ["the middle button", 1, {}],
    ["Space held", 0, { spacePan: true }],
    ["the Pan tool", 0, { mode: "pan" }],
  ] as const)(
    "does by %s, the pointer past the window's edge too",
    (_, button, held) => {
      act(() => useEditor.setState(held));
      pointer("pointerdown", 100, 100, button);
      pointer("pointermove", -400, 130, button);
      frames(1);
      expect(view()).toEqual({ x: -500, y: 30, zoom: 1 });
    }
  );

  it("ends where it is by Escape, and is no throw (ADR 0024)", () => {
    panLeft(30, 1);
    press("escape");
    pointer("pointermove", 100, 200, 1);
    pointer("pointerup", 100, 200, 1);
    frames(30);
    expect(view()).toEqual({ x: -180, y: 0, zoom: 1 });
  });
});

describe("a pan let go of fast", () => {
  beforeEach(() => act(() => useEditor.setState({ mode: "pan" })));

  it("goes on the way it went, slower and slower, and stops", () => {
    throwLeft();
    const steps: number[] = [];
    for (let i = 0; i < 100; i += 1) {
      const { x } = view();
      frames(1);
      steps.push(x - view().x);
    }
    expect(steps[1]).toBeGreaterThan(10);
    expect(steps[20]).toBeLessThan(steps[1] ?? 0);
    expect(steps.at(-1)).toBe(0);
    expect(view().x).toBeLessThan(-400);
    expect(view().y).toBe(0);
    expect(viewTarget()).toBeNull();
  });

  it("stays where it was let go of when it was slow, or the pointer had stopped", () => {
    panLeft(2);
    pointer("pointerup", 488, 200);
    frames(30);
    expect(view().x).toBe(-12);
    panLeft(30);
    act(() => vi.advanceTimersByTime(300));
    pointer("pointerup", 320, 200);
    frames(30);
    expect(view().x).toBe(-192);
  });

  it.each([
    ["braked before it was let go of", [50, 100, 130, 140, 142], 16],
    ["braked hard", [60, 120, 125, 126], 16],
    ["a click that jitters", [4], 8],
    ["a quick click that jitters more", [8], 16],
  ])("stays where it was let go of when %s", (_, moves, every) => {
    pointer("pointerdown", 100, 200);
    for (const by of moves) {
      act(() => vi.advanceTimersByTime(every));
      pointer("pointermove", 100 + by, 200);
    }
    act(() => vi.advanceTimersByTime(8));
    pointer("pointerup", 100 + (moves.at(-1) ?? 0), 200);
    frames(60);
    expect(view().x).toBe(moves.at(-1));
  });

  it("stays where it was let go of with motion reduced", () => {
    act(() => usePreferences.setState({ motion: "reduced" }));
    throwLeft();
    frames(30);
    expect(view().x).toBe(-180);
  });

  it("is never by the wheel, whose trackpad has a momentum of its own", () => {
    wheel({ deltaX: 90, deltaY: 0 });
    wheel({ deltaX: 90, deltaY: 0 });
    frames(30);
    expect(view().x).toBe(-180);
  });

  it.each([
    ["a press", () => pointer("pointerdown", 500, 200)],
    ["a key", () => press("f9")],
    ["Escape, which does nothing else", () => press("escape")],
    [
      "the window left",
      () =>
        act(() => {
          window.dispatchEvent(new Event("blur"));
        }),
    ],
  ])("stops at once by %s", (_, stop) => {
    throwLeft();
    frames(5);
    stop();
    const { x } = view();
    expect(x).toBeLessThan(-200);
    frames(30);
    expect(view().x).toBe(x);
    // Escape would pick Select, were there nothing to stop.
    expect(useEditor.getState().mode).toBe("pan");
  });

  it("stops at once by Escape in a field of the canvas, which stays open", () => {
    const field = document.createElement("textarea");
    ground().append(field);
    field.focus();
    const heard = vi.fn();
    field.addEventListener("keydown", heard);
    throwLeft();
    frames(5);
    press("escape");
    const { x } = view();
    frames(30);
    expect(view().x).toBe(x);
    expect(heard).not.toHaveBeenCalled();
    press("escape");
    expect(heard).toHaveBeenCalledOnce();
    field.remove();
  });

  it("gives way to the wheel, which goes on from where it is", () => {
    throwLeft();
    frames(5);
    const { x } = view();
    wheel({ deltaX: 0, deltaY: 50 });
    frames(30);
    expect(view()).toEqual({ x, y: -50, zoom: 1 });
  });

  it("goes on while Space, held since before, repeats", () => {
    act(() => useEditor.setState({ mode: "select" }));
    press("space");
    throwLeft();
    frames(2);
    const { x } = view();
    press("space", { repeat: true });
    frames(5);
    expect(view().x).toBeLessThan(x);
  });
});

describe("an arrow", () => {
  it("is the canvas's again after a press on it, taken from a corner's handle", () => {
    const handle = document.createElement("button");
    handle.dataset.selectionHandle = "se";
    ground().append(handle);
    handle.focus();
    ground().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(document.activeElement).toBe(document.body);
    window.dispatchEvent(new PointerEvent("pointerup"));
    handle.remove();
  });

  it("pans the way it scrolls a page, ten times as far with Shift, with nothing selected", () => {
    press("arrowdown");
    press("arrowright");
    frames(1);
    expect(view()).toEqual({ x: -40, y: -40, zoom: 1 });
    press("shift+arrowup");
    press("shift+arrowleft");
    frames(1);
    expect(view()).toEqual({ x: 360, y: 360, zoom: 1 });
  });

  it("does not pan with something selected or picked, nor from outside the canvas", () => {
    act(() => select({ frame: HOME.id, nodeId: "x" }));
    expect(press("arrowdown").defaultPrevented).toBe(false);
    act(() => select(null));
    act(() => useCanvasPicks.setState({ ids: [HOME.id, "node:n1"] }));
    // It moves them.
    expect(press("arrowdown").defaultPrevented).toBe(true);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowDown" }));
    act(() => useCanvasPicks.setState({ ids: [] }));
    beside.focus();
    expect(press("arrowdown").defaultPrevented).toBe(false);
    beside.blur();
    // A comment's replies scroll by it.
    const scroller = document.createElement("div");
    scroller.dataset.canvasScroll = "";
    scroller.tabIndex = 0;
    ground().append(scroller);
    scroller.focus();
    expect(press("arrowdown").defaultPrevented).toBe(false);
    scroller.remove();
    frames(1);
    expect(view()).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});

describe("find in page", () => {
  const loseFocus = () =>
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
  const findKey = (key: string, init: KeyboardEventInit = {}) =>
    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key, ...init })
      );
    });

  it("leaves the canvas as it is when the window loses the focus for anything else", () => {
    const pane = ground().firstElementChild as HTMLElement;
    loseFocus();
    expect(pane.style.overflow).toBe("");
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    findKey("f", { ctrlKey: true });
    findKey("Alt", { altKey: true });
    loseFocus();
    expect(pane.style.overflow).toBe("");
    // A find key that opened nothing, and the window left by the pointer later.
    findKey("f", { ctrlKey: true });
    act(() => vi.advanceTimersByTime(3000));
    loseFocus();
    expect(pane.style.overflow).toBe("");
  });

  it("brings what the browser scrolls to into view by a pan, while its find field has the focus", () => {
    const pane = ground().firstElementChild as HTMLElement;
    findKey("f", { ctrlKey: true });
    expect(pane.style.overflow).toBe("");
    loseFocus();
    expect(pane.style.overflow).toBe("scroll");
    act(() => {
      pane.scrollLeft += 700;
      pane.scrollTop += 90;
      pane.dispatchEvent(new Event("scroll"));
    });
    frames(1);
    expect(view()).toEqual({ x: -700, y: -90, zoom: 1 });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(pane.style.overflow).toBe("");
    // The layer is where the view has it, the pane scrolled no more.
    expect((pane.firstElementChild as HTMLElement).style.transform).toBe(
      "translate(-700px, -90px) scale(1)"
    );
  });
});
