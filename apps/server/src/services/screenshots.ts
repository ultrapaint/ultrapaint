/**
 * Pictures of nodes, for agents that want to see what they made (ADR 0008).
 *
 * A picture is drawn by the editor's preview, which draws with the design's look, its components
 * and design system. So a picture is asked of every editor that is open, and the first to draw it
 * answers. An editor that cannot (its preview is not running) says why, and the request fails only
 * once every editor asked has said so. While no editor is open, the server's own browser draws it
 * (`PictureBrowser`), on the editor's picture page, with the same code.
 *
 * An editor that does not answer at all has a preview that is still starting, before any picture
 * was drawn, or one that stopped drawing, after one was. Stopped, it is still asked, so one that
 * recovered answers, but it is waited for only a few seconds until a picture is drawn again: a
 * review of many pages then loses seconds, not minutes, and the agent learns at once to ask the
 * person to reload the editor.
 */
import type { Page } from "@ultrapaint/contracts/pages";
import type {
  PictureLayers,
  RecordedElement,
  RenderedFinding,
  ScreenshotRequest,
  ScreenshotResult,
} from "@ultrapaint/contracts/screenshots";
import {
  Context,
  Deferred,
  Duration,
  Effect,
  Layer,
  PubSub,
  Schema,
  Stream,
  SubscriptionRef,
} from "effect";
import { EventBus } from "../events.ts";
import { makeId } from "../ids.ts";
import { PNG_DATA_URL } from "../png-text.ts";
import { PictureBrowser } from "./picture-browser.ts";

export class ScreenshotFailure extends Schema.TaggedError<ScreenshotFailure>()(
  "ScreenshotFailure",
  {
    /**
     * The editors answered that they could not draw this one: another node may still be drawn.
     * Absent when nothing could draw it or nothing answered in time, which stops every picture.
     */
    drawsOthers: Schema.optional(Schema.Boolean),
    message: Schema.String,
    /**
     * No editor is open and the server's browser could not be had: the message says why and what
     * to install.
     */
    noBrowser: Schema.optional(Schema.Boolean),
  }
) {}

/** A picture, and the images it could not draw, by the design's `src` or `url()` (ADR 0008). */
export interface Picture {
  /** What the asker is told beside it: that a browser was downloaded to draw it. */
  readonly note?: string;
  readonly png: Uint8Array;
  readonly undrawn: readonly string[];
}

/**
 * The line beside a picture: what it shows, and the images it could not draw (ADR 0008), so a
 * place left empty or grey is not read as the design.
 */
export const whatItShows = (what: string, { note, undrawn }: Picture) =>
  [
    what,
    ...(undrawn.length > 0
      ? [
          `Images that could not be fetched, drawn empty (a mask, a tinted icon) or grey, not as designed: ${undrawn.join(", ")}`,
        ]
      : []),
    ...(note === undefined ? [] : [note]),
  ].join("\n");

/** What a page's picture shows, as its caption says it: `/orders at 1440px wide, in dark`. */
export const pageShown = (
  { file, route }: Pick<Page, "file" | "route">,
  width: number,
  theme: string | undefined
) =>
  `${route ?? file} at ${width}px wide${theme === undefined ? "" : `, in ${theme}`}`;

/** A picture, and what the checks measured on it when they were asked for (ADR 0020). */
export interface CheckedPicture extends Picture {
  readonly findings: readonly RenderedFinding[];
}

/** A picture of a page, and every element of it as drawn, for the build check (ADR 0017). */
export interface RecordedPicture extends Picture {
  readonly elements: readonly RecordedElement[];
}

/** A picture, and where each of its layers is in it (ADR 0008). */
export interface LayeredPicture extends Picture {
  /** Absent when the editor that drew it did not say: one open since before it could. */
  readonly layers?: PictureLayers;
}

/** Whatever an answer carried. */
interface Drawn extends CheckedPicture, LayeredPicture {
  readonly elements?: readonly RecordedElement[];
}

/** What a capture is asked: the request, less what each capture sets itself. */
export type Asked = Omit<
  ScreenshotRequest,
  "requestId" | "checks" | "elements" | "layers"
>;

/**
 * What the editors' preview is doing, as the answers show: starting, until it draws a picture;
 * drawing; or stalled, once a request went unanswered after it drew, until it draws again.
 */
type PreviewState = "starting" | "drawing" | "stalled";

/** How long a picture is waited for: from a preview that draws, or may still be starting. */
const WAIT_SECONDS = 30;
/** From a preview that stopped drawing, long enough for one that recovered to answer. */
const STALLED_WAIT_SECONDS = 5;

const STARTING = `the editor did not draw it in ${WAIT_SECONDS} seconds; its preview may still be starting`;
const STALLED =
  "the editor's preview has stopped drawing pictures; ask the person to reload the editor";
