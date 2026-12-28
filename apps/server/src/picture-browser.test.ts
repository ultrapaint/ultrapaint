import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { deflateRawSync } from "node:zlib";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import {
  type PictureWindowRequest,
  readPictureWindowLine,
} from "@ultrapaint/contracts/picture-window";
import {
  Console,
  Deferred,
  Effect,
  Exit,
  Fiber,
  FileSystem,
  Layer,
  Option,
  Ref,
  Scope,
  SubscriptionRef,
} from "effect";
import { TestClock } from "effect/testing";
import { AppLog } from "./app-log.ts";
import { ServerConfig } from "./config.ts";
import { EventBus } from "./events.ts";
import { ListenPort } from "./listen-port.ts";
import {
  BROWSER_DOWNLOADS,
  BROWSER_VERSION,
  type BrowserChoice,
  BrowserUnavailable,
  chooseBrowser,
  installedBrowsers,
  type LaunchBrowser,
  PictureBrowser,
} from "./services/picture-browser.ts";
import {
  ASKS_NO_KEYRING,
  aRecordingBrowser,
} from "./testing/recording-browser.ts";
import { slowIt } from "./testing/slow-it.ts";
import { waitFor } from "./testing/wait-for.ts";
import { readZip } from "./zip.ts";

const join = (...parts: string[]) => parts.join("/");
const SHA256 = /^[0-9a-f]{64}$/;
const PID = /^\d+$/;

/** A Linux machine whose files are `files`, where a download writes the program. */
const aMachine = (files: string[], downloads: string[] = []) =>
  ({
    downloadInto: (download, folder) =>
      Effect.sync(() => {
        downloads.push(folder);
        files.push(join(folder, download.executable));
      }),
    exists: (file) => Effect.sync(() => files.includes(file)),
    folder: "/home/me/.cache/ultrapaint/browsers",
    installed: installedBrowsers(
      { arch: "x64", platform: "linux" },
      { env: {}, home: "/home/me", path: "/opt/bin:bin" }
    ),
    join,
    system: { arch: "x64", platform: "linux" },
  }) satisfies BrowserChoice;

describe("the browser the server draws with", () => {
  it("is looked for where each system installs one, and on Linux along the PATH", () => {
    assert.deepStrictEqual(
      installedBrowsers(
        { arch: "x64", platform: "linux" },
        { env: {}, home: "/home/me", path: "/opt/bin:relative:/usr/bin" }
      ).slice(0, 3),
      [
        "/opt/bin/google-chrome",
        "/usr/bin/google-chrome",
        "/snap/bin/google-chrome",
      ]
    );
    assert.strictEqual(
      installedBrowsers(
        { arch: "arm64", platform: "darwin" },
        { env: {}, home: "/Users/me", path: "" }
      )[0],
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    );
    // Windows keeps a variable's name as it was set.
    assert.strictEqual(
      installedBrowsers(
        { arch: "x64", platform: "win32" },
        {
          env: { PROGRAMFILES: "C:\\Program Files" },
          home: "C:\\Users\\me",
          path: "",
        }
      )[0],
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
    );
  });

  it.effect("is the person's own, where one is installed", () =>
    Effect.gen(function* () {
      const downloads: string[] = [];
      const chosen = yield* chooseBrowser(
        aMachine(["/usr/bin/chromium"], downloads)
      );
      assert.deepStrictEqual(chosen, { executable: "/usr/bin/chromium" });
      assert.deepStrictEqual(downloads, []);
    })
  );

  it.effect(
    "is downloaded once, where none is installed, and the first picture says so",
    () =>
      Effect.gen(function* () {
        const downloads: string[] = [];
        const machine = aMachine([], downloads);
        const first = yield* chooseBrowser(machine);
        const again = yield* chooseBrowser(machine);
        const folder = `/home/me/.cache/ultrapaint/browsers/chrome-headless-shell-${BROWSER_VERSION}-linux64`;
        assert.deepStrictEqual(downloads, [folder]);
        assert.strictEqual(
          first.executable,
          `${folder}/chrome-headless-shell-linux64/chrome-headless-shell`
        );
        assert.include(
          first.note ?? "",
          "downloaded one to draw pictures with"
        );
        assert.deepStrictEqual(again, { executable: first.executable });
      })
  );

  it.effect("says what to install where none can be had", () =>
    Effect.gen(function* () {
      const unknown = yield* Effect.flip(
        chooseBrowser({
          ...aMachine([]),
          system: { arch: "riscv64", platform: "linux" },
        })
      );
      assert.include(unknown.message, "linux-riscv64");
      assert.include(unknown.message, "install Google Chrome or Chromium");
      const refused = yield* Effect.flip(
        chooseBrowser({
          ...aMachine([]),
          downloadInto: () =>
            Effect.fail(
              new BrowserUnavailable({ message: "the download was refused" })
            ),
        })
      );
      assert.strictEqual(refused.message, "the download was refused");
    })
  );

  it("is pinned for every system a person runs the server on", () => {
    assert.sameMembers(Object.keys(BROWSER_DOWNLOADS), [
      "darwin-arm64",
      "darwin-x64",
      "linux-arm64",
      "linux-x64",
      "win32-ia32",
      "win32-x64",
    ]);
    for (const download of Object.values(BROWSER_DOWNLOADS)) {
      assert.match(download.sha256, SHA256);
    }
  });
});

