import { Schema } from "effect";
import { CanvasId, RepoRelativePath } from "./base.ts";
import { DesignNode, UpdateOp } from "./document.ts";

/**
 * A canvas owns one router, one surface and its own pages; a page of one canvas never navigates
 * to a page of another. A directory with a `canvas.json` is a canvas, and the designs directory
 * is one itself while no `canvas.json` exists below it. Canvases share the design system and
 * the assets at the root of the designs directory.
 */
export const Canvas = Schema.Struct({
  /**
   * URL the canvas's presentation opens on: the one `canvas.json` names while a page serves it,
   * otherwise `/` while a page serves that, or the first URL a page serves.
   */
  home: Schema.String,
  /** Path relative to the designs directory; `""` is the designs directory itself. */
  id: Schema.String,
  name: Schema.String,
  /** States its pages are drawn in, one page each (ADR 0017): `empty`, `loading`. */
  states: Schema.optional(Schema.Array(Schema.String)),
});
export type Canvas = typeof Canvas.Type;

/**
 * A page is a file inside a canvas, named by its file. `id` is its path relative to the designs
 * directory. Its URL is optional: a page without one is drawn and edited like any other, but
 * the presentation has no way to reach it and a link cannot lead to it.
 */
export const Page = Schema.Struct({
  canvas: Schema.String,
  file: RepoRelativePath,
  id: Schema.String,
  /** What the page is called, from its file name: `billing-settings.page.json` is "Billing settings". */
  name: Schema.String,
  /** Path inside the canvas, which is what the canvas layout is keyed by. */
  path: Schema.String,
  /** The URL the page serves in its canvas's presentation, from the canvas's `routes`; absent for none. */
  route: Schema.optional(Schema.String),
  /**
   * The state the page is its base page in (`orders@empty.page.json`, with `empty` in the
   * canvas's `states`, ADR 0017).
   */
  state: Schema.optional(Schema.String),
});
export type Page = typeof Page.Type;

export const PageList = Schema.Struct({
  /** In the order they are listed. */
  canvases: Schema.Array(Canvas),
  pages: Schema.Array(Page),
});
export type PageList = typeof PageList.Type;

/** A file the editor keeps of each page when a setting says so: its brief, or its PNG. */
export const PageCompanion = Schema.Literals(["brief", "png"]);
export type PageCompanion = typeof PageCompanion.Type;

/**
 * A PNG under a page's name that Ultrapaint did not save (ADR 0009), which only the person's yes
 * replaces: that file, as it was `seen`, and no other put there since.
 */
export const OtherPng = Schema.Struct({
  file: Schema.String,
  seen: Schema.String,
});
export type OtherPng = typeof OtherPng.Type;

/** How far a Redraw all is. */
export const PagePngsProgress = Schema.Struct({
  done: Schema.Number,
  total: Schema.Number,
});
export type PagePngsProgress = typeof PagePngsProgress.Type;

/** The pages' PNGs as they are where the settings keep them (ADR 0009); none while they are off. */
export const PagePngsState = Schema.Struct({
  /** How many are from an earlier version: an earlier drawing's, or without their layer map. */
  earlier: Schema.Number,
  others: Schema.Array(OtherPng),
  /** How far the Redraw all under way is; null when none runs. */
  redrawing: Schema.NullOr(PagePngsProgress),
  /** How many are the page as it is, drawn by this version. */
  upToDate: Schema.Number,
  /** How many pages changed, or have no PNG yet, and wait to be drawn. */
  waiting: Schema.Number,
  /** How many the editor wrote, wherever they are and whatever the settings say now. */
  written: Schema.Number,
});
export type PagePngsState = typeof PagePngsState.Type;

/** The companions there are: how many briefs the editor wrote, and the PNGs. */
export const PageCompanions = Schema.Struct({
  brief: Schema.Number,
  png: PagePngsState,
});
export type PageCompanions = typeof PageCompanions.Type;

