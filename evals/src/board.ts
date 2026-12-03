/**
 * The lab's board (ADR 0199): on one page, the week's quota against the person's stop, what runs
 * now and how far it is, what is queued next, what ended, how much of each source no study has
 * read, what was read of each source (its aspects), and the gaps waiting for a round. Written to
 * `reports/board.html` in the data directory, and with `--publish` shown in the person's HQ, the
 * same page changed in place when something on it changed, and at least every half hour so its
 * time says the timer still runs.
 *
 *   pnpm evals board [--publish]
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { Console, DateTime, Effect, FileSystem, Option, Schema } from "effect";
import { Catalog, type Count, type Coverage } from "./catalog.ts";
import { EvalsConfig } from "./config.ts";
import { GAP_STATUSES, loadGaps } from "./gap.ts";
import { Hq } from "./hq.ts";
import { isActive, type Job, JobQueue, refreshJobs } from "./job-queue.ts";
import { readJson, writeJson, writeText } from "./layout.ts";
import { Quota, type Usage } from "./quota.ts";

interface GapLine {
  readonly id: string;
  readonly title: string;
}

export interface BoardData {
  readonly counts: readonly Count[];
  readonly coverage: readonly Coverage[];
  readonly gaps: {
    readonly byStatus: Readonly<Partial<Record<string, number>>>;
    /** Waiting for a round. */
    readonly open: readonly GapLine[];
    /** In a round now. */
    readonly testing: readonly GapLine[];
  };
  readonly jobs: readonly Job[];
  readonly quota: {
    /** The person's stop: the percent of the week the lab may use, once set. */
    readonly stop?: number | undefined;
    /** Undefined when Claude's usage could not be read. */
    readonly usage?: Usage | undefined;
  };
}

const TITLE = "Ultrapaint lab";
/** How long the page in HQ may go unchanged: past it, it is shown again for its time. */
const REPUBLISH_MS = 30 * 60 * 1000;
const RECENT = 8;
/**
 * Sequential, one hue, light to dark: a cell's share of its source read for an aspect. Each step
 * is a class (`q0`…`q5`) with its own background and text in each mode, the dark steps chosen
 * against the dark surface rather than flipped.
 */
const SHARE_STEPS = 6;

