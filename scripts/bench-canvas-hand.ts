/// <reference lib="dom" />
/**
 * The parts of `pnpm bench:canvas` played by hand on a canvas of a chosen number of pages: the
 * wheel zoomed at a hand's pace, over all of them or over a few, and an element duplicated and
 * undone. They use the mouse and the keys alone, so they measure a built editor as well as
 * `pnpm dev`.
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "playwright-core";
import { DUPLICATED, manyPages } from "../apps/web/src/testing/many-pages.ts";

/** The project to measure, with this many pages on its one canvas, `bench`. */
export const writePages = (dir: string, count: number) => {
  const canvas = path.join(dir, "designs/bench");
  if (existsSync(canvas) && readdirSync(canvas).length > 0) {
    // Its pages would be on the canvas with the new ones, whatever `canvas.json` lists.
    throw new Error(`${canvas} holds pages already: write to another folder.`);
  }
  mkdirSync(canvas, { recursive: true });
  const write = (file: string, value: unknown) =>
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  write(path.join(dir, "ultrapaint.config.json"), { designsDir: "designs" });
  for (const [file, value] of Object.entries(manyPages(count))) {
    write(path.join(canvas, file), value);
  }
};

/**
 * A wheel turned by a hand: 25 events of 8 px, one every 16 ms, whether or not the last one was
 * answered. Each is under a wheel's notch, so the zoom follows it as it does a pinch; those the
 * browser joins behind a slow frame can add up to one, and glide.
 */
const TURN_PX = 200;
const PX_PER_S = 500;
/** How long after its last event a zoom is still watched: it rests and is drawn sharp in it. */
const REST_MS = 1500;
/** How long an edit is watched: it is drawn, saved, and heard of from the server. */
const EDIT_MS = 2500;

/** When a frame began, and what the canvas's layer said then. */
interface Frame {
  inv: string;
  t: number;
  will: string;
}

interface HandWindow {
  __hand: {
    frames: Frame[];
    /** When the canvas had handled each wheel event, and how long after the hand made it. */
    wheels: { late: number; t: number }[];
  };
}

/** Chrome's own maker of input, there with `HAND_FLAG`. */
interface ChromeWindow {
  chrome: {
    gpuBenchmarking: {
      MOUSE_INPUT: number;
      smoothScrollByXY: (
        dx: number,
        dy: number,
        done: () => void,
        x: number,
        y: number,
        source: number,
        pxPerSecond: number,
        precise: boolean,
        byPage: boolean,
        cursorVisible: boolean,
        keys: string
      ) => void;
    };
  };
}

/**
 * What `zoomByHand` needs Chrome started with. The wheel is turned in the browser's own process, on
 * the way a real one's events take: those waiting for a slow frame are heard as one. Sent over the
 * DevTools protocol they wait in line instead, and even an empty page falls behind.
 */
export const HAND_FLAG = "--enable-gpu-benchmarking";