/**
 * A browser that starts at once and runs until it is stopped, or `crash` stops it; for the last
 * one started, `watched` is done once its stopping is waited for, and `gone` once it is put away.
 */
const aFakeBrowser = Effect.gen(function* () {
  const started = yield* Ref.make(0);
  const stopped = yield* Ref.make(0);
  const crash = yield* Ref.make(
    yield* Deferred.make<never, BrowserUnavailable>()
  );
  const gone = yield* Ref.make(yield* Deferred.make<void>());
  const watched = yield* Ref.make(yield* Deferred.make<void>());
  const launch = Effect.gen(function* () {
    yield* Ref.update(started, (n) => n + 1);
    const putAway = yield* Deferred.make<void>();
    yield* Ref.set(gone, putAway);
    yield* Effect.addFinalizer(() =>
      Effect.andThen(
        Ref.update(stopped, (n) => n + 1),
        Deferred.succeed(putAway, undefined)
      )
    );
    const crashed = yield* Deferred.make<never, BrowserUnavailable>();
    yield* Ref.set(crash, crashed);
    const waitedFor = yield* Deferred.make<void>();
    yield* Ref.set(watched, waitedFor);
    return {
      stopped: Effect.andThen(
        Deferred.succeed(waitedFor, undefined),
        Deferred.await(crashed)
      ),
    };
  });
  return { crash, gone, launch, started, stopped, watched };
});

/** Holds the browser for as long as it takes, then lets it go. */
const draws = Effect.scoped(
  Effect.flatMap(PictureBrowser, (browser) => browser.hold)
);

