/**
 * The lab's queue (ADR 0199): what runs, what is next, and what ended, one job each: a study
 * reading items (`read`), a round (`round`), or anything else the lab spends quota on (`other`).
 * Its jobs live in the catalog's file (`catalog.sqlite`) and only there: nothing rebuilds them.
 *
 * A job started as the systemd unit it names (`lab-<id>` unless told otherwise) is followed
 * without anyone telling the queue: `refreshJobs` sees the unit start and end, and counts its
 * progress in its folder (a round's judged runs, a study's notes). A study's job that ends is
 * read into the catalog (`backfill`), so its reads, aspects and tags are there as soon as it is.
 *
 * It also keeps the person's stop: how much of the week's quota the lab may use (`queue stop`), the
 * line the board measures the quota against.
 *
 *   pnpm evals queue add <id> --title … | set <id> --status … | list | stop <percent>
 */
import path from "node:path";
import {
  Clock,
  Console,
  Context,
  DateTime,
  Effect,
  FileSystem,
  Layer,
  Option,
  Schema,
} from "effect";
import { backfill } from "./catalog.ts";
import { EvalsConfig } from "./config.ts";
import { EvalsError } from "./errors.ts";
import { openSqlite, sqlStep } from "./sqlite.ts";
import { SystemdUnits } from "./systemd-units.ts";

export const JOB_KINDS = ["read", "round", "other"] as const;
export type JobKind = (typeof JOB_KINDS)[number];
/**
 * `stopped`: its unit ended before its count was reached (the guard stopped it at a quota, or it
 * failed); `failed` and `dropped` are only ever set by hand.
 */
export const JOB_STATUSES = [
  "queued",
  "running",
  "stopped",
  "done",
  "failed",
  "dropped",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Running, or waiting to: the jobs the board lists first, by priority. */
export const isActive = (status: JobStatus) =>
  status === "running" || status === "queued";
/** The statuses `refreshJobs` follows: active, and stopped (a stopped round may be started again). */
const isFollowed = (status: JobStatus) =>
  isActive(status) || status === "stopped";

const Job = Schema.Struct({
  /** Every aspect a `read` job reads: `surfaces`, `type`. */
  aspects: Schema.fromJsonString(Schema.Array(Schema.String)),
  created: Schema.String,
  /** Its folder, from the data directory: `runs/<id>` for a round, `studies/<id>` for a read. */
  dir: Schema.NullOr(Schema.String),
  /** How many of `total` are done, as last counted. */
  done: Schema.NullOr(Schema.Number),
  ended: Schema.NullOr(Schema.String),
  /** Points of the week's quota it is expected to take. */
  estimate: Schema.NullOr(Schema.Number),
  id: Schema.String,
  kind: Schema.Literals(JOB_KINDS),
  note: Schema.NullOr(Schema.String),
  /** 1 first; a lower number runs before a higher one. */
  priority: Schema.Number,
  /** The source a `read` job reads, by its folder's name. */
  source: Schema.NullOr(Schema.String),
  /** Points of the week's quota it took, as far as anyone measured. */
  spent: Schema.NullOr(Schema.Number),
  started: Schema.NullOr(Schema.String),
  status: Schema.Literals(JOB_STATUSES),
  title: Schema.String,
  /** How many it has to do: a round's runs, a study's items. */
  total: Schema.NullOr(Schema.Number),
  /** The systemd unit it runs as. */
  unit: Schema.NullOr(Schema.String),
  /** Whether its unit was ever seen running: only then does its end end the job. */
  unitSeen: Schema.Boolean,
});
export type Job = typeof Job.Type;

/** What a job is given when it is queued, or changed to. */
export interface JobFields {
  readonly aspects?: readonly string[] | undefined;
  readonly dir?: string | undefined;
  readonly done?: number | undefined;
  readonly estimate?: number | undefined;
  readonly kind?: JobKind | undefined;
  readonly note?: string | undefined;
  readonly priority?: number | undefined;
  readonly source?: string | undefined;
  readonly spent?: number | undefined;
  readonly status?: JobStatus | undefined;
  readonly title?: string | undefined;
  readonly total?: number | undefined;
  readonly unit?: string | undefined;
}

const SCHEMA = `
create table if not exists jobs (
  id text primary key, kind text not null, title text not null, status text not null,
  priority integer not null default 3, source text, aspects text not null default '[]',
  dir text, total integer, done integer, estimate real, spent real, unit text,
  unit_seen integer not null default 0, note text,
  created text not null, started text, ended text
);
create table if not exists queue_settings (name text primary key, value text not null);
`;

const COLUMNS = `id, kind, title, status, priority, source, aspects, dir, total, done, estimate,
  spent, unit, unit_seen as unitSeen, note, created, started, ended`;

const JobRow = Schema.Struct({
  ...Job.fields,
  unitSeen: Schema.Number,
});
const decodeJob = Schema.decodeUnknownSync(JobRow);
const toJob = (row: unknown): Job => {
  const decoded = decodeJob(row);
  return { ...decoded, unitSeen: decoded.unitSeen !== 0 };
};

/** `isActive`, in SQL. */
const ACTIVE = "status in ('running', 'queued')";
const ORDER = `order by case status when 'running' then 0 when 'queued' then 1 else 2 end,
  case when ${ACTIVE} then priority else 0 end,
  case when ${ACTIVE} then created else coalesce(ended, created) end collate binary`;
const STOP = "stop";

const failure = (what: string) => (cause: unknown) =>
  new EvalsError({ message: `queue: ${what}: ${String(cause)}` });
const step = sqlStep(failure);

/** Where a job's progress is counted, by its kind, from the data directory: `<folder>/<id>`. */
const FOLDER_OF: Readonly<Partial<Record<JobKind, string>>> = {
  read: "studies",
  round: "runs",
};

/** The fields given a value: those left out keep theirs. */
const definedOnly = <A extends object>(fields: A): Partial<A> =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined)
  ) as Partial<A>;

