/**
 * What changed in the designs, whoever changed it: the edit journal's writes (an edit, an undo, an
 * action), and everyone else's (an agent, a checkout, another editor), which one recursive watch
 * of the designs directory sees. Each file is classified once, by what it is (a page, a canvas, a
 * component, the design system's files, a skill, the link to the code, a canvas's comments), and a
 * change is told once per content: the watcher's echo of a write the journal told of is no change.
 * Modules subscribe to the kinds they own; the editors' `file.changed` is told of every change too.
 *
 * A change is told with who it was written for, as far as the server knows (`Writer`): a thread's
 * agent, the editor's user, or nobody known, which is what the watcher sees. What a thread's turn
 * changed is told apart from what others changed meanwhile by it (`turn-witness.ts`).
 *
 * Two adapters: the live one watches the directory, the in-memory one only hears what it is told
 * (`report`), so a test tells it of a file written by hand instead of waiting for a watcher.
 */
import {
  COMPONENT_EXTENSION,
  COMPONENTS_DIR,
} from "@ultrapaint/contracts/component-names";
import {
  DESIGN_NOTES_FILE,
  DESIGN_SYSTEM_FILE,
} from "@ultrapaint/contracts/design-system";
import { IMPLEMENTATION_FILE } from "@ultrapaint/contracts/implementation";
import {
  PATTERN_EXTENSION,
  PATTERNS_DIR,
} from "@ultrapaint/contracts/patterns";
import { VARIATIONS_EXTENSION } from "@ultrapaint/contracts/variations";
import { isPageFile } from "@ultrapaint/design-document/tree";
import { CANVAS_FILE, CANVASES_FILE } from "@ultrapaint/shared/canvas";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  PubSub,
  Schedule,
  type Scope,
  Stream,
} from "effect";
import { EventBus } from "../events.ts";
import { makeWalk } from "../fs-walk.ts";
import { hashContent, toPosix } from "../hash.ts";
import { COMMENTS_FILE } from "./comments-file.ts";
import { DESIGN_TOKENS_FILE } from "./dtcg.ts";
import { IGNORED_DIRS } from "./pages-layout.ts";
import { ProjectPaths } from "./project-paths.ts";

/** What a file of the designs can be, as the modules that own each kind know it. */
export const DESIGN_KINDS = [
  "canvas",
  "canvases",
  "comments",
  "component",
  "designSystem",
  "implementation",
  "notes",
  "page",
  "pattern",
  "tokens",
  "variations",
] as const;

/** What a file of the designs is. */
type DesignKind = (typeof DESIGN_KINDS)[number];

/**
 * A file of the designs changed: its repository-relative path, its content's hash ("" gone), and
 * who it was written for.
 */
export interface DesignChange {
  readonly by: Writer;
  readonly file: string;
  readonly hash: string;
  readonly kind: DesignKind;
}

/** Who a file was written for, as far as the server knows. */
export type Writer =
  /** A thread's agent, through the editor: a file it asked the editor to write, an MCP tool. */
  | { readonly _tag: "Thread"; readonly threadId: string }
  /** The editor's user, or an agent from outside the editor, through the editor's requests. */
  | { readonly _tag: "Editor" }
  /** Nobody known: what the watcher saw (an agent's shell, a checkout), a file written by hand. */
  | { readonly _tag: "Unknown" };

/** A file the server was told changed, any file, and who it was written for. */
export interface FileWrite {
  readonly by: Writer;
  readonly file: string;
}

const UNKNOWN: Writer = { _tag: "Unknown" };

const SEGMENT_RE = /[\\/]/;

/** How often a designs directory not made yet is looked for. */
const DESIGNS_LOOKED_FOR_EVERY = "1 second";

/** What a file inside the designs directory is, by its path there; null when it is none of them. */
export const kindOf = (rel: string): DesignKind | null => {
  const segments = toPosix(rel).split("/");
  if (segments.some((s) => IGNORED_DIRS.has(s))) {
    return null;
  }
  const name = segments.at(-1) ?? "";
  const atRoot = segments.length === 1;
  const inDir = (dir: string) => segments.length === 2 && segments[0] === dir;
  if (isPageFile(name)) {
    return "page";
  }
  if (name.endsWith(VARIATIONS_EXTENSION)) {
    return "variations";
  }
  if (name === CANVAS_FILE) {
    return "canvas";
  }
  if (name === COMMENTS_FILE) {
    return "comments";
  }
  if (inDir(COMPONENTS_DIR) && name.endsWith(COMPONENT_EXTENSION)) {
    return "component";
  }
  if (inDir(PATTERNS_DIR) && name.endsWith(PATTERN_EXTENSION)) {
    return "pattern";
  }
  const atTheRoot: Readonly<Record<string, DesignKind>> = {
    [CANVASES_FILE]: "canvases",
    [DESIGN_NOTES_FILE]: "notes",
    [DESIGN_SYSTEM_FILE]: "designSystem",
    [DESIGN_TOKENS_FILE]: "tokens",
    [IMPLEMENTATION_FILE]: "implementation",
  };
  return atRoot ? (atTheRoot[name] ?? null) : null;
};