/** Records each frame and wheel event of the page from now on. */
const record = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as HandWindow;
    const first = !w.__hand;
    w.__hand = { frames: [], wheels: [] };
    if (!first) {
      return;
    }
    const now = () => performance.timeOrigin + performance.now();
    window.addEventListener(
      "wheel",
      (e) =>
        w.__hand.wheels.push({
          late: performance.now() - e.timeStamp,
          t: now(),
        }),
      { passive: true }
    );
    const layer = document
      .querySelector("[data-frame]")
      ?.closest<HTMLElement>('[style*="--inv"][style*="scale"]');
    const tick = () => {
      w.__hand.frames.push({
        inv: layer?.style.getPropertyValue("--inv") ?? "",
        t: now(),
        will: layer?.style.willChange ?? "",
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

const recorded = (page: Page) =>
  page.evaluate(() => (window as unknown as HandWindow).__hand);

const round = (n: number) => Math.round(n * 10) / 10;

/** How long each frame took, from `from` to the first one after `to`. */
const frameTimes = (at: readonly number[], from: number, to: number) => {
  const start = Math.max(
    1,
    at.findIndex((t) => t > from)
  );
  const times: number[] = [];
  for (let i = start; i < at.length && (at[i - 1] as number) < to; i += 1) {
    times.push((at[i] as number) - (at[i - 1] as number));
  }
  const sorted = times.sort((a, b) => a - b);
  const share = (p: number) =>
    round(
      sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0
    );
  return {
    longestMs: share(1),
    n: sorted.length,
    oneInTwentyMs: share(0.95),
    typicalMs: share(0.5),
  };
};

/** Opens the canvas with an element of its first page selected, and all its pages drawn on screen. */
export const openPages = async (page: Page, editor: string) => {
  await page.goto(`${editor}/?canvas=bench&route=/&node=${DUPLICATED}`, {
    waitUntil: "load",
  });
  await page
    .getByRole("button", { name: "Not now" })
    .click({ timeout: 3000 })
    // Asked only of a project the editor does not know yet.
    .catch(() => undefined);
  // The link's page is drawn once the editor has opened it: a key before that fits nothing.
  await page.locator("[data-canvas] [data-ed-drawn]").first().waitFor();
  await page.waitForTimeout(1000);
  await page.keyboard.press("Shift+1");
  await page.waitForFunction(
    () => {
      const frames = [
        ...document.querySelectorAll("[data-canvas] [data-frame]"),
      ];
      return frames.every((f) => f.querySelector("[data-ed-drawn]"));
    },
    undefined,
    { polling: 500, timeout: 180_000 }
  );
  await page.waitForTimeout(3000);
  return page.locator("[data-canvas] [data-frame]").count();
};

/** Zooms in and out twice about the middle of the canvas, 25 events each way. */
export const zoomByHand = async (page: Page) => {
  const box = await page.locator("[data-canvas]").boundingBox();
  if (!box) {
    throw new Error("The canvas is not on screen.");
  }
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(500);
  await record(page);
  const started = Date.now();
  await page.evaluate(
    async ({ pxPerS, turn, x, y }) => {
      const { gpuBenchmarking: hand } = (window as unknown as ChromeWindow)
        .chrome;
      // Asked for all at once: the browser goes from one turn to the next without this page.
      await Promise.all(
        [-turn, turn, -turn, turn].map(
          (dy) =>
            new Promise<void>((done) =>
              hand.smoothScrollByXY(
                0,
                dy,
                done,
                x,
                y,
                hand.MOUSE_INPUT,
                pxPerS,
                true,
                false,
                true,
                "Control"
              )
            )
        )
      );
    },
    { ...at, pxPerS: PX_PER_S, turn: TURN_PX }
  );
  await page.waitForTimeout(REST_MS);
  const { frames, wheels } = await recorded(page);
  const last = wheels.at(-1);
  if (!last) {
    throw new Error("The canvas heard no wheel.");
  }
  const times = frames.map((f) => f.t);
  const count = (is: (now: Frame, before: Frame) => boolean) =>
    frames.filter((f, i) => i > 0 && is(f, frames[i - 1] as Frame)).length;
  return {
    ...frameTimes(times, started, last.t),
    atRest: frameTimes(times, last.t, last.t + REST_MS).longestMs,
    drawnAgain: count((f, before) => before.will !== "" && f.will === ""),
    invWrites: count((f, before) => f.inv !== before.inv),
    lastHandledAfterMs: round(last.late),
    mostBehindMs: round(Math.max(...wheels.map((w) => w.late))),
    tookMs: Math.round(last.t - started),
  };
};

/** How many of the canvas's pages are on screen, whole or in part, in any editor, built or not. */
const pagesOnScreen = (page: Page) =>
  page.locator("[data-canvas]").evaluate((canvas) => {
    const on = canvas.getBoundingClientRect();
    return [...canvas.querySelectorAll("[data-frame]")].filter((f) => {
      const r = f.getBoundingClientRect();
      return (
        r.right > on.left &&
        r.left < on.right &&
        r.bottom > on.top &&
        r.top < on.bottom
      );
    }).length;
  });

/** Zooms as `zoomByHand` does, from 64%, where a few pages are on screen whatever the canvas holds. */
export const zoomOverFew = async (page: Page) => {
  await page.keyboard.press("Shift+0");
  await page.keyboard.press("ControlOrMeta+-");
  await page.keyboard.press("ControlOrMeta+-");
  // The pages it brought near are drawn, and the view rests.
  await page.waitForTimeout(3000);
  const onScreen = await pagesOnScreen(page);
  return { ...(await zoomByHand(page)), onScreen };
};

/** Duplicates the selected element and undoes it: the frames of each. */
export const undoByHand = async (page: Page) => {
  const longest = async (keys: string) => {
    await record(page);
    await page.waitForTimeout(300);
    const pressed = Date.now();
    await page.keyboard.press(keys);
    await page.waitForTimeout(EDIT_MS);
    const { frames } = await recorded(page);
    return frameTimes(
      frames.map((f) => f.t),
      pressed,
      pressed + EDIT_MS
    ).longestMs;
  };
  const copies = () =>
    page
      .locator("[data-canvas] [data-frame]")
      .first()
      .getByText("New item", { exact: true })
      .count();
  const before = await copies();
  const duplicateMs = await longest("ControlOrMeta+d");
  if ((await copies()) !== before + 1) {
    throw new Error("The element was not duplicated.");
  }
  const undoMs = await longest("ControlOrMeta+z");
  if ((await copies()) !== before) {
    throw new Error("The duplicate was not undone.");
  }
  return { duplicateMs, undoMs };
};
