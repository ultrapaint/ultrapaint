/**
 * The tools that list and manage pages: the project and its pages at a glance, the templates a
 * page starts from, and making, sizing and placing, renaming, giving a URL to, deleting and
 * duplicating a page, each through the operations the editor uses.
 */

import { Json } from "@ultrapaint/contracts/base";
import {
  boundsOf,
  canvasFrames,
  type ViewAsked,
} from "@ultrapaint/contracts/canvas-layout";
import type { FrameLayout } from "@ultrapaint/contracts/pages";
import { SelectedNode } from "@ultrapaint/contracts/rpc";
import { mainApplication } from "@ultrapaint/contracts/sources";
import type { VariationSet } from "@ultrapaint/contracts/variations";
import { pageTemplates } from "@ultrapaint/design-document/factories";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { DocumentService } from "../documents.ts";
import { EditorSelection } from "../editor-selection.ts";
import { PagePngs, type PngsKept } from "../page-pngs.ts";
import { PagesService } from "../pages.ts";
import { ProjectPaths } from "../project-paths.ts";
import { VariationRounds } from "../variation-rounds.ts";
import { VariationsService } from "../variations.ts";
import { makeLookup } from "./lookup.ts";
import { makeSourcePageLookup } from "./source-page-lookup.ts";
import {
  asJson,
  doing,
  missing,
  opt,
  reported,
  ToolFailure,
  within,
} from "./tool-helpers.ts";

/** A box on the canvas, in its coordinates. */
const CanvasBox = Schema.Struct({
  height: Schema.Number,
  width: Schema.Number,
  x: Schema.Number,
  y: Schema.Number,
});

const PageSummary = Schema.Struct({
  /** The box its frame takes with its views; given with `frame`. */
  bounds: Schema.optional(CanvasBox),
  canvas: Schema.String,
  file: Schema.String,
  /** Its frame where the editor draws it, when asked for; absent when its canvas cannot be read. */
  frame: Schema.optional(CanvasBox),
  name: Schema.String,
  /** The URL the presentation serves it at; absent when it has none. */
  route: Schema.optional(Schema.String),
  /** Its variations (ADR 0021), the one in use marked; absent when it has none. */
  variations: Schema.optional(Schema.Array(Schema.String)),
});

const CanvasSummary = Schema.Struct({
  /** The URL its presentation opens on; set it with set_home. */
  home: Schema.String,
  /** What `canvas` takes: the designs directory's own is `""`. */
  id: Schema.String,
  name: Schema.String,
  pages: Schema.Number,
});

export const GetContext = Tool.make("get_context", {
  description:
    "The project: root, designs directory, canvases, nodes selected in the editor; list_pages has the pages. Call it first unless told the pages.",
  failure: ToolFailure,
  success: Schema.Struct({
    canvases: Schema.Array(CanvasSummary),
    designsDir: Schema.String,
    pageCount: Schema.Number,
    /** Whether a PNG of each page is kept, and in which folder (ADR 0009). */
    pagePngs: Schema.String,
    resolveFrom: Schema.String,
    root: Schema.String,
    /** What the person selected in the editor, by the references the tools take (ADR 0003). */
    selection: Schema.Array(SelectedNode),
  }),
}).annotateMerge(doing("read"));

export const ListPages = Tool.make("list_pages", {
  description:
    "Pages by canvas: name, file, URL, variations; frames: their frame and bounds too.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    canvas: opt(Schema.String),
    frames: opt(Schema.Boolean),
  }),
  success: Schema.Struct({
    /** The canvases the pages are of, each with the folder its files are in. */
    canvases: Schema.Array(
      Schema.Struct({
        folder: Schema.String,
        id: Schema.String,
        name: Schema.String,
      })
    ),
    pages: Schema.Array(PageSummary),
  }),
}).annotateMerge(doing("read"));

