/**
 * The one context menu of the editor. Whatever is right-clicked — a node on the canvas or its
 * row in the layers, a page, a comment, a component of the Library — asks for the menu of a
 * target, and `<ContextMenuHost />` draws it. The same target gives the same menu wherever it was clicked.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { MouseEvent as ReactMouseEvent } from "react";
import { create } from "zustand";

/** A point in a frame's own coordinates, or on the canvas. */
export interface Point {
  x: number;
  y: number;
}

export type MenuTarget =
  /** A node of a frame; `at` is where in the frame it was clicked. */
  | { kind: "node"; frame: string; nodeId: string; at?: Point }
  /** A page as a whole; `at` is where in its frame it was clicked. */
  | { kind: "page"; pageId: string; at?: Point }
  /** The empty canvas, at a point of the canvas. */
  | { kind: "canvas"; at: Point }
  /** The points of a vector opened for them (ADR 0027). */
  | { kind: "points"; frame: string; nodeId: string }
  /** A canvas of the list in the Pages panel. */
  | { kind: "canvasEntry"; canvasId: string }
  | { kind: "comment"; commentId: string }
  /** An entry of the Library: a system component, or an app component. */
  | {
      kind: "component";
      name: string;
      make: () => DesignNode;
    }
  /** A chat; `inList` on a row of the chat list, where it can be renamed in place (ADR 0019). */
  | { kind: "thread"; threadId: string; inList?: boolean };

/** Where the menu opens: a point of the window, or against an element (a ⋮ button). */
export type MenuAnchor = Point | Element;

interface Request {
  anchor: MenuAnchor;
  id: number;
  target: MenuTarget;
}

// `open` is kept apart from `request` so the content stays while the menu animates out.
export const useContextMenu = create<{
  /** An item was picked, as opposed to the menu being dismissed. */
  chosen: boolean;
  open: boolean;
  request: Request | null;
}>(() => ({ chosen: false, open: false, request: null }));

let nextId = 1;

export const showMenu = (target: MenuTarget, anchor: MenuAnchor) => {
  const id = nextId;
  nextId += 1;
  useContextMenu.setState({
    chosen: false,
    open: true,
    request: { anchor, id, target },
  });
};

export const closeMenu = () => useContextMenu.setState({ open: false });

/**
 * The browser's own menu is kept away at once, and the target's opens at the pointer. The event
 * does not go on: a row inside another row, a node inside a frame, is the one that was meant.
 */
export const openMenuAt = (
  e: ReactMouseEvent | MouseEvent,
  target: MenuTarget
) => {
  e.preventDefault();
  e.stopPropagation();
  showMenu(target, { x: e.clientX, y: e.clientY });
};

/** Keeps the browser's menu away while the target is still being worked out. */
export const holdMenu = (e: ReactMouseEvent | MouseEvent) => {
  e.preventDefault();
  e.stopPropagation();
  return { x: e.clientX, y: e.clientY };
};
