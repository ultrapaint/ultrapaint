// @vitest-environment happy-dom
import type { SplashStroke } from "@ultrapaint/contracts/opening";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { manualFrames, recordingContext } from "../testing/fake-canvas.ts";
import { leftAfter, PaintLayer, strokeWidth } from "./paint-layer.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("the brush over the splash", () => {
  it("lays its full width when dragged slowly", () => {
    expect(strokeWidth(0)).toBe(14);
    expect(strokeWidth(5)).toBe(13);
  });

  it("lays a fast stroke thinner, but never thinner than a third of a slow one", () => {
    expect(strokeWidth(30)).toBe(8);
    expect(strokeWidth(200)).toBe(6);
  });

  it("leaves paint carried to the editor's page as it has dried since, and none after 2 s", () => {
    expect(leftAfter(0)).toBe(1);
    expect(leftAfter(500)).toBeCloseTo(0.344, 2);
    expect(leftAfter(2000)).toBe(0);
  });
});

/** What the editor page's first frame hands over (`index.html`): its layer and a stroke. */
const FIRST_FRAME = "ultrapaintFirstFramePaint";

describe("the splash's paint layer, on the editor's page", () => {
  let root: Root | null = null;
  let clock = { now: 1000 };
  let frames = manualFrames();
  let canvas = recordingContext();

  beforeEach(() => {
    clock = { now: 1000 };
    frames = manualFrames();
    canvas = recordingContext();
    vi.spyOn(performance, "now").mockImplementation(() => clock.now);
    vi.spyOn(Date, "now").mockImplementation(
      () => performance.timeOrigin + clock.now
    );
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(
      frames.request
    );
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(frames.cancel);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      canvas.context as never
    );
    document.body.innerHTML = '<div id="root"></div>';
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    delete (globalThis as Record<string, unknown>)[FIRST_FRAME];
    (globalThis as Record<string, unknown>).ultrapaintPlatform = undefined;
    vi.restoreAllMocks();
  });

  const show = () =>
    act(() => {
      root = createRoot(document.getElementById("root") as HTMLElement);
      root.render(
        <div id="area">
          <PaintLayer />
        </div>
      );
    });

  const pointTo = (x: number, y: number) => {
    clock.now += 16;
    document.getElementById("area")?.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        clientX: x,
        clientY: y,
      })
    );
  };

  /** The first frame's layer, with the pointer at 100, 200 after a stroke from 90, 200. */
  const firstFrameLaying = () => {
    const layer = document.createElement("canvas");
    layer.width = 1200;
    layer.height = 800;
    const at = { t: 990, x: 100, y: 200 };
    Object.assign(globalThis, {
      [FIRST_FRAME]: {
        take: () => ({
          last: at,
          lastPainted: 990,
          layer,
          strokes: [{ a: { t: 980, x: 90, y: 200 }, b: at, width: 14 }],
        }),
      },
    });
    return layer;
  };

  it("shows the first frame's paint from its own first frame", () => {
    const layer = firstFrameLaying();
    show();
    // Drawn as it mounts, before any frame: no frame shows the splash without it.
    expect(canvas.drawn).toEqual([{ kind: "picture", source: layer }]);
  });

  it("goes on with the stroke the first frame was laying", () => {
    firstFrameLaying();
    show();
    pointTo(110, 200);
    frames.next(clock.now);
    expect(canvas.drawn.slice(1)).toEqual([
      { from: [90, 200], kind: "line", to: [100, 200] },
      { from: [100, 200], kind: "line", to: [110, 200] },
    ]);
  });

  it("starts clean on a page without a first frame to take up", () => {
    show();
    pointTo(10, 10);
    pointTo(20, 10);
    frames.next(clock.now);
    expect(canvas.drawn).toEqual([
      { from: [10, 10], kind: "line", to: [20, 10] },
    ]);
  });

  /** The desktop app, with the strokes the tab's page before left: what it is left is kept. */
  const inTheApp = (left: readonly SplashStroke[]) => {
    const kept: SplashStroke[] = [];
    Object.assign(globalThis, {
      ultrapaintPlatform: {
        splashPaint: {
          keep: (strokes: readonly SplashStroke[]) => {
            kept.push(...strokes);
            return Promise.resolve();
          },
          left: { current: () => left },
        },
      },
    });
    return kept;
  };

  it("lays again the strokes the page before left with the app, on a page without a first frame", () => {
    const now = performance.timeOrigin + clock.now;
    inTheApp([
      {
        a: { t: now - 516, x: 10, y: 50 },
        b: { t: now - 500, x: 20, y: 50 },
        width: 14,
      },
      {
        a: { t: now - 2516, x: 0, y: 0 },
        b: { t: now - 2500, x: 9, y: 0 },
        width: 14,
      },
    ]);
    show();
    // The newest is 2.5 s old: all of it has dried.
    expect(canvas.drawn).toEqual([]);
    act(() => root?.unmount());
    inTheApp([
      {
        a: { t: now - 516, x: 10, y: 50 },
        b: { t: now - 500, x: 20, y: 50 },
        width: 14,
      },
    ]);
    show();
    expect(canvas.drawn).toEqual([
      { from: [10, 50], kind: "line", to: [20, 50] },
    ]);
  });

  it("lays again none where the first frame did, and goes on from its layer", () => {
    const layer = firstFrameLaying();
    inTheApp([
      {
        a: { t: Date.now() - 16, x: 10, y: 50 },
        b: { t: Date.now(), x: 20, y: 50 },
        width: 14,
      },
    ]);
    show();
    expect(canvas.drawn).toEqual([{ kind: "picture", source: layer }]);
  });

  it("leaves what it lays with the app, the first frame's stroke included", () => {
    firstFrameLaying();
    const kept = inTheApp([]);
    show();
    pointTo(110, 200);
    frames.next(clock.now);
    const origin = performance.timeOrigin;
    expect(kept).toEqual([
      {
        a: { t: origin + 980, x: 90, y: 200 },
        b: { t: origin + 990, x: 100, y: 200 },
        width: 14,
      },
      {
        a: { t: origin + 990, x: 100, y: 200 },
        b: { t: origin + 1016, x: 110, y: 200 },
        width: strokeWidth(10),
      },
    ]);
  });
});