/** Where a picture of every page is, for a person who wants them kept rather than exported once. */
const pngsKept = (kept: PngsKept) => {
  if (kept.place === "off") {
    return "off; on (Settings › Sources, or `ultrapaint pngs --keep repository --redraw` in the project's folder), it keeps a PNG of each page in the repository or on this computer, redrawn when its page changes";
  }
  const where =
    kept.place === "repository"
      ? `in the repository: a PNG beside each page file in ${kept.folder}`
      : `on this computer only: a PNG of each page in ${kept.folder}, at the page file's path in the designs directory`;
  return `on, ${where}, redrawn when its page changes; \`ultrapaint pngs\` in the project's folder says which are not up to date, and \`--redraw\` draws those`;
};

/** A view `set_frame` asks for: a width, or a width and a theme, `"390 dark"` (ADR 0011). */
const VIEW_WIDTH = { max: 8000, min: 200 } as const;
const ViewParam = Schema.Union([
  within(VIEW_WIDTH.min, VIEW_WIDTH.max),
  Schema.String,
]);

const SPACES_RE = /\s+/;
const DIGITS_RE = /^\d+$/;

/** A view asked for as `set_frame` takes it, or why it does not read. */
const viewAsked = (
  view: typeof ViewParam.Type
): ViewAsked | { readonly unread: string } => {
  if (typeof view === "number") {
    return view;
  }
  const [digits = "", ...words] = view.trim().split(SPACES_RE);
  const theme = words.join(" ");
  const width = DIGITS_RE.test(digits) ? Number(digits) : Number.NaN;
  return theme !== "" && width >= VIEW_WIDTH.min && width <= VIEW_WIDTH.max
    ? { theme, width }
    : { unread: view };
};

const SetFrame = Tool.make("set_frame", {
  description:
    'Size or move frames: preset or width/height (tall for a long page), x/y, theme ("" its canvas\'s), views beside it: widths or "390 dark".',
  failure: ToolFailure,
  parameters: Schema.Struct({
    canvas: opt(Schema.String),
    frames: Schema.Array(
      Schema.Struct({
        height: opt(within(100, 20_000)),
        preset: opt(Schema.Literals(["mobile", "tablet", "desktop"])),
        route: Schema.String,
        /** A theme of the design system the page is drawn in (ADR 0011); "" for its canvas's. */
        theme: opt(Schema.String),
        /** All its views; widths alone leave its views in a theme as they are. */
        views: opt(Schema.Array(ViewParam)),
        width: opt(within(200, 8000)),
        x: opt(Schema.Finite),
        y: opt(Schema.Finite),
      })
    ),
  }),
  success: Schema.Struct({
    /** Each frame named, where it is after the call. */
    frames: Schema.Array(
      Schema.Struct({ ...CanvasBox.fields, file: Schema.String })
    ),
  }),
}).annotateMerge(doing("edit", { idempotent: true }));

const CreatePage = Tool.make("create_page", {
  description:
    "Add a page, its file named after it; route for a screen of the application, none for a sketch.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    canvas: opt(Schema.String),
    /** What the page is called: "Billing settings". */
    name: Schema.String,
    /** The URL it serves in the presentation, `/settings/billing`; none when left out. */
    route: opt(Schema.String),
    /** One of the ids list_templates gives; the blank one when left out. */
    template: opt(Schema.String),
  }),
  success: Schema.Struct({
    document: Json,
    file: Schema.String,
    route: Schema.optional(Schema.String),
  }),
}).annotateMerge(doing("edit"));

const RenamePage = Tool.make("rename_page", {
  description: "Rename a page and its states' files; its URL and links stay.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    /** Needed only when the URL is a page in more than one canvas. */
    canvas: opt(Schema.String),
    name: Schema.String,
    route: Schema.String,
  }),
  success: Schema.Struct({ file: Schema.String }),
}).annotateMerge(doing("edit"));

