/**
 * The editor page's first frame (`index.html`), drawn before its code arrives (ADR 0005): in the
 * desktop app it carries on the splash the app's own page showed, its steps, bar and Cancel
 * included, so nothing goes from the screen while the editor's code loads.
 */
import { readFileSync } from "node:fs";
import {
  type Opening,
  openingSteps,
  reachStep,
  type SplashStroke,
} from "@ultrapaint/contracts/opening";
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { manualFrames, recordingContext } from "./testing/fake-canvas.ts";

const PAGE = readFileSync(new URL("../index.html", import.meta.url), "utf8");

const windows: Window[] = [];
afterEach(() =>
  Promise.all(windows.splice(0).map((window) => window.happyDOM.close()))
);

const SPACES = /\s+/g;

/** The moment the page draws its first frame, on the page's own clock. */
const NOW = Date.UTC(2026, 11, 2, 12);

/**
 * The page as its first frame draws it at `NOW`, with the shell's opening (none: a browser, with
 * no shell at all) and the strokes the tab's page before left with it, and what the shell is told.
 */
const firstFrame = (
  opening: Opening | null,
  left: readonly SplashStroke[] = []
) => {
  const stops: string[] = [];
  const kept: SplashStroke[] = [];
  // Its paint layer's drawing, its frames, and its clock on the frames' timeline.
  const { context, drawn } = recordingContext();
  const frames = manualFrames();
  const clock = { now: 1000 };
  const window = new Window({
    settings: {
      canvasAdapter: {
        getContext: () => context,
        toBlob: () => undefined,
        toDataURL: () => "",
      } as never,
      disableCSSFileLoading: true,
      // The page's own scripts, the first frame's, run; its module (the editor's code) is not
      // fetched, as it has not arrived yet.
      disableJavaScriptFileLoading: true,
      enableJavaScriptEvaluation: true,
      suppressInsecureJavaScriptEnvironmentWarning: true,
    },
    url: "http://localhost/",
  });
  windows.push(window);
  // The page's clock stands at `NOW`: the times it draws are the opening's alone.
  const PageDate = class extends Date {
    static override now() {
      return NOW;
    }
  };
  Object.assign(window, {
    cancelAnimationFrame: frames.cancel,
    Date: PageDate,
    // The frames' clock began a second before `NOW`.
    performance: { now: () => clock.now, timeOrigin: NOW - 1000 },
    requestAnimationFrame: frames.request,
  });
  if (opening) {
    Object.assign(window, {
      ultrapaintPlatform: {
        opening: { current: () => opening },
        projects: {
          stopOpening: () => {
            stops.push("stop");
            return Promise.resolve();
          },
        },
        splashPaint: {
          keep: (strokes: readonly SplashStroke[]) => {
            kept.push(...strokes);
            return Promise.resolve();
          },
          left: { current: () => left },
        },
      },
    });
  }
  window.document.write(PAGE);
  const { document } = window;
  const text = (selector: string) =>
    [...document.querySelectorAll(selector)].map((e) =>
      e.textContent.replace(SPACES, " ").trim()
    );
  /** Each step as it reads: its label, then its time when it shows one. */
  const steps = () =>
    [...document.querySelectorAll(".splash ol li")].map((li) =>
      [...li.querySelectorAll("span")]
        .map((span) => span.textContent)
        .filter(Boolean)
        .join(" ")
    );
  const pressEscape = () =>
    document.dispatchEvent(
      new window.KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
    );
  /** The pointer moved to `x`, `y` over the splash, `ms` after the last move. */
  const pointTo = (x: number, y: number, ms = 16, over = ".splash main") => {
    clock.now += ms;
    document.querySelector(over)?.dispatchEvent(
      new window.PointerEvent("pointermove", {
        bubbles: true,
        clientX: x,
        clientY: y,
      })
    );
  };
  /** The next frame, drawn at the clock's time. */
  const nextFrame = () => frames.next(clock.now);
  return {
    document,
    drawn,
    kept,
    nextFrame,
    pointTo,
    pressEscape,
    steps,
    stops,
    text,
    window,
  };
};