const STATUS_LABEL: Readonly<Record<Job["status"], string>> = {
  done: "✓ Done",
  dropped: "– Dropped",
  failed: "✕ Failed",
  queued: "Queued",
  running: "● Running",
  stopped: "❚❚ Stopped",
};

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const number = (n: number) => n.toLocaleString("en-GB");
const day = (iso: string | null) =>
  iso === null ? "" : `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

const progressOf = (job: Job) => {
  if (job.total === null || job.total === 0) {
    return job.done === null ? "" : `${number(job.done)} done`;
  }
  const done = Math.min(job.done ?? 0, job.total);
  const share = Math.round((done / job.total) * 100);
  return `<div class="meter" role="img" aria-label="${done} of ${job.total}"><span style="width:${share}%"></span></div><span class="num">${number(done)} / ${number(job.total)} · ${share}%</span>`;
};

const scopeOf = (job: Job) =>
  [
    job.source,
    job.aspects.length > 0 ? job.aspects.join(", ") : null,
    job.total === null
      ? null
      : `${number(job.total)} ${job.kind === "round" ? "runs" : "items"}`,
  ]
    .filter((p) => p !== null)
    .join(" · ");

const points = (job: Job) =>
  [
    job.spent === null ? null : `${job.spent} pt spent`,
    job.estimate === null ? null : `~${job.estimate} pt`,
  ]
    .filter((p) => p !== null)
    .join(" of ");

/** A job as one entry of a list: its status and when, what it is, and how far it got. */
const jobEntry = (job: Job, when: string) => {
  const facts = [
    job.id,
    job.kind,
    scopeOf(job),
    points(job),
    job.note === null ? "" : job.note,
  ].filter((f) => f !== "");
  const progress = job.status === "queued" ? "" : progressOf(job);
  return `<li class="job">
    <div class="job-head"><span class="status s-${job.status}">${STATUS_LABEL[job.status]}</span><span class="sub num">${when}</span></div>
    <div class="job-title">${escapeHtml(job.title)}</div>
    <div class="sub">${facts.map(escapeHtml).join(" · ")}</div>
    ${progress === "" ? "" : `<div class="progress">${progress}</div>`}
  </li>`;
};

const jobList = (
  jobs: readonly Job[],
  when: (job: Job) => string,
  empty: string
) =>
  jobs.length === 0
    ? `<p class="empty">${empty}</p>`
    : `<ul class="jobs">${jobs.map((j) => jobEntry(j, when(j))).join("")}</ul>`;

/** Per source: its items, how many some study read, how many are fresh. */
const sourcesOf = (counts: readonly Count[]) => {
  const bySource = new Map<
    string,
    { items: number; kind: string; read: number }
  >();
  for (const c of counts) {
    const was = bySource.get(c.source);
    bySource.set(c.source, {
      items: (was?.items ?? 0) + c.items,
      kind: was === undefined ? c.kind : `${was.kind}, ${c.kind}`,
      read: (was?.read ?? 0) + c.read,
    });
  }
  return [...bySource.entries()]
    .map(([source, c]) => ({ source, ...c, fresh: c.items - c.read }))
    .sort((a, b) => b.fresh - a.fresh || a.source.localeCompare(b.source));
};

const backlog = (counts: readonly Count[]) => {
  const rows = sourcesOf(counts)
    .map((s) => {
      const share = s.items === 0 ? 0 : Math.round((s.read / s.items) * 100);
      return `<tr><td><b>${escapeHtml(s.source)}</b><div class="sub">${escapeHtml(s.kind)}</div></td>
        <td class="num wide">${number(s.items)}</td><td class="num wide">${number(s.read)}</td>
        <td class="num"><b>${number(s.fresh)}</b></td>
        <td class="progress"><div class="meter" role="img" aria-label="${share}% read"><span style="width:${share}%"></span></div><span class="num">${share}% read</span></td></tr>`;
    })
    .join("");
  return `<table><thead><tr><th>Source</th><th class="num wide">Items</th><th class="num wide">Read</th><th class="num">Fresh</th><th>Read so far</th></tr></thead><tbody>${rows}</tbody></table>`;
};

const shareStep = (share: number) =>
  Math.min(SHARE_STEPS - 1, Math.floor(share * SHARE_STEPS));

/** Rows the sources, columns the aspects most read: each cell the share of the source read for it. */
const aspectMatrix = (
  counts: readonly Count[],
  coverage: readonly Coverage[]
) => {
  const bySource = sourcesOf(counts);
  const totals = new Map(bySource.map((s) => [s.source, s.items]));
  const byAspect = new Map<string, number>();
  for (const c of coverage) {
    byAspect.set(c.aspect, (byAspect.get(c.aspect) ?? 0) + c.items);
  }
  const aspects = [...byAspect.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([a]) => a);
  const cell = new Map(
    coverage.map((c) => [`${c.source}\u0000${c.aspect}`, c.items])
  );
  const sources = bySource.map((s) => s.source);
  if (aspects.length === 0) {
    return `<p class="empty">No study's notes have been read into the catalog yet: <code>pnpm evals catalog backfill</code>.</p>`;
  }
  const head = aspects
    .map((a) => `<th class="aspect"><span>${escapeHtml(a)}</span></th>`)
    .join("");
  const rows = sources
    .map((source) => {
      const total = totals.get(source) ?? 0;
      const cells = aspects
        .map((aspect) => {
          const read = cell.get(`${source}\u0000${aspect}`) ?? 0;
          const share = total === 0 ? 0 : read / total;
          const label = `${source} · ${aspect}: ${number(read)} of ${number(total)} read`;
          return read === 0
            ? `<td class="cell none" title="${escapeHtml(label)}">–</td>`
            : `<td class="cell q${shareStep(share)}" title="${escapeHtml(label)}">${Math.round(share * 100)}</td>`;
        })
        .join("");
      return `<tr><th class="row">${escapeHtml(source)}</th>${cells}</tr>`;
    })
    .join("");
  return `<div class="scroll"><table class="matrix"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
  <p class="sub">Percent of each source's items that some study or capture read for the aspect. Hover a cell for the count. <code>pnpm evals catalog fresh --aspect &lt;aspect&gt;</code> lists the ones still to read.</p>`;
};

const tile = (label: string, value: string, note = "", extra = "") =>
  `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div>${extra}${note === "" ? "" : `<div class="sub">${note}</div>`}</div>`;

