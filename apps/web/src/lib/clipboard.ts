/**
 * Copying and pasting nodes. What is copied is kept here, for the context menu to paste, and
 * written to the system clipboard as marked JSON, so that ⌘V brings it back in another tab too.
 * A copy takes every node selected, and a paste puts them all back, side by side, as one undo
 * step. Ids are the server's to settle: an insert keeps a pasted node's ids unless they are taken.
 */

import type { DesignNode } from "@ultrapaint/contracts/document";
import { isInstanceLayer } from "@ultrapaint/design-document/instance-layers";
import { nodeLabel } from "@ultrapaint/design-document/tree";
import type { HtmlConversion } from "@ultrapaint/html-import/convert";
import { create } from "zustand";
import { toast } from "@/components/ui/toast";
import { placementAt, placeOfDrop } from "../canvas/drag.ts";
import { pastePoint } from "../canvas/items.ts";
import { placeOnCanvas } from "../state/canvas-grid.ts";
import { settledPicks, useCanvasPicks } from "../state/canvas-picks.ts";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { nodeIn, useDocuments } from "../state/documents.ts";
import { type Selection, useEditor } from "../state/editor.ts";
import {
  actedOn,
  allSelected,
  deleteNodes,
  insertNodes,
  insertNodesAt,
  nodeContext,
  outermost,
  pageContext,
} from "./node-actions.ts";
import { nodesFromText, textOfNodes } from "./node-text.ts";
import { markupOn, notCarried, pastedTitle } from "./paste-markup.ts";

export const useClipboard = create<{ nodes: readonly DesignNode[] }>(() => ({
  nodes: [],
}));

/**
 * Keeps the nodes to paste. `write` puts them on the system clipboard too; a copy event does
 * that itself, through its own clipboard data.
 */
const keep = (nodes: readonly DesignNode[], write: boolean) => {
  useClipboard.setState({ nodes });
  if (write) {
    navigator.clipboard?.writeText(textOfNodes(nodes)).catch(() => undefined);
  }
  const [first] = nodes;
  toast(
    nodes.length === 1 && first
      ? `Copied ${nodeLabel(first)}`
      : `Copied ${nodes.length} elements`
  );
};

/**
 * The selections to copy, and their nodes: a page's root is the page, copied by duplicating it
 * instead; a layer of an instance is its main component's, copied there (ADR 0015); and a node
 * inside another copied goes with it.
 */
const copyable = (target?: Selection) => {
  const { docs } = useDocuments.getState();
  const { canvas } = useEditor.getState();
  const targets = outermost(actedOn(target)).flatMap((t) => {
    const node = nodeIn(docs, canvas, t.frame, t.nodeId);
    return node && node.type !== "page" && !isInstanceLayer(t.nodeId)
      ? [{ node, target: t }]
      : [];
  });
  return {
    nodes: targets.map((t) => t.node),
    targets: targets.map((t) => t.target),
  };
};

/** Copies the nodes; the ones copied, none when there was nothing to copy. */
export const copyNode = (target?: Selection, write = true) => {
  const { nodes } = copyable(target);
  if (nodes.length > 0) {
    keep(nodes, write);
  }
  return nodes;
};

export const cutNode = (target?: Selection, write = true) => {
  const { nodes, targets } = copyable(target);
  if (nodes.length > 0) {
    keep(nodes, write);
    deleteNodes(targets);
  }
  return nodes;
};

/** Pastes into the node, or after it when it holds nothing: where the Library inserts. */
export const pasteInto = (
  target?: Selection,
  nodes = useClipboard.getState().nodes
) => insertNodes(nodes, nodeContext(target), "Paste");

/** Pastes at the end of a page. */
export const pasteIntoPage = (
  pageId: string,
  nodes = useClipboard.getState().nodes
) => insertNodes(nodes, pageContext(pageId), "Paste");

/**
 * Pastes at a point of the canvas: into what is under it in a page, as a drop there would, or
 * onto the canvas itself, the top left corner of the first node at the point.
 */
export const pasteAt = async (
  at: { x: number; y: number },
  nodes = useClipboard.getState().nodes
) => {
  const drop = nodes.length > 0 ? placementAt(at.x, at.y) : null;
  if (!drop) {
    return;
  }
  // On the canvas it lands on the grid when the grid is on, each a little below and to the right
  // of the one before; in a page, side by side where the page places them.
  const placed = drop.kind === "canvas" ? placeOnCanvas(at) : at;
  await insertNodesAt(placeOfDrop(drop, placed), nodes, "Paste");
};

/** A copy event: the selected nodes go onto the clipboard. True when they were taken. */
export const onCopyEvent = (e: ClipboardEvent, cut: boolean) => {
  const { nodes } = copyable();
  if (!(nodes.length > 0 && e.clipboardData)) {
    return false;
  }
  e.preventDefault();
  e.clipboardData.setData("text/plain", textOfNodes(nodes));
  if (cut) {
    cutNode(undefined, false);
  } else {
    keep(nodes, false);
  }
  return true;
};

/** Neither an element nor a frame is selected: a click on the canvas let go of everything. */
const nothingSelected = () =>
  allSelected().length === 0 &&
  settledPicks(useCanvasPicks.getState()).length === 0;

/**
 * Markup's layers pasted where the Library would insert, as one undo step, then the toast saying
 * how many landed and what they did not carry (ADR 0010); nothing landed, it says why.
 */
const landMarkup = async ({ nodes, warnings }: HtmlConversion) => {
  if (nodes.length === 0) {
    toast("Nothing to paste", {
      description: notCarried(warnings) ?? "The markup shows nothing.",
    });
    return;
  }
  useClipboard.setState({ nodes });
  // A drawing with nothing selected lands where the pointer is (ADR 0027); markup goes into the page.
  const drawing = nodes.every((n) => n.type === "vector");
  const point = drawing && nothingSelected() ? pastePoint() : null;
  if (point) {
    await pasteAt(point, nodes);
  } else if ((await pasteInto(undefined, nodes)).length === 0) {
    toast("Nothing to paste", {
      description: "Select a page or an element to paste into.",
    });
    return;
  }
  toast(pastedTitle(nodes), { description: notCarried(warnings) });
};

/** Markup on the clipboard pasted as layers (ADR 0010). True when the paste was markup. */
const pasteMarkup = (e: ClipboardEvent) => {
  const markup = e.clipboardData
    ? markupOn(
        e.clipboardData,
        useDesignSystem.getState().designSystem,
        useComponents.getState().catalogue
      )
    : null;
  if (!markup) {
    return false;
  }
  e.preventDefault();
  if (markup.kind === "jsx") {
    toast("JSX isn’t pasted as layers", {
      description: "Paste its HTML, as a browser renders it.",
    });
  } else {
    landMarkup(markup.conversion);
  }
  return true;
};

/**
 * A paste event: nodes of ours on the clipboard go where the Library would insert, and markup
 * becomes layers there; image files are the canvas's.
 */
export const onPasteEvent = (e: ClipboardEvent) => {
  const nodes = nodesFromText(e.clipboardData?.getData("text/plain") ?? "");
  if (!nodes) {
    return pasteMarkup(e);
  }
  e.preventDefault();
  useClipboard.setState({ nodes });
  pasteInto(undefined, nodes);
  return true;
};