/** A job's start and end after its status changes: a status that ends it stamps its end. */
const timesOf = (before: Job, status: JobStatus, now: string) => {
  if (status === before.status) {
    return { ended: before.ended, started: before.started };
  }
  if (status === "running") {
    return { ended: null, started: now };
  }
  if (isActive(status)) {
    return { ended: null, started: before.started };
  }
  return { ended: now, started: before.started };
};

const nowIso = Effect.map(DateTime.now, DateTime.formatIso);

/** The jobs, in the catalog's file. */
export class JobQueue extends Context.Service<
  JobQueue,
  {
    /** Queues a job, or changes the fields given of a job queued before. */
    readonly add: (
      id: string,
      fields: JobFields & { readonly title: string }
    ) => Effect.Effect<Job, EvalsError>;
    /** Changes the fields given; a status that ends a job stamps its end, `running` its start. */
    readonly set: (
      id: string,
      fields: JobFields & { readonly unitSeen?: boolean | undefined }
    ) => Effect.Effect<Job, EvalsError>;
    readonly get: (id: string) => Effect.Effect<Option.Option<Job>, EvalsError>;
    /** Running first, then queued by priority, then the rest, most recently ended first. */
    readonly list: Effect.Effect<readonly Job[], EvalsError>;
    /** The person's stop: the percent of the week's quota the lab may use, once set. */
    readonly stop: Effect.Effect<Option.Option<number>, EvalsError>;
    readonly setStop: (percent: number) => Effect.Effect<void, EvalsError>;
  }
