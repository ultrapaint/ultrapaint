import { it, type Vitest } from "@effect/vitest";
import type { Effect, Scope } from "effect";
import type { TestContext } from "vitest";

/**
 * The cap on a slow test: one that starts a real process, builds a server's world or draws a
 * whole page (docs/TESTING.md rule 7). On a loaded machine that takes seconds, so vitest's 5 s
 * cap failed tests that were only slow. It catches a test that hangs; it measures nothing.
 */
export const SLOW_TEST_TIMEOUT_MS = 30_000;

/** A test of `it.effect`'s or `it.live`'s, capped for a slow one unless it names its own limit. */
type SlowTest = <A, E>(
  name: string,
  body: (ctx: TestContext) => Effect.Effect<A, E, Scope.Scope>,
  timeout?: number
) => void;

const capped =
  (test: Vitest.Test<Scope.Scope>): SlowTest =>
  (name, body, timeout = SLOW_TEST_TIMEOUT_MS) =>
    test(name, body, timeout);

const slow = (test: Vitest.Tester<Scope.Scope>) =>
  Object.assign(capped(test), {
    skipIf: (condition: unknown) => capped(test.skipIf(condition)),
  });

/**
 * `it`, for the tests of a file that start a real process or build a server's world in their
 * body (`withProject`, `inAProject`, a `ProjectTest` they provide): the same `effect` and `live`,
 * with the cap of a slow test. Such a file imports it as its `it`; a world built for each test by
 * `perTest` or `eachTest` has the cap already.
 */
export const slowIt = { effect: slow(it.effect), live: slow(it.live) };
