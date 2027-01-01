/**
 * The `ultrapaint` command: serves the built editor and the backend on one port, from the
 * directory it is run in, and opens the browser. The working directory matters: the server
 * looks for an `ultrapaint.config.json` from there upwards and proposes the repository around it.
 * Everything the command does not know (`--config`, `--port`, `--help`…) goes to the server as
 * it is.
 *
 * This is a checkout's: the server runs from its sources under tsx, and the editor is built when
 * it has no build or its sources changed since. The package `pnpm pack:local` makes has no sources
 * to run, and a command of its own (`packed.ts`).
 *
 * `--dev` runs the editor's sources too, instead of a build: the server under `tsx
 * watch`, which restarts it when a file changes, and the editor under Vite, which reloads it.
 * The browser opens on Vite's port, and Vite proxies the API and the socket to the server. A
 * session started without a configuration is kept in a directory the command owns, so the
 * server's restarts keep it and quitting the command still throws it away. Run as the desktop
 * app runs a project's server over SSH (`--port 0 --ready-json --stop-with-stdin`), `--dev`
 * picks its two ports once, says in its ready line where Vite is, and stops when its stdin
 * closes: the app on another machine shows this checkout's sources as they change. Its run file
 * names Vite too, so a `--dev` session left running is the one the app attaches to. `pnpm dev` in the
 * checkout is this mode with development's ports and settings; a project that links the
 * checkout gets it as `ultrapaint --dev`.
 *
 * `scripts/cli.ts` is the command on the PATH (`pnpm install:cli`) and in a project's
 * `node_modules/.bin` (`ultrapaint@link:<checkout>`); `scripts/dev-runner.ts` is `pnpm dev`.
 * Both call `main` in their own process, so the children are always the command's own and go
 * with its scope.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import {
  Console,
  Deferred,
  Effect,
  FileSystem,
  Option,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { interfaceAddresses, isWildcard } from "../apps/server/src/config.ts";
import { showEditor } from "../apps/server/src/open-editor.ts";
import {
  becomeRelay,
  relayProgram,
  startsRelay,
} from "../apps/server/src/relay-program.ts";
import { readPictureWindowLine } from "../packages/contracts/src/picture-window.ts";
import {
  ANSWERS,
  ASKS_SERVER,
  INFORMATIONAL,
  serveEnvironment,
} from "./command-line.ts";

const root = path.resolve(import.meta.dirname, "..");
const serverDir = path.join(root, "apps", "server");
const serverBin = path.join(serverDir, "src", "bin.ts");
/**
 * The design skill's files, which the server reads when it starts (ADR 0022): the pinned release's
 * package, which `pnpm install` replaces when the pin moves, and the editor's own references.
 */
const skillFiles = [
  path.join(
    serverDir,
    "node_modules",
    "@ultrapaint",
    "skills",
    "skills",
    "ultrapaint",
    "**",
    "*.md"
  ),
  path.join(serverDir, "src", "skills", "editor", "**", "*.md"),
];
// Otherwise tsx reads the tsconfig of the repository the command is run in.
const serverTsconfig = path.join(serverDir, "tsconfig.json");
const relayDir = path.join(root, "apps", "relay");
const webDir = path.join(root, "apps", "web");
const webDist = path.join(webDir, "dist");
// The server is TypeScript that imports workspace packages as TypeScript; tsx runs it as it is.
const tsx = () =>
  createRequire(path.join(serverDir, "package.json")).resolve("tsx/cli");
/**
 * A development process under its guard (`dev-guard.ts`), which takes it down with what it started
 * when the runner goes away without stopping it.
 */
const guarded = (args: readonly string[]) => [
  path.join(root, "scripts", "dev-guard.ts"),
  process.execPath,
  ...args,
];
// Vite does not export its bin; its package.json says where it is.
const vite = () => {
  const vitePackage = createRequire(path.join(webDir, "package.json")).resolve(
    "vite/package.json"
  );
  return path.join(
    path.dirname(vitePackage),
    (
      JSON.parse(readFileSync(vitePackage, "utf8")) as {
        bin: { vite: string };
      }
    ).bin.vite
  );
};
/** What starts the server, before its own flags: its sources under tsx. */
const serverEntry = (): readonly string[] => [
  tsx(),
  "--tsconfig",
  serverTsconfig,
  serverBin,
];