export class DesignFiles extends Context.Service<
  DesignFiles,
  {
    /** The changes of these kinds, from now on, each once per content. */
    readonly changes: (
      kinds: readonly DesignKind[]
    ) => Stream.Stream<DesignChange>;
    /**
     * What came and went under the designs directory, as the watcher saw it (a file or a
     * directory added, renamed or removed), for what a listing of the files may change. The
     * in-memory adapter sees nothing come or go.
     */
    readonly comings: Stream.Stream<FileSystem.WatchEvent>;
    /**
     * Tells of a file as it is now, `null` for one that is gone, and who it was written for
     * (nobody known unless said): the journal of its writes, the editor of a file it wrote for
     * an agent, the watcher of everyone else's, a test of a file written by hand. Content it was
     * last told of is no change. Any file told of reaches the editors' `file.changed` and
     * `writes`; a file of the designs reaches the modules that subscribe to its kind.
     */
    readonly report: (
      file: string,
      content: string | null,
      by?: Writer
    ) => Effect.Effect<void>;
    /**
     * Keeps, for as long as the scope, every file told of from now on, of the designs or not,
     * once per content, with who it was written for. What it gives answers the files told of
     * since it was last asked, without waiting: whatever was told before it is asked is there.
     */
    readonly writes: Effect.Effect<
      Effect.Effect<readonly FileWrite[]>,
      never,
      Scope.Scope
    >;
  }
>()("ultrapaint/server/DesignFiles") {
  /** The changes the journal and a test tell of, and nothing else. */
  static readonly layerTest = Layer.effect(
    DesignFiles,
    Effect.map(
      Effect.suspend(() => makeDesignFiles),
      ({ service }) => service
    )
  );

  /** The changes the journal tells of, and the ones a recursive watch of the designs sees. */
  static readonly layer = Layer.effect(
    DesignFiles,
    Effect.gen(function* () {
      const { comings, reportRead, service } = yield* makeDesignFiles;
      const paths = yield* ProjectPaths;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = paths.designsDir;
      // A directory that cannot be read counts as not there yet.
      const there = fs.exists(root).pipe(Effect.orElseSucceed(() => false));

      /** A file written by someone else: an agent, a checkout, an editor. */
      const seen = Effect.fnUntraced(function* (abs: string) {
        // Give a non-atomic writer a moment to finish before reading.
        yield* Effect.sleep("60 millis");
        yield* reportRead(
          paths.relative(abs),
          Effect.map(Effect.option(fs.readFileString(abs)), Option.getOrNull)
        );
      });

      const watch = fs.watch(root, { recursive: true }).pipe(
        Stream.filter(
          (event) =>
            !event.path.split(SEGMENT_RE).some((seg) => IGNORED_DIRS.has(seg))
        ),
        Stream.mapEffect(
          (event) =>
            Effect.gen(function* () {
              if (event._tag !== "Update") {
                yield* PubSub.publish(comings, event);
              }
              if (kindOf(event.path) !== null) {
                // A file that vanished or cannot be read mid-way is logged, and the watch goes
                // on to the next change.
                yield* seen(path.resolve(root, event.path)).pipe(
                  Effect.catchCause((cause) =>
                    Effect.logWarning(
                      "a change to the designs was not handled",
                      cause
                    )
                  )
                );
              }
            }),
          { concurrency: "unbounded" }
        ),
        Stream.runDrain
      );

      const walk = makeWalk(fs, path);

      /**
       * What is already in the directory, told of as the watcher would have: its files, the
       * directories it never watches (dependencies, builds) left unread.
       */
      const present = Effect.gen(function* () {
        const found = yield* walk(root, {
          includeFile: () => true,
          skipDir: (name) => IGNORED_DIRS.has(name),
        });
        const files = found.map((abs) => toPosix(path.relative(root, abs)));
        // Each one came, for the page list, as the watcher's own Create would have said.
        yield* Effect.forEach(
          files,
          (file) =>
            PubSub.publish(comings, {
              _tag: "Create",
              path: file,
            } satisfies FileSystem.WatchEvent),
          { discard: true }
        );
        yield* Effect.forEach(
          files.filter((file) => kindOf(file) !== null),
          // A file gone or unreadable mid-way is the watcher's to tell once it settles.
          (file) => Effect.ignore(seen(path.resolve(root, file))),
          { concurrency: 8, discard: true }
        );
      });

      // A folder opened for the first time has no designs directory until its first change
      // makes it (ADR 0007), or an agent's shell or a checkout does: it is looked for until it
      // is there, then watched, and what was written into it before the watch began is told.
      // A watch that ends (the directory removed, or one that could not be watched) starts the
      // looking again, so a directory that comes back is watched again.
      let toldAlready = yield* there;
      const watching = Effect.gen(function* () {
        yield* Effect.repeat(there, {
          schedule: Schedule.spaced(DESIGNS_LOOKED_FOR_EVERY),
          until: (found) => found,
        });
        const told = toldAlready ? Effect.void : present;
        toldAlready = false;
        // A recursive watch goes on after its directory is removed, hearing nothing more: it
        // ends as the directory is found gone.
        const gone = Effect.repeat(there, {
          schedule: Schedule.spaced(DESIGNS_LOOKED_FOR_EVERY),
          while: (found) => found,
        });
        yield* Effect.all(
          [
            Effect.raceFirst(
              // A directory that cannot be watched only means its changes are seen later.
              Effect.ignore(watch, { log: true }),
              gone
            ),
            told,
          ],
          { concurrency: "unbounded", discard: true }
        );
      });
      yield* watching.pipe(
        // A watch that keeps failing is tried again less and less often, at least each minute.
        Effect.repeat(
          Schedule.min([
            Schedule.exponential(DESIGNS_LOOKED_FOR_EVERY),
            Schedule.spaced("1 minute"),
          ])
        ),
        Effect.forkScoped
      );
      return service;
    })
  );
}

