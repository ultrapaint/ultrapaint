import { request } from "node:http";
import { connect, type Socket } from "node:net";
import path from "node:path";
import { assert, describe } from "@effect/vitest";
import {
  type DocumentChange,
  type DocumentState,
  isWholeDocument,
} from "@ultrapaint/contracts/document";
import { withChangedNodes } from "@ultrapaint/design-document/patch";
import { childrenOf } from "@ultrapaint/design-document/tree";
import {
  Clock,
  Context,
  Effect,
  Exit,
  Fiber,
  FileSystem,
  Layer,
  Option,
  Scope,
  Stream,
} from "effect";
import { runCommand } from "./process.ts";
import {
  APP_ORIGIN,
  anotherClient,
  nextEvent,
  subscribed,
  TestEnv,
  TestServer,
} from "./testing/harness.ts";
import { toolCaller } from "./testing/mcp.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/**
 * A test of what only the wire does, on a server of its own over a socket. The real clock: what
 * is under test is the server's IO, which a test clock does not drive.
 */
const onAServer = <A, E>(
  name: string,
  body: () => Effect.Effect<
    A,
    E,
    Layer.Success<typeof TestServer> | Scope.Scope
  >,
  timeout = 60_000
) =>
  // real clock: the server's IO over its socket.
  it.live(
    name,
    () => body().pipe(Effect.provide(TestServer), Effect.scoped),
    timeout
  );

/** The fixture opened, as saving its settings opens it. */
const opened = Effect.flatMap(TestEnv, ({ client, settings }) =>
  Effect.asVoid(client["settings.set"](settings))
);

const SHA_RE = /^[0-9a-f]{40}$/;
const HOME = "home.page.json";
/** What a WebSocket handshake sends; a 101 is the socket accepted. */
const UPGRADE = {
  Connection: "Upgrade",
  "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
  "Sec-WebSocket-Version": "13",
  Upgrade: "websocket",
};

/** A request's status and the headers of its answer, its own headers exactly as given. */
const answerOf = (
  port: number,
  target: string,
  headers: Record<string, string>,
  method = "GET"
) =>
  Effect.callback<{
    readonly headers: Record<string, string | string[] | undefined>;
    readonly status: number;
  }>((resume) => {
    const req = request({
      agent: false,
      headers,
      host: "127.0.0.1",
      method,
      path: target,
      port,
    });
    req.on("response", (res) => {
      res.resume();
      resume(
        Effect.succeed({ headers: res.headers, status: res.statusCode ?? 0 })
      );
    });
    req.on("error", () => resume(Effect.succeed({ headers: {}, status: -1 })));
    req.end();
  });

/** The status a raw request to the server is answered with, its headers exactly as given. */
const statusOf = (
  port: number,
  target: string,
  headers: Record<string, string>,
  method = "GET"
) =>
  Effect.callback<number>((resume) => {
    // A fresh connection each time: the server closes one it refused an upgrade on.
    const req = request({
      agent: false,
      headers,
      host: "127.0.0.1",
      method,
      path: target,
      port,
    });
    req.on("response", (res) => {
      res.resume();
      resume(Effect.succeed(res.statusCode ?? 0));
    });
    req.on("upgrade", (_res, socket) => {
      socket.destroy();
      resume(Effect.succeed(101));
    });
    req.on("error", () => resume(Effect.succeed(-1)));
    req.end();
  });

