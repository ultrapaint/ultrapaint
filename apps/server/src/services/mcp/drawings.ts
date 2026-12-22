/**
 * What `get_screenshot` has the editor draw (ADR 0008): a page as a window of its frame's size
 * shows it, a node of one, or a node beside the pages, with what the picture is drawn from. The
 * same thing asked twice is the same drawing while the design stays the same (`drawnFrom`), which
 * is how a point of an earlier picture is known to be of the design as it is now.
 */
import { pictureFrameOf } from "@ultrapaint/contracts/canvas-layout";
import type { ComponentFile } from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { Page, PageDefaults } from "@ultrapaint/contracts/pages";
import type { PictureLayers } from "@ultrapaint/contracts/screenshots";
import {
  componentsDrawn,
  componentsPlaced,
} from "@ultrapaint/design-document/app-components";
import { findNode, findPath } from "@ultrapaint/design-document/tree";
import { Effect } from "effect";
import { componentLookHash, hashContent, stableJson } from "../../hash.ts";
import { type LayerMap, layerMapOf } from "../../layer-map.ts";
import { ComponentService } from "../components.ts";
import { DesignSystemService } from "../design-system.ts";
import { PagesService } from "../pages.ts";
import {
  type Asked,
  pageShown,
  type ScreenshotFailure,
  Screenshots,
} from "../screenshots.ts";
import { TOOLS } from "../threads/agent-ways.ts";
import { makeLookup, type Where } from "./lookup.ts";
import { missing, reported } from "./tool-helpers.ts";

/** The width a node on the canvas is drawn in, when it fills its parent. */
const CANVAS_WIDTH = 1200;
const CANVAS_HEIGHT = 900;

/** What is asked of the editor, and the words that say what it shows. */
interface Plan {
  readonly defaults: PageDefaults | undefined;
  readonly request: Asked;
  readonly what: string;
}

/** A picture to be drawn, with the design it is drawn from. */
export interface Drawing extends Plan {
  readonly components: readonly ComponentFile[];
  readonly designSystem: DesignSystem | null;
  /** All of it in a hash: the request, the components, the design system, the canvas's defaults. */
  readonly drawnFrom: string;
}

/** The layer map of a drawing's picture, or null when the editor did not say where they are. */
export const mapOfDrawing = (
  { components, defaults, designSystem, request, what }: Drawing,
  layers: PictureLayers | undefined
): LayerMap | null =>
  layers === undefined
    ? null
    : layerMapOf(layers, {
        components,
        defaults,
        designSystem,
        of: what,
        root: request.root,
        width: request.width,
      });

export const makeDrawings = Effect.gen(function* () {
  const screenshots = yield* Screenshots;
  const { documents, project } = yield* makeLookup;

  /**
   * Why there is no picture, for the agent: with no editor open and no browser for the server to
   * draw with, why, and what to install (ADR 0008).
   */
  const noPicture = (failure: ScreenshotFailure) =>
    missing(
      failure.noBrowser === true
        ? `no editor is open, and the server has no browser to draw it with: ${failure.message}; then ask again, or go on without the picture and say so`
        : failure.message
    );

  const layoutOf = (canvas: string) =>
    reported(
      project.use(
        Effect.flatMap(PagesService, (pages) => pages.readCanvas(canvas))
      )
    );

  /** A node on the canvas, drawn inside the one placed there that holds it, at its own size. */
  const onCanvas = Effect.fnUntraced(function* (
    { canvas, doc, nodeId }: Where,
    width: number | undefined,
    theme: string | undefined
  ) {
    if (nodeId === undefined) {
      return yield* missing(
        `say which node on the canvas with \`node\`; ${TOOLS.read_canvas} lists them`
      );
    }
    const state = yield* documents((d) => d.get(doc));
    const placed = findPath(state.root, nodeId)?.[1];
    if (!placed) {
      return yield* missing(
        `no node ${nodeId} on the canvas; ${TOOLS.read_canvas} lists them`
      );
    }
    const { defaults } = yield* layoutOf(canvas);
    return {
      defaults,
      request: {
        canvas,
        height: CANVAS_HEIGHT,
        mode: "fit",
        root: placed,
        width: width ?? CANVAS_WIDTH,
        ...(placed.id !== nodeId && { nodeId }),
        ...(theme !== undefined && { theme }),
      },
      what: `node ${nodeId} on the canvas`,
    } satisfies Plan;
  });

  /** A page as a window of its frame's size shows it, or one node of it in place. */
  const ofPage = Effect.fnUntraced(function* (
    page: Page,
    nodeId: string | undefined,
    width: number | undefined,
    asked: string | undefined
  ) {
    const state = yield* documents((d) => d.get(page.id));
    if (state.problem !== undefined || !state.root) {
      return yield* missing(
        `${page.file} is not a valid page: ${state.problem ?? "it is empty"}`
      );
    }
    if (nodeId !== undefined && !findNode(state.root, nodeId)) {
      return yield* missing(
        `no node ${nodeId} on ${page.route ?? page.file}; ${TOOLS.read_page} lists them`
      );
    }
    const layout = yield* layoutOf(page.canvas);
    // In the theme asked for, else the page's own or that of its one view at the width asked;
    // the canvas's when it has none.
    const { frame, theme: own } = pictureFrameOf(
      layout.frames[page.path],
      width
    );
    const viewport = width ?? frame.width;
    const theme = asked ?? own;
    const shown = pageShown(page, viewport, theme);
    return {
      defaults: layout.defaults,
      request: {
        canvas: page.canvas,
        height: frame.height,
        mode: "page",
        root: state.root,
        width: viewport,
        ...(nodeId !== undefined && { nodeId }),
        ...(theme !== undefined && { theme }),
      },
      what: nodeId === undefined ? shown : `node ${nodeId} of ${shown}`,
    } satisfies Plan;
  });

  /** What a picture of `at` is drawn from now, at this width and in this theme. */
  const drawingOf = Effect.fnUntraced(function* (
    at: Where,
    width: number | undefined,
    theme: string | undefined
  ) {
    const plan: Plan = yield* at.page === null
      ? onCanvas(at, width, theme)
      : ofPage(at.page, at.nodeId, width, theme);
    const { designSystem } = yield* reported(
      project.use(Effect.flatMap(DesignSystemService, (d) => d.get))
    );
    const files = yield* reported(
      project.use(Effect.flatMap(ComponentService, (c) => c.components))
    );
    const drawn = componentsDrawn(componentsPlaced(plan.request.root), files);
    const components = files.filter(({ name }) => drawn.has(name));
    return {
      ...plan,
      components,
      designSystem,
      drawnFrom: hashContent(
        stableJson([
          plan.request,
          plan.defaults,
          designSystem,
          components.map(componentLookHash),
        ])
      ),
    } satisfies Drawing;
  });

  /** The drawing's picture, with where its layers are; or why there is none, in the agent's words. */
  const pictureOf = ({ request }: Drawing) =>
    screenshots
      .captureLayers(request)
      .pipe(Effect.catchTag("ScreenshotFailure", noPicture));

  return { drawingOf, noPicture, pictureOf };
});
