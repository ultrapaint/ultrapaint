/**
 * The relay's program (`ultrapaint mcp`, ADR 0003) run as an agent runs it, for tests: messages
 * written to its stdin, its answers read from its stdout. Loading this file builds it, which takes
 * a moment when nothing changed; where there is no cargo to build it, `relay` is absent and says
 * why in the output, except in CI, where that is a failure.
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { createInterface } from "node:readline";
import { Effect, FileSystem } from "effect";
import { relayProgram } from "../relay-program.ts";
import { STATE_DIR_NAME } from "../storage-resolve.ts";

execFileSync(
  process.execPath,
  [path.resolve(import.meta.dirname, "../../scripts/relay.ts")],
  { stdio: ["ignore", "ignore", "inherit"] }
);
const built = relayProgram();
export const relay = "missing" in built ? undefined : built;

/** A JSON-RPC message, as either side of the relay writes it. */
export interface Said {
  readonly error?: { readonly code: number; readonly message: string };
  readonly id?: unknown;
  readonly method?: string;
  readonly result?: Record<string, unknown>;
}

export const line = (message: Record<string, unknown>) =>
  JSON.stringify({ jsonrpc: "2.0", ...message });

/** Where and how a test starts the relay. */
interface Started {
  readonly cwd: string;
  /** The person's home folder. */
  readonly home: string;
  /** The way to start a server when none runs. */
  readonly serve?: readonly string[] | undefined;
  /** Whether it is told where the person's folder is (`--user-dir`), or looks for it. */
  readonly tellsUserDir?: boolean;
}

/** The program with its arguments, in an environment that names nothing of the machine's. */
const spawnRelay = (args: readonly string[], options: Started) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      spawn(
        relay?.program ?? "",
        [
          "--facts",
          relay?.facts ?? "",
          ...args,
          ...(options.tellsUserDir === false
            ? []
            : ["--user-dir", options.home]),
        ],
        {
          cwd: options.cwd,
          env: {
            HOME: options.home,
            PATH: process.env.PATH,
            ...(options.serve
              ? { ULTRAPAINT_SERVE: JSON.stringify(options.serve) }
              : {}),
          },
          stdio: ["pipe", "pipe", "ignore"],
        }
      )
    ),
    (child) => Effect.sync(() => child.kill())
  );

/** `ultrapaint mcp`, started until the test ends. */
export const startRelay = Effect.fnUntraced(function* (options: Started) {
  const child = yield* spawnRelay(["mcp"], options);
  const said: Said[] = [];
  const waiting = new Set<() => void>();
  createInterface(child.stdout).on("line", (text) => {
    said.push(JSON.parse(text) as Said);
    for (const look of waiting) {
      look();
    }
  });
  /** The first message that is so, said by now or later. */
  const saidThat = (is: (message: Said) => boolean) =>
    Effect.callback<Said>((resume) => {
      const look = () => {
        const found = said.find(is);
        if (found) {
          waiting.delete(look);
          resume(Effect.succeed(found));
        }
      };
      waiting.add(look);
      look();
      return Effect.sync(() => waiting.delete(look));
    });
  const send = (text: string) =>
    Effect.sync(() => {
      child.stdin.write(`${text}\n`);
    });
  return {
    /** Sends a request and gives its answer. */
    ask: (text: string) => {
      const { id } = JSON.parse(text) as Said;
      return Effect.andThen(
        send(text),
        saidThat((message) => message.id === id)
      );
    },
    /** Ends its stdin, as an agent that goes does, and waits until the relay has gone too. */
    end: Effect.callback<number | null>((resume) => {
      child.once("close", (code) => resume(Effect.succeed(code)));
      child.stdin.end();
    }),
    said: () => said as readonly Said[],
    saidThat,
    send,
  };
});

/** What `locate` says of a folder's project, in its one line, held until the test ends. */
export const locateWithRelay = Effect.fnUntraced(function* (
  folder: string,
  options: Started
) {
  const child = yield* spawnRelay(["locate", folder], options);
  return yield* Effect.callback<Record<string, string>>((resume) => {
    createInterface(child.stdout).once("line", (text) =>
      resume(Effect.succeed(JSON.parse(text)))
    );
  });
});

