/**
 * The undo journal between two runs of the server: `undo.json` in the state directory, written as
 * the project closes and taken as it opens, so a server stopped while nobody used it (ADR 0005)
 * loses no step. It is the project's as it was: another repository's, or another designs
 * directory's, is not read. What changed in the files meanwhile is for the step to find, as it
 * does for any change made outside the editor.
 */
import { Effect, FileSystem, Option, Path, Schema } from "effect";
import { makeWriteAtomic } from "../atomic-write.ts";
import { ProjectPaths } from "./project-paths.ts";
import { Storage } from "./storage.ts";

/** One file as an action left it: `null` is a file that does not exist. */
const FileChange = Schema.Struct({
  after: Schema.mutableKey(Schema.NullOr(Schema.String)),
  before: Schema.mutableKey(Schema.NullOr(Schema.String)),
  file: Schema.String,
});
export type FileChange = typeof FileChange.Type;

/** A file a step moved, by its name before and after. */
const FileMove = Schema.Struct({ from: Schema.String, to: Schema.String });
export type FileMove = typeof FileMove.Type;

const Entry = Schema.Struct({
  changes: Schema.Array(FileChange),
  label: Schema.String,
  /** Files it moved: what names a file in one state names it differently in another. */
  moves: Schema.optionalKey(Schema.Array(FileMove)),
});

/** One undo step: everything a single action changed, in every file it touched. */
export type JournalEntry = typeof Entry.Type;

/** The steps, and how many of them are done: those after are undone, to redo. */
const Journal = Schema.Struct({
  cursor: Schema.Int,
  entries: Schema.Array(Entry),
});
export type Journal = typeof Journal.Type;

const Kept = Schema.fromJsonString(
  Schema.Struct({
    ...Journal.fields,
    designsDir: Schema.String,
    root: Schema.String,
    version: Schema.Literal(1),
  })
);

/** Where the journal of the project open is kept from one run to the next. */
export const journalFile = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const paths = yield* ProjectPaths;
  const storage = yield* Storage;
  const writeAtomic = makeWriteAtomic(fs, path);
  const file = Effect.map(storage.stateDir, (dir) =>
    path.join(dir, "undo.json")
  );
  const project = { designsDir: paths.designsDir, root: paths.root };
  return {
    /** Keeps the journal for the next run; none is kept of an empty one. */
    keep: Effect.fnUntraced(
      function* (journal: Journal) {
        const at = yield* file;
        if (journal.entries.length === 0) {
          return yield* fs.remove(at, { force: true });
        }
        const text = yield* Schema.encodeEffect(Kept)({
          ...journal,
          ...project,
          version: 1,
        });
        yield* writeAtomic(at, text);
      },
      // The designs are saved as they are: only the steps back are lost.
      Effect.ignore({ log: true })
    ),
    /**
     * Takes the journal the last run kept, leaving none behind: a run that ends without keeping
     * its own (a crash) must not hand the next one steps older than its edits.
     */
    take: Effect.gen(function* () {
      const at = yield* file;
      if (!(yield* fs.exists(at))) {
        return Option.none<Journal>();
      }
      const text = yield* fs.readFileString(at);
      yield* fs.remove(at, { force: true });
      const kept = yield* Schema.decodeEffect(Kept)(text);
      return kept.root === project.root &&
        kept.designsDir === project.designsDir &&
        kept.cursor >= 0 &&
        kept.cursor <= kept.entries.length
        ? Option.some<Journal>(kept)
        : Option.none<Journal>();
    }).pipe(
      Effect.tapError((error) =>
        Effect.logWarning("the undo steps of the last run were not read", error)
      ),
      // Not read, there is nothing to undo, as in a project just opened: the designs are whole.
      Effect.orElseSucceed(() => Option.none<Journal>())
    ),
  };
});
