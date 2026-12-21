/**
 * The patterns (ADR 0014): how the product handles a situation it meets on more than one screen,
 * one file each in the designs directory's `patterns/`. Read as the editor lists them, saved whole
 * by name and removed in one undo step each, and told to the editor whoever changes them: the
 * editor, an agent through the tools or its shell, an undo, a checkout.
 */

import { NotFound } from "@ultrapaint/contracts/errors";
import {
  PATTERN_EXTENSION,
  PATTERNS_DIR,
  type Pattern,
  type PatternEntry,
  type PatternList,
  patternFileOf,
  patternFileText,
  patternsIn,
  readPatternText,
} from "@ultrapaint/contracts/patterns";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  Result,
  Semaphore,
  Stream,
} from "effect";
import { EventBus } from "../events.ts";
import { DesignFiles } from "./design-files.ts";
import { type EditFailure, EditService } from "./edit.ts";
import { PagesService } from "./pages.ts";
import { ProjectPaths } from "./project-paths.ts";

/** Every pattern file of a designs directory, read, in its name's order. */
export const readPatterns = (designsDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = path.join(designsDir, PATTERNS_DIR);
    // No patterns yet: the directory comes with the first. One that is there and cannot be read
    // is said, as a file that cannot be is.
    const names = (yield* fs
      .exists(dir)
      .pipe(Effect.orElseSucceed(() => false)))
      ? yield* fs.readDirectory(dir).pipe(Effect.result)
      : Result.succeed<string[]>([]);
    if (Result.isFailure(names)) {
      return {
        patterns: [{ file: PATTERNS_DIR, problem: names.failure.message }],
      } satisfies PatternList;
    }
    const entries = yield* Effect.forEach(
      names.success.filter((n) => n.endsWith(PATTERN_EXTENSION)).sort(),
      (name) => {
        const file = `${PATTERNS_DIR}/${name}`;
        return fs.readFileString(path.join(dir, name)).pipe(
          Effect.map(
            (text): PatternEntry => ({ file, ...readPatternText(text, file) })
          ),
          Effect.catch((error) =>
            Effect.succeed<PatternEntry>({ file, problem: error.message })
          )
        );
      }
    );
    return { patterns: entries } satisfies PatternList;
  });

export class PatternService extends Context.Service<
  PatternService,
  {
    readonly list: Effect.Effect<PatternList>;
    /** The patterns that read: what the agents and the review models are told. */
    readonly patterns: Effect.Effect<readonly Pattern[]>;
    /**
     * Patterns saved whole, each in the file its name gives, replacing the one of that name, in
     * one undo step. An example's page may be given repository-relative, as the pages are listed
     * to agents: it is kept designs-relative. Says what the examples name that is not a page.
     */
    readonly save: (
      patterns: readonly Pattern[]
    ) => Effect.Effect<
      { readonly files: readonly string[]; readonly notes: readonly string[] },
      EditFailure
    >;
    /** A pattern's file removed, by its name. One undo step. */
    readonly remove: (
      name: string
    ) => Effect.Effect<void, EditFailure | NotFound>;
  }
>()("ultrapaint/server/PatternService") {
  static readonly layer = Layer.effect(
    PatternService,
    Effect.gen(function* () {
      const paths = yield* ProjectPaths;
      const edit = yield* EditService;
      const events = yield* EventBus;
      const pages = yield* PagesService;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      /** A path inside the designs directory as the repository has it. */
      const repoOf = (designs: string) =>
        paths.relative(path.join(paths.designsDir, designs));
      const designsPrefix = `${paths.relative(paths.designsDir)}/`;

      const list: Effect.Effect<PatternList> = readPatterns(
        paths.designsDir
      ).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, path),
        Effect.withSpan("PatternService.list")
      );

      // One list read and told at a time: a watcher's read can never be told after a newer save's.
      const telling = yield* Semaphore.make(1);
      const publish = Effect.flatMap(list, (l) =>
        events.publish("patterns", l)
      ).pipe(telling.withPermit);

      /** An example's page as the designs name it: a repository-relative one made so. */
      const designsPage = (page: string) =>
        page.startsWith(designsPrefix)
          ? page.slice(designsPrefix.length)
          : page;

      const save = Effect.fn("PatternService.save")(function* (
        given: readonly Pattern[]
      ) {
        const known = new Set((yield* pages.list).pages.map((p) => p.id));
        const notes: string[] = [];
        const kept = given.map((pattern): Pattern => {
          if (!pattern.examples) {
            return pattern;
          }
          const examples = pattern.examples.map((e) => ({
            ...e,
            page: designsPage(e.page),
          }));
          for (const e of examples) {
            if (!known.has(e.page)) {
              notes.push(
                `“${pattern.name}”: no page ${e.page}; an example is a page as the pages are listed`
              );
            }
          }
          return { ...pattern, examples };
        });
        const files = kept.map((p) => repoOf(patternFileOf(p.name)));
        const label =
          kept.length === 1
            ? `Save the pattern “${kept[0]?.name}”`
            : `Save ${kept.length} patterns`;
        yield* edit.transaction(label, (tx) =>
          Effect.forEach(
            kept,
            (pattern) =>
              tx.write(
                repoOf(patternFileOf(pattern.name)),
                patternFileText(pattern)
              ),
            { discard: true }
          )
        );
        yield* publish;
        return { files, notes };
      });

      const remove = Effect.fn("PatternService.remove")(function* (
        name: string
      ) {
        const file = patternFileOf(name);
        const exists = yield* fs
          .exists(path.join(paths.designsDir, file))
          .pipe(Effect.orElseSucceed(() => false));
        if (!exists) {
          return yield* new NotFound({ message: `no pattern “${name}”` });
        }
        yield* edit.transaction(`Delete the pattern “${name}”`, (tx) =>
          tx.remove(repoOf(file))
        );
        yield* publish;
      });

      // Whoever changes the files — an undo, an agent, a checkout — the editor hears of it.
      yield* (yield* DesignFiles).changes(["pattern"]).pipe(
        Stream.debounce("50 millis"),
        Stream.runForEach(() => publish),
        Effect.forkScoped
      );

      return PatternService.of({
        list,
        patterns: Effect.map(list, (l) => patternsIn(l.patterns)),
        remove,
        save,
      });
    })
  );
}
