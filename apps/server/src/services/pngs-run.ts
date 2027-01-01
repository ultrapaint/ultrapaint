import type { OtherPng, PagePngsProgress } from "@ultrapaint/contracts/pages";
import {
  type PagePngsPlace,
  pagePngsPlace,
  pagePngsSettings,
} from "@ultrapaint/contracts/settings";
import { Effect, FileSystem, Path, Predicate, Schema, Stream } from "effect";
import { EventBus } from "../events.ts";
import { makeWalk } from "../fs-walk.ts";
import { hashBytes } from "../hash.ts";
import { OpenProject, ProjectManager } from "../project.ts";
import { PageBriefs } from "./page-briefs.ts";
import { isCompanionFile } from "./page-companions.ts";
import { type Other, PagePngs } from "./page-pngs.ts";
import { ProjectPaths, within } from "./project-paths.ts";
import { Screenshots } from "./screenshots.ts";
import { PAGE_PNGS_DIR, Storage } from "./storage.ts";

const Place = Schema.Literals(["computer", "off", "repository"]);

/** What `ultrapaint pngs` asks of the project's server. */
export const PngsAsked = Schema.Struct({
  /** The folder the command runs in, which the files of `replace` are named from. */
  cwd: Schema.String,
  /** Where the PNGs are to be kept from now on; absent to leave them where they are. */
  keep: Schema.optional(Place),
  redraw: Schema.Boolean,
  /** The files Ultrapaint did not save that the person said yes to, as they wrote them. */
  replace: Schema.Array(Schema.String),
});
export type PngsAsked = typeof PngsAsked.Type;

/** One file a run changed, absolute. */
const ChangedFile = Schema.Struct({
  did: Schema.Literals(["added", "changed", "moved", "removed"]),
  file: Schema.String,
  /** Where one that `moved` was. */
  from: Schema.optional(Schema.String),
});
export type ChangedFile = typeof ChangedFile.Type;

/** What a run answers, every path absolute. */
export const PngsAnswer = Schema.Struct({
  /** What the run changed; absent for one that only read. */
  changed: Schema.optional(Schema.Array(ChangedFile)),
  counts: Schema.Struct({
    earlier: Schema.Int,
    upToDate: Schema.Int,
    waiting: Schema.Int,
  }),
  /** How many of Ultrapaint's are still in the other place. */
  elsewhere: Schema.Int,
  /** The folder the PNGs are in; absent while they are off. */
  folder: Schema.optional(Schema.String),
  /** Whether the project is in a git repository, where what changed is there to commit. */
  git: Schema.Boolean,
  /** The PNGs Ultrapaint did not save. */
  others: Schema.Array(Schema.String),
  place: Place,
  /** The project's own folder, which the designs are in. */
  root: Schema.String,
  /** What the project keeps on this computer only, which is never committed. */
  stateDir: Schema.String,
  /** The pages whose PNG was to be drawn and was not, and why. */
  undrawn: Schema.Array(
    Schema.Struct({ page: Schema.String, reason: Schema.String })
  ),
  /** The pages that do not read and have no PNG. */
  unread: Schema.Array(Schema.String),
  /** How many PNGs Ultrapaint saved are there, in either place. */
  written: Schema.Int,
});
export type PngsAnswer = typeof PngsAnswer.Type;

/** How far the drawing is, and who draws. */
const PngsProgress = Schema.Struct({
  done: Schema.Int,
  editor: Schema.Boolean,
  total: Schema.Int,
});
export type PngsProgress = typeof PngsProgress.Type;

/** One line of the route's answer: how far it is, and in the end the answer or why there is none. */
export const PngsLine = Schema.Union([
  Schema.Struct({ progress: PngsProgress }),
  Schema.Struct({ answer: PngsAnswer }),
  Schema.Struct({ refused: Schema.String }),
]);
export type PngsLine = typeof PngsLine.Type;

/** The run could not do its work, and says why. */
export class PngsRefused extends Schema.TaggedError<PngsRefused>()(
  "PngsRefused",
  { message: Schema.String }
) {}

/** What each file says, by its hash. */
type Snapshot = ReadonlyMap<string, string>;

/** The files two snapshots tell apart, by name. */
export const changedBetween = (
  before: Snapshot,
  after: Snapshot,
  /** The same page's file in the other place, for one that moved. */
  otherPlaceOf: (file: string) => string | undefined
): readonly ChangedFile[] => {
  const gone = new Set([...before.keys()].filter((file) => !after.has(file)));
  const changed: ChangedFile[] = [];
  for (const [file, hash] of after) {
    const had = before.get(file);
    if (had === hash) {
      continue;
    }
    const from = otherPlaceOf(file);
    if (had !== undefined) {
      changed.push({ did: "changed", file });
    } else if (from !== undefined && gone.delete(from)) {
      changed.push({ did: "moved", file, from });
    } else {
      changed.push({ did: "added", file });
    }
  }
  for (const file of gone) {
    changed.push({ did: "removed", file });
  }
  return changed.sort((a, b) => (a.file < b.file ? -1 : 1));
};

