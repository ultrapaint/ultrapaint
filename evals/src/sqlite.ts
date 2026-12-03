/**
 * The catalog's file, opened by each service that keeps its tables there (the catalog, the queue):
 * Node's own SQLite, closed with the scope that opened it (ADR 0193, 0199).
 */
import { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import type { EvalsError } from "./errors.ts";

/**
 * Opens the file and makes the tables it is given, if they are not there yet. The board's timer
 * and a person's command may write at once, so a write waits for the other's, up to 10 s.
 */
export const openSqlite = (
  file: string,
  schema: string,
  failure: (what: string) => (cause: unknown) => EvalsError
) =>
  Effect.acquireRelease(
    Effect.try({
      catch: failure(`cannot open ${file}`),
      try: () => {
        const opened = new DatabaseSync(file);
        opened.exec("pragma busy_timeout = 10000");
        opened.exec(schema);
        return opened;
      },
    }),
    (opened) => Effect.sync(() => opened.close())
  );

/** One statement or more on the file, its failure said as what was being done. */
export const sqlStep =
  (failure: (what: string) => (cause: unknown) => EvalsError) =>
  <A>(what: string, body: () => A) =>
    Effect.try({ catch: failure(what), try: body });
