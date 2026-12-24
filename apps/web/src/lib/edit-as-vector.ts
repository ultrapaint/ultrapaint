/**
 * An SVG image made a vector (ADR 0027): its file read, its markup turned into a vector, or a
 * group of vectors, that takes the image's place, size and look. An image whose SVG a vector
 * cannot hold stays an image, and the person is told why.
 */
import type { DesignNode, ImageNode } from "@ultrapaint/contracts/document";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import {
  importSvg,
  scaleStrokes,
} from "@ultrapaint/design-document/svg-import";
import { idsOf } from "@ultrapaint/design-document/tree";
import {
  viewBoxOf,
  writeViewBox,
} from "@ultrapaint/design-document/vector-draw";
import { assetUrlOf } from "@ultrapaint/preview-core/render-setup";
import { useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";
import { assetsAddress } from "../canvas/preview-module.ts";
import {
  applyEdits,
  docOfFrame,
  rootOfFrame,
  useDocuments,
} from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { select } from "../state/selection.ts";

const SVG_FILE_RE = /\.svg(?:[?#]|$)/i;
const SVG_DATA_RE = /^data:image\/svg\+xml/i;

/** Whether an image's source is an SVG: a file named `.svg`, or SVG in a data URL. */
export const isSvgSource = (src: string | undefined): src is string =>
  src !== undefined && (SVG_FILE_RE.test(src) || SVG_DATA_RE.test(src));

/** The markup of an SVG data URL, in base64 or written out. */
const markupOfDataUrl = (src: string) => {
  const comma = src.indexOf(",");
  const head = src.slice(0, comma);
  const body = src.slice(comma + 1);
  return head.endsWith(";base64")
    ? new TextDecoder().decode(
        Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
      )
    : decodeURIComponent(body);
};

/** An image's SVG markup, read from its data URL or fetched from where the canvas finds it. */
const markupOf = async (src: string, canvas: string) => {
  if (SVG_DATA_RE.test(src)) {
    return markupOfDataUrl(src);
  }
  const response = await fetch(assetUrlOf(assetsAddress(), canvas, src));
  if (!response.ok) {
    throw new Error(`The SVG could not be read (${response.status})`);
  }
  return response.text();
};

/**
 * What an image is and shows, which a vector in its place has no field for, or one that means
 * something else there: an image's fill is behind it and its radius clips its box, where a
 * vector's fill paints its paths and its radius rounds their corners.
 */
const IMAGE_ONLY = new Set([
  "alt",
  "children",
  "fill",
  "fit",
  "id",
  "radius",
  "src",
  "tint",
  "type",
]);

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The drawing scaled to fit a box of this size and centred in it, as an SVG image draws: a vector
 * by its view box grown to the box's proportions, a group by its shapes moved and scaled, its
 * strokes with it.
 */
const fitted = (
  imported: DesignNode,
  width: number,
  height: number
): DesignNode => {
  const w = typeof imported.width === "number" ? imported.width : 0;
  const h = typeof imported.height === "number" ? imported.height : 0;
  if (w <= 0 || h <= 0) {
    return imported;
  }
  const s = Math.min(width / w, height / h);
  if (imported.type === "vector") {
    const box = viewBoxOf(imported);
    const grownW = (box.width * width) / (w * s);
    const grownH = (box.height * height) / (h * s);
    return {
      ...scaleStrokes(imported, s),
      viewBox: writeViewBox({
        height: grownH,
        width: grownW,
        x: box.x - (grownW - box.width) / 2,
        y: box.y - (grownH - box.height) / 2,
      }),
    } as DesignNode;
  }
  if (imported.type !== "group") {
    return imported;
  }
  const dx = (width - w * s) / 2;
  const dy = (height - h * s) / 2;
  const scaled = (n: unknown) => (typeof n === "number" ? round(n * s) : n);
  return {
    ...imported,
    children: imported.children.map((child) => ({
      ...scaleStrokes(child, s),
      height: scaled(child.height),
      width: scaled(child.width),
      x: round(dx + (typeof child.x === "number" ? child.x : 0) * s),
      y: round(dy + (typeof child.y === "number" ? child.y : 0) * s),
    })) as DesignNode[],
  };
};

/** The drawing at this size, everything in it scaled to it. */
export const atSize = (
  imported: DesignNode,
  width: number,
  height: number
): DesignNode =>
  ({ ...fitted(imported, width, height), height, width }) as DesignNode;

/**
 * The node `imported` drawn in an image's place: the image's box and look, the drawing fitted
 * into the box when its size is a number, named as the image was.
 */
export const inPlaceOf = (
  image: ImageNode,
  imported: DesignNode
): DesignNode => {
  const kept = Object.fromEntries(
    Object.entries(image).filter(([key]) => !IMAGE_ONLY.has(key))
  );
  const name = image.name ?? (image.alt === "" ? undefined : image.alt);
  const drawing =
    typeof image.width === "number" && typeof image.height === "number"
      ? fitted(imported, image.width, image.height)
      : imported;
  return {
    ...drawing,
    ...kept,
    ...(name === undefined ? {} : { name }),
  } as DesignNode;
};

/** Why an SVG image cannot become a vector, its file read and tried; null when it can, or while it is read. */
const refusalOf = async (src: string, canvas: string) => {
  try {
    const imported = importSvg(await markupOf(src, canvas), (p) => p);
    return imported.ok ? null : `This SVG stays an image: ${imported.reason}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

/** Why the SVG image `src` cannot become a vector, for *Edit as vector* to say; null when it can. */
export const useVectorRefusal = (src: string | undefined) => {
  const canvas = useEditor((s) => s.canvas);
  const [refusal, setRefusal] = useState<{
    reason: string | null;
    src: string;
  } | null>(null);
  useEffect(() => {
    if (canvas === null || !isSvgSource(src)) {
      return;
    }
    let live = true;
    refusalOf(src, canvas).then((reason) => {
      if (live) {
        setRefusal({ reason, src });
      }
    });
    return () => {
      live = false;
    };
  }, [canvas, src]);
  return refusal !== null && refusal.src === src ? refusal.reason : null;
};

/** Replaces the SVG image `nodeId` of `frame` by vectors of its drawing, and selects them. */
export const editImageAsVector = async (frame: string, image: ImageNode) => {
  const { canvas } = useEditor.getState();
  if (canvas === null || !isSvgSource(image.src)) {
    return;
  }
  let markup: string;
  try {
    markup = await markupOf(image.src, canvas);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : String(error));
    return;
  }
  const root = rootOfFrame(useDocuments.getState().docs, canvas, frame);
  const imported = importSvg(markup, makeIdGenerator(root ? idsOf(root) : []));
  if (!imported.ok) {
    toast.error(`This SVG stays an image: ${imported.reason}`);
    return;
  }
  const node = inPlaceOf(image, imported.node);
  const result = await applyEdits(
    [
      {
        doc: docOfFrame(frame, canvas),
        ops: [{ ids: [image.id], node, op: "replace" }],
      },
    ],
    "Edit as vector"
  );
  if (result) {
    select({ frame, nodeId: node.id });
  }
};
