import { randomBytes } from "node:crypto";
import { homedir, hostname, networkInterfaces, tmpdir } from "node:os";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { AgentRuntimeJson } from "@ultrapaint/acp/runtime";
import { userFolderLocationFile } from "@ultrapaint/contracts/user-folder";
import {
  Config,
  Console,
  Context,
  Effect,
  Layer,
  Logger,
  Option,
  Runtime,
  Schema,
} from "effect";
import { Command, Flag } from "effect/cli";
import product from "../../../package.json" with { type: "json" };
import { checkCommand, loginCommand } from "./check-command.ts";
import {
  interfaceAddresses,
  type KeychainTool,
  QUIET_ENV,
  ServerConfig,
  type StorageTarget,
} from "./config.ts";
import { EditorsConnected } from "./editors-connected.ts";
import { inspectCommand } from "./inspect-command.ts";
import { mcpCommand } from "./mcp-command.ts";
import { newCommand } from "./new-command.ts";
import { showEditor } from "./open-editor.ts";
import { pngsCommand } from "./pngs-command.ts";
import { liveRun } from "./run-file.ts";
import { DesignSkill } from "./services/design-skill.ts";
import { SKILL_DIR_ENV } from "./skills/skill-dir-env.ts";
import { skillFoldersOf } from "./skills/source.ts";
import { resolveStorage, userDirFlag } from "./storage-resolve.ts";

/** The keychain tool of each system that has one Ultrapaint can reach (ADR 0028). */
const KEYCHAINS: Partial<Record<NodeJS.Platform, KeychainTool>> = {
  darwin: "security",
  linux: "secret-tool",
};

/** The release workflow bumps it in the root `package.json`; the bundle carries it. */
const VERSION = product.version;

/**
 * Started by the desktop app with Electron's own binary as Node (ADR 0005). The variable that
 * makes it Node goes now, before anything is started: an agent or a shell command inheriting it
 * would start Electron as Node in its turn, where it means to start an app.
 */
delete process.env.ELECTRON_RUN_AS_NODE;

class AgentRuntimeError extends Schema.TaggedError<AgentRuntimeError>()(
  "AgentRuntimeError",
  { message: Schema.String }
) {}

/**
 * The desktop app's agent runtime, in the environment rather than on the command line, where any
 * user of the machine could read the key it may carry. Taken out of the environment at once, so
 * that nothing the server starts inherits it.
 */
const agentRuntimeJson = process.env.ULTRAPAINT_AGENT_RUNTIME;
/**
 * The origins the desktop app's own editor is served from (`--allowed-origin`), by the
 * environment: the app gives a server on another machine this rather than the flag, which that
 * machine's command may be too old to know (ADR 0005).
 */
const allowedOriginsFromEnv = process.env.ULTRAPAINT_ALLOWED_ORIGIN;
/**
 * Whether the server was started for `ultrapaint pngs` (`ServerConfig.quiet`): by the environment,
 * which the relay that starts it hands on, and out of it at once like the runtime.
 */
const quiet = process.env[QUIET_ENV] === "1";
delete process.env.ULTRAPAINT_AGENT_RUNTIME;
delete process.env[QUIET_ENV];
const agentRuntime =
  agentRuntimeJson === undefined
    ? Effect.succeed(undefined)
    : Schema.decodeUnknownEffect(AgentRuntimeJson)(agentRuntimeJson).pipe(
        Effect.mapError(
          (error) =>
            new AgentRuntimeError({
              message: `ULTRAPAINT_AGENT_RUNTIME is not an agent runtime: ${error.message}`,
            })
        )
      );

/**
 * The design skill, read from its folders when the server starts, before it does anything else
 * (ADR 0022): beside the bundle, where the build copies it, or the checkout's when run from the
 * sources; `ULTRAPAINT_SKILL_DIR` names a skill folder of the person's own instead. A skill that cannot be read stops the command with the folder it looked in.
 * It is a layer of its own rather than part of `ServerConfig` because `ultrapaint mcp`, which
 * reads a skill folder of the person's own the same way, starts no server and has no
 * `ServerConfig`.
 */
