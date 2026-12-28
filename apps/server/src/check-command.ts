/**
 * `ultrapaint check` and `ultrapaint login` (ADR 0017): a build check from a terminal or a CI
 * job, and the session it reads a build behind a login with.
 *
 * `check` asks the project's server, the running one or one it starts as `ultrapaint mcp` does,
 * for `handoff`'s check, prints its report, keeps its pictures in files and exits 1 on any
 * difference, 0 on none, 2 when the check could not be made. `login` opens a browser window on the
 * build for the person to sign in, and keeps the session in the project's state directory, where
 * every later check reads the build with it.
 */
import { homedir } from "node:os";
import { projectOfLink } from "@ultrapaint/shared/node-ref";
import {
  Console,
  Effect,
  FileSystem,
  Logger,
  Option,
  Path,
  Predicate,
  Schema,
  Stream,
} from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { serveFlag } from "./mcp-command.ts";
import { relayProgram } from "./relay-program.ts";
import { SESSION_PROFILE } from "./services/build-browser.ts";
import { MCP_TOKEN_HEADER } from "./services/mcp/access.ts";
import { NO_DIFFERENCES } from "./services/mcp/no-differences.ts";
import {
  installedBrowsers,
  NO_KEYRING_ARGS,
} from "./services/picture-browser.ts";
import { projectAt, userDirFlag } from "./storage-resolve.ts";

/** The revision the command speaks: the stateless one, with no session to open. */
const PROTOCOL = "2026-07-28";

/** What a check answered, as the command reads it. */
export interface CheckAnswer {
  /** 0: the build matches its design; 1: it differs; 2: the check could not be made. */
  readonly exit: 0 | 1 | 2;
  readonly pictures: readonly Uint8Array[];
  /** The report, as the server wrote it. */
  readonly text: string;
}

const Answer = Schema.Struct({
  error: Schema.optional(Schema.Struct({ message: Schema.String })),
  result: Schema.optional(
    Schema.Struct({
      content: Schema.Array(
        Schema.Struct({
          data: Schema.optional(Schema.String),
          text: Schema.optional(Schema.String),
          type: Schema.String,
        })
      ),
      isError: Schema.optional(Schema.Boolean),
    })
  ),
});
const decodeAnswer = Schema.decodeUnknownOption(Answer);

/**
 * A JSON-RPC answer to the check, read: its report, its pictures, and the exit code. A report
 * says whether the build matches on its first line (`No differences` or `N differences`).
 */
export const checkAnswerOf = (json: unknown): CheckAnswer => {
  const answer = decodeAnswer(json);
  if (Option.isNone(answer)) {
    return {
      exit: 2,
      pictures: [],
      text: "Ultrapaint answered something that is no check.",
    };
  }
  const { error, result } = answer.value;
  if (error !== undefined || result === undefined) {
    return {
      exit: 2,
      pictures: [],
      text: error?.message ?? "Ultrapaint gave no answer.",
    };
  }
  const text = result.content
    .flatMap((part) => (part.type === "text" && part.text ? [part.text] : []))
    .join("\n");
  const pictures = result.content.flatMap((part) =>
    part.type === "image" && part.data
      ? [new Uint8Array(Buffer.from(part.data, "base64"))]
      : []
  );
  if (result.isError === true) {
    return { exit: 2, pictures: [], text };
  }
  return {
    exit: text.startsWith(NO_DIFFERENCES) ? 0 : 1,
    pictures,
    text,
  };
};

/** The relay's one line on where a project's server is, or why there is none (`locate`). */
const Located = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({ token: Schema.String, url: Schema.String }),
    Schema.Struct({ error: Schema.String }),
  ])
);
const decodeLocated = Schema.decodeUnknownOption(Located);

/**
 * Where the server of a folder's project is, for as long as the scope is open: the relay finds it,
 * or starts one and holds it, as it does for an agent (ADR 0003).
 */