/** The layer React's splash takes up from the first frame (`components/paint-layer.tsx`). */
interface TakenPaint {
  readonly last: { readonly x: number; readonly y: number } | null;
  readonly layer: unknown;
  readonly strokes: readonly unknown[];
}

const takeUp = (window: Window) =>
  (
    window as unknown as {
      ultrapaintFirstFramePaint?: { take: () => TakenPaint };
    }
  ).ultrapaintFirstFramePaint?.take();

/** A local project's opening as the shell holds it when the editor's page loads. */
const bikeShop: Opening = reachStep(
  reachStep(
    {
      estimate: 5000,
      log: [],
      name: "bike-shop",
      remote: false,
      since: NOW - 1800,
      steps: openingSteps("local"),
      where: "~/Code/bike-shop",
    },
    "server",
    NOW - 1800
  ),
  "project",
  NOW - 600
);

/** A project over SSH, its editor loading for a while, the server's last line on its step. */
const overSsh: Opening = reachStep(
  reachStep(
    {
      log: ["listening on 4770"],
      name: "shop",
      remote: true,
      since: NOW - 4000,
      steps: openingSteps("ssh", "studio-mac"),
      where: "studio-mac:~/shop",
    },
    "remote",
    NOW - 4000
  ),
  "editor",
  NOW - 2000
);
const withEditorLine: Opening = {
  ...overSsh,
  steps: overSsh.steps.map((step) =>
    step.id === "editor" ? { ...step, line: "listening on 4770" } : step
  ),
};

describe("the editor page's first frame", () => {
  it("draws the shell's opening whole: the project, its steps with their times, the bar and Cancel", () => {
    const { steps, text } = firstFrame(bikeShop);
    expect(text(".splash h1")).toEqual(["Opening bike-shop"]);
    expect(text(".splash header p")).toEqual(["~/Code/bike-shop"]);
    expect(steps()).toEqual([
      "Starting the server 1.2 s",
      "Reading the project 0.6 s",
      "Drawing the canvas",
    ]);
    expect(text(".splash .bar-line")).toEqual(["About 3 s left"]);
    expect(text(".splash footer button")).toEqual(["Cancel"]);
  });

  it("marks the step at work as React's splash does", () => {
    const { document } = firstFrame(bikeShop);
    const states = [...document.querySelectorAll(".splash ol li")].map((li) =>
      li.getAttribute("data-state")
    );
    expect(states).toEqual(["done", "now", "next"]);
  });

  it("shows the bar and the steps only past half a second, as React's splash does", () => {
    const shown = (opening: Opening) =>
      firstFrame(opening)
        .document.querySelector(".splash .progress")
        ?.getAttribute("style");
    expect(shown(bikeShop)).toContain("opacity: 1");
    expect(shown({ ...bikeShop, since: NOW - 200 })).toContain("opacity: 0");
  });

  it("stops the opening from Cancel and Escape, as React's splash does", () => {
    const { document, pressEscape, stops, window } = firstFrame(bikeShop);
    document
      .querySelector(".splash footer button")
      ?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    pressEscape();
    expect(stops).toEqual(["stop", "stop"]);
  });

  it("lets go of Cancel's Escape once React's splash has taken its place", () => {
    const { document, pressEscape, stops } = firstFrame(bikeShop);
    // What React's first render does to the page's root.
    document.getElementById("root")?.replaceChildren();
    pressEscape();
    expect(stops).toEqual([]);
  });

  it("offers the log's toggle over SSH, and leaves out the editor step's line as React's splash does", () => {
    const { steps, text } = firstFrame(withEditorLine);
    expect(text(".splash footer button")).toEqual(["Show log", "Cancel"]);
    expect(steps()).toEqual([
      "Connecting to studio-mac 0.0 s",
      "Starting ultrapaint there 2.0 s",
      "Loading the editor 2.0 s",
      "Reading the project",
    ]);
    expect(text(".splash li p")).toEqual([]);
    // No estimate on a first open: no bar.
    expect(text(".splash .bar-line")).toEqual([]);
  });

  it("is the header alone in a browser, where the editor's own open has no steps to carry", () => {
    const { steps, text } = firstFrame(null);
    expect(text(".splash h1")).toEqual(["Opening the editor"]);
    expect(steps()).toEqual([]);
    expect(text(".splash footer button")).toEqual([]);
  });
});