describe("the server's browser", () => {
  it.effect(
    "is stopped a quiet minute after the last picture, and started again for the next",
    () =>
      Effect.gen(function* () {
        const fake = yield* aFakeBrowser;
        yield* Effect.gen(function* () {
          yield* draws;
          yield* draws;
          assert.strictEqual(yield* Ref.get(fake.started), 1);
          yield* TestClock.adjust("59 seconds");
          assert.strictEqual(yield* Ref.get(fake.stopped), 0);
          yield* TestClock.adjust("1 second");
          assert.strictEqual(yield* Ref.get(fake.stopped), 1);
          yield* draws;
          assert.strictEqual(yield* Ref.get(fake.started), 2);
        }).pipe(Effect.provide(PictureBrowser.layerWith(fake.launch)));
      })
  );

  it.effect("stays open while pictures keep coming within the minute", () =>
    Effect.gen(function* () {
      const fake = yield* aFakeBrowser;
      yield* Effect.gen(function* () {
        yield* draws;
        yield* TestClock.adjust("50 seconds");
        yield* draws;
        yield* TestClock.adjust("50 seconds");
        assert.strictEqual(yield* Ref.get(fake.stopped), 0);
        yield* TestClock.adjust("10 seconds");
        assert.strictEqual(yield* Ref.get(fake.stopped), 1);
        assert.strictEqual(yield* Ref.get(fake.started), 1);
      }).pipe(Effect.provide(PictureBrowser.layerWith(fake.launch)));
    })
  );

  it.effect("is never stopped while a picture is being drawn", () =>
    Effect.gen(function* () {
      const fake = yield* aFakeBrowser;
      yield* Effect.gen(function* () {
        const browser = yield* PictureBrowser;
        const drawing = yield* Scope.make();
        yield* browser.hold.pipe(Scope.provide(drawing));
        yield* TestClock.adjust("5 minutes");
        assert.strictEqual(yield* Ref.get(fake.stopped), 0);
        yield* Scope.close(drawing, Exit.void);
        yield* TestClock.adjust("1 minute");
        assert.strictEqual(yield* Ref.get(fake.stopped), 1);
      }).pipe(Effect.provide(PictureBrowser.layerWith(fake.launch)));
    })
  );

  it.effect("is put away when it stops by itself with nothing to draw", () =>
    Effect.gen(function* () {
      const fake = yield* aFakeBrowser;
      yield* Effect.gen(function* () {
        yield* draws;
        yield* Deferred.await(yield* Ref.get(fake.watched));
        yield* Deferred.fail(
          yield* Ref.get(fake.crash),
          new BrowserUnavailable({ message: "it crashed" })
        );
        yield* Deferred.await(yield* Ref.get(fake.gone));
        assert.strictEqual(yield* Ref.get(fake.stopped), 1);
      }).pipe(Effect.provide(PictureBrowser.layerWith(fake.launch)));
    })
  );

  it.effect("is started again once it stopped by itself", () =>
    Effect.gen(function* () {
      const fake = yield* aFakeBrowser;
      yield* Effect.gen(function* () {
        const browser = yield* PictureBrowser;
        const failure = yield* Effect.scoped(
          Effect.gen(function* () {
            const held = yield* browser.hold;
            yield* Deferred.fail(
              yield* Ref.get(fake.crash),
              new BrowserUnavailable({ message: "it crashed" })
            );
            return yield* Effect.flip(held.stopped);
          })
        );
        assert.strictEqual(failure.message, "it crashed");
        yield* Deferred.await(yield* Ref.get(fake.gone));
        assert.strictEqual(yield* Ref.get(fake.stopped), 1);
        yield* draws;
        assert.strictEqual(yield* Ref.get(fake.started), 2);
      }).pipe(Effect.provide(PictureBrowser.layerWith(fake.launch)));
    })
  );

  it.effect("is stopped with the server", () =>
    Effect.gen(function* () {
      const fake = yield* aFakeBrowser;
      yield* draws.pipe(Effect.provide(PictureBrowser.layerWith(fake.launch)));
      assert.strictEqual(yield* Ref.get(fake.started), 1);
      assert.strictEqual(yield* Ref.get(fake.stopped), 1);
    })
  );
});

/**
 * The desktop app at the other end of the server's stdout: it opens a window for each request
 * while `opens` holds, whose picture page connects to the server, and closes it when told to.
 * `atStart` is what the server asked for as it started, `asked` what it did since, in order, and
 * `letGo` is done once it lets a window go.
 */