const locate = Effect.fnUntraced(function* (
  dir: string,
  given: readonly string[]
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const relay = relayProgram();
  if ("missing" in relay) {
    return yield* new CheckUnanswered({ message: relay.missing });
  }
  const child = yield* spawner.spawn(
    ChildProcess.make(
      relay.program,
      ["--facts", relay.facts, "locate", dir, ...given],
      // Its stdin stays open: at its end the relay lets go of the server it started.
      { extendEnv: true, stderr: "inherit", stdin: "pipe" }
    )
  );
  const line = yield* child.stdout.pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.runHead
  );
  const located = Option.flatMap(line, decodeLocated);
  if (Option.isNone(located)) {
    return yield* new CheckUnanswered({
      message: "The project's server could not be found.",
    });
  }
  if ("error" in located.value) {
    return yield* new CheckUnanswered({ message: located.value.error });
  }
  return located.value;
});

/** Says why the command stopped, and exits with 2. */
const stop = (message: string) =>
  Effect.andThen(
    Console.error(`[ultrapaint] ${message}`),
    Effect.sync(() => {
      process.exitCode = 2;
    })
  );

/**
 * Ends the process with the exit code set, once its output is written. A server started for the
 * check holds this process open through its pipes; ending the process closes them, and that
 * server stops unless an editor is connected.
 */
const end = Effect.andThen(
  Effect.callback<void>((resume) => {
    process.stdout.write("", () => resume(Effect.void));
  }),
  Effect.sync(() => process.exit())
);

const NO_PROJECT =
  "No Ultrapaint project here: run it in the project's folder, or give an editor link (Copy link) to one of its pages.";

export const checkCommand = Command.make(
  "check",
  {
    link: Argument.String("link").pipe(
      Argument.withDescription(
        "The page: an editor link (Copy link), its URL in the design (/orders) or its file"
      )
    ),
    serve: serveFlag,
    theme: Flag.String("theme").pipe(
      Flag.withDescription(
        "One of the page's themes to check (default: each its frame and views are drawn in)"
      ),
      Flag.optional
    ),
    url: Flag.String("url").pipe(
      Flag.withDescription(
        "Where the build runs (http://localhost:5173/orders), or a PNG file of it, which compares pictures only"
      )
    ),
    userDir: userDirFlag,
    width: Flag.Int("width").pipe(
      Flag.withDescription(
        "One of the page's widths to check (default: its frame's and each of its views')"
      ),
      Flag.optional
    ),
  },
  Effect.fn(
    function* (input) {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const project = yield* projectAt(
        projectOfLink(input.link) ?? process.cwd()
      );
      if (Option.isNone(project)) {
        return yield* stop(NO_PROJECT);
      }
      const target = yield* locate(project.value.dir, [
        ...Option.match(input.serve, {
          onNone: () => [],
          onSome: (serve) => ["--serve", serve],
        }),
        ...Option.match(input.userDir, {
          onNone: () => [],
          onSome: (dir) => ["--user-dir", dir],
        }),
      ]);
      const params = {
        _meta: {
          "io.modelcontextprotocol/clientCapabilities": {},
          "io.modelcontextprotocol/clientInfo": {
            name: "ultrapaint check",
            version: "1",
          },
          "io.modelcontextprotocol/protocolVersion": PROTOCOL,
        },
        arguments: {
          action: "check",
          target: input.link,
          url: input.url,
          ...Option.match(input.width, {
            onNone: () => ({}),
            onSome: (width) => ({ width }),
          }),
          ...Option.match(input.theme, {
            onNone: () => ({}),
            onSome: (theme) => ({ theme }),
          }),
        },
        name: "handoff",
      };
      const json = yield* Effect.tryPromise({
        catch: (error) =>
          new CheckUnanswered({
            message: `Ultrapaint did not answer at ${target.url}: ${Predicate.isError(error) ? error.message : String(error)}`,
          }),
        try: async (signal) => {
          const response = await fetch(target.url, {
            body: JSON.stringify({
              id: 1,
              jsonrpc: "2.0",
              method: "tools/call",
              params,
            }),
            headers: {
              accept: "application/json, text/event-stream",
              "content-type": "application/json",
              "mcp-method": "tools/call",
              "mcp-name": "handoff",
              "mcp-protocol-version": PROTOCOL,
              [MCP_TOKEN_HEADER]: target.token,
            },
            method: "POST",
            signal,
          });
          return (await response.json()) as unknown;
        },
      });
      const answer = checkAnswerOf(json);
      yield* Console.log(answer.text);
      if (answer.pictures.length > 0) {
        const folder = yield* fs.makeTempDirectory({
          prefix: "ultrapaint-check-",
        });
        const files = yield* Effect.forEach(answer.pictures, (png, i) => {
          const file = path.join(folder, `check-${i + 1}.png`);
          return Effect.as(fs.writeFile(file, png), file);
        });
        yield* Console.log(
          `Picture${files.length === 1 ? "" : "s"}: ${files.join(", ")}`
        );
      }
      process.exitCode = answer.exit;
    },
    Effect.catchTags({
      CheckUnanswered: (error) => stop(error.message),
      PlatformError: (error) => stop(error.message),
    }),
    Effect.scoped,
    // Stdout is the report's: the logs go to stderr.
    Effect.provideService(Logger.LogToStderr, true),
    Effect.andThen(end)
  )
).pipe(
  Command.withDescription(
    "Check a running build against its page's design: print every difference by the design's layer, and exit 1 on any (ADR 0017)"
  )
);

