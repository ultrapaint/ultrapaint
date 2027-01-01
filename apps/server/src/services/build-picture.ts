/**
 * The picture of a build the check stands beside its design's (ADR 0017): the build's page from
 * its top to its end, or as far down as a picture goes, laid out as its elements were read, so each
 * number of the check is on the part it is about. The window is not made taller for it, which would
 * lay the page out anew: a `100vh` part would grow, and a bar held at the window's end would move.
 * Where the browser does not draw the whole page, the picture is its window.
 */
import {
  carryBackdropsInBrowser,
  keepSteadyInBrowser,
  returnBackdropsInBrowser,
} from "@ultrapaint/design-checks/pictures";
import { holdAnimationsInBrowser } from "@ultrapaint/design-checks/still";
import { Duration, Effect, Schema } from "effect";
import { BrowserUnavailable } from "./picture-browser.ts";

/** The tab a build is open in, as its picture needs it. */
interface BuildTab {
  /** A function run in the page, as from its console: its answer. */
  readonly run: (
    fn: () => unknown
  ) => Effect.Effect<unknown, BrowserUnavailable>;
  /** A command of the DevTools protocol, to this tab. */
  readonly send: (
    method: string,
    params?: object
  ) => Effect.Effect<unknown, BrowserUnavailable>;
}

/**
 * How far down a build's picture goes, in CSS pixels, beside a design that is not longer still, so
 * that a list that never ends has a picture. It is about as far as two desktop pages side by side
 * are wide: a phone's design beside a longer build is then about as large, once the two are shown
 * whole, as a desktop's.
 */
const TALLEST = 3000;

/** How long the browser has to draw the whole page, before its window has to do. */
const DRAW = Duration.seconds(15);

const decodeMetrics = Schema.decodeUnknownEffect(
  Schema.Struct({
    cssContentSize: Schema.Struct({ height: Schema.Number }),
    cssLayoutViewport: Schema.Struct({
      pageX: Schema.Number,
      pageY: Schema.Number,
    }),
  })
);
const decodeScrolled = Schema.decodeUnknownEffect(
  Schema.Struct({ x: Schema.Number, y: Schema.Number })
);
const decodeShot = Schema.decodeUnknownEffect(
  Schema.Struct({ data: Schema.String })
);

const capture = Effect.fnUntraced(function* (
  tab: BuildTab,
  beyond: object = {}
) {
  yield* tab.run(holdAnimationsInBrowser);
  const shot = yield* tab.send("Page.captureScreenshot", {
    format: "png",
    ...beyond,
  });
  const { data } = yield* decodeShot(shot).pipe(
    Effect.mapError(
      () =>
        new BrowserUnavailable({
          message: "the check's browser made no picture of the build",
        })
    )
  );
  return new Uint8Array(Buffer.from(data, "base64"));
});

/** The view a build is read at, and the height of the design's picture its own goes beside. */
export interface PicturedView {
  /** Where it is known. A list the build grew as it was scrolled through is read as far as it too. */
  readonly designHeight?: number | undefined;
  readonly height: number;
  readonly width: number;
}

/** How far down a view's picture goes: to `TALLEST`, or a window past the design's end if further. */
export const pictureEnd = (view: PicturedView) =>
  Math.max(TALLEST, (view.designHeight ?? 0) + view.height);

/** The whole page, down to where its picture ends (`pictureEnd`). */
const wholePage = Effect.fnUntraced(function* (
  tab: BuildTab,
  view: PicturedView
) {
  const page = yield* tab
    .send("Page.getLayoutMetrics")
    .pipe(Effect.flatMap(decodeMetrics));
  if (page.cssContentSize.height <= view.height) {
    return yield* capture(tab);
  }
  yield* tab.run(keepSteadyInBrowser);
  yield* tab.run(carryBackdropsInBrowser);
  const scrolled = yield* tab
    .run(() => ({ x: window.scrollX, y: window.scrollY }))
    .pipe(Effect.flatMap(decodeScrolled));
  // Where the window stands before anything scrolls it, which the elements' places are measured
  // from: not the page's left edge on a right-to-left page wider than the window.
  const x = page.cssLayoutViewport.pageX - scrolled.x;
  const y = page.cssLayoutViewport.pageY - scrolled.y;
  return yield* capture(tab, {
    captureBeyondViewport: true,
    clip: {
      height: Math.min(page.cssContentSize.height - y, pictureEnd(view)),
      scale: 1,
      width: view.width,
      x,
      y,
    },
  });
});

/**
 * The picture of the build open in a tab: its whole page, or its window where that is all there is
 * or all Chrome draws in time. Taken last, as nothing is read of the page after it.
 */
export const pictureOfBuild = (tab: BuildTab, view: PicturedView) =>
  wholePage(tab, view).pipe(
    Effect.timeout(DRAW),
    // Refused, late or answered oddly, the whole page is not worth the check: the window is still
    // a picture, with its backdrops where the page has them, and a browser that is gone fails that
    // one too.
    Effect.catch(() =>
      tab
        .run(returnBackdropsInBrowser)
        .pipe(Effect.ignore, Effect.andThen(capture(tab)))
    )
  );
