import { Schema } from "effect";
import { DesignNode } from "./document.ts";
import { RenderMode } from "./preview.ts";

/**
 * Where the server answers with a file from the web, an image or a web font, for a picture the
 * editor takes (`?url=`, ADR 0008, ADR 0008): the desktop app's page connects to nothing but its
 * own servers (ADR 0005).
 */
export const REMOTE_FILE_ROUTE = "/api/remote-file";

/**
 * The query the picture page's socket carries (`/ws?pictures`, ADR 0008): the server's
 * browser draws there while no editor is open, and the server counts it as no editor.
 */
export const PICTURE_SOCKET = "pictures";

/**
 * A picture an agent asked for, drawn with the preview: by the editors that are open, the first
 * that manages answering, or by the server's browser when none is (ADR 0008).
 */
export const ScreenshotRequest = Schema.Struct({
  /** Canvas whose own assets relative image paths are looked for in first. */
  canvas: Schema.String,
  /**
   * Whether the editor also measures the page it draws, for the review's picture (ADR 0020): the
   * rendered checks' findings come back with the picture.
   */
  checks: Schema.optional(Schema.Boolean),
  /**
   * Whether the editor also records every element of the page it draws, for the build check
   * (ADR 0017): they come back with the picture.
   */
  elements: Schema.optional(Schema.Boolean),
  /** The viewport, in CSS pixels: a page is drawn at its frame's size. */
  height: Schema.Number,
  /**
   * Whether the editor also reads where each layer is in the picture it draws (ADR 0008): the
   * picture's layers come back with it.
   */
  layers: Schema.optional(Schema.Boolean),
  /** `page` draws a page as a window shows it; `fit` a node on the canvas at its own size. */
  mode: RenderMode,
  /** The node the picture is cropped to, drawn in place inside `root`; all of it when absent. */
  nodeId: Schema.optional(Schema.String),
  requestId: Schema.String,
  root: DesignNode,
  /**
   * Image pixels to a CSS pixel: 2 for the screens a person exports (ADR 0008). Absent for the
   * frame's own, 1 for a whole page, as an agent's picture, the review's and a page's PNG take.
   */
  scale: Schema.optional(Schema.Number),
  /**
   * The theme it is drawn in, over the canvas's (ADR 0011): a page's own, or a view's. One the
   * design system does not have is drawn in its default; the canvas's when absent.
   */
  theme: Schema.optional(Schema.String),
  width: Schema.Number,
});
export type ScreenshotRequest = typeof ScreenshotRequest.Type;

/** Where a finding is: CSS pixels from the drawn page's top left corner. */
export const FindingBox = Schema.Struct({
  height: Schema.Number,
  width: Schema.Number,
  x: Schema.Number,
  y: Schema.Number,
});
export type FindingBox = typeof FindingBox.Type;

/**
 * What a check measured on the page the editor drew (ADR 0020), `@ultrapaint/design-checks` on
 * its frame: two groups stacked closer than `ratio` times the gap between the lines of the one
 * below, named by their first words; or a list whose rounded or filled rows of `rowHeight` touch.
 */
export const RenderedFinding = Schema.Union([
  Schema.Struct({
    above: Schema.String,
    below: Schema.String,
    /** From the last line of the group above to the first of the group below. */
    between: Schema.Number,
    /** Both groups. */
    box: FindingBox,
    kind: Schema.Literal("groups-apart"),
    /** How many times `within` the gap should be at least: 3 for groups of rows, else 2. */
    ratio: Schema.Number,
    /** The median gap between the lines of the group below. */
    within: Schema.Number,
  }),
  Schema.Struct({
    box: FindingBox,
    kind: Schema.Literal("touching-rows"),
    /** The list, by its first words. */
    list: Schema.String,
    rowHeight: Schema.Number,
  }),
]);
export type RenderedFinding = typeof RenderedFinding.Type;

const Glyph = Schema.Struct({
  at: Schema.optional(Schema.String),
  file: Schema.optional(Schema.String),
  shape: Schema.optional(Schema.String),
  sign: Schema.optional(Schema.String),
  turn: Schema.optional(Schema.String),
});

