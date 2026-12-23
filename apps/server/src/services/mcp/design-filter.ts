/**
 * An agent's filter over designs (ADR 0003): a jq program run on each page, so an agent asks for
 * what it needs of many pages without reading them. It runs in a worker of its own
 * (`design-filter-worker.ts`) that sees the pages it is given and nothing else on the machine, and
 * that is ended after `TIME_LIMIT`.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { Effect, Schema, Semaphore } from "effect";
import { messageOf } from "../document-file.ts";
import type { FilterAnswer, FilterJob } from "./design-filter-worker.ts";

/** What a filter is run on, once a page. */
export interface FilterInput {
  readonly canvas: string;
  readonly file: string;
  readonly hash: string;
  readonly name: string;
  readonly root: DesignNode;
  /** Null for a page without a URL, the nodes beside the pages and a component. */
  readonly route: string | null;
}

/** The input, as a refusal tells it. */
const SHAPE =
  "The filter is jq, run once a page on {file, route, name, canvas, hash, root}: root is the page's node, each node {id, type, children…} with its fields, an instance's component and props too. For example [.root | .. | objects | select(.component == \"Button\") | .id]";

const TIME_LIMIT = "5 seconds";
/** A filter past these waits for one to end, so many at once do not take the machine. */
const AT_ONCE = 2;

/** Why a filter gave nothing, in words for the agent that wrote it. */
export class FilterFailed extends Schema.TaggedError<FilterFailed>()(
  "FilterFailed",
  { message: Schema.String }
) {}

/**
 * The worker and jq's own file: beside the server's bundle, or in the sources and the package when
 * the server runs from them. Both are read at each filter, so that they are of one release after an
 * update of the package under a running server.
 */
const FROM_SOURCES = import.meta.filename.endsWith(".ts");
const WORKER = path.join(
  import.meta.dirname,
  `design-filter-worker${path.extname(import.meta.filename)}`
);
const jqFile = () =>
  FROM_SOURCES
    ? fileURLToPath(import.meta.resolve("jq-wasm/jq.wasm"))
    : path.join(import.meta.dirname, "jq.wasm");
/** jq reads a program up to the first of these, so what follows one would go unsaid. */
const NUL = "\0";

const couldNotRun = (cause: unknown) =>
  new FilterFailed({
    message: `the filter could not run: ${messageOf(cause)}`,
  });

/** A worker on a job, and the first thing it says: its answer, or how it ended without one. */
const startOn = (job: FilterJob) => {
  const worker = new Worker(WORKER, {
    env: {},
    execArgv: [],
    name: "design-filter",
    // jq's wasm has a limit of its own, in the worker.
    resourceLimits: {
      maxOldGenerationSizeMb: 256,
      maxYoungGenerationSizeMb: 32,
    },
    // Kept off the server's own output, which is its log.
    stderr: true,
    stdout: true,
    workerData: job,
  });
  // Always settles, and never rejects: no one is listening once the call was interrupted.
  const said = new Promise<FilterAnswer | FilterFailed>((resolve) => {
    worker.once("message", resolve);
    worker.once("error", (cause) => resolve(couldNotRun(cause)));
    worker.once("exit", () => resolve(couldNotRun("its worker ended")));
  });
  return { said, worker };
};

/**
 * Runs filters: `limit` is the characters the answer may hold, `heading` those a page's own line
 * takes in it. Answers with the results that fit, by page in the order given, and how many did not.
 */
export const makeDesignFilter = Effect.gen(function* () {
  const slots = yield* Semaphore.make(AT_ONCE);

  return Effect.fn("DesignFilter.run")(function* (
    filter: string,
    pages: readonly { readonly heading: number; readonly input: FilterInput }[],
    limit: number
  ) {
    if (filter.includes(NUL)) {
      return yield* new FilterFailed({
        message: `the filter holds a NUL character: leave it out. ${SHAPE}`,
      });
    }
    const job = (): FilterJob => ({
      filter,
      jqFile: jqFile(),
      limit,
      pages: pages.map(({ heading, input }) => ({
        heading,
        json: JSON.stringify(input),
      })),
    });
    const answer = yield* Effect.acquireRelease(
      Effect.try({ catch: couldNotRun, try: () => startOn(job()) }),
      ({ worker }) => Effect.promise(() => worker.terminate())
    ).pipe(
      Effect.flatMap(({ said }) => Effect.promise(() => said)),
      Effect.timeoutOrElse({
        duration: TIME_LIMIT,
        orElse: () =>
          Effect.fail(
            new FilterFailed({
              message: `the filter ran longer than ${TIME_LIMIT} and was stopped: ask for less, or of one page with route`,
            })
          ),
      }),
      Effect.scoped,
      slots.withPermits(1)
    );
    if (answer._tag === "FilterFailed") {
      return yield* answer;
    }
    if (answer._tag === "Refused") {
      return yield* new FilterFailed({
        message: `${answer.why}\non ${pages[answer.page]?.input.file}. ${SHAPE}`,
      });
    }
    return answer;
  });
});
