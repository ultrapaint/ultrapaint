import { assert, describe, it } from "@effect/vitest";
import type { RecordedElement } from "@ultrapaint/contracts/screenshots";
import { Effect } from "effect";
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
});
