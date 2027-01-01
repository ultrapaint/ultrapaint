import type { ForbiddenPath } from "@ultrapaint/contracts/errors";
import type {
  OtherPng,
  Page,
  PagePngsProgress,
  PagePngsRedrawn,
  PagePngsState,
} from "@ultrapaint/contracts/pages";
import { pagePngsPlace } from "@ultrapaint/contracts/settings";
import {
  Context,
  Effect,
  Exit,
  Fiber,
  FileSystem,
  Layer,
  Option,
  Path,
  Semaphore,
  Stream,
} from "effect";
import { makeWriteAtomic } from "../atomic-write.ts";
import { ServerConfig } from "../config.ts";
import { EventBus } from "../events.ts";
import { makeStamp } from "../file-stamp.ts";
import { layerMapOf, layerMapText } from "../layer-map.ts";
import {
  isFromEarlier,
  isOlderDrawing,
  marksOf,
  type PngMarks,
  sameRules,
  withMarks,
} from "../page-png.ts";
import {
  type CompanionsRemoved,
  followDesigns,
  keepOnly,
  makeCompanions,
  makePageReads,
  PNG_SUFFIX,
} from "./page-companions.ts";
import {
  type Drawings,
  makeDrawings,
  type PageDrawing,
  type PageRead,
  pageRead,
} from "./page-drawings.ts";
import { PagesService } from "./pages.ts";
import { ProjectPaths } from "./project-paths.ts";
import { pageShown, Screenshots } from "./screenshots.ts";
import { PAGE_PNGS_DIR, Storage } from "./storage.ts";

/** What one pass did, each PNG by its file. */
interface PngRefresh {
  readonly drawn: readonly string[];
  readonly removed: readonly string[];
  /** Pages whose PNG is out of date and could not be drawn: nothing could draw them. */
  readonly stale: readonly string[];
}

const NOTHING: PngRefresh = { drawn: [], removed: [], stale: [] };

/** What a PNG carries, as it was read when the file had this stamp. */
interface Known extends PngMarks {
  readonly stamp: string;
  /**
   * The key an earlier drawing's PNG in the repository is taken to have: that of its page as it
   * was when the file was first looked at.
   */
  readonly takenAs?: string;
}

/** Where a page's PNG is, and what a pass and Redraw all make of it. */
interface Looked {
  /** How its page is drawn now; null for a page that does not read, whose PNG stays. */
  readonly drawing: PageDrawing | null;
  /** Whether a pass draws it. */
  readonly due: boolean;
  /** Null for a page that does not read and has no PNG: the editor reports the page. */
  readonly state: "earlier" | "upToDate" | "waiting" | null;
}

/** Whether a page's PNG was drawn; else why not, and whether that `stops` the others too. */
type Outcome =
  | { readonly drawn: true }
  | {
      readonly drawn: false;
      readonly reason: string;
      readonly stops: boolean;
    };

const unread = (page: Page): Outcome => ({
  drawn: false,
  reason: `${page.file} could not be read.`,
  stops: false,
});

const SAYS_NO_LAYERS: Outcome = {
  drawn: false,
  reason:
    "The editor that is open is from an earlier version. Reload it, then redraw all again.",
  stops: true,
};

/** Which of two PNGs of a page is the later: the higher. */
const RANK = { earlier: 0, upToDate: 2, waiting: 1 } as const;

const meanwhile = (page: Page): Outcome => ({
  drawn: false,
  reason: `${page.file} got another PNG meanwhile, which was left as it is.`,
  stops: false,
});

/** A PNG Ultrapaint did not save, where it is. */
export interface Other extends OtherPng {
  readonly abs: string;
}

/** What Redraw all is to do for one page. */
interface ToRedraw {
  readonly abs: string;
  /** Those the person said yes to beside the page, which is kept on this computer. */
  readonly beside: readonly Other[];
  readonly drawing: PageDrawing | null;
  /** The one the person said yes to where the page's PNG goes, `seen` as it was then. */
  readonly over: Other | undefined;
  readonly page: Page;
}

/** A page whose PNG was to be drawn and was not: the file there, if any, is as it was. */
export interface Undrawn {
  /** The page's file, from the repository's root. */
  readonly page: string;
  readonly reason: string;
}

/** What is to be drawn again, and what was so far: the pages in `todo` are taken in order. */
interface Said {
  drawn: number;
  todo: readonly string[];
  readonly undrawn: Undrawn[];
}