describe("server over WebSocket RPC", () => {
  onAServer("answers before any repository is configured", () =>
    Effect.gen(function* () {
      const { client } = yield* TestEnv;
      assert.isUndefined((yield* client["project.info"]()).settings);
      assert.isFalse((yield* client["project.info"]()).configured);
    })
  );

  onAServer("fails project requests with a typed NotConfigured", () =>
    Effect.gen(function* () {
      const { client } = yield* TestEnv;
      const error = yield* Effect.flip(client["pages.list"]());
      assert.strictEqual(error._tag, "NotConfigured");
    })
  );

  onAServer("rejects a payload that does not match the schema", () =>
    Effect.gen(function* () {
      const { client, settings } = yield* TestEnv;
      const exit = yield* Effect.exit(
        client["settings.set"]({ ...settings, codeTokens: "neon" as "auto" })
      );
      assert.strictEqual(exit._tag, "Failure");
    })
  );

  onAServer("reports what is wrong with settings instead of saving them", () =>
    Effect.gen(function* () {
      const { client, settings } = yield* TestEnv;
      const validation = yield* client["settings.set"]({
        ...settings,
        designsDir: "missing",
      });
      assert.isFalse(validation.ok);
      assert.include(validation.problems.join("\n"), "missing");
      assert.isUndefined((yield* client["project.info"]()).settings);
    })
  );

  onAServer("opens the project when valid settings are saved", () =>
    Effect.gen(function* () {
      const { client, repo, settings } = yield* TestEnv;
      const validation = yield* client["settings.set"](settings);
      assert.deepStrictEqual(validation.problems, []);
      const info = yield* client["project.info"]();
      assert.isTrue(info.configured);
      assert.strictEqual(info.repoPath, repo);
      assert.strictEqual(info.branch, "main");
    })
  );

  onAServer(
    "keeps the project open when the settings it runs with are set again",
    () =>
      Effect.gen(function* () {
        const { client, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        yield* client["documents.apply"]({
          edits: [
            {
              doc: HOME,
              ops: [{ id: "heading", op: "update", set: { name: "Title" } }],
            },
          ],
          label: "Name the title",
        });
        yield* client["settings.set"](settings);
        // Reopening would have started a new undo history.
        assert.strictEqual(
          (yield* client["edit.state"]()).undoLabel,
          "Name the title"
        );
        yield* client["edit.undo"]();
      })
  );

  onAServer(
    "pushes the document when a page is written outside the editor, ids filled in",
    () =>
      Effect.gen(function* () {
        yield* opened;
        const { client, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        const file = path.join(repo, "designs/log-in.page.json");
        // What an agent might write: a node without an id.
        const written = {
          root: {
            children: [{ role: "paragraph", text: "By hand", type: "text" }],
            id: "root",
            type: "page",
          },
          version: 1,
        };
        const { event } = yield* nextEvent(
          client["events.document"]().pipe(
            Stream.filter((e) => e.doc === "log-in.page.json")
          ),
          fs.writeFileString(file, JSON.stringify(written))
        );
        assert.strictEqual(
          event._tag === "Some" ? event.value.doc : "",
          "log-in.page.json"
        );
        // The new node, in the whole page or among the nodes that changed.
        const told = event._tag === "Some" ? event.value : undefined;
        let nodes: readonly {
          readonly id?: unknown;
          readonly text?: unknown;
        }[] = [];
        if (told && isWholeDocument(told)) {
          nodes = told.root ? childrenOf(told.root) : [];
        } else if (told) {
          nodes = told.nodes.map((n) => n.node);
        }
        const node = nodes.find((n) => n.text === "By hand");
        assert.isString(node?.id);
        // The id is written back, so the file says what the editor calls the node.
        const saved = JSON.parse(yield* fs.readFileString(file));
        assert.strictEqual(saved.root.children[0].id, node?.id);
      })
  );

  onAServer(
    "tells every editor what an edit changed, which each puts into its copy, an undo too",
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          yield* opened;
          const { client } = yield* TestEnv;
          const other = yield* anotherClient;
          // The editors were told of Home once: what changes next is said as its nodes.
          yield* client["documents.apply"]({
            edits: [
              {
                doc: HOME,
                ops: [{ id: "heading", op: "update", set: { text: "One" } }],
              },
            ],
          });
          const before = yield* other["documents.get"]({ doc: HOME });
          const copyOf = (
            copy: DocumentState,
            next: DocumentChange | undefined
          ): DocumentState | null => {
            if (!next || isWholeDocument(next)) {
              return next ?? null;
            }
            assert.strictEqual(next.from, copy.hash);
            const root =
              copy.root && withChangedNodes(copy.root, next.rootId, next.nodes);
            return { doc: next.doc, hash: next.hash, root };
          };
          // Listening once the server holds the other editor's subscription.
          const heard = yield* subscribed(
            other["events.document"]().pipe(
              Stream.filter((e) => e.doc === HOME),
              Stream.take(2),
              Stream.runCollect,
              Effect.timeout("20 seconds")
            )
          );
          const applied = yield* client["documents.apply"]({
            edits: [
              {
                doc: HOME,
                ops: [
                  {
                    id: "heading",
                    op: "update",
                    set: { text: "Two editors" },
                  },
                ],
              },
            ],
          });
          const edited = yield* client["documents.get"]({ doc: HOME });
          const [change] = applied.changes;
          // The editor that asked is answered with the one node that changed.
          assert.isFalse(change === undefined || isWholeDocument(change));
          assert.deepStrictEqual(
            change && !isWholeDocument(change)
              ? change.nodes.map((n) => n.node.id)
              : [],
            ["heading"]
          );
          assert.deepStrictEqual(copyOf(before, change), edited);
          yield* client["edit.undo"]();
          const [told, undone] = Array.from(yield* Fiber.join(heard));
          // The other editor hears the edit and its undo, each over its copy.
          const afterEdit = copyOf(before, told);
          assert.deepStrictEqual(afterEdit, edited);
          assert.deepStrictEqual(
            afterEdit && copyOf(afterEdit, undone),
            yield* client["documents.get"]({ doc: HOME })
          );
          assert.strictEqual(undone?.hash, before.hash);
        })
      ),
    30_000
  );

  onAServer(
    "fails one request on an unexpected error and keeps the event streams",
    () =>
      Effect.gen(function* () {
        yield* opened;
        const { client } = yield* TestEnv;
        const after = "after-defect.page.json";
        // The news of the page made after the defect: the watcher may tell of the directory
        // made and taken away first.
        const { event, result } = yield* nextEvent(
          client["events.pages"]().pipe(
            Stream.filter((e) => e.pages.some((p) => p.id === after))
          ),
          Effect.gen(function* () {
            const fs = yield* FileSystem.FileSystem;
            const { repo } = yield* TestEnv;
            // Reading a directory is an I/O error no wire error describes: a defect.
            yield* fs.makeDirectory(path.join(repo, "designs/dir.page.json"));
            const broken = yield* Effect.exit(
              client["documents.get"]({ doc: "dir.page.json" })
            );
            yield* fs.remove(path.join(repo, "designs/dir.page.json"), {
              recursive: true,
            });
            yield* client["pages.create"]({
              canvas: "",
              name: "After defect",
            });
            return broken;
          })
        );
        assert.strictEqual(result._tag, "Failure");
        assert.strictEqual(event._tag, "Some");
        assert.isTrue((yield* client["project.info"]()).configured);
      })
  );

  onAServer(
    "lets in the desktop app's own editor, from the origin it was told of (ADR 0005)",
    () =>
      Effect.gen(function* () {
        const { port } = yield* TestEnv;
        const app = { Host: `127.0.0.1:${port}`, Origin: APP_ORIGIN };
        assert.strictEqual(
          yield* statusOf(port, "/ws", { ...UPGRADE, ...app }),
          101
        );
        // Its reads are allowed to it, and its preflight before a POST answered.
        const health = yield* answerOf(port, "/api/health", app);
        assert.strictEqual(health.status, 200);
        assert.strictEqual(
          health.headers["access-control-allow-origin"],
          APP_ORIGIN
        );
        const preflight = yield* answerOf(
          port,
          "/api/figma/import",
          {
            ...app,
            "Access-Control-Request-Headers": "content-type, x-file-name",
            "Access-Control-Request-Method": "POST",
          },
          "OPTIONS"
        );
        assert.strictEqual(preflight.status, 204);
        assert.strictEqual(
          preflight.headers["access-control-allow-origin"],
          APP_ORIGIN
        );
      })
  );

  onAServer(
    "fetches a file from the web for the editor alone, never for another site's page (ADR 0008)",
    () =>
      Effect.gen(function* () {
        const { port } = yield* TestEnv;
        const host = `127.0.0.1:${port}`;
        // Not a URL it fetches: an editor let in is told it is not found, nothing asked of the web.
        const target = `/api/remote-file?url=${encodeURIComponent("ftp://example.com/x.svg")}`;
        const status = (headers: Record<string, string>) =>
          statusOf(port, target, { Host: host, ...headers });
        assert.strictEqual(yield* status({ Origin: APP_ORIGIN }), 404);
        assert.strictEqual(
          yield* status({ "Sec-Fetch-Site": "same-origin" }),
          404
        );
        // An image on another site's page sends no origin; a fetch of that page sends its own.
        assert.strictEqual(
          yield* status({ "Sec-Fetch-Site": "cross-site" }),
          403
        );
        assert.strictEqual(
          yield* status({ Origin: "https://elsewhere.example" }),
          403
        );
        // The route's old path is gone with its name: nothing there to refuse another site.
        const old = `/api/remote-image?url=${encodeURIComponent("ftp://example.com/x.svg")}`;
        assert.strictEqual(
          yield* statusOf(port, old, {
            Host: host,
            Origin: "https://elsewhere.example",
          }),
          404
        );
      })
  );

  onAServer("takes a Figma file from the desktop app's own editor", () =>
    Effect.gen(function* () {
      const { port } = yield* TestEnv;
      // Not refused for its origin: the import then says what it makes of no file.
      const status = yield* statusOf(
        port,
        "/api/figma/import",
        {
          Host: `127.0.0.1:${port}`,
          Origin: APP_ORIGIN,
          "x-file-name": "a.fig",
        },
        "POST"
      );
      assert.isAbove(status, 0);
      assert.notStrictEqual(status, 403);
    })
  );

  onAServer("allows no other origin to read what it answers", () =>
    Effect.gen(function* () {
      const { port } = yield* TestEnv;
      const other = yield* answerOf(port, "/api/health", {
        Host: `127.0.0.1:${port}`,
        Origin: "https://evil.example",
      });
      assert.isUndefined(other.headers["access-control-allow-origin"]);
    })
  );

  onAServer("turns away a browser page from another origin", () =>
    Effect.gen(function* () {
      const { port } = yield* TestEnv;
      const status = yield* statusOf(port, "/ws", {
        ...UPGRADE,
        Origin: "https://evil.example",
      });
      assert.strictEqual(status, 403);
    })
  );

  onAServer(
    "turns away a page that made its own name point here, on every route",
    () =>
      Effect.gen(function* () {
        const { port } = yield* TestEnv;
        // DNS rebinding: the page's origin and the Host it sends agree, and both are its own.
        const rebound = {
          Host: `attacker.com:${port}`,
          Origin: `http://attacker.com:${port}`,
        };
        assert.strictEqual(
          yield* statusOf(port, "/ws", { ...UPGRADE, ...rebound }),
          403
        );
        assert.strictEqual(yield* statusOf(port, "/api/health", rebound), 403);
        assert.strictEqual(yield* statusOf(port, "/mcp", rebound, "POST"), 403);
        assert.strictEqual(
          yield* statusOf(port, "/api/health", { Host: "attacker.com" }),
          403
        );
      })
  );

  onAServer("answers loopback names, with or without an origin", () =>
    Effect.gen(function* () {
      const { port } = yield* TestEnv;
      for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
        assert.strictEqual(
          yield* statusOf(port, "/api/health", { Host: `${host}:${port}` }),
          200
        );
        assert.strictEqual(
          yield* statusOf(port, "/ws", {
            ...UPGRADE,
            Host: `${host}:${port}`,
          }),
          101
        );
        assert.strictEqual(
          yield* statusOf(port, "/ws", {
            ...UPGRADE,
            Host: `${host}:${port}`,
            Origin: `http://${host}:${port}`,
          }),
          101
        );
      }
    })
  );
});

