/**
 * `get_screenshot`'s `at` (ADR 0008): what an agent is told is at a point of the picture it was
 * last given, whoever else looks at the same screen, and once the design has changed.
 */
import { assert, describe } from "@effect/vitest";
import type {
  PictureLayers,
  ScreenshotRequest,
} from "@ultrapaint/contracts/screenshots";
import { Effect, FileSystem, type Layer, type Scope, Stream } from "effect";
import { McpSchema } from "effect/ai";
import { CallingSession, MCP_TOKEN_HEADER } from "./services/mcp/access.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { GetScreenshot } from "./services/mcp/screenshot.ts";
import { ThreadSessions } from "./services/threads/thread-session.ts";
import { ThreadStore } from "./services/threads/thread-store.ts";
import { subscribed, TestEnv, TestServer } from "./testing/harness.ts";
import type { ToolResult } from "./testing/mcp.ts";
import {
  aPicturePageWith,
  aServersBrowser,
  TINY_PNG,
} from "./testing/pictures.ts";
import {
  callRawTool,
  callTool,
  ProjectFixture,
  ProjectTest,
} from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/** A page with one button, 20 pixels in from its top left. */
const ORDERS = {
  root: {
    children: [
      {
        component: "Button",
        from: "@ultrapaint/system",
        id: "save",
        props: { variant: "default" },
        text: "Save",
        type: "instance",
      },
    ],
    id: "orders",
    type: "page",
  },
  route: "/orders",
  version: 1,
};

const TOKENS = {
  colors: [],
  radius: [],
  shadows: [],
  spacing: { base: "0.3rem" },
  themes: ["light", "dark"],
  typography: { fonts: [], sizes: [], styles: [], weights: [] },
  version: 1,
};

/** The picture's own pixels are half the design's: a page drawn at half its size. */
const HALF = 0.5;

/** The editor's picture of the page: the page, and the button where it is drawn. */
const drawnAtHalf = ({ height, width }: ScreenshotRequest): PictureLayers => ({
  height: height * HALF,
  layers: [
    {
      box: { height: height * HALF, width: width * HALF, x: 0, y: 0 },
      id: "orders",
      size: { height, width },
    },
    {
      box: { height: 18, width: 40, x: 10, y: 10 },
      id: "save",
      size: { height: 36, width: 80 },
    },
  ],
  width: width * HALF,
});

const inOrders = <E>(
  name: string,
  body: () => Effect.Effect<
    void,
    E,
    Layer.Success<ReturnType<typeof ProjectTest>> | Scope.Scope
  >
) =>
  it.effect(name, () =>
    body().pipe(
      Effect.provide(
        ProjectTest({
          files: { "designs/orders.page.json": JSON.stringify(ORDERS) },
          pictureBrowser: aServersBrowser,
        })
      ),
      Effect.scoped
    )
  );

type Asked = Parameters<typeof callRawTool<typeof GetScreenshot>>[1];

/** `get_screenshot` as an agent calls it: its words, and whether it refused. */
const shoot = (
  parameters: Asked,
  { session, thread }: { session?: string; thread?: string } = {}
) =>
  callRawTool(
    GetScreenshot,
    { route: "/orders", ...parameters },
    thread === undefined ? {} : { thread }
  ).pipe(
    Effect.provideService(CallingSession, session),
    Effect.map((answer) => {
      assert.instanceOf(answer, McpSchema.CallToolResult);
      const { content, isError } = answer as McpSchema.CallToolResult;
      return {
        pictures: content.filter(({ type }) => type === "image").length,
        refused: isError === true,
        text: content.map((c) => (c.type === "text" ? c.text : "")).join(""),
      };
    })
  );

/** The button's label changed, as an agent changes it. */
const relabelled = callTool(EditorTools, "apply_operations", {
  ops: [{ id: "save", op: "update", set: { text: "Save all" } }],
  route: "/orders",
});

