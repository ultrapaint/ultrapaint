import type { StorageInfo } from "@ultrapaint/contracts/settings";
import { Context, Effect, FileSystem, Layer, Path } from "effect";
import { ChildProcessSpawner } from "effect/process";
import { makeWriteAtomic } from "../atomic-write.ts";
import { ServerConfig, type StorageTarget } from "../config.ts";
import { STATE_DIR_NAME } from "../storage-resolve.ts";
import { runGit } from "./git.ts";

/** Where in the state directory the pages' PNGs kept on this computer are (ADR 0009). */
export const PAGE_PNGS_DIR = "page-pngs";

/** Where in the state directory the pictures sent with chats' prompts are (ADR 0019). */
export const SENT_PICTURES_DIR = "sent-pictures";

/** What moves with the state when an unsaved session is saved: directories, and the run file. */
const STATE_SUBDIRS = [
  "threads",
  "chat",
  "thumbnails",
  "imports",
  PAGE_PNGS_DIR,
  SENT_PICTURES_DIR,
  "design-system-setup",
  "design-system-sync",
  "store",
  // The server's run file (PLAN-desktop D5): a second start finds it where the state now is.
  "run.json",
] as const;

/**
 * Where the server keeps its state. The target is decided at startup, but an unsaved session
 * can be saved while it runs, so everything that touches the state directory asks for it at
 * the moment of use instead of remembering it.
 */
export class Storage extends Context.Service<
  Storage,
  {
    readonly info: Effect.Effect<StorageInfo>;
    /**
     * Turns an unsaved session into one saved at `configPath`: from here on the state lives
     * next to that file, and what the session collected so far is moved there.
     */
    readonly promote: (configPath: string) => Effect.Effect<void>;
    /** The configuration file of a saved session took another name in the same directory. */
    readonly rename: (configPath: string) => Effect.Effect<void>;
    /** Directory for threads, checkpoints and caches. It exists. */
    readonly stateDir: Effect.Effect<string>;
    readonly target: Effect.Effect<StorageTarget>;
  }
>()("ultrapaint/server/Storage") {
  static readonly layer = Layer.effect(
    Storage,
    Effect.gen(function* () {
      const config = yield* ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const writeAtomic = makeWriteAtomic(fs, path);

      /** A state directory inside a repository must never end up in a commit. */
      const prepare = Effect.fnUntraced(function* (
        dir: string,
        ignore: boolean
      ) {
        yield* fs.makeDirectory(dir, { recursive: true });
        const file = path.join(dir, ".gitignore");
        if (ignore && !(yield* fs.exists(file))) {
          yield* writeAtomic(file, "*\n");
        }
      }, Effect.orDie);

      let target = config.storage;
      let stateDir: string;
      if (target.mode === "managed") {
        stateDir = target.home;
        yield* prepare(stateDir, false);
      } else if (target.mode === "file") {
        ({ stateDir } = target);
        yield* prepare(stateDir, true);
      } else if (target.sessionDir) {
        // Lent by the command, which removes it: a restart of the server finds it as it was.
        stateDir = target.sessionDir;
        yield* prepare(stateDir, false);
      } else {
        // Scoped to the layer: the directory goes away when the server shuts down.
        stateDir = yield* Effect.orDie(
          fs.makeTempDirectoryScoped({ prefix: "ultrapaint-" })
        );
      }

      const gitRoot = runGit(config.cwd, ["rev-parse", "--show-toplevel"]).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
        Effect.map((r) => (r.exitCode === 0 ? r.stdout.trim() : "")),
        // Not inside a repository, or no git.
        Effect.orElseSucceed(() => "")
      );
      // The repository around the working directory, or the working directory itself: a folder
      // needs no git to be designed in.
      const cwdRepo =
        target.mode === "ephemeral"
          ? (yield* gitRoot) || config.cwd
          : undefined;

      const info = Effect.sync((): StorageInfo => {
        if (target.mode === "file") {
          return {
            configPath: target.configPath,
            defaultRepoPath: path.dirname(target.configPath),
            mode: "file",
          };
        }
        if (target.mode === "managed") {
          return {
            configPath: path.join(target.home, "settings.json"),
            mode: "managed",
          };
        }
        return {
          defaultRepoPath: cwdRepo,
          mode: "ephemeral",
          ...(target.saveOnChange ? { saveOnChange: true } : {}),
          ...(target.sessionDir ? { session: true } : {}),
        };
      });

      const promote = Effect.fn("Storage.promote")(function* (
        configPath: string
      ) {
        const from = stateDir;
        const next = path.join(path.dirname(configPath), STATE_DIR_NAME);
        yield* prepare(next, true);
        // Switch first: every write from here on lands in the new directory and carries the
        // whole file, so whatever is already there when the copy arrives is the newer version.
        target = { configPath, mode: "file", stateDir: next };
        stateDir = next;
        for (const sub of STATE_SUBDIRS) {
          const source = path.join(from, sub);
          if (yield* Effect.orElseSucceed(fs.exists(source), () => false)) {
            yield* fs
              .copy(source, path.join(next, sub), { overwrite: false })
              // The session keeps working from memory; only its history would be missing.
              .pipe(Effect.ignore({ log: true }));
          }
        }
      });

      const rename = (configPath: string) =>
        Effect.sync(() => {
          if (target.mode === "file") {
            target = { ...target, configPath };
          }
        });

      return Storage.of({
        info,
        promote,
        rename,
        stateDir: Effect.sync(() => stateDir),
        target: Effect.sync(() => target),
      });
    })
  );
}
