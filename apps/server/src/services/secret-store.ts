/**
 * The person's secrets (ADR 0028): the keys MCP servers and other sources sign in with. A settings
 * file or a layer holds only where a secret is (a secret reference); the secret is in the system's
 * keychain, in a variable the editor was started with, or printed by a command each time, and with
 * no keychain in a file only the person can read, which Settings says is not encrypted. A
 * reference that cannot be resolved fails, and nothing else is tried in its place.
 */
import { createHash } from "node:crypto";
import type { KeyKeeping, SecretRef } from "@ultrapaint/contracts/sources";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Schema,
} from "effect";
import { ChildProcessSpawner } from "effect/process";
import { AppLog, bareSecret } from "../app-log.ts";
import { makeWriteAtomic } from "../atomic-write.ts";
import { type KeychainTool, ServerConfig } from "../config.ts";
import { runCommand } from "../process.ts";

/** Why a secret could not be read, kept or forgotten: said on the source's row and in the log. */
export class SecretFailure extends Schema.TaggedError<SecretFailure>()(
  "SecretFailure",
  { message: Schema.String }
) {}

/** The place `store` secrets are kept in, by id. */
export interface Keeper {
  /** The secret kept under `id`, or none; a place that cannot answer fails. */
  readonly get: (
    id: string
  ) => Effect.Effect<Option.Option<string>, SecretFailure>;
  readonly keeping: KeyKeeping;
  readonly put: (
    id: string,
    value: string
  ) => Effect.Effect<void, SecretFailure>;
  readonly remove: (id: string) => Effect.Effect<void, SecretFailure>;
}

/** How many of a secret's last characters the editor is shown, and from what length on. */
const HINT_LENGTH = 4;
const HINTED_FROM = 12;

/** The service a secret is kept under in the keychain; its id is the account. */
const KEYCHAIN_SERVICE = "ultrapaint";

/** How long a keychain tool or a secret's command may take. */
const TOOL_TIMEOUT = "15 seconds";

const TRAILING_NEWLINE_RE = /\r?\n$/;

/** What no key and no id may hold: a keychain tool's input is read a line at a time. */
const LINE_BREAK_RE = /[\r\n\0]/;

const failure = (message: string) => new SecretFailure({ message });

/** The first line a tool wrote on its error output, or `fallback` where it wrote none. */
const firstLine = (stderr: string, fallback: string) =>
  stderr.trim().split("\n")[0] || fallback;

/**
 * A file per secret in `dir`, the folder 0700 and each file 0600, written through a temporary
 * file. Not encrypted: a key kept beside it would protect nothing, as `~/.ssh` and `~/.aws` keep
 * theirs. Each file is named by its id's hash, so an id never names a path.
 */
const fileKeeper = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  dir: string
): Keeper => {
  const writeAtomic = makeWriteAtomic(fs, path);
  const fileOf = (id: string) =>
    path.join(dir, createHash("sha256").update(id).digest("hex"));
  const unkept = (what: string) => (error: { readonly message: string }) =>
    failure(`${what}: ${error.message}`);
  return {
    get: (id) =>
      Effect.gen(function* () {
        const file = fileOf(id);
        if (!(yield* fs.exists(file))) {
          return Option.none();
        }
        return Option.some(yield* fs.readFileString(file));
      }).pipe(Effect.mapError(unkept("the key kept could not be read"))),
    keeping: "file",
    put: (id, value) =>
      Effect.gen(function* () {
        yield* fs.makeDirectory(dir, { mode: 0o700, recursive: true });
        // A folder made before, by hand or by an older copy, is narrowed too.
        yield* fs.chmod(dir, 0o700);
        yield* writeAtomic(fileOf(id), value, { mode: 0o600 });
      }).pipe(Effect.mapError(unkept("the key could not be kept"))),
    remove: (id) =>
      fs
        .remove(fileOf(id), { force: true })
        .pipe(Effect.mapError(unkept("the key could not be forgotten"))),
  };
};

/** What a keychain tool answered. */
interface Answer {
  readonly exitCode: number;
  readonly stderr: string;
  readonly stdout: string;
}

/** A keychain tool's command for each thing the keeper does, and how it says a key is not there. */
interface KeychainCommands {
  readonly answers: (answer: Answer) => boolean;
  readonly get: (id: string) => readonly string[];
  /** Whether a put the tool exited from was done: `security -i` exits 0 whatever its lines did. */
  readonly kept: (answer: Answer) => boolean;
  /** The tool's answer when it has no such key, as against one it could not look in. */
  readonly missing: (answer: Answer) => boolean;
  /** A command whose answer says whether the keychain is there to keep keys in. */
  readonly probe: readonly string[];
  /** The command, and what it is given on its standard input. */
  readonly put: (
    id: string,
    value: string
  ) => { readonly args: readonly string[]; readonly input: string };
  readonly remove: (id: string) => readonly string[];
}

