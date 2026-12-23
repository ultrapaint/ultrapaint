/**
 * What the editor's keys do that is no store's own: undo and redo through the server, walking the
 * selection's tree, an arrow on the canvas, letting go of what Escape lets go of, editing a text, the selection's menu,
 * and the clipboard's events. Which key does what is the command list's (`commands.ts`);
 * `keymap.ts` hears the keys.
 */
import { childrenOf } from "@ultrapaint/design-document/tree";
import { useEffect } from "react";
import { frameOf } from "../canvas/editor-frame.ts";
import { cancelGesture } from "../canvas/frame-gesture.ts";
import { ARROWS, moveByKey } from "../canvas/frame-keys.ts";
import { endPen } from "../canvas/pen-tool.ts";
import { isFollowing } from "../canvas/pointer-gesture.ts";
import { vectorEditKey } from "../canvas/vector-edit.ts";
import { pickOf, useBoard } from "../state/board.ts";
import { panBy, windowPoint } from "../state/camera.ts";
import {
  clearCanvasPicks,
  framesPickedNow,
  useCanvasPicks,
} from "../state/canvas-picks.ts";
import { useComments } from "../state/comments.ts";
import { api } from "../state/connection.ts";
import { showMenu } from "../state/context-menu.ts";
import { pathIn, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { leaveIsolation } from "../state/isolation.ts";
import { layoutSaved } from "../state/page-layout.ts";
import { reportError, useProject } from "../state/project.ts";
import { select, selectedPageNow } from "../state/selection.ts";
import { allFrames, surfaceNow } from "../state/surface.ts";
import { variationsKey } from "../state/variations.ts";
import { onCopyEvent, onPasteEvent } from "./clipboard.ts";
import { isTyping, overlayOpen } from "./keys.ts";
import { selected } from "./node-actions.ts";

type EditorState = ReturnType<typeof useEditor.getState>;

/** Steps back or forward through everything the editor changed, files and canvas alike. */
export const undoOrRedo = async (redo: boolean) => {
  try {
    await layoutSaved();
    await (redo
      ? api().request("edit.redo", undefined)
      : api().request("edit.undo", undefined));
  } catch (error) {
    reportError(error);
  }
};

/** Edits the selected text in place; false when what is selected is no text. */
export const editSelectedText = () => {
  const { selection } = useEditor.getState();
  if (!selection || selected()?.node.type !== "text") {
    return false;
  }
  frameOf(selection.frame).editText(selection.nodeId);
  return true;
};

/**
 * Walks the selection's tree by an arrow: up and down through siblings, left to the parent, right
 * into the children; Escape goes to the parent, or lets go at the top. On the canvas only: the
 * presentation shows no selection. False when nothing selected is in a tree.
 */
export const walkSelection = (key: string) => {
  const s = useEditor.getState();
  const { selection } = s;
  if (s.workspace === "presentation" || !selection) {
    return false;
  }
  const path = pathIn(
    useDocuments.getState().docs,
    s.canvas,
    selection.frame,
    selection.nodeId
  );
  const node = path?.at(-1);
  if (!node) {
    return false;
  }
  const parent = path?.at(-2);
  const go = (id: string) => select({ frame: selection.frame, nodeId: id });
  if (key === "Escape" || key === "ArrowLeft") {
    if (parent && parent.type !== "page") {
      go(parent.id);
    } else if (key === "Escape") {
      select(null);
    }
  } else if (key === "ArrowRight") {
    const [child] = childrenOf(node);
    if (child) {
      go(child.id);
    }
  } else if (parent) {
    const siblings = childrenOf(parent);
    const idx = siblings.findIndex((c) => c.id === node.id);
    const sib = siblings[idx + (key === "ArrowDown" ? 1 : -1)];
    if (sib) {
      go(sib.id);
    }
  }
  return true;
};

/**
 * What Escape lets go of before the selection: an open comment, or one being written; the
 * presentation's commenting, which has no other tool to pick in its place; a selected page. False
 * when there was none of them.
 */
export const dismiss = () => {
  const s = useEditor.getState();
  const comments = useComments.getState();
  if (comments.draft || comments.open) {
    comments.setDraft(null);
    comments.setOpen(null);
    return true;
  }
  if (s.workspace === "presentation" && s.mode === "comment") {
    s.setMode("interact");
    return true;
  }
  return false;
};

/**
 * Another tool than Select put down, once nothing else is left to let go of: Escape picks Select,
 * as Figma's does. Not in the presentation, whose commenting `dismiss` ends, nor on a surface
 * without Select. False when Select is the tool already.
 */
export const backToSelect = () => {
  const s = useEditor.getState();
  if (
    s.mode === "select" ||
    s.workspace === "presentation" ||
    !surfaceNow().modes.includes("select")
  ) {
    return false;
  }
  s.setMode("select");
  return true;
};

/**
 * Escape: one step back from whatever is going on, the first of these that has something to put
 * away. What the pointer is doing (a frame moved or sized, a drag, a marquee, a group being drawn:
 * put back, nothing saved, the tool kept), a pan let go of fast that still goes on (stopped), a
 * thing's variations open (closed, ADR 0021), an app component edited in place (left), an open
 * comment or the presentation's commenting (`dismiss`), what the main area holds besides (a board's
 * pick), then the selection (its parent, or let go at the top: a page's root, the page), then the
 * tool (`backToSelect`). False when none had anything, and the key is the browser's.
 */
export const stepBack = (): boolean =>
  cancelGesture() ||
  endPen() ||
  vectorEditKey("Escape") ||
  variationsKey("Escape") ||
  leaveIsolation() ||
  dismiss() ||
  surfaceNow().escape() ||
  clearCanvasPicks() ||
  walkSelection("Escape") ||
  backToSelect();

/**
 * The context menu key, or ⇧F10, opens the menu of what is selected on the canvas, against it.
 * A focused row of a panel gets the browser's own contextmenu event instead, and opens its own.
 */
const openSelectionMenu = (s: EditorState) => {
  const frames = allFrames();
  // The page's root is the page: its menu is the page's, at its frame's corner (ADR 0011).
  const page = selectedPageNow();
  const pageBox = page ? frames[page] : undefined;
  if (page && pageBox) {
    showMenu({ kind: "page", pageId: page }, windowPoint(pageBox.x, pageBox.y));
    return true;
  }
  if (s.selection) {
    const { frame, nodeId } = s.selection;
    const box = frames[frame];
    const rect = s.rects[frame]?.[nodeId];
    if (!box) {
      return false;
    }
    const at = rect
      ? windowPoint(
          box.x + rect.x + rect.width / 2,
          box.y + rect.y + rect.height / 2
        )
      : windowPoint(box.x, box.y);
    showMenu({ frame, kind: "node", nodeId }, at);
    return true;
  }
  return false;
};

/** Nothing but the canvas has the focus: a panel's row or a button keeps its own keys. */
const onCanvasFocus = () =>
  document.activeElement === document.body ||
  document.activeElement?.closest("[data-canvas]") !== null;

/** The menu key, or ⇧F10, while the canvas has the focus; false when it opened no menu. */
export const openSelectionMenuByKey = () =>
  onCanvasFocus() && openSelectionMenu(useEditor.getState());

/** What an arrow pans by, in screen pixels: what one scrolls a page by. */
const PAN_STEP = 40;

/** How many times as far ⇧ takes an arrow, as it does a vector's points (`vectorEditKey`). */
const PAN_FAR = 10;

/** The focus is in what scrolls itself on the canvas, as a comment's replies do. */
const inScroller = () =>
  Boolean(document.activeElement?.closest("[data-canvas-scroll]"));

/**
 * Pans by an arrow the way it scrolls a page, with ⇧ (`far`) ten times as far: while the canvas
 * has the focus and not what scrolls on it, nothing on it is selected or picked and no gesture goes on, whose own view it
 * would move from under it. False otherwise.
 */
export const panByKey = (key: string, far = false) => {
  const way = ARROWS[key];
  if (
    !(way && onCanvasFocus()) ||
    inScroller() ||
    isFollowing() ||
    useEditor.getState().selection !== null ||
    useCanvasPicks.getState().ids.length > 0 ||
    pickOf(useBoard.getState()) !== null
  ) {
    return false;
  }
  const step = far ? PAN_STEP * PAN_FAR : PAN_STEP;
  // The view goes that way: what is on the canvas goes the other.
  panBy(-way.x * step, -way.y * step);
  return true;
};

/** Moves what is selected as a whole on the canvas by an arrow, while the canvas has the focus. */
const moveKey = (key: string, far = false) =>
  onCanvasFocus() && !inScroller() && moveByKey(key, far);

/**
 * An arrow on the canvas: moves the points selected in a vector opened for them, or what is
 * selected as a whole; walks the tree of an element inside it; or pans.
 */
export const arrowKey = (key: string) =>
  vectorEditKey(key) || moveKey(key) || walkSelection(key) || panByKey(key);

/** An arrow with ⇧: the points, or what is selected as a whole, ten times as far; or a far pan. */
export const farArrowKey = (key: string) =>
  vectorEditKey(key, true) || moveKey(key, true) || panByKey(key, true);

/**
 * Enter on a page or a node beside the pages selected as a whole, whose arrows move it: selects its
 * first element, as → does inside it. False on anything else, and where there is none.
 */
export const stepIn = () => {
  const s = useEditor.getState();
  const node = framesPickedNow().length === 1 ? selected()?.node : undefined;
  const [child] = node ? childrenOf(node) : [];
  if (!(child && s.selection) || s.workspace === "presentation") {
    return false;
  }
  select({ frame: s.selection.frame, nodeId: child.id });
  return true;
};

/** A clipboard event the editor may take: nothing typed in, no text selected, no overlay. */
const clipboardIsOurs = (e: ClipboardEvent) =>
  !(
    isTyping(e) ||
    overlayOpen() ||
    useProject.getState().settingsOpen ||
    useEditor.getState().workspace === "presentation" ||
    !(window.getSelection()?.isCollapsed ?? true)
  );

/** ⌘C, ⌘X and ⌘V copy, cut and paste nodes, through the system clipboard. */
export const useClipboardEvents = () => {
  useEffect(() => {
    const onCopy = (e: ClipboardEvent) => {
      if (clipboardIsOurs(e)) {
        onCopyEvent(e, e.type === "cut");
      }
    };
    // A file field of a running page takes a paste first.
    const onPaste = (e: ClipboardEvent) => {
      if (!e.defaultPrevented && clipboardIsOurs(e)) {
        onPasteEvent(e);
      }
    };
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCopy);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCopy);
      window.removeEventListener("paste", onPaste);
    };
  }, []);
};
