import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { type BoardData, renderBoard, writeBoard } from "./board.ts";
import { Catalog } from "./catalog.ts";
import { Hq, type Page } from "./hq.ts";
import { type Job, JobQueue } from "./job-queue.ts";
import { Quota } from "./quota.ts";
import { SystemdUnits } from "./systemd-units.ts";
import { TestData } from "./test-data.ts";

const withHq = (shown: Page[]) =>
  Layer.mergeAll(
    JobQueue.layer,
    Catalog.layer,
    SystemdUnits.layerTest(new Set()),
    Hq.layerTest(shown),
    Quota.layerTest({ week: 20 })
  ).pipe(Layer.provideMerge(TestData));

const AT = "2026-12-03T11:00:00.000Z";

const job = (fields: Partial<Job>): Job => ({
  aspects: [],
  created: "2026-12-03T10:00:00.000Z",
  dir: null,
  done: null,
  ended: null,
  estimate: null,
  id: "job",
  kind: "other",
  note: null,
  priority: 3,
  source: null,
  spent: null,
  started: null,
  status: "queued",
  title: "A job",
  total: null,
  unit: null,
  unitSeen: false,
  ...fields,
});

const board = (fields: Partial<BoardData>): BoardData => ({
  counts: [{ items: 10, kind: "screen", read: 4, source: "gallery-b" }],
  coverage: [{ aspect: "surfaces", items: 4, source: "gallery-b" }],
  gaps: { byStatus: {}, open: [], testing: [] },
  jobs: [],
  quota: {},
  ...fields,
});

describe("the board", () => {
  it("shows a running job's progress", () => {
    const html = renderBoard(
      board({ jobs: [job({ done: 3, status: "running", total: 4 })] }),
      AT
    );
    assert.include(html, "3 / 4 · 75%");
  });

  it("escapes what a job's title holds", () => {
    const html = renderBoard(
      board({ jobs: [job({ title: "Surfaces <phone>" })] }),
      AT
    );
    assert.include(html, "Surfaces &lt;phone&gt;");
  });

  it("says, in each cell of what was read, how many of the source's items", () => {
    assert.include(
      renderBoard(board({}), AT),
      'title="gallery-b · surfaces: 4 of 10 read"'
    );
  });

  it("declares only its own colour names, so HQ's theme cannot repaint it", () => {
    const declared = [
      ...renderBoard(board({}), AT).matchAll(/(--[\w-]+)\s*:/g),
    ].map(([, name]) => name);
    assert.isNotEmpty(declared);
    assert.deepStrictEqual(
      declared.filter((name) => !name?.startsWith("--board-")),
      []
    );
  });

  it("shades each cell by a step class that holds its own text colour", () => {
    const html = renderBoard(board({}), AT);
    assert.include(html, 'class="cell q2"');
    assert.notInclude(html, 'style="background');
  });

  it("shows the week's quota against the person's stop", () => {
    const html = renderBoard(
      board({ quota: { stop: 60, usage: { week: 34.4 } } }),
      AT
    );
    assert.include(html, "34%");
    assert.include(html, "26 pt to the stop at 60%");
  });

  it("says the quota is unread when Claude's usage could not be read", () => {
    assert.include(
      renderBoard(board({ quota: { stop: 60 } }), AT),
      "Claude's usage could not be read"
    );
  });

  it("lists the gaps waiting for a round", () => {
    const html = renderBoard(
      board({
        gaps: {
          byStatus: { open: 1 },
          open: [{ id: "g128", title: "Muted text on tinted surfaces" }],
          testing: [],
        },
      }),
      AT
    );
    assert.include(html, "Waiting for a round");
    assert.include(html, "<b>g128</b> Muted text on tinted surfaces");
  });

  it.effect(
    "is shown in HQ once, then again only when something on it changed",
    () => {
      const shown: Page[] = [];
      return Effect.gen(function* () {
        yield* writeBoard(true);
        yield* writeBoard(true);
        const queue = yield* JobQueue;
        yield* queue.add("next", { title: "Next" });
        yield* writeBoard(true);
        assert.deepStrictEqual(
          shown.map((p) => p.id),
          ["page-1", "page-1"]
        );
      }).pipe(Effect.provide(withHq(shown)));
    }
  );

  it.effect(
    "is shown in HQ again after half an hour, though nothing changed",
    () => {
      const shown: Page[] = [];
      return Effect.gen(function* () {
        yield* writeBoard(true);
        yield* TestClock.adjust("31 minutes");
        yield* writeBoard(true);
        assert.strictEqual(shown.length, 2);
      }).pipe(Effect.provide(withHq(shown)));
    }
  );
});
