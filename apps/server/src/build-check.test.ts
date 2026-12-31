/**
 * `handoff`'s check (ADR 0017), as an agent calls it: a page held against a build the test serves,
 * read in this machine's Chrome. The editor's drawing of the page is played by the test: its
 * picture page answers each request with a drawing of the design served beside the builds, its
 * elements named by the page's node ids, as the editor names them.
 */
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it as plain } from "@effect/vitest";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import { Effect, FileSystem, Layer, type Scope, Stream } from "effect";
import { AppLog } from "./app-log.ts";
import { ServerConfig } from "./config.ts";
import { EventBus } from "./events.ts";
import { OpenProject } from "./project.ts";
import {
  BuildBrowser,
  type BuildReading,
  type CheckBrowser,
  inPageSource,
  SESSION_PROFILE,
} from "./services/build-browser.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { pngSize } from "./services/mcp/build-check.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { installedBrowsers } from "./services/picture-browser.ts";
import { Screenshots } from "./services/screenshots.ts";
import { Storage } from "./services/storage.ts";
import { aServersBrowser } from "./testing/pictures.ts";
import { callTool, ProjectTest } from "./testing/project.ts";
import {
  ASKS_NO_KEYRING,
  aRecordingBrowser,
} from "./testing/recording-browser.ts";
import { slowIt as it, SLOW_TEST_TIMEOUT_MS } from "./testing/slow-it.ts";

const NO_DIFFERENCES = /^No differences/;
const THREE_DIFFERENCES = /^3 differences/;
const ONE_DIFFERENCE = /^1 difference:/;
const SOME_DIFFERENCES = /^\d+ differences?:/;

/** The installed Chrome this machine has, which the check drives. */
const chrome = installedBrowsers(
  { arch: process.arch, platform: process.platform },
  { env: {}, home: "/nonexistent", path: "" }
).find((file) => existsSync(file));

/** The page: a title, an empty search field, a button in a row, and a status line. */
const PAGE = `${JSON.stringify({
  root: {
    children: [
      {
        id: "title",
        level: 1,
        role: "heading",
        size: 24,
        text: "Orders",
        type: "text",
        weight: 700,
      },
      {
        component: "Input",
        from: "@ultrapaint/system",
        id: "search",
        props: { placeholder: "Boat or berth" },
        type: "instance",
      },
      {
        children: [
          {
            children: [
              {
                color: "#ffffff",
                id: "new-label",
                role: "paragraph",
                text: "New order",
                type: "text",
              },
            ],
            fill: "#2563eb",
            id: "new",
            padding: 8,
            radius: 6,
            type: "row",
          },
        ],
        gap: 8,
        id: "actions",
        type: "row",
      },
      { id: "status", role: "paragraph", text: "Status", type: "text" },
    ],
    gap: 12,
    id: "root",
    padding: 16,
    type: "page",
  },
  version: 1,
})}\n`;

const BODY = `<body style="margin:0;background:#fff;font:16px/1.5 sans-serif">`;

/** The search field's box, its text in the page's own colour. */
const FIELD =
  "all:unset;display:block;height:24px;color:#111827;font:14px/24px sans-serif";

/** The page as the editor draws it: each element named by its node's id. */
const DESIGN = `<!doctype html><html>${BODY}
<style>input::placeholder { color: #6b7280 }</style>
<div data-ed-node="root" style="display:flex;flex-direction:column;gap:12px;padding:16px;background:#fff">
  <div data-ed-node="title" style="font-size:24px;font-weight:700">Orders</div>
  <label data-ed-node="search" style="display:flex"><input placeholder="Boat or berth" style="${FIELD};width:100%"></label>
  <div data-ed-node="actions" style="display:flex;gap:8px">
    <div data-ed-node="new" style="display:flex;background:#2563eb;border-radius:6px;padding:8px">
      <span data-ed-node="new-label" style="color:#fff">New order</span>
    </div>
  </div>
  <div data-ed-node="status">Status</div>
</div></body></html>`;