const SetPageUrl = Tool.make("set_page_url", {
  description:
    "Set the URL a page serves at, null for none; links to it follow a new one.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    /** Needed only when the URL is a page in more than one canvas. */
    canvas: opt(Schema.String),
    route: Schema.String,
    /** The new URL, `/settings/billing`; null for none. */
    url: Schema.NullOr(Schema.String),
  }),
  success: Schema.Struct({
    file: Schema.String,
    route: Schema.optional(Schema.String),
  }),
}).annotateMerge(doing("edit", { idempotent: true }));

const DeletePage = Tool.make("delete_page", {
  description:
    "Delete a page with its states and comments; links to it break (list_links).",
  failure: ToolFailure,
  parameters: Schema.Struct({
    /** Needed only when the URL is a page in more than one canvas. */
    canvas: opt(Schema.String),
    route: Schema.String,
  }),
  success: Schema.Struct({
    /** Every file deleted: the page's, then its states'. */
    deleted: Schema.Array(Schema.String),
  }),
}).annotateMerge(doing("destructive"));

const DuplicatePage = Tool.make("duplicate_page", {
  description:
    "Copy a page beside it (pricing-2.page.json), node ids kept, with no URL.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    /** Needed only when the URL is a page in more than one canvas. */
    canvas: opt(Schema.String),
    route: Schema.String,
  }),
  success: Schema.Struct({ file: Schema.String }),
}).annotateMerge(doing("edit"));

const ListTemplates = Tool.make("list_templates", {
  description: "The templates create_page can start from, by id and name.",
  failure: ToolFailure,
  success: Schema.Struct({
    templates: Schema.Array(
      Schema.Struct({ id: Schema.String, name: Schema.String })
    ),
  }),
}).annotateMerge(doing("read"));

export const PageTools = Toolkit.make(
  GetContext,
  ListPages,
  SetFrame,
  CreatePage,
  RenamePage,
  SetPageUrl,
  DeletePage,
  DuplicatePage,
  ListTemplates
);

/** A page's variations as `list_pages` says them: by name, the one in use marked (ADR 0021). */
const variationNames = (set: VariationSet | undefined): string[] =>
  (set?.variations ?? []).map((v) =>
    v.id === set?.inUse ? `${v.name} (in use)` : v.name
  );

/** A frame's own box, without its views. */
const boxOf = ({ height, width, x, y }: FrameLayout) => ({
  height,
  width,
  x,
  y,
});

const NO_FRAMES: Readonly<Record<string, FrameLayout>> = {};