describe("the paint on the editor page's first frame", () => {
  it("lays a stroke where the pointer moves, as React's splash does, while the editor's code arrives", () => {
    const { drawn, nextFrame, pointTo } = firstFrame(bikeShop);
    pointTo(100, 200);
    pointTo(110, 200);
    pointTo(120, 210);
    nextFrame();
    expect(drawn).toEqual([
      { from: [100, 200], kind: "line", to: [110, 200] },
      { from: [110, 200], kind: "line", to: [120, 210] },
    ]);
  });

  it("starts a new stroke after a pause", () => {
    const { drawn, nextFrame, pointTo } = firstFrame(bikeShop);
    pointTo(100, 200);
    pointTo(300, 300, 200);
    nextFrame();
    expect(drawn).toEqual([]);
  });

  it("lays no stroke over a button", () => {
    const { drawn, nextFrame, pointTo } = firstFrame(bikeShop);
    pointTo(100, 200);
    pointTo(110, 200, 16, ".splash footer button");
    nextFrame();
    expect(drawn).toEqual([]);
  });

  it("gives React's splash its layer with the stroke being laid", () => {
    const { document, pointTo, window } = firstFrame(bikeShop);
    pointTo(100, 200);
    pointTo(110, 200);
    const taken = takeUp(window);
    expect(taken?.layer).toBe(document.querySelector(".splash canvas"));
    expect(taken?.last).toMatchObject({ x: 110, y: 200 });
    // The stroke laid since the last frame, for React's to draw.
    expect(taken?.strokes).toHaveLength(1);
  });

  it("paints no more once React's splash has its layer", () => {
    const { drawn, nextFrame, pointTo, window } = firstFrame(bikeShop);
    takeUp(window);
    pointTo(100, 200);
    pointTo(110, 200);
    nextFrame();
    expect(drawn).toEqual([]);
  });

  it("gives its layer once: a later splash on the page starts its own", () => {
    const { window } = firstFrame(bikeShop);
    takeUp(window);
    expect(takeUp(window)).toBeUndefined();
  });

  it("gives no layer once React's first render took the frame away without one", () => {
    const { document, nextFrame, window } = firstFrame(bikeShop);
    document.getElementById("root")?.replaceChildren();
    nextFrame();
    expect(takeUp(window)).toBeUndefined();
  });

  it("lays again the strokes the tab's page before left with the app, from its first frame", () => {
    const stroke = (x: number, ago: number): SplashStroke => ({
      a: { t: NOW - ago - 16, x, y: 50 },
      b: { t: NOW - ago, x: x + 10, y: 50 },
      width: 14,
    });
    const { drawn } = firstFrame(bikeShop, [stroke(10, 600), stroke(20, 300)]);
    expect(drawn).toEqual([
      { from: [10, 50], kind: "line", to: [20, 50] },
      { from: [20, 50], kind: "line", to: [30, 50] },
    ]);
  });

  it("lays none of them once they have dried, 2 s after the last", () => {
    const { drawn } = firstFrame(bikeShop, [
      {
        a: { t: NOW - 2100, x: 0, y: 0 },
        b: { t: NOW - 2000, x: 9, y: 0 },
        width: 14,
      },
    ]);
    expect(drawn).toEqual([]);
  });

  it("leaves what it lays with the app as it lays it, on the epoch's clock", () => {
    const { kept, nextFrame, pointTo } = firstFrame(bikeShop);
    pointTo(100, 200);
    pointTo(110, 200);
    expect(kept).toEqual([]);
    nextFrame();
    expect(kept).toEqual([
      {
        a: { t: NOW + 16, x: 100, y: 200 },
        b: { t: NOW + 32, x: 110, y: 200 },
        width: 12,
      },
    ]);
  });

  it("paints in a browser too, where the editor's own open has no steps to carry", () => {
    const { drawn, nextFrame, pointTo } = firstFrame(null);
    pointTo(10, 10);
    pointTo(20, 10);
    nextFrame();
    expect(drawn).toEqual([{ from: [10, 10], kind: "line", to: [20, 10] }]);
  });
});