/**
 * A connection the test holds open until its scope ends, as a client that does not hang up
 * would: it sends `asked`, if any, and reads the first line of the answer. Half-open allowed,
 * so the server ending its side does not end the client's.
 */
const heldOpen = (port: number, asked?: string) =>
  Effect.acquireRelease(
    Effect.callback<{ readonly answer: string; readonly socket: Socket }>(
      (resume) => {
        const socket = connect({
          allowHalfOpen: true,
          host: "127.0.0.1",
          port,
        });
        socket.on("error", () => resume(Effect.die("the connection failed")));
        socket.once("connect", () => {
          if (asked === undefined) {
            resume(Effect.succeed({ answer: "", socket }));
            return;
          }
          socket.once("data", (chunk) =>
            resume(
              Effect.succeed({
                answer: String(chunk).split("\r\n")[0] ?? "",
                socket,
              })
            )
          );
          socket.write(asked);
        });
      }
    ),
    ({ socket }) => Effect.sync(() => socket.destroy())
  );

const STOP_BOUND_MS = 500;

/**
 * How long a server of the test's own takes to stop once `hold` has left a connection open on
 * it, or `undefined` when it has not stopped within two seconds. The connection is held in the
 * test's scope, so it outlives the server.
 */
const stopTime = <E>(
  hold: (port: number) => Effect.Effect<unknown, E, Scope.Scope>
) =>
  Effect.gen(function* () {
    const scope = yield* Scope.make();
    const { port } = Context.get(
      yield* Layer.buildWithScope(TestServer, scope),
      TestEnv
    );
    yield* hold(port);
    // real clock: what is measured is how long the real server takes to close its socket.
    const start = yield* Clock.currentTimeMillis;
    const closing = yield* Effect.forkDetach(Scope.close(scope, Exit.void));
    const stopped = yield* Effect.timeoutOption(
      Fiber.await(closing),
      "2 seconds"
    );
    const end = yield* Clock.currentTimeMillis;
    return Option.isSome(stopped) ? end - start : undefined;
  });