const designSkill = DesignSkill.layer(
  skillFoldersOf(import.meta.dirname, {
    cwd: process.cwd(),
    // The bundle is `bin.mjs`; only the sources run as `bin.ts`.
    fromSources: import.meta.filename.endsWith(".ts"),
    given: process.env[SKILL_DIR_ENV],
  })
);

/**
 * The server itself, loaded once it is to run: a second start that finds the first, `--version`,
 * `ultrapaint mcp` and the other commands load none of it (ADR 0001).
 */
const serverCode = Effect.promise(() => import("./server.ts"));

/** The state directory a storage target has before the server starts, if it has one. */
const stateDirOf = (storage: StorageTarget): string | undefined => {
  if (storage.mode === "managed") {
    return storage.home;
  }
  return storage.mode === "file" ? storage.stateDir : storage.sessionDir;
};

/**
 * Waits for stdin to end. The desktop app, or a command over SSH, holds the other end; when it
 * goes, however it goes, the pipe closes and the server stops as it does on a signal.
 */
const stdinClosed = Effect.callback<void>((resume) => {
  const done = () => resume(Effect.void);
  process.stdin.once("end", done);
  process.stdin.once("close", done);
  // Read and dropped: nothing is said on it, but a paused stream never sees its end.
  process.stdin.resume();
  return Effect.sync(() => {
    process.stdin.off("end", done);
    process.stdin.off("close", done);
    process.stdin.pause();
  });
});

