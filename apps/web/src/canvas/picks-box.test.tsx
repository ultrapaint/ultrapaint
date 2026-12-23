// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { ApplyInput, DesignNode } from "@ultrapaint/contracts/document";
import type {
  FrameLayout,
  Page,
  PlaceInput,
} from "@ultrapaint/contracts/pages";
import { addTokens } from "@ultrapaint/contracts/token-table";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressWindowKey } from "../lib/keymap.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useCanvasPicks } from "../state/canvas-picks.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { layoutSaved } from "../state/page-layout.ts";
import { useProject } from "../state/project.ts";
import { followServer } from "../state/server-data.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { ResizeHandles } from "./frame.tsx";
import { cancelGesture } from "./frame-gesture.ts";
import { PicksBox } from "./picks-box.tsx";
import { SnapOverlay } from "./snap-overlay.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const pageOf = (name: string): Page => ({
  canvas: "main",
  file: `designs/${name}.page.json`,
  id: `${name}.page.json`,
  name,
  path: `${name}.page.json`,
  route: `/${name}`,
});
const home = pageOf("home");
const about = pageOf("about");
const other = pageOf("other");
const CANVAS = canvasDocOf("main");
const NOTE = "node:note";

const frameAt = (
  x: number,
  y: number,
  width = 400,
  height = 800
): FrameLayout => ({ height, preset: "desktop", width, x, y });

// The three picked lie in a box of 1000 by 1000 at the origin.
const HOME = frameAt(0, 0);
const ABOUT = frameAt(600, 0);
const NODE = { height: 100, width: 200, x: 100, y: 900 };

const place = (locked = false, extra: Partial<DesignNode> = {}) =>
  useDocuments.setState({
    canvas: "main",
    docs: {
      [CANVAS]: {
        doc: CANVAS,
        hash: "c@0",
        root: {
          children: [
            {
              children: [],
              id: "note",
              locked,
              name: "Note",
              type: "group",
              ...NODE,
              ...extra,
            },
          ],
          id: "canvas-root",
          type: "group",
        } as DesignNode,
      },
    },
    loaded: true,
  });

const initial = {
  designSystem: useDesignSystem.getState(),
  documents: useDocuments.getState(),
  editor: useEditor.getState(),
  grid: useCanvasGrid.getState(),
  picks: useCanvasPicks.getState(),
  project: useProject.getState(),
};

let host: HTMLDivElement;
let unfollow: () => void = () => undefined;
let mounted: Root;

const onKey = (e: KeyboardEvent) => {
  pressWindowKey(e);
};

const pick = (...ids: string[]) =>
  act(() => useCanvasPicks.setState({ drawing: false, ids }));

beforeEach(() => {
  vi.useFakeTimers();
  fakeApi.reset();
  fakeApi.respond("canvas.place", () => ({ changes: [] }));
  fakeApi.respond("canvas.set", () => undefined);
  fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
  useCanvasGrid.setState({ visible: false });
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main" }],
    info: { configured: true, storage: { mode: "managed" } },
    pages: [home, about, other],
  });
  useEditor.setState({
    canvas: "main",
    frames: { [about.id]: ABOUT, [home.id]: HOME },
    held: {},
    mode: "select",
    selection: null,
    view: { x: 0, y: 0, zoom: 1 },
  });
  place();
  window.addEventListener("keydown", onKey);
  host = document.createElement("div");
  host.dataset.canvas = "";
  host.setPointerCapture = () => undefined;
  document.body.append(host);
  mounted = createRoot(host);
  act(() =>
    mounted.render(
      <>
        <PicksBox />
        <section aria-label="Home">
          <ResizeHandles
            frameId={home.id}
            isNode={false}
            onDragStart={() => undefined}
            root={null}
          />
        </section>
        <SnapOverlay />
      </>
    )
  );
  pick(home.id, about.id, NOTE);
});

afterEach(async () => {
  unfollow();
  act(() => {
    cancelGesture();
    window.dispatchEvent(new Event("blur"));
  });
  window.removeEventListener("keydown", onKey);
  act(() => mounted.unmount());
  document.body.innerHTML = "";
  await layoutSaved();
  useCanvasGrid.setState(initial.grid, true);
  useCanvasPicks.setState(initial.picks, true);
  useDesignSystem.setState(initial.designSystem, true);
  useDocuments.setState(initial.documents, true);
  useEditor.setState(initial.editor, true);
  useProject.setState(initial.project, true);
  vi.useRealTimers();
});

