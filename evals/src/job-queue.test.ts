import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";
import { Catalog, scan } from "./catalog.ts";
import { JobQueue, refreshJobs, settle } from "./job-queue.ts";
import { SystemdUnits } from "./systemd-units.ts";
import { TestData, writeData } from "./test-data.ts";

const withUnits = (running: ReadonlySet<string>) =>
  Layer.mergeAll(
    JobQueue.layer,
    Catalog.layer,
    SystemdUnits.layerTest(running)
  ).pipe(Layer.provideMerge(TestData));

const runningJob = {
  done: 1,
  status: "running",
  total: 4,
  unitSeen: true,
} as const;

describe("settle", () => {
  it("starts a queued job when its unit runs", () => {
    assert.deepStrictEqual(
      settle(
        { done: null, status: "queued", total: 4, unitSeen: false },
        { done: 0, running: true }
      ),
      { status: "running", unitSeen: true }
    );
  });

  it("ends a running job whose unit ended as done when its count is reached", () => {
    assert.deepStrictEqual(settle(runningJob, { done: 4, running: false }), {
      status: "done",
    });
  });

  it("ends a running job whose unit ended before its count as stopped", () => {
    assert.deepStrictEqual(settle(runningJob, { done: 3, running: false }), {
      status: "stopped",
    });
  });

  it("leaves a job set running by hand alone while its unit was never seen", () => {
    assert.deepStrictEqual(
      settle(
        { done: null, status: "running", total: null, unitSeen: false },
        { done: 2, running: false }
      ),
      {}
    );
  });

  it("runs a stopped round again when its unit is started again", () => {
    assert.deepStrictEqual(
      settle(
        { done: 2, status: "stopped", total: 4, unitSeen: true },
        { done: 2, running: true }
      ),
      { status: "running", unitSeen: true }
    );
  });

  it("ends a queued job whose count grew while its unit was never seen running", () => {
    assert.deepStrictEqual(
      settle(
        { done: 0, status: "queued", total: 4, unitSeen: false },
        { done: 4, running: false }
      ),
      { status: "done", unitSeen: true }
    );
  });
});

describe("the queue", () => {
  it.effect("lists running jobs first, then queued ones by priority", () =>
    Effect.gen(function* () {
      const queue = yield* JobQueue;
      yield* queue.add("later", { priority: 4, title: "Later" });
      yield* TestClock.adjust("1 second");
      yield* queue.add("first", { priority: 1, title: "First" });
      yield* TestClock.adjust("1 second");
      yield* queue.add("now", { status: "running", title: "Now" });
      assert.deepStrictEqual(
        (yield* queue.list).map((j) => [j.id, j.status]),
        [
          ["now", "running"],
          ["first", "queued"],
          ["later", "queued"],
        ]
      );
    }).pipe(Effect.provide(withUnits(new Set())))
  );

  it.effect("names a round's folder and unit after it", () =>
    Effect.gen(function* () {
      const queue = yield* JobQueue;
      const job = yield* queue.add("g128", { kind: "round", title: "Gaps" });
      assert.deepStrictEqual([job.dir, job.unit], ["runs/g128", "lab-g128"]);
    }).pipe(Effect.provide(withUnits(new Set())))
  );

  it.effect("stamps a job's end when it is set done", () =>
    Effect.gen(function* () {
      const queue = yield* JobQueue;
      yield* queue.add("g128", { kind: "round", title: "Gaps" });
      yield* TestClock.adjust("1 hour");
      const done = yield* queue.set("g128", { status: "done" });
      assert.strictEqual(done.ended, "1970-01-01T01:00:00.000Z");
    }).pipe(Effect.provide(withUnits(new Set())))
  );

  it.effect("keeps the person's stop, once set", () =>
    Effect.gen(function* () {
      const queue = yield* JobQueue;
      assert.isTrue(Option.isNone(yield* queue.stop));
      yield* queue.setStop(60);
      assert.deepStrictEqual(yield* queue.stop, Option.some(60));
    }).pipe(Effect.provide(withUnits(new Set())))
  );

  it.effect("follows a round's unit and counts its judged runs", () =>
    Effect.gen(function* () {
      const queue = yield* JobQueue;
      yield* queue.add("r1", { kind: "round", title: "A round", total: 2 });
      yield* writeData({ "runs/r1/ref/run-1/judge.json": {} });
      yield* refreshJobs();
      const running = Option.getOrThrow(yield* queue.get("r1"));
      assert.deepStrictEqual([running.status, running.done], ["running", 1]);
    }).pipe(Effect.provide(withUnits(new Set(["lab-r1"]))))
  );

  it.effect("ends a round that ran between two looks at the queue", () =>
    Effect.gen(function* () {
      const queue = yield* JobQueue;
      yield* queue.add("r1", { kind: "round", title: "A round", total: 1 });
      yield* refreshJobs();
      yield* writeData({ "runs/r1/ref/run-1/judge.json": {} });
      yield* refreshJobs();
      const ended = Option.getOrThrow(yield* queue.get("r1"));
      assert.deepStrictEqual([ended.status, ended.done], ["done", 1]);
    }).pipe(Effect.provide(withUnits(new Set())))
  );

  it.effect("reads a study's notes into the catalog when its unit ends", () =>
    Effect.gen(function* () {
      yield* writeData({
        "screens/gallery-b/images/s1.png": "",
        "screens/gallery-b/images/s2.png": "",
      });
      yield* scan();
      const queue = yield* JobQueue;
      yield* queue.add("surfaces", {
        aspects: ["surfaces"],
        kind: "read",
        status: "running",
        title: "Surfaces of phone screens",
        total: 2,
      });
      yield* queue.set("surfaces", { unitSeen: true });
      yield* writeData({
        "studies/surfaces/notes/gallery-b__s1.json": { surfaces: { count: 3 } },
        "studies/surfaces/notes/gallery-b__s2.json": { surfaces: { count: 2 } },
      });
      yield* refreshJobs();
      const catalog = yield* Catalog;
      assert.isEmpty(
        yield* catalog.fresh({ aspect: "surfaces", limit: 10, purpose: "read" })
      );
    }).pipe(Effect.provide(withUnits(new Set())))
  );
});