describe("stopping", () => {
  // real clock: the time a real server takes to stop is what is under test.
  it.live(
    "stops at once with a keep-alive connection open after its answer",
    () =>
      Effect.gen(function* () {
        const elapsed = yield* stopTime((port) =>
          Effect.tap(
            heldOpen(
              port,
              `GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: keep-alive\r\n\r\n`
            ),
            ({ answer }) =>
              Effect.sync(() => assert.strictEqual(answer, "HTTP/1.1 200 OK"))
          )
        );
        assert.isDefined(elapsed);
        assert.isBelow(elapsed ?? Number.POSITIVE_INFINITY, STOP_BOUND_MS);
      })
  );

  // real clock: the time a real server takes to stop is what is under test.
  it.live(
    "stops at once with a connection open that has asked nothing yet, as a client's pool opens one ahead",
    () =>
      Effect.gen(function* () {
        const elapsed = yield* stopTime((port) =>
          Effect.gen(function* () {
            yield* heldOpen(port);
            // Connections are accepted in the order they arrive: once a later one is answered,
            // the server holds the idle one too.
            assert.strictEqual(yield* statusOf(port, "/api/health", {}), 200);
          })
        );
        assert.isDefined(elapsed);
        assert.isBelow(elapsed ?? Number.POSITIVE_INFINITY, STOP_BOUND_MS);
      })
  );

  // real clock: the time a real server takes to stop is what is under test.
  it.live(
    "stops at once after turning away an upgrade whose client keeps the connection open",
    () =>
      Effect.gen(function* () {
        const elapsed = yield* stopTime((port) =>
          Effect.tap(
            heldOpen(
              port,
              [
                "GET /ws HTTP/1.1",
                `Host: 127.0.0.1:${port}`,
                "Origin: https://evil.example",
                ...Object.entries(UPGRADE).map(([k, v]) => `${k}: ${v}`),
                "",
                "",
              ].join("\r\n")
            ),
            ({ answer }) =>
              Effect.sync(() =>
                assert.strictEqual(answer, "HTTP/1.1 403 Forbidden")
              )
          )
        );
        assert.isDefined(elapsed);
        assert.isBelow(elapsed ?? Number.POSITIVE_INFINITY, STOP_BOUND_MS);
      })
  );
});