/**
 * A build of the page: other tags, margins for gaps, a wrapper more, the same look. Its field's
 * text is of another colour than the design's, which shows only once something is typed.
 */
const build = (
  radius: string,
  status: string,
  placeholder: string
) => `<!doctype html><html>${BODY}
<style>input { color: #1d4ed8 !important } input::placeholder { color: ${placeholder} }</style>
<main style="padding:16px">
  <h1 style="margin:0 0 12px;font-size:24px;font-weight:700;line-height:1.5">Orders</h1>
  <input placeholder="Boat or berth" style="${FIELD};margin-bottom:12px">
  <section><div style="display:flex">
    <button style="all:unset;display:flex;background:#2563eb;border-radius:${radius};padding:8px;color:#fff;font:inherit">New order</button>
  </div></section>
  <p style="margin:12px 0 0">${status}</p>
</main></body></html>`;

/** A page of the check's look, holding `body`. */
const aPage = (body: string) => `<!doctype html><html>${BODY}${body}</html>`;

/** A block of a page, as tall as asked, in one colour. */
const block = (height: number | string, colour: string, style = "") =>
  `<div style="height:${typeof height === "number" ? `${height}px` : height};background:${colour};${style}"></div>`;

const PAGES: Record<string, string> = {
  // A backdrop that stays in the window while the page scrolls over it.
  "/backdrop": aPage(
    `<style>body { background: linear-gradient(#00ff00, #00ff00) fixed !important }</style>${block(2000, "none")}`
  ),
  // A bar held at each end of the window, over a page longer than it.
  "/bars": aPage(
    `${block(40, "#ff0000", "position:fixed;top:0;left:0;right:0")}${block(40, "#0000ff", "position:fixed;bottom:0;left:0;right:0")}${block(2000, "#00ff00")}`
  ),
  "/broken": build("999px", "State", "#dc2626"),
  // The clean build with a chat box fixed over it.
  "/chat": build("6px", "Status", "#6b7280").replace(
    "</body>",
    '<div style="position:fixed;right:24px;bottom:24px;padding:12px;background:#111827;color:#fff">Chat with us</div></body>'
  ),
  "/clean": build("6px", "Status", "#6b7280"),
  "/design": DESIGN,
  // A list whose end is far down: longer than its picture may be.
  "/endless": aPage(`${block(2900, "#00ff00")}${block(47_100, "#ff0000")}`),
  // The design's page in a dark colour scheme, and another one in a light.
  "/follows-the-scheme": build(
    "6px",
    "<style>.day { display: none } @media (prefers-color-scheme: light) { .day { display: inline } .night { display: none } }</style><span class=night>Status</span><span class=day>Day</span>",
    "#6b7280"
  ),
  // The clean build with another text than its status, far below the window.
  "/late": build("6px", "State", "#6b7280").replace(
    'margin:12px 0 0"',
    'margin:1500px 0 0"'
  ),
  // A right-to-left page wider than the window, which shows its right end.
  "/leftward": aPage(
    `<div style="width:2400px;display:flex">${block(2000, "#0000ff", "width:1440px")}${block(2000, "#00ff00", "width:960px")}</div>`
  ).replace("<html>", '<html dir="rtl">'),
  "/login": `<!doctype html><html>${BODY}<h1>Sign in</h1></body></html>`,
  // A page longer than the window, its end in another colour than the rest.
  "/long": aPage(`${block(1900, "#00ff00")}${block(100, "#ff0000")}`),
  "/notes": `<!doctype html><html>${BODY}<textarea style="height:96px;font:14px/20px sans-serif">Berth 4</textarea></body></html>`,
  "/redraws": aPage(
    `${block("100vh", "#00ff00")}${block(1100, "#ff0000")}<script>addEventListener("resize", () => { document.body.style.paddingTop = "500px"; });</script>`
  ),
  // A page that draws itself anew when its window changes size.
  // A page that resizes a frame of its own, which tells it so.
  "/reframes": aPage(
    `<p id="said">Waiting</p><iframe id="frame" style="width:200px;height:100px" srcdoc="<script>addEventListener('resize', () => parent.told())</script>"></iframe><script>function told() { said.textContent = "Resized"; } frame.onload = () => { frame.style.width = "300px"; };</script>`
  ),
  // A page that opens scrolled to a place of it, under a bar held at the window's top.
  "/scrolled": aPage(
    `${block(40, "#0000ff", "position:fixed;top:0;left:0;right:0")}${block(1000, "#ff0000")}${block(1500, "#00ff00")}<script>scrollTo(0, 1000);</script>`
  ),
  "/short": aPage(block(300, "#00ff00")),
  // The design's page, about as long as a picture of a build goes.
  "/tall-design": DESIGN.replace("</body>", `${block(2700, "#fff")}</body>`),
};