const box = () => host.querySelector<HTMLElement>("[data-picks-box]");
const boxRect = () => {
  const style = box()?.style;
  return style
    ? [style.left, style.top, style.width, style.height].map(Number.parseFloat)
    : null;
};
const handle = (corner: string) => {
  const found = box()?.querySelector<HTMLButtonElement>(
    `[aria-label="Resize from the ${corner}"]`
  );
  if (!found) {
    throw new Error(`no handle on the ${corner} of the box`);
  }
  return found;
};

const move = (dx: number, dy: number, keys: PointerEventInit = {}) =>
  act(() => {
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        buttons: 1,
        clientX: dx,
        clientY: dy,
        pointerId: 1,
        ...keys,
      })
    );
  });
const release = () =>
  act(() => {
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  });
/** A corner's handle pressed at the window's origin and dragged by (dx, dy). */
const drag = (
  corner: string,
  dx: number,
  dy: number,
  keys: PointerEventInit = {}
) => {
  act(() => {
    handle(corner).dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        button: 0,
        buttons: 1,
        cancelable: true,
        pointerId: 1,
      })
    );
  });
  move(dx, dy, keys);
};

const send = (
  type: "keydown" | "keyup",
  key: string,
  init?: KeyboardEventInit
) =>
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent(type, { bubbles: true, cancelable: true, key, ...init })
    );
  });

const frameOfPage = (id: string) => useEditor.getState().frames[id];
const saved = async () => {
  await layoutSaved();
  return fakeApi.calls
    .filter((c) => c.method === "canvas.set")
    .map((c) => (c.input as { frames: Record<string, FrameLayout> }).frames);
};
const edits = () =>
  fakeApi.calls
    .filter((c) => c.method === "documents.apply")
    .map((c) => c.input as ApplyInput);
/** Pages and nodes saved together, a request each time. */
const places = () =>
  fakeApi.calls
    .filter((c) => c.method === "canvas.place")
    .map((c) => c.input as PlaceInput);
const said = () => {
  vi.advanceTimersByTime(100);
  return document.querySelector('[data-ui-sdk-announcer="assertive"]')
    ?.textContent;
};
const guides = () => host.querySelectorAll("[data-snap-line]").length;

const custom = (x: number, y: number, width: number, height: number) => ({
  ...frameAt(x, y, width, height),
  preset: "custom",
});

describe("the box around the frames picked together (ADR 0024)", () => {
  it("has a handle on each corner that Tab stops at, in place of each frame's own", () => {
    expect(boxRect()).toEqual([0, 0, 1000, 1000]);
    const handles = [...host.querySelectorAll<HTMLButtonElement>("button")];
    expect(handles.map((b) => b.closest("section"))).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(handles.map((b) => b.tabIndex)).toEqual([0, 0, 0, 0]);
    pick();
    expect(box()).toBeNull();
    expect(host.querySelectorAll("section button")).toHaveLength(4);
  });

  it("is not drawn while the marquee is, nor in Interact mode, whose presses are the page's", () => {
    act(() => useCanvasPicks.setState({ drawing: true }));
    expect(box()).toBeNull();
    act(() => useCanvasPicks.setState({ drawing: false }));
    expect(box()).not.toBeNull();
    act(() => useEditor.setState({ mode: "interact" }));
    expect(box()).toBeNull();
    // Each frame has its own handles back.
    expect(host.querySelectorAll("section button")).toHaveLength(4);
  });

  it("leaves out a locked node, which is not sized", async () => {
    place(true);
    pick(home.id, about.id, NOTE);
    expect(boxRect()).toEqual([0, 0, 1000, 800]);
    drag("bottom right", 1000, 0);
    release();
    expect(await saved()).toHaveLength(1);
    expect(edits()).toEqual([]);
    expect(said()).toBe("2 frames resized to 2000 by 800.");
  });
});