const DEFAULT_PORT = 4770;
/** Flags the command reads itself; whether to open the browser, it tells the server its own way. */
const OWN_FLAGS = new Set(["--dev", "--open", "--no-open"]);
const OWN_HELP = `
FLAGS OF THE COMMAND
  --dev                Run the checkout's sources with hot reload instead of a build

  With --dev, --host and --allowed-host apply to the editor's dev server too, and
  ULTRAPAINT_WEB_PORT is its port (default: the server's port plus one).
`;

/** The server's ready line (`--ready-json`, ADR 0005): where it listens, and which run it is. */
const ReadyLine = Schema.Struct({
  /** The server found another already running for the project; this is that one's line. */
  attached: Schema.optional(Schema.Boolean),
  pid: Schema.Int,
  port: Schema.Int,
  token: Schema.String,
  url: Schema.String,
});
type ReadyLine = typeof ReadyLine.Type;
const decodeReady = Schema.decodeUnknownOption(
  Schema.fromJsonString(ReadyLine)
);

/**
 * Whether a line is the server's request to the desktop app for the picture window
 * (`--picture-window`, ADR 0008): the app reads it on this command's stdout.
 */
const asksForWindow = (line: string) =>
  Option.isSome(readPictureWindowLine(line));

/** Passes a request for the picture window on as it is, and gives any other line to `other`. */
const passRequestOn =
  <A, E, R>(other: (line: string) => Effect.Effect<A, E, R>) =>
  (line: string) =>
    asksForWindow(line) ? Console.log(line) : other(line);

/** The value of `--name value` or `--name=value` in the arguments, if given. */
const flagValue = (args: readonly string[], name: string) => {
  const index = args.findIndex(
    (arg) => arg === name || arg.startsWith(`${name}=`)
  );
  return index === -1
    ? undefined
    : (args[index]?.split("=")[1] ?? args[index + 1]);
};

/** The arguments without the flag `--name value` or `--name=value`, however often given. */
const withoutFlag = (args: readonly string[], name: string) =>
  args.filter(
    (arg, index) =>
      !(
        arg === name ||
        arg.startsWith(`${name}=`) ||
        (args[index - 1] === name && !arg.startsWith("--"))
      )
  );

/**
 * Ports free on `host` now, all of them different: each is held until all are found. What the
 * system picks for port 0, picked once so that a process restarted on it finds it again.
 */
const freePorts = (host: string, count: number) =>
  Effect.tryPromise(async () => {
    const servers = Array.from({ length: count }, () => createServer());
    try {
      return await Promise.all(
        servers.map(
          (server) =>
            new Promise<number>((resolve, reject) => {
              server.once("error", reject);
              server.listen(0, host, () => {
                const address = server.address();
                resolve(
                  typeof address === "object" && address ? address.port : 0
                );
              });
            })
        )
      );
    } finally {
      await Promise.all(
        servers.map(
          (server) =>
            new Promise<void>((resolve) =>
              server.listening ? server.close(() => resolve()) : resolve()
            )
        )
      );
    }
  });

/**
 * Completes when stdin closes: whoever started the command went, however it went. It is read and
 * dropped, as the server reads its own (`--stop-with-stdin`), since a paused stream never ends.
 */
const stdinClosed = Effect.callback<void>((resume) => {
  const done = () => resume(Effect.void);
  process.stdin.once("end", done);
  process.stdin.once("close", done);
  process.stdin.resume();
  return Effect.sync(() => {
    process.stdin.off("end", done);
    process.stdin.off("close", done);
    process.stdin.pause();
  });
});

/** Every value of a flag given more than once, `--name value` or `--name=value`. */
const flagValues = (args: readonly string[], name: string) =>
  args.flatMap((arg, index) => {
    if (arg.startsWith(`${name}=`)) {
      return [arg.slice(name.length + 1)];
    }
    const next = args[index + 1];
    return arg === name && next !== undefined ? [next] : [];
  });

