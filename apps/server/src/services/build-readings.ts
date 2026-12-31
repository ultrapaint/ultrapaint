/**
 * The readings of a build, and which of them its design is held against (ADR 0017). A page longer
 * than its window is read as it opens and once scrolled through, for what it shows only then. But
 * scrolling changes some pages for good (a menu closes, a header stays small), and what it brought
 * is not always more than the design has, so the reading nearest the design is the build's. Two
 * readings are never mixed.
 */
import type { RecordedElement } from "@ultrapaint/contracts/screenshots";
import type { BuildCheck } from "@ultrapaint/design-checks/build-check";
import { Duration, Effect, Schema, type Scope } from "effect";
import { BrowserUnavailable } from "./picture-browser.ts";

/** A build that cannot be read: its address does not answer, or answers with an error. */
export class BuildUnreachable extends Schema.TaggedError<BuildUnreachable>()(
  "BuildUnreachable",
  { message: Schema.String }
) {}

/** A build as it showed at a view: every element, and its picture (`pictureOfBuild`). */
export interface BuildReading {
  readonly elements: readonly RecordedElement[];
  readonly png: Uint8Array;
  /** The address it showed, which a redirect (to a sign-in page) makes another than the one asked. */
  readonly url: string;
}

/** A build open in a tab, and settled. */
export interface OpenBuild {
  /** Its picture, taken last: the page may lay itself out otherwise after it. */
  readonly picture: Effect.Effect<Uint8Array, BrowserUnavailable>;
  /** Every element it shows now. */
  readonly record: Effect.Effect<
    readonly RecordedElement[],
    BrowserUnavailable
  >;
  /** `scrollThroughInBrowser`: how much it left out, or null for a page that fits in its window. */
  readonly scrollThrough: Effect.Effect<number | null, BrowserUnavailable>;
  /** `showBroughtInBrowser`: whether what the scrolling left out shows. */
  readonly showBrought: (
    shown: boolean
  ) => Effect.Effect<unknown, BrowserUnavailable>;
  readonly url: string;
}

/** What tells how near a design a build is. */
type Nearness = Pick<BuildCheck, "differences" | "paired">;

/** What the design's check says of a build's elements. */
export type Compare = (elements: BuildReading["elements"]) => Nearness;

/** How long a build has to be scrolled through and read: more than the page gives itself for it. */
const SCROLL = Duration.seconds(30);

/** How long a build has to be pictured, once it was scrolled through. */
const PICTURE = Duration.seconds(30);

/** Whether `a` is nearer the design: more of it is found in the build, or as much, with less to say. */
const nearer = (a: Nearness, b: Nearness) =>
  a.paired === b.paired
    ? a.differences.length < b.differences.length
    : a.paired > b.paired;

/** The elements of a build, and how near its design they are. */
interface Found {
  readonly check: Nearness;
  readonly elements: BuildReading["elements"];
}

/**
 * The build scrolled through: with what that brought left out, or shown, as is nearer the design.
 * A page that `"fits"` in its window has nowhere to go.
 */
const readScrolled = Effect.fnUntraced(function* (
  build: OpenBuild,
  compare: Compare
) {
  const leftOut = yield* build.scrollThrough;
  if (leftOut === null) {
    return "fits" as const;
  }
  const found = Effect.map(
    build.record,
    (elements): Found => ({ check: compare(elements), elements })
  );
  const without = yield* found;
  if (leftOut === 0 || without.check.differences.length === 0) {
    return without;
  }
  yield* build.showBrought(true);
  const whole = yield* found;
  if (nearer(whole.check, without.check)) {
    return whole;
  }
  yield* build.showBrought(false);
  return without;
});

/** The build `open` opens, read as `compare` finds it nearest its design. */
export const readBuild = Effect.fnUntraced(function* (
  open: Effect.Effect<
    OpenBuild,
    BuildUnreachable | BrowserUnavailable,
    Scope.Scope
  >,
  compare: Compare
) {
  const build = yield* open;
  const { url } = build;
  const opened = yield* build.record;
  const scrolled = yield* readScrolled(build, compare).pipe(
    Effect.timeout(SCROLL),
    // A page the scrolling broke (it went elsewhere, or stands still) is still a build as it opened.
    Effect.catchTags({
      BrowserUnavailable: () => Effect.succeed("broken" as const),
      TimeoutError: () => Effect.succeed("broken" as const),
    })
  );
  if (scrolled === "fits") {
    return { elements: opened, png: yield* build.picture, url };
  }
  const inTime = Effect.timeoutOrElse({
    duration: PICTURE,
    orElse: () =>
      Effect.fail(
        new BrowserUnavailable({
          message: `${url} was not pictured in ${Duration.toSeconds(PICTURE)} seconds`,
        })
      ),
  });
  const asItStands = (elements: BuildReading["elements"]) =>
    build.picture.pipe(
      inTime,
      Effect.map((png) => ({ elements, png, url }))
    );
  if (
    scrolled !== "broken" &&
    (scrolled.check.differences.length === 0 ||
      !nearer(compare(opened), scrolled.check))
  ) {
    return yield* asItStands(scrolled.elements);
  }
  // The page has been changed by now: as it opened, it is pictured in a tab of its own.
  const inATabOfItsOwn = open.pipe(
    Effect.flatMap(({ picture }) => picture),
    Effect.scoped,
    inTime,
    Effect.map((png) => ({ elements: opened, png, url }))
  );
  // A build that does not open twice is still checked, as the first tab shows it.
  const asTheTabShows = () =>
    asItStands(scrolled === "broken" ? opened : scrolled.elements);
  return yield* inATabOfItsOwn.pipe(
    Effect.catchTags({
      BrowserUnavailable: asTheTabShows,
      BuildUnreachable: asTheTabShows,
    })
  );
}, Effect.scoped);