/** A word of `security -i`'s own command line, in double quotes; it holds no line break. */
const quoted = (word: string) =>
  `"${word.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

/** `security`'s exit code for an item not in the keychain (`errSecItemNotFound`). */
const SECURITY_NOT_FOUND = 44;

/**
 * macOS's `security`: the login keychain. A secret is written through its interactive mode, on
 * its standard input, so it is never in a command's arguments, which any process may list.
 */
const SECURITY: KeychainCommands = {
  answers: ({ exitCode, stdout }) => exitCode === 0 && stdout.trim() !== "",
  get: (id) => [
    "find-generic-password",
    "-s",
    KEYCHAIN_SERVICE,
    "-a",
    id,
    "-w",
  ],
  kept: ({ exitCode, stderr }) => exitCode === 0 && stderr.trim() === "",
  missing: ({ exitCode }) => exitCode === SECURITY_NOT_FOUND,
  probe: ["default-keychain"],
  put: (id, value) => ({
    args: ["-i"],
    input: `add-generic-password -U -s ${KEYCHAIN_SERVICE} -a ${quoted(id)} -w ${quoted(value)}\n`,
  }),
  remove: (id) => ["delete-generic-password", "-s", KEYCHAIN_SERVICE, "-a", id],
};

/**
 * libsecret's `secret-tool`: the Secret Service (GNOME Keyring, KWallet). It reads a secret from
 * its input. A lookup that finds nothing exits 1 and says nothing; one that cannot reach the
 * service says why.
 */
export const SECRET_TOOL: KeychainCommands = {
  answers: (answer) => answer.exitCode === 0 || SECRET_TOOL.missing(answer),
  get: (id) => ["lookup", "service", KEYCHAIN_SERVICE, "account", id],
  kept: ({ exitCode }) => exitCode === 0,
  missing: ({ exitCode, stderr }) => exitCode === 1 && stderr.trim() === "",
  probe: ["lookup", "service", KEYCHAIN_SERVICE, "account", "probe"],
  put: (id, value) => ({
    args: [
      "store",
      `--label=Ultrapaint ${id}`,
      "service",
      KEYCHAIN_SERVICE,
      "account",
      id,
    ],
    input: value,
  }),
  remove: (id) => ["clear", "service", KEYCHAIN_SERVICE, "account", id],
};

const TOOLS: Record<KeychainTool, KeychainCommands> = {
  "secret-tool": SECRET_TOOL,
  security: SECURITY,
};

/** A runner of `tool` in `cwd`: one that cannot be started, or takes too long, fails. */
const toolRunner = (tool: string, cwd: string) =>
  Effect.map(
    ChildProcessSpawner.ChildProcessSpawner,
    (spawner) => (args: readonly string[], input?: string) =>
      runCommand(tool, args, {
        cwd,
        ...(input === undefined ? {} : { input }),
        timeout: TOOL_TIMEOUT,
      }).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
        Effect.mapError((error) =>
          failure(`the keychain could not be reached: ${error.message}`)
        )
      )
  );

/**
 * The system's keychain, through its own tool. A secret not there is none (`get` succeeds with
 * nothing); a tool that cannot look, or answers anything else, is a failure.
 */
export const keychainKeeper = (
  tool: string,
  commands: KeychainCommands,
  cwd: string
) =>
  Effect.map(toolRunner(tool, cwd), (run): Keeper => {
    const unanswered = (what: string, answer: Answer) =>
      failure(
        `${what}: ${firstLine(answer.stderr, `exit ${answer.exitCode}`)}`
      );
    return {
      get: (id) =>
        Effect.flatMap(run(commands.get(id)), (answer) => {
          if (answer.exitCode === 0) {
            return Effect.succeedSome(
              answer.stdout.replace(TRAILING_NEWLINE_RE, "")
            );
          }
          return commands.missing(answer)
            ? Effect.succeedNone
            : Effect.fail(unanswered("the keychain could not look", answer));
        }),
      keeping: "keychain",
      put: (id, value) => {
        const { args, input } = commands.put(id, value);
        return Effect.flatMap(run(args, input), (answer) =>
          commands.kept(answer)
            ? Effect.void
            : Effect.fail(
                unanswered("the keychain did not keep the key", answer)
              )
        );
      },
      remove: (id) =>
        Effect.flatMap(run(commands.remove(id)), (answer) =>
          // Forgetting one that is not there is done already.
          answer.exitCode === 0 || commands.missing(answer)
            ? Effect.void
            : Effect.fail(
                unanswered("the keychain did not forget the key", answer)
              )
        ),
    };
  });

/** Whether the keychain answers: it is there, unlocked or able to ask, and on a session bus. */
const answers = (tool: string, commands: KeychainCommands, cwd: string) =>
  Effect.flatMap(toolRunner(tool, cwd), (run) => run(commands.probe)).pipe(
    Effect.map(commands.answers),
    // A tool that is not installed, or does not answer in time, is no keychain: keys go to files.
    Effect.catchTag("SecretFailure", () => Effect.succeed(false))
  );

/** The last characters of a secret's token, when it is long enough to show them without giving it away. */
export const hintOf = (secret: string): string | undefined => {
  const token = bareSecret(secret);
  return token.length >= HINTED_FROM ? token.slice(-HINT_LENGTH) : undefined;
};

export class SecretStore extends Context.Service<
  SecretStore,
  {
    /** Where secrets given to the store are kept: the keychain, or a file Settings says is not encrypted. */
    readonly keeping: KeyKeeping;
    /**
     * What the editor is shown of a kept secret: whether there is one, and its token's last
     * characters when it is long enough.
     */
    readonly told: (
      id: string
    ) => Effect.Effect<{ readonly hint?: string; readonly set: boolean }>;
    /** Keeps a key, one line long. The log never shows it from then on. */
    readonly put: (
      id: string,
      value: string
    ) => Effect.Effect<void, SecretFailure>;
    readonly remove: (id: string) => Effect.Effect<void, SecretFailure>;
    /**
     * The secret a reference names, wherever it is. The log never shows it from then on. One that
     * cannot be read fails, with why.
     */
    readonly resolve: (ref: SecretRef) => Effect.Effect<string, SecretFailure>;
  }
>()("ultrapaint/server/SecretStore") {
  /**
   * The store over a keeper. A variable is read from the environment the editor was started in,
   * and a command runs in that environment alone, from the person's home.
   */
  static readonly make = (keeper: Keeper) =>
    Effect.gen(function* () {
      const { machine } = yield* ServerConfig;
      const log = yield* AppLog;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

      const printed = Effect.fnUntraced(function* (command: readonly string[]) {
        const [tool, ...args] = command;
        const shown = command.join(" ");
        if (tool === undefined) {
          return yield* failure("no command is given for it");
        }
        const { exitCode, stderr, stdout } = yield* runCommand(tool, args, {
          cwd: machine.home,
          env: { ...machine.env, PATH: machine.path },
          extendEnv: false,
          timeout: TOOL_TIMEOUT,
        }).pipe(
          Effect.provideService(
            ChildProcessSpawner.ChildProcessSpawner,
            spawner
          ),
          Effect.mapError((error) =>
            failure(`${shown} could not run: ${error.message}`)
          )
        );
        if (exitCode !== 0) {
          return yield* failure(
            `${shown} failed: ${firstLine(stderr, `exit ${exitCode}`)}`
          );
        }
        const value = stdout.trim();
        if (value === "") {
          return yield* failure(`${shown} printed nothing`);
        }
        return value;
      });

      const read = (ref: SecretRef): Effect.Effect<string, SecretFailure> => {
        switch (ref.from) {
          case "store":
            return Effect.flatMap(keeper.get(ref.id), (kept) =>
              Option.match(kept, {
                onNone: () =>
                  Effect.fail(failure("no key of yours is kept for it")),
                onSome: Effect.succeed,
              })
            );
          case "env": {
            const value = machine.env[ref.name];
            return value
              ? Effect.succeed(value)
              : Effect.fail(failure(`${ref.name} is not set`));
          }
          case "command":
            return printed(ref.command);
          default:
            return Effect.fail(failure("unknown kind of secret"));
        }
      };

      return SecretStore.of({
        keeping: keeper.keeping,
        put: Effect.fn("SecretStore.put")(function* (id, value) {
          if (LINE_BREAK_RE.test(id) || LINE_BREAK_RE.test(value)) {
            return yield* failure("A key is one line");
          }
          yield* log.conceal(value);
          yield* keeper.put(id, value);
        }),
        remove: Effect.fn("SecretStore.remove")(function* (id) {
          yield* keeper.remove(id);
        }),
        resolve: Effect.fn("SecretStore.resolve")(function* (ref) {
          const secret = yield* read(ref);
          yield* log.conceal(secret);
          return secret;
        }),
        told: Effect.fn("SecretStore.told")(function* (id) {
          const kept = yield* keeper.get(id).pipe(
            // A keychain that does not answer now has nothing to show: the row asks for the key,
            // and the log says why.
            Effect.catchTag("SecretFailure", (error) =>
              Effect.as(
                log.log(
                  "server",
                  "warn",
                  `a key could not be read: ${error.message}`
                ),
                Option.none<string>()
              )
            )
          );
          if (Option.isNone(kept)) {
            return { set: false };
          }
          const hint = hintOf(kept.value);
          return hint === undefined ? { set: true } : { hint, set: true };
        }),
      });
    });

  /**
   * The keychain where the system has one that answers (`ServerConfig.keychain`), else files in
   * the person's folder (`secrets/`). Chosen once, at start.
   */
  static readonly layer = Layer.effect(
    SecretStore,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { keychain, machine, userDir } = yield* ServerConfig;
      const commands = keychain === null ? undefined : TOOLS[keychain];
      const keeper =
        keychain !== null &&
        commands !== undefined &&
        (yield* answers(keychain, commands, machine.home))
          ? yield* keychainKeeper(keychain, commands, machine.home)
          : fileKeeper(fs, path, path.join(userDir, "secrets"));
      return yield* SecretStore.make(keeper);
    })
  );
}