describe("a corner of the box dragged (ADR 0024)", () => {
  it("sizes and places everything in proportion, pages and nodes saved as one step", async () => {
    drag("bottom right", 500, 1000);
    expect(boxRect()).toEqual([0, 0, 1500, 2000]);
    expect(places()).toEqual([]);
    release();
    expect(await saved()).toEqual([]);
    expect(edits()).toEqual([]);
    expect(places()).toEqual([
      {
        canvas: "main",
        frames: {
          [about.path]: custom(900, 0, 600, 1600),
          [home.path]: custom(0, 0, 600, 1600),
        },
        label: "Resize",
        nodes: [
          {
            id: "note",
            op: "update",
            set: { height: 200, width: 300, x: 150, y: 1800 },
          },
        ],
      },
    ]);
    expect(said()).toBe("3 frames resized to 1500 by 2000.");
  });

  it("sets a node's height at the breakpoint it is drawn from (ADR 0011)", async () => {
    // As tall as its content but from `md` on, the width it is drawn at, where it has a height.
    act(() => {
      place(false, {
        at: { md: { height: 300 } },
        height: undefined,
        width: 800,
        y: 0,
      });
      useEditor.setState({ sizes: { [NOTE]: { height: 300, width: 800 } } });
    });
    pick(home.id, NOTE);
    expect(boxRect()).toEqual([0, 0, 900, 800]);
    drag("bottom right", 0, 800);
    release();
    await layoutSaved();
    expect(places().map((p) => p.nodes)).toEqual([
      [
        { at: "md", id: "note", op: "update", set: { height: 600 } },
        { id: "note", op: "update", set: { width: 800, x: 100, y: 0 } },
      ],
    ]);
  });

  it("is around a node as it is drawn at its breakpoint, which keeps its share of it", async () => {
    // 100 tall of its own, 300 from `md` on, the width it is drawn at.
    act(() =>
      place(false, { at: { md: { height: 300 } }, height: 100, width: 900 })
    );
    pick(home.id, NOTE);
    expect(boxRect()).toEqual([0, 0, 1000, 1200]);
    drag("bottom right", 0, -200);
    expect(boxRect()).toEqual([0, 0, 1000, 1000]);
    release();
    await layoutSaved();
    expect(places().map((p) => p.nodes)).toEqual([
      [
        { at: "md", id: "note", op: "update", set: { height: 250 } },
        { id: "note", op: "update", set: { width: 900, x: 100, y: 750 } },
      ],
    ]);
  });

  it("follows the design system's breakpoints as they change", () => {
    act(() =>
      place(false, { at: { md: { height: 300 } }, height: 100, width: 900 })
    );
    pick(home.id, NOTE);
    expect(boxRect()).toEqual([0, 0, 1000, 1200]);
    act(() =>
      useDesignSystem.setState({
        designSystem: addTokens(emptyDesignSystem(), [
          { name: "breakpoint-md", value: "1000px" },
        ]),
      })
    );
    expect(boxRect()).toEqual([0, 0, 1000, 1000]);
  });

  it("keeps the opposite corner where it is, at any zoom", () => {
    act(() => useEditor.setState({ view: { x: 0, y: 0, zoom: 0.5 } }));
    drag("top left", 250, 250);
    expect(boxRect()).toEqual([500, 500, 500, 500]);
    expect(frameOfPage(about.id)).toMatchObject(custom(800, 500, 200, 400));
  });

  it("keeps the box's proportions with Shift", () => {
    drag("bottom right", 500, 100, { shiftKey: true });
    expect(boxRect()).toEqual([0, 0, 1500, 1500]);
  });

  it("stops where the first thing in it is at its smallest", () => {
    drag("bottom right", -5000, -5000);
    // The pages are 120 wide at 0.3 of their size; the node is 8 tall at 0.08, the pages 120 at 0.15.
    expect(boxRect()).toEqual([0, 0, 300, 150]);
    expect(frameOfPage(home.id)).toMatchObject({ height: 120, width: 120 });
  });

  it("does not grow what is already under its smallest, nor lets it get smaller", () => {
    act(() =>
      useEditor.setState({
        frames: { [about.id]: frameAt(600, 0, 100), [home.id]: HOME },
      })
    );
    drag("bottom right", -50, 0);
    expect(frameOfPage(about.id)).toMatchObject({ width: 100, x: 600 });
    move(700, 0);
    expect(frameOfPage(about.id)).toMatchObject({ width: 200, x: 1200 });
  });

  it("keeps frames that touch touching", () => {
    act(() =>
      useEditor.setState({
        frames: {
          [about.id]: frameAt(401, 0, 399),
          [home.id]: frameAt(0, 0, 401),
        },
      })
    );
    drag("bottom right", 1, 0);
    for (const dx of [1, 7, 33, 101]) {
      move(dx, 0);
      expect(frameOfPage(about.id)?.x).toBe(frameOfPage(home.id)?.width);
    }
  });

  it("keeps the opposite corner where it is when what is picked lies between two pixels", () => {
    act(() =>
      useEditor.setState({
        frames: {
          [about.id]: frameAt(400.4, 0.4),
          [home.id]: frameAt(0.4, 0.4),
        },
      })
    );
    pick(home.id, about.id);
    drag("bottom right", 800, 800);
    expect(boxRect()).toEqual([0, 0, 1600, 1600]);
    expect(frameOfPage(home.id)).toMatchObject(custom(0, 0, 800, 1600));
    expect(frameOfPage(about.id)).toMatchObject(custom(800, 0, 800, 1600));
  });

  it("stays around a node locked while it is sized, and leaves it out once let go", () => {
    drag("bottom right", 500, 1000);
    act(() => place(true));
    expect(boxRect()).toEqual([0, 0, 1500, 2000]);
    act(() => {
      cancelGesture();
    });
    expect(boxRect()).toEqual([0, 0, 1000, 800]);
  });

  it("brought back to where it began, saves nothing", async () => {
    drag("bottom right", 33, 7);
    move(0, 0);
    release();
    expect(frameOfPage(about.id)).toEqual(ABOUT);
    expect(await saved()).toEqual([]);
    expect(edits()).toEqual([]);
    expect(places()).toEqual([]);
  });

  it("puts everything back by Escape and saves nothing", async () => {
    drag("bottom right", 500, 500);
    act(() => {
      expect(cancelGesture()).toBe(true);
    });
    expect(frameOfPage(home.id)).toEqual(HOME);
    expect(frameOfPage(about.id)).toEqual(ABOUT);
    expect(boxRect()).toEqual([0, 0, 1000, 1000]);
    expect(await saved()).toEqual([]);
    expect(edits()).toEqual([]);
    expect(places()).toEqual([]);
  });

  it("begins nothing with the right button", () => {
    act(() => {
      handle("bottom right").dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          button: 2,
          pointerId: 1,
        })
      );
    });
    move(500, 500, { buttons: 2 });
    expect(boxRect()).toEqual([0, 0, 1000, 1000]);
  });

  it("lands on the grid while it is shown, off it with ⌘/Ctrl", () => {
    useCanvasGrid.setState({ visible: true });
    drag("bottom right", 3, 5);
    expect(boxRect()).toEqual([0, 0, 1000, 1008]);
    move(3, 5, { ctrlKey: true });
    expect(boxRect()).toEqual([0, 0, 1003, 1005]);
  });

  /** Another page beside and under the box, and a node of the canvas further down. */
  const placeAround = () => {
    act(() =>
      useEditor.setState({
        frames: {
          [about.id]: ABOUT,
          [home.id]: HOME,
          [other.id]: frameAt(1300, 1500),
        },
      })
    );
    pick(home.id, about.id);
  };

  it("lines up with the frames around it, pages and nodes, and draws the lines until it is let go", () => {
    placeAround();
    drag("bottom right", 295, 200);
    expect(boxRect()).toEqual([0, 0, 1300, 1000]);
    // The page's left edge and the node's bottom one.
    expect(guides()).toBe(2);
    move(-400, 400);
    expect(guides()).toBe(0);
    move(295, 400);
    expect(guides()).toBe(1);
    release();
    expect(guides()).toBe(0);
  });

  it("does not line up with what is in it", () => {
    drag("bottom right", 5, 5);
    expect(boxRect()).toEqual([0, 0, 1005, 1005]);
    expect(guides()).toBe(0);
  });

  it("lines up with nothing while ⌘/Ctrl is held", () => {
    placeAround();
    drag("bottom right", 295, 200, { metaKey: true });
    expect(boxRect()).toEqual([0, 0, 1295, 1000]);
    expect(guides()).toBe(0);
  });

  it("leaves a page's views their size, neither in it nor lined up with", () => {
    const view = `${home.id}#w300`;
    act(() =>
      useEditor.setState((s) => ({
        frames: {
          ...s.frames,
          [home.id]: {
            ...HOME,
            views: [{ height: 800, id: "w300", width: 300, x: 1010, y: 0 }],
          },
          [view]: frameAt(1010, 0, 300),
        },
      }))
    );
    expect(boxRect()).toEqual([0, 0, 1000, 1000]);
    drag("bottom right", 5, 0);
    expect(boxRect()).toEqual([0, 0, 1005, 1000]);
    expect(frameOfPage(view)).toMatchObject({ height: 800, width: 300 });
  });

  it("does not bring back a page deleted while it is sized", async () => {
    unfollow = followServer({ report: () => undefined });
    drag("bottom right", 1000, 0);
    act(() => {
      useProject.setState({ pages: [home, other] });
      fakeApi.emit("canvas", {
        canvas: "main",
        layout: { frames: { [home.path]: HOME }, version: 1 },
      });
    });
    move(500, 0);
    act(() => {
      cancelGesture();
    });
    expect(frameOfPage(about.id)).toBeUndefined();
    expect(frameOfPage(home.id)).toMatchObject(HOME);
    expect(await saved()).toEqual([]);
  });

  it("keeps the pages as they are drawn over a layout pushed meanwhile, which a put back shows", () => {
    unfollow = followServer({ report: () => undefined });
    drag("bottom right", 1000, 0);
    act(() =>
      fakeApi.emit("canvas", {
        canvas: "main",
        layout: {
          frames: {
            [about.path]: frameAt(700, 50),
            [home.path]: frameAt(20, 50),
          },
          version: 1,
        },
      })
    );
    expect(frameOfPage(home.id)).toMatchObject({ width: 800, x: 0 });
    expect(frameOfPage(about.id)).toMatchObject({ width: 800, x: 1200 });
    act(() => {
      cancelGesture();
    });
    expect(frameOfPage(home.id)).toMatchObject(frameAt(20, 50));
    expect(frameOfPage(about.id)).toMatchObject(frameAt(700, 50));
  });
});

