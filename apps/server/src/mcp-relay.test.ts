/**
 * The relay `ultrapaint mcp` is (`apps/relay`, ADR 0003), run as an agent runs it: the built program
 * over its stdin and stdout, against real servers and ones of the tests' own.
 */
import path from "node:path";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { userFolderLocationFile } from "@ultrapaint/contracts/user-folder";
import { Effect, Fiber, FileSystem } from "effect";
import { KEPT_TOOLS_FILE } from "./services/mcp/kept-tools.ts";
import { MCP_INSTRUCTIONS } from "./services/mcp/server-info.ts";
import {
  SKILLS_CAPABILITY,
  SKILLS_EXTENSION,
} from "./services/mcp/skill-manifest.ts";
import { designSkillOf } from "./skills/index.ts";
import { checkoutSkill, readSkillSource } from "./skills/source.ts";
import { STATE_DIR_NAME } from "./storage-resolve.ts";
import { REAL_CLOCK_TIMEOUT_MS } from "./testing/each-test.ts";
import { TestEnv, TestServer } from "./testing/harness.ts";
import { askMcp } from "./testing/mcp.ts";
import {
  fakeServer,
  line,
  locateWithRelay,
  project,
  relay,
  type Said,
  startRelay,
  TOKEN,
} from "./testing/relay.ts";
import { waitFor } from "./testing/wait-for.ts";

const STATELESS = "2026-07-28";
const FOLDER_ARG = "cwd";
const LIST_CHANGED = "notifications/tools/list_changed";

/** A stateless request, as an agent speaking the 2026 revision sends it. */
const stateless = (id: number, method: string, params = {}) =>
  line({
    id,
    method,
    params: {
      ...params,
      _meta: {
        "io.modelcontextprotocol/clientCapabilities": {},
        "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
        "io.modelcontextprotocol/protocolVersion": STATELESS,
      },
    },
  });

/** An older revision's `initialize`, as Claude Code and Codex send it. */
const initialize = (protocolVersion = "2025-06-18") =>
  line({
    id: 1,
    method: "initialize",
    params: {
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
      protocolVersion,
    },
  });
const initialized = line({ method: "notifications/initialized" });

const call = (id: number, args: Record<string, unknown>, name = "list_pages") =>
  line({ id, method: "tools/call", params: { arguments: args, name } });

const instructionsIn = (answer: Said) => answer.result?.instructions;
const toolsIn = (answer: Said) =>
  (answer.result?.tools ?? []) as {
    inputSchema: { properties?: object; required?: string[] };
    name: string;
  }[];
const namesIn = (answer: Said) => toolsIn(answer).map((tool) => tool.name);

/** A folder of the test's own, the person's or one with no project. */
const folder = Effect.flatMap(FileSystem.FileSystem, (fs) =>
  Effect.flatMap(fs.makeTempDirectoryScoped(), (dir) => fs.realPath(dir))
);

/** Leaves the tools a server listed last in a person's folder, as the relay and a server do. */
const keepTools = Effect.fnUntraced(function* (home: string, kept: object) {
  const fs = yield* FileSystem.FileSystem;
  const dir = path.join(home, STATE_DIR_NAME);
  yield* fs.makeDirectory(dir, { recursive: true });
  yield* fs.writeFileString(
    path.join(dir, KEPT_TOOLS_FILE),
    JSON.stringify(kept)
  );
});

const keptTools = Effect.fnUntraced(function* (home: string) {
  const fs = yield* FileSystem.FileSystem;
  return JSON.parse(
    yield* fs.readFileString(path.join(home, STATE_DIR_NAME, KEPT_TOOLS_FILE))
  ) as { instructions?: string; tools: unknown[] };
});

const OLD_TOOLS = {
  tools: [
    {
      inputSchema: { type: "object" },
      name: "old_tool",
      outputSchema: { type: "object" },
    },
  ],
};