/** The check could not be asked of the project's server. */
class CheckUnanswered extends Schema.TaggedError<CheckUnanswered>()(
  "CheckUnanswered",
  { message: Schema.String }
) {}

export const loginCommand = Command.make(
  "login",
  {
    url: Argument.String("url").pipe(
      Argument.withDescription("Where the build asks you to sign in")
    ),
    userDir: userDirFlag,
  },
  Effect.fn(
    function* (input) {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const project = yield* projectAt(process.cwd());
      if (Option.isNone(project)) {
        return yield* stop(NO_PROJECT);
      }
      const candidates = installedBrowsers(
        { arch: process.arch, platform: process.platform },
        {
          env: Object.fromEntries(
            Object.entries(process.env).flatMap(([name, value]) =>
              value === undefined ? [] : [[name, value]]
            )
          ),
          home: process.env.HOME || homedir(),
          path: process.env.PATH ?? "",
        }
      );
      // A place that cannot be read holds no browser to use: the next is tried.
      const browser = yield* Effect.findFirst(candidates, (file) =>
        Effect.orElseSucceed(fs.exists(file), () => false)
      );
      if (Option.isNone(browser)) {
        return yield* stop(
          "Signing in needs Chrome, Chromium or Edge installed: install one and run this again."
        );
      }
      const profile = path.join(project.value.stateDir, SESSION_PROFILE);
      yield* fs.makeDirectory(profile, { recursive: true });
      yield* Console.error(
        `[ultrapaint] Sign in to ${input.url} in the window that opens, then close it.`
      );
      // The window is the person's: it runs until they close it.
      const exit = yield* spawner
        .spawn(
          ChildProcess.make(
            browser.value,
            [
              ...NO_KEYRING_ARGS,
              "--no-first-run",
              "--no-default-browser-check",
              `--user-data-dir=${profile}`,
              input.url,
            ],
            { stderr: "ignore", stdin: "ignore", stdout: "ignore" }
          )
        )
        .pipe(
          Effect.flatMap((handle) => handle.exitCode),
          Effect.scoped
        );
      yield* Console.error(
        exit === 0
          ? `[ultrapaint] Session kept in ${profile}: the project's checks read the build signed in. Delete the folder to sign out.`
          : `[ultrapaint] The browser stopped with ${exit}; whatever session it kept is in ${profile}.`
      );
    },
    Effect.catchTag("PlatformError", (error) => stop(error.message))
  )
).pipe(
  Command.withDescription(
    "Sign in to a build in a browser window, and keep the session for the project's checks (ADR 0017)"
  )
);
