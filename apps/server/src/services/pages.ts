import type { FrameSize } from "@ultrapaint/contracts/canvas-layout";
import type { PageDocument } from "@ultrapaint/contracts/document";
import type { Conflict, NotFound } from "@ultrapaint/contracts/errors";
import type {
  Canvas,
  CanvasLayout,
  FrameLayout,
  FramePlace,
  Page,
  PageList,
  SavedAnimation,
} from "@ultrapaint/contracts/pages";
import { Context, Effect, Layer } from "effect";
import { CommentsService } from "./comments.ts";
import type { EditFailure, EditTransaction } from "./edit.ts";
import { makeCanvasOperations } from "./pages-canvases.ts";
import { makePageOperations } from "./pages-operations.ts";
import { makePagesReading } from "./pages-reading.ts";
import { watchDesigns } from "./pages-watcher.ts";

type PagesFailure = EditFailure;

/** Where pages copied into another canvas go: a canvas there is, or a new one of that name. */
export type CopyTarget =
  | { readonly canvas: string }
  | { readonly name: string };

/** A frame sized and placed in a call: its page's path, its size, and where it goes if it moves. */
export interface FramePlacement {
  readonly path: string;
  readonly size: FrameSize;
  readonly x?: number | undefined;
  readonly y?: number | undefined;
}

/**
 * The page a new frame goes beside (UP-171, ADR 0021): its path in the canvas, and the pages that
 * may follow it on its row, which the new frame goes after (its states, the frames this turn put
 * after it).
 */
export interface Beside {
  readonly after: readonly string[];
  readonly page: string;
}

/** What a new page is called, and the URL it serves if any. */
export interface NewPage {
  readonly name: string;
  readonly route?: string | undefined;
}

/**
 * The pages of the designs directory, grouped into the canvases that own them. A canvas is a
 * directory with a `canvas.json`; while there is none the designs directory is itself the one
 * canvas. A page is a `<name>.page.json` design document, or `<name>@<state>.page.json` for it in
 * a state (ADR 0017), and serves the URL its canvas's `routes` give it, if any. Owns `canvas.json`
 * and `canvases.json`, and watches everything for the editor.
 */
