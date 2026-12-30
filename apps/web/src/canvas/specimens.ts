/**
 * Pictures of single nodes, drawn in a frame of the editor's page nobody sees (ADR 0008): the
 * Library's thumbnails, the threads' pictures, the toolbar's options and the screenshots
 * agents ask for. One node at a time, in the design's look and the system components as every
 * frame draws them (ADR 0015), then captured; for the review's picture, measured too (ADR 0020).
 */

import { frameThemeOf } from "@ultrapaint/contracts/canvas-layout";
import type { ComponentFile } from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { PageDefaults } from "@ultrapaint/contracts/pages";
import type { RenderMode } from "@ultrapaint/contracts/preview";
import type {
  PictureLayers,
  RecordedElement,
  RenderedFinding,
} from "@ultrapaint/contracts/screenshots";
import { themesOf } from "@ultrapaint/contracts/themes";
import { drawingsInBrowser } from "@ultrapaint/design-checks/glyph";
import { opaqueInBrowser } from "@ultrapaint/design-checks/opaque";
import { recordInBrowser } from "@ultrapaint/design-checks/record";
import {
  breakpointAt,
  breakpointsOf,
  resolveAtBreakpoint,
} from "@ultrapaint/design-document/breakpoints";
import type { FramePicture } from "@ultrapaint/preview-core/preview";
import { facesDeclared } from "../lib/fonts.ts";
import { frameOf, type OpenedFrame } from "./editor-frame.ts";
import { thePreview } from "./preview-module.ts";
import { renderedChecks } from "./rendered-checks.ts";

const FRAME = "specimen";
const WIDTH = 1200;
const HEIGHT = 900;

/*
 * How long each step of a picture may take. Together they stay under the server's 30 seconds
 * (`Screenshots`), so an editor that cannot draw a picture says so before the server gives up on
 * it, and the server tells an editor that failed from one that stopped answering. The capture
 * waits on steps that may never settle: an image the browser cannot decode, a resource that never
 * answers. A tab in the background is no reason: a picture waits on no animation frame
 * (`pictureOf`).
 */
const DEFAULTS_MS = 5000;
const RENDER_MS = 8000;
const CAPTURE_MS = 15_000;

/** What `step` gives, or `late` once `ms` have passed without it. */
const within = <T, L>(step: Promise<T>, ms: number, late: L) =>
  new Promise<T | L>((resolve, reject) => {
    const timer = setTimeout(() => resolve(late), ms);
    step.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });

/** What a step past its time gives. */
const LATE = Symbol("late");

let queue: Promise<unknown> = Promise.resolve();
let holder: HTMLElement | null = null;

/** What holds the frame: nothing a screen reader reads. */
const holderOf = () => {
  if (!holder) {
    holder = document.createElement("div");
    holder.setAttribute("aria-hidden", "true");
    document.body.append(holder);
  }
  return holder;
};

/**
 * What a canvas draws every page in (`CanvasLayout.defaults`): the app hands the lookup in at
 * startup, which keeps the pictures free of the stores.
 */
let defaultsOf = (_canvas: string): Promise<PageDefaults | undefined> =>
  Promise.resolve(undefined);
export const provideCanvasDefaults = (
  lookup: (canvas: string) => Promise<PageDefaults | undefined>
) => {
  defaultsOf = lookup;
};

/**
 * Two frames for layout to settle, or a moment when the tab is in the background: frames are not
 * drawn there at all, and an agent asking for a picture must not wait for the user to look.
 */
const settle = () =>
  Promise.race([
    new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    ),
    new Promise((resolve) => setTimeout(resolve, 100)),
  ]);

/**
 * The frame nobody sees, kept from one picture to the next; drawn anew for another canvas, whose
 * images are found elsewhere.
 */
const open = (canvas: string, width: number, height: number): OpenedFrame =>
  frameOf(FRAME).open({
    canvas,
    holder: holderOf(),
    preview: thePreview(),
    still: true,
    // Drawn at the picture's size, but nowhere the pointer or the eye goes.
    style: `position:fixed;left:-20000px;top:0;width:${width}px;height:${height}px`,
  });

/** Waits for the frame to have drawn a render, however long its components take to load. */
const rendered = (renderId: number, timeoutMs: number) =>
  new Promise<boolean>((resolve) => {
    const frame = frameOf(FRAME);
    // Told again what it shows, it does not draw it again.
    if (frame.renderedId >= renderId) {
      resolve(true);
      return;
    }
    const timer = setTimeout(() => {
      off();
      resolve(false);
    }, timeoutMs);
    const off = frame.listen({
      rendered: (id) => {
        if (id >= renderId) {
          clearTimeout(timer);
          off();
          resolve(true);
        }
      },
    });
  });