/** What Redraw all did (ADR 0009). */
export const PagePngsRedrawn = Schema.Struct({
  drawn: Schema.Number,
  /** How many were to be drawn and were not, the files there were left as they were. */
  left: Schema.Number,
  /** Why, for the first of them. */
  reason: Schema.optional(Schema.String),
});
export type PagePngsRedrawn = typeof PagePngsRedrawn.Type;

export const ViewportPreset = Schema.Literals([
  "mobile",
  "tablet",
  "desktop",
  "custom",
]);
export type ViewportPreset = typeof ViewportPreset.Type;

export const presetSize: Record<
  Exclude<ViewportPreset, "custom">,
  { width: number; height: number }
> = {
  desktop: { height: 900, width: 1440 },
  mobile: { height: 844, width: 390 },
  tablet: { height: 1194, width: 834 },
};

/**
 * Another frame of the same page at a width of its own, in a theme of its own, or both (ADR 0011,
 * 0178): the page drawn again, not a copy, showing the values of the breakpoint its width falls
 * in and of its theme. Where it sits is counted from the page's frame, so it moves with it.
 */
export const FrameView = Schema.Struct({
  height: Schema.Number,
  /**
   * What tells it from the page's other views, unique among them: `w390`, `w390-2`, and with a
   * theme `w390-dark`, or `dark` at the page's width.
   */
  id: Schema.String.check(Schema.isMinLength(1)),
  /** A theme of the design system it is drawn in; the page's when absent. */
  theme: Schema.optional(Schema.String),
  width: Schema.Number,
  /** From the page frame's left edge. */
  x: Schema.Number,
  /** From the page frame's top edge. */
  y: Schema.Number,
});
export type FrameView = typeof FrameView.Type;

export const FrameLayout = Schema.Struct({
  height: Schema.Number,
  preset: ViewportPreset,
  /**
   * A theme of the design system the page is drawn in (ADR 0011), over the canvas's
   * `defaults.theme`; the canvas's when absent.
   */
  theme: Schema.optional(Schema.String),
  /** The page's views, drawn beside its frame; absent when it has none. */
  views: Schema.optional(Schema.Array(FrameView)),
  width: Schema.Number,
  x: Schema.Number,
  y: Schema.Number,
});
export type FrameLayout = typeof FrameLayout.Type;

/** Where a page's frame is and its size, on the device it is sized for: what a gesture gives it. */
export const FramePlace = Schema.Struct({
  height: Schema.Number,
  preset: ViewportPreset,
  width: Schema.Number,
  x: Schema.Number,
  y: Schema.Number,
});
export type FramePlace = typeof FramePlace.Type;

/**
 * Pages and nodes of a canvas a gesture moved or sized together (ADR 0024): where it put each page's
 * frame, by the page's path, and the fields it set of each node, at the breakpoint each lands at.
 */
export const PlaceInput = Schema.Struct({
  canvas: CanvasId,
  frames: Schema.Record(Schema.String, FramePlace),
  /** What the undo menu calls it. */
  label: Schema.String,
  nodes: Schema.Array(UpdateOp),
});
export type PlaceInput = typeof PlaceInput.Type;

/**
 * What every page of a canvas is drawn in, as the application's root would set it: its theme,
 * its background and its type. Values are tokens (`$color-background`) or CSS, as a node's are.
 */
export const PageDefaults = Schema.Struct({
  color: Schema.optional(Schema.String),
  fill: Schema.optional(Schema.String),
  font: Schema.optional(Schema.String),
  /** A multiple of the size, or a length; the size's own line height when absent. */
  leading: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
  size: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
  /**
   * A theme of the design system, set as a class and as `data-theme` both: `dark` is a class to
   * Tailwind, any other theme its `data-theme`.
   */
  theme: Schema.optional(Schema.String),
});
export type PageDefaults = typeof PageDefaults.Type;

