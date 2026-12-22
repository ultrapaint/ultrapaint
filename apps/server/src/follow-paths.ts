import {
  Deferred,
  Effect,
  FileSystem,
  Option,
  Path,
  Queue,
  type Scope,
  Stream,
} from "effect";
import { makeStamp } from "./file-stamp.ts";
import { makeExists } from "./fs-exists.ts";

/** A path followed, there or not yet, by the folders on the way to it. */
export interface FollowedPath {
  /** The folder it is looked for from: nothing above it is watched. */
  readonly from: string;
  readonly to: string;
}

/** What is read of the paths, and which they are: a reading may find more of them. */
export interface Reading<A> {
  readonly paths: readonly FollowedPath[];
  readonly value: A;
}

/** How many links whose target is gone are followed on the way to one path: they may be a ring. */
const LINKS_MAX = 16;

/**
 * How long nothing on the way to the paths may change before they are read again: an install, a
 * checkout or a copy writes many files, and what is read halfway through is not what it leaves.
 */
const QUIET = "300 millis";

/**
 * Follows a few paths that may not be there yet, for as long as it runs: `settled` is given what
 * `read` gives once the paths are watched, and again each time one of them appeared, changed or
 * went, once they are quiet.
 *
 * Every folder there on the way to a path is watched, each for the next name alone and never what
 * is under it: a folder not there yet is heard of in the nearest one that is, and a big folder
 * (`node_modules`) costs one watcher. A watcher goes deaf when its folder is replaced, so they are
 * all made again after each change; one made while they were being installed is seen by the stamp
 * read before and after. A link whose target is gone is followed to where the target would be:
 * an installer's store removed and made again leaves the links into it untouched.
 */
export const followPaths = <A, R, R2>(
  read: Effect.Effect<Reading<A>, never, R>,
  settled: (value: A) => Effect.Effect<void, never, R2>
): Effect.Effect<never, never, R | R2 | FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const exists = makeExists(fs);
    const stampOf = makeStamp(fs);

    const namesTo = (from: string, to: string) =>
      path.relative(from, to).split(path.sep);

    /** Where the link at `at` leads; none when there is no link there. */
    const targetOf = Effect.fnUntraced(function* (at: string) {
      // From the real folder it is in, as the system reads it.
      const dir = yield* fs.realPath(path.dirname(at));
      return path.resolve(dir, yield* fs.readLink(at));
    }, Effect.option);

    /** The nearest folder there on the way to `at`, itself not there. */
    const nearest = Effect.fnUntraced(function* (at: string) {
      let dir = path.dirname(at);
      while (!(yield* exists(dir)) && path.dirname(dir) !== dir) {
        dir = path.dirname(dir);
      }
      return dir;
    });

    /** The way to a path as far as it is there: each folder on it, and the next name in it. */
    const wayTo = Effect.fnUntraced(function* ({ from, to }: FollowedPath) {
      const way: { readonly dir: string; readonly name: string }[] = [];
      let dir = from;
      let names = (yield* exists(from)) ? namesTo(from, to) : [];
      let links = 0;
      while (names.length > 0) {
        const [name = "", ...rest] = names;
        way.push({ dir, name });
        const at = path.join(dir, name);
        if (yield* exists(at)) {
          dir = at;
          names = rest;
          continue;
        }
        const target = yield* targetOf(at);
        if (Option.isNone(target) || links === LINKS_MAX) {
          break;
        }
        links += 1;
        dir = yield* nearest(target.value);
        names = [...namesTo(dir, target.value), ...rest];
      }
      return way;
    });

    /** Each folder watched, with the names that matter in it. */
    const placesOf = Effect.fnUntraced(function* (
      paths: readonly FollowedPath[]
    ) {
      const places = new Map<string, Set<string>>();
      for (const { dir, name } of (yield* Effect.forEach(
        paths,
        wayTo
      )).flat()) {
        places.set(dir, (places.get(dir) ?? new Set()).add(name));
      }
      return places;
    });

    const look = Effect.gen(function* () {
      const { paths, value } = yield* read;
      const places = yield* placesOf(paths);
      const looked = [...places].flatMap(([dir, names]) =>
        [...names].map((name) => path.join(dir, name))
      );
      return {
        places,
        stamp: `${looked.join("|")}:${yield* stampOf(looked)}`,
        value,
      };
    });

    /** Watches one folder for the names that matter in it, once it answers. */
    const watch = Effect.fnUntraced(function* (
      heard: Queue.Queue<void>,
      dir: string,
      names: ReadonlySet<string>
    ): Effect.fn.Return<void, never, Scope.Scope> {
      const ready = yield* Deferred.make<void>();
      const itself = path.basename(dir);
      yield* fs
        .watch(dir, {
          onReady: () => Deferred.doneUnsafe(ready, Effect.void),
        })
        .pipe(
          // A folder removed or moved is told under its own name.
          Stream.filter(
            (event) => names.has(event.path) || event.path === itself
          ),
          Stream.runForEach(() => Queue.offer(heard, undefined)),
          // Lost once it was watched (its folder removed, on Windows): looked at again. One that
          // could not be watched at all is not: its changes are seen with the next one heard.
          Effect.catch(() =>
            Effect.asVoid(
              Effect.when(Queue.offer(heard, undefined), Deferred.isDone(ready))
            )
          ),
          Effect.ensuring(Deferred.succeed(ready, undefined)),
          Effect.forkScoped
        );
      yield* Deferred.await(ready);
    });

    const turn = Effect.gen(function* () {
      const heard = yield* Queue.sliding<void>(1);
      const before = yield* look;
      yield* Effect.forEach(
        before.places,
        ([dir, names]) => watch(heard, dir, names),
        { concurrency: "unbounded", discard: true }
      );
      const after = yield* look;
      if (after.stamp === before.stamp) {
        yield* settled(after.value);
      } else {
        yield* Queue.offer(heard, undefined);
      }
      yield* Stream.fromQueue(heard).pipe(
        Stream.debounce(QUIET),
        Stream.runHead
      );
    }).pipe(Effect.scoped);

    return yield* Effect.forever(turn);
  });