const anApp = (opens = true) => {
  const atStart: PictureWindowRequest["pictureWindow"][] = [];
  const asked: PictureWindowRequest["pictureWindow"][] = [];
  const letGo = Deferred.makeUnsafe<void>();
  let pages: SubscriptionRef.SubscriptionRef<number> | undefined;
  const console = Object.assign(Object.create(globalThis.console), {
    log: (line: string) => {
      const request = readPictureWindowLine(line);
      // The server's log, which goes the same way here.
      if (Option.isNone(request)) {
        return;
      }
      const { pictureWindow } = request.value;
      if (!pages) {
        atStart.push(pictureWindow);
        return;
      }
      asked.push(pictureWindow);
      if (opens) {
        Effect.runSync(
          SubscriptionRef.set(pages, pictureWindow === "open" ? 1 : 0)
        );
      }
      if (pictureWindow === "close") {
        Deferred.doneUnsafe(letGo, Effect.void);
      }
    },
  });
  /** The window crashes, or its page goes: its connection is gone. */
  const loseWindow = Effect.flatMap(PictureBrowser, (browser) =>
    SubscriptionRef.set(browser.pages, 0)
  );
  /** `effect`, on a server offered this app's windows, whose own browser `own` starts. */
  const serves =
    (own: LaunchBrowser) =>
    <A, E>(effect: Effect.Effect<A, E, PictureBrowser | Scope.Scope>) =>
      Effect.gen(function* () {
        ({ pages } = yield* PictureBrowser);
        return yield* effect;
      }).pipe(
        Effect.scoped,
        Effect.provide(
          PictureBrowser.layerInWindow(own).pipe(
            Layer.provide(AppLog.layer),
            Layer.provide(EventBus.layer)
          )
        ),
        Effect.provideService(Console.Console, console)
      );
  return { asked, atStart, letGo, loseWindow, serves };
};

describe("the desktop app's picture window", () => {
  it.effect(
    "draws in place of the server's browser, and is let go a quiet minute after the last picture",
    () =>
      Effect.gen(function* () {
        const own = yield* aFakeBrowser;
        const app = anApp();
        yield* Effect.gen(function* () {
          assert.deepStrictEqual(app.asked, []);
          yield* draws;
          yield* draws;
          yield* TestClock.adjust("59 seconds");
          assert.deepStrictEqual(app.asked, ["open"]);
          yield* TestClock.adjust("1 second");
          assert.deepStrictEqual(app.asked, ["open", "close"]);
          yield* draws;
          assert.deepStrictEqual(app.asked, ["open", "close", "open"]);
        }).pipe(app.serves(own.launch));
        assert.strictEqual(yield* Ref.get(own.started), 0);
      })
  );

  it.effect("is let go with the server", () =>
    Effect.gen(function* () {
      const app = anApp();
      yield* draws.pipe(app.serves((yield* aFakeBrowser).launch));
      assert.deepStrictEqual(app.asked, ["open", "close"]);
    })
  );

  it.effect(
    "gives way to the server's own browser when its page has not opened in 20 seconds",
    () =>
      Effect.gen(function* () {
        const own = yield* aFakeBrowser;
        const app = anApp(false);
        yield* Effect.gen(function* () {
          const drawing = yield* Effect.forkChild(draws, {
            startImmediately: true,
          });
          yield* TestClock.adjust("19 seconds");
          assert.strictEqual(yield* Ref.get(own.started), 0);
          yield* TestClock.adjust("1 second");
          yield* Fiber.join(drawing);
          // Not to be drawn in by surprise, should it open after all.
          assert.deepStrictEqual(app.asked, ["open", "close"]);
          assert.strictEqual(yield* Ref.get(own.started), 1);
          yield* TestClock.adjust("1 minute");
          assert.strictEqual(yield* Ref.get(own.stopped), 1);
        }).pipe(app.serves(own.launch));
      })
  );

  it.effect("says why neither it nor a browser of the server's draws", () =>
    Effect.gen(function* () {
      const app = anApp(false);
      const refused = Effect.fail(
        new BrowserUnavailable({ message: "no browser was found" })
      );
      yield* Effect.gen(function* () {
        const drawing = yield* Effect.forkChild(Effect.flip(draws), {
          startImmediately: true,
        });
        yield* TestClock.adjust("20 seconds");
        const { message } = yield* Fiber.join(drawing);
        assert.strictEqual(
          message,
          "the desktop app's picture window did not open in 20 seconds, and no browser was found"
        );
        // Not waited for again by each picture asked meanwhile, then tried again.
        assert.strictEqual((yield* Effect.flip(draws)).message, message);
        assert.deepStrictEqual(app.asked, ["open", "close"]);
        yield* TestClock.adjust("5 minutes");
        const again = yield* Effect.forkChild(Effect.flip(draws), {
          startImmediately: true,
        });
        yield* TestClock.adjust("20 seconds");
        yield* Fiber.join(again);
        assert.deepStrictEqual(app.asked, ["open", "close", "open", "close"]);
      }).pipe(app.serves(refused));
    })
  );

  it.effect(
    "closed under a picture, fails it with why, and opens again for the next",
    () =>
      Effect.gen(function* () {
        const app = anApp();
        yield* Effect.gen(function* () {
          const { message } = yield* Effect.scoped(
            Effect.gen(function* () {
              const { stopped } = yield* (yield* PictureBrowser).hold;
              const drawing = yield* Effect.forkChild(Effect.flip(stopped), {
                startImmediately: true,
              });
              yield* app.loseWindow;
              return yield* Fiber.join(drawing);
            })
          );
          assert.strictEqual(
            message,
            "the desktop app's picture window closed before it drew this one: ask for it again"
          );
          yield* Deferred.await(app.letGo);
          yield* draws;
          assert.deepStrictEqual(app.asked, ["open", "close", "open"]);
        }).pipe(app.serves((yield* aFakeBrowser).launch));
      })
  );

  it.effect(
    "left by a run of the server that was killed is let go as the next starts",
    () =>
      Effect.gen(function* () {
        const app = anApp();
        yield* Effect.void.pipe(app.serves((yield* aFakeBrowser).launch));
        assert.deepStrictEqual(app.atStart, ["close"]);
        assert.deepStrictEqual(app.asked, []);
      })
  );
});

