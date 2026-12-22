/// <reference lib="dom" />
/**
 * `pnpm bench:layers`: how the Layers panel holds up with thousands of layers, measured in a
 * headless Chrome against a running editor, built or in development. It works the panel the way a
 * person does (the wheel, the keyboard, a click) and reports, from Chrome's performance trace, the
 * main thread's work in each part:
 *
 * - scroll: the wheel turned a notch a frame, at the start, the middle and the end of the list;
 * - walk: the down arrow held on a row;
 * - fold: a page's row folded and opened again;
 * - select: rows clicked, one after the other.
 *
 *   pnpm bench:layers --write <dir> [--layers 5000]   the project to measure, written there
 *   pnpm dev -- --config <dir>/ultrapaint.config.json
 *   pnpm bench:layers --url http://127.0.0.1:4601 [--runs 5] [--out result.json] [--chrome <path>]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { type CDPSession, chromium, type Page } from "playwright-core";
import { manyLayers } from "../apps/web/src/testing/many-layers.ts";
import { chromePath } from "./chrome-path.ts";

const { values: args } = parseArgs({
  options: {
    chrome: { type: "string" },
    layers: { default: "5000", type: "string" },
    out: { type: "string" },
    runs: { default: "5", type: "string" },
    url: { type: "string" },
    write: { type: "string" },
  },
});

/** A frame at 60 a second, in ms: more work than this in one task drops one. */
const FRAME = 16;

const writeProject = (dir: string) => {
  const canvas = path.join(dir, "designs/bench");
  mkdirSync(canvas, { recursive: true });
  const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
  writeFileSync(
    path.join(dir, "ultrapaint.config.json"),
    json({ designsDir: "designs" })
  );
  writeFileSync(
    path.join(canvas, "canvas.json"),
    json({ frames: {}, name: "Bench", version: 1 })
  );
  writeFileSync(
    path.join(canvas, "index.page.json"),
    json({ root: manyLayers(Number(args.layers)), version: 1 })
  );
  console.log(`${args.layers} layers written to ${dir}`);
};

interface TraceEvent {
  args?: {
    data?: { frames?: { parent?: string; processId: number }[] };
    name?: string;
  };
  dur?: number;
  name: string;
  ph: string;
  pid: number;
  tid: number;
}

/** The main thread's tasks while `act` runs, in ms, from a performance trace. */
const tasksOf = async (cdp: CDPSession, act: () => Promise<void>) => {
  const events: TraceEvent[] = [];
  const onData = (d: { value: object[] }) =>
    events.push(...(d.value as TraceEvent[]));
  cdp.on("Tracing.dataCollected", onData);
  await cdp.send("Tracing.start", {
    categories:
      "devtools.timeline,disabled-by-default-devtools.timeline,toplevel",
    transferMode: "ReportEvents",
  });
  await act();
  const done = new Promise((resolve) =>
    cdp.once("Tracing.tracingComplete", resolve)
  );
  await cdp.send("Tracing.end");
  await done;
  cdp.off("Tracing.dataCollected", onData);
  const pid = events
    .find((e) => e.name === "TracingStartedInBrowser")
    ?.args?.data?.frames?.find((f) => !f.parent)?.processId;
  const tid = events.find(
    (e) =>
      e.pid === pid &&
      e.name === "thread_name" &&
      e.args?.name === "CrRendererMain"
  )?.tid;
  return events
    .filter(
      (e) =>
        e.ph === "X" &&
        e.pid === pid &&
        e.tid === tid &&
        e.name === "ThreadControllerImpl::RunTask"
    )
    .map((e) => (e.dur ?? 0) / 1000);
};

const round = (n: number) => Math.round(n * 10) / 10;

const summary = (tasks: readonly number[]) => ({
  busyMs: Math.round(tasks.reduce((a, b) => a + b, 0)),
  longestMs: round(Math.max(0, ...tasks)),
  over: tasks.filter((t) => t > FRAME).length,
});

const TREE = '[role="tree"][aria-label="Layers"]';

/** The panel with every layer of the page listed, its first row on screen. */
const openLayers = async (page: Page, url: string) => {
  await page.goto(`${url}/?canvas=bench`, { waitUntil: "load" });
  await page
    .getByRole("button", { name: "Not now" })
    .click({ timeout: 1500 })
    // Asked only of a project the editor does not know yet.
    .catch(() => undefined);
  await page.getByRole("button", { exact: true, name: "Layers" }).click();
  await page.locator(TREE).waitFor();
  const more = page.getByRole("button", { name: "Expand one level" });
  // biome-ignore lint/performance/noAwaitInLoops: each level is opened once the last is drawn.
  while (await more.count()) {
    await more.click();
    await page.waitForTimeout(200);
  }
  await page.locator(TREE).evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.waitForTimeout(1000);
};

