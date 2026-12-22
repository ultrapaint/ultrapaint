import { assert, describe, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { TestClock } from "effect/testing";
import { ServerUse } from "./server-use.ts";

describe("ServerUse (ADR 0005)", () => {
  it.effect(
    "is used while an editor holds it, and unused since the last one let go",
    () =>
      Effect.gen(function* () {
        const use = yield* ServerUse;
        yield* TestClock.adjust("3 seconds");
        assert.strictEqual(yield* use.unusedFor, 3000);
        const first = yield* Scope.make();
        const second = yield* Scope.make();
        yield* Scope.provide(use.hold, first);
        yield* Scope.provide(use.hold, second);
        yield* TestClock.adjust("1 minute");
        yield* Scope.close(first, Exit.void);
        yield* TestClock.adjust("1 minute");
        assert.strictEqual(yield* use.unusedFor, 0);
        yield* Scope.close(second, Exit.void);
        yield* TestClock.adjust("5 seconds");
        assert.strictEqual(yield* use.unusedFor, 5000);
      }).pipe(Effect.provide(ServerUse.layer))
  );

  it.effect(
    "is used for as long as an agent's request runs, a failed one included",
    () =>
      Effect.gen(function* () {
        const use = yield* ServerUse;
        const answered = yield* Deferred.make<void, string>();
        const request = yield* Effect.forkChild(
          Effect.exit(use.during(Deferred.await(answered))),
          { startImmediately: true }
        );
        yield* TestClock.adjust("10 minutes");
        assert.strictEqual(yield* use.unusedFor, 0);
        yield* Deferred.fail(answered, "refused");
        yield* Fiber.join(request);
        yield* TestClock.adjust("2 seconds");
        assert.strictEqual(yield* use.unusedFor, 2000);
      }).pipe(Effect.provide(ServerUse.layer))
  );
});