>()("ultrapaint/evals/JobQueue") {
  static readonly layerAt = (file: string) =>
    Layer.effect(
      JobQueue,
      Effect.gen(function* () {
        const db = yield* openSqlite(file, SCHEMA, failure);

        const get = Effect.fn("JobQueue.get")((id: string) =>
          step(`reading ${id}`, () => {
            const row = db
              .prepare(`select ${COLUMNS} from jobs where id = ?`)
              .get(id);
            return row === undefined
              ? Option.none<Job>()
              : Option.some(toJob(row));
          })
        );

        const mustGet = (id: string) =>
          get(id).pipe(
            Effect.flatMap(
              Option.match({
                onNone: () =>
                  Effect.fail(
                    new EvalsError({
                      message: `queue: no job ${id}; \`pnpm evals queue list\` lists them`,
                    })
                  ),
                onSome: Effect.succeed,
              })
            )
          );

        const set = Effect.fn("JobQueue.set")(function* (
          id: string,
          fields: JobFields & { readonly unitSeen?: boolean | undefined }
        ) {
          const before = yield* mustGet(id);
          const job: Job = { ...before, ...definedOnly(fields) };
          const times = timesOf(before, job.status, yield* nowIso);
          yield* step(`changing ${id}`, () =>
            db
              .prepare(
                `update jobs set kind = ?, title = ?, status = ?, priority = ?, source = ?,
                   aspects = ?, dir = ?, total = ?, done = ?, estimate = ?, spent = ?, unit = ?,
                   unit_seen = ?, note = ?, started = ?, ended = ?
                 where id = ?`
              )
              .run(
                job.kind,
                job.title,
                job.status,
                job.priority,
                job.source,
                JSON.stringify(job.aspects),
                job.dir,
                job.total,
                job.done,
                job.estimate,
                job.spent,
                job.unit,
                Number(job.unitSeen),
                job.note,
                times.started,
                times.ended,
                id
              )
          );
          return yield* mustGet(id);
        });

        const add = Effect.fn("JobQueue.add")(function* (
          id: string,
          fields: JobFields & { readonly title: string }
        ) {
          if (Option.isSome(yield* get(id))) {
            return yield* set(id, fields);
          }
          const now = yield* nowIso;
          const kind = fields.kind ?? "other";
          const folder = FOLDER_OF[kind];
          const dir =
            fields.dir ??
            (folder === undefined ? undefined : `${folder}/${id}`);
          yield* step(`queueing ${id}`, () =>
            db
              .prepare(
                `insert into jobs (id, kind, title, status, priority, source, aspects, dir, total,
                   done, estimate, spent, unit, note, created)
                 values (?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .run(
                id,
                kind,
                fields.title,
                fields.priority ?? 3,
                fields.source ?? null,
                JSON.stringify(fields.aspects ?? []),
                dir ?? null,
                fields.total ?? null,
                fields.done ?? null,
                fields.estimate ?? null,
                fields.spent ?? null,
                fields.unit ?? `lab-${id}`,
                fields.note ?? null,
                now
              )
          );
          return fields.status === undefined || fields.status === "queued"
            ? yield* mustGet(id)
            : yield* set(id, { status: fields.status });
        });

        const list = step("listing jobs", () =>
          db.prepare(`select ${COLUMNS} from jobs ${ORDER}`).all().map(toJob)
        );

        const stop = step("reading the stop", () => {
          const row = db
            .prepare("select value from queue_settings where name = ?")
            .get(STOP);
          return row === undefined
            ? Option.none<number>()
            : Option.some(Number(row.value));
        });

        const setStop = Effect.fn("JobQueue.setStop")((percent: number) =>
          step("setting the stop", () => {
            db.prepare(
              `insert into queue_settings (name, value) values (?, ?)
               on conflict (name) do update set value = excluded.value`
            ).run(STOP, String(percent));
          })
        );

        return JobQueue.of({ add, get, list, set, setStop, stop });
      })
    );

  /** The data directory's queue, in its catalog. */
  static readonly layer = Layer.unwrap(
    Effect.gen(function* () {
      const { data } = yield* EvalsConfig;
      return JobQueue.layerAt(data.catalog);
    })
  );
}

/** What was seen of a job's unit and folder. */
export interface Seen {
  /** How many of its total its folder shows done; undefined when it has no folder to count. */
  readonly done: number | undefined;
  /** Whether its unit is running now. */
  readonly running: boolean;
}

/**
 * What a job becomes, from what was seen of it: a queued or stopped job whose unit runs is
 * running; a running job whose unit was seen and has ended is done when its count is reached, else
 * stopped. A queued or stopped job whose count grew while its unit was not seen running ran
 * between two looks, and ended the same way. Otherwise a job changes only by hand. Empty: nothing
 * changes but the count.
 */
export const settle = (
  job: Pick<Job, "done" | "status" | "total" | "unitSeen">,
  seen: Seen
): Pick<JobFields, "status"> & { readonly unitSeen?: boolean } => {
  const waiting = job.status === "queued" || job.status === "stopped";
  if (seen.running && waiting) {
    return { status: "running", unitSeen: true };
  }
  if (seen.running) {
    return job.unitSeen ? {} : { unitSeen: true };
  }
  const complete =
    job.total !== null && seen.done !== undefined && seen.done >= job.total;
  const ranUnseen =
    waiting &&
    job.done !== null &&
    seen.done !== undefined &&
    seen.done > job.done;
  if (ranUnseen) {
    return { status: complete ? "done" : "stopped", unitSeen: true };
  }
  if (job.status !== "running" || !job.unitSeen) {
    return {};
  }
  return { status: complete ? "done" : "stopped" };
};

const JUDGED = "judge.json";

/** How many of a job's things its folder shows done: a round's judged runs, a study's notes. */
const countDone = Effect.fn("countDone")(function* (job: Job) {
  const { data } = yield* EvalsConfig;
  const fs = yield* FileSystem.FileSystem;
  if (job.dir === null || job.kind === "other") {
    return;
  }
  const at =
    job.kind === "read"
      ? path.join(data.root, job.dir, "notes")
      : path.join(data.root, job.dir);
  if (!(yield* fs.exists(at))) {
    return 0;
  }
  const files = yield* fs.readDirectory(at, {
    recursive: job.kind === "round",
  });
  return files.filter((f) =>
    job.kind === "read" ? f.endsWith(".json") : path.basename(f) === JUDGED
  ).length;
});

/**
 * Follows every queued, running and stopped job (a round resumes): its unit's state and its folder's count, into the queue.
 * A `read` job that ends is read into the catalog. A unit systemd cannot say anything of leaves
 * its job as it was, said once on the console.
 */
export const refreshJobs = Effect.fn("refreshJobs")(function* () {
  const queue = yield* JobQueue;
  const units = yield* SystemdUnits;
  for (const job of yield* queue.list) {
    if (!isFollowed(job.status)) {
      continue;
    }
    const done = yield* countDone(job);
    const running =
      job.unit === null
        ? Option.some(false)
        : yield* units.running(job.unit).pipe(
            Effect.tapError((e) => Console.error(e.message)),
            // systemd unreachable (an agent's shell without XDG_RUNTIME_DIR): judge nothing.
            Effect.option
          );
    if (Option.isNone(running)) {
      continue;
    }
    const next = settle(job, { done, running: running.value });
    const changed = next.status !== undefined || next.unitSeen !== undefined;
    if (changed || (done !== undefined && done !== job.done)) {
      const after = yield* queue.set(job.id, { ...next, done });
      if (
        after.kind === "read" &&
        after.dir !== null &&
        (after.status === "done" || after.status === "stopped")
      ) {
        yield* backfill(after.dir);
      }
    }
  }
});

const pad = (value: string | number | null | undefined, width: number) =>
  String(value ?? "").padEnd(width);

/** Prints the queue: running, queued by priority, then what ended. */
export const printQueue = Effect.fn("printQueue")(function* () {
  const queue = yield* JobQueue;
  const now = yield* Clock.currentTimeMillis;
  for (const job of yield* queue.list) {
    const progress =
      job.total === null ? (job.done ?? "") : `${job.done ?? 0}/${job.total}`;
    const when = job.ended ?? job.started ?? job.created;
    const ago = Math.round((now - Date.parse(when)) / 3_600_000);
    yield* Console.log(
      `${pad(job.status, 8)} p${job.priority} ${pad(job.id, 28)} ${pad(job.kind, 5)} ${pad(progress, 11)} ${pad(job.estimate === null ? "" : `~${job.estimate}pt`, 7)} ${pad(`${ago}h`, 5)} ${job.title}`
    );
  }
});
