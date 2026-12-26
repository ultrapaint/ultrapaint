/**
 * What a drag from the Library looks like (ADR 0016), drawn by the editor rather than the browser,
 * whose copy of the row and its hover action is not shown: over the panels a chip with the
 * component's name, and its picture once drawn; over the canvas, where it would land, the
 * component itself (`DragOverlay`). The picture is drawn as it would land, in the canvas's theme,
 * and kept while the canvas, its theme, the design system and the components stay the same.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import { defaultTheme } from "@ultrapaint/contracts/themes";
import type * as React from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useEditor } from "../state/editor.ts";
import { type DragPicture, showDragPicture, useDrag } from "./drag.ts";
import { INK, paperFor } from "./specimen-paper.ts";
import { drawSpecimen } from "./specimens.ts";

/** A transparent pixel: the drag picture the browser is given in place of its own. */
const NO_DRAG_IMAGE =
  typeof Image === "undefined"
    ? null
    : Object.assign(new Image(), {
        src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      });

/** Keeps the browser from drawing a drag of its own: the editor draws it. */
export const hideBrowserDragImage = (e: React.DragEvent) => {
  if (NO_DRAG_IMAGE && e.dataTransfer.setDragImage) {
    e.dataTransfer.setDragImage(NO_DRAG_IMAGE, 0, 0);
  }
};

/** The size a picture taken at twice the node's size draws the node at. */
const pictureSize = (src: string) =>
  new Promise<{ height: number; width: number } | null>((resolve) => {
    const image = new Image();
    image.onload = () =>
      resolve({
        height: image.naturalHeight / 2,
        width: image.naturalWidth / 2,
      });
    image.onerror = () => resolve(null);
    image.src = src;
  });

/** The pictures drawn, by component, and what they were drawn in. */
let drawn: {
  readonly in: readonly unknown[];
  readonly pictures: Map<string, Promise<DragPicture | null>>;
} = { in: [], pictures: new Map() };

/** A component's picture, drawn once for what it is drawn in: a change to any of it draws again. */
const pictureOf = (make: () => DesignNode, name: string) => {
  const { canvas, layout } = useEditor.getState();
  const { designSystem } = useDesignSystem.getState();
  const now = [
    canvas,
    layout.defaults?.theme,
    designSystem,
    useComponents.getState().components,
  ];
  if (now.some((part, i) => part !== drawn.in[i])) {
    drawn = { in: now, pictures: new Map() };
  }
  const kept = drawn.pictures.get(name);
  if (kept) {
    return kept;
  }
  const picture = drawSpecimen(make(), designSystem, {
    ...(canvas !== null && { canvas }),
    color: INK,
    scale: 2,
  })
    .catch(() => null)
    .then(async (src) => {
      const size = src ? await pictureSize(src) : null;
      return src && size ? { ...size, src } : null;
    });
  // One that did not draw is tried again by the next drag.
  picture.then((p) => {
    if (!p) {
      drawn.pictures.delete(name);
    }
  });
  drawn.pictures.set(name, picture);
  return picture;
};

/**
 * Draws the dragged component as it would land and gives it to the drag, if it still goes on.
 * None drawn: the canvas keeps saying where it lands, without the picture.
 */
export const drawDragPicture = async (make: () => DesignNode, name: string) => {
  const picture = await pictureOf(make, name);
  if (picture) {
    showDragPicture(name, picture);
  }
};

/**
 * What a Library drag carries over the panels, under the pointer: the component's name, with its
 * picture once drawn. Where it would land, the canvas draws the component instead.
 */
export const DragChip = () => {
  const dragged = useDrag((s) => s.dragged);
  const landing = useDrag((s) => s.drop !== null);
  const picture = useDrag((s) => s.picture);
  // The theme the picture is drawn in: the canvas's, else the design's default (ADR 0011).
  const canvasTheme = useEditor((s) => s.layout.defaults?.theme);
  const designTheme = useDesignSystem((s) => defaultTheme(s.designSystem));
  // Where the pointer was last heard, and in which drag.
  const [at, setAt] = useState<{
    readonly name: string;
    readonly x: number;
    readonly y: number;
  } | null>(null);
  const name = dragged?.kind === "new" ? dragged.name : "";
  useEffect(() => {
    if (!name) {
      return;
    }
    const follow = (e: DragEvent) =>
      setAt({ name, x: e.clientX, y: e.clientY });
    document.addEventListener("dragover", follow);
    return () => document.removeEventListener("dragover", follow);
  }, [name]);
  if (!name || at?.name !== name || landing) {
    return null;
  }
  return createPortal(
    <div
      className="pointer-events-none fixed z-50 flex max-w-48 flex-col gap-1 rounded-md bg-popover p-1 font-body-medium text-popover-foreground shadow-md ring-1 ring-border"
      data-drag-chip
      style={{ left: at.x + 12, top: at.y + 12 }}
    >
      {picture ? (
        <span
          className={cn(
            "flex h-16 items-center justify-center overflow-hidden rounded-sm p-1",
            paperFor(canvasTheme ?? designTheme)
          )}
        >
          <img
            alt=""
            className="max-h-full max-w-full object-contain"
            height={picture.height}
            src={picture.src}
            width={picture.width}
          />
        </span>
      ) : null}
      <span className="truncate px-1.5">{name}</span>
    </div>,
    document.body
  );
};