const serve = Command.make(
  "ultrapaint",
  {
    allowedHost: Flag.String("allowed-host").pipe(
      Flag.withDescription(
        "A further name the editor may be reached by, such as a reverse proxy's or a VPN's; .example.com allows its subdomains (repeatable)"
      ),
      Flag.atLeast(0)
    ),
    allowedOrigin: Flag.String("allowed-origin").pipe(
      Flag.withDescription(
        "The origin of a page served elsewhere that may use this server: the desktop app's own editor (repeatable)"
      ),
      Flag.atLeast(0)
    ),
    config: Flag.String("config").pipe(
      Flag.withDescription(
        "Configuration file (default: the nearest ultrapaint.config.json, or ultrapaint.json, from the working directory up)"
      ),
      Flag.withFallbackConfig(Config.String("ULTRAPAINT_CONFIG")),
      Flag.optional
    ),
    editorPort: Flag.Int("editor-port").pipe(
      Flag.withDescription(
        "Port the editor is served on by another process on this host, such as Vite; the run file and the ready line name it instead of the server's (ultrapaint --dev gives it)"
      ),
      Flag.optional
    ),
    ephemeral: Flag.Boolean("ephemeral").pipe(
      Flag.withDescription(
        "Save nothing, even when a configuration file exists"
      ),
      Flag.withDefault(false)
    ),
    home: Flag.String("home").pipe(
      Flag.withDescription(
        "Directory that keeps settings and state across runs, wherever the command is started"
      ),
      Flag.withFallbackConfig(Config.String("ULTRAPAINT_HOME")),
      Flag.optional
    ),
    host: Flag.String("host").pipe(
      Flag.withDescription(
        "Address to listen on: 127.0.0.1 keeps the editor to this machine; the machine's address on a private network, or 0.0.0.0 for every interface, reaches it from another"
      ),
      Flag.withFallbackConfig(Config.String("ULTRAPAINT_HOST")),
      Flag.withDefault("127.0.0.1")
    ),
    linger: Flag.Boolean("linger").pipe(
      Flag.withDescription(
        "With --stop-with-stdin: once stdin closes, keep serving while an editor is connected, and stop when the last one leaves"
      ),
      Flag.withDefault(false)
    ),
    noBriefing: Flag.Boolean("no-briefing").pipe(
      Flag.withDescription(
        "Do not tell agents about the project before their first prompt"
      ),
      Flag.withDefault(false)
    ),
    noDiscovery: Flag.Boolean("no-discovery").pipe(
      Flag.withDescription(
        "Do not start agents at launch to list their models; they are listed once one has run"
      ),
      Flag.withDefault(false)
    ),
    noMcp: Flag.Boolean("no-mcp").pipe(
      Flag.withDescription("Do not offer agents the editor's own MCP server"),
      Flag.withDefault(false)
    ),
    open: Flag.Boolean("open").pipe(
      Flag.withDescription(
        "Once listening, print the editor's address and open the browser on it, as the ultrapaint command does; --no-open only prints it"
      ),
      Flag.optional
    ),
    pictureWindow: Flag.Boolean("picture-window").pipe(
      Flag.withDescription(
        "With --ready-json: ask whatever reads stdout for a window to draw pictures in while no editor is open, one line of JSON each time, instead of starting a browser (the desktop app gives it)"
      ),
      Flag.withDefault(false)
    ),
    port: Flag.Int("port").pipe(
      Flag.withDescription("Port to listen on; 0 picks a free one"),
      Flag.withFallbackConfig(Config.Int("ULTRAPAINT_PORT")),
      Flag.withDefault(4770)
    ),
    readyJson: Flag.Boolean("ready-json").pipe(
      Flag.withDescription(
        "Once listening, print one line of JSON on stdout with the URL, port, token and pid, and log to stderr; a server already running for the project prints its own line"
      ),
      Flag.withDefault(false)
    ),
    sessionDir: Flag.String("session-dir").pipe(
      Flag.withDescription(
        "Directory an unsaved session keeps its settings and state in, so they survive a restart; the caller removes it"
      ),
      Flag.withFallbackConfig(Config.String("ULTRAPAINT_SESSION_DIR")),
      Flag.optional
    ),
    stopWithStdin: Flag.Boolean("stop-with-stdin").pipe(
      Flag.withDescription(
        "Stop when stdin closes: whatever started the server takes it along when it goes, even when it cannot say so"
      ),
      Flag.withDefault(false)
    ),
    token: Flag.String("token").pipe(
      Flag.withDescription(
        "This run's id in the run file, the ready line and /api/health, kept across restarts by whoever restarts the server (ultrapaint --dev); random otherwise"
      ),
      Flag.optional
    ),
    userDir: userDirFlag,
    webDist: Flag.String("web-dist").pipe(
      Flag.withDescription("Built editor bundle to serve"),
      Flag.withFallbackConfig(Config.String("ULTRAPAINT_WEB_DIST")),
      Flag.optional
    ),
  },
  Effect.fn(function* ({
    allowedHost,
    allowedOrigin,
    config,
    editorPort,
    ephemeral,
    home,
    host,
    linger,
    noBriefing,
    noDiscovery,
    noMcp,
    open: openIn,
    pictureWindow,
    port,
    readyJson,
    sessionDir,
    stopWithStdin,
    token,
    userDir: userDirIn,
    webDist,
  }) {
    const cwd = process.cwd();
    // The password database answers when the environment has no HOME (or an empty one).
    const userHome = process.env.HOME || homedir();
    const open = Option.getOrUndefined(openIn);
    // Read on every request: a network joined since the start brings an address.
    const addresses = () => interfaceAddresses(networkInterfaces);
    const { storage, userDir } = yield* resolveStorage({
      config: Option.getOrUndefined(config),
      cwd,
      ephemeral,
      home: Option.getOrUndefined(home),
      sessionDir: Option.getOrUndefined(sessionDir),
      userDir: Option.getOrUndefined(userDirIn),
      userFolderLocation: userFolderLocationFile({
        env: process.env,
        home: userHome,
        platform: process.platform,
      }),
      userHome,
    });
    // A project's server runs once: a second start finds the first by its run file in the
    // state directory, says where it is, and leaves it be (PLAN-desktop D5). An unsaved session
    // has no state directory to find before it starts.
    const known = stateDirOf(storage);
    const running = known ? yield* liveRun(known) : Option.none();
    if (Option.isSome(running)) {
      // For people on stderr, so that stdout keeps to the ready line when one is asked for.
      yield* Console.error(
        `ultrapaint is running already for this project: ${running.value.url}`
      );
      if (readyJson) {
        // `attached`: the line is the running server's, and this process is done.
        yield* Console.log(
          JSON.stringify({ ...running.value, attached: true })
        );
      }
      if (open !== undefined) {
        // An opener that stays until its browser closes does not keep this process.
        yield* showEditor({
          addresses,
          host,
          open,
          toStderr: readyJson,
          url: running.value.url,
        }).pipe(Effect.timeout("10 seconds"), Effect.ignore);
      }
      return;
    }
    const resolved = ServerConfig.of({
      agentRuntime: yield* agentRuntime,
      allowedHosts: allowedHost,
      allowedOrigins: [
        ...allowedOrigin,
        ...(allowedOriginsFromEnv ?? "").split(",").filter((o) => o !== ""),
      ],
      briefing: !noBriefing,
      cwd,
      discovery: !noDiscovery,
      editorPort: Option.getOrUndefined(editorPort),
      host,
      keychain: KEYCHAINS[process.platform] ?? null,
      machine: {
        addresses: () => [
          ...addresses(),
          hostname(),
          // The name mDNS gives the machine on the local network.
          `${hostname()}.local`,
        ],
        arch: process.arch,
        env: Object.fromEntries(
          Object.entries(process.env).flatMap(([name, value]) =>
            value === undefined ? [] : [[name, value]]
          )
        ),
        home: userHome,
        name: hostname(),
        path: process.env.PATH ?? "",
        platform: process.platform,
        tmpdir: tmpdir(),
        uid: process.getuid?.(),
      },
      mcp: !noMcp,
      open,
      pictureWindow,
      // 0 is bound as it is: the system picks the port, and the ready line says which.
      port,
      quiet,
      readyJson,
      storage,
      token: Option.getOrElse(token, () => randomBytes(16).toString("hex")),
      userDir,
      version: VERSION,
      webDist: Option.getOrUndefined(webDist),
    });
    // Served until stopped; with --stop-with-stdin, until stdin closes, and with --linger then
    // until no editor is connected either (ADR 0003).
    const served = Effect.scoped(
      Effect.gen(function* () {
        const { ServerLive } = yield* serverCode;
        const server = yield* Layer.build(
          ServerLive.pipe(Layer.provide(Layer.succeed(ServerConfig, resolved)))
        );
        if (!stopWithStdin) {
          return yield* Effect.never;
        }
        yield* stdinClosed;
        if (linger) {
          yield* Context.get(server, EditorsConnected).noneLeft;
        }
      })
    );
    return yield* served.pipe(
      // With the ready line on stdout, stdout carries nothing else but what the app is asked for;
      // with the editor's address there, that alone.
      Effect.provideService(Logger.LogToStderr, readyJson || open !== undefined)
    );
  })
).pipe(Command.withDescription("Local backend of the Ultrapaint editor"));