describe("a page's views and theme changed while the box is dragged (ADR 0024)", () => {
  it("are kept, with the place and the size the drag gives the page", async () => {
    unfollow = followServer({ report: () => undefined });
    const views = [{ height: 800, id: "w390", width: 390, x: 0, y: 900 }];
    drag("bottom right", 1000, 0);
    act(() =>
      fakeApi.emit("canvas", {
        canvas: "main",
        layout: {
          frames: {
            [about.path]: ABOUT,
            [home.path]: { ...HOME, theme: "dark", views },
          },
          version: 1,
        },
      })
    );
    move(500, 0);
    release();
    await layoutSaved();
    // The place alone is sent, over what is saved by then.
    expect(places()[0]?.frames[home.path]).toEqual(custom(0, 0, 600, 800));
    expect(frameOfPage(home.id)).toEqual({
      ...custom(0, 0, 600, 800),
      theme: "dark",
      views,
    });
  });
});

describe("a corner of the box by the arrow keys (ADR 0024)", () => {
  it("sizes it by a pixel, by ten with Shift, a held key saved once", async () => {
    act(() => handle("bottom right").focus());
    send("keydown", "ArrowRight", { shiftKey: true });
    send("keydown", "ArrowRight", { repeat: true, shiftKey: true });
    send("keydown", "ArrowDown");
    send("keyup", "ArrowDown");
    expect(boxRect()).toEqual([0, 0, 1020, 1001]);
    expect(places()).toEqual([]);
    send("keyup", "ArrowRight");
    const [placed, ...more] = places();
    expect(more).toEqual([]);
    expect(placed?.frames).toEqual({
      [about.path]: custom(612, 0, 408, 801),
      [home.path]: custom(0, 0, 408, 801),
    });
    expect(placed?.nodes.map(({ id }) => id)).toEqual(["note"]);
    expect(placed?.label).toBe("Resize");
    expect(await saved()).toEqual([]);
    expect(edits()).toEqual([]);
    expect(said()).toBe("3 frames resized to 1020 by 1001.");
  });

  it("puts everything back by Escape, which keeps what is picked", async () => {
    act(() => handle("top left").focus());
    send("keydown", "ArrowLeft", { shiftKey: true });
    expect(boxRect()).toEqual([-10, 0, 1010, 1000]);
    send("keydown", "Escape");
    send("keyup", "ArrowLeft");
    expect(boxRect()).toEqual([0, 0, 1000, 1000]);
    expect(await saved()).toEqual([]);
    expect(edits()).toEqual([]);
    expect(places()).toEqual([]);
    expect(useCanvasPicks.getState().ids).toHaveLength(3);
  });
});