/** The test server, as the relay finds it, and what it answers to a message posted straight to it. */
const theServer = Effect.gen(function* () {
  const { home, port } = yield* TestEnv;
  const fs = yield* FileSystem.FileSystem;
  const token = (yield* fs.readFileString(path.join(home, "mcp-token"))).trim();
  const origin = `http://127.0.0.1:${port}`;
  return {
    ask: (body: string) =>
      Effect.promise(() =>
        fetch(`${origin}/mcp`, {
          body,
          headers: {
            accept: "application/json, text/event-stream",
            "content-type": "application/json",
            "x-ultrapaint-token": token,
          },
          method: "POST",
        }).then((response) => response.json() as Promise<Said>)
      ),
    askStateless: askMcp(port, token),
    home,
    origin,
    token,
  };
});

/** A project whose state is the test server's, which runs for it. */
const servedProject = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const server = yield* theServer;
  const dir = yield* folder;
  yield* fs.writeFileString(path.join(dir, "ultrapaint.config.json"), "{}");
  yield* fs.symlink(server.home, path.join(dir, STATE_DIR_NAME));
  return { dir, server };
});

/** A project none runs for, whose start leads to the test server once the test lets it (`open`). */
const startedProject = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const server = yield* theServer;
  const started = yield* fakeServer({ leadsTo: server.origin });
  const { dir, state } = yield* project;
  yield* fs.writeFileString(path.join(state, "mcp-token"), server.token);
  return { dir, server, started };
});