/** A zip of `entries`, as a zip tool on Unix writes one: modes kept, files deflated. */
const aZip = (
  entries: readonly { name: string; mode: number; text?: string }[]
) => {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const { mode, name, text } of entries) {
    const packed = deflateRawSync(Buffer.from(text ?? ""));
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04_03_4b_50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02_01_4b_50, 0);
    central.writeUInt8(3, 5);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(mode * 0x1_00_00, 38);
    central.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, packed);
    directory.push(central, nameBytes);
    offset += local.length + nameBytes.length + packed.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06_05_4b_50, 0);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...directory, end]));
};

describe("a downloaded browser's zip", () => {
  it("is read with its folders, its programs and its links", () => {
    const read = readZip(
      aZip([
        { mode: 0o04_0755, name: "chrome/" },
        { mode: 0o10_0755, name: "chrome/chrome", text: "#!program" },
        { mode: 0o12_0777, name: "chrome/latest", text: "chrome" },
      ])
    );
    assert.isTrue("entries" in read);
    if (!("entries" in read)) {
      return;
    }
    assert.deepStrictEqual(
      read.entries.map(({ kind, mode, name }) => ({ kind, mode, name })),
      [
        { kind: "directory", mode: 0o755, name: "chrome" },
        { kind: "file", mode: 0o755, name: "chrome/chrome" },
        { kind: "link", mode: 0o777, name: "chrome/latest" },
      ]
    );
    assert.strictEqual(
      new TextDecoder().decode(read.entries[1]?.bytes()),
      "#!program"
    );
  });

  it("is refused when an entry would be written outside its folder", () => {
    assert.deepStrictEqual(
      readZip(aZip([{ mode: 0o10_0644, name: "../escape", text: "x" }])),
      { problem: 'it holds "../escape", outside its folder' }
    );
    assert.deepStrictEqual(readZip(new Uint8Array(40)), {
      problem: "it is not a zip file",
    });
  });
});