/** An address as it goes into a URL: an IPv6 one in brackets. */
const inUrl = (address: string) =>
  address.includes(":") ? `[${address}]` : address;

interface RunOptions {
  readonly env?: Readonly<Record<string, string>>;
  /** Given, the child's output is printed line by line under this name. */
  readonly name?: string;
  /** Given with `name`, the child's ready line on stdout goes here rather than to the output. */
  readonly ready?: Deferred.Deferred<ReadyLine>;
  /**
   * Given with `name`, the child's output is printed on stderr, stdout being kept for another:
   * only what the child asks the desktop app goes there, as it is.
   */
  readonly toStderr?: boolean;
  /** This command's stdin given to the child, which talks over it (`ultrapaint mcp`). */
  readonly withStdin?: boolean;
}

const run = (
  command: string,
  commandArgs: readonly string[],
  cwd: string,
  options: RunOptions = {}
) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const stdio = options.name
      ? {}
      : { stderr: "inherit" as const, stdout: "inherit" as const };
    const child = yield* spawner.spawn(
      ChildProcess.make(command, commandArgs, {
        cwd,
        env: options.env ?? {},
        extendEnv: true,
        forceKillAfter: "3 seconds",
        stdin: options.withStdin ? "inherit" : "ignore",
        ...stdio,
      })
    );
    const { name, ready } = options;
    if (name) {
      const print = (line: string) =>
        options.toStderr
          ? Console.error(`[${name}] ${line}`)
          : Console.log(`[${name}] ${line}`);
      const lines = <E>(stream: Stream.Stream<Uint8Array, E>) =>
        stream.pipe(Stream.decodeText(), Stream.splitLines);
      yield* Effect.all(
        [
          lines(child.stdout).pipe(
            Stream.runForEach((line) =>
              Option.match(ready ? decodeReady(line.trim()) : Option.none(), {
                onNone: () =>
                  // Of the processes run here, only the server is read for its ready line, and asks.
                  (ready ? passRequestOn(print) : print)(line),
                // The first is kept; a restart's own line says nothing new to whoever read it.
                onSome: (found) =>
                  ready
                    ? Effect.asVoid(Deferred.succeed(ready, found))
                    : print(line),
              })
            )
          ),
          lines(child.stderr).pipe(Stream.runForEach(print)),
        ],
        { concurrency: "unbounded", discard: true }
      );
    }
    return yield* child.exitCode;
  });

/** The latest change under a directory, its installs and builds aside; a deletion counts too. */
const newestUnder = (dir: string): number => {
  let newest = statSync(dir).mtimeMs;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === "target" ||
      entry.name.startsWith(".")
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    newest = Math.max(
      newest,
      entry.isDirectory() ? newestUnder(full) : statSync(full).mtimeMs
    );
  }
  return newest;
};

/** The editor's package and the workspace packages it is built from, transitively. */
const editorPackages = (): readonly string[] => {
  const dirs = [webDir];
  for (const dir of dirs) {
    const { dependencies = {} } = JSON.parse(
      readFileSync(path.join(dir, "package.json"), "utf8")
    ) as { dependencies?: Record<string, string> };
    for (const [name, version] of Object.entries(dependencies)) {
      const workspace = path.join(
        root,
        "packages",
        name.replace("@ultrapaint/", "")
      );
      if (version.startsWith("workspace:") && !dirs.includes(workspace)) {
        dirs.push(workspace);
      }
    }
  }
  return dirs;
};

/**
 * Whether the build is older than what it is built from. A pull or a checkout writes the files
 * it changes, so their times say the build no longer matches; the lockfile stands for the
 * installed dependencies. Times rather than a hash of the contents: a few hundred `stat`s cost
 * next to nothing at startup.
 */
const editorStale = (built: string) => {
  const lockfile = path.join(root, "pnpm-lock.yaml");
  const sources = [
    ...editorPackages().map(newestUnder),
    existsSync(lockfile) ? statSync(lockfile).mtimeMs : 0,
  ];
  return Math.max(...sources) > statSync(built).mtimeMs;
};

