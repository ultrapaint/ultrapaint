import { assert, describe, it } from "@effect/vitest";
import { Context, Effect, Layer } from "effect";
import type { RunnerTestCase, RunnerTestSuite } from "vitest";
import { perTest } from "./each-test.ts";
import { slowIt } from "./slow-it.ts";

/** A world small enough to build here: what is under test is the cap, never the world. */
const World = Context.Service<number>("ultrapaint/server/slow-it.test/World");
const built = Layer.succeed(World, 1);

const onTestClock = perTest(built);
const onRealClock = perTest(built, { realClock: "its cap is under test" });

/** The cap vitest gave each test beside this one, by the test's name. */
const capsBeside = (test: Readonly<RunnerTestCase>) =>
  Object.fromEntries(
    ((test.suite as RunnerTestSuite | undefined)?.tasks ?? []).flatMap(
      (task) =>
        task.type === "test" && task.name !== test.name
          ? [[task.name, task.timeout]]
          : []
    )
  );

describe("the cap on a slow test", () => {
  describe("in a world of its own", () => {
    onTestClock.effect("on the test clock", () => World);
    onRealClock.effect("on the real clock", () => World);
    onTestClock.effect("with a limit of its own", () => World, 60_000);
    onRealClock.effect("with one, on the real clock", () => World, 7000);

    it("is 30 s whichever the clock, unless the test names one", ({ task }) => {
      assert.deepStrictEqual(capsBeside(task), {
        "on the real clock": 30_000,
        "on the test clock": 30_000,
        "with a limit of its own": 60_000,
        "with one, on the real clock": 7000,
      });
    });
  });

  describe("in a world its body builds", () => {
    slowIt.effect("on the test clock", () => Effect.void);
    // real clock: only its cap is under test, and it waits for nothing.
    slowIt.live("on the real clock", () => Effect.void);
    // real clock: as above.
    slowIt.live.skipIf(false)("where the platform has it", () => Effect.void);
    slowIt.effect("with a limit of its own", () => Effect.void, 60_000);

    it("is 30 s whichever the clock, unless the test names one", ({ task }) => {
      assert.deepStrictEqual(capsBeside(task), {
        "on the real clock": 30_000,
        "on the test clock": 30_000,
        "where the platform has it": 30_000,
        "with a limit of its own": 60_000,
      });
    });
  });
});
