// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { FrameLayout, Page } from "@ultrapaint/contracts/pages";
import { addTokens } from "@ultrapaint/contracts/token-table";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groundIsAt } from "../state/camera.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { nodeFrameOf } from "../state/frame-ref.ts";
import { useProject } from "../state/project.ts";
import { useFramesInView } from "./camera.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const page = (id: string): Page => ({
  canvas: "main",
  file: `designs/${id}.page.json`,
  id: `${id}.page.json`,
  name: id,
  path: `${id}.page.json`,
  route: `/${id}`,
});
const NEAR = page("near");
const FAR = page("far");

const frame = (x: number): FrameLayout => ({
  height: 500,
  preset: "custom",
  width: 500,
  x,
  y: 0,
});

/** Draws what the hook says is in view, as the canvas would draw those frames. */
const Probe = () => {
  const shown = useFramesInView({ height: 800, width: 1000 });
  return <span>{[...shown].sort().join(",")}</span>;
};

const designSystem = useDesignSystem.getState();

const container = document.createElement("div");
const root = createRoot(container);

/** The frames the probe drew. */
const inViewNow = () =>
  (container.textContent ?? "").split(",").filter(Boolean);

/** One frame of the fake clock: what waits for the next frame runs. */
const frameGoesBy = () => act(() => vi.advanceTimersByTime(16));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) =>
    // fake clock: a frame is a timer of the fake clock set above.
    setTimeout(cb, 16)
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  useProject.setState({ pages: [NEAR, FAR] });
  useDocuments.setState({ canvas: "main", docs: {} });
  // FAR is 5000 px off to the right: near the screen only zoomed out.
  useEditor.setState({
    canvas: "main",
    frames: { [FAR.id]: frame(5000), [NEAR.id]: frame(0) },
    view: { x: 0, y: 0, zoom: 1 },
  });
  groundIsAt({ height: 800, left: 0, top: 0, width: 1000 });
  act(() => root.render(<Probe />));
});

afterEach(() => {
  act(() => root.render(null));
  groundIsAt(null);
  useDesignSystem.setState(designSystem, true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the frames in view", () => {
  it("are the ones near the screen", () => {
    expect(inViewNow()).toEqual([NEAR.id]);
  });

  it("stay as they are while a zoom goes on, and take the near ones once it rests", () => {
    // Zoomed out a frame at a time: FAR comes near, and is not drawn yet.
    for (const zoom of [0.6, 0.3, 0.15]) {
      act(() => useEditor.setState({ view: { x: 0, y: 0, zoom } }));
      frameGoesBy();
    }
    expect(inViewNow()).toEqual([NEAR.id]);
    // Rested: what the zoom brought near is drawn.
    act(() => vi.advanceTimersByTime(120));
    frameGoesBy();
    expect(inViewNow()).toEqual([FAR.id, NEAR.id].sort());
  });

  it("stay as they are while the browser is still drawing the zoom, however long it takes", () => {
    const waiting: (() => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) =>
      waiting.push(cb)
    );
    const drawn = () => {
      for (const cb of waiting.splice(0)) {
        act(cb);
      }
    };
    act(() => useEditor.setState({ view: { x: 0, y: 0, zoom: 0.15 } }));
    act(() => vi.advanceTimersByTime(500));
    drawn();
    expect(inViewNow()).toEqual([NEAR.id]);
    act(() => vi.advanceTimersByTime(120));
    drawn();
    expect(inViewNow()).toEqual([FAR.id, NEAR.id].sort());
  });

  it.each([
    ["just within", 0.2, true],
    ["just beyond", 0.29, false],
  ])(
    "count one %s 400 pixels of the screen away, zoomed out",
    (_, zoom, near) => {
      // FAR begins at 5000 px: 1000 of the screen's at 20%, 1450 at 29%, past its 1000 and 400.
      act(() => useEditor.setState({ view: { x: 0, y: 0, zoom } }));
      act(() => vi.advanceTimersByTime(120));
      frameGoesBy();
      expect(inViewNow().includes(FAR.id)).toBe(near);
    }
  );

  it("follow the breakpoints: a node counts by the size it is drawn at", () => {
    const doc = canvasDocOf("main");
    // Above the screen and out of reach at its own 100 px, in it at the 3000 px `md` gives it.
    const list = {
      at: { md: { height: 3000 } },
      children: [],
      height: 100,
      id: "list",
      type: "column",
      width: 900,
      x: 0,
      y: -2500,
    };
    const tree = { children: [list], id: "canvas-root", type: "group" };
    act(() =>
      useDocuments.setState({
        docs: {
          [doc]: { doc, hash: "c@0", root: tree as unknown as DesignNode },
        },
      })
    );
    frameGoesBy();
    expect(inViewNow()).toContain(nodeFrameOf("list"));
    act(() =>
      useDesignSystem.setState({
        designSystem: addTokens(emptyDesignSystem(), [
          { name: "breakpoint-md", value: "1000px" },
        ]),
      })
    );
    frameGoesBy();
    expect(inViewNow()).not.toContain(nodeFrameOf("list"));
  });

  it("follow a pan at once", () => {
    act(() => useEditor.setState({ view: { x: -4800, y: 0, zoom: 1 } }));
    frameGoesBy();
    expect(inViewNow()).toContain(FAR.id);
  });
});