interface SpecimenOptions {
  readonly canvas?: string;
  readonly height?: number;
  /** `fit` draws the node at its own size; `page` as a window of `width` shows it. */
  readonly mode?: RenderMode;
  /** Crop to this node inside the one drawn; all of it when absent. */
  readonly nodeId?: string;
  /** An element whose picture is laid on its theme's paper (`RenderRequest.onPaper`). */
  readonly onPaper?: boolean;
  /** Image pixels to a CSS pixel; the frame's own when absent (ADR 0008). */
  readonly scale?: number;
  /**
   * The theme it is drawn in, over the canvas's (ADR 0011): one the design system does not have
   * is drawn in its default (`frameThemeOf`).
   */
  readonly theme?: string;
  readonly width?: number;
}

/** The canvas's defaults, in the theme asked for when one is. */
const inTheme = (
  defaults: PageDefaults | undefined,
  designSystem: DesignSystem | null,
  theme: string | undefined
): PageDefaults | undefined => {
  const drawn = frameThemeOf(
    theme === undefined ? undefined : { theme },
    null,
    defaults?.theme,
    designSystem ? themesOf(designSystem) : undefined
  );
  return drawn === undefined || drawn === defaults?.theme
    ? defaults
    : { ...defaults, theme: drawn };
};

/** A picture of a node, and what the checks measured on the page drawn. */
export interface MeasuredPicture {
  /** With `record`, every element of the page drawn; absent when it could not be read. */
  readonly elements?: readonly RecordedElement[];
  /** Absent when the checks could not run: the picture stands alone. */
  readonly findings?: readonly RenderedFinding[];
  /** With `layers`, where each layer is in the picture (ADR 0008); absent when unread. */
  readonly layers?: PictureLayers;
  /** A PNG data URL, or null when it could not be drawn. */
  readonly picture: string | null;
  /** The images the picture could not draw, as the design names them (ADR 0008). */
  readonly undrawn: readonly string[];
}

/** The checks on the frame as it is drawn; none when they could not run. */
const measured = (
  host: HTMLElement
): readonly RenderedFinding[] | undefined => {
  const frame = host.shadowRoot;
  if (!frame) {
    return undefined;
  }
  try {
    return renderedChecks(frame);
  } catch {
    // A measuring that failed costs the review its findings, never its picture.
    return undefined;
  }
};

/** Every element of the frame as it is drawn, for the build check (ADR 0017). */
const recorded = async (
  host: HTMLElement
): Promise<readonly RecordedElement[] | undefined> => {
  const frame = host.shadowRoot;
  if (!frame) {
    return undefined;
  }
  try {
    const [drawings, opaque] = await Promise.all([
      drawingsInBrowser(frame),
      opaqueInBrowser(frame),
    ]);
    return recordInBrowser(frame, { drawings, opaque });
  } catch {
    // Unread, the check says the editor gave no elements; the picture still stands.
    return undefined;
  }
};

/** What is read on the drawn page besides its picture. */
interface Readings {
  /** Where each layer is in the picture, for asking what is at a point of it (ADR 0008). */
  readonly layers: boolean;
  /** The checks' findings, for the review's picture (ADR 0020). */
  readonly measure: boolean;
  /** Every element, for the build check (ADR 0017). */
  readonly record: boolean;
}

/** A canvas's defaults: one whose defaults are not read in time draws as one that has none. */
const defaultsWithin = (canvas: string) =>
  within(defaultsOf(canvas), DEFAULTS_MS, undefined).catch(() => undefined);

/**
 * The frame captured, or a failure that says it was not in time. A frame whose capture is stuck
 * is not used again (`close`): the next picture opens one anew.
 */
const captureWithin = async (
  { nodeId, scale }: SpecimenOptions,
  layers: boolean,
  close: () => void
) => {
  const picture = await within(
    frameOf(FRAME).screenshot(nodeId, scale, layers),
    CAPTURE_MS,
    LATE
  );
  if (picture !== LATE) {
    return picture;
  }
  close();
  throw new Error("the preview could not draw it in time");
};

/** What is read on the page drawn in `host` once its picture was taken, as `readings` says. */
const readOn = async (
  host: HTMLElement,
  shot: FramePicture,
  { measure, record }: Readings
): Promise<Omit<MeasuredPicture, "picture" | "undrawn">> => {
  const findings = measure ? measured(host) : undefined;
  const elements = record ? await recorded(host) : undefined;
  return {
    ...(findings !== undefined && { findings }),
    ...(elements !== undefined && { elements }),
    ...(shot.layers !== undefined && { layers: shot.layers }),
  };
};

