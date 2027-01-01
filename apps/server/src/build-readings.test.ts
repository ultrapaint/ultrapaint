import { assert, describe, it } from "@effect/vitest";
import type { RecordedElement } from "@ultrapaint/contracts/screenshots";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import {
  BuildUnreachable,
  type OpenBuild,
  readBuild,
} from "./services/build-readings.ts";
import { BrowserUnavailable } from "./services/picture-browser.ts";

const MENU: RecordedElement = {
  color: "#000000",
  depth: 0,
  flow: "block",
  fontFamily: "sans-serif",
  fontSize: 16,
  fontWeight: 400,
  height: 24,
  parent: -1,
  radius: 0,
  tag: "div",
  text: "Sign out",
  width: 80,
  x: 0,
  y: 0,
};

const PICTURE = new Uint8Array([1]);

/** Another element of the build, of these words. */
const saying = (text: string): RecordedElement => ({ ...MENU, text });

describe("the readings of a build", () => {
  it.effect(
    "reads a build that scrolling broke, and that opens only once, as it opened",
    () =>
      Effect.gen(function* () {
        let opened = 0;
        const open = Effect.suspend(() => {
          opened += 1;
          return opened === 1
            ? Effect.succeed({
                picture: Effect.succeed(PICTURE),
                record: Effect.succeed([MENU]),
                scrollThrough: Effect.fail(
                  new BrowserUnavailable({ message: "the page is gone" })
                ),
                showBrought: () => Effect.void,
                showHiddenAgain: Effect.succeed(null),
                url: "http://berths.test/",
              } satisfies OpenBuild)
            : Effect.fail(new BuildUnreachable({ message: "it is busy" }));
        });
        const read = yield* readBuild(open, () => ({
          differences: [],
          paired: 0,
        }));
        assert.deepStrictEqual(read, {
          elements: [MENU],
          png: PICTURE,
          url: "http://berths.test/",
        });
      })
  );

  it.effect(
    "pictures a build that scrolling broke, and that stands still as it opens again, as its first tab shows it",
    () =>
      Effect.gen(function* () {
        let opened = 0;
        const open = Effect.suspend(() => {
          opened += 1;
          return opened === 1
            ? Effect.succeed({
                picture: Effect.succeed(PICTURE),
                record: Effect.succeed([MENU]),
                scrollThrough: Effect.fail(
                  new BrowserUnavailable({ message: "the page is gone" })
                ),
                showBrought: () => Effect.void,
                showHiddenAgain: Effect.succeed(null),
                url: "http://berths.test/",
              } satisfies OpenBuild)
            : Effect.never;
        });
        const reading = yield* Effect.forkChild(
          readBuild(open, () => ({ differences: [], paired: 0 }))
        );
        yield* TestClock.adjust("30 seconds");
        const read = reading.pollUnsafe();
        assert.isDefined(read, "it still waits for the second tab");
        assert.deepStrictEqual(yield* Fiber.join(reading), {
          elements: [MENU],
          png: PICTURE,
          url: "http://berths.test/",
        });
      })
  );

  /** A build that is read with what hid again shown: as it opens, scrolled through, and so. */
  const hidingAgain = (
    shown: readonly RecordedElement[],
    showHiddenAgain: OpenBuild["showHiddenAgain"] = Effect.succeed(0)
  ) => {
    let opened = 0;
    return Effect.sync(() => {
      opened += 1;
      const tab = opened;
      let stands = "opened";
      let now: readonly RecordedElement[] = [MENU];
      return {
        picture: Effect.sync(() =>
          new TextEncoder().encode(`tab ${tab}, ${stands}`)
        ),
        record: Effect.sync(() => now),
        scrollThrough: Effect.sync(() => {
          stands = "scrolled";
          now = [MENU, saying("Berths")];
          return 0;
        }),
        showBrought: () => Effect.void,
        showHiddenAgain: Effect.tap(showHiddenAgain, (leftOut) =>
          Effect.sync(() => {
            if (leftOut !== null) {
              stands = "shown";
              now = shown;
            }
          })
        ),
        url: "http://berths.test/",
      } satisfies OpenBuild;
    });
  };
  /** A design of a menu, berths and boats. */
  const compare = (elements: readonly RecordedElement[]) => {
    const missing = ["Sign out", "Berths", "Boats"].filter(
      (text) => !elements.some((e) => e.text === text)
    );
    return {
      differences: missing.map((text) => ({
        alike: [],
        build: "",
        design: text,
        kind: "missing" as const,
        knockOns: [],
        what: "element",
      })),
      paired: 3 - missing.length,
    };
  };

  for (const [how, open, pictured, texts] of [
    [
      "with what hid again shown, where that is nearer its design",
      hidingAgain([MENU, saying("Berths"), saying("Boats")]),
      "tab 1, shown",
      ["Sign out", "Berths", "Boats"],
    ],
    [
      "as scrolled through, where having it shown took something else away",
      hidingAgain([saying("Berths"), saying("Boats")]),
      "tab 2, scrolled",
      ["Sign out", "Berths"],
    ],
    [
      "as scrolled through, where having it shown broke the page",
      hidingAgain(
        [],
        Effect.fail(new BrowserUnavailable({ message: "the page is gone" }))
      ),
      "tab 2, scrolled",
      ["Sign out", "Berths"],
    ],
    [
      "as scrolled through, where nothing hid again",
      hidingAgain([], Effect.succeed(null)),
      "tab 1, scrolled",
      ["Sign out", "Berths"],
    ],
  ] as const) {
    it.effect(`reads and pictures a build ${how}`, () =>
      Effect.gen(function* () {
        const { elements, png } = yield* readBuild(open, compare);
        assert.deepStrictEqual(
          elements.map(({ text }) => text),
          [...texts]
        );
        assert.strictEqual(new TextDecoder().decode(png), pictured);
      })
    );
  }
});
