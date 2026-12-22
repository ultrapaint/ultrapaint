/**
 * The Pen tool (ADR 0027): a click puts a corner point, a press dragged puts a smooth one with its
 * handles mirrored, and the path runs from the last point to the pointer until it ends. A click
 * on the first point closes it into a filled shape; Enter or Escape, or another tool, ends it open,
 * a stroked line. It lands where a drop at its top-left corner would, as a vector the size of what
 * was drawn, and the tool hands back to Select.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import { tokenOf } from "@ultrapaint/contracts/token-table";
import { idPrefix, makeIdGenerator } from "@ultrapaint/design-document/ids";
import { writeViewBox } from "@ultrapaint/design-document/vector-draw";
import {
  type Anchor,
  boundsOf,
  mapPath,
  type Point,
  type Subpath,
  writePath,
} from "@ultrapaint/design-document/vector-path";
import type { PointerEvent as ReactPointerEvent } from "react";
import { create } from "zustand";
import { insertNodesAt } from "../lib/node-actions.ts";
import { canvasPoint } from "../state/camera.ts";
import { placeOnCanvas } from "../state/canvas-grid.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useEditor } from "../state/editor.ts";
import { placementAt, placeOfDrop } from "./drag.ts";
import { followPointer } from "./pointer-gesture.ts";

interface PenStore {
  /** The points put so far, in the canvas's coordinates. */
  anchors: readonly Anchor[];
  /** Where the pointer is, for the segment still to be put. */
  pointer: Point | null;
}

export const usePen = create<PenStore>(() => ({ anchors: [], pointer: null }));

/** Within this many screen pixels of the first point, a click closes the path. */
const CLOSE_RADIUS = 8;
/** A press moved less than this many screen pixels put a corner. */
const DRAG_SLOP = 3;

const zoom = () => useEditor.getState().view.zoom;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The point with its handles: `out` where the pointer is, `in` mirrored through the point. */
export const smoothAt = (a: Point, out: Point): Anchor => ({
  in: { x: 2 * a.x - out.x, y: 2 * a.y - out.y },
  out,
  x: a.x,
  y: a.y,
});

/** Whether a press at `p` would close the path on its first point. */
export const closesAt = (anchors: readonly Anchor[], p: Point, scale = 1) => {
  const [first] = anchors;
  return (
    anchors.length >= 2 &&
    first !== undefined &&
    distance(first, p) * scale <= CLOSE_RADIUS
  );
};

const paintOf = (token: string, plain: string) => {
  const ds = useDesignSystem.getState().designSystem;
  return tokenOf(ds, token) ? `$${token}` : plain;
};

/**
 * The vector a path drawn on the canvas makes: its size what the path covers, its paths in that
 * box's pixels from 0, filled when closed and stroked when open.
 */
export const penNode = (
  path: Subpath
): { at: Point; node: DesignNode } | null => {
  const bounds = boundsOf([path]);
  if (!bounds) {
    return null;
  }
  const width = Math.max(1, Math.ceil(bounds.width));
  const height = Math.max(1, Math.ceil(bounds.height));
  const local = mapPath([path], (p) => ({
    x: p.x - bounds.x,
    y: p.y - bounds.y,
  }));
  const paint = path.closed
    ? { fill: paintOf("color-muted", "#d9d9d9") }
    : {
        fill: "none",
        stroke: paintOf("color-foreground", "#000000"),
        strokeWidth: 1,
      };
  return {
    at: { x: bounds.x, y: bounds.y },
    node: {
      ...paint,
      height,
      id: makeIdGenerator()(idPrefix("vector")),
      name: "Vector",
      paths: [{ d: writePath(local) }],
      type: "vector",
      viewBox: writeViewBox({ height, width, x: 0, y: 0 }),
      width,
    },
  };
};

const reset = () => usePen.setState({ anchors: [], pointer: null });

/**
 * Ends the path: puts it on the page when it has a segment, and goes back to Select unless
 * another tool was picked (`keepTool`). False when nothing was being drawn.
 */
export const endPen = (closed = false, keepTool = false): boolean => {
  const { anchors } = usePen.getState();
  reset();
  if (anchors.length === 0) {
    return false;
  }
  if (!keepTool) {
    useEditor.getState().setMode("select");
  }
  const made = anchors.length >= 2 ? penNode({ anchors, closed }) : null;
  if (made) {
    const drop = placementAt(made.at.x, made.at.y) ?? { kind: "canvas" };
    insertNodesAt(placeOfDrop(drop, made.at), [made.node], "Draw a path");
  }
  return true;
};

/** Backspace while drawing: takes the last point back. False when nothing was being drawn. */
export const undoPenPoint = (): boolean => {
  const { anchors } = usePen.getState();
  if (anchors.length === 0) {
    return false;
  }
  usePen.setState({ anchors: anchors.slice(0, -1) });
  return true;
};

const replaceLast = (anchor: Anchor) =>
  usePen.setState((s) => ({ anchors: [...s.anchors.slice(0, -1), anchor] }));

/** A press with the Pen: a point, dragged into a smooth one, or the path closed on its first. */
export const pressPen = (e: ReactPointerEvent, free: boolean) => {
  const p = placeOnCanvas(canvasPoint(e.clientX, e.clientY), free);
  const { anchors } = usePen.getState();
  const closing = closesAt(anchors, p, zoom());
  const [first] = anchors;
  if (closing && first) {
    // Dragged from the first point, the press shapes the curve that closes the path.
    followPointer(e, {
      cancel: () => endPen(true),
      move: (ev) => {
        const to = canvasPoint(ev.clientX, ev.clientY);
        if (distance(to, first) * zoom() > DRAG_SLOP) {
          const smooth = smoothAt(first, to);
          usePen.setState((s) => ({
            anchors: [
              { ...smooth, in: smooth.out, out: smooth.in },
              ...s.anchors.slice(1),
            ],
          }));
        }
      },
      up: () => endPen(true),
    });
    return;
  }
  usePen.setState({ anchors: [...anchors, p], pointer: p });
  followPointer(e, {
    cancel: () => undefined,
    move: (ev) => {
      const to = canvasPoint(ev.clientX, ev.clientY);
      replaceLast(distance(to, p) * zoom() > DRAG_SLOP ? smoothAt(p, to) : p);
      usePen.setState({ pointer: to });
    },
    up: () => undefined,
  });
};

/** The pointer over the canvas with the Pen: where the next segment would go. */
export const hoverPen = (clientX: number, clientY: number, free: boolean) => {
  if (usePen.getState().anchors.length > 0) {
    usePen.setState({
      pointer: placeOnCanvas(canvasPoint(clientX, clientY), free),
    });
  }
};