const PICTURE_LINE =
  /^At 12,12 of \/orders at 390px wide \(picture 1, 195×\d+ px\), deepest first:$/;
const BUTTON_LINE =
  /^- save Button "Save", instance of Button, 80×36: variant=default; fill \$color-primary; radius .+; text .*\$color-primary-foreground/;
const PAGE_LINE = /^- orders Page, page, 390×/;
const LAYER_IDS = /^- \w+/gm;
const OUTSIDE = /300,12 is outside the picture, which is 195×\d+/;

const CHANGED = "The design has changed since this picture";

describe("get_screenshot with at (ADR 0008)", () => {
  inOrders(
    "answers a point on a button with the button, its props, fill, radius and text, then the page, and draws nothing again",
    () =>
      Effect.gen(function* () {
        const served = yield* aPicturePageWith(drawnAtHalf);
        yield* shoot({ width: 390 });
        const { pictures, refused, text } = yield* shoot({ at: "12,12" });
        assert.isFalse(refused);
        assert.strictEqual(pictures, 0);
        const [heading, button, page] = text.split("\n");
        assert.match(heading ?? "", PICTURE_LINE);
        assert.match(button ?? "", BUTTON_LINE);
        assert.match(page ?? "", PAGE_LINE);
        assert.lengthOf(served, 1);
      })
  );

  inOrders("answers empty space with the page alone", () =>
    Effect.gen(function* () {
      yield* aPicturePageWith(drawnAtHalf);
      yield* shoot({ width: 390 });
      const { text } = yield* shoot({ at: "150,150" });
      assert.deepStrictEqual(text.match(LAYER_IDS), ["- orders"]);
    })
  );

  inOrders("refuses a point outside the picture, naming its size", () =>
    Effect.gen(function* () {
      yield* aPicturePageWith(drawnAtHalf);
      yield* shoot({ width: 390 });
      const { refused, text } = yield* shoot({ at: "300,12" });
      assert.isTrue(refused);
      assert.match(text, OUTSIDE);
    })
  );

  inOrders("refuses what is no point, saying how one is written", () =>
    Effect.gen(function* () {
      const { refused, text } = yield* shoot({ at: "the button" });
      assert.isTrue(refused);
      assert.include(text, '"120,40"');
    })
  );

  inOrders("refuses a point of the files saveTo writes", () =>
    Effect.gen(function* () {
      const { refused } = yield* shoot({ at: "12,12", saveTo: "exports" });
      assert.isTrue(refused);
    })
  );

  inOrders("writes no PNG, the page PNGs being off", () =>
    Effect.gen(function* () {
      yield* aPicturePageWith(drawnAtHalf);
      yield* shoot({ width: 390 });
      yield* shoot({ at: "12,12" });
      const fs = yield* FileSystem.FileSystem;
      const { repo } = yield* ProjectFixture;
      const files = yield* fs.readDirectory(repo, { recursive: true });
      assert.deepStrictEqual(
        files.filter((file) => file.endsWith(".png")),
        []
      );
    })
  );

  inOrders(
    "answers from the picture given, saying the design has changed since",
    () =>
      Effect.gen(function* () {
        const served = yield* aPicturePageWith(drawnAtHalf);
        yield* shoot({ width: 390 });
        assert.notInclude((yield* shoot({ at: "12,12" })).text, CHANGED);
        yield* relabelled;
        const { text } = yield* shoot({ at: "12,12" });
        assert.include(text, '- save Button "Save"');
        assert.include(text, CHANGED);
        assert.lengthOf(served, 1);
        yield* shoot({ width: 390 });
        const now = (yield* shoot({ at: "12,12" })).text;
        assert.include(now, '- save Button "Save all"');
        assert.notInclude(now, CHANGED);
      })
  );

  inOrders("says so when a token the picture was drawn with has changed", () =>
    Effect.gen(function* () {
      yield* aPicturePageWith(drawnAtHalf);
      yield* shoot({ width: 390 });
      yield* callTool(EditorTools, "write_design_system", {
        designSystem: TOKENS,
      });
      assert.include((yield* shoot({ at: "12,12" })).text, CHANGED);
    })
  );

  inOrders(
    "says so when the page's frame was given another width or theme",
    () =>
      Effect.gen(function* () {
        yield* aPicturePageWith(drawnAtHalf);
        yield* callTool(EditorTools, "write_design_system", {
          designSystem: TOKENS,
        });
        for (const frame of [{ width: 600 }, { theme: "dark" }]) {
          yield* shoot({});
          assert.notInclude((yield* shoot({ at: "12,12" })).text, CHANGED);
          yield* callTool(EditorTools, "set_frame", {
            frames: [{ route: "/orders", ...frame }],
          });
          assert.include((yield* shoot({ at: "12,12" })).text, CHANGED);
        }
      })
  );

  inOrders("draws the picture now for an agent given none, and says so", () =>
    Effect.gen(function* () {
      const served = yield* aPicturePageWith(drawnAtHalf);
      const { text } = yield* shoot({ at: "12,12", width: 390 });
      assert.include(text, "- save ");
      assert.include(
        text,
        "No picture of it given to you by this tool is kept"
      );
      assert.lengthOf(served, 1);
    })
  );

  inOrders(
    "reads each agent's point against its own picture, two chats and two sessions outside",
    () =>
      Effect.gen(function* () {
        yield* aPicturePageWith(drawnAtHalf);
        for (const [first, second] of [
          [{ thread: "one" }, { thread: "two" }],
          [{ session: "one" }, { session: "two" }],
        ] as const) {
          yield* shoot({ width: 390 }, first);
          yield* relabelled;
          yield* shoot({ width: 390 }, second);
          assert.include((yield* shoot({ at: "12,12" }, first)).text, CHANGED);
          assert.notInclude(
            (yield* shoot({ at: "12,12" }, second)).text,
            CHANGED
          );
          yield* callTool(EditorTools, "apply_operations", {
            ops: [{ id: "save", op: "update", set: { text: "Save" } }],
            route: "/orders",
          });
        }
      })
  );

  inOrders(
    "tells an agent outside which picture it answers from, another's of another width included",
    () =>
      Effect.gen(function* () {
        yield* aPicturePageWith(drawnAtHalf);
        yield* shoot({ width: 390 });
        yield* shoot({ width: 1200 });
        const { text } = yield* shoot({ at: "12,12" });
        assert.include(text, "1200px wide (picture 2,");
        assert.include(text, "Picture 2 is the last one given of it");
      })
  );

  inOrders(
    "tells a chat which picture it answers from once it was given a different one of the page",
    () =>
      Effect.gen(function* () {
        const thread = { thread: "one" };
        yield* aPicturePageWith(drawnAtHalf);
        yield* shoot({ width: 390 }, thread);
        yield* shoot({ width: 390 }, thread);
        assert.notInclude(
          (yield* shoot({ at: "12,12" }, thread)).text,
          "is the last one given"
        );
        yield* shoot({ width: 1200 }, thread);
        assert.include(
          (yield* shoot({ at: "12,12" }, thread)).text,
          "Picture 3 is the last one given of it"
        );
      })
  );

  inOrders(
    "reads the latest picture of the page, and with a width the one drawn at it",
    () =>
      Effect.gen(function* () {
        const served = yield* aPicturePageWith(drawnAtHalf);
        yield* shoot({ width: 390 });
        yield* shoot({ width: 1440 });
        assert.include((yield* shoot({ at: "12,12" })).text, "1440px wide");
        assert.include(
          (yield* shoot({ at: "12,12", width: 390 })).text,
          "390px wide"
        );
        assert.lengthOf(served, 2);
      })
  );

  inOrders("keeps the picture of a node apart from its page's", () =>
    Effect.gen(function* () {
      const served = yield* aPicturePageWith(drawnAtHalf);
      yield* shoot({ width: 390 });
      yield* shoot({ node: "save", width: 390 });
      assert.include(
        (yield* shoot({ at: "12,12", node: "save" })).text,
        "of node save of /orders"
      );
      assert.notInclude((yield* shoot({ at: "12,12" })).text, "of node save");
      assert.lengthOf(served, 2);
    })
  );

  inOrders(
    "refuses a point of a picture it was given once the page is withheld from the chat (ADR 0021)",
    () =>
      Effect.gen(function* () {
        yield* aPicturePageWith(drawnAtHalf);
        const { id: thread } = yield* Effect.flatMap(ThreadSessions, (t) =>
          t.create()
        );
        yield* shoot({ width: 390 }, { thread });
        assert.include(
          (yield* shoot({ at: "12,12" }, { thread })).text,
          "- save "
        );
        yield* Effect.flatMap(ThreadStore, (t) =>
          t.update(thread, { withheld: ["orders.page.json"] })
        );
        const { refused, text } = yield* shoot({ at: "12,12" }, { thread });
        assert.isTrue(refused);
        assert.notInclude(text, "save");
      })
  );

  inOrders(
    "with an editor that does not say where the layers are, asks to have it reloaded, and still gives pictures",
    () =>
      Effect.gen(function* () {
        yield* aPicturePageWith();
        assert.strictEqual((yield* shoot({ width: 390 })).pictures, 1);
        const { refused, text } = yield* shoot({ at: "12,12" });
        assert.isTrue(refused);
        assert.include(text, "reload the editor");
      })
  );
});

