/**
 * The server's browser, which draws the pictures agents ask for while no editor is open
 * (ADR 0008). It shows the editor's picture page, which draws each picture with the code an
 * editor draws with, so a picture is the same whoever draws it.
 *
 * The browser is the person's Chrome, Chromium or Edge where one is installed, else a headless
 * Chrome downloaded once into the user's cache, pinned and checked as the desktop app's agent
 * runtime is. It is started for the first picture, kept open while pictures are drawn, and
 * stopped a quiet minute after the last one, and with the server, through the handle that
 * started it.
 *
 * Started by the desktop app, the server asks the app for its picture window instead, hidden, on
 * the same page and for as long: no browser of the person's is started and none is downloaded.
 * Only when that window does not open does the server start its own.
 */
import { createHash } from "node:crypto";
import {
  type PictureWindowRequest,
  pictureWindowLine,
} from "@ultrapaint/contracts/picture-window";
import {
  Clock,
  Console,
  Context,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  FileSystem,
  Layer,
  Option,
  Path,
  Schema,
  Scope,
  Semaphore,
  Stream,
  SubscriptionRef,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { AppLog } from "../app-log.ts";
import { connectHost, ServerConfig } from "../config.ts";
import { ListenPort } from "../listen-port.ts";
import { readZip } from "../zip.ts";

/** Why the server has no browser to draw with, with what to install. */
export class BrowserUnavailable extends Schema.TaggedError<BrowserUnavailable>()(
  "BrowserUnavailable",
  { message: Schema.String }
) {}

/** A browser showing the picture page, as one hold of it has it. */
export interface HeldBrowser {
  /** Said to the hold that had to download it first: the picture took longer for it. */
  readonly note?: string;
  /** Fails, with why, once the browser stopped by itself; never succeeds. */
  readonly stopped: Effect.Effect<never, BrowserUnavailable>;
}

/** A browser started on the picture page, kept running for as long as the scope is open. */
export type LaunchBrowser = Effect.Effect<
  HeldBrowser,
  BrowserUnavailable,
  Scope.Scope
>;

/** How long the browser stays open after the last picture it drew. */
export const QUIET = Duration.minutes(1);

/** How long the desktop app's window is waited for: Vite's first page is slow under `--dev`. */
const WINDOW_SECONDS = 20;
/** How long a window let go may take to leave, so that it is not taken for the next one. */
const LEAVING = Duration.seconds(3);

/** What the person installs where no browser can be had. */
const INSTALL = "install Google Chrome or Chromium";

/** The headless Chrome the server downloads where none is installed, pinned (ADR 0008). */
export const BROWSER_VERSION = "159.0.8154.112";

/** The download for one system: its file's size and SHA-256, and where the program is in it. */
export interface BrowserDownload {
  readonly bytes: number;
  /** The program, inside the folder the zip is written to. */
  readonly executable: string;
  /** The download's own name for the system (`linux64`). */
  readonly platform: string;
  readonly sha256: string;
}

const download = (
  platform: string,
  bytes: number,
  sha256: string,
  windows = false
): BrowserDownload => ({
  bytes,
  executable: `chrome-headless-shell-${platform}/chrome-headless-shell${windows ? ".exe" : ""}`,
  platform,
  sha256,
});

/** The downloads, by Node's `platform-arch`. */
export const BROWSER_DOWNLOADS: Readonly<Record<string, BrowserDownload>> = {
  "darwin-arm64": download(
    "mac-arm64",
    105_866_992,
    "8f64b835cbc04ab0a6f6cf014fcf5b1acd97bc386045e96d5e3d8fddc9714a54"
  ),
  "darwin-x64": download(
    "mac-x64",
    112_225_692,
    "07deeee4d25bd2e561f7c5c215dd777e0d691f2088956f73d473323a8d3075a8"
  ),
  "linux-arm64": download(
    "linux-arm64",
    130_065_932,
    "c9133d3f2ab193c266b6b5611e65d30813c8168896e15d00440df4030757bd00"
  ),
  "linux-x64": download(
    "linux64",
    131_970_436,
    "698e182d4e1144476a76e1453057a7cd8b4a5532270ff8813942df620b02a802"
  ),
  "win32-ia32": download(
    "win32",
    119_836_995,
    "05114b94562f38218fcf7fc85ff58f88228f123c73680366206074f2b13dad92",
    true
  ),
  "win32-x64": download(
    "win64",
    130_120_919,
    "7ad3b156ffc0c19e6cb6ecb2767c00b4d97496425d1792688e1a98bed58e8ccd",
    true
  ),
};

const downloadUrl = ({ platform }: BrowserDownload) =>
  `https://storage.googleapis.com/chrome-for-testing-public/${BROWSER_VERSION}/${platform}/chrome-headless-shell-${platform}.zip`;

/** How long the download may take: a slow connection still brings 130 MB. */
const DOWNLOAD_MINUTES = 15;
/** How long a download that failed, or a window that did not open, is not tried again. */
const RETRY = Duration.minutes(5);

/** The system the server runs on, as Node names it. */
export interface BrowserSystem {
  readonly arch: string;
  readonly platform: string;
}

/** A variable of `env`, whatever its case: Windows keeps them as they were set. */
const variable = (env: Readonly<Record<string, string>>, name: string) =>
  Object.entries(env).find(
    ([key]) => key.toLowerCase() === name.toLowerCase()
  )?.[1];

/**
 * The browsers the person may have installed, in the order they are tried: where each installs
 * itself on the system, and on Linux every folder of the `PATH`.
 */
export const installedBrowsers = (
  system: BrowserSystem,
  machine: {
    readonly env: Readonly<Record<string, string>>;
    readonly home: string;
    readonly path: string;
  }
): readonly string[] => {
  if (system.platform === "darwin") {
    const apps = [
      "Google Chrome.app/Contents/MacOS/Google Chrome",
      "Chromium.app/Contents/MacOS/Chromium",
      "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ];
    return ["/Applications", `${machine.home}/Applications`].flatMap((root) =>
      apps.map((app) => `${root}/${app}`)
    );
  }
  if (system.platform === "win32") {
    const roots = ["ProgramFiles", "ProgramFiles(x86)", "LocalAppData"]
      .map((name) => variable(machine.env, name))
      .filter((root): root is string => root !== undefined && root !== "");
    return [
      ...roots.map(
        (root) => `${root}\\Google\\Chrome\\Application\\chrome.exe`
      ),
      ...roots.map((root) => `${root}\\Chromium\\Application\\chrome.exe`),
      ...roots.map(
        (root) => `${root}\\Microsoft\\Edge\\Application\\msedge.exe`
      ),
    ];
  }
  const folders = [
    ...new Set([
      ...machine.path.split(":").filter((dir) => dir.startsWith("/")),
      "/usr/bin",
      "/snap/bin",
    ]),
  ];
  return [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "microsoft-edge",
  ].flatMap((name) => folders.map((dir) => `${dir}/${name}`));
};

/** Where downloaded browsers are kept: the user's cache, which every project shares. */
export const browsersFolderOf = (
  home: string,
  join: (...parts: string[]) => string
) => join(home, ".cache", "ultrapaint", "browsers");

/** What finding a browser is given: where to look, and how to download one into a folder. */
export interface BrowserChoice {
  readonly downloadInto: (
    download: BrowserDownload,
    folder: string
  ) => Effect.Effect<void, BrowserUnavailable>;
  readonly exists: (file: string) => Effect.Effect<boolean>;
  readonly folder: string;
  readonly installed: readonly string[];
  readonly join: (...parts: string[]) => string;
  readonly system: BrowserSystem;
}

/** The browser chosen, and what the first picture it draws says of it. */
interface ChosenBrowser {
  readonly executable: string;
  readonly note?: string;
}

/** The size of a download, as the person reads it. */
const megabytes = (wanted: BrowserDownload) =>
  `${Math.round(wanted.bytes / 1_000_000)} MB`;

/**
 * The browser to draw with: an installed one, else the one downloaded before, else one
 * downloaded now, which `note` says.
 */
export const chooseBrowser = Effect.fnUntraced(function* (
  choice: BrowserChoice
) {
  for (const file of choice.installed) {
    if (yield* choice.exists(file)) {
      const installed: ChosenBrowser = { executable: file };
      return installed;
    }
  }
  const wanted =
    BROWSER_DOWNLOADS[`${choice.system.platform}-${choice.system.arch}`];
  if (wanted === undefined) {
    return yield* new BrowserUnavailable({
      message: `no browser to draw pictures with was found, and none is downloaded for this system (${choice.system.platform}-${choice.system.arch}): ${INSTALL}`,
    });
  }
  const folder = choice.join(
    choice.folder,
    `chrome-headless-shell-${BROWSER_VERSION}-${wanted.platform}`
  );
  const executable = choice.join(folder, wanted.executable);
  if (yield* choice.exists(executable)) {
    return { executable };
  }
  yield* choice.downloadInto(wanted, folder);
  return {
    executable,
    note: `No browser was installed, so the server downloaded one to draw pictures with (${megabytes(wanted)}, into ${folder}); the next pictures use it.`,
  };
});

/**
 * What keeps a browser from the computer's keyring: its cookies are encrypted with a key of the
 * browser's own. Chrome asks the keyring for that key at its first page over http, and a locked
 * one answers only once the person unlocks it. The first is Linux's, the second a Mac's. A profile
 * kept with them reads its cookies only with them: `ultrapaint login` and the checks share them.
 */
export const NO_KEYRING_ARGS = [
  "--password-store=basic",
  "--use-mock-keychain",
];

/** What starts the server's browser and the build check's, whichever profile and page each opens. */
export const BROWSER_ARGS = [
  "--headless",
  ...NO_KEYRING_ARGS,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu",
  "--hide-scrollbars",
  "--mute-audio",
  "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding",
  "--window-size=1440,900",
];

/** How many of the browser's last lines on stderr say why it stopped. */
export const LAST_LINES = 5;

/** Turns an error into the browser being unavailable because of `what`. */
export const unavailableBecause =
  (what: string) => (error: { readonly message: string }) =>
    new BrowserUnavailable({
      message: `${what} (${error.message}): ${INSTALL}`,
    });

/**
 * The browser of this machine, each time it is asked: an installed one, else the one downloaded
 * before, else one downloaded now (`chooseBrowser`). A download that failed is not tried again for
 * a while. The server's picture browser and the build check's both start theirs with it.
 */
export const findBrowserHere = Effect.gen(function* () {
  const config = yield* ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const log = yield* AppLog;
  const system: BrowserSystem = config.machine;

  /** Writes the zip's entries into `folder`, which is made new. */
  const unpack = Effect.fnUntraced(function* (zip: Uint8Array, folder: string) {
    const read = readZip(zip);
    if ("problem" in read) {
      return yield* new BrowserUnavailable({
        message: `the downloaded browser could not be unpacked: ${read.problem}`,
      });
    }
    for (const entry of read.entries) {
      const file = path.join(folder, ...entry.name.split("/"));
      if (entry.kind === "directory") {
        yield* fs.makeDirectory(file, { recursive: true });
        continue;
      }
      yield* fs.makeDirectory(path.dirname(file), { recursive: true });
      const bytes = yield* Effect.try({
        catch: () =>
          new BrowserUnavailable({
            message: `the downloaded browser could not be unpacked: ${entry.name} is broken`,
          }),
        try: entry.bytes,
      });
      if (entry.kind === "link") {
        yield* fs.symlink(new TextDecoder().decode(bytes), file);
        continue;
      }
      yield* fs.writeFile(file, bytes, { mode: entry.mode || 0o644 });
    }
  });

  /** Downloads the browser, checks it, and unpacks it into `folder`, whole or not at all. */
  const downloadInto = Effect.fnUntraced(
    function* (wanted: BrowserDownload, folder: string) {
      const url = downloadUrl(wanted);
      yield* log.log(
        "server",
        "info",
        `no browser is installed to draw pictures with: downloading one (${megabytes(wanted)}) into ${folder}`
      );
      const zip = yield* Effect.tryPromise({
        catch: (error) =>
          unavailableBecause(`the browser could not be downloaded from ${url}`)(
            {
              message: error instanceof Error ? error.message : String(error),
            }
          ),
        try: async (signal): Promise<Uint8Array | number> => {
          const response = await fetch(url, { signal });
          return response.ok
            ? new Uint8Array(await response.arrayBuffer())
            : response.status;
        },
      }).pipe(
        Effect.timeoutOrElse({
          duration: Duration.minutes(DOWNLOAD_MINUTES),
          orElse: () =>
            Effect.fail(
              new BrowserUnavailable({
                message: `the browser did not download in ${DOWNLOAD_MINUTES} minutes: ${INSTALL}`,
              })
            ),
        })
      );
      if (typeof zip === "number") {
        return yield* new BrowserUnavailable({
          message: `the browser could not be downloaded: ${url} answered ${zip}. ${INSTALL}`,
        });
      }
      const sha256 = createHash("sha256").update(zip).digest("hex");
      if (zip.byteLength !== wanted.bytes || sha256 !== wanted.sha256) {
        return yield* new BrowserUnavailable({
          message: `the downloaded browser is not the one expected (${zip.byteLength} bytes, SHA-256 ${sha256}), so it is not run: ${INSTALL}`,
        });
      }
      const parent = path.dirname(folder);
      yield* fs.makeDirectory(parent, { recursive: true });
      const partial = yield* fs.makeTempDirectory({
        directory: parent,
        prefix: `${path.basename(folder)}.partial-`,
      });
      yield* unpack(zip, partial).pipe(
        // Another server that downloaded it meanwhile put it there first.
        Effect.andThen(
          fs
            .rename(partial, folder)
            .pipe(
              Effect.catchTag("PlatformError", (error) =>
                Effect.flatMap(fs.exists(folder), (there) =>
                  there ? Effect.void : Effect.fail(error)
                )
              )
            )
        ),
        Effect.ensuring(Effect.ignore(fs.remove(partial, { recursive: true })))
      );
      yield* log.log(
        "server",
        "info",
        `the browser is downloaded into ${folder}`
      );
    },
    (effect) =>
      Effect.catchTag(
        effect,
        "PlatformError",
        unavailableBecause("the downloaded browser could not be written")
      )
  );

  /**
   * A download that failed is not tried again for a while: each picture asked meanwhile would
   * download 130 MB to fail the same way.
   */
  let refused: {
    readonly at: number;
    readonly why: BrowserUnavailable;
  } | null = null;
  const downloadOnce = Effect.fnUntraced(function* (
    wanted: BrowserDownload,
    folder: string
  ) {
    const now = yield* Clock.currentTimeMillis;
    if (refused && now - refused.at < Duration.toMillis(RETRY)) {
      return yield* refused.why;
    }
    yield* downloadInto(wanted, folder).pipe(
      Effect.tapError((why) =>
        Effect.sync(() => {
          refused = { at: now, why };
        })
      )
    );
  });

  return chooseBrowser({
    downloadInto: downloadOnce,
    exists: (file) => Effect.orElseSucceed(fs.exists(file), () => false),
    folder: browsersFolderOf(config.machine.home, path.join),
    installed: installedBrowsers(system, config.machine),
    join: path.join,
    system,
  });
});

/**
 * The browser, started on this machine: the picture page's address, the browser chosen and the
 * download, each read at the moment of use.
 */
const launchHere = Effect.gen(function* () {
  const config = yield* ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const listening = yield* ListenPort;
  const log = yield* AppLog;
  const findBrowser = yield* findBrowserHere;

  /** The picture page, where the editor is served: by this server, or by Vite under `--dev`. */
  const pageUrl = Effect.gen(function* () {
    const host = connectHost(config.host);
    if (config.webDist !== undefined) {
      return `http://${host}:${yield* listening.get}/picture.html`;
    }
    if (config.editorPort !== undefined) {
      return `http://${host}:${config.editorPort}/picture.html`;
    }
    return yield* new BrowserUnavailable({
      message:
        "this server serves no editor, whose picture page draws pictures: start it with the built editor, or ask the person to open the project in Ultrapaint",
    });
  });

  return Effect.gen(function* () {
    const page = yield* pageUrl;
    const { executable, note } = yield* findBrowser;
    // A profile of its own, gone with the browser: never the person's.
    const profile = yield* fs
      .makeTempDirectoryScoped({
        directory: config.machine.tmpdir,
        prefix: "ultrapaint-browser-",
      })
      .pipe(
        Effect.mapError(
          unavailableBecause("the browser's profile could not be made")
        )
      );
    const handle = yield* spawner
      .spawn(
        ChildProcess.make(
          executable,
          [...BROWSER_ARGS, `--user-data-dir=${profile}`, page],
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
    yield* log.log(
      "server",
      "info",
      `started ${executable} to draw pictures while no editor is open`
    );
    const said: string[] = [];
    yield* handle.stderr.pipe(
      Stream.decodeText,
      Stream.splitLines,
      Stream.runForEach((line) =>
        Effect.sync(() => {
          said.push(line);
          if (said.length > LAST_LINES) {
            said.shift();
          }
        })
      ),
      Effect.ignore,
      Effect.forkScoped
    );
    const ended = yield* Deferred.make<never, BrowserUnavailable>();
    yield* handle.exitCode.pipe(
      Effect.exit,
      Effect.flatMap((exit) =>
        Deferred.fail(
          ended,
          new BrowserUnavailable({
            message: `the server's browser (${executable}) stopped${Exit.isSuccess(exit) ? ` with code ${exit.value}` : ""}${said.length > 0 ? `, saying: ${said.join(" / ")}` : ""}`,
          })
        )
      ),
      Effect.forkScoped
    );
    return {
      ...(note !== undefined && { note }),
      stopped: Deferred.await(ended),
    } satisfies HeldBrowser;
  });
});

/** Waits until a picture page listens, or until none does. */
export const untilListening = (
  pages: SubscriptionRef.SubscriptionRef<number>,
  there: boolean
) =>
  SubscriptionRef.changes(pages).pipe(
    Stream.filter((n) => n > 0 === there),
    Stream.take(1),
    Stream.runDrain
  );

/**
 * The desktop app's picture window, asked for on stdout, else the browser `own` starts when the
 * window does not open. The app does not answer: the window is there once its picture page listens
 * to the server, and gone once it no longer does.
 */
const inWindow = Effect.fnUntraced(function* (
  own: LaunchBrowser,
  pages: SubscriptionRef.SubscriptionRef<number>
) {
  const log = yield* AppLog;
  const ask = (pictureWindow: PictureWindowRequest["pictureWindow"]) =>
    Console.log(pictureWindowLine({ pictureWindow }));
  const letGo = Effect.andThen(
    ask("close"),
    Effect.timeoutOption(untilListening(pages, false), LEAVING)
  );

  // One an earlier run of this server left, killed before it could let it go (`tsx watch`).
  yield* ask("close");

  const window = Effect.gen(function* () {
    yield* Effect.acquireRelease(ask("open"), () => letGo);
    yield* untilListening(pages, true);
    yield* log.log(
      "server",
      "info",
      "the desktop app opened its picture window, as no editor is open"
    );
    return {
      stopped: Effect.andThen(
        untilListening(pages, false),
        Effect.fail(
          new BrowserUnavailable({
            message:
              "the desktop app's picture window closed before it drew this one: ask for it again",
          })
        )
      ),
    } satisfies HeldBrowser;
  });

  const why = `the desktop app's picture window did not open in ${WINDOW_SECONDS} seconds`;
  /** When it last did not open: it is not asked for again for a while, each picture waiting. */
  let unopened: number | undefined;
  const launch: LaunchBrowser = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    if (unopened === undefined || now - unopened >= Duration.toMillis(RETRY)) {
      const scope = yield* Scope.fork(yield* Effect.scope);
      const opened = yield* window.pipe(
        Scope.provide(scope),
        Effect.timeoutOption(Duration.seconds(WINDOW_SECONDS))
      );
      if (Option.isSome(opened)) {
        return opened.value;
      }
      yield* Scope.close(scope, Exit.void);
      unopened = yield* Clock.currentTimeMillis;
      yield* log.log("server", "warn", `${why}: the server starts a browser`);
    }
    return yield* own.pipe(
      Effect.mapError(
        ({ message }) =>
          new BrowserUnavailable({ message: `${why}, and ${message}` })
      )
    );
  });
  return launch;
});

export class PictureBrowser extends Context.Service<
  PictureBrowser,
  {
    /**
     * The browser on the picture page, or the picture window in its place: started when it is not
     * running, and kept open while the scope is: a quiet minute after the last hold is let go, it is stopped.
     */
    readonly hold: Effect.Effect<HeldBrowser, BrowserUnavailable, Scope.Scope>;
    /** How many picture pages listen for requests: the browser's or the window's, once open. */
    readonly pages: SubscriptionRef.SubscriptionRef<number>;
  }
>()("ultrapaint/server/PictureBrowser") {
  /** The service, on what starts a browser, and the picture pages listening. */
  static readonly make = Effect.fnUntraced(function* (
    launch: LaunchBrowser,
    pages: SubscriptionRef.SubscriptionRef<number>
  ) {
    const served = yield* Effect.scope;
    const lock = yield* Semaphore.make(1);
    /** The browser running, in a scope of its own that stopping it closes. */
    let running:
      | {
          /** Whether it stopped by itself: the next hold starts another. */
          ended: boolean;
          /** Done once it is put away whole, which ends its watching. */
          readonly putAway: Deferred.Deferred<void>;
          readonly scope: Scope.Closeable;
          readonly stopped: HeldBrowser["stopped"];
        }
      | undefined;
    let holds = 0;
    let quiet: Fiber.Fiber<void> | undefined;

    const stop = Effect.suspend(() => {
      const was = running;
      running = undefined;
      return was
        ? // Said last: it ends the watching, which may be what is putting it away.
          Effect.andThen(
            Scope.close(was.scope, Exit.void),
            Deferred.succeed(was.putAway, undefined)
          )
        : Effect.void;
    });

    const start = Effect.gen(function* () {
      const scope = yield* Scope.fork(served);
      const launched = yield* launch.pipe(
        Scope.provide(scope),
        Effect.onError(() => Scope.close(scope, Exit.void))
      );
      const run = {
        ended: false,
        putAway: yield* Deferred.make<void>(),
        scope,
        stopped: launched.stopped,
      };
      running = run;
      // A browser that stopped by itself is put away, and started again for the next picture,
      // even one asked before it is put away. Watched until it is put away either way.
      yield* Effect.raceFirst(
        launched.stopped.pipe(
          Effect.ignore,
          Effect.andThen(
            Effect.sync(() => {
              run.ended = true;
            })
          ),
          Effect.andThen(
            lock.withPermits(1)(
              Effect.suspend(() => (running === run ? stop : Effect.void))
            )
          )
        ),
        Deferred.await(run.putAway)
      ).pipe(Effect.forkIn(served));
      return {
        run,
        ...(launched.note !== undefined && { note: launched.note }),
      };
    });

    /**
     * The quiet minute counting is called off, under the lock: read outside it, a hold could
     * miss the count a release is about to start, which would stop the browser early.
     */
    const callOffQuiet = Effect.suspend(() => {
      const waiting = quiet;
      quiet = undefined;
      return waiting ? Fiber.interrupt(waiting) : Effect.void;
    });

    const hold = Effect.acquireRelease(
      lock.withPermits(1)(
        Effect.gen(function* () {
          yield* callOffQuiet;
          if (running?.ended) {
            yield* stop;
          }
          const started = running ? { run: running } : yield* start;
          holds += 1;
          return {
            ...("note" in started && { note: started.note }),
            stopped: started.run.stopped,
          } satisfies HeldBrowser;
        })
      ),
      () =>
        lock.withPermits(1)(
          Effect.gen(function* () {
            holds -= 1;
            if (holds > 0 || !running) {
              return;
            }
            yield* callOffQuiet;
            quiet = yield* Effect.sleep(QUIET).pipe(
              Effect.andThen(
                lock.withPermits(1)(
                  Effect.suspend(() => (holds === 0 ? stop : Effect.void))
                )
              ),
              Effect.forkIn(served)
            );
          })
        )
    );

    return PictureBrowser.of({ hold, pages });
  });

  /** The service on a browser started by `launch`. */
  static readonly layerWith = (launch: LaunchBrowser) =>
    Layer.effect(
      PictureBrowser,
      Effect.flatMap(SubscriptionRef.make(0), (pages) =>
        PictureBrowser.make(launch, pages)
      )
    );

  /** The service on the desktop app's window, else on a browser started by `own`. */
  static readonly layerInWindow = (own: LaunchBrowser) =>
    Layer.effect(
      PictureBrowser,
      Effect.gen(function* () {
        const pages = yield* SubscriptionRef.make(0);
        return yield* PictureBrowser.make(yield* inWindow(own, pages), pages);
      })
    );

  /** The app's window where the desktop app offers one, else the browser on this machine. */
  static readonly layer = Layer.unwrap(
    Effect.gen(function* () {
      const { pictureWindow } = yield* ServerConfig;
      const own = yield* launchHere;
      return pictureWindow
        ? PictureBrowser.layerInWindow(own)
        : PictureBrowser.layerWith(own);
    })
  );

  /** No browser at all: a test that draws with an editor or not at all. */
  static readonly layerTest = PictureBrowser.layerWith(
    Effect.fail(
      new BrowserUnavailable({
        message: `no browser to draw pictures with in this test: ${INSTALL}`,
      })
    )
  );
}