/** The editor is served as a built bundle, built again when its sources have changed since. */
const ensureEditor = Effect.gen(function* () {
  const built = path.join(webDist, "index.html");
  const fresh = !existsSync(built);
  if (!(fresh || editorStale(built))) {
    return;
  }
  yield* Console.log(
    fresh
      ? "[ultrapaint] building the editor, once…"
      : "[ultrapaint] the editor's sources changed since its build; building it again…"
  );
  const code = yield* run("pnpm", ["-F", "@ultrapaint/web", "build"], root);
  if (Number(code) !== 0) {
    return yield* Effect.die(new Error("the editor could not be built"));
  }
});

/**
 * Builds the relay again when what it is built from changed since: its own sources, and the
 * server's, whose answers it repeats (`relay-facts.ts`). What the build says goes to stderr, stdout
 * being the agent's. One that cannot be built leaves the last: it still passes messages on.
 */
const ensureRelay = Effect.gen(function* () {
  const relay = relayProgram();
  const newest = Math.max(
    ...[
      relayDir,
      path.join(serverDir, "src"),
      path.join(root, "packages", "contracts", "src"),
    ].map(newestUnder),
    // The product's version, and the pinned design skill.
    ...[
      path.join(root, "package.json"),
      path.join(serverDir, "package.json"),
    ].map((file) => statSync(file).mtimeMs)
  );
  if (!("missing" in relay) && statSync(relay.facts).mtimeMs >= newest) {
    return;
  }
  yield* run(
    process.execPath,
    [path.join(serverDir, "scripts", "relay.ts")],
    root,
    { name: "relay", toStderr: true }
  );
});

/**
 * Waits for the address to answer. A request the server accepted before it was ready is
 * dropped and would wait forever, so each attempt is short; the whole wait is long, because
 * Vite's first page can take a while when it optimises dependencies.
 */
const answers = (url: string) =>
  Effect.tryPromise((signal) => fetch(url, { signal })).pipe(
    Effect.filterOrFail((response) => response.ok),
    Effect.timeout("2 seconds"),
    Effect.retry(Schedule.spaced("150 millis")),
    Effect.timeout("2 minutes")
  );

