/** A build's picture (ADR 0017) where Chrome does not draw the whole page: its window does. */
import { assert, describe, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { pictureOfBuild } from "./services/build-picture.ts";
import { BrowserUnavailable } from "./services/picture-browser.ts";

const VIEW = { height: 900, width: 1440 };

/** A tab holding a page 3,000 px tall, whose picture past the window is `whole`. */
const aTab = (whole: Effect.Effect<unknown, BrowserUnavailable>) => ({
  run: () => Effect.succeed({ x: 0, y: 0 }),
  send: (method: string, params: object = {}) => {
    if (method === "Page.getLayoutMetrics") {
      return Effect.succeed({
        cssContentSize: { height: 3000 },
        cssLayoutViewport: { pageX: 0, pageY: 0 },
      });
    }
    return "clip" in params ? whole : Effect.succeed({ data: btoa("window") });
  },
});

const said = (png: Uint8Array) => Buffer.from(png).toString();

describe("the picture of a build longer than the window", () => {
  it.effect("is its window where Chrome refuses the whole page", () =>
    Effect.gen(function* () {
      const refused = new BrowserUnavailable({ message: "too tall" });
      const png = yield* pictureOfBuild(aTab(Effect.fail(refused)), VIEW);
      assert.strictEqual(said(png), "window");
    })
  );

  it.effect("is its window where the whole page is not drawn in time", () =>
    Effect.gen(function* () {
      const taken = yield* Effect.forkChild(
        pictureOfBuild(aTab(Effect.never), VIEW),
        { startImmediately: true }
      );
      yield* TestClock.adjust("15 seconds");
      assert.strictEqual(said(yield* Fiber.join(taken)), "window");
    })
  );
});