/**
 * The subcommands that exit with 1 to say something is left to do. What ends them any other way, a
 * flag they do not know included, is 2: whoever reads the code takes it for no answer.
 */
const ONE_IS_AN_ANSWER: ReadonlySet<string> = new Set(["check", "pngs"]);

/** Whether one of them was asked for: a flag of every command (`--log-level`) may come before it. */
const isOneAnAnswer = process.argv
  .slice(2)
  .some((arg) => ONE_IS_AN_ANSWER.has(arg));

serve.pipe(
  Command.provide(designSkill),
  // `ultrapaint new <folder>`: a design from nothing, written before any server runs in it.
  Command.withSubcommands([
    newCommand,
    mcpCommand.pipe(Command.provide(designSkill)),
    // `ultrapaint check` and `ultrapaint login`: a build check from a terminal (ADR 0017).
    checkCommand,
    loginCommand,
    // `ultrapaint inspect <png> <x,y | id>`: the layers of a page's PNG, no server asked (ADR 0009).
    inspectCommand,
    // `ultrapaint pngs`: where the pages' PNGs are kept, and bringing them up to date (ADR 0009).
    pngsCommand,
  ]),
  Command.run({ version: VERSION }),
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain({
    teardown: (exit, onExit) =>
      Runtime.defaultTeardown(exit, (code) =>
        onExit(code === 1 && isOneAnAnswer ? 2 : code)
      ),
  })
);