/** A press of a saved animation: an element of the page the animation is on, pressed. */
export const SavedPress = Schema.Struct({
  /** Milliseconds after the part before it ends: the entrance, or the press before it. */
  after: Schema.optional(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0))),
  /** The id of the element pressed, on the page the animation is on by then. */
  node: Schema.String.check(Schema.isMinLength(1)),
});
export type SavedPress = typeof SavedPress.Type;

/**
 * A saved animation (ADR 0012): a named path through the canvas's pages, a start page and the
 * presses that follow, each playing what the design says it plays. Made in the editor.
 */
export const SavedAnimation = Schema.Struct({
  id: Schema.String.check(Schema.isMinLength(1)),
  name: Schema.String,
  presses: Schema.Array(SavedPress),
  /** The page it starts on, by its path inside the canvas, as a link names it. */
  start: Schema.String.check(Schema.isMinLength(1)),
});
export type SavedAnimation = typeof SavedAnimation.Type;

/**
 * Contents of `<canvas>/canvas.json`, the file that makes a directory a canvas: its name, where
 * the pages' frames sit and which URL each page serves, both keyed by the page's path inside the
 * canvas, and the nodes placed on the canvas beside the pages, each at its own `x` and `y`.
 */
export const CanvasLayout = Schema.Struct({
  /** Its saved animations, in the order they are listed; absent when it has none. */
  animations: Schema.optional(Schema.Array(SavedAnimation)),
  /**
   * What every page of the canvas is drawn in; absent, the design system's default theme and the
   * stylesheet's own fill and type.
   */
  defaults: Schema.optional(PageDefaults),
  frames: Schema.Record(Schema.String, FrameLayout),
  /** URL the canvas opens on, which a page of it serves; `/`, or the first URL served, when absent. */
  home: Schema.optional(Schema.String),
  /** What the canvas is called in the list; its directory's name made readable when absent. */
  name: Schema.optional(Schema.String),
  /** Nodes on the canvas outside any page. Absent from layouts written before there were any. */
  nodes: Schema.optional(Schema.Array(DesignNode)),
  /**
   * The URL each base page serves in the presentation, keyed by its path inside the canvas; a page
   * it does not name has none. Absent from layouts written before pages had optional URLs: each
   * page then serves the route its path names (`settings/billing.page.json` is
   * `/settings/billing`), until the first change writes them out.
   */
  routes: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  /**
   * Names its pages' states go by (ADR 0017): a `@name` file of a page is that page in the state.
   * Any other `@name` file is a page variant from before ADR 0021, which is folded into its
   * page's variations; so is the `variants` list a layout written before then has, which reading
   * leaves out.
   */
  states: Schema.optional(Schema.Array(Schema.String)),
  version: Schema.Literal(1),
});
export type CanvasLayout = typeof CanvasLayout.Type;

/** Contents of `canvases.json` at the root of the designs directory: the order of the list. */
export const CanvasOrder = Schema.Struct({
  /** Canvas ids, first to last. A canvas it does not name comes after, by id. */
  order: Schema.Array(Schema.String),
  version: Schema.Literal(1),
});
export type CanvasOrder = typeof CanvasOrder.Type;

export const emptyCanvasLayout = (): CanvasLayout => ({
  frames: {},
  version: 1,
});

/**
 * Directory the images are kept in. The one at the root of the designs directory is shared by
 * every canvas, and a canvas may have its own, whose files take the place of the shared ones of
 * the same name: an image node's `assets/logo.png` is the canvas's own when it has one.
 */
export const ASSETS_DIR = "assets";

/** An image pasted or dropped on the canvas, saved into the shared assets. */
export const UploadAssetInput = Schema.Struct({
  /** File contents, base64. */
  data: Schema.String,
  /** Original file name, or a made-up one for a pasted image; the extension is kept. */
  name: Schema.String,
});
export type UploadAssetInput = typeof UploadAssetInput.Type;