/** How long the server's browser takes to open its picture page, past starting. */
const OPENING_SECONDS = 30;

interface Pending {
  readonly deferred: Deferred.Deferred<Drawn, ScreenshotFailure>;
  readonly problems: string[];
  /** Editors asked that have not answered yet. */
  waiting: number;
}

export class Screenshots extends Context.Service<
  Screenshots,
  {
    /** A PNG of the node, drawn by one of the open editors, else by the server's browser. */
    readonly capture: (
      request: Asked
    ) => Effect.Effect<Picture, ScreenshotFailure>;
    /**
     * A PNG of the page for the review, with what the editor's checks measured on the page it
     * drew (ADR 0020): none from an editor that does not measure, or whose measuring failed.
     */
    readonly captureChecked: (
      request: Asked
    ) => Effect.Effect<CheckedPicture, ScreenshotFailure>;
    /**
     * A PNG of the page, with every element of it as the editor drew it, for the build check
     * (ADR 0017). Fails when the editor that drew it did not record them.
     */
    readonly captureElements: (
      request: Asked
    ) => Effect.Effect<RecordedPicture, ScreenshotFailure>;
    /** A PNG of the node, with where each of its layers is in it (ADR 0008). */
    readonly captureLayers: (
      request: Asked
    ) => Effect.Effect<LayeredPicture, ScreenshotFailure>;
    /** An editor's or the picture page's answer to a request. One nobody waits for is dropped. */
    readonly deliver: (result: ScreenshotResult) => Effect.Effect<void>;
    /** How many editors can draw, now and whenever that changes. */
    readonly editors: Stream.Stream<number>;
    /**
     * The requests the server's browser is to draw, for its picture page: asked only while no
     * editor is open.
     */
    readonly pictureRequests: Stream.Stream<ScreenshotRequest>;
    /** The requests, for one editor: while it listens, it counts as able to answer. */
    readonly requests: Stream.Stream<ScreenshotRequest>;
  }