const Ring = Schema.Struct({
  line: Schema.String,
  side: Schema.Literals(["inside", "outside"]),
});

/**
 * A picture an element's own styles draw, as a tick in a checkbox, or a `shape`, as a radio's dot or
 * a status dot beside a word (`RecordedElement.styled`).
 */
export const StyledPicture = Schema.Struct({
  border: Schema.optional(Schema.String),
  by: Schema.Literals(["after", "background", "before"]),
  corners: Schema.optional(Schema.Array(Schema.Number)),
  cutOut: Schema.optional(Schema.Literal(true)),
  edged: Schema.optional(Schema.Array(Schema.String)),
  fill: Schema.optional(Schema.String),
  fitted: Schema.optional(Schema.Literal(true)),
  glyph: Schema.optional(Glyph),
  height: Schema.optional(Schema.Number),
  opacity: Schema.optional(Schema.Number),
  radius: Schema.Number,
  ring: Schema.optional(Ring),
  shape: Schema.optional(Schema.Literal(true)),
  side: Schema.optional(Schema.Literals(["bottom", "left", "right", "top"])),
  unsized: Schema.optional(Schema.Literal(true)),
  width: Schema.optional(Schema.Number),
  x: Schema.optional(Schema.Number),
  y: Schema.optional(Schema.Number),
});

const UnreadPlace = Schema.Struct({
  by: Schema.optional(Schema.Literals(["after", "before"])),
  corners: Schema.optional(Schema.Array(Schema.Number)),
  fill: Schema.optional(Schema.String),
  height: Schema.Number,
  width: Schema.Number,
  x: Schema.Number,
  y: Schema.Number,
});

/**
 * One element a drawn page or a running build shows, for the build check (ADR 0017), as
 * `@ultrapaint/design-checks/record` reads it: its box in CSS pixels, its looks, its own words,
 * and what it is to a reader. `id` is the design's layer, on the page the editor drew.
 */
export const RecordedElement = Schema.Struct({
  alt: Schema.optional(Schema.String),
  behind: Schema.optional(Schema.Array(Schema.Literals(["fill", "ring"]))),
  border: Schema.optional(Schema.String),
  clipped: Schema.optional(Schema.Literal(true)),
  color: Schema.String,
  corners: Schema.optional(Schema.Array(Schema.Number)),
  covered: Schema.optional(
    Schema.Struct({
      fill: Schema.optional(Schema.String),
      ring: Schema.optional(Ring),
    })
  ),
  cutOut: Schema.optional(Schema.Literal(true)),
  cuts: Schema.optional(Schema.Literal(true)),
  depth: Schema.Number,
  drawn: Schema.optional(
    Schema.Struct({
      height: Schema.Number,
      width: Schema.Number,
      x: Schema.Number,
      y: Schema.Number,
    })
  ),
  edged: Schema.optional(Schema.Array(Schema.String)),
  fill: Schema.optional(Schema.String),
  fitted: Schema.optional(Schema.Literal(true)),
  flow: Schema.Literals(["row", "column", "grid", "block"]),
  fontFamily: Schema.String,
  fontSize: Schema.Number,
  fontWeight: Schema.Number,
  glyph: Schema.optional(Glyph),
  halo: Schema.optional(
    Schema.Struct({
      around: Schema.optional(
        Schema.Array(Schema.Struct({ line: Schema.String, off: Schema.Number }))
      ),
      line: Schema.optional(Schema.String),
      side: Schema.optional(Schema.Literals(["inside", "outside"])),
      unsure: Schema.optional(Schema.Literal(true)),
    })
  ),
  height: Schema.Number,
  id: Schema.optional(Schema.String),
  ink: Schema.optional(Schema.String),
  label: Schema.optional(Schema.String),
  level: Schema.optional(
    Schema.Union([Schema.Number, Schema.Literals(["auto", "top"])])
  ),
  lines: Schema.optional(Schema.Array(Schema.String)),
  opacity: Schema.optional(Schema.Number),
  parent: Schema.Number,
  passes: Schema.optional(Schema.Literal(true)),
  picture: Schema.optional(Schema.Literal(true)),
  pinned: Schema.optional(Schema.Literal(true)),
  placed: Schema.optional(Schema.Literal(true)),
  radius: Schema.Number,
  reached: Schema.optional(Schema.Literals(["both", "bottom", "right"])),
  ring: Schema.optional(Ring),
  role: Schema.optional(Schema.String),
  rounds: Schema.optional(Schema.Literal(true)),
  seenCorners: Schema.optional(Schema.Array(Schema.NullOr(Schema.Number))),
  shadow: Schema.optional(
    Schema.Struct({
      cast: Schema.Array(
        Schema.Struct({ css: Schema.String, seen: Schema.Array(Schema.Number) })
      ),
      unsure: Schema.optional(Schema.Literals(["held", "own"])),
    })
  ),
  shaped: Schema.optional(Schema.Literal(true)),
  spare: Schema.optional(Schema.Number),
  src: Schema.optional(Schema.String),
  styled: Schema.optional(Schema.Array(StyledPicture)),
  tag: Schema.String,
  text: Schema.String,
  unread: Schema.optional(Schema.Array(UnreadPlace)),
  unseen: Schema.optional(Schema.Literals(["maybe", "surely"])),
  unsized: Schema.optional(Schema.Literal(true)),
  width: Schema.Number,
  words: Schema.optional(
    Schema.Struct({
      height: Schema.Number,
      line: Schema.optional(Schema.Number),
      side: Schema.optional(Schema.Literals(["center", "right"])),
      width: Schema.Number,
      x: Schema.Number,
      y: Schema.Number,
    })
  ),
  wraps: Schema.optional(
    Schema.Struct({
      fromRight: Schema.optional(Schema.Literal(true)),
      gap: Schema.Number,
    })
  ),
  x: Schema.Number,
  y: Schema.Number,
});
export type RecordedElement = typeof RecordedElement.Type;