/** The week's quota as used against the person's stop: a meter whose mark is the stop. */
const quotaTile = (quota: BoardData["quota"]) => {
  const { stop, usage } = quota;
  if (usage === undefined) {
    return tile(
      "Week's quota",
      "–",
      "Claude's usage could not be read: is the person signed in to Claude here?"
    );
  }
  const used = Math.round(usage.week);
  const left = stop === undefined ? undefined : Math.max(0, stop - used);
  const notes = [
    stop === undefined
      ? "no stop set: <code>pnpm evals queue stop &lt;percent&gt;</code>"
      : `${left === 0 ? "⚠ at the stop" : `${left} pt to the stop`} at ${stop}%`,
    usage.fiveHours === undefined
      ? null
      : `5 h: ${Math.round(usage.fiveHours)}%`,
    usage.weekResets === undefined ? null : `resets ${day(usage.weekResets)}`,
  ].filter((n) => n !== null);
  const mark =
    stop === undefined
      ? ""
      : `<i class="stop" style="left:${Math.min(stop, 100)}%"></i>`;
  const meter = `<div class="meter quota${left === 0 ? " over" : ""}" role="img" aria-label="${used}% of the week used${stop === undefined ? "" : `, stop at ${stop}%`}"><span style="width:${Math.min(used, 100)}%"></span>${mark}</div>`;
  return tile("Week's quota", `${used}%`, notes.join(" · "), meter);
};

/** The jobs as the board splits them: running, queued, and the latest to end. */
const jobsBy = (jobs: readonly Job[]) => ({
  ended: jobs.filter((j) => !isActive(j.status)).slice(0, RECENT),
  queued: jobs.filter((j) => j.status === "queued"),
  running: jobs.filter((j) => j.status === "running"),
});

const gapList = (gaps: readonly GapLine[]) =>
  gaps.length === 0
    ? ""
    : `<ul class="gaps">${gaps.map((g) => `<li><b>${escapeHtml(g.id)}</b> ${escapeHtml(g.title)}</li>`).join("")}</ul>`;

/** The board as a page of its own: no script, no outside file. */
export const renderBoard = (board: BoardData, at: string) => {
  const { ended, queued, running } = jobsBy(board.jobs);
  const fresh = sourcesOf(board.counts).reduce((n, s) => n + s.fresh, 0);
  const queuedPoints = queued.reduce((n, j) => n + (j.estimate ?? 0), 0);
  const gapCounts = GAP_STATUSES.map(
    (s) => `${number(board.gaps.byStatus[s] ?? 0)} ${s}`
  ).join(" · ");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE}</title>
<style>
/* The board's own names: HQ's theme sets --muted, --card and --warn for its own use, so the page
   never declares those. Where HQ's theme is there, its colours and face are taken; alone, the fallbacks. */
