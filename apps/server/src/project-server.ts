/**
 * What a command that asks the project's server shares with the others (`ultrapaint check`,
 * `ultrapaint pngs`): finding that server, and how it ends.
 */
import { Console, Effect, Option, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { relayProgram } from "./relay-program.ts";

/** The command could not ask the project's server, or got no answer. */
export class ServerUnanswered extends Schema.TaggedError<ServerUnanswered>()(
  "ServerUnanswered",
  { message: Schema.String }
) {}

/** The relay's one line on where a project's server is, or why there is none (`locate`). */
const Located = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({ token: Schema.String, url: Schema.String }),
    Schema.Struct({ error: Schema.String }),
  ])
);
const decodeLocated = Schema.decodeUnknownOption(Located);

/** The options of a command that are the relay's too: how a server is started, and for whom. */
export const relayOptions = (input: {
  readonly serve: Option.Option<string>;
  readonly userDir: Option.Option<string>;
}): readonly string[] => [
  ...Option.match(input.serve, {
    onNone: () => [],
    onSome: (serve) => ["--serve", serve],
  }),
  ...Option.match(input.userDir, {
    onNone: () => [],
    onSome: (dir) => ["--user-dir", dir],
  }),
];

/**
 * Where the server of a folder's project is, for as long as the scope is open: the relay finds it,
 * or starts one, with `env` added to its environment, and holds it, as it does for an agent
 * (ADR 0003).
 */
export const locate = Effect.fnUntraced(function* (
  dir: string,
  given: readonly string[],
  env: Readonly<Record<string, string>> = {}
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const relay = relayProgram();
  if ("missing" in relay) {
    return yield* new ServerUnanswered({ message: relay.missing });
  }
  const child = yield* spawner.spawn(
    ChildProcess.make(
      relay.program,
      ["--facts", relay.facts, "locate", dir, ...given],
      // Its stdin stays open: at its end the relay lets go of the server it started.
      { env, extendEnv: true, stderr: "inherit", stdin: "pipe" }
    )
  );
  const line = yield* child.stdout.pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.runHead
  );
  const located = Option.flatMap(line, decodeLocated);
  if (Option.isNone(located)) {
    return yield* new ServerUnanswered({
      message: "The project's server could not be found.",
    });
  }
  if ("error" in located.value) {
    return yield* new ServerUnanswered({ message: located.value.error });
  }
  return located.value;
});

/** Says why the command stopped, and exits with 2. */
export const stop = (message: string) =>
  Effect.andThen(
    Console.error(`[ultrapaint] ${message}`),
    Effect.sync(() => {
      process.exitCode = 2;
    })
  );

/**
 * Ends the process with the exit code set, once its output is written. A server started for the
 * command holds this process open through its pipes; ending the process closes them, and that
 * server stops unless an editor is connected, or a run of `ultrapaint pngs` is under way.
 */
export const end = Effect.andThen(
  Effect.callback<void>((resume) => {
    process.stdout.write("", () => resume(Effect.void));
  }),
  Effect.sync(() => process.exit())
);
