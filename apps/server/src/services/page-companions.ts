/**
 * A page's companions (ADR 0009): the files the server keeps of each page when a setting says so,
 * its PNG and its brief. Each is told from a file of the same name someone else put
 * there by what is written in it, and only the server's own are ever written over or removed.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import {
  type Cause,
  Effect,
  FileSystem,
  Option,
  Path,
  type Scope,
  Stream,
} from "effect";
import { ServerConfig } from "../config.ts";
import { EventBus } from "../events.ts";
import { makeStamp } from "../file-stamp.ts";
import { makeExists } from "../fs-exists.ts";
import { makeWalk } from "../fs-walk.ts";
import { toPosix } from "../hash.ts";
import { DocumentService } from "./documents.ts";
import { ProjectPaths } from "./project-paths.ts";
import { Screenshots } from "./screenshots.ts";

const PAGE_SUFFIX = ".page.json";

export const PNG_SUFFIX = ".page.png";
export const BRIEF_SUFFIX = ".page.md";

/** `orders.page.json` has `orders.page.png` and `orders.page.md`, whichever folder each is in. */
export const companionOf = (pageFile: string, suffix: string) =>
  `${pageFile.slice(0, -PAGE_SUFFIX.length)}${suffix}`;

/** Whether a file's name is one a page's companion has. */
export const isCompanionFile = (name: string) =>
  name.endsWith(PNG_SUFFIX) || name.endsWith(BRIEF_SUFFIX);

/** Forgets what was read of whatever is not there any more. */
export const keepOnly = <A>(
  read: Map<string, A>,
  there: ReadonlySet<string>
) => {
  for (const key of read.keys()) {
    if (!there.has(key)) {
      read.delete(key);
    }
  }
};

/** What a removal did: the files gone, and how many are still there. */
export interface CompanionsRemoved {
  readonly left: number;
  readonly removed: readonly string[];
}

/**
 * The companions of one suffix there are, `isOurs` telling whose: beside the pages in the designs
 * directory, or in a `folder` of their own outside the repository that mirrors it.
 */
export const makeCompanions = Effect.fnUntraced(function* (
  suffix: string,
  isOurs: (abs: string) => Effect.Effect<boolean>,
  folder?: Effect.Effect<string>
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const walk = makeWalk(fs, path);
  const paths = yield* ProjectPaths;
  const exists = makeExists(fs);

  /** Where the page's companion goes, by its absolute path. */
  const at = (page: Page) =>
    folder === undefined
      ? paths.resolve(companionOf(page.file, suffix))
      : Effect.map(folder, (dir) =>
          path.join(dir, companionOf(page.id, suffix))
        );

  /** A companion as it is told of: from the repository's root, or whole outside it. */
  const nameOf = (abs: string) =>
    folder === undefined ? paths.relative(abs) : toPosix(abs);

  /** Every file of the suffix, whoever wrote it, by its absolute path. */
  const found = Effect.gen(function* () {
    const dir = yield* folder ?? paths.resolve(paths.settings.designsDir);
    return yield* walk(dir, {
      includeFile: (name) => name.endsWith(suffix),
      skipDir: (name) => name.startsWith(".") || name === "node_modules",
    });
  });

  /** Whether there is a file at `abs` that someone else put there, which is left as it is. */
  const isTheirs = Effect.fnUntraced(function* (abs: string) {
    return !(yield* isOurs(abs)) && (yield* exists(abs));
  });

  /** Those the server wrote. */
  const written = Effect.flatMap(found, (all) => Effect.filter(all, isOurs));

  /**
   * Removes those the server wrote, but the `wanted` ones: every file of the suffix there was,
   * the ones gone, and how many could not be removed.
   */
  const removeBut = Effect.fnUntraced(function* (wanted: ReadonlySet<string>) {
    const there = yield* found;
    const removed: string[] = [];
    let left = 0;
    for (const abs of there) {
      if (wanted.has(abs) || !(yield* isOurs(abs))) {
        continue;
      }
      // A canvas that is a link is walked under its own name and wanted under the real one.
      if (folder === undefined && wanted.has(yield* paths.resolve(abs))) {
        continue;
      }
      // One gone meanwhile is removed all the same.
      const gone = yield* fs.remove(abs, { force: true }).pipe(
        Effect.as(true),
        Effect.catch((error) =>
          Effect.as(
            Effect.logWarning(`${abs} was not removed: ${error.message}`),
            false
          )
        )
      );
      if (gone) {
        removed.push(nameOf(abs));
      } else {
        left += 1;
      }
    }
    return { left, removed, there };
  });

  return {
    at,
    found,
    isTheirs,
    nameOf,
    remove: Effect.map(
      removeBut(new Set()),
      ({ left, removed }): CompanionsRemoved => ({ left, removed })
    ),
    removeBut,
    written,
  };
});