/** Where in the list the wheel is turned, as a share of its height: its start, middle and end. */
const PLACES = [0, 0.5, 0.95];
/** What a notch of a wheel scrolls, in px, and how many are turned at each place. */
const NOTCH = 120;
const NOTCHES = 40;

const jump = async (page: Page, share: number) => {
  await page.locator(TREE).evaluate((el, to) => {
    el.scrollTop = to * el.scrollHeight;
  }, share);
  await page.waitForTimeout(300);
};

/** Turns the wheel, a notch a frame. */
const wheel = async (page: Page) => {
  for (let i = 0; i < NOTCHES; i += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each notch is answered once it has scrolled.
    await page.mouse.wheel(0, NOTCH);
  }
};

/** How near the panel's top and bottom a row must be drawn, in px: a heading's height and more. */
const REACH = 80;

/** Throws where the list shows a blank: a scroll that draws no rows costs nothing. */
const checkDrawn = async (page: Page) => {
  await page.waitForTimeout(200);
  const filled = await page.locator(TREE).evaluate((el, reach) => {
    const list = el.getBoundingClientRect();
    const rows = [...el.querySelectorAll('[role="treeitem"]')].map((row) =>
      row.getBoundingClientRect()
    );
    const shows = (from: number, to: number) =>
      rows.some((row) => row.bottom > from && row.top < to);
    return (
      shows(list.top, list.top + reach) &&
      shows(list.bottom - reach, list.bottom)
    );
  }, REACH);
  if (!filled) {
    throw new Error("The list was scrolled and its rows were not drawn.");
  }
};

const measure = async (page: Page, cdp: CDPSession) => {
  const box = await page.locator(TREE).boundingBox();
  if (!box) {
    throw new Error("The Layers panel is not on screen.");
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const scroll: number[] = [];
  for (const place of PLACES) {
    // biome-ignore lint/performance/noAwaitInLoops: one place after the other.
    await jump(page, place);
    scroll.push(...(await tasksOf(cdp, () => wheel(page))));
    await checkDrawn(page);
  }
  await jump(page, 0);
  const rows = page.locator(`${TREE} [role="treeitem"]`);
  await rows.first().focus();
  const walk = await tasksOf(cdp, async () => {
    for (let i = 0; i < 60; i += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: a held key repeats, one press at a time.
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(FRAME * 2);
    }
  });
  await page.keyboard.press("Home");
  await page.waitForTimeout(200);
  const fold = await tasksOf(cdp, async () => {
    for (const key of ["ArrowLeft", "ArrowRight"]) {
      // biome-ignore lint/performance/noAwaitInLoops: opened once it is folded.
      await page.keyboard.press(key);
      await page.waitForTimeout(400);
    }
  });
  const select = await tasksOf(cdp, async () => {
    for (let i = 1; i <= 10; i += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: one click at a time.
      await rows.nth(i).click({ position: { x: 90, y: 14 } });
      await page.waitForTimeout(100);
    }
  });
  return {
    fold: summary(fold),
    rowsDrawn: await rows.count(),
    scroll: summary(scroll),
    select: summary(select),
    walk: summary(walk),
  };
};

const run = async (url: string) => {
  const profile = await mkdtemp(path.join(tmpdir(), "bench-layers-"));
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: chromePath(args.chrome),
    headless: true,
    viewport: { height: 1000, width: 1600 },
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    page.setDefaultTimeout(5000);
    const cdp = await context.newCDPSession(page);
    await openLayers(page, url);
    const results: unknown[] = [];
    for (let i = 0; i < Number(args.runs); i += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: runs at once would slow each other.
      const result = await measure(page, cdp);
      results.push(result);
      console.log(JSON.stringify(result));
    }
    if (args.out) {
      writeFileSync(args.out, `${JSON.stringify(results, null, 2)}\n`);
    }
  } finally {
    await context.close();
    await rm(profile, { force: true, recursive: true });
  }
};

if (args.write) {
  writeProject(path.resolve(args.write));
} else if (args.url) {
  await run(args.url.replace(/\/$/, ""));
} else {
  throw new Error("Pass --write <dir>, or --url of the editor to measure.");
}