/** A comment pinned on a page of a canvas, as the editor leaves one. */
const commentOn = (canvas: string, page: string, text: string) => ({
  canvas,
  element: null,
  nodeId: null,
  page,
  text,
  x: 10,
  y: 10,
});

/**
 * A request as it arrives over the socket, its payload not checked by the client's schema first:
 * what a page that is not the editor could send. Answers with the exit's tag.
 */
const rawCall = (port: number, tag: string, payload: unknown) =>
  Effect.callback<string>((resume) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    socket.onopen = () =>
      socket.send(
        JSON.stringify({ _tag: "Request", headers: [], id: "1", payload, tag })
      );
    socket.onmessage = (message) => {
      const decoded = JSON.parse(String(message.data)) as {
        readonly _tag: string;
        readonly exit?: { readonly _tag: string };
      };
      if (decoded._tag === "Exit") {
        socket.close();
        resume(Effect.succeed(decoded.exit?._tag ?? ""));
      }
    };
    socket.onerror = () => resume(Effect.succeed("error"));
  });

/**
 * A socket on `/ws` and the query given, open until the scope closes, once it has answered a
 * request: the server took it by then, and counted it if it counts it.
 */
const socketAnswered = (port: number, query: string) =>
  Effect.acquireRelease(
    Effect.callback<WebSocket>((resume) => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws${query}`);
      socket.onopen = () =>
        socket.send(
          JSON.stringify({
            _tag: "Request",
            headers: [],
            id: "1",
            payload: {},
            tag: "agents.list",
          })
        );
      socket.onmessage = () => resume(Effect.succeed(socket));
      socket.onerror = () => resume(Effect.die("the socket failed"));
    }),
    (socket) => Effect.sync(() => socket.close())
  );

describe("the server's own picture page (ADR 0008)", () => {
  onAServer("is not counted as an editor, where any other socket is", () =>
    Effect.gen(function* () {
      yield* opened;
      const { editors, port } = yield* TestEnv;
      // The test's own client is the one editor, connected once it has asked something.
      assert.strictEqual(yield* editors, 1);
      yield* socketAnswered(port, "?pictures");
      assert.strictEqual(yield* editors, 1);
      yield* socketAnswered(port, "");
      assert.strictEqual(yield* editors, 2);
    })
  );
});

describe("ids that would name a path somewhere else", () => {
  onAServer("will not delete the settings as a thread", () =>
    Effect.gen(function* () {
      yield* opened;
      const { home, port } = yield* TestEnv;
      const fs = yield* FileSystem.FileSystem;
      const settingsFile = path.join(home, "settings.json");
      assert.isTrue(yield* fs.exists(settingsFile));
      assert.strictEqual(
        yield* rawCall(port, "threads.delete", { threadId: "../settings" }),
        "Failure"
      );
      assert.isTrue(yield* fs.exists(settingsFile));
    })
  );

  onAServer("reads no canvas, comments or import outside their place", () =>
    Effect.gen(function* () {
      yield* opened;
      const { home, port } = yield* TestEnv;
      const fs = yield* FileSystem.FileSystem;
      for (const [tag, payload] of [
        ["canvas.get", { canvas: "../.." }],
        ["comments.list", { canvas: "../.." }],
        ["documents.list", { canvas: "/etc" }],
        ["canvas.set", { canvas: "..", frames: {} }],
        [
          "canvas.place",
          { canvas: "..", frames: {}, label: "Move", nodes: [] },
        ],
        ["comments.create", { ...commentOn("../x", HOME, "Out") }],
      ] as const) {
        assert.strictEqual(yield* rawCall(port, tag, payload), "Failure", tag);
      }
      assert.isTrue(yield* fs.exists(path.join(home, "threads")));
    })
  );

  onAServer("makes no canvas for a page, a frame or a comment", () =>
    Effect.gen(function* () {
      yield* opened;
      const { client, repo } = yield* TestEnv;
      const fs = yield* FileSystem.FileSystem;
      const created = yield* Effect.flip(
        client["pages.create"]({ canvas: "nowhere", name: "Lost" })
      );
      assert.strictEqual(created._tag, "NotFound");
      const framed = yield* Effect.flip(
        client["canvas.set"]({ canvas: "nowhere", frames: {} })
      );
      assert.strictEqual(framed._tag, "NotFound");
      const commented = yield* Effect.flip(
        client["comments.create"](commentOn("nowhere", HOME, "Lost"))
      );
      assert.strictEqual(commented._tag, "NotFound");
      assert.isFalse(yield* fs.exists(path.join(repo, "designs/nowhere")));
      assert.deepStrictEqual(
        (yield* client["pages.list"]()).canvases.map((c) => c.id),
        [""]
      );
    })
  );

  onAServer("tells an agent there is no Figma import by that name", () =>
    Effect.gen(function* () {
      yield* opened;
      const { client, port } = yield* TestEnv;
      const { token } = yield* client["mcp.connection"]();
      const call = toolCaller(port, token);
      const read = yield* call("read_figma_import", { import: "../.." });
      assert.isTrue(read.result.isError);
      assert.include(read.result.content[0]?.text ?? "", "no Figma import");
    })
  );
});

describe("writing to git", () => {
  onAServer("commits the design files the person ticks", () =>
    Effect.gen(function* () {
      const { client, repo, settings } = yield* TestEnv;
      const fs = yield* FileSystem.FileSystem;
      assert.isTrue((yield* client["settings.set"](settings)).ok);
      yield* fs.writeFileString(
        path.join(repo, "designs/notes.page.json"),
        '{ "version": 1 }\n'
      );
      const changed = (yield* client["git.status"]()).files.map((f) => f.path);
      assert.include(changed, "designs/notes.page.json");
      const { event, result } = yield* nextEvent(
        client["events.git"](),
        client["git.commit"]({ message: "designs", paths: changed })
      );
      assert.match(result.sha, SHA_RE);
      assert.deepStrictEqual(
        event._tag === "Some" ? event.value.files : null,
        []
      );
    })
  );

  onAServer(
    "marks the files Ultrapaint writes, the designs and DESIGN.md, apart from the others",
    () =>
      Effect.gen(function* () {
        const { client, repo, settings } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        yield* client["settings.set"](settings);
        const designMd = path.join(repo, "DESIGN.md");
        const had = (yield* fs.exists(designMd))
          ? yield* fs.readFileString(designMd)
          : undefined;
        yield* fs.writeFileString(designMd, `${had ?? ""}\nA change.\n`);
        yield* fs.writeFileString(path.join(repo, "notes.txt"), "mine\n");
        const design = Object.fromEntries(
          (yield* client["git.status"]()).files.map((f) => [f.path, f.design])
        );
        assert.strictEqual(design["DESIGN.md"], true);
        assert.strictEqual(design["notes.txt"], false);
        yield* fs.remove(path.join(repo, "notes.txt"));
        yield* had === undefined
          ? fs.remove(designMd)
          : fs.writeFileString(designMd, had);
      })
  );

  onAServer(
    "leaves the index as it was when a commit fails, the files the person staged still staged",
    () =>
      Effect.gen(function* () {
        const { client, repo, settings } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        yield* client["settings.set"](settings);
        const hook = path.join(repo, ".git", "hooks", "pre-commit");
        yield* fs.makeDirectory(path.dirname(hook), { recursive: true });
        yield* fs.writeFileString(hook, "#!/bin/sh\nexit 1\n");
        yield* fs.chmod(hook, 0o755);
        yield* fs.writeFileString(path.join(repo, "picked.txt"), "picked\n");
        yield* fs.writeFileString(path.join(repo, "staged.txt"), "staged\n");
        yield* runCommand("git", ["add", "--", "staged.txt"], { cwd: repo });
        const error = yield* Effect.flip(
          client["git.commit"]({
            message: "blocked",
            paths: ["picked.txt", "staged.txt"],
          })
        );
        assert.strictEqual(error._tag, "CommandFailed");
        const codes = Object.fromEntries(
          (yield* client["git.status"]()).files.map((f) => [f.path, f.code])
        );
        assert.strictEqual(codes["picked.txt"], "??");
        assert.strictEqual(codes["staged.txt"], "A ");
        yield* fs.remove(hook);
        yield* runCommand("git", ["reset", "-q", "--", "staged.txt"], {
          cwd: repo,
        });
        yield* fs.remove(path.join(repo, "picked.txt"));
        yield* fs.remove(path.join(repo, "staged.txt"));
      })
  );

  onAServer("commits the files it is given, not what a pattern matches", () =>
    Effect.gen(function* () {
      const { client, repo, settings } = yield* TestEnv;
      const fs = yield* FileSystem.FileSystem;
      yield* client["settings.set"](settings);
      yield* fs.writeFileString(path.join(repo, "notes.txt"), "mine\n");
      for (const spec of [":/", "*", "*.txt"]) {
        const error = yield* Effect.flip(
          client["git.commit"]({ message: "everything", paths: [spec] })
        );
        assert.strictEqual(error._tag, "CommandFailed", spec);
      }
      const status = yield* client["git.status"]();
      assert.include(
        status.files.map((f) => f.path),
        "notes.txt"
      );
      yield* fs.remove(path.join(repo, "notes.txt"));
    })
  );
});