/** Runs the command with its arguments, in this process; returns when it is over. */
export const main = (args: readonly string[]): void => {
  const dev = args.includes("--dev");
  const serverArgs = args.filter((arg) => !OWN_FLAGS.has(arg));
  // `ultrapaint new <folder>` writes a design and ends: its output is the answer, as for --help;
  // `ultrapaint login <url>` too, once the person closes the browser window it opens, and
  // `ultrapaint inspect <png> <x,y | id>`, which reads the file and needs no server.
  const informational =
    ANSWERS.has(serverArgs[0] ?? "") ||
    serverArgs.some((arg) => INFORMATIONAL.has(arg));
  // Asked for by whoever runs the command: the ready line is passed on as it is, and that one
  // opens the editor (the desktop app, over SSH too), not a browser here.
  const asked = serverArgs.includes("--ready-json");
  const open = !(args.includes("--no-open") || asked);
  // Whoever started it holds the other end of its stdin, which the server watches: the server
  // gets this command's own stdin rather than none, which would be closed from the start.
  const stopWithStdin = serverArgs.includes("--stop-with-stdin");
  // A build given is served as it is: not rebuilt, and not replaced by the checkout's.
  const givenWebDist = flagValue(serverArgs, "--web-dist") !== undefined;

  const givenPort = Number(
    flagValue(serverArgs, "--port") ??
      process.env.ULTRAPAINT_PORT ??
      DEFAULT_PORT
  );
  const givenWebPort = process.env.ULTRAPAINT_WEB_PORT;
  // Loopback, with --dev too: whoever reaches the port can run agents with the user's rights,
  // so another machine is let in only when `--host` names an address for it.
  const host =
    flagValue(serverArgs, "--host") ??
    process.env.ULTRAPAINT_HOST ??
    "127.0.0.1";
  const wildcard = isWildcard(host);
  // Where this machine reaches what is bound to `host`.
  const reach = wildcard ? "127.0.0.1" : inUrl(host);
  /** Where the server and the editor are, on these ports. */
  const placesAt = (serverPort: number, webPort: number) => {
    const editorPort = dev ? webPort : serverPort;
    return {
      /** Where the editor is: served by the server from its build, or by Vite with `--dev`. */
      editorUrl: `http://${reach}:${editorPort}`,
      serverPort,
      serverUrl: `http://${reach}:${serverPort}`,
      webPort,
    };
  };
  type Places = ReturnType<typeof placesAt>;
  /**
   * The ports as given. Port 0 is the server's to pick, except with `--dev`: `tsx watch` restarts
   * the server, which must come back where Vite proxies to, so both ports are picked here, once.
   */
  const places =
    dev && givenPort === 0
      ? freePorts(host, givenWebPort === undefined ? 2 : 1).pipe(
          Effect.map(([serverPort = 0, webPort]) =>
            placesAt(serverPort, Number(givenWebPort ?? webPort))
          )
        )
      : Effect.succeed(
          placesAt(givenPort, Number(givenWebPort ?? givenPort + 1))
        );
  // Where the command was typed: the repository the user is in.
  const cwd = process.cwd();

  /** With `--dev`, where the editor is once the server and Vite both answer. */
  const viteReady = (where: Places) =>
    Effect.gen(function* () {
      yield* answers(`${where.serverUrl}/api/health`);
      yield* answers(where.editorUrl);
      return where.editorUrl;
    });

  /** With `--dev`, says where Vite serves the editor and opens the browser on it. */
  const showVite = (where: Places) =>
    viteReady(where).pipe(
      Effect.flatMap((url) =>
        showEditor({
          addresses: () => interfaceAddresses(networkInterfaces),
          host,
          open,
          // Stdout carries the ready line alone, and what the server asks the desktop app.
          toStderr: asked,
          url,
        })
      ),
      // Said once; the processes' own output says why.
      Effect.catch(() =>
        (asked ? Console.error : Console.log)(
          `[ultrapaint] ${where.editorUrl} did not answer in two minutes`
        )
      )
    );

  /** The server, for `--help`, `--version`, `new` and `login`: its output is the answer. */
  const inform = Effect.suspend(() =>
    run(process.execPath, [...serverEntry(), ...serverArgs], cwd)
  );

  /**
   * `ultrapaint mcp` (ADR 0003), the relay over this command's stdin and stdout, which this process
   * becomes, and `ultrapaint check` (ADR 0017) and `ultrapaint pngs` (ADR 0009), which ask the
   * server the relay finds: each told how to start the project's server as this command does,
   * should none be running. The server's sources run `mcp` only to answer for it.
   */
  const relay = Effect.gen(function* () {
    yield* ensureRelay;
    if (startsRelay(serverArgs)) {
      Object.assign(process.env, serveEnvironment());
      becomeRelay(serverArgs.slice(1));
    }
    return yield* run(
      process.execPath,
      [...serverEntry(), ...serverArgs],
      cwd,
      { env: serveEnvironment(), withStdin: true }
    );
  });

  /**
   * The server from its sources, serving the built editor. It says itself where the editor is and
   * opens the browser on it, whether it is this server or one already running for the project
   * (ADR 0005); with the ready line asked for, its stdout is that line's.
   */
  const serve = Effect.suspend(() =>
    run(
      process.execPath,
      [
        ...serverEntry(),
        ...(givenWebDist ? [] : ["--web-dist", webDist]),
        ...(asked ? [] : [open ? "--open" : "--no-open"]),
        ...serverArgs,
      ],
      cwd,
      { withStdin: stopWithStdin }
    )
  );

  /**
   * The server under `tsx watch` and the editor under Vite, side by side, each under a guard that
   * stops it should the runner be killed. `tsx watch` restarts the server whenever a source
   * changes; an unsaved session lives in a directory of the command's scope so that it survives
   * those restarts. Neither ends on its own, so the first to
   * end (Vite on a taken port, say) ends the session: each runs in a scope of its own, and the
   * other is stopped by closing it. The returned code is the command's.
   *
   * The server is told Vite's port, which its run file names, so that whoever opens the project
   * meanwhile (the desktop app, here or over SSH) attaches to this session's editor, and a token
   * for the whole session, which its restarts keep. With the ready line asked for, stdout
   * carries it once both answer: the server's own, with this command's pid, the run's. A
   * server that found another running for the project hands on that one's line, and the session
   * ends.
   * With `--stop-with-stdin` the command watches its stdin: `tsx watch` would not pass it on.
   */
  const develop = (where: Places) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const session =
        flagValue(serverArgs, "--session-dir") === undefined
          ? [
              "--session-dir",
              yield* fs.makeTempDirectoryScoped({
                prefix: "ultrapaint-session-",
              }),
            ]
          : [];
      const serverLine = yield* Deferred.make<ReadyLine>();
      const token = randomBytes(16).toString("hex");
      const processes = Effect.gen(function* () {
        const [name, code] = yield* Effect.raceFirst(
          Effect.scoped(
            run(
              process.execPath,
              guarded([
                tsx(),
                "watch",
                "--clear-screen=false",
                // The design skill's files, which the server reads as it starts, restart it too.
                ...skillFiles.flatMap((glob) => ["--include", glob]),
                "--tsconfig",
                serverTsconfig,
                serverBin,
                "--host",
                host,
                "--port",
                String(where.serverPort),
                // Whoever attaches lands on Vite, and finds the same run after a restart.
                "--editor-port",
                String(where.webPort),
                "--token",
                token,
                ...session,
                // Each flag set above once only: the server refuses one given twice.
                ...["--host", "--port", "--editor-port", "--token"]
                  .reduce(withoutFlag, serverArgs)
                  .filter((arg) => arg !== "--stop-with-stdin"),
              ]),
              cwd,
              {
                name: "server",
                toStderr: asked,
                ...(asked ? { ready: serverLine } : {}),
              }
            )
          ).pipe(Effect.map((exit) => ["server", Number(exit)] as const)),
          Effect.scoped(
            run(process.execPath, guarded([vite()]), webDir, {
              env: {
                // Vite checks the Host of a request itself, before its proxy reaches the server.
                ULTRAPAINT_ALLOWED_HOSTS: flagValues(
                  serverArgs,
                  "--allowed-host"
                ).join(","),
                ULTRAPAINT_HOST: host,
                ULTRAPAINT_PORT: String(where.serverPort),
                ULTRAPAINT_WEB_PORT: String(where.webPort),
              },
              name: "web",
              toStderr: asked,
            })
          ).pipe(Effect.map((exit) => ["web", Number(exit)] as const))
        );
        yield* Console.error(
          `[ultrapaint] the ${name} process ended with code ${code}; stopping the session`
        );
        // Ending at all is a failure here, even with 0: the session was meant to run until stopped.
        return code === 0 ? 1 : code;
      });
      const announce = Effect.gen(function* () {
        const line = yield* Deferred.await(serverLine);
        if (line.attached) {
          yield* Console.log(JSON.stringify(line));
          return 0;
        }
        yield* viteReady(where);
        // The server's line names Vite already; the run is this command's.
        yield* Console.log(JSON.stringify({ ...line, pid: process.pid }));
        return yield* Effect.never;
      }).pipe(
        Effect.catch(() =>
          Effect.as(
            Console.error(
              `[ultrapaint] ${where.editorUrl} did not answer in two minutes`
            ),
            1
          )
        )
      );
      return yield* Effect.raceAll([
        processes,
        asked ? announce : Effect.never,
        stopWithStdin ? Effect.as(stdinClosed, 0) : Effect.never,
      ]);
    });

  const program = Effect.gen(function* () {
    // `check` and `pngs` reach the project's server as the relay does, starting one if none runs.
    if (ASKS_SERVER.has(serverArgs[0] ?? "")) {
      process.exitCode = Number(yield* relay);
      return;
    }
    if (informational) {
      process.exitCode = Number(yield* inform);
      if (serverArgs.includes("--help") || serverArgs.includes("-h")) {
        yield* Console.log(OWN_HELP);
      }
      return;
    }
    if (dev) {
      const where = yield* places;
      yield* Effect.forkScoped(showVite(where));
      process.exitCode = yield* develop(where);
      return;
    }
    if (!givenWebDist) {
      yield* ensureEditor;
    }
    process.exitCode = Number(yield* serve);
  });

  program.pipe(
    Effect.scoped,
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain
  );
};