describe.skipIf(relay === undefined)("ultrapaint mcp (ADR 0003)", () => {
  describe("in a project whose server runs", () => {
    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "passes a stateless agent's calls to it and its answers back",
      () =>
        Effect.gen(function* () {
          const { dir } = yield* servedProject;
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          const listed = yield* mcp.ask(stateless(1, "tools/list"));
          assert.include(namesIn(listed), "create_page");
          // Each tool is given with the folder among its arguments, once.
          for (const { inputSchema } of toolsIn(listed)) {
            assert.strictEqual(
              inputSchema.required?.filter((name) => name === FOLDER_ARG)
                .length,
              1
            );
            assert.property(inputSchema.properties, FOLDER_ARG);
          }
          const called = yield* mcp.ask(
            stateless(2, "tools/call", {
              arguments: { [FOLDER_ARG]: dir },
              name: "list_pages",
            })
          );
          assert.isDefined(called.result);
          assert.isUndefined(called.error);
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and its answer is compared with a real server's.
    it.live(
      "gives a read tool's answer as the server does",
      () =>
        Effect.gen(function* () {
          const { client, settings } = yield* TestEnv;
          yield* client["settings.set"](settings);
          const { dir, server } = yield* servedProject;
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          for (const [index, [name, asked]] of (
            [
              ["read_page", { route: "/home" }],
              ["read_page", { full: true, route: "/home" }],
              ["read_page", { filter: ".root.id, $ENV.PATH" }],
              ["list_pages", { frames: true }],
              ["get_document_format", {}],
              ["get_document_format", { part: "text, box" }],
            ] as const
          ).entries()) {
            const relayed = yield* mcp.ask(
              stateless(index + 2, "tools/call", {
                arguments: { ...asked, [FOLDER_ARG]: dir },
                name,
              })
            );
            const direct = yield* server.askStateless("tools/call", {
              arguments: asked,
              name,
            });
            assert.isFalse(relayed.result?.isError, name);
            assert.deepStrictEqual(relayed.result, direct.result, name);
          }
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "passes the Skills extension's calls to it",
      () =>
        Effect.gen(function* () {
          const { dir } = yield* servedProject;
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          const { result } = yield* mcp.ask(stateless(2, "skills/list"));
          const { skills } = result as { skills: { uri: string }[] };
          assert.strictEqual(skills[0]?.uri, "skill://ultrapaint/SKILL.md");
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "keeps an older revision's session from initialize to the calls after it",
      () =>
        Effect.gen(function* () {
          const { dir } = yield* servedProject;
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          const answer = yield* mcp.ask(initialize());
          assert.strictEqual(answer.result?.protocolVersion, "2025-06-18");
          yield* mcp.send(initialized);
          const listed = yield* mcp.ask(line({ id: 2, method: "tools/list" }));
          assert.include(namesIn(listed), "create_page");
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "has it answer initialize itself, tells it the agent is ready, and starts none beside it",
      () =>
        Effect.gen(function* () {
          const server = yield* fakeServer();
          const { dir, runs } = yield* project;
          yield* runs(server.origin);
          const mcp = yield* startRelay({
            cwd: dir,
            home: yield* folder,
            serve: server.serve,
          });
          // The server's own answer, not the relay's.
          assert.deepStrictEqual((yield* mcp.ask(initialize())).result, {});
          yield* mcp.send(initialized);
          yield* mcp.ask(call(2, {}));
          assert.deepStrictEqual(
            server.sent().map((message) => message.method),
            ["initialize", "notifications/initialized", "tools/call"]
          );
          assert.strictEqual(server.starts(), 0);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "passes a call on without the folder, which is the relay's",
      () =>
        Effect.gen(function* () {
          const server = yield* fakeServer();
          const { dir, runs } = yield* project;
          yield* runs(server.origin);
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          yield* mcp.ask(
            stateless(1, "tools/call", {
              arguments: { [FOLDER_ARG]: dir, page: "/pricing" },
              name: "read_page",
            })
          );
          assert.deepInclude(server.sent()[0]?.params as object, {
            arguments: { page: "/pricing" },
            name: "read_page",
          });
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the servers answer it over sockets.
    it.live(
      "finds it again where it moved to, and tells it initialize there",
      () =>
        Effect.gen(function* () {
          const first = yield* fakeServer();
          const moved = yield* fakeServer();
          const { dir, runs } = yield* project;
          yield* runs(first.origin);
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          yield* mcp.ask(initialize());
          yield* mcp.ask(call(2, {}));
          yield* first.close;
          yield* runs(moved.origin);
          assert.deepStrictEqual((yield* mcp.ask(call(3, {}))).result, {});
          assert.deepStrictEqual(
            moved.sent().map((message) => message.method),
            ["initialize", "notifications/initialized", "tools/call"]
          );
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "opens a new session with one that forgot it, and the agent's calls go on",
      () =>
        Effect.gen(function* () {
          const server = yield* fakeServer();
          const { dir, runs } = yield* project;
          yield* runs(server.origin);
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          yield* mcp.ask(initialize());
          yield* mcp.send(initialized);
          yield* waitFor(Effect.sync(server.sent), (sent) => sent.length === 2);
          server.forget();
          const called = yield* mcp.ask(call(2, {}));
          assert.deepStrictEqual(called.result, {});
          assert.deepStrictEqual(
            server.sent().map((message) => message.method),
            [
              "initialize",
              "notifications/initialized",
              "initialize",
              "notifications/initialized",
              "tools/call",
            ]
          );
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "passes a call it took once, and says it may be done when it goes before it answers",
      () =>
        Effect.gen(function* () {
          const server = yield* fakeServer({ dropCalls: true });
          const { dir, runs } = yield* project;
          yield* runs(server.origin);
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          const { error } = yield* mcp.ask(
            stateless(1, "tools/call", { arguments: {}, name: "create_page" })
          );
          assert.include(error?.message, "may have been carried out");
          assert.strictEqual(server.sent().length, 1);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "gives its answer to initialize alone when it is lost before it hears the agent is ready",
      () =>
        Effect.gen(function* () {
          const server = yield* fakeServer({ dropNotifications: true });
          const { dir, runs } = yield* project;
          yield* runs(server.origin);
          const mcp = yield* startRelay({
            cwd: dir,
            home: yield* folder,
            serve: server.serve,
          });
          yield* mcp.ask(initialize());
          yield* mcp.end;
          assert.deepStrictEqual(
            mcp.said().map(({ id, result }) => ({ id, result })),
            [{ id: 1, result: {} }]
          );
          assert.strictEqual(server.starts(), 0);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "answers initialize itself when its run file names one that is gone",
      () =>
        Effect.gen(function* () {
          const server = yield* fakeServer();
          const { dir, runs } = yield* project;
          yield* runs(server.origin);
          yield* server.close;
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          assert.strictEqual(
            instructionsIn(yield* mcp.ask(initialize())),
            MCP_INSTRUCTIONS
          );
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );
  });

  describe("before the project's server has started", () => {
    // real clock: the relay is a process, and its answer is compared with a real server's.
    it.live(
      "answers initialize at once, as that server does",
      () =>
        Effect.gen(function* () {
          const { dir, server, started } = yield* startedProject;
          const home = yield* folder;
          for (const revision of ["2025-06-18", "2025-11-25", "2024-11-05"]) {
            const mcp = yield* startRelay({
              cwd: dir,
              home,
              serve: started.serve,
            });
            assert.deepStrictEqual(
              yield* mcp.ask(initialize(revision)),
              yield* server.ask(initialize(revision))
            );
          }
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and its answer is compared with a real server's.
    it.live(
      "answers server/discover at once, as that server does, and starts it",
      () =>
        Effect.gen(function* () {
          const { dir, server, started } = yield* startedProject;
          const mcp = yield* startRelay({
            cwd: dir,
            home: yield* folder,
            serve: started.serve,
          });
          const discovered = yield* mcp.ask(stateless(1, "server/discover"));
          const fromServer = yield* server.askStateless("server/discover");
          assert.deepStrictEqual(discovered, fromServer as Said);
          const capabilities = discovered.result?.capabilities as
            | { extensions?: object }
            | undefined;
          assert.property(capabilities?.extensions, SKILLS_EXTENSION);
          yield* waitFor(Effect.sync(started.starts), (starts) => starts === 1);
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and starts another.
    it.live(
      "says the instructions a server left beside its tools",
      () =>
        Effect.gen(function* () {
          const server = yield* fakeServer();
          const { dir } = yield* project;
          const home = yield* folder;
          yield* keepTools(home, { ...OLD_TOOLS, instructions: "kept words" });
          const mcp = yield* startRelay({
            cwd: dir,
            home,
            serve: server.serve,
          });
          assert.strictEqual(
            instructionsIn(yield* mcp.ask(initialize())),
            "kept words"
          );
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and starts another.
    it.live(
      "has the first call wait for it; it is started once, and told initialize before the call",
      () =>
        Effect.gen(function* () {
          const server = yield* fakeServer();
          const { dir } = yield* project;
          const mcp = yield* startRelay({
            cwd: dir,
            home: yield* folder,
            serve: server.serve,
          });
          yield* mcp.ask(initialize());
          yield* mcp.send(initialized);
          const first = yield* Effect.forkChild(mcp.ask(call(2, {})));
          yield* server.open;
          assert.deepStrictEqual((yield* Fiber.join(first)).result, {});
          assert.deepStrictEqual((yield* mcp.ask(call(3, {}))).result, {});
          assert.deepStrictEqual(
            server.sent().map((message) => message.method),
            [
              "initialize",
              "notifications/initialized",
              "tools/call",
              "tools/call",
            ]
          );
          assert.strictEqual(server.starts(), 1);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "offers a stateless agent the tools kept, as its revision has them, and says when its own differ",
      () =>
        Effect.gen(function* () {
          const { dir, server, started } = yield* startedProject;
          const home = yield* folder;
          yield* keepTools(home, OLD_TOOLS);
          const mcp = yield* startRelay({
            cwd: dir,
            home,
            serve: started.serve,
          });
          yield* mcp.ask(stateless(1, "server/discover"));
          const before = yield* mcp.ask(stateless(2, "tools/list"));
          assert.deepStrictEqual(namesIn(before), ["old_tool"]);
          const own = yield* server.askStateless("tools/list");
          assert.sameMembers(
            Object.keys(before.result ?? {}),
            Object.keys(own.result ?? {})
          );
          yield* started.open;
          yield* mcp.saidThat((message) => message.method === LIST_CHANGED);
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "offers the tools a server listed last, and says when its own differ",
      () =>
        Effect.gen(function* () {
          const { dir, started } = yield* startedProject;
          const home = yield* folder;
          yield* keepTools(home, OLD_TOOLS);
          const mcp = yield* startRelay({
            cwd: dir,
            home,
            serve: started.serve,
          });
          yield* mcp.ask(initialize());
          const before = yield* mcp.ask(line({ id: 2, method: "tools/list" }));
          assert.deepStrictEqual(namesIn(before), ["old_tool"]);
          assert.deepStrictEqual(toolsIn(before)[0]?.inputSchema.required, [
            FOLDER_ARG,
          ]);
          // An agent holds an answer to its tool's output schema, and this one may be an older
          // version's.
          assert.notProperty(toolsIn(before)[0], "outputSchema");
          yield* started.open;
          yield* mcp.saidThat((message) => message.method === LIST_CHANGED);
          const after = yield* mcp.ask(line({ id: 3, method: "tools/list" }));
          assert.include(namesIn(after), "create_page");
          // The server's list is kept with what that server said at initialize.
          assert.strictEqual(
            (yield* keptTools(home)).instructions,
            MCP_INSTRUCTIONS
          );
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "says nothing changed when it lists the tools that were kept",
      () =>
        Effect.gen(function* () {
          const { dir, server, started } = yield* startedProject;
          const fs = yield* FileSystem.FileSystem;
          // The server keeps its own list as it starts.
          const kept = yield* waitFor(
            fs
              .readFileString(path.join(server.home, KEPT_TOOLS_FILE))
              .pipe(Effect.orElseSucceed(() => "")),
            (text) => text !== ""
          );
          const home = yield* folder;
          const { tools } = JSON.parse(kept) as { tools: unknown[] };
          yield* keepTools(home, { tools });
          const mcp = yield* startRelay({
            cwd: dir,
            home,
            serve: started.serve,
          });
          yield* mcp.ask(initialize());
          yield* mcp.ask(line({ id: 2, method: "tools/list" }));
          yield* started.open;
          // The relay's own list came: it keeps it, with the server's instructions, and compares it.
          yield* waitFor(
            keptTools(home),
            (now) => now.instructions !== undefined
          );
          yield* mcp.ask(line({ id: 3, method: "tools/list" }));
          yield* mcp.end;
          assert.notInclude(
            mcp.said().map((message) => message.method),
            LIST_CHANGED
          );
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the server answers it over a socket.
    it.live(
      "with no tools kept, has tools/list wait for it",
      () =>
        Effect.gen(function* () {
          const { dir, started } = yield* startedProject;
          const mcp = yield* startRelay({
            cwd: dir,
            home: yield* folder,
            serve: started.serve,
          });
          yield* mcp.ask(initialize());
          const listing = yield* Effect.forkChild(
            mcp.ask(line({ id: 2, method: "tools/list" }))
          );
          yield* started.open;
          assert.include(namesIn(yield* Fiber.join(listing)), "create_page");
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );
  });

  describe("with a server that does not start", () => {
    // real clock: the relay is a process, and starts another.
    it.live(
      "says why on the first call, by the end of the log it keeps in the project's state, and starts it anew on the next",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const { dir, state } = yield* project;
          const counted = path.join(dir, "starts");
          const starts = Effect.map(
            fs.readFileString(counted),
            (text) => text.split("\n").length - 1
          );
          const mcp = yield* startRelay({
            cwd: dir,
            home: yield* folder,
            serve: [
              "/bin/sh",
              "-c",
              `echo >> '${counted}'; echo 'port taken' >&2; exit 1`,
            ],
          });
          assert.isDefined((yield* mcp.ask(initialize())).result);
          const { error } = yield* mcp.ask(call(2, {}));
          assert.include(error?.message, "did not start");
          assert.include(error?.message, "port taken");
          assert.strictEqual(
            yield* fs.readFileString(path.join(state, "mcp-server.log")),
            "port taken\n"
          );
          // The start begun at initialize is the one the first call was told of.
          assert.strictEqual(yield* starts, 1);
          yield* mcp.ask(call(3, {}));
          assert.strictEqual(yield* starts, 2);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process.
    it.live(
      "for want of a way to start one, says to open the project, and says nothing to a notification",
      () =>
        Effect.gen(function* () {
          const { dir } = yield* project;
          const mcp = yield* startRelay({ cwd: dir, home: yield* folder });
          yield* mcp.send(
            line({
              method: "notifications/cancelled",
              params: { requestId: 7 },
            })
          );
          const { error } = yield* mcp.ask(stateless(7, "tools/list"));
          assert.strictEqual(error?.code, -32_603);
          assert.include(error?.message, `isn't running for ${dir}`);
          yield* mcp.end;
          assert.strictEqual(mcp.said().length, 1);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );
  });

  describe("told the folder a tool is called from", () => {
    /** Two projects with a server each, and the relay started in neither. */
    const twoProjects = Effect.gen(function* () {
      const [acme, shop] = [yield* project, yield* project];
      const [atAcme, atShop] = [yield* fakeServer(), yield* fakeServer()];
      yield* acme.runs(atAcme.origin);
      yield* shop.runs(atShop.origin);
      const elsewhere = yield* folder;
      const mcp = yield* startRelay({ cwd: elsewhere, home: yield* folder });
      const calls = () => ({
        acme: atAcme.sent().length,
        shop: atShop.sent().length,
      });
      return { acme, calls, elsewhere, mcp, shop };
    });
    const callIn = (id: number, args: Record<string, unknown>) =>
      stateless(id, "tools/call", { arguments: args, name: "read_page" });

    // real clock: the relay is a process, and the servers answer it over sockets.
    it.live(
      "calls the project whose configuration is found from it upwards",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const { acme, calls, mcp, shop } = yield* twoProjects;
          const inside = path.join(acme.dir, "web");
          yield* fs.makeDirectory(inside);
          yield* mcp.ask(callIn(1, { [FOLDER_ARG]: inside }));
          assert.deepStrictEqual(calls(), { acme: 1, shop: 0 });
          yield* mcp.ask(callIn(2, { [FOLDER_ARG]: shop.dir }));
          assert.deepStrictEqual(calls(), { acme: 1, shop: 1 });
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the servers answer it over sockets.
    it.live(
      "keeps a session with each project's server",
      () =>
        Effect.gen(function* () {
          const { acme, calls, mcp, shop } = yield* twoProjects;
          yield* mcp.ask(initialize());
          for (const [i, { dir }] of [acme, shop, acme, shop].entries()) {
            const called = yield* mcp.ask(call(i + 2, { [FOLDER_ARG]: dir }));
            assert.deepStrictEqual(called.result, {});
          }
          // `initialize` and `notifications/initialized` once each, then its calls.
          assert.deepStrictEqual(calls(), { acme: 4, shop: 4 });
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and the servers answer it over sockets.
    it.live(
      "calls the project a link among the arguments names, then and after it from that folder, and not from another",
      () =>
        Effect.gen(function* () {
          const { acme, calls, elsewhere, mcp, shop } = yield* twoProjects;
          const link = `http://127.0.0.1:41234/?project=${encodeURIComponent(shop.dir)}&route=/pricing&node=c_1`;
          yield* mcp.ask(
            callIn(1, {
              [FOLDER_ARG]: elsewhere,
              operations: [{ node: link, type: "set" }],
            })
          );
          assert.deepStrictEqual(calls(), { acme: 0, shop: 1 });
          yield* mcp.ask(callIn(2, { [FOLDER_ARG]: elsewhere }));
          assert.deepStrictEqual(calls(), { acme: 0, shop: 2 });
          yield* mcp.ask(callIn(3, { [FOLDER_ARG]: acme.dir }));
          assert.deepStrictEqual(calls(), { acme: 1, shop: 2 });
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process.
    it.live(
      "says why when it has no project, or is not absolute, and takes its own with none",
      () =>
        Effect.gen(function* () {
          const { elsewhere, mcp } = yield* twoProjects;
          const none = yield* folder;
          const why = (answer: Said) => answer.error?.message;
          assert.include(
            why(yield* mcp.ask(callIn(1, { [FOLDER_ARG]: none }))),
            `No Ultrapaint project in ${none}`
          );
          assert.include(
            why(yield* mcp.ask(callIn(2, { [FOLDER_ARG]: "." }))),
            "absolute path"
          );
          assert.include(why(yield* mcp.ask(callIn(3, {}))), elsewhere);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );
  });

  describe("in a folder with no project", () => {
    /** The relay started in one, and what it says of it. */
    const without = Effect.fnUntraced(function* (kept?: object) {
      const cwd = yield* folder;
      const home = yield* folder;
      if (kept) {
        yield* keepTools(home, kept);
      }
      return {
        mcp: yield* startRelay({ cwd, home }),
        why: `No Ultrapaint project in ${cwd}`,
      };
    });

    // real clock: the relay is a process.
    it.live(
      "connects, says why, and offers the tools a server listed last, so a pasted link can be used",
      () =>
        Effect.gen(function* () {
          const { mcp, why } = yield* without(OLD_TOOLS);
          const { result } = yield* mcp.ask(initialize("2025-11-25"));
          assert.strictEqual(result?.protocolVersion, "2025-11-25");
          assert.include(result?.instructions as string, why);
          assert.deepStrictEqual(result?.capabilities, {
            extensions: SKILLS_CAPABILITY,
            resources: {},
            tools: {},
          });
          yield* mcp.send(initialized);
          const listed = yield* mcp.ask(line({ id: 2, method: "tools/list" }));
          assert.deepStrictEqual(namesIn(listed), ["old_tool"]);
          const { error } = yield* mcp.ask(call(3, {}));
          assert.strictEqual(error?.code, -32_601);
          assert.include(error?.message, why);
          // The notification was answered with nothing.
          yield* mcp.end;
          assert.strictEqual(mcp.said().length, 3);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process.
    it.live(
      "offers no tools before any server listed them",
      () =>
        Effect.gen(function* () {
          const { mcp } = yield* without();
          const { result } = yield* mcp.ask(
            line({ id: 2, method: "tools/list" })
          );
          assert.deepStrictEqual(result, { tools: [] });
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process.
    it.live(
      "finds the tools kept in the person's folder where the app moved it",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const home = yield* folder;
          const moved = yield* folder;
          const location = userFolderLocationFile({
            env: {},
            home,
            platform: process.platform,
          });
          yield* fs.makeDirectory(path.dirname(location), { recursive: true });
          yield* fs.writeFileString(
            location,
            JSON.stringify({ userDirIn: moved, version: 1 })
          );
          yield* keepTools(moved, OLD_TOOLS);
          const mcp = yield* startRelay({
            cwd: yield* folder,
            home,
            tellsUserDir: false,
          });
          const listed = yield* mcp.ask(line({ id: 1, method: "tools/list" }));
          assert.deepStrictEqual(namesIn(listed), ["old_tool"]);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process.
    it.live(
      "answers server/discover with the revisions it speaks and the Skills extension",
      () =>
        Effect.gen(function* () {
          const { mcp, why } = yield* without();
          const { result } = yield* mcp.ask(stateless(1, "server/discover"));
          assert.deepStrictEqual(result?.supportedVersions, [
            "2026-07-28",
            "2025-11-25",
            "2025-06-18",
          ]);
          assert.deepStrictEqual(result?.capabilities, {
            extensions: SKILLS_CAPABILITY,
            resources: {},
          });
          assert.include(result?.instructions as string, why);
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    /** A result without who answered it: the command names its build, a server the editor. */
    const withoutMeta = (result: Record<string, unknown> | undefined) => {
      const { _meta, ...rest } = result ?? {};
      return rest;
    };

    // real clock: the relay is a process, and its answers are compared with a real server's.
    it.live(
      "gives the design skill from its own build, as a project's server gives it",
      () =>
        Effect.gen(function* () {
          const { client, settings } = yield* TestEnv;
          yield* client["settings.set"](settings);
          const { askStateless } = yield* theServer;
          const { mcp } = yield* without();
          const { files } = designSkillOf(readSkillSource(checkoutSkill()));
          const asked: readonly (readonly [
            string,
            Record<string, unknown>?,
          ])[] = [
            ["skills/list"],
            ["skills/get", { uri: "skill://ultrapaint/SKILL.md" }],
            ["resources/list"],
            ["resources/directory/read", { uri: "skill://ultrapaint" }],
            [
              "resources/directory/read",
              { uri: "skill://ultrapaint/references" },
            ],
            ...Object.keys(files).map(
              (file) =>
                [
                  "resources/read",
                  { uri: `skill://ultrapaint/${file}` },
                ] as const
            ),
          ];
          for (const [i, [method, params]] of asked.entries()) {
            const own = yield* mcp.ask(stateless(i + 1, method, params));
            const server = yield* askStateless(method, params);
            assert.deepStrictEqual(
              withoutMeta(own.result),
              withoutMeta(server.result),
              `${method} ${JSON.stringify(params ?? {})}`
            );
          }
          // Another skill is unknown here as it is to a server.
          const unknown = { uri: "skill://elsewhere/SKILL.md" };
          assert.deepStrictEqual(
            (yield* mcp.ask(stateless(900, "skills/get", unknown))).error,
            (yield* askStateless("skills/get", unknown)).error
          );
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process.
    it.live(
      "gives the design skill to a session's revision without what the stateless one adds",
      () =>
        Effect.gen(function* () {
          const { mcp } = yield* without();
          const inStateless = yield* mcp.ask(stateless(1, "skills/list"));
          const inSession = yield* mcp.ask(
            line({ id: 2, method: "skills/list" })
          );
          assert.deepStrictEqual(inSession.result, {
            skills: inStateless.result?.skills,
          });
          const templates = yield* mcp.ask(
            line({ id: 3, method: "resources/templates/list" })
          );
          assert.deepStrictEqual(templates.result, { resourceTemplates: [] });
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );
  });

  // real clock: the relay is a process.
  it.live(
    "answers a ping itself, and says of a line that is no message that it is none",
    () =>
      Effect.gen(function* () {
        const mcp = yield* startRelay({
          cwd: yield* folder,
          home: yield* folder,
        });
        const pong = yield* mcp.ask(line({ id: 1, method: "ping" }));
        assert.deepStrictEqual(pong.result, {});
        yield* mcp.send("no message");
        const { error } = yield* mcp.saidThat((said) => said.id === null);
        assert.strictEqual(error?.code, -32_700);
      }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );
});

describe.skipIf(relay === undefined)(
  "where ultrapaint check finds a project's server (ADR 0017)",
  () => {
    // real clock: the relay is a process, and asks the server over a socket if it is this run's.
    it.live(
      "is the one running for it, an editor's, and none is started beside it",
      () =>
        Effect.gen(function* () {
          const { dir, server } = yield* servedProject;
          const started = yield* fakeServer();
          const located = yield* locateWithRelay(dir, {
            cwd: dir,
            home: yield* folder,
            serve: started.serve,
          });
          assert.deepStrictEqual(located, {
            token: server.token,
            url: `${server.origin}/mcp`,
          });
          assert.strictEqual(started.starts(), 0);
        }).pipe(Effect.provide(TestServer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );

    // real clock: the relay is a process, and starts another.
    it.live(
      "is one started for it when none runs",
      () =>
        Effect.gen(function* () {
          const server = yield* fakeServer();
          yield* server.open;
          const { dir } = yield* project;
          const located = yield* locateWithRelay(dir, {
            cwd: dir,
            home: yield* folder,
            serve: server.serve,
          });
          assert.deepStrictEqual(located, {
            token: TOKEN,
            url: `${server.origin}/mcp`,
          });
        }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
      REAL_CLOCK_TIMEOUT_MS
    );
  }
);

describe("a server as it starts (ADR 0003)", () => {
  // real clock: the list is asked of the real server once it answers.
  it.live(
    "keeps its tools in the user's directory, for a folder with no project",
    () =>
      Effect.gen(function* () {
        const { home } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        // The server lists its tools once it answers, a moment after it started.
        const kept = yield* waitFor(
          fs
            .readFileString(path.join(home, KEPT_TOOLS_FILE))
            .pipe(Effect.orElseSucceed(() => "")),
          (text) => text !== ""
        );
        const file = JSON.parse(kept) as {
          instructions?: string;
          tools: { name: string }[];
        };
        assert.include(
          file.tools.map((tool) => tool.name),
          "create_page"
        );
        // What it says at initialize, which the command says before a server has started.
        assert.strictEqual(file.instructions, MCP_INSTRUCTIONS);
      }).pipe(Effect.provide(TestServer), Effect.scoped),
    REAL_CLOCK_TIMEOUT_MS
  );
});