export const PageToolsLive = PageTools.toLayer(
  Effect.gen(function* () {
    const {
      canvasOf,
      documents,
      pageAt,
      pageWhere,
      pagesOf,
      pagesService,
      project,
      themesKnown,
    } = yield* makeLookup;
    const selected = yield* EditorSelection;
    const sources = yield* makeSourcePageLookup;

    /** The variations of a page's root; none for a page that cannot be read. */
    const variationsOfPage = (doc: string) =>
      project
        .use(
          Effect.gen(function* () {
            const sets = yield* (yield* VariationsService).sets(doc);
            // Most pages have none, and are not read to say so.
            if (Object.keys(sets).length === 0) {
              return [];
            }
            const { root } = yield* (yield* DocumentService).get(doc);
            return root === null ? [] : variationNames(sets[root.id]);
          })
        )
        .pipe(Effect.orElseSucceed((): string[] => []));

    /**
     * A page `set_frame` names, in the call's canvas: a page of another canvas refuses the call
     * with why, rather than a miss.
     */
    const pageIn = (route: string, canvas: string) =>
      Effect.catchTag(pageAt(route, canvas), "ToolFailure", (missed) =>
        Effect.flatMap(Effect.option(pageAt(route, undefined)), (other) =>
          other._tag === "Some" && other.value.canvas !== canvas
            ? missing(
                `one canvas per call: ${other.value.file} is in ${JSON.stringify(other.value.canvas)}, not ${JSON.stringify(canvas)}`
              )
            : Effect.fail(missed)
        )
      );

    return PageTools.of({
      create_page: Effect.fn("EditorTools.create_page")(function* ({
        canvas,
        name,
        route,
        template,
      }) {
        const id = yield* canvasOf(canvas);
        const beside = yield* sources.forNewPage(id);
        const page = yield* pagesService((pages) =>
          pages.create(id, { name, route }, template, beside)
        );
        // The new page is the source now: the next goes after it.
        yield* sources.placed(page.file);
        const state = yield* documents((d) => d.get(page.id));
        return {
          document: asJson(state.root),
          file: page.file,
          ...(page.route !== undefined && { route: page.route }),
        };
      }),

      delete_page: Effect.fn("EditorTools.delete_page")(function* ({
        route,
        canvas,
      }) {
        const page = yield* pageAt(route, canvas);
        const gone = yield* pagesService((service) =>
          service.delete([page.id])
        );
        return { deleted: gone.map((p) => p.file) };
      }),

      duplicate_page: Effect.fn("EditorTools.duplicate_page")(function* ({
        route,
        canvas,
      }) {
        const page = yield* pageAt(route, canvas);
        const after = yield* sources.forCopy(page.file, page.canvas);
        const copy = yield* pagesService((pages) =>
          pages.duplicate(page.id, after)
        );
        yield* sources.placed(copy.file);
        return { file: copy.file };
      }),

      get_context: Effect.fn("EditorTools.get_context")(function* () {
        const paths = yield* reported(project.use(ProjectPaths));
        const pages = yield* reported(pagesOf);
        const selection = yield* selected.current;
        return {
          canvases: pages.canvases.map((canvas) => ({
            home: canvas.home,
            id: canvas.id,
            name: canvas.name,
            pages: pages.pages.filter((p) => p.canvas === canvas.id).length,
          })),
          designsDir: paths.settings.designsDir,
          pageCount: pages.pages.length,
          pagePngs: pngsKept(
            yield* reported(
              project.use(Effect.flatMap(PagePngs, (pngs) => pngs.kept))
            )
          ),
          resolveFrom:
            mainApplication(paths.settings) ?? paths.settings.designsDir,
          root: paths.root,
          selection,
        };
      }),

      list_pages: Effect.fn("EditorTools.list_pages")(function* ({
        canvas,
        frames = false,
      }) {
        const only = canvas === undefined ? undefined : yield* canvasOf(canvas);
        const paths = yield* reported(project.use(ProjectPaths));
        const found = yield* reported(pagesOf);
        const canvases = found.canvases.filter(
          (c) => only === undefined || c.id === only
        );
        const pages = found.pages.filter(
          (p) => only === undefined || p.canvas === only
        );
        // Each canvas's frames as the editor draws them, a page with none saved included.
        const drawn = yield* Effect.forEach(frames ? canvases : [], (c) =>
          project
            .use(
              Effect.flatMap(PagesService, (service) =>
                service.readCanvas(c.id)
              )
            )
            .pipe(
              Effect.map((layout) =>
                canvasFrames(
                  pages.filter((p) => p.canvas === c.id).map((p) => p.path),
                  layout.frames
                )
              ),
              // A canvas whose `canvas.json` cannot be read still lists its pages, without frames.
              Effect.catchTags({
                Conflict: () => Effect.succeed(NO_FRAMES),
                NotFound: () => Effect.succeed(NO_FRAMES),
              }),
              reported,
              Effect.map((boxes) => [c.id, boxes] as const)
            )
        );
        const framesOf = new Map(drawn);
        const listed = yield* Effect.forEach(
          pages,
          (page) =>
            Effect.map(variationsOfPage(page.id), (variations) => {
              const frame = framesOf.get(page.canvas)?.[page.path];
              return {
                canvas: page.canvas,
                file: page.file,
                name: page.name,
                ...(page.route !== undefined && { route: page.route }),
                ...(variations.length > 0 && { variations }),
                ...(frame && { bounds: boundsOf(frame), frame: boxOf(frame) }),
              };
            }),
          { concurrency: 8 }
        );
        return {
          canvases: canvases.map(({ id, name }) => ({
            folder: `${paths.relative(
              id === "" ? paths.designsDir : `${paths.designsDir}/${id}`
            )}/`,
            id,
            name,
          })),
          pages: listed,
        };
      }),

      list_templates: () =>
        Effect.succeed({
          templates: pageTemplates.map((t) => ({ id: t.id, name: t.name })),
        }),

      rename_page: Effect.fn("EditorTools.rename_page")(function* ({
        route,
        canvas,
        name,
      }) {
        const { page, takeOf } = yield* pageWhere(route, canvas);
        if (takeOf !== undefined) {
          // A working copy named is a take handed in (ADR 0021): it is saved, and goes.
          yield* reported(
            project.use(
              Effect.flatMap(VariationRounds, (rounds) =>
                rounds.handIn(page.id, name)
              )
            )
          );
          yield* sources.worked({ page, takeOf });
          return { file: page.file };
        }
        const moved = yield* pagesService((pages) =>
          pages.rename(page.id, name)
        );
        yield* sources.workedOn(moved.file);
        return { file: moved.file };
      }),

      set_frame: Effect.fn("EditorTools.set_frame")(function* ({
        canvas,
        frames,
      }) {
        const [head] = frames;
        if (!head) {
          return yield* missing("frames is empty: name a page's frame in it");
        }
        const read = frames.map((f) => (f.views ?? []).map(viewAsked));
        const unread = read
          .flat()
          .flatMap((v) => (typeof v === "object" && "unread" in v ? [v] : []));
        if (unread[0] !== undefined) {
          return yield* missing(
            `a view is a width, or a width and a theme ("390 dark"), not ${JSON.stringify(unread[0].unread)}`
          );
        }
        const views = read as ViewAsked[][];
        yield* themesKnown([
          ...frames.map((f) => (f.theme === "" ? undefined : f.theme)),
          ...views
            .flat()
            .map((v) => (typeof v === "number" ? undefined : v.theme)),
        ]);
        // One canvas per call: the one given, or the one the first page is in.
        const id = canvas ?? (yield* pageAt(head.route, undefined)).canvas;
        const named = yield* Effect.forEach(frames, (frame, i) =>
          Effect.map(pageIn(frame.route, id), (page) => ({
            frame,
            page,
            views: frame.views === undefined ? undefined : views[i],
          }))
        );
        // Sized and placed from the layout as it is when the frames are written, and those
        // alone written: the others may have moved since the agent last looked.
        const placed = yield* pagesService((service) =>
          service.arrangeFrames(
            id,
            named.map(({ frame, page, views: asked }) => ({
              path: page.path,
              size: {
                height: frame.height,
                preset: frame.preset,
                theme: frame.theme === "" ? null : frame.theme,
                views: asked,
                width: frame.width,
              },
              x: frame.x,
              y: frame.y,
            }))
          )
        );
        const pages = new Map(named.map(({ page }) => [page.path, page]));
        return {
          frames: [...pages.values()].flatMap((page) => {
            const frame = placed[page.path];
            return frame ? [{ ...boxOf(frame), file: page.file }] : [];
          }),
        };
      }),

      set_page_url: Effect.fn("EditorTools.set_page_url")(function* ({
        route,
        canvas,
        url,
      }) {
        const page = yield* pageAt(route, canvas);
        const changed = yield* pagesService((pages) =>
          pages.setRoute(page.id, url)
        );
        yield* sources.workedOn(changed.file);
        return {
          file: changed.file,
          ...(changed.route !== undefined && { route: changed.route }),
        };
      }),
    });
  })
);
