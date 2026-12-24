/**
 * Images pasted or dropped on the canvas: saved into the shared assets, and shown by an image
 * node placed where they were dropped, the next one to the right of the one before. An SVG file
 * lands as a vector, editable at once, and as an image only when it cannot be one (ADR 0027).
 */

import type { DesignNode } from "@ultrapaint/contracts/document";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import { importSvg } from "@ultrapaint/design-document/svg-import";
import { atSize } from "../lib/edit-as-vector.ts";
import { insertNodesAt } from "../lib/node-actions.ts";
import { placeOnCanvas } from "../state/canvas-grid.ts";
import { api } from "../state/connection.ts";
import { useEditor } from "../state/editor.ts";
import { reportError } from "../state/project.ts";
import { ensureEditable } from "../state/setup.ts";

/** Widest an image lands at, in canvas units; a screenshot would otherwise cover everything. */
const MAX_IMAGE_WIDTH = 480;

const SVG_EXTENSION_RE = /\.svg$/i;

const base64Of = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const sizeOf = async (file: File) => {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { height: bitmap.height, width: bitmap.width };
    bitmap.close();
    return size;
  } catch {
    // An SVG without intrinsic size: a square it can be resized from.
    return { height: 240, width: 240 };
  }
};

/** Where on the canvas a paste lands when nothing is selected: the pointer, else the view's centre. */
let pastePointOf: (() => { x: number; y: number }) | null = null;

/** The canvas says where a paste lands while it is mounted. */
export const setPastePoint = (of: (() => { x: number; y: number }) | null) => {
  pastePointOf = of;
};

export const pastePoint = () => pastePointOf?.() ?? null;

/** An SVG file as a vector at most `MAX_IMAGE_WIDTH` wide, or null when it stays an image. */
const vectorOf = async (file: File): Promise<DesignNode | null> => {
  if (file.type !== "image/svg+xml") {
    return null;
  }
  const imported = importSvg(await file.text(), makeIdGenerator());
  if (!imported.ok) {
    return null;
  }
  const { node } = imported;
  const width = typeof node.width === "number" ? node.width : 0;
  const height = typeof node.height === "number" ? node.height : 0;
  const scale = width > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / width : 1;
  return scale === 1
    ? node
    : atSize(node, MAX_IMAGE_WIDTH, Math.round(height * scale));
};

/** Files a drop or a paste carries that the canvas shows as images. */
export const imageFiles = (files: FileList | readonly File[] | null) =>
  Array.from(files ?? []).filter((f) => f.type.startsWith("image/"));

/** Saves each image into the shared assets and puts an image node on the canvas at `at`. */
export const addImages = async (
  files: readonly File[],
  at: { x: number; y: number }
) => {
  const { canvas } = useEditor.getState();
  if (!ensureEditable() || canvas === null) {
    return;
  }
  let { x } = at;
  // One after the other: each lands to the right of the one before.
  for (const file of files) {
    try {
      // biome-ignore lint/performance/noAwaitInLoops: each image is placed beside the last.
      const vector = await vectorOf(file);
      if (vector) {
        await insertNodesAt(
          { at: placeOnCanvas({ x, y: at.y }), kind: "canvas" },
          [
            {
              ...vector,
              name: vector.name ?? file.name.replace(SVG_EXTENSION_RE, ""),
            },
          ],
          "Add a vector"
        );
        x += (typeof vector.width === "number" ? vector.width : 0) + 40;
        continue;
      }
      const [data, natural] = await Promise.all([base64Of(file), sizeOf(file)]);
      const scale = Math.min(1, MAX_IMAGE_WIDTH / natural.width);
      const width = Math.round(natural.width * scale);
      const { src } = await api().request("assets.upload", {
        data,
        name: file.name || `image.${file.type.split("/")[1] ?? "png"}`,
      });
      await insertNodesAt(
        // On the grid when it is on, the next image too.
        { at: placeOnCanvas({ x, y: at.y }), kind: "canvas" },
        [
          {
            alt: file.name,
            height: Math.round(natural.height * scale),
            id: "img",
            src,
            type: "image",
            width,
          },
        ],
        "Add an image"
      );
      x += width + 40;
    } catch (error) {
      reportError(error);
    }
  }
};