/** The adapters' common part: what is told, deduplicated, classified and published. */
const makeDesignFiles = Effect.gen(function* () {
  const paths = yield* ProjectPaths;
  const events = yield* EventBus;
  const path = yield* Path.Path;
  const changed = yield* Effect.acquireRelease(
    PubSub.unbounded<DesignChange>(),
    PubSub.shutdown
  );
  const comings = yield* Effect.acquireRelease(
    PubSub.unbounded<FileSystem.WatchEvent>(),
    PubSub.shutdown
  );
  const written = yield* Effect.acquireRelease(
    PubSub.unbounded<FileWrite>(),
    PubSub.shutdown
  );
  /** Each file's content as it was last told of, by its hash. */
  const last = new Map<string, string>();
  /**
   * When each file was last seen, counted in the order things are seen: a report as it is made,
   * the watcher's read as it begins. A read that comes back after a later sight of its file was
   * told has a content that is no longer the file's, and telling it would make the file's next
   * write of that content look like no change.
   */
  let sightCount = 0;
  const lastSeen = new Map<string, number>();

  /** What a repository-relative file is in the designs; DESIGN.md at the root is the notes too. */
  const classify = (file: string): DesignKind | null => {
    const abs = path.resolve(paths.root, file);
    const rel = toPosix(path.relative(paths.designsDir, abs));
    if (!rel.startsWith("..")) {
      return kindOf(rel);
    }
    return path.dirname(abs) === paths.root &&
      path.basename(abs) === DESIGN_NOTES_FILE
      ? "notes"
      : null;
  };

  /** Tells of a file as it was seen at `sight`, unless it was seen later already. */
  const tell = Effect.fnUntraced(function* (
    file: string,
    content: string | null,
    by: Writer,
    sight: number
  ) {
    if ((lastSeen.get(file) ?? 0) > sight) {
      return;
    }
    lastSeen.set(file, sight);
    const hash = content === null ? "" : hashContent(content);
    if (last.get(file) === hash) {
      return;
    }
    // A file gone is forgotten: page files come and go with every rename and delete.
    if (hash === "") {
      last.delete(file);
    } else {
      last.set(file, hash);
    }
    const kind = classify(file);
    yield* events.publish("file.changed", { file, hash });
    yield* PubSub.publish(written, { by, file });
    if (kind !== null) {
      yield* PubSub.publish(changed, { by, file, hash, kind });
    }
  });

  const report = Effect.fn("DesignFiles.report")(function* (
    file: string,
    content: string | null,
    by: Writer = UNKNOWN
  ) {
    sightCount += 1;
    yield* tell(file, content, by, sightCount);
  });

  /** Tells of a file as `read` finds it, seen as the read begins: the watcher's sight of it. */
  const reportRead = Effect.fnUntraced(function* (
    file: string,
    read: Effect.Effect<string | null>
  ) {
    sightCount += 1;
    const sight = sightCount;
    yield* tell(file, yield* read, UNKNOWN, sight);
  });

  const service = DesignFiles.of({
    changes: (kinds) =>
      Stream.filter(Stream.fromPubSub(changed), (c) => kinds.includes(c.kind)),
    comings: Stream.fromPubSub(comings),
    report,
    writes: Effect.map(PubSub.subscribe(written), (subscription) =>
      Effect.suspend(() =>
        // The project closed: nothing more is told.
        PubSub.isShutdownUnsafe(written)
          ? Effect.succeed([])
          : PubSub.takeUpTo(subscription, Number.POSITIVE_INFINITY)
      )
    ),
  });
  return { comings, reportRead, service };
});