/**
 * A server of the test's own, over a real socket. It answers each request with an empty result, in
 * a session of its own it knows until it forgets it, and keeps each message it was sent. It says it is the run
 * `RUN` names, and at `/start` where it is, once the test lets it (`open`).
 */
export const fakeServer = Effect.fnUntraced(function* (
  options: {
    /** Takes a tool's call, and goes before it answers it. */
    readonly dropCalls?: boolean;
    readonly dropNotifications?: boolean;
    /** Another server that a start leads to, instead of this one. */
    readonly leadsTo?: string;
  } = {}
) {
  const sent: { method: string; params?: unknown }[] = [];
  /** Whether it goes when it is sent this, the answer unsaid. */
  const goesAt = (message: { id?: unknown; method: string }) =>
    message.id === undefined
      ? options.dropNotifications
      : options.dropCalls && message.method === "tools/call";
  let open: (() => void) | undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  let session = 0;
  let starts = 0;
  const server = yield* Effect.acquireRelease(
    Effect.callback<ReturnType<typeof createServer>>((resume) => {
      const listening = createServer((request, response) => {
        const origin = `http://${request.headers.host}`;
        if (request.url === "/api/health") {
          response.end(JSON.stringify({ token: RUN }));
          return;
        }
        if (request.url === "/start") {
          starts += 1;
          opened.then(() =>
            response.end(JSON.stringify({ url: options.leadsTo ?? origin }))
          );
          return;
        }
        let body = "";
        request.on("data", (chunk) => {
          body += chunk;
        });
        request.on("end", () => {
          const message = JSON.parse(body) as {
            id?: unknown;
            method: string;
          };
          if (goesAt(message)) {
            sent.push(message);
            request.socket.destroy();
            return;
          }
          const given = request.headers["mcp-session-id"];
          if (given !== undefined && given !== `${origin} ${session}`) {
            response.statusCode = 404;
            response.end();
            return;
          }
          sent.push(message);
          if (message.id === undefined) {
            response.statusCode = 202;
            response.end();
            return;
          }
          if (message.method === "initialize") {
            response.setHeader("mcp-session-id", `${origin} ${session}`);
          }
          response.setHeader("content-type", "application/json");
          response.end(line({ id: message.id, result: {} }));
        });
      });
      listening.listen(0, "127.0.0.1", () => resume(Effect.succeed(listening)));
    }),
    (listening) =>
      Effect.sync(() => {
        listening.close();
        listening.closeAllConnections();
      })
  );
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    close: Effect.callback<void>((resume) => {
      server.close(() => resume(Effect.void));
      server.closeAllConnections();
    }),
    /** Forgets the session it gave, as one that restarted does. */
    forget: () => {
      session += 1;
    },
    /** Lets a server started for the project (`serve`) say where this one is. */
    open: Effect.sync(() => open?.()),
    origin,
    /** What it was sent, each message parsed. */
    sent: () => sent as readonly { method: string; params?: unknown }[],
    serve: servingAt(`${origin}/start`),
    /** How many servers were started for the project. */
    starts: () => starts,
  };
});

/** The run every server of the tests' own says it is, and its project's token. */
const RUN = "run";
export const TOKEN = "t";

/**
 * A command that starts a "server": a process that prints the ready line `url` answers with, once
 * it does, and stays until its stdin closes, as a server does.
 */
const servingAt = (url: string): readonly string[] => [
  process.execPath,
  "-e",
  "process.stdin.resume().on('end', () => process.exit()); fetch(process.argv[1]).then((r) => r.text()).then(console.log)",
  url,
];

/** A project in a folder of its own, saved to files, with the token its server would leave there. */
export const project = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  // As the relay has it: it follows the links on the way to the folder it is started in.
  const dir = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const state = path.join(dir, STATE_DIR_NAME);
  yield* fs.makeDirectory(state);
  yield* fs.writeFileString(path.join(dir, "ultrapaint.config.json"), "{}");
  yield* fs.writeFileString(path.join(state, "mcp-token"), TOKEN);
  return {
    dir,
    /** Leaves the run file of a server at `origin` in the project's state. */
    runs: (origin: string) =>
      fs.writeFileString(
        path.join(state, "run.json"),
        JSON.stringify({ pid: process.pid, token: RUN, url: origin })
      ),
    state,
  };
});