/** The node drawn in the frame nobody sees, captured, and read as `readings` says. */
const draw = (
  node: DesignNode,
  designSystem: DesignSystem | null,
  options: SpecimenOptions,
  readings: Readings
): Promise<MeasuredPicture> => {
  const task = queue.then(async (): Promise<MeasuredPicture> => {
    const { close, host } = open(
      options.canvas ?? "",
      options.width ?? WIDTH,
      options.height ?? HEIGHT
    );
    // The capture waits for the faces the page has: one just declared is not among them yet.
    const [read] = await Promise.all([
      defaultsWithin(options.canvas ?? ""),
      facesDeclared(),
    ]);
    const defaults = inTheme(read, designSystem, options.theme);
    // As the page is at the window's width: its breakpoints' values (ADR 0011).
    const breakpoints = breakpointsOf(designSystem);
    const at = breakpointAt(breakpoints, options.width ?? WIDTH)?.name;
    const id = frameOf(FRAME).render({
      ...(at !== undefined && { at }),
      defaults,
      designSystem,
      mode: options.mode ?? "fit",
      ...(options.onPaper && { onPaper: true }),
      root: resolveAtBreakpoint(node, breakpoints, at ?? null),
    });
    // A frame that has not drawn in time is not used again: the next picture opens one anew.
    if (!(await rendered(id, RENDER_MS))) {
      close();
      return { picture: null, undrawn: [] };
    }
    await settle();
    const shot = await captureWithin(options, readings.layers, close);
    return shot
      ? {
          picture: shot.dataUrl,
          undrawn: shot.undrawn,
          ...(await readOn(host, shot, readings)),
        }
      : { picture: null, undrawn: [] };
  });
  // A picture that failed fails alone; the next one in line is still drawn.
  queue = task.catch(() => null);
  return task;
};

/**
 * A PNG of the node as the preview draws it, or null when it could not be drawn. A capture that
 * takes too long fails, saying so, and the picture after it is drawn in a frame opened anew.
 */
export const drawSpecimen = (
  node: DesignNode,
  designSystem: DesignSystem | null,
  options: SpecimenOptions = {}
): Promise<string | null> =>
  draw(node, designSystem, options, {
    layers: false,
    measure: false,
    record: false,
  }).then(({ picture }) => picture);

/**
 * A PNG of the node, and the images it could not draw (ADR 0008). With `measure`, for the
 * review's picture of a page, what the groups-apart and touching-rows checks measured on it once
 * its frame settled (ADR 0020); the picture alone when they could not run. With `record`, for the
 * build check, every element of the page drawn (ADR 0017); with `layers`, where each layer is in
 * the picture (ADR 0008).
 */
export const drawPicture = (
  node: DesignNode,
  designSystem: DesignSystem | null,
  {
    layers = false,
    measure = false,
    record = false,
    ...options
  }: SpecimenOptions & {
    readonly layers?: boolean;
    readonly measure?: boolean;
    readonly record?: boolean;
  } = {}
): Promise<MeasuredPicture> =>
  draw(node, designSystem, options, { layers, measure, record });

/** A short, stable key for what thumbnails were drawn from. */
export const hashOf = (text: string) => {
  // djb2, kept within 32 bits by arithmetic so every step stays an exact integer.
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) {
    h = (h * 33 + text.charCodeAt(i)) % 2 ** 32;
  }
  return h.toString(16).padStart(8, "0");
};

/** What a picture is drawn in besides the node: a change to any of it draws the node again. */
interface DrawnIn {
  readonly canvas: string;
  /** The project's components: the looks it owns and its app components (ADR 0015). */
  readonly components: readonly ComponentFile[];
  readonly designSystem: DesignSystem | null;
}

/** What the last picture keyed was drawn in, and its hash. */
let lastDrawnIn: { readonly hash: string; readonly in: DrawnIn } | null = null;

/**
 * A short key for what a picture is drawn in. The design system and the components are written
 * out and hashed once while they are the same objects, however many pictures are keyed in them:
 * a prop's menu keys one for each of its options.
 */
const drawnInHash = (drawnIn: DrawnIn) => {
  const was = lastDrawnIn;
  if (
    was &&
    was.in.designSystem === drawnIn.designSystem &&
    was.in.components === drawnIn.components &&
    was.in.canvas === drawnIn.canvas
  ) {
    return was.hash;
  }
  const hash = hashOf(
    JSON.stringify([drawnIn.designSystem, drawnIn.components, drawnIn.canvas])
  );
  lastDrawnIn = { hash, in: drawnIn };
  return hash;
};

/** A key for a picture of `shown`, the parts of a node it depends on, drawn in `drawnIn`. */
export const pictureKey = (shown: unknown, drawnIn: DrawnIn) =>
  JSON.stringify([drawnInHash(drawnIn), shown]);