:root { color-scheme: light dark; --board-bg:var(--background, #fbfbfa); --board-fg:var(--foreground, #1c1c1b);
  --board-muted:var(--muted-foreground, #6b6b68); --board-line:var(--border, #e7e7e7); --board-card:var(--card, #ffffff);
  --board-track:#e3eefc; --board-fill:#2370cd; --board-good:#006c10; --board-warn:#9a6700; --board-bad:#c42b2c; }
@media (prefers-color-scheme: dark) { :root { --board-bg:var(--background, #141414); --board-fg:var(--foreground, #ececea);
  --board-muted:var(--muted-foreground, #a3a3a0); --board-line:var(--border, #303030); --board-card:var(--card, #1c1c1c);
  --board-track:#1d2c42; --board-fill:#519ced; --board-good:#53c556; --board-warn:#fbb315; --board-bad:#f07071; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--board-bg); color:var(--board-fg); font:14px/1.45 var(--typeface-sans, system-ui, -apple-system, "Segoe UI", sans-serif); }
main { max-width:1120px; margin:0 auto; padding:24px 20px 64px; }
h1 { font-size:22px; margin:0; } h2 { font-size:16px; margin:32px 0 10px; }
header { display:flex; justify-content:space-between; align-items:baseline; gap:12px; flex-wrap:wrap; }
.sub, .empty { color:var(--board-muted); font-size:12.5px; } .empty { margin:4px 0; }
.tiles { display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:12px; margin-top:20px; }
.tile { background:var(--board-card); border:1px solid var(--board-line); border-radius:10px; padding:12px 14px; }
.tile .label { color:var(--board-muted); font-size:12.5px; } .tile .value { font-size:24px; font-weight:600; font-variant-numeric:tabular-nums; }
table { width:100%; border-collapse:collapse; background:var(--board-card); border:1px solid var(--board-line); border-radius:10px; overflow:hidden; }
th, td { text-align:left; padding:8px 10px; border-bottom:1px solid var(--board-line); vertical-align:top; }
th { font-weight:500; color:var(--board-muted); font-size:12.5px; } tr:last-child td, tr:last-child th { border-bottom:0; }
.num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
.progress { min-width:140px; } .progress .num { display:block; text-align:left; color:var(--board-muted); font-size:12.5px; margin-top:4px; }
ul.jobs { list-style:none; margin:0; padding:0; background:var(--board-card); border:1px solid var(--board-line); border-radius:10px; }
li.job { padding:10px 14px; border-bottom:1px solid var(--board-line); } li.job:last-child { border-bottom:0; }
.job-head { display:flex; justify-content:space-between; gap:12px; } .job-title { font-weight:600; margin:2px 0; }
li.job .progress { margin-top:8px; max-width:420px; }
@media (max-width: 640px) { .wide { display:none; } main { padding:16px 12px 48px; } }
.meter { height:8px; border-radius:4px; background:var(--board-track); overflow:hidden; }
.meter span { display:block; height:100%; background:var(--board-fill); border-radius:4px; }
.meter.quota { position:relative; margin:6px 0 2px; overflow:visible; } .meter.over span { background:var(--board-warn); }
.meter .stop { position:absolute; top:-3px; width:2px; height:14px; margin-left:-1px; background:var(--board-fg); }
.status { white-space:nowrap; font-weight:500; } .s-running { color:var(--board-fill); } .s-done { color:var(--board-good); }
.s-stopped { color:var(--board-warn); } .s-failed { color:var(--board-bad); } .s-queued, .s-dropped { color:var(--board-muted); }
.scroll { overflow-x:auto; border-radius:10px; }
.matrix th.aspect { height:110px; vertical-align:bottom; padding:6px 2px; }
.matrix th.aspect span { writing-mode:vertical-rl; transform:rotate(180deg); white-space:nowrap; }
.matrix th.row { white-space:nowrap; color:var(--board-fg); font-weight:500; }
.matrix td.cell { text-align:center; padding:6px 2px; min-width:34px; font-size:12px; font-variant-numeric:tabular-nums;
  border:2px solid var(--board-card); } .matrix td.none { color:var(--board-muted); }
.q0 { background:#cce3fd; color:#0b0b0b; } .q1 { background:#9dc8f7; color:#0b0b0b; } .q2 { background:#6aabf1; color:#0b0b0b; }
.q3 { background:#338ced; color:#0b0b0b; } .q4 { background:#2370cd; color:#ffffff; } .q5 { background:#0f4a96; color:#ffffff; }
@media (prefers-color-scheme: dark) {
  .q0 { background:#16305a; color:#ffffff; } .q1 { background:#1b437c; color:#ffffff; } .q2 { background:#20589f; color:#ffffff; }
  .q3 { background:#2f74c6; color:#ffffff; } .q4 { background:#64a2e8; color:#0b0b0b; } .q5 { background:#a8cdf6; color:#0b0b0b; } }
code { font-size:12px; } ul.gaps { margin:8px 0 0; padding-left:18px; columns:2 320px; } ul.gaps li { margin:2px 0; }
h3 { font-size:13.5px; margin:16px 0 0; }
</style></head><body><main>
<header><h1>${TITLE}</h1><span class="sub">Updated ${day(at)} UTC · refreshed every 2 minutes while the board timer runs</span></header>
<div class="tiles">
${quotaTile(board.quota)}
${tile("Running now", number(running.length), running.map((j) => escapeHtml(j.id)).join(", "))}
${tile("Queued", number(queued.length), queuedPoints === 0 ? "" : `~${number(queuedPoints)} pt of quota`)}
${tile("Fresh items", number(fresh), "no study has read them")}
${tile("Gaps open", number((board.gaps.byStatus.open ?? 0) + (board.gaps.byStatus.testing ?? 0)), `${number(board.gaps.byStatus.testing ?? 0)} being tested`)}
</div>
<h2>Running now</h2>
${jobList(running, (j) => `since ${day(j.started)}`, "Nothing runs now.")}
<h2>Queued next</h2>
${jobList(queued, (j) => `p${j.priority}`, "Nothing is queued. <code>pnpm evals queue add</code> queues a job.")}
<h2>Ended</h2>
${jobList(ended, (j) => day(j.ended ?? j.created), "No job has ended yet.")}
<h2>Backlog: what no study has read</h2>
${backlog(board.counts)}
<h2>What was read of each source</h2>
${aspectMatrix(board.counts, board.coverage)}
<h2>Gaps</h2>
<p class="sub">${gapCounts}</p>
${board.gaps.testing.length === 0 ? "" : `<h3>In a round now</h3>${gapList(board.gaps.testing)}`}
${board.gaps.open.length === 0 ? "" : `<h3>Waiting for a round</h3>${gapList(board.gaps.open)}`}
</main></body></html>
`;
};

/** Everything on the board, after following the jobs' units and folders. */
export const boardData = Effect.fn("boardData")(function* () {
  yield* refreshJobs();
  const catalog = yield* Catalog;
  const queue = yield* JobQueue;
  const quota = yield* Quota;
  const gaps = yield* loadGaps();
  const byStatus: Partial<Record<string, number>> = {};
  for (const g of gaps) {
    byStatus[g.status] = (byStatus[g.status] ?? 0) + 1;
  }
  const withStatus = (status: string) =>
    gaps
      .filter((g) => g.status === status)
      .map((g) => ({ id: g.id, title: g.title }))
      .sort((a, b) => a.id.localeCompare(b.id));
  const usage = yield* quota.usage.pipe(
    // The board shows the quota as unread; the rest of it still says what it knows.
    Effect.tapError((e) => Console.error(e.message)),
    Effect.option
  );
  return {
    counts: yield* catalog.counts,
    coverage: yield* catalog.coverage,
    gaps: {
      byStatus,
      open: withStatus("open"),
      testing: withStatus("testing"),
    },
    jobs: yield* queue.list,
    quota: {
      stop: Option.getOrUndefined(yield* queue.stop),
      usage: Option.getOrUndefined(usage),
    },
  } satisfies BoardData;
});

const Published = Schema.Struct({
  /** When it was last shown (ISO); older files have none. */
  at: Schema.optional(Schema.String),
  hash: Schema.String,
  id: Schema.String,
});

/**
 * Writes the board to `reports/board.html`; with `publish`, shows it in HQ when anything on it
 * changed since it was last shown there, or it was shown over half an hour ago
 * (`reports/board.json` keeps the page's id, what it showed and when). Gives the file's path.
 */
export const writeBoard = Effect.fn("writeBoard")(function* (publish: boolean) {
  const { data } = yield* EvalsConfig;
  const fs = yield* FileSystem.FileSystem;
  const board = yield* boardData();
  const now = yield* DateTime.now;
  const at = DateTime.formatIso(now);
  const html = renderBoard(board, at);
  const file = path.join(data.root, "reports", "board.html");
  yield* writeText(file, html);
  if (!publish) {
    return file;
  }
  const state = path.join(data.root, "reports", "board.json");
  const before = (yield* fs.exists(state))
    ? yield* readJson(Published, state)
    : undefined;
  const hash = createHash("sha256").update(JSON.stringify(board)).digest("hex");
  const shownAgo =
    before?.at === undefined
      ? Number.POSITIVE_INFINITY
      : DateTime.toEpochMillis(now) - Date.parse(before.at);
  if (before?.hash === hash && shownAgo < REPUBLISH_MS) {
    return file;
  }
  const hq = yield* Hq;
  const { queued, running } = jobsBy(board.jobs);
  const shown = yield* hq.show({
    html,
    id: before?.id,
    summary: `${running.length} running, ${queued.length} queued: the lab's quota, jobs, backlog and what was read`,
    title: TITLE,
  });
  yield* writeJson(state, { at, hash, id: shown.id });
  if (shown.url !== undefined) {
    yield* Console.log(`The board is a new page in HQ: ${shown.url}`);
  }
  return file;
});
