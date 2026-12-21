/**
 * A file read inside the folder it must be in, through one handle that no link swapped in along
 * the way leads outside: a project's images (`ProjectImages`, ADR 0008) and the faces a design
 * system names (`FontFaces`, ADR 0013) are served so.
 */
import { constants, promises as nodeFs } from "node:fs";
import { Effect, Option, type Path, Schema } from "effect";
import type { ProjectPaths } from "./project-paths.ts";

/** A file of the project that could not be opened or read: none is served. */
class FileUnreadable extends Schema.TaggedError<FileUnreadable>()(
  "FileUnreadable",
  { message: Schema.String }
) {}

const unreadable = (error: unknown) =>
  new FileUnreadable({
    message: error instanceof Error ? error.message : String(error),
  });

/**
 * Opens a file read-only, refusing a link as its last name and never waiting (a pipe in its
 * place opens at once, and is no regular file); closed with the scope.
 */
const openFile = (file: string) =>
  Effect.acquireRelease(
    Effect.tryPromise({
      catch: unreadable,
      try: () =>
        nodeFs.open(
          file,
          // biome-ignore lint/suspicious/noBitwiseOperators: open(2)'s flags are bits, combined so.
          constants.O_RDONLY |
            (constants.O_NOFOLLOW ?? 0) |
            (constants.O_NONBLOCK ?? 0)
        ),
    }),
    (handle) =>
      Effect.tryPromise({ catch: unreadable, try: () => handle.close() }).pipe(
        // A handle that does not close leaks nothing the request still needs.
        Effect.ignore
      )
  );

/**
 * What the regular file at `abs` holds, read through one handle opened without following a link
 * as its last name; null when it is not one, or not `within` the folder it must be in. `abs` is
 * canonical up to its leaf (`ProjectPaths.resolve`, or a real path joined to a name). Where the
 * system names the file a handle has open (`/proc/self/fd`, on Linux), that file is itself checked
 * `within`, so no link swapped in along the way reads anything from outside. Where it can't
 * (another system, or a Linux without `/proc`), the name, not followed, must be that file and no
 * folder on its way a link once it is open: a folder swapped for a link and back between the open
 * and that look is the gap accepted there.
 */
export const readFileWithin = (
  path: Path.Path,
  abs: string,
  within: (real: string) => Effect.Effect<boolean>
): Effect.Effect<Uint8Array | null> => {
  /**
   * Whether the file opened is `within`. Where the system names an open file (`/proc/self/fd` on
   * Linux), that name; elsewhere the name it was opened by, not followed, must still be that very
   * file (its device and inode), every folder on the way a folder and no link.
   */
  const insideFolder = Effect.fnUntraced(function* (
    fd: number,
    info: { readonly dev: number; readonly ino: number }
  ) {
    const named = yield* Effect.option(
      Effect.tryPromise({
        catch: unreadable,
        try: () => nodeFs.readlink(`/proc/self/fd/${fd}`),
      })
    );
    if (Option.isSome(named)) {
      return yield* within(named.value);
    }
    const leaf = yield* Effect.tryPromise({
      catch: unreadable,
      try: () => nodeFs.lstat(abs),
    });
    if (!(leaf.isFile() && leaf.dev === info.dev && leaf.ino === info.ino)) {
      return false;
    }
    // The name is canonical up to its leaf: none of the folders on the way may be a link now, as
    // one swapped in for a folder would have led the open outside. Without a handle-relative
    // open, a swap there and back between the open and this look is the gap left, on a system
    // that cannot name an open file.
    const folders: string[] = [];
    for (let dir = path.dirname(abs); ; dir = path.dirname(dir)) {
      folders.push(dir);
      if (path.dirname(dir) === dir) {
        break;
      }
    }
    const links = yield* Effect.forEach(folders, (dir) =>
      Effect.tryPromise({
        catch: unreadable,
        try: () => nodeFs.lstat(dir),
      }).pipe(Effect.map((stat) => !stat.isDirectory()))
    );
    return !links.some(Boolean) && (yield* within(abs));
  });

  // Everything after the open is asked of the file opened, never of its name again.
  return Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* openFile(abs);
      const opened = yield* Effect.tryPromise({
        catch: unreadable,
        try: () => handle.stat(),
      });
      if (!opened.isFile()) {
        return null;
      }
      const bytes = yield* Effect.tryPromise({
        catch: unreadable,
        try: () => handle.readFile(),
      });
      // Changed while it was read: not the file it was.
      if (bytes.byteLength !== opened.size) {
        return null;
      }
      return (yield* insideFolder(handle.fd, opened))
        ? new Uint8Array(bytes)
        : null;
    })
  ).pipe(
    // A file that is not there, can't be read, or leads out meanwhile is none either.
    Effect.orElseSucceed(() => null)
  );
};

/** Inside the project, through `..` or a link, as `ProjectPaths` resolves it: a path it refuses is outside. */
export const withinProject =
  (paths: ProjectPaths["Service"]) =>
  (real: string): Effect.Effect<boolean> =>
    Effect.map(Effect.option(paths.resolve(real)), Option.isSome);