const SETTINGS_CHANGED = "The settings changed before all were drawn.";

/** Which PNGs to bring up to date beside those missing or out of date. */
interface CatchUp {
  /** Those of an earlier version too, which a pass leaves in the repository. */
  readonly earlier: boolean;
  /** Those Ultrapaint did not save that the person said yes to. */
  readonly replace: readonly OtherPng[];
}

/** The PNGs as `ultrapaint pngs` tells them: the editor's counts, and what those leave out. */
interface PngsReport {
  /** How many Ultrapaint wrote are still in the other place and could come here. */
  readonly elsewhere: number;
  readonly state: PagePngsState;
  /** The files of the pages that do not read and have no PNG, which no count has. */
  readonly unread: readonly string[];
}

/** Where the PNGs of the pages are kept (ADR 0009), and the folder, absolute. */
export type PngsKept =
  | { readonly place: "off" }
  | { readonly folder: string; readonly place: "computer" | "repository" };

/**
 * A PNG of every page, where the project's settings keep them: in the repository, beside its
 * file, which anyone browsing the repository sees and a pull request shows as an image diff
 * (`pagePngs`); or on this computer only, in the project's state directory, in a folder that
 * mirrors the designs' (`localPagePngs`).
 *
 * The pictures are drawn by an open editor's preview, else by the server's browser (ADR 0008),
 * at the size of the page's frame, with the design's look (its components and design system). Each PNG
 * carries the key of what it was drawn from — the page's file, the components it draws, the design
 * system, the faces it could not have, the frame's size and the theme — and is drawn again only
 * when that changes: a page that did not change is never rewritten, so it never shows up as a
 * change. One drawn in every face stays when a face is lost, and one drawn in a fallback is
 * drawn again once the face is had. Each also says which `@font-face` rules of the repository's
 * stylesheets it was drawn in, and is drawn again when those had are others, unless something is
 * missing now that it may have been drawn in. A page changed when nothing can draw it keeps its
 * old picture until an editor opens. A PNG this service wrote whose page is gone is removed; a PNG
 * it did not write is touched by nothing but `redraw`, told to replace that file.
 *
 * Each also carries the drawing that made it, and its layer map (`layer-map.ts`), for
 * `ultrapaint inspect` to answer from the file alone. In the repository, one an earlier drawing
 * made is taken as drawn from its page as it is when this service first looks at it, on each
 * start, and drawn again once that changes: a new version writes no PNG over by itself, and
 * `redraw` draws them all. On this computer a pass draws them again, since no one reviews them.
 *
 * Opened in one place, the service brings here the PNGs it finds in the other, at once, or in a
 * server started for a command (`ServerConfig.quiet`) once one is asked for: each is written
 * here before it is removed there, and one that is not brought is tried again by the next pass.
 * In either place, those of pages gone are removed once every page has one: a page without may
 * be one of those under a new name, and its old picture the only one there is.
 *
 * A pass follows every change to the designs, so it reads only what was written since the one
 * before: a page's file and a PNG are each known by their stamp (`makeStamp`), and one that was
 * not written costs a `stat`.
 */
export class PagePngs extends Context.Service<
  PagePngs,
  {
    /**
     * Brings here the PNGs still in the other place and draws those to be drawn, telling how far
     * it is with `pagePngs`: those not drawn, and why. None while the PNGs are off.
     */
    readonly catchUp: (
      what: CatchUp
    ) => Effect.Effect<readonly Undrawn[], ForbiddenPath>;
    readonly kept: Effect.Effect<PngsKept, ForbiddenPath>;
    /**
     * The PNGs Ultrapaint did not save that a place has, whether or not it is the one in force:
     * told before the place changes, for the person's yes.
     */
    readonly othersIn: (
      place: "computer" | "repository"
    ) => Effect.Effect<readonly Other[], ForbiddenPath>;
    /**
     * Draws every PNG that is not up to date again, telling how far it is with `pagePngs`, and
     * replaces the PNGs Ultrapaint did not save that `replace` names, as they still are.
     */
    readonly redraw: (
      replace: readonly OtherPng[]
    ) => Effect.Effect<PagePngsRedrawn, ForbiddenPath>;
    /** Draws the pages whose PNG is missing or out of date, and removes those of pages gone. */
    readonly refresh: Effect.Effect<PngRefresh, ForbiddenPath>;
    /** Removes every PNG this service wrote, in either place: asked once the setting is off. */
    readonly remove: Effect.Effect<CompanionsRemoved, ForbiddenPath>;
    readonly report: Effect.Effect<PngsReport, ForbiddenPath>;
    readonly state: Effect.Effect<PagePngsState, ForbiddenPath>;
  }
