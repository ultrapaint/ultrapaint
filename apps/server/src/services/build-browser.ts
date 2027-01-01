/**
 * The build check's browser (ADR 0017): it opens a running build at a design's width and theme,
 * waits for its faces, and reads every element it shows (`recordInBrowser`) with a picture of it,
 * as it opens and once scrolled through (`readBuild`); and it makes the check's pictures
 * (`sideBySideInBrowser`, `comparePicturesInBrowser`).
 *
 * It is the browser the server draws its own pictures with (`findBrowserHere`), started for one
 * check and stopped with it, through the handle that started it, and driven over the DevTools
 * protocol on a socket only it and the server know. A build behind a login is read in the
 * session `ultrapaint login` keeps in the state directory (`SESSION_PROFILE`); without one, in a
 * profile of its own, gone with the check.
 */
import {
  RecordedElement,
  StyledPicture,
} from "@ultrapaint/contracts/screenshots";
import { drawingsInBrowser } from "@ultrapaint/design-checks/glyph";
import {
  hearObserversInBrowser,
  showHiddenAgainInBrowser,
  watchHiddenAgainInBrowser,
} from "@ultrapaint/design-checks/hidden-again";
import { opaqueInBrowser } from "@ultrapaint/design-checks/opaque";
import {
  type RecordedElement as Recorded,
  recordInBrowser,
  type StyledPicture as Styled,
} from "@ultrapaint/design-checks/record";
import {
  keepStorageInBrowser,
  leaveOutBroughtInBrowser,
  scrollThroughInBrowser,
  showBroughtInBrowser,
  watchBroughtInBrowser,
} from "@ultrapaint/design-checks/scroll";
import {
  animationsHeldInBrowser,
  holdAnimationsInBrowser,
} from "@ultrapaint/design-checks/still";
import {
  Context,
  Deferred,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Path,
  Predicate,
  Schedule,
  Schema,
  type Scope,
  Semaphore,
  Stream,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { AppLog } from "../app-log.ts";
import { ServerConfig } from "../config.ts";
import {
  type PicturedView,
  pictureEnd,
  pictureOfBuild,
} from "./build-picture.ts";
import {
  type BuildReading,
  BuildUnreachable,
  type Compare,
  type OpenBuild,
  readBuild,
} from "./build-readings.ts";
import {
  BROWSER_ARGS,
  BrowserUnavailable,
  findBrowserHere,
  LAST_LINES,
  unavailableBecause,
} from "./picture-browser.ts";
import { Storage } from "./storage.ts";

/** What a build that answered with an error status said, and how to pass a login it asks for. */
const refusal = (url: string, status: number): string =>
  status === 401 || status === 403
    ? `${url} answered ${status}: it needs a login, which \`ultrapaint login <url>\` keeps for later checks`
    : `${url} answered ${status}`;

/**
 * A function as the page runs it, from its source. A server run through esbuild with names kept
 * (`tsx`) has each function call `__name`, which the page lacks: there it does nothing.
 */
export const inPageSource = (fn: (...args: never[]) => unknown) =>
  `((__name) => (${fn.toString()}))((f) => f)`;

/** The line Chrome writes once its DevTools answer, with their address. */
const LISTENING = /DevTools listening on (ws:\/\/\S+)/;

/**
 * The folder of the state directory where `ultrapaint login` keeps the person's session with the
 * build, a browser profile: every check of the project reads the build signed in with it.
 */
export const SESSION_PROFILE = "build-session";

/** A view a build is read at: the design's frame or one of its views. */
export interface BuildView extends PicturedView {
  /** Whether it is drawn in a dark theme, which the build is asked for as a dark colour scheme. */
  readonly dark: boolean;
}

/** One browser, open for one check. */
export interface CheckBrowser {
  /** A build, as `compare` finds it nearest its design (`readBuild`). */
  readonly read: (
    url: string,
    view: BuildView,
    compare: Compare
  ) => Effect.Effect<BuildReading, BuildUnreachable | BrowserUnavailable>;
  /** A function of `@ultrapaint/design-checks`, run in a blank page on `arg`: its answer. */
  readonly run: <A, P>(
    fn: (arg: P) => Promise<A>,
    arg: P
  ) => Effect.Effect<A, BrowserUnavailable>;
}

/** How long a build has to answer and draw. */
const LOAD = Duration.seconds(30);

/** How long the browser has to say where it listens. */
const START = Duration.seconds(30);

const Reply = Schema.Struct({
  error: Schema.optional(Schema.Struct({ message: Schema.String })),
  id: Schema.optional(Schema.Number),
  method: Schema.optional(Schema.String),
  result: Schema.optional(Schema.Unknown),
  sessionId: Schema.optional(Schema.String),
});
const decodeReply = Schema.decodeUnknownOption(Schema.fromJsonString(Reply));

const Evaluated = Schema.Struct({
  exceptionDetails: Schema.optional(
    Schema.Struct({
      exception: Schema.optional(
        Schema.Struct({ description: Schema.optional(Schema.String) })
      ),
      text: Schema.String,
    })
  ),
  result: Schema.Struct({ value: Schema.optional(Schema.Unknown) }),
});
const decodeEvaluated = Schema.decodeUnknownEffect(Evaluated);
interface Names<T> {
  readonly fields: Record<keyof T, unknown>;
}
/** Holds each schema to every field the page records: it would drop one it does not name. */
const EVERY_FIELD = {
  element: RecordedElement,
  picture: StyledPicture,
} satisfies {
  readonly element: Names<Recorded>;
  readonly picture: Names<Styled>;
};
const decodeElements = Schema.decodeUnknownEffect(
  Schema.Array(EVERY_FIELD.element)
);
const decodeLeftOut = Schema.decodeUnknownEffect(Schema.NullOr(Schema.Number));

/** Waits for the page's faces, then for its document to stop changing, then for two frames. */
const SETTLE = `(async () => {
  await document.fonts.ready;
  await new Promise((resolve) => {
    let timer;
    const done = () => { observer.disconnect(); resolve(); };
    const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(done, 300); });
    observer.observe(document, { attributes: true, characterData: true, childList: true, subtree: true });
    timer = setTimeout(done, 300);
    setTimeout(done, 5000);
  });
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
})()`;

/** Holds at their end the animations that run in the page now. */
const HOLD = `${inPageSource(holdAnimationsInBrowser)}()`;

/** Holds them until no more begin where others ended. */
const HOLD_ALL = `${inPageSource(animationsHeldInBrowser)}({ hold: ${inPageSource(holdAnimationsInBrowser)}, settle: () => ${SETTLE} })`;

/**
 * The browser's protocol on its socket: each command sent with an id, and answered by it. Of what
 * the browser says unasked, only a dialog the page opens is answered: the page waits for it.
 */
const connect = Effect.fnUntraced(function* (address: string) {
  const pending = new Map<number, (reply: typeof Reply.Type) => void>();
  let next = 1;
  const closed = yield* Deferred.make<never, BrowserUnavailable>();
  const socket = yield* Effect.acquireRelease(
    Effect.callback<WebSocket, BrowserUnavailable>((resume) => {
      const ws = new WebSocket(address);
      ws.onopen = () => resume(Effect.succeed(ws));
      ws.onerror = () =>
        resume(
          Effect.fail(
            new BrowserUnavailable({
              message: `the check's browser could not be reached at ${address}`,
            })
          )
        );
    }),
    (ws) => Effect.sync(() => ws.close())
  );
  socket.onmessage = (event) => {
    const reply = decodeReply(String(event.data));
    if (reply._tag === "None") {
      return;
    }
    const { id, method, sessionId } = reply.value;
    if (id !== undefined) {
      pending.get(id)?.(reply.value);
      pending.delete(id);
    } else if (method === "Page.javascriptDialogOpening") {
      socket.send(
        JSON.stringify({
          id: next,
          method: "Page.handleJavaScriptDialog",
          params: { accept: false },
          sessionId,
        })
      );
      next += 1;
    }
  };
  socket.onclose = () => {
    Deferred.doneUnsafe(
      closed,
      Effect.fail(
        new BrowserUnavailable({ message: "the check's browser stopped" })
      )
    );
  };
  const send = (
    method: string,
    params: object = {},
    sessionId?: string
  ): Effect.Effect<unknown, BrowserUnavailable> =>
    Effect.raceFirst(
      Effect.callback<unknown, BrowserUnavailable>((resume) => {
        const id = next;
        next += 1;
        pending.set(id, (reply) =>
          resume(
            reply.error === undefined
              ? Effect.succeed(reply.result)
              : Effect.fail(
                  new BrowserUnavailable({
                    message: `the check's browser refused ${method}: ${reply.error.message}`,
                  })
                )
          )
        );
        socket.send(
          JSON.stringify({
            id,
            method,
            params,
            ...(sessionId !== undefined && { sessionId }),
          })
        );
        return Effect.sync(() => pending.delete(id));
      }),
      Deferred.await(closed)
    );
  return send;
});

type Send = Effect.Success<ReturnType<typeof connect>>;

/** A field of a protocol answer: an object's string or number, else nothing. */
const fieldOf = (value: unknown, key: string): unknown =>
  Predicate.isObject(value) && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;

/** A blank tab of the browser, attached to, and closed with the scope: its session's id. */
const openTab = Effect.fnUntraced(function* (send: Send) {
  const created = yield* send("Target.createTarget", { url: "about:blank" });
  const target = fieldOf(created, "targetId");
  const attached = yield* send("Target.attachToTarget", {
    flatten: true,
    targetId: target,
  });
  const session = fieldOf(attached, "sessionId");
  if (!Predicate.isString(session)) {
    return yield* new BrowserUnavailable({
      message: "the check's browser opened no tab",
    });
  }
  // A tab left open would only take memory until the browser stops with the check.
  yield* Effect.addFinalizer(() =>
    Effect.ignore(send("Target.closeTarget", { targetId: target }))
  );
  return session;
});

/** An answer of the browser that is not what was asked, as `what` says. */
const oddly = (what: string) => (error: { readonly message: string }) =>
  new BrowserUnavailable({ message: `${what}: ${error.message}` });

/** An expression evaluated in a tab, as `asked` besides, awaited: its value, or why it threw. */
const evaluateIn = Effect.fnUntraced(function* (
  send: Send,
  session: string,
  expression: string,
  asked: object = {}
) {
  const answer = yield* send(
    "Runtime.evaluate",
    { awaitPromise: true, expression, returnByValue: true, ...asked },
    session
  );
  const evaluated = yield* decodeEvaluated(answer).pipe(
    Effect.mapError(oddly("the check's browser answered oddly"))
  );
  if (evaluated.exceptionDetails !== undefined) {
    return yield* new BrowserUnavailable({
      message: `the check failed in the browser: ${evaluated.exceptionDetails.exception?.description ?? evaluated.exceptionDetails.text}`,
    });
  }
  return evaluated.result.value;
});

export class BuildBrowser extends Context.Service<
  BuildBrowser,
  {
    /** A browser for one check, stopped when the scope closes. */
    readonly open: Effect.Effect<CheckBrowser, BrowserUnavailable, Scope.Scope>;
  }
>()("ultrapaint/server/BuildBrowser") {
  static readonly layer = Layer.effect(
    BuildBrowser,
    Effect.gen(function* () {
      const config = yield* ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const storage = yield* Storage;
      const log = yield* AppLog;
      const findBrowser = yield* findBrowserHere;
      // The person's session is one profile, which one browser at a time may hold.
      const session = yield* Semaphore.make(1);

      /** The person's session, when `ultrapaint login` kept one, else a profile of the check's. */
      const profileOf = Effect.gen(function* () {
        const kept = path.join(yield* storage.stateDir, SESSION_PROFILE);
        // A state directory that cannot be read has kept no session: the check's own profile serves.
        if (yield* Effect.orElseSucceed(fs.exists(kept), () => false)) {
          yield* session.takeScoped(1);
          return kept;
        }
        return yield* fs
          .makeTempDirectoryScoped({
            directory: config.machine.tmpdir,
            prefix: "ultrapaint-check-",
          })
          .pipe(
            Effect.mapError(
              unavailableBecause(
                "the check's browser profile could not be made"
              )
            )
          );
      });

      const open = Effect.gen(function* () {
        const { executable } = yield* findBrowser;
        const profile = yield* profileOf;
        const handle = yield* spawner
          .spawn(
            ChildProcess.make(
              executable,
              [
                ...BROWSER_ARGS,
                "--remote-debugging-port=0",
                `--user-data-dir=${profile}`,
                "about:blank",
              ],
              {
                forceKillAfter: "3 seconds",
                stderr: "pipe",
                stdin: "ignore",
                stdout: "ignore",
              }
            )
          )
          .pipe(
            Effect.mapError(
              unavailableBecause(`${executable} could not be started`)
            )
          );
        const said: string[] = [];
        const listening = yield* Deferred.make<string>();
        yield* handle.stderr.pipe(
          Stream.decodeText,
          Stream.splitLines,
          Stream.runForEach((line) => {
            const heard: RegExpExecArray | null = LISTENING.exec(line);
            const address = heard?.[1];
            return address === undefined
              ? Effect.sync(() => {
                  said.push(line);
                  if (said.length > LAST_LINES) {
                    said.shift();
                  }
                })
              : Deferred.succeed(listening, address);
          }),
          // Its stderr only tells where it listens and why it stopped; a read of it that fails
          // leaves the start to the timeout below, which says the browser did not start.
          Effect.ignore,
          Effect.forkScoped
        );
        const address = yield* Effect.raceFirst(
          Deferred.await(listening),
          handle.exitCode.pipe(
            Effect.ignore,
            Effect.andThen(
              Effect.suspend(() =>
                Effect.fail(
                  new BrowserUnavailable({
                    message: `the check's browser (${executable}) stopped${said.length > 0 ? `, saying: ${said.join(" / ")}` : ""}`,
                  })
                )
              )
            )
          )
        ).pipe(
          Effect.timeoutOrElse({
            duration: START,
            orElse: () =>
              Effect.fail(
                new BrowserUnavailable({
                  message: `the check's browser (${executable}) did not start`,
                })
              ),
          })
        );
        yield* log.log(
          "server",
          "info",
          `started ${executable} to check a build against its design`
        );
        const send = yield* connect(address);
        // Closed as a person closes it, so what the session kept (a cookie the build set or
        // renewed) is written to its profile before the browser stops.
        yield* Effect.addFinalizer(() =>
          send("Browser.close").pipe(
            Effect.ignore,
            Effect.andThen(handle.exitCode),
            Effect.ignore,
            Effect.timeoutOrElse({
              duration: "5 seconds",
              orElse: () => Effect.void,
            })
          )
        );

        const openBuild = Effect.fnUntraced(function* (
          url: string,
          view: BuildView
        ) {
          const tab = yield* openTab(send);
          yield* send(
            "Emulation.setDeviceMetricsOverride",
            {
              deviceScaleFactor: 1,
              height: Math.round(view.height),
              mobile: false,
              width: Math.round(view.width),
            },
            tab
          );
          yield* send(
            "Emulation.setEmulatedMedia",
            {
              features: [
                {
                  name: "prefers-color-scheme",
                  value: view.dark ? "dark" : "light",
                },
              ],
            },
            tab
          );
          // Before the page's own scripts make their observers.
          yield* send("Page.enable", {}, tab);
          yield* send(
            "Page.addScriptToEvaluateOnNewDocument",
            { source: `${inPageSource(hearObserversInBrowser)}()` },
            tab
          );
          const navigated = yield* send("Page.navigate", { url }, tab);
          const failed = fieldOf(navigated, "errorText");
          if (Predicate.isString(failed) && failed !== "") {
            return yield* new BuildUnreachable({
              message: `${url} does not answer (${failed}): start the build, or give its address as it runs`,
            });
          }
          const evaluate = (expression: string) =>
            evaluateIn(send, tab, expression);
          // The new document, loaded: the blank one before it is gone once the address is the build's.
          yield* evaluate(
            `document.readyState === "complete" && location.href !== "about:blank"`
          ).pipe(
            // A page between documents answers nothing: not loaded yet, asked again until LOAD.
            Effect.catchTag("BrowserUnavailable", () => Effect.succeed(false)),
            (asked) =>
              Effect.repeat(asked, {
                schedule: Schedule.spaced("100 millis"),
                until: (ready) => ready === true,
              }),
            Effect.timeoutOrElse({
              duration: LOAD,
              orElse: () =>
                Effect.fail(
                  new BuildUnreachable({
                    message: `${url} did not finish loading in ${Duration.toSeconds(LOAD)} seconds`,
                  })
                ),
            })
          );
          const status = yield* evaluate(
            `performance.getEntriesByType("navigation")[0]?.responseStatus ?? 0`
          );
          if (Predicate.isNumber(status) && status >= 400) {
            return yield* new BuildUnreachable({
              message: refusal(url, status),
            });
          }
          yield* evaluate(SETTLE);
          yield* evaluate(HOLD_ALL);
          // Before it is scrolled, which some pages write in their address.
          const shown = yield* evaluate("location.href");
          return {
            picture: pictureOfBuild(
              {
                run: (fn) =>
                  evaluateIn(send, tab, `${inPageSource(fn)}()`, {
                    includeCommandLineAPI: true,
                  }),
                send: (method, params) => send(method, params, tab),
              },
              view
            ),
            record: evaluate(
              `${HOLD}; Promise.all([${inPageSource(drawingsInBrowser)}(document.body), ${inPageSource(opaqueInBrowser)}(document.body)]).then(([drawings, opaque]) => { ${HOLD}; return ${inPageSource(recordInBrowser)}(document.body, { drawings, opaque }); })`
            ).pipe(
              Effect.flatMap((value) =>
                decodeElements(value).pipe(
                  Effect.mapError(
                    oddly("the build's elements could not be read")
                  )
                )
              )
            ),
            scrollThrough: evaluate(
              `${inPageSource(scrollThroughInBrowser)}({ animationsHeld: () => ${HOLD_ALL}, designHeight: ${view.designHeight}, end: ${pictureEnd(view)}, keepStorage: ${inPageSource(keepStorageInBrowser)}, settle: () => ${SETTLE}, watchBrought: ${inPageSource(watchBroughtInBrowser)}, watchHiddenAgain: ${inPageSource(watchHiddenAgainInBrowser)} })`
            ).pipe(
              Effect.flatMap((value) =>
                decodeLeftOut(value).pipe(
                  Effect.mapError(
                    oddly("the build could not be scrolled through")
                  )
                )
              )
            ),
            showBrought: (brought) =>
              evaluate(
                `(async () => { ${inPageSource(showBroughtInBrowser)}(${brought}); await ${HOLD_ALL}; })()`
              ),
            showHiddenAgain: evaluate(
              `${inPageSource(showHiddenAgainInBrowser)}({ animationsHeld: () => ${HOLD_ALL}, keepStorage: ${inPageSource(keepStorageInBrowser)}, leaveOutBrought: ${inPageSource(leaveOutBroughtInBrowser)}, settle: () => ${SETTLE}, showBrought: ${inPageSource(showBroughtInBrowser)} })`
            ).pipe(
              Effect.flatMap((value) =>
                decodeLeftOut(value).pipe(
                  Effect.mapError(
                    oddly("what hides again could not be shown in the build")
                  )
                )
              )
            ),
            url: Predicate.isString(shown) ? shown : url,
          } satisfies OpenBuild;
        });
        const read = Effect.fn("BuildBrowser.read")(
          (url: string, view: BuildView, compare: Compare) =>
            readBuild(openBuild(url, view), compare)
        );

        /** The function's answer, as the page gave it back: the function's own type. */
        const run = Effect.fn("BuildBrowser.run")(function* <A, P>(
          fn: (arg: P) => Promise<A>,
          arg: P
        ) {
          const tab = yield* openTab(send);
          return (yield* evaluateIn(
            send,
            tab,
            `${inPageSource(fn)}(${JSON.stringify(arg)})`
          )) as A;
        }, Effect.scoped);

        return { read, run } satisfies CheckBrowser;
      });

      return BuildBrowser.of({ open });
    })
  );
}