export class PagesService extends Context.Service<
  PagesService,
  {
    /**
     * Sizes and places frames of one canvas, in order, as one undo step: a frame is sized where
     * it is, or where the editor draws it when it has none saved yet (`canvas-layout`'s
     * `sizeFrame`), and one given a position goes to the grid's line nearest to it. A call that
     * moves a frame onto another frame or its views is refused, nothing written; every frame it
     * does not name, and whatever else the layout holds, stays as it is: a call that moves a
     * frame saves a page with no frame saved where it is drawn. Answers with the frames named,
     * by path.
     */
    readonly arrangeFrames: (
      canvas: string,
      frames: readonly FramePlacement[]
    ) => Effect.Effect<Record<string, FrameLayout>, PagesFailure>;
    /**
     * A new page from a template. Beside a page of its canvas, it is drawn at that page's size and
     * preset, right after it on its row, the row's frames past it sliding right to make room
     * (`placeBeside`); with none, it has no frame saved.
     */
    readonly create: (
      canvas: string,
      page: NewPage,
      templateId?: string,
      beside?: Beside
    ) => Effect.Effect<Page, PagesFailure>;
    /** A page from a document made elsewhere, with its frame sized as given. */
    readonly createWith: (
      canvas: string,
      page: NewPage,
      document: PageDocument,
      frame?: { readonly height: number; readonly width: number }
    ) => Effect.Effect<Page, PagesFailure>;
    /** The page drawn again in a state, in the state's file, its frame beside the page's. */
    readonly createState: (
      id: string,
      state: string
    ) => Effect.Effect<Page, PagesFailure>;
    /**
     * Pages copied or moved into another canvas, with the same URLs; a base page takes its
     * states along. Moved pages take their comments too; copies start without any.
     */
    readonly copyTo: (
      ids: readonly string[],
      target: CopyTarget,
      move: boolean
    ) => Effect.Effect<readonly Page[], PagesFailure>;
    readonly createCanvas: (
      name: string
    ) => Effect.Effect<Canvas, PagesFailure>;
    readonly deleteCanvas: (id: string) => Effect.Effect<void, PagesFailure>;
    readonly duplicateCanvas: (
      id: string,
      name: string
    ) => Effect.Effect<Canvas, PagesFailure>;
    readonly renameCanvas: (
      id: string,
      name: string
    ) => Effect.Effect<Canvas, PagesFailure>;
    readonly reorderCanvases: (
      order: readonly string[]
    ) => Effect.Effect<void, PagesFailure>;
    /**
     * Deletes the pages, with their comments and, for a base page, its states: one
     * undo step. Answers with the pages deleted, the first asked for first.
     */
    readonly delete: (
      ids: readonly string[]
    ) => Effect.Effect<readonly Page[], PagesFailure>;
    /**
     * A copy of the page with its frame and views, right after the page on its row, or after the
     * pages of `after` that follow it there, the row making room (`placeBeside`).
     */
    readonly duplicate: (
      id: string,
      after?: readonly string[]
    ) => Effect.Effect<Page, PagesFailure>;
    readonly list: Effect.Effect<PageList>;
    /**
     * Puts frames where a gesture left them inside an action, which the change becomes part of:
     * the place, size and preset of each are written over the frame saved, whose views and theme
     * stay. A page that is gone is left out, as `writeFrames` leaves it out.
     */
    readonly placeFramesIn: (
      tx: EditTransaction,
      canvas: string,
      places: Readonly<Record<string, FramePlace>>
    ) => Effect.Effect<void, PagesFailure>;
    /** The layout of a canvas: its frames and the nodes on it. */
    readonly readCanvas: (
      canvas: string
    ) => Effect.Effect<CanvasLayout, Conflict | NotFound>;
    /** Repo-relative path of a canvas's `canvas.json`. */
    readonly canvasFile: (canvas: string) => Effect.Effect<string, EditFailure>;
    /** Renames the page, which moves its file and its states', and its comments; its URL stays. */
    readonly rename: (
      id: string,
      name: string
    ) => Effect.Effect<Page, PagesFailure>;
    /** The URL the canvas's presentation opens on, which a page of it must serve. */
    readonly setHome: (
      id: string,
      route: string
    ) => Effect.Effect<Canvas, PagesFailure>;
    /** The URL the page serves from now on, or none; what led to it at the old one follows. */
    readonly setRoute: (
      id: string,
      route: string | null
    ) => Effect.Effect<Page, PagesFailure>;
    /** Changes the layout inside an action, which the change becomes part of. */
    readonly updateCanvas: (
      tx: EditTransaction,
      canvas: string,
      update: (layout: CanvasLayout) => CanvasLayout
    ) => Effect.Effect<void, PagesFailure | Conflict>;
    /**
     * Saves where the frames are as the editor has them, over the ones saved: one undo step when
     * anything moved. A frame the editor does not mention stays, and one whose page is gone goes.
     */
    readonly writeFrames: (
      canvas: string,
      frames: Record<string, FrameLayout>
    ) => Effect.Effect<void, PagesFailure>;
    /**
     * Saves the canvas's saved animations as the editor has them, in their order (ADR 0012): one
     * undo step named `label` when anything changed.
     */
    readonly writeAnimations: (
      canvas: string,
      animations: readonly SavedAnimation[],
      label: string
    ) => Effect.Effect<void, PagesFailure>;
  }
>()("ultrapaint/server/PagesService") {
  static readonly layer = Layer.effect(
    PagesService,
    Effect.gen(function* () {
      const reading = yield* makePagesReading;
      const comments = yield* CommentsService;
      // Every operation finds what it acts on, picks a file name and rewrites `canvas.json`
      // inside its step, under the journal's lock: two at once run one after the other.
      const { canvasFile, list, readCanvas, updateCanvas } = reading;
      const {
        arrangeFrames,
        copyTo,
        createCanvas,
        deleteCanvas,
        duplicateCanvas,
        placeFramesIn,
        renameCanvas,
        reorderCanvases,
        setHome,
        writeAnimations,
        writeFrames,
      } = makeCanvasOperations(reading, comments);
      const {
        create,
        createState,
        createWith,
        duplicate,
        remove,
        rename,
        setRoute,
      } = makePageOperations(reading, comments);

      yield* watchDesigns(reading);

      return PagesService.of({
        arrangeFrames,
        canvasFile,
        copyTo,
        create,
        createCanvas,
        createState,
        createWith,
        delete: remove,
        deleteCanvas,
        duplicate,
        duplicateCanvas,
        list,
        placeFramesIn,
        readCanvas,
        rename,
        renameCanvas,
        reorderCanvases,
        setHome,
        setRoute,
        updateCanvas,
        writeAnimations,
        writeFrames,
      });
    })
  );
}