>()("ultrapaint/server/PagePngs") {
  static readonly layer = Layer.effect(
    PagePngs,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const events = yield* EventBus;
      const paths = yield* ProjectPaths;
      const pages = yield* PagesService;
      const screenshots = yield* Screenshots;
      const storage = yield* Storage;
      const scope = yield* Effect.scope;
      const { quiet } = yield* ServerConfig;
      const drawingsNow = yield* makeDrawings;
      const writeAtomic = makeWriteAtomic(fs, path);
      const stampOf = makeStamp(fs);
      const { settings } = paths;

      const known = new Map<string, Known>();
      /** Those drawn since the project was opened by an editor that did not say their layers. */
      const withoutLayers = new Set<string>();
      /** How far the Redraw all under way is. */
      let redrawing: PagePngsProgress | null = null;
      const tell = (progress: PagePngsProgress | null) =>
        Effect.suspend(() => {
          redrawing = progress;
          return events.publish("pagePngs", { redrawing });
        });
      const reads = yield* makePageReads(pageRead);
      /** One pass, one Redraw all or one removal at a time. */
      const alone = (yield* Semaphore.make(1)).withPermits(1);

      const marksAt = Effect.fnUntraced(function* (abs: string) {
        // Stamped before it is read: a write made meanwhile is seen by the next pass.
        const stamp = yield* stampOf([abs]);
        const before = known.get(abs);
        if (before?.stamp === stamp) {
          return before;
        }
        const bytes = yield* Effect.option(fs.readFile(abs));
        const now: Known = { ...marksOf(Option.getOrNull(bytes)), stamp };
        known.set(abs, now);
        return now;
      });
      const isOurs = (abs: string) =>
        Effect.map(marksAt(abs), ({ key }) => key !== null);

      /** Whether the file is the one that was seen. */
      const isStill = ({ abs, seen }: Other) =>
        Effect.map(stampOf([abs]), (stamp) => stamp === seen);

      const inRepository = yield* makeCompanions(PNG_SUFFIX, isOurs);
      const localDir = Effect.map(storage.stateDir, (dir) =>
        path.join(dir, PAGE_PNGS_DIR)
      );
      const onThisComputer = yield* makeCompanions(
        PNG_SUFFIX,
        isOurs,
        localDir
      );
      type Place = typeof inRepository;
      /** Where the settings in force keep them; null while they are off. */
      const here: Place | null = {
        computer: onThisComputer,
        off: null,
        repository: inRepository,
      }[pagePngsPlace(settings)];
      const elsewhere = here === inRepository ? onThisComputer : inRepository;
      /** An unsaved session's state directory goes with it, and whatever is in it. */
      const isUnsaved = Effect.map(
        storage.target,
        ({ mode }) => mode === "ephemeral"
      );

      /** Whether every page has a PNG there, whoever saved it. */
      const isWhole = Effect.fnUntraced(function* (
        place: Place,
        all: readonly Page[]
      ) {
        for (const page of all) {
          const abs = yield* place.at(page);
          if (!((yield* isOurs(abs)) || (yield* place.isTheirs(abs)))) {
            return false;
          }
        }
        return true;
      });

      const kept: Effect.Effect<PngsKept, ForbiddenPath> = Effect.gen(
        function* () {
          if (here === null) {
            return { place: "off" };
          }
          return here === inRepository
            ? {
                folder: yield* paths.resolve(settings.designsDir),
                place: "repository",
              }
            : { folder: yield* localDir, place: "computer" };
        }
      );

      /** Whether the PNG is not of the page as `drawing` draws it. */
      const isOutOfDate = (
        abs: string,
        marks: Known,
        {
          drawing,
          look,
          read,
        }: { drawing: PageDrawing; look: Drawings; read: PageRead }
      ) => {
        const older = isOlderDrawing(marks);
        const takenAs = older
          ? (marks.takenAs ?? drawing.keyFor(read, "all"))
          : marks.key;
        const inWhatIsHad = takenAs === drawing.keyFor(read);
        if (!inWhatIsHad && takenAs !== drawing.keyFor(read, "all")) {
          return true;
        }
        // One of an earlier drawing is taken as drawn in the rules had when it is looked at, once
        // nothing is missing: only a change seen from here on tells.
        const rules = older && marks.takenAs === undefined ? null : marks.rules;
        if (rules === null) {
          known.set(abs, {
            ...marks,
            rules: inWhatIsHad ? look.rulesHad : null,
            ...(older && takenAs !== null && { takenAs }),
          });
          return false;
        }
        // One drawn in every face and weight is kept when one is lost: the fallback says less of
        // the page, and a clone with nothing installed yet would write every PNG over.
        return !(
          sameRules(rules, look.rulesHad) ||
          (!inWhatIsHad && look.mayLose(rules))
        );
      };

      /** What the page's PNG at `abs`, there or not and not someone else's, is. */
      const lookAt = Effect.fnUntraced(function* (
        place: Place,
        look: Drawings,
        page: Page,
        abs: string
      ) {
        const marks = yield* marksAt(abs);
        const read = yield* reads.read(page);
        const earlier = isFromEarlier(marks);
        if (read === null) {
          const there = earlier ? "earlier" : "upToDate";
          return {
            drawing: null,
            due: false,
            state: marks.key === null ? null : there,
          } satisfies Looked as Looked;
        }
        const drawing = yield* look.of(page);
        const due =
          marks.key === null ||
          (place === onThisComputer && earlier && !withoutLayers.has(abs)) ||
          isOutOfDate(abs, marks, { drawing, look, read });
        const drawn = due ? "waiting" : "upToDate";
        return {
          drawing,
          due,
          state: earlier ? "earlier" : drawn,
        } satisfies Looked as Looked;
      });

      /**
       * Draws the page into its PNG, unless the file there is no longer one it `mayWrite` over
       * once the picture has come.
       */
      const draw = Effect.fnUntraced(function* (
        look: Drawings,
        page: Page,
        { abs, mayWrite }: { abs: string; mayWrite: Effect.Effect<boolean> },
        { defaults, frame, keyFor, theme }: PageDrawing
      ): Effect.fn.Return<Outcome> {
        // Read as it is drawn: the picture and its key are of the same file.
        const now = yield* reads.now(page);
        if (Option.isNone(now)) {
          return unread(page);
        }
        const { root } = now.value;
        const picture = yield* screenshots
          .captureLayers({
            canvas: page.canvas,
            height: frame.height,
            mode: "page",
            root,
            width: frame.width,
            ...(theme !== undefined && { theme }),
          })
          .pipe(
            Effect.catch(({ drawsOthers, message }) =>
              Effect.succeed({ message, stops: drawsOthers !== true })
            )
          );
        if ("message" in picture) {
          return {
            drawn: false,
            reason: picture.message,
            stops: picture.stops,
          };
        }
        const { layers, png } = picture;
        const marked = withMarks(png, {
          key: keyFor(pageRead(now.value)),
          layerMap:
            layers &&
            layerMapText(
              layerMapOf(layers, {
                components: look.components,
                defaults,
                designSystem: look.designSystem,
                of: pageShown(page, frame.width, theme),
                root,
                width: frame.width,
              })
            ),
          rules: look.rulesHad,
        });
        if (!(yield* mayWrite)) {
          return meanwhile(page);
        }
        return yield* writeAtomic(abs, marked).pipe(
          Effect.tap(() =>
            Effect.sync(() => {
              if (layers === undefined) {
                withoutLayers.add(abs);
              } else {
                withoutLayers.delete(abs);
              }
            })
          ),
          Effect.as<Outcome>({ drawn: true }),
          Effect.catch((error) =>
            Effect.as(
              Effect.logWarning(`${abs} was not written: ${error.message}`),
              {
                drawn: false,
                reason: `The PNG could not be written: ${error.message}`,
                stops: true,
              } satisfies Outcome as Outcome
            )
          )
        );
      });

      /**
       * Removes the PNGs of pages gone from `place`, unless a page has none where they are kept:
       * it may be one of those under a new name, whose old picture is the only one there is.
       */
      const removeGone = Effect.fnUntraced(function* (
        place: Place,
        all: readonly Page[],
        keptIn: Place
      ) {
        if (!(yield* isWhole(keptIn, all))) {
          return { isDone: false, removed: [], there: yield* place.found };
        }
        const wanted = yield* Effect.forEach(all, place.at);
        const { left, removed, there } = yield* place.removeBut(
          new Set(wanted)
        );
        return { isDone: left === 0, removed, there };
      });

      /** Whether every PNG kept elsewhere was brought here, or need not be. */
      let brought = here === null;

      /** Brings one page's PNG here: written here first, then removed there. */
      const bring = Effect.fnUntraced(function* (
        to: Place,
        look: Drawings,
        page: Page
      ) {
        const from = yield* elsewhere.at(page);
        const source = yield* marksAt(from);
        if (source.key === null) {
          return true;
        }
        const abs = yield* to.at(page);
        const target = yield* marksAt(abs);
        const rankOf = (place: Place, file: string) =>
          Effect.map(
            lookAt(place, look, page, file),
            ({ state: is }) => RANK[is ?? "earlier"]
          );
        const isBetter =
          target.key === null ||
          (yield* rankOf(elsewhere, from)) > (yield* rankOf(to, abs));
        const stateDir = yield* storage.stateDir;
        if (isBetter) {
          const bytes = yield* fs.readFile(from);
          if (marksOf(bytes).key !== source.key || (yield* to.isTheirs(abs))) {
            return false;
          }
          yield* writeAtomic(abs, bytes);
        }
        // Another file since, a state directory that moved and may not have taken this one, or
        // another editor that moved it the other way.
        if (
          (yield* stampOf([from])) !== source.stamp ||
          (yield* storage.stateDir) !== stateDir ||
          !(yield* isOurs(abs))
        ) {
          return false;
        }
        yield* fs.remove(from, { force: true });
        return true;
      });

      const bringAll = Effect.fnUntraced(function* (
        to: Place,
        look: Drawings,
        all: readonly Page[]
      ) {
        if (brought || (to === onThisComputer && (yield* isUnsaved))) {
          return;
        }
        const each = yield* Effect.forEach(all, (page) =>
          bring(to, look, page).pipe(
            Effect.catchTag("PlatformError", (error) =>
              Effect.as(
                Effect.logWarning(
                  `the PNG of ${page.file} was not moved: ${error.message}`
                ),
                false
              )
            )
          )
        );
        const { isDone } = yield* removeGone(elsewhere, all, to);
        brought = isDone && each.every(Boolean);
      });

      const refresh = Effect.fn("PagePngs.refresh")(function* () {
        if (here === null) {
          return NOTHING;
        }
        const { pages: all } = yield* pages.list;
        const look = yield* drawingsNow();
        const before = brought;
        yield* bringAll(here, look, all);
        reads.keep(all);
        const wanted = new Set<string>();
        const beside = new Set<string>();
        const drawn: string[] = [];
        const stale: string[] = [];
        let stopped = false;
        for (const page of all) {
          const abs = yield* here.at(page);
          wanted.add(abs);
          beside.add(yield* inRepository.at(page));
          if (yield* here.isTheirs(abs)) {
            continue;
          }
          const { drawing, due } = yield* lookAt(here, look, page, abs);
          if (drawing === null || !due) {
            continue;
          }
          // What stops one page from being drawn stops the rest: they wait for the next pass.
          const outcome: Outcome | null = stopped
            ? null
            : yield* draw(
                look,
                page,
                { abs, mayWrite: Effect.map(here.isTheirs(abs), (t) => !t) },
                drawing
              );
          if (outcome?.drawn) {
            drawn.push(here.nameOf(abs));
          } else {
            stale.push(page.file);
            stopped ||= outcome?.stops === true;
          }
        }
        const { removed, there } = yield* removeGone(here, all, here);
        keepOnly(known, new Set([...wanted, ...beside, ...there]));
        if (
          before !== brought ||
          drawn.length + removed.length + stale.length > 0
        ) {
          yield* tell(null);
        }
        return { drawn, removed, stale } satisfies PngRefresh;
      });

      /** The PNGs under the page's name that Ultrapaint did not save, where it looks for its own. */
      const othersOf = Effect.fnUntraced(function* (at: Place, page: Page) {
        // Those beside the pages stay while their replacements would go with an unsaved session.
        const places =
          at === inRepository || (yield* isUnsaved) ? [at] : [inRepository, at];
        const found: Other[] = [];
        for (const place of places) {
          const abs = yield* place.at(page);
          if (yield* place.isTheirs(abs)) {
            found.push({
              abs,
              file: place.nameOf(abs),
              seen: yield* stampOf([abs]),
            });
          }
        }
        return found;
      });

      const report = Effect.fn("PagePngs.report")(function* () {
        const ours = {
          computer: yield* onThisComputer.written,
          repository: yield* inRepository.written,
        };
        const unreadPages: string[] = [];
        /** Those of the other place that someone else's file here keeps there. */
        const held = new Set<string>();
        const counts = { earlier: 0, upToDate: 0, waiting: 0 };
        const others: OtherPng[] = [];
        if (here !== null) {
          const { pages: all } = yield* pages.list;
          const look = yield* drawingsNow();
          for (const page of all) {
            for (const { file, seen } of yield* othersOf(here, page)) {
              others.push({ file, seen });
            }
            const abs = yield* here.at(page);
            if (yield* here.isTheirs(abs)) {
              held.add(yield* elsewhere.at(page));
              continue;
            }
            const { state: is } = yield* lookAt(here, look, page, abs);
            if (is === null) {
              unreadPages.push(page.file);
            } else {
              counts[is] += 1;
            }
          }
        }
        const there =
          elsewhere === inRepository ? ours.repository : ours.computer;
        return {
          elsewhere:
            here === null ? 0 : there.filter((abs) => !held.has(abs)).length,
          state: {
            ...counts,
            others,
            redrawing,
            written: ours.repository.length + ours.computer.length,
          },
          unread: unreadPages,
        } satisfies PngsReport;
      });

      const othersIn = Effect.fn("PagePngs.othersIn")(function* (
        place: "computer" | "repository"
      ) {
        const { pages: all } = yield* pages.list;
        const at = place === "computer" ? onThisComputer : inRepository;
        return (yield* Effect.forEach(all, (page) =>
          othersOf(at, page)
        )).flat();
      });

      /** What is to be done for each page, `replace` naming the files the person said yes to. */
      const toRedraw = Effect.fnUntraced(function* (
        at: Place,
        look: Drawings,
        all: readonly Page[],
        { earlier, replace }: CatchUp
      ) {
        const approved = new Map(replace.map(({ file, seen }) => [file, seen]));
        const todo: ToRedraw[] = [];
        for (const page of all) {
          const abs = yield* at.at(page);
          const found = yield* othersOf(at, page);
          const others = found.flatMap((other) => {
            const seen = approved.get(other.file);
            return seen === undefined ? [] : [{ ...other, seen }];
          });
          const inPlace = found.find((other) => other.abs === abs);
          const over = others.find((other) => other.abs === abs);
          if (inPlace !== undefined && over === undefined) {
            continue;
          }
          const looked = yield* lookAt(at, look, page, abs);
          const beside = others.filter((other) => other !== over);
          if (
            looked.due ||
            (earlier && looked.state === "earlier") ||
            others.length > 0
          ) {
            todo.push({ abs, beside, drawing: looked.drawing, over, page });
          }
        }
        return todo;
      });

      const redrawOne = Effect.fnUntraced(function* (
        at: Place,
        look: Drawings,
        { abs, beside, drawing, over, page }: ToRedraw
      ): Effect.fn.Return<Outcome, ForbiddenPath> {
        if (drawing === null) {
          return unread(page);
        }
        const mayWrite =
          over === undefined
            ? Effect.map(at.isTheirs(abs), (theirs) => !theirs)
            : isStill(over);
        const outcome = (yield* mayWrite)
          ? yield* draw(look, page, { abs, mayWrite }, drawing)
          : meanwhile(page);
        if (!outcome.drawn) {
          return outcome;
        }
        if (withoutLayers.has(abs)) {
          return SAYS_NO_LAYERS;
        }
        for (const other of beside) {
          // It goes only once the page has its own PNG where it is kept now.
          if (
            !((yield* isOurs(yield* at.at(page))) && (yield* isStill(other)))
          ) {
            return meanwhile(page);
          }
          const failed = yield* fs.remove(other.abs, { force: true }).pipe(
            Effect.as(null),
            Effect.catch(({ message }) => Effect.succeed(message))
          );
          if (failed !== null) {
            return {
              drawn: false,
              reason: `${other.file} could not be removed: ${failed}`,
              stops: false,
            };
          }
        }
        return { drawn: true };
      });

      /** Draws what is to be drawn, noting in `said` what was done as it goes. */
      const catchUpAll = Effect.fnUntraced(function* (
        at: Place,
        what: CatchUp,
        said: Said
      ) {
        const { pages: all } = yield* pages.list;
        const look = yield* drawingsNow();
        yield* bringAll(at, look, all);
        const todo = yield* toRedraw(at, look, all, what);
        const total = todo.length;
        said.todo = todo.map(({ page }) => page.file);
        for (const [done, one] of todo.entries()) {
          yield* tell({ done, total });
          const outcome = yield* redrawOne(at, look, one);
          if (outcome.drawn) {
            said.drawn += 1;
            continue;
          }
          const { reason } = outcome;
          // What stops one page from being drawn stops the rest.
          const left = outcome.stops ? todo.slice(done) : [one];
          said.undrawn.push(
            ...left.map(({ page }) => ({ page: page.file, reason }))
          );
          if (outcome.stops) {
            break;
          }
        }
        const now = yield* pages.list;
        // One whose place had a file that is now replaced can come.
        if (!brought) {
          yield* bringAll(at, yield* drawingsNow(), now.pages);
        }
        // Now that every page may have its own, and not at the next change to the designs.
        yield* removeGone(at, now.pages, at);
      });

      /** Brings the PNGs up to date; `isCut` when the settings changed before it was done. */
      const caughtUp = Effect.fnUntraced(function* (what: CatchUp) {
        const said: Said = { drawn: 0, todo: [], undrawn: [] };
        if (here === null) {
          return { ...said, isCut: false };
        }
        // In the project's own scope: once the settings change, the PNGs are another service's.
        const fiber = yield* alone(
          catchUpAll(here, what, said).pipe(Effect.ensuring(tell(null)))
        ).pipe(Effect.forkIn(scope));
        const exit = yield* Fiber.await(fiber).pipe(
          Effect.onInterrupt(() => Fiber.interrupt(fiber))
        );
        const isCut = Exit.hasInterrupts(exit);
        if (!isCut && Exit.isFailure(exit)) {
          return yield* Effect.failCause(exit.cause);
        }
        const cut = said.todo
          .slice(said.drawn + said.undrawn.length)
          .map((page) => ({ page, reason: SETTINGS_CHANGED }));
        return {
          drawn: said.drawn,
          isCut,
          undrawn: [...said.undrawn, ...cut],
        };
      });

      const redraw = Effect.fn("PagePngs.redraw")(function* (
        replace: readonly OtherPng[]
      ): Effect.fn.Return<PagePngsRedrawn, ForbiddenPath> {
        const { drawn, isCut, undrawn } = yield* caughtUp({
          earlier: true,
          replace,
        });
        const reason =
          undrawn[0]?.reason ?? (isCut ? SETTINGS_CHANGED : undefined);
        return {
          drawn,
          left: undrawn.length,
          ...(reason !== undefined && { reason }),
        };
      });

      if (here !== null) {
        // Before anything can change the pages: what is moved is told from the pages as they were
        // when it was written, and what an earlier drawing made is taken as drawn from them now.
        yield* alone(
          Effect.gen(function* () {
            const { pages: all } = yield* pages.list;
            const look = yield* drawingsNow();
            if (!quiet) {
              yield* bringAll(here, look, all);
            }
            for (const page of all) {
              const abs = yield* here.at(page);
              if (isOlderDrawing(yield* marksAt(abs))) {
                yield* lookAt(here, look, page, abs);
              }
            }
          })
        ).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("page PNGs not looked at", cause)
          )
        );
        yield* followDesigns({
          // An editor arriving can draw what is waiting.
          also: [Stream.filter(screenshots.editors, (n) => n > 0)],
          name: "page PNGs",
          pass: alone(refresh()),
        });
      }

      return PagePngs.of({
        catchUp: (what) => Effect.map(caughtUp(what), (done) => done.undrawn),
        kept,
        othersIn,
        redraw,
        refresh: alone(refresh()),
        remove: alone(
          Effect.zipWith(
            inRepository.remove,
            onThisComputer.remove,
            (a, b) => ({
              left: a.left + b.left,
              removed: [...a.removed, ...b.removed],
            })
          )
        ),
        report: report(),
        state: Effect.map(report(), (told) => told.state),
      });
    })
  );
}