/** The installed Chrome this machine has, which the test drives. */
const chrome = installedBrowsers(
  { arch: process.arch, platform: process.platform },
  { env: {}, home: "/nonexistent", path: "" }
).find((file) => existsSync(file));

/** The processes whose command line names `text`: Linux shows them under `/proc`. */
const processesNaming = (text: string) =>
  readdirSync("/proc")
    .filter((entry) => PID.test(entry))
    .filter((pid) => {
      try {
        return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes(text);
      } catch {
        // The process ended while it was read.
        return false;
      }
    });

/** The server's browser as a server on `machine` starts it, its editor served at `editorPort`. */
const browsersOn = (
  editorPort: number,
  machine: { home?: string; path?: string; tmpdir: string }
) =>
  PictureBrowser.layer.pipe(
    Layer.provide(AppLog.layer),
    Layer.provide(EventBus.layer),
    Layer.provide(ListenPort.layer),
    Layer.provide(ServerConfig.layerTest({ editorPort, machine })),
    Layer.provide(NodeServices.layer)
  );

describe("the server's browser, as it is started", () => {
  // real clock: a real process, which stops by itself.
  slowIt.live.skipIf(process.platform !== "linux")(
    "asks the computer's keyring for nothing",
    () =>
      Effect.gen(function* () {
        const { dir, startedWith } = yield* aRecordingBrowser;
        yield* Effect.gen(function* () {
          const held = yield* (yield* PictureBrowser).hold;
          yield* Effect.flip(held.stopped);
          assert.includeMembers(yield* startedWith, ASKS_NO_KEYRING);
        }).pipe(
          Effect.scoped,
          Effect.provide(browsersOn(1, { path: dir, tmpdir: dir }))
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );
});

describe("the server's browser, on this machine's Chrome", () => {
  // real clock: a real browser, started and stopped as the server does it.
  it.live.skipIf(process.platform !== "linux")(
    "opens the picture page, and is gone with the server, its processes all stopped",
    ({ skip }) =>
      Effect.gen(function* () {
        if (chrome === undefined) {
          // vitest's skip throws, which is how a test is told to stop: the throw is its signal.
          return yield* Effect.sync(() =>
            skip(
              "no Chrome or Chromium is installed here, and the test downloads none"
            )
          );
        }
        const fs = yield* FileSystem.FileSystem;
        const tmp = yield* fs.makeTempDirectoryScoped({
          prefix: "up-browser-",
        });
        const opened = yield* Deferred.make<void>();
        // The editor's dev server, as `--dev` has it: it serves the picture page.
        const server = yield* Effect.acquireRelease(
          Effect.sync(() =>
            createServer((request, response) => {
              if (request.url === "/picture.html") {
                Deferred.doneUnsafe(opened, Effect.void);
              }
              response.end("<html><body>pictures</body></html>");
            })
          ),
          (serving) =>
            Effect.sync(() => {
              serving.closeAllConnections();
              serving.close();
            })
        );
        const port = yield* Effect.callback<number>((resume) => {
          server.listen(0, "127.0.0.1", () => {
            const address = server.address();
            resume(
              Effect.succeed(
                typeof address === "object" && address ? address.port : 0
              )
            );
          });
        });
        const browsers = browsersOn(port, { home: tmp, tmpdir: tmp });
        yield* Effect.gen(function* () {
          const browser = yield* PictureBrowser;
          yield* Effect.scoped(
            Effect.gen(function* () {
              const held = yield* browser.hold;
              assert.isUndefined(held.note);
              yield* Deferred.await(opened).pipe(Effect.timeout("20 seconds"));
              assert.isNotEmpty(processesNaming(tmp));
            })
          );
        }).pipe(Effect.provide(browsers));
        // The server stopped: every process of its browser with it, within the grace it gives.
        yield* waitFor(
          Effect.sync(() => processesNaming(tmp)),
          (left) => left.length === 0,
          { within: "5 seconds" }
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    30_000
  );
});