/**
 * An agent outside the editor in an MCP session of its own, as an older revision opens one: what
 * `get_screenshot` of /home answers it, in words.
 */
const aSession = Effect.fnUntraced(function* (port: number, token: string) {
  const post = (
    body: Record<string, unknown>,
    headers: Record<string, string> = {}
  ) =>
    Effect.promise(() =>
      fetch(`http://127.0.0.1:${port}/mcp`, {
        body: JSON.stringify({ id: 1, jsonrpc: "2.0", ...body }),
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          [MCP_TOKEN_HEADER]: token,
          ...headers,
        },
        method: "POST",
      })
    );
  const opened = yield* post({
    method: "initialize",
    params: {
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
      protocolVersion: "2025-11-25",
    },
  });
  const session = opened.headers.get("mcp-session-id");
  assert.isNotNull(session);
  return Effect.fnUntraced(function* (parameters: Asked) {
    const response = yield* post(
      {
        method: "tools/call",
        params: {
          arguments: { route: "/home", ...parameters },
          name: "get_screenshot",
        },
      },
      {
        "mcp-protocol-version": "2025-11-25",
        "mcp-session-id": session ?? "",
      }
    );
    const { result } = yield* Effect.promise(
      () => response.json() as Promise<ToolResult>
    );
    return result.content.map(({ text }) => text ?? "").join("");
  });
});

describe("get_screenshot with at, over the wire", () => {
  // real clock: the editor's MCP server over a real socket (docs/TESTING.md rules 1 and 3).
  it.live(
    "answers two agents outside each from the picture its own session was given",
    () =>
      Effect.gen(function* () {
        const { client, port, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        const { token } = yield* client["mcp.connection"]();
        // The test is the editor: it draws every picture asked.
        yield* subscribed(
          client["events.screenshot"]().pipe(
            Stream.runForEach((request) =>
              client["screenshots.deliver"]({
                dataUrl: `data:image/png;base64,${TINY_PNG}`,
                layers: drawnAtHalf(request),
                requestId: request.requestId,
              })
            )
          )
        );
        const one = yield* aSession(port, token);
        const two = yield* aSession(port, token);
        yield* one({ width: 390 });
        yield* two({ width: 1200 });
        assert.include(yield* one({ at: "150,150" }), "390px wide (picture 1,");
        assert.include(
          yield* two({ at: "150,150" }),
          "1200px wide (picture 2,"
        );
      }).pipe(Effect.provide(TestServer), Effect.scoped),
    60_000
  );
});