/**
 * One layer a picture shows (ADR 0008): the node, or the layer of an app component's instance, by
 * its id; where the picture shows it, in the picture's own pixels and as far as it is seen there;
 * and its whole size, in CSS pixels. A node drawn in several places, a menu and what opens it, is
 * there once for each.
 */
export const LayerBox = Schema.Struct({
  box: FindingBox,
  id: Schema.String,
  size: Schema.Struct({ height: Schema.Number, width: Schema.Number }),
});
export type LayerBox = typeof LayerBox.Type;

/** The layers of a picture, from the back to the front, and the picture's size in its pixels. */
export const PictureLayers = Schema.Struct({
  height: Schema.Number,
  layers: Schema.Array(LayerBox),
  width: Schema.Number,
});
export type PictureLayers = typeof PictureLayers.Type;

/** An editor's answer: the picture, or why it could not draw one. */
export const ScreenshotResult = Schema.Struct({
  /** PNG data URL. */
  dataUrl: Schema.optional(Schema.String),
  /**
   * With a picture asked with `elements`, every element of the page drawn; absent from an editor
   * that does not record them.
   */
  elements: Schema.optional(Schema.Array(RecordedElement)),
  /**
   * With a picture asked with `checks`, what the checks measured on it; absent from an editor
   * that does not measure, or when its measuring failed: the picture stands alone.
   */
  findings: Schema.optional(Schema.Array(RenderedFinding)),
  /**
   * With a picture asked with `layers`, where each layer is in it; absent from an editor that
   * does not read them, or when its reading failed: the picture stands alone.
   */
  layers: Schema.optional(PictureLayers),
  problem: Schema.optional(Schema.String),
  requestId: Schema.String,
  /**
   * The images the picture could not draw, by the design's `src` or `url()` (ADR 0008): a mask
   * drawn clear, anything else grey. Absent when it drew them all.
   */
  undrawn: Schema.optional(Schema.Array(Schema.String)),
});
export type ScreenshotResult = typeof ScreenshotResult.Type;