>()("ultrapaint/server/Screenshots") {
  static readonly layer = Layer.effect(
    Screenshots,
    Effect.gen(function* () {
      const events = yield* EventBus;
      const browser = yield* PictureBrowser;
      const pending = new Map<string, Pending>();
      const editors = yield* SubscriptionRef.make(0);
      /** Picture pages listening: the server's browser's, once it opened it. */
      const drawers = yield* SubscriptionRef.make(0);
      const toDraw = yield* Effect.acquireRelease(
        PubSub.unbounded<ScreenshotRequest>(),
        PubSub.shutdown
      );
      /** Since an editor last started listening: one reloaded may be starting again. */
      let preview: PreviewState = "starting";

      const requests = Stream.unwrap(
        Effect.as(
          Effect.acquireRelease(
            Effect.gen(function* () {
              preview = "starting";
              yield* SubscriptionRef.update(editors, (n) => n + 1);
            }),
            () => SubscriptionRef.update(editors, (n) => n - 1)
          ),
          events.follow("screenshot")
        )
      );

      // Subscribed before it is counted: a request sent once it counts reaches it.
      const pictureRequests = Stream.unwrap(
        Effect.gen(function* () {
          const subscription = yield* PubSub.subscribe(toDraw);
          yield* Effect.acquireRelease(
            SubscriptionRef.update(drawers, (n) => n + 1),
            () => SubscriptionRef.update(drawers, (n) => n - 1)
          );
          return Stream.fromSubscription(subscription);
        })
      );

      /** Sends the request to `count` drawers with `send`, and waits for the first picture. */
      const firstPicture = Effect.fnUntraced(function* (
        request: Omit<ScreenshotRequest, "requestId">,
        count: number,
        send: (request: ScreenshotRequest) => Effect.Effect<unknown>
      ) {
        const requestId = yield* makeId("shot");
        const deferred = yield* Deferred.make<Drawn, ScreenshotFailure>();
        pending.set(requestId, { deferred, problems: [], waiting: count });
        yield* send({ ...request, requestId });
        return yield* Deferred.await(deferred).pipe(
          Effect.ensuring(Effect.sync(() => pending.delete(requestId)))
        );
      });

      /**
       * Drawn by the server's browser, started for it when it is not running: it is held while it
       * draws, so its quiet minute starts after the last picture.
       */
      const inBrowser = Effect.fnUntraced(function* (
        request: Omit<ScreenshotRequest, "requestId">
      ) {
        const held = yield* browser.hold.pipe(
          Effect.mapError(
            ({ message }) => new ScreenshotFailure({ message, noBrowser: true })
          )
        );
        /** `effect`, or the browser did not do `what` in `seconds`. */
        const within =
          (seconds: number, what: string) =>
          <A, E>(effect: Effect.Effect<A, E>) =>
            Effect.timeoutOrElse(effect, {
              duration: Duration.seconds(seconds),
              orElse: () =>
                Effect.fail(
                  new ScreenshotFailure({
                    message: `the server's browser did not ${what} in ${seconds} seconds`,
                  })
                ),
            });
        const opened = SubscriptionRef.changes(drawers).pipe(
          Stream.filter((n) => n > 0),
          Stream.take(1),
          Stream.runDrain,
          within(OPENING_SECONDS, "open its picture page")
        );
        const drawn = Effect.andThen(opened, () =>
          Effect.flatMap(SubscriptionRef.get(drawers), (count) =>
            firstPicture(request, count, (asked) =>
              PubSub.publish(toDraw, asked)
            )
          ).pipe(within(WAIT_SECONDS, "draw it"))
        );
        const picture = yield* Effect.raceFirst(
          drawn,
          held.stopped.pipe(
            Effect.mapError(({ message }) => new ScreenshotFailure({ message }))
          )
        );
        return held.note === undefined
          ? picture
          : { ...picture, note: held.note };
      }, Effect.scoped);

      const ask = Effect.fnUntraced(function* (
        request: Omit<ScreenshotRequest, "requestId">
      ) {
        const listening = yield* SubscriptionRef.get(editors);
        // An open editor is asked first: it is drawing already.
        if (listening === 0) {
          return yield* inBrowser(request);
        }
        return yield* firstPicture(request, listening, (asked) =>
          events.publish("screenshot", asked)
        ).pipe(
          Effect.timeoutOrElse({
            duration: Duration.seconds(
              preview === "stalled" ? STALLED_WAIT_SECONDS : WAIT_SECONDS
            ),
            orElse: () =>
              Effect.gen(function* () {
                if (preview === "starting") {
                  return yield* new ScreenshotFailure({ message: STARTING });
                }
                preview = "stalled";
                return yield* new ScreenshotFailure({ message: STALLED });
              }),
          })
        );
      });

      const capture = Effect.fn("Screenshots.capture")(function* (
        request: Asked
      ) {
        const {
          elements: _e,
          findings: _f,
          layers: _l,
          ...picture
        } = yield* ask(request);
        return picture satisfies Picture;
      });

      const captureChecked = Effect.fn("Screenshots.captureChecked")(function* (
        request: Asked
      ) {
        const {
          elements: _e,
          layers: _l,
          ...picture
        } = yield* ask({
          ...request,
          checks: true,
        });
        return picture satisfies CheckedPicture;
      });

      const captureElements = Effect.fn("Screenshots.captureElements")(
        function* (request: Asked) {
          const {
            elements,
            findings: _f,
            layers: _l,
            ...picture
          } = yield* ask({
            ...request,
            elements: true,
          });
          if (elements === undefined || elements.length === 0) {
            return yield* new ScreenshotFailure({
              message:
                "the editor drew the page but did not read its elements: ask the person to reload the editor",
            });
          }
          return { ...picture, elements } satisfies RecordedPicture;
        }
      );

      const captureLayers = Effect.fn("Screenshots.captureLayers")(function* (
        request: Asked
      ) {
        const {
          elements: _e,
          findings: _f,
          ...picture
        } = yield* ask({
          ...request,
          layers: true,
        });
        return picture satisfies LayeredPicture;
      });

      const deliver = Effect.fn("Screenshots.deliver")(function* ({
        dataUrl,
        elements,
        findings,
        layers,
        problem,
        requestId,
        undrawn,
      }: ScreenshotResult) {
        const png = dataUrl?.startsWith(PNG_DATA_URL) ? dataUrl : undefined;
        // Drawn, even too late for whoever asked: the preview draws again.
        if (png !== undefined) {
          preview = "drawing";
        }
        const entry = pending.get(requestId);
        if (!entry) {
          return;
        }
        if (png !== undefined) {
          const bytes = Buffer.from(png.slice(PNG_DATA_URL.length), "base64");
          yield* Deferred.succeed(entry.deferred, {
            ...(elements !== undefined && { elements }),
            findings: findings ?? [],
            ...(layers !== undefined && { layers }),
            png: new Uint8Array(bytes),
            undrawn: undrawn ?? [],
          });
          return;
        }
        entry.problems.push(problem ?? "the editor answered without a picture");
        entry.waiting -= 1;
        if (entry.waiting <= 0) {
          yield* Deferred.fail(
            entry.deferred,
            new ScreenshotFailure({
              drawsOthers: true,
              message: [...new Set(entry.problems)].join("; "),
            })
          );
        }
      });

      return Screenshots.of({
        capture,
        captureChecked,
        captureElements,
        captureLayers,
        deliver,
        editors: SubscriptionRef.changes(editors),
        pictureRequests,
        requests,
      });
    })
  );
}