/** The builds and the design, served on a port of their own. */
const served = Effect.gen(function* () {
  const server = yield* Effect.acquireRelease(
    Effect.sync(() =>
      createServer((request, response) => {
        // A build behind a login: signing in leaves a cookie, which its pages ask for.
        if (request.url === "/signin") {
          response.writeHead(200, {
            "content-type": "text/html",
            "set-cookie": "session=1; Max-Age=3600; Path=/",
          });
          response.end(`<!doctype html><html>${BODY}Signed in</body></html>`);
          return;
        }
        // An app that sends whoever is not signed in to its sign-in page, which answers.
        if (request.url === "/moved") {
          response.writeHead(302, { location: "/login" });
          response.end();
          return;
        }
        const signedIn = (request.headers.cookie ?? "").includes("session=1");
        if (request.url === "/private" && !signedIn) {
          response.writeHead(401, { "content-type": "text/html" });
          response.end("sign in first");
          return;
        }
        const page =
          PAGES[request.url === "/private" ? "/clean" : (request.url ?? "")];
        response.writeHead(page === undefined ? 404 : 200, {
          "content-type": "text/html",
        });
        response.end(page ?? "not here");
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
  return `http://127.0.0.1:${port}`;
});

/**
 * The editor's picture page, played by the test: each picture asked is the design served at
 * `design`, drawn at the size asked, with its elements. It draws with the check's own browser, so
 * it keeps each drawing: once the person's session is kept, that browser is the check's alone.
 */
const aDrawingEditor = (design: string) =>
  Effect.gen(function* () {
    const screenshots = yield* Screenshots;
    const builds = yield* BuildBrowser;
    const drawings = new Map<string, BuildReading>();
    yield* Effect.forkScoped(
      screenshots.pictureRequests.pipe(
        Stream.runForEach((request) =>
          Effect.gen(function* () {
            const size = `${request.width}×${request.height}`;
            const drawn =
              drawings.get(size) ??
              (yield* Effect.gen(function* () {
                const browser = yield* builds.open;
                return yield* browser.read(design, {
                  dark: false,
                  height: request.height,
                  width: request.width,
                });
              }));
            drawings.set(size, drawn);
            yield* screenshots.deliver({
              dataUrl: `data:image/png;base64,${Buffer.from(drawn.png).toString("base64")}`,
              elements: drawn.elements,
              requestId: request.requestId,
            });
          }).pipe(Effect.scoped, Effect.orDie)
        )
      ),
      { startImmediately: true }
    );
  });

/** The window the builds are read in. */
const WINDOW = { dark: false, height: 900, width: 1440 };

/** A picture of the build at `url`, as an agent hands one in, in a file: its path. */
const aPictureOf = (url: string) =>
  Effect.gen(function* () {
    const browser = yield* (yield* BuildBrowser).open;
    const read = yield* browser.read(url, WINDOW);
    const fs = yield* FileSystem.FileSystem;
    const dir = yield* fs.makeTempDirectoryScoped();
    const file = `${dir}/build.png`;
    yield* fs.writeFile(file, read.png);
    return file;
  });

/** The colour of a picture at a place of it, in a browser's page: red, green and blue. */
const colourAtInBrowser = async (asked: {
  readonly png: string;
  readonly x: number;
  readonly y: number;
}) => {
  const image = new Image();
  image.src = `data:image/png;base64,${asked.png}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const g = canvas.getContext("2d");
  g?.drawImage(image, -asked.x, -asked.y);
  return [...(g?.getImageData(0, 0, 1, 1).data ?? [])].slice(0, 3).join(",");
};
const RED = "255,0,0";
const GREEN = "0,255,0";
const BLUE = "0,0,255";
/** What a difference is boxed in on the check's picture. */
const MARKED = "225,29,72";

const colourAt = (
  browser: CheckBrowser,
  png: Uint8Array,
  x: number,
  y: number
) =>
  browser.run(colourAtInBrowser, {
    png: Buffer.from(png).toString("base64"),
    x,
    y,
  });

/** A build read in the window: its picture, that picture's height, and the colour at a height of it. */
const pictured = Effect.fnUntraced(function* (url: string) {
  const browser = yield* (yield* BuildBrowser).open;
  const { elements, png } = yield* browser.read(url, WINDOW);
  return {
    at: (y: number) => colourAt(browser, png, 720, y),
    elements,
    height: pngSize(png)?.height,
  };
});

/** A check of the page against `url`, as an agent asks for it. */
const check = (url: string) =>
  callTool(EditorTools, "handoff", {
    action: "check",
    target: "orders.page.json",
    url,
  });

const withAProject = <A, E>(
  body: (
    origin: string
  ) => Effect.Effect<
    A,
    E,
    Layer.Success<ReturnType<typeof ProjectTest>> | Scope.Scope
  >,
  design: string
) =>
  Effect.gen(function* () {
    const origin = yield* served;
    yield* aDrawingEditor(`${origin}${design}`);
    return yield* body(origin);
  }).pipe(
    Effect.provide(
      ProjectTest({
        files: { "designs/orders.page.json": PAGE },
        pictureBrowser: aServersBrowser,
      })
    ),
    Effect.scoped
  );

describe("a function the check's browser runs in a page", () => {
  plain(
    "runs as a server started through tsx writes it, calling a __name the page lacks",
    () => {
      // A function as esbuild writes it when it keeps names.
      const named = new Function(
        "return function plus(n) { __name(plus, 'plus'); return n + 1; }"
      )() as (n: number) => number;
      const inPage = new Function(`return ${inPageSource(named)}`)() as (
        n: number
      ) => number;
      assert.strictEqual(inPage(1), 2);
    }
  );
});

describe("the check's browser, as it is started", () => {
  for (const kept of [false, true]) {
    // real clock: a real process, which stops by itself.
    it.live.skipIf(process.platform !== "linux")(
      `asks the computer's keyring for nothing, ${kept ? "in the session the person kept" : "in a profile of its own"}`,
      () =>
        Effect.gen(function* () {
          const { dir, startedWith } = yield* aRecordingBrowser;
          const builds = BuildBrowser.layer.pipe(
            Layer.provideMerge(Storage.layer),
            Layer.provide(AppLog.layer),
            Layer.provide(EventBus.layer),
            Layer.provide(
              ServerConfig.layerTest({ machine: { path: dir, tmpdir: dir } })
            ),
            Layer.provideMerge(NodeServices.layer)
          );
          yield* Effect.gen(function* () {
            const fs = yield* FileSystem.FileSystem;
            const session = `${yield* (yield* Storage).stateDir}/${SESSION_PROFILE}`;
            if (kept) {
              yield* fs.makeDirectory(session, { recursive: true });
            }
            yield* Effect.flip((yield* BuildBrowser).open);
            const args = yield* startedWith;
            assert.includeMembers(args, ASKS_NO_KEYRING);
            // One profile always: without one, Chrome opens the person's own.
            const profiles = args.filter((arg) =>
              arg.startsWith("--user-data-dir=")
            );
            assert.lengthOf(profiles, 1);
            assert.strictEqual(
              profiles[0] === `--user-data-dir=${session}`,
              kept
            );
          }).pipe(Effect.scoped, Effect.provide(builds));
        }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
    );
  }
});

/**
 * A test on the real clock that a real browser runs, skipped where there is none: it reads the
 * builds as the server reads a person's.
 */
const withChrome = <E>(
  name: string,
  body: (
    origin: string
  ) => Effect.Effect<
    void,
    E,
    Layer.Success<ReturnType<typeof ProjectTest>> | Scope.Scope
  >,
  design = "/design"
) =>
  // real clock: a real browser reads the builds and draws their pictures.
  it.live.skipIf(process.platform !== "linux")(
    name,
    ({ skip }) =>
      chrome === undefined
        ? // vitest's skip throws, which is how a test is told to stop: the throw is its signal.
          Effect.sync(() =>
            skip(
              "no Chrome or Chromium is installed here, and the test downloads none"
            )
          )
        : withAProject(body, design),
    SLOW_TEST_TIMEOUT_MS
  );

describe("handoff's check of a build against its design", () => {
  withChrome("finds no difference in a build of another structure", (origin) =>
    Effect.gen(function* () {
      const clean = yield* check(`${origin}/clean`);
      assert.match(clean.text, NO_DIFFERENCES, clean.text);
      assert.notInclude(clean.text, "numbered");
      assert.lengthOf(clean.pictures ?? [], 1);
    })
  );

  withChrome("keeps the line height the page reads of a text area", (origin) =>
    Effect.gen(function* () {
      const browser = yield* (yield* BuildBrowser).open;
      const { elements } = yield* browser.read(`${origin}/notes`, {
        dark: false,
        height: 900,
        width: 1440,
      });
      const notes = elements.find((e) => e.tag === "textarea");
      assert.strictEqual(notes?.words?.line, 20);
    })
  );

  withChrome(
    "finds each mistake of a build, on its layer, with a numbered picture",
    (origin) =>
      Effect.gen(function* () {
        const broken = yield* check(`${origin}/broken`);
        assert.match(broken.text, THREE_DIFFERENCES, broken.text);
        assert.include(broken.text, "(new): radius 6 → 999");
        assert.include(broken.text, 'Text "Status" → "State"');
        assert.include(
          broken.text,
          'Text "Boat or berth" (search): colour #6b7280 → #dc2626'
        );
        assert.include(broken.text, "the differences numbered on both");
        assert.lengthOf(broken.pictures ?? [], 1);
      })
  );

  withChrome("lists only the text of a box fixed over the page", (origin) =>
    Effect.gen(function* () {
      const chat = yield* check(`${origin}/chat`);
      assert.match(chat.text, ONE_DIFFERENCE, chat.text);
      assert.include(chat.text, "Chat with us");
    })
  );

  withChrome(
    "reads the build in the colour scheme of the theme a page that names none is drawn in (ADR 0011)",
    (origin) =>
      Effect.gen(function* () {
        const url = `${origin}/follows-the-scheme`;
        const defaultsTo = (...themes: string[]) =>
          Effect.flatMap(OpenProject, (project) =>
            project.use(
              Effect.flatMap(DesignSystemService, (system) =>
                system.write({ ...emptyDesignSystem(), themes })
              )
            )
          );
        yield* defaultsTo("dark", "light");
        const dark = yield* check(url);
        assert.match(dark.text, NO_DIFFERENCES, dark.text);
        yield* defaultsTo("light", "dark");
        const light = yield* check(url);
        assert.include(light.text, 'Text "Status" → "Day"');
      })
  );

  withChrome(
    "given a picture of a matching build, finds no difference and says it compared pictures",
    (origin) =>
      Effect.gen(function* () {
        const clean = yield* check(yield* aPictureOf(`${origin}/clean`));
        assert.match(clean.text, NO_DIFFERENCES, clean.text);
        assert.include(clean.text, "Pictures only");
      })
  );

  withChrome(
    "given a picture of a build with mistakes, finds the places, by the layers there",
    (origin) =>
      Effect.gen(function* () {
        const broken = yield* check(yield* aPictureOf(`${origin}/broken`));
        assert.match(broken.text, SOME_DIFFERENCES, broken.text);
        assert.include(broken.text, "Pictures only");
        assert.include(broken.text, "*Status* (status)", broken.text);
        assert.lengthOf(broken.pictures ?? [], 1);
      })
  );

  withChrome(
    "says a build behind a login needs one, and how to keep it",
    (origin) =>
      Effect.gen(function* () {
        const refused = yield* Effect.flip(check(`${origin}/private`));
        assert.include(refused.message, "answered 401");
        assert.include(refused.message, "ultrapaint login");
      })
  );

  withChrome(
    "reads a build behind a login with the session the person kept",
    (origin) =>
      Effect.gen(function* () {
        // The design drawn first: the test's editor draws with the check's browser, which a kept
        // session holds for the check alone (the editor draws with its own page).
        yield* check(`${origin}/clean`);
        // What `ultrapaint login` leaves: the session's profile, signed in by the person.
        const fs = yield* FileSystem.FileSystem;
        const stateDir = yield* (yield* Storage).stateDir;
        yield* fs.makeDirectory(`${stateDir}/${SESSION_PROFILE}`, {
          recursive: true,
        });
        yield* Effect.scoped(
          Effect.gen(function* () {
            const browser = yield* (yield* BuildBrowser).open;
            yield* browser.read(`${origin}/signin`, {
              dark: false,
              height: 900,
              width: 1440,
            });
          })
        );
        const signedIn = yield* check(`${origin}/private`);
        assert.match(signedIn.text, NO_DIFFERENCES, signedIn.text);
      })
  );

  withChrome(
    "says a build that answers with an error did, rather than reporting no difference",
    (origin) =>
      Effect.gen(function* () {
        const refused = yield* Effect.flip(check(`${origin}/gone`));
        assert.include(refused.message, "answered 404");
      })
  );

  withChrome("says a build that does not answer does not", () =>
    Effect.gen(function* () {
      const unanswered = yield* Effect.flip(check("http://127.0.0.1:1/"));
      assert.include(unanswered.message, "does not answer");
    })
  );

  withChrome(
    "says when the build went to another page than the one asked",
    (origin) =>
      Effect.gen(function* () {
        const moved = yield* check(`${origin}/moved`);
        assert.include(
          moved.text,
          `The build went to ${origin}/login`,
          moved.text
        );
      })
  );
});

describe("the check's picture of a build", () => {
  withChrome(
    "goes down to the end of a build longer than the window",
    (origin) =>
      Effect.gen(function* () {
        const long = yield* pictured(`${origin}/long`);
        assert.strictEqual(long.height, 2000);
        assert.strictEqual(yield* long.at(1890), GREEN);
        assert.strictEqual(yield* long.at(1950), RED);
      })
  );

  withChrome(
    "stands whole beside the design, a difference far below the window numbered on its part",
    (origin) =>
      Effect.gen(function* () {
        const late = yield* check(`${origin}/late`);
        assert.include(late.text, 'Text "State" is not in the design');
        const [side] = late.pictures ?? [];
        assert(side !== undefined);
        const browser = yield* (yield* BuildBrowser).open;
        const { elements } = yield* browser.read(`${origin}/late`, WINDOW);
        const state = elements.find((e) => e.text === "State");
        assert(state !== undefined && state.y > WINDOW.height);
        // The two pictures 24 px apart, under a header of 32, the whole scaled to its width.
        const scale = (pngSize(side)?.width ?? 0) / (2 * WINDOW.width + 24);
        const middle = Math.round(
          (WINDOW.width + 24 + state.x + state.width / 2) * scale
        );
        const under = Math.round((32 + state.y + state.height + 1) * scale);
        assert.strictEqual(
          yield* colourAt(browser, side, middle, under),
          MARKED
        );
      })
  );

  withChrome("is the window of a build that fits in it", (origin) =>
    Effect.gen(function* () {
      const short = yield* pictured(`${origin}/short`);
      assert.strictEqual(short.height, WINDOW.height);
      assert.strictEqual(yield* short.at(299), GREEN);
      assert.strictEqual(yield* short.at(301), "255,255,255");
    })
  );

  withChrome(
    "draws a bar held at an end of the window once, where the check read it",
    (origin) =>
      Effect.gen(function* () {
        const bars = yield* pictured(`${origin}/bars`);
        assert.strictEqual(bars.height, 2000);
        assert.strictEqual(yield* bars.at(20), RED);
        assert.strictEqual(yield* bars.at(880), BLUE);
        assert.strictEqual(yield* bars.at(980), GREEN);
        assert.strictEqual(yield* bars.at(1980), GREEN);
      })
  );

  withChrome(
    "shows the layout the check read, on a page that draws itself anew at another size",
    (origin) =>
      Effect.gen(function* () {
        const redraws = yield* pictured(`${origin}/redraws`);
        assert.strictEqual(redraws.height, 2000);
        assert.strictEqual(yield* redraws.at(5), GREEN);
        assert.strictEqual(yield* redraws.at(895), GREEN);
        assert.strictEqual(yield* redraws.at(905), RED);
      })
  );

  withChrome(
    "is taken after a page was told of every size it has, a frame's too",
    (origin) =>
      Effect.gen(function* () {
        const { elements } = yield* pictured(`${origin}/reframes`);
        assert(elements.some((e) => e.text === "Resized"));
      })
  );

  withChrome("stops at a set height on a build that goes on and on", (origin) =>
    Effect.gen(function* () {
      const endless = yield* pictured(`${origin}/endless`);
      assert.strictEqual(endless.height, 3000);
      assert.strictEqual(yield* endless.at(2950), RED);
    })
  );

  withChrome(
    "reaches a window past the end of a longer design",
    (origin) =>
      Effect.gen(function* () {
        const endless = yield* check(`${origin}/endless`);
        const [side] = endless.pictures ?? [];
        assert(side !== undefined);
        const { height = 0, width = 0 } = pngSize(side) ?? {};
        // The two pictures 24 px apart, under a header of 32: the design's is over 2,700 px tall.
        const drawn = (height * (2 * WINDOW.width + 24)) / width - 32;
        assert.isAbove(drawn, 2700 + WINDOW.height);
      }),
    "/tall-design"
  );

  withChrome("begins at the top of a page that opens scrolled", (origin) =>
    Effect.gen(function* () {
      const scrolled = yield* pictured(`${origin}/scrolled`);
      assert.strictEqual(scrolled.height, 2500);
      assert.strictEqual(yield* scrolled.at(500), RED);
      // The bar, where it was held as the check read it.
      assert.strictEqual(yield* scrolled.at(1020), BLUE);
      assert.strictEqual(yield* scrolled.at(1050), GREEN);
    })
  );

  withChrome(
    "shows the end a right-to-left page wider than the window opens at",
    (origin) =>
      Effect.gen(function* () {
        const leftward = yield* pictured(`${origin}/leftward`);
        assert.strictEqual(leftward.height, 2000);
        assert.strictEqual(yield* leftward.at(1500), BLUE);
      })
  );

  withChrome("carries a backdrop held in the window to the end", (origin) =>
    Effect.gen(function* () {
      const backdrop = yield* pictured(`${origin}/backdrop`);
      assert.strictEqual(yield* backdrop.at(1950), GREEN);
    })
  );
});