/**
 * `ultrapaint pngs` on the project's server (ADR 0009): where the pages' PNGs are kept and how
 * they stand, the place changed as Settings › Sources changes it, and the PNGs brought up to date
 * as Redraw all does. The rules are `PagePngs`'s: this only puts the steps in order, and tells
 * every file they changed.
 *
 * The files the person said yes to are found, as they are then, before anything changes, so a
 * name that is none of them changes nothing. A new place is another `PagePngs`, which is there
 * once the settings are saved: it is the one asked from then on, and the PNGs of the old place
 * are brought to it before any is drawn and before the answer.
 */
export const makePngsRun = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const manager = yield* ProjectManager;
  const project = yield* OpenProject;
  const storage = yield* Storage;
  const screenshots = yield* Screenshots;
  const events = yield* EventBus;
  const walk = makeWalk(fs, path);
  const pngs = project.service(PagePngs);

  /** The project open now: its folder, its designs, and what is kept on this computer. */
  const where = Effect.gen(function* () {
    const { root, settings } = yield* project.service(ProjectPaths)((paths) =>
      Effect.succeed({ root: paths.root, settings: paths.settings })
    );
    const stateDir = yield* storage.stateDir;
    return {
      computer: path.join(stateDir, PAGE_PNGS_DIR),
      designs: path.join(root, settings.designsDir),
      root,
      stateDir,
    };
  });

  /**
   * The settings in force, read each time they are needed: a name or a reference changed since
   * does not open the project again, so those it was opened with may be old.
   */
  const settingsNow = Effect.flatMap(manager.info, ({ settings }) =>
    settings === undefined
      ? project.service(ProjectPaths)((paths) => Effect.succeed(paths.settings))
      : Effect.succeed(settings)
  );

  /** What the files a run may change say: the pages' companions in both places, the settings. */
  const snapshot = Effect.gen(function* () {
    const { computer, designs } = yield* where;
    const { configPath } = yield* storage.info;
    const found = yield* Effect.forEach([computer, designs], (dir) =>
      walk(dir, {
        includeFile: isCompanionFile,
        skipDir: (name) => name.startsWith(".") || name === "node_modules",
      })
    );
    const files = [...found.flat(), ...(configPath ? [configPath] : [])];
    const hashes = new Map<string, string>();
    for (const file of files) {
      // One that went since it was listed is not there.
      const bytes = yield* Effect.option(fs.readFile(file));
      if (bytes._tag === "Some") {
        hashes.set(file, hashBytes(bytes.value));
      }
    }
    return hashes as Snapshot;
  });

  /**
   * A file by the real path of its folder and its own name: one that is a link is replaced itself,
   * never what it leads to, so two links to one picture stay two files.
   */
  const realPath = (file: string) =>
    fs.realPath(path.dirname(file)).pipe(
      Effect.map((dir) => path.join(dir, path.basename(file))),
      // In a folder that is not there, it is none of the PNGs, and told as such.
      Effect.orElseSucceed(() => file)
    );

  /** The files `names` names, as they are now; refused when one is none of `place`'s others. */
  const namedOthers = Effect.fnUntraced(function* (
    { cwd, replace }: PngsAsked,
    place: "computer" | "repository"
  ) {
    if (replace.length === 0) {
      return [];
    }
    const { root } = yield* where;
    const others = yield* pngs((p) => p.othersIn(place));
    const byPath = new Map<string, Other>();
    for (const other of others) {
      byPath.set(yield* realPath(other.abs), other);
    }
    const named: OtherPng[] = [];
    const unknown: string[] = [];
    for (const name of replace) {
      // As it is written from the folder the command runs in, or else from the project's.
      const other =
        byPath.get(yield* realPath(path.resolve(cwd, name))) ??
        byPath.get(yield* realPath(path.resolve(root, name)));
      if (other === undefined) {
        unknown.push(name);
      } else {
        named.push({ file: other.file, seen: other.seen });
      }
    }
    if (unknown.length > 0) {
      const there = others.map(({ abs }) => `- ${path.relative(cwd, abs)}`);
      return yield* new PngsRefused({
        message: [
          `--replace names no PNG Ultrapaint did not save: ${unknown.join(", ")}. Nothing was changed.`,
          ...(there.length === 0
            ? ["There is none under a page's name."]
            : ["Those it did not save:", ...there]),
        ].join("\n"),
      });
    }
    return named;
  });

  /** Saves the place as Settings does, and waits for the project to be open with it. */
  const keepIn = Effect.fnUntraced(function* (place: PagePngsPlace) {
    const { configPath } = yield* storage.info;
    const refuse = (why: string) =>
      new PngsRefused({
        message: `${configPath ?? "The settings"} could not be saved: ${why}. No PNG was drawn or moved.`,
      });
    if (configPath !== undefined) {
      // A write replaces the file, which a file that is only to be read does not stop.
      yield* fs
        .access(configPath, { writable: true })
        .pipe(Effect.mapError(() => refuse("it may not be written to")));
    }
    // Whole even when the command goes away meanwhile: saved, and the project open with it.
    const { ok, problems } = yield* manager
      .update(pagePngsSettings(place))
      .pipe(
        Effect.uninterruptible,
        // A settings file that cannot be written is a defect of the settings service's.
        Effect.catchDefect((defect) =>
          refuse(Predicate.isError(defect) ? defect.message : String(defect))
        )
      );
    if (!ok) {
      return yield* refuse(problems.join("; "));
    }
  });

  /** The same page's file in the other of the two places; of no file in neither. */
  const otherPlace = (computer: string, designs: string) => (file: string) => {
    for (const [here, there] of [
      [computer, designs],
      [designs, computer],
    ] as const) {
      if (within(path, here, file)) {
        return path.join(there, path.relative(here, file));
      }
    }
  };

  const told = Effect.gen(function* () {
    const { root, stateDir } = yield* where;
    const kept = yield* pngs((p) => p.kept);
    const { elsewhere, state, unread } = yield* pngs((p) => p.report);
    const { gitRepository } = yield* manager.info;
    return {
      counts: {
        earlier: state.earlier,
        upToDate: state.upToDate,
        waiting: state.waiting,
      },
      elsewhere,
      ...(kept.place !== "off" && { folder: path.resolve(root, kept.folder) }),
      git: gitRepository === true,
      others: state.others.map(({ file }) => path.resolve(root, file)),
      place: kept.place,
      root,
      stateDir,
      undrawn: [],
      unread: unread.map((file) => path.resolve(root, file)),
      written: state.written,
    } satisfies PngsAnswer;
  });

  /** The place changed, the PNGs brought up to date there, and each file that did. */
  const change = Effect.fnUntraced(function* (
    asked: PngsAsked,
    place: PagePngsPlace
  ) {
    const { computer, designs, root } = yield* where;
    const replace = place === "off" ? [] : yield* namedOthers(asked, place);
    const before = yield* snapshot;
    const moves = place !== pagePngsPlace(yield* settingsNow);
    if (moves) {
      yield* keepIn(place);
    }
    const undrawn = yield* pngs((p) =>
      p.catchUp({ earlier: asked.redraw, replace })
    );
    if (moves) {
      // A page's brief says whether its PNG is beside it.
      yield* project.service(PageBriefs)((briefs) => briefs.refresh);
    }
    const answer = yield* told;
    if (answer.place !== place) {
      return yield* new PngsRefused({
        message: "The settings were changed again meanwhile. Run this again.",
      });
    }
    return {
      ...answer,
      changed: changedBetween(
        before,
        yield* snapshot,
        otherPlace(computer, designs)
      ),
      undrawn: undrawn.map(({ page, reason }) => ({
        page: path.resolve(root, page),
        reason,
      })),
    } satisfies PngsAnswer;
  });

  const run = Effect.fnUntraced(function* (asked: PngsAsked) {
    if ((yield* storage.info).mode === "ephemeral") {
      return yield* new PngsRefused({
        message:
          "This project is not saved yet. Save it in the editor first, then run this again.",
      });
    }
    const place = asked.keep ?? pagePngsPlace(yield* settingsNow);
    if (place === "off" && asked.redraw) {
      return yield* new PngsRefused({
        message:
          "PNGs are off, so there is none to redraw. Say where to keep them too: --keep repository, or --keep computer.",
      });
    }
    return asked.keep === undefined && !asked.redraw
      ? yield* told
      : yield* change(asked, place);
  });

  /** Runs it, telling how far the drawing is as it goes. */
  return Effect.fn("PngsRun")(function* (
    asked: PngsAsked,
    tell: (progress: PngsProgress) => Effect.Effect<void>
  ) {
    const say = Effect.fnUntraced(function* ({
      done,
      total,
    }: PagePngsProgress) {
      // An editor that is open draws, and else the server's browser (ADR 0008).
      const editors = yield* Stream.runHead(screenshots.editors);
      const editor = editors._tag === "Some" && editors.value > 0;
      yield* tell({ done, editor, total });
    });
    yield* events.subscribe("pagePngs").pipe(
      Stream.runForEach(({ redrawing }) =>
        redrawing === null ? Effect.void : say(redrawing)
      ),
      Effect.forkScoped({ startImmediately: true })
    );
    return yield* run(asked).pipe(
      Effect.catchTags({
        ForbiddenPath: ({ message }) => new PngsRefused({ message }),
        NotConfigured: () =>
          new PngsRefused({
            message:
              "The project's folder could not be opened by its server. Open it in the editor to see why.",
          }),
      })
    );
  }, Effect.scoped);
});