/**
 * Runs `pass` once the designs have changed and settled for a moment, and on whatever else
 * `also` tells. A pass that fails is said in the log, and the next change runs it again. A server
 * started for a command (`ServerConfig.quiet`) follows nothing until an editor opens.
 */
export const followDesigns = Effect.fnUntraced(function* <E>(options: {
  readonly also: readonly Stream.Stream<unknown>[];
  /** The companions, as the log names them. */
  readonly name: string;
  readonly pass: Effect.Effect<unknown, E>;
}): Effect.fn.Return<
  void,
  never,
  EventBus | Scope.Scope | Screenshots | ServerConfig
> {
  const events = yield* EventBus;
  const { quiet } = yield* ServerConfig;
  const { editors } = yield* Screenshots;
  const anEditor = editors.pipe(
    Stream.filter((n) => n > 0),
    Stream.runHead
  );
  const followed = Stream.mergeAll<unknown, never, never>(
    [
      events.subscribe("document"),
      events.subscribe("canvas"),
      events.subscribe("pages"),
      events.subscribe("designSystem"),
      events.subscribe("components"),
      ...options.also,
    ],
    { concurrency: "unbounded" }
  ).pipe(
    Stream.debounce("1500 millis"),
    Stream.runForEach(() =>
      Effect.catchCause(options.pass, (cause: Cause.Cause<E>) =>
        Effect.logWarning(`${options.name} not refreshed`, cause)
      )
    )
  );
  yield* Effect.forkScoped(
    quiet ? Effect.andThen(anEditor, followed) : followed
  );
});

/** A page as its file has it. */
interface PageAsRead {
  readonly hash: string;
  readonly root: DesignNode;
}

/**
 * The pages as a companion is made from them. A pass follows every change to the designs, so
 * `read` keeps what `of` took from a page's file until the file is written again: one that was
 * not costs a `stat`.
 */
export const makePageReads = Effect.fnUntraced(function* <A extends object>(
  of: (page: PageAsRead) => A
) {
  const documents = yield* DocumentService;
  const paths = yield* ProjectPaths;
  const stampOf = makeStamp(yield* FileSystem.FileSystem);
  const kept = new Map<string, { readonly stamp: string; readonly value: A }>();

  /** The page as its file has it now; none for a file that does not read as a page. */
  const now = Effect.fnUntraced(function* (page: Page) {
    const state = yield* Effect.option(documents.get(page.id));
    // A page that does not read keeps its last companion; the editor reports the page.
    return Option.isSome(state) && state.value.root?.type === "page"
      ? Option.some({ hash: state.value.hash, root: state.value.root })
      : Option.none();
  });

  /** What `of` takes from the page, its file read only when it was written since; null as `now`. */
  const read = Effect.fnUntraced(function* (page: Page) {
    // Stamped before it is read: a write made meanwhile is seen by the next pass.
    const stamp = yield* stampOf([yield* paths.resolve(page.file)]);
    const known = kept.get(page.id);
    if (known?.stamp === stamp) {
      return known.value;
    }
    const current = yield* now(page);
    if (Option.isNone(current)) {
      kept.delete(page.id);
      return null;
    }
    const value = of(current.value);
    kept.set(page.id, { stamp, value });
    return value;
  });

  return {
    /** Forgets the pages not there any more. */
    keep: (pages: readonly Page[]) =>
      keepOnly(kept, new Set(pages.map((page) => page.id))),
    now,
    read,
  };
});
