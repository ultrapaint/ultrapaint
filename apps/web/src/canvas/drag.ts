/**
 * Dragging things across the canvas: a node to another place in its page, into another page or
 * out onto the canvas; a node on the canvas around it or into a page; something new from the
 * Library into a page or onto the canvas. One controller for all of them, because they share the
 * question that matters — where would this land — and the line that answers it: between a
 * stack's children, or the outline of a group, which places what lands in it where it is let go
 * (ADR 0009). The documents say what is a container and which way it lays out its children, so
 * the answer is read off them, and only the rectangles are asked of the preview.
 *
 * Alt copies instead of moving, as it does in every design tool. With the grid on, what lands on
 * the canvas lands on the grid, unless ⌘/Ctrl is held. A component from the Library dragged with
 * Alt held over an instance swaps it for itself (ADR 0015): the page's instance under the pointer,
 * or with ⌘/Ctrl too, the innermost, a layer of another.
 */

import type { Box } from "@ultrapaint/contracts/canvas-layout";
import { type ComponentMeta, metaOf } from "@ultrapaint/contracts/catalogue";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Rect } from "@ultrapaint/contracts/preview";
import { runsInRow } from "@ultrapaint/design-document/css";
import {
  findLayer,
  isLayerOf,
} from "@ultrapaint/design-document/instance-layers";
import {
  canvasDocOf,
  childrenOf,
  findPath,
} from "@ultrapaint/design-document/tree";
import { create } from "zustand";
import {
  groupInset,
  insertNodesAt,
  keepsDrawnHeight,
  moveNodes,
  nodesOf,
  type Place,
} from "../lib/node-actions.ts";
import { placesComponent, swapInstance } from "../lib/swap.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { holdsChildren, useComponents } from "../state/components.ts";
import {
  appFileOf,
  docOfFrame,
  rootOfFrame,
  useDocuments,
} from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf } from "../state/frame-ref.ts";
import { holdUntil } from "../state/page-layout.ts";
import { noteLanded } from "../state/recent-components.ts";
import { allFrames, surfaceNow } from "../state/surface.ts";
import { frameOf } from "./editor-frame.ts";
import { snapPoint } from "./snap.ts";

/** Type of the data a Library entry's drag carries: the node it inserts, as JSON. */
export const LIBRARY_MIME = "application/ultrapaint-node";

/** A node dragged with others, and where it was in its frame when the drag began. */
export interface DraggedNode {
  readonly node: DesignNode;
  readonly rect: Rect;
}

export type Dragged =
  | {
      frame: string;
      kind: "node";
      node: DesignNode;
      /**
       * Every node dragged when several selected in the frame are dragged together (ADR 0024),
       * the one pressed among them, in their order in the tree, each with where it was. Absent
       * when it is dragged alone.
       */
      nodes?: readonly DraggedNode[];
      /** Where the node was, in its frame, when the drag began. */
      rect: Rect;
    }
  | {
      /** A node placed on the canvas, moved whole. */
      frame: string;
      kind: "loose";
      nodeId: string;
      /** Where it was when the drag began. */
      origin: { x: number; y: number };
    }
  | {
      /** Where the component is imported from, for a Library drag: what an Alt swap places. */
      from?: string;
      kind: "new";
      name: string;
    };

/** Where a drop would land, with what to draw for it; coordinates are the canvas's own. */
export type Drop =
  | {
      /** The container, outlined when the node would become its only child. */
      box: Rect | null;
      frame: string;
      index: number;
      /** The line between the siblings it would land between. */
      line: Rect | null;
      kind: "into";
      parent: string;
      /**
       * Set when the container is a group, which places what lands in it where it is let go
       * (ADR 0009): the group's top left on the canvas, and the height it is drawn at when it
       * keeps it (`keepsDrawnHeight`).
       */
      group?: {
        readonly keptHeight?: number;
        readonly origin: { readonly x: number; readonly y: number };
      };
    }
  | { kind: "canvas" }
  /** An instance swapped for the component dragged from the Library (ADR 0015), outlined. */
  | { frame: string; kind: "swap"; nodeId: string; rect: Rect };

/** Where a drop puts what it carries: anywhere but in place of an instance. */
export type PlacingDrop = Exclude<Drop, { kind: "swap" }>;

/**
 * A picture of what a Library drag carries, drawn as it would land (ADR 0016): its own size on
 * the canvas, in canvas pixels.
 */
export interface DragPicture {
  readonly height: number;
  readonly src: string;
  readonly width: number;
}

interface DragStore {
  copy: boolean;
  dragged: Dragged | null;
  drop: Drop | null;
  /** ⌘/Ctrl is held: it lands where it is let go, off the grid. */
  free: boolean;
  /** Where the pointer holds what it drags, from that thing's top left corner. */
  grab: { x: number; y: number };
  /** What a Library drag looks like once drawn: until then, and for anything else, none. */
  picture: DragPicture | null;
  /** Pointer position on the canvas. */
  pointer: { x: number; y: number };
}

export const useDrag = create<DragStore>(() => ({
  copy: false,
  dragged: null,
  drop: null,
  free: false,
  grab: { x: 0, y: 0 },
  picture: null,
  pointer: { x: 0, y: 0 },
}));

/**
 * Where what is dragged would land on the canvas: its top left corner, on the grid when it
 * snaps. `grid` is passed by a component that redraws when the grid is switched.
 */
export const landingPoint = (
  pointer: { x: number; y: number },
  grab: { x: number; y: number },
  free: boolean,
  grid = useCanvasGrid.getState().visible
) => {
  const at = { x: pointer.x - grab.x, y: pointer.y - grab.y };
  return grid && !free ? snapPoint(at) : round(at);
};

// ---- Geometry ----

/**
 * Where the ground is in the window, as the ground on screen measured it when it was laid out
 * (`CanvasGround`): a pointer move reading it off the DOM would make the browser lay out again
 * what the last move changed, once per event. The window's corner while no ground is on screen.
 */
let ground = { left: 0, top: 0 };

/** The ground on screen says where it is, whenever it is laid out; the window's corner as it goes. */
export const groundIsAt = (origin: { left: number; top: number }) => {
  ground = origin;
};

/** A pointer event's position in the canvas's own coordinates. */
export const canvasPoint = (clientX: number, clientY: number) => {
  const { x, y, zoom } = useEditor.getState().view;
  return {
    x: (clientX - ground.left - x) / zoom,
    y: (clientY - ground.top - y) / zoom,
  };
};

/** The frame under a canvas point: nodes on the canvas lie over pages. */
const frameAt = (x: number, y: number, except?: string): string | null => {
  const inside = ([id, f]: [string, Box]) =>
    id !== except &&
    x >= f.x &&
    y >= f.y &&
    x <= f.x + f.width &&
    y <= f.y + f.height;
  const entries = Object.entries(allFrames());
  const isNode = ([id]: [string, Box]) => frameRefOf(id).kind === "node";
  const node = entries.filter(isNode).findLast(inside);
  return (node ?? entries.find((e) => !isNode(e) && inside(e)))?.[0] ?? null;
};

const offset = (r: Rect, f: Box): Rect => ({
  height: r.height,
  width: r.width,
  x: r.x + f.x,
  y: r.y + f.y,
});

/** The line in front of `rect`, or after it, across the axis the siblings run along. */
const lineAt = (r: Rect, row: boolean, after: boolean): Rect =>
  row
    ? { height: r.height, width: 0, x: after ? r.x + r.width : r.x, y: r.y }
    : { height: 0, width: r.width, x: r.x, y: after ? r.y + r.height : r.y };

// ---- Where a drop lands ----

/** Where a node carried was from the one pressed, which the pointer holds. */
export const offsetInDrag = (
  dragged: Extract<Dragged, { kind: "node" }>,
  carried: DraggedNode
) => ({
  x: carried.rect.x - dragged.rect.x,
  y: carried.rect.y - dragged.rect.y,
});

/** The nodes a drag carries, the one pressed first when it carries one alone. */
export const nodesDragged = (
  dragged: Extract<Dragged, { kind: "node" }>
): readonly DraggedNode[] => dragged.nodes ?? [dragged];

/** The dragged nodes that live in the document being dropped into, by their ids. */
const draggedIn = (dragged: Dragged, doc: string): readonly string[] => {
  const { canvas } = useEditor.getState();
  if (dragged.kind === "node" && docOfFrame(dragged.frame, canvas) === doc) {
    return nodesDragged(dragged).map((d) => d.node.id);
  }
  if (dragged.kind === "loose" && doc === canvasDocOf(canvas ?? "")) {
    return [dragged.nodeId];
  }
  return [];
};

/**
 * Something dropped in a group (ADR 0009): placed where it is let go, the group outlined. What
 * is moved within it keeps its place among the group's children, which is the order they are
 * drawn in; what comes in goes on top.
 */
const placingIn = (
  frameId: string,
  group: DesignNode,
  own: Rect,
  exclude: readonly string[]
): PlacingDrop => {
  const children = childrenOf(group);
  const at = children.findIndex((c) => exclude.includes(c.id));
  const others = children.filter((c) => !exclude.includes(c.id));
  return {
    box: own,
    frame: frameId,
    group: {
      ...(keepsDrawnHeight(group, exclude) && {
        keptHeight: own.height,
      }),
      origin: {
        x: own.x + groupInset(group).x,
        y: own.y + groupInset(group).y,
      },
    },
    // Counted among those not dragged: those dragged before the first are dragged too.
    index: at >= 0 ? at : others.length,
    kind: "into",
    line: null,
    parent: group.id,
  };
};

/** Where something dropped inside `container` goes: before the first child the pointer is above. */
export const dropInside = (
  frameId: string,
  container: DesignNode,
  own: Rect,
  children: readonly DesignNode[],
  rects: Record<string, Rect>,
  frame: Box,
  px: number,
  py: number
): PlacingDrop => {
  const boxes = children.map((c) => {
    const r = rects[c.id];
    return r ? offset(r, frame) : null;
  });
  const row = runsInRow(container, boxes);
  let index = children.length;
  for (const [i, r] of boxes.entries()) {
    const mid = r && (row ? r.x + r.width / 2 : r.y + r.height / 2);
    if (mid !== null && (row ? px : py) < mid) {
      index = i;
      break;
    }
  }
  const before = boxes[index];
  const last = boxes.filter((b): b is Rect => b !== null).at(-1);
  let line: Rect | null = null;
  if (before) {
    line = lineAt(before, row, false);
  } else if (last) {
    line = lineAt(last, row, true);
  }
  return {
    box: children.length === 0 ? own : null,
    frame: frameId,
    index,
    kind: "into",
    line,
    parent: container.id,
  };
};

/** A node on the way down to the pointer, and what a drop there has to know. */
interface Spot {
  /** The dragged nodes, which are no place to drop them. */
  readonly exclude: readonly string[];
  readonly frame: Box;
  readonly frameId: string;
  readonly node: DesignNode;
  readonly parent: DesignNode | null;
  /** Whether all that is dragged are vectors, which alone go among a combined vector's shapes. */
  readonly vectors: boolean;
}

/**
 * How much of a node, from each end, means beside it rather than inside it: all of it when it
 * cannot hold anything. A component is often small and sits among others, so more of it does.
 */
const edgeOf = (node: DesignNode, holds: boolean) => {
  if (!holds) {
    return 0.5;
  }
  return node.type === "instance" ? 0.3 : 0.2;
};

/** Whether a node is a combined vector, whose shapes are placed in it as a group's layers are. */
const combines = (node: DesignNode | null) =>
  node?.type === "vector" && node.combine !== undefined;

/**
 * Whether what lands on a node is placed in it where it lands: a group, and a combined vector
 * when what lands is vectors (ADR 0027).
 */
const placesWhereLanded = (node: DesignNode | null, vectors: boolean) =>
  node?.type === "group" || (vectors && combines(node));

/** The drop one node offers: beside it near its edges, else inside it when it holds others. */
export const dropAt = (
  spot: Spot,
  px: number,
  py: number
): PlacingDrop | null => {
  const { exclude, frame, frameId, node, parent, vectors } = spot;
  const holds = holdsChildren(node);
  const inner = holds
    ? childrenOf(node).filter((c) => !exclude.includes(c.id))
    : [];
  const siblings = parent
    ? childrenOf(parent).filter((c) => !exclude.includes(c.id))
    : [];
  // A combined vector takes nothing beside its shapes but vectors (ADR 0027).
  if (combines(parent) && !vectors) {
    return null;
  }
  const inGroup = placesWhereLanded(parent, vectors) ? parent : null;
  // The siblings too: which way they run is read off where they are drawn.
  const ids = new Set(
    [node, ...inner, ...siblings, ...(inGroup ? [inGroup] : [])].map(
      (n) => n.id
    )
  );
  const rects = frameOf(frameId).measure([...ids]);
  const own = rects[node.id];
  if (!own) {
    return null;
  }
  const r = offset(own, frame);
  if (placesWhereLanded(node, vectors)) {
    // A group takes what lands anywhere on it, placed where it lands.
    return placingIn(frameId, node, r, exclude);
  }
  const row = parent
    ? runsInRow(
        parent,
        siblings.map((c) => rects[c.id])
      )
    : false;
  const t = row ? (px - r.x) / r.width : (py - r.y) / r.height;
  const edge = edgeOf(node, holds);
  const at = siblings.findIndex((c) => c.id === node.id);
  if (parent && at >= 0 && (!holds || t < edge || t > 1 - edge)) {
    const box = inGroup && rects[inGroup.id];
    if (inGroup && box) {
      // Beside a group's child is in the group, placed where it lands.
      return placingIn(frameId, inGroup, offset(box, frame), exclude);
    }
    const after = t >= 0.5;
    return {
      box: null,
      frame: frameId,
      index: at + (after ? 1 : 0),
      kind: "into",
      line: lineAt(r, row, after),
      parent: parent.id,
    };
  }
  return holds
    ? dropInside(frameId, node, r, inner, rects, frame, px, py)
    : null;
};

/**
 * Where something dropped at this point of a frame goes: inside the innermost container under
 * it, or beside the innermost node, whichever the pointer is nearer to meaning.
 */
const placementIn = (
  frameId: string,
  px: number,
  py: number,
  dragged: Dragged
): PlacingDrop | null => {
  const s = useEditor.getState();
  const frame = allFrames()[frameId];
  const root = rootOfFrame(useDocuments.getState().docs, s.canvas, frameId);
  if (!(frame && root)) {
    return null;
  }
  const doc = docOfFrame(frameId, s.canvas);
  const exclude = draggedIn(dragged, doc);
  const vectors =
    dragged.kind === "node" &&
    nodesDragged(dragged).every((d) => d.node.type === "vector");
  const chain = frameOf(frameId).hitTest(px - frame.x, py - frame.y);
  // A layer of an instance takes nothing dropped (ADR 0015): its instance does, in its slot.
  const innermost = chain.findLast((id) => !isLayerOf(root, id)) ?? root.id;
  const path = findPath(root, innermost) ?? [root];
  for (let i = path.length - 1; i >= 0; i -= 1) {
    if (path.slice(0, i + 1).some((n) => exclude.includes(n.id))) {
      continue;
    }
    const at: Spot = {
      exclude,
      frame,
      frameId,
      node: path[i] as DesignNode,
      parent: (path[i - 1] as DesignNode | undefined) ?? null,
      vectors,
    };
    // The innermost that takes the drop wins.
    const drop = dropAt(at, px, py);
    if (drop) {
      return drop;
    }
  }
  return null;
};

// ---- The drag itself ----

/** Starts a drag. What is dragged keeps its place until the drop. */
export const beginDrag = (
  dragged: Dragged,
  clientX: number,
  clientY: number,
  alt: boolean,
  free = false
) => {
  const p = canvasPoint(clientX, clientY);
  let grab = { x: 0, y: 0 };
  const frames = allFrames();
  if (dragged.kind === "node") {
    const frame = frames[dragged.frame];
    grab = frame
      ? {
          x: p.x - (frame.x + dragged.rect.x),
          y: p.y - (frame.y + dragged.rect.y),
        }
      : grab;
  } else if (dragged.kind === "loose") {
    grab = { x: p.x - dragged.origin.x, y: p.y - dragged.origin.y };
  }
  useDrag.setState({
    copy: alt,
    dragged,
    drop: null,
    free,
    grab,
    picture: null,
    pointer: p,
  });
  useEditor.getState().setHover(null);
};

/**
 * Gives a Library drag its picture, once drawn, while that drag goes on: the pointer then holds
 * it by its middle, as it is drawn and as it lands on the canvas.
 */
export const showDragPicture = (name: string, picture: DragPicture) => {
  const { dragged } = useDrag.getState();
  if (dragged?.kind !== "new" || dragged.name !== name) {
    return;
  }
  useDrag.setState({
    grab: { x: picture.width / 2, y: picture.height / 2 },
    picture,
  });
};

/** Follows the pointer: where it would land is asked of the frame under it as it goes. */
export const moveDrag = (
  clientX: number,
  clientY: number,
  alt: boolean,
  free = false
) => {
  const { dragged } = useDrag.getState();
  if (!dragged) {
    return;
  }
  const p = canvasPoint(clientX, clientY);
  useDrag.setState({
    copy: alt,
    drop: resolveDrop(p.x, p.y, dragged, alt, free),
    free,
    pointer: p,
  });
};

/**
 * The instance a Library drag with Alt held would swap (ADR 0015): of those under the pointer, the
 * innermost of the page's own, or with ⌘/Ctrl (`deep`) the innermost of all, a layer of another
 * instance included. None over what is no instance, over an instance of the component dragged,
 * or on a board, which is no page.
 */
const swapAt = (
  frameId: string,
  px: number,
  py: number,
  meta: ComponentMeta,
  deep: boolean
): Extract<Drop, { kind: "swap" }> | null => {
  const frame = allFrames()[frameId];
  const root = rootOfFrame(
    useDocuments.getState().docs,
    useEditor.getState().canvas,
    frameId
  );
  if (!(frame && root) || frameRefOf(frameId).kind === "board") {
    return null;
  }
  const instanceOf = (id: string) => {
    const node = findLayer(root, id, appFileOf);
    return node?.type === "instance" ? node : null;
  };
  const swapped = frameOf(frameId)
    .hitTest(px - frame.x, py - frame.y)
    .findLast(
      (at) => (deep || !isLayerOf(root, at)) && instanceOf(at) !== null
    );
  const rect = swapped && frameOf(frameId).measure([swapped])[swapped];
  const instance = swapped ? instanceOf(swapped) : null;
  if (!(swapped && rect && instance) || placesComponent(instance, meta)) {
    return null;
  }
  return {
    frame: frameId,
    kind: "swap",
    nodeId: swapped,
    rect: offset(rect, frame),
  };
};

/** Where a drop would land: in place of an instance, for a Library drag with Alt held over one. */
const resolveDrop = (
  x: number,
  y: number,
  dragged: Dragged,
  alt: boolean,
  deep: boolean
): Drop | null => {
  const meta =
    alt && dragged.kind === "new" && dragged.from !== undefined
      ? metaOf(useComponents.getState().catalogue, {
          component: dragged.name,
          from: dragged.from,
        })
      : undefined;
  const frameId = meta && frameAt(x, y);
  const swap = meta && frameId && swapAt(frameId, x, y, meta, deep);
  return swap || placingDropAt(x, y, dragged);
};

/** Where what is dragged would be put at this canvas point, in a page or on the canvas. */
const placingDropAt = (
  x: number,
  y: number,
  dragged: Dragged
): PlacingDrop | null => {
  const except = dragged.kind === "loose" ? dragged.frame : undefined;
  const frameId = frameAt(x, y, except);
  if (!frameId) {
    // A node on the canvas dragged over nothing is only being moved; anything else lands there,
    // on a ground that is a document: a board view's is none (ADR 0016).
    return dragged.kind === "loose" || !surfaceNow().groundDrops
      ? null
      : { kind: "canvas" };
  }
  return placementIn(frameId, x, y, dragged);
};

export const cancelDrag = () =>
  useDrag.setState({ dragged: null, drop: null, picture: null });

const round = (p: { x: number; y: number }) => ({
  x: Math.round(p.x),
  y: Math.round(p.y),
});

/**
 * The place a drop puts something, `at` being where its top left lands on the canvas: in a group,
 * that point of the group (ADR 0009).
 */
export const placeOfDrop = (
  drop: PlacingDrop,
  at: { x: number; y: number }
): Place => {
  if (drop.kind === "canvas") {
    return { at, kind: "canvas" };
  }
  const { group, ...into } = drop;
  return group
    ? {
        ...into,
        at: round({ x: at.x - group.origin.x, y: at.y - group.origin.y }),
        ...(group.keptHeight !== undefined && {
          groupHeight: group.keptHeight,
        }),
      }
    : into;
};

/** Carries the drop out. `created` is the node a Library drag inserts. */
export const endDrag = async (created?: DesignNode) => {
  const { copy, dragged, drop, free, grab, pointer } = useDrag.getState();
  const at = landingPoint(pointer, grab, free);
  const land = () => carryOut(dragged, drop, at, copy, created);
  // A node on the canvas that moves is held where it was let go before the drag lets go of it:
  // drawn from its document alone, it would jump back until the server answers.
  const landing =
    dragged?.kind === "loose" && !copy
      ? holdUntil(dragged.frame, at, land)
      : null;
  useDrag.setState({ dragged: null, drop: null, picture: null });
  await (landing ?? land());
};

/**
 * Something new let go: a component from the Library swapped for the instance outlined (ADR 0015),
 * or inserted where it lands, and noted in Recent once it has.
 */
const landNew = async (
  drop: Drop | null,
  at: { x: number; y: number },
  created: DesignNode | undefined
) => {
  if (drop?.kind === "swap") {
    const meta =
      created?.type === "instance"
        ? metaOf(useComponents.getState().catalogue, created)
        : undefined;
    if (meta) {
      await swapInstance({ frame: drop.frame, nodeId: drop.nodeId }, meta);
    }
  } else if (drop && created) {
    noteLanded(created)(await insertNodesAt(placeOfDrop(drop, at), [created]));
  }
};

/**
 * What a drop does: a node from the Library inserted, one dragged copied or moved. A node on
 * the canvas let go over the canvas moves to where it was let go.
 */
const carryOut = async (
  dragged: Dragged | null,
  drop: Drop | null,
  at: { x: number; y: number },
  copy: boolean,
  created: DesignNode | undefined
) => {
  const { canvas } = useEditor.getState();
  if (!dragged || canvas === null) {
    return;
  }
  if (dragged.kind === "new") {
    await landNew(drop, at, created);
    return;
  }
  const { frame } = dragged;
  // Each where it was from the one pressed, which lands where it is let go.
  const moving =
    dragged.kind === "loose"
      ? [{ target: { frame, nodeId: dragged.nodeId } }]
      : nodesDragged(dragged).map((d) => ({
          offset: offsetInDrag(dragged, d),
          target: { frame, nodeId: d.node.id },
        }));
  const place =
    dragged.kind === "loose" && drop?.kind !== "into"
      ? ({ at, kind: "canvas" } as const)
      : drop && drop.kind !== "swap" && placeOfDrop(drop, at);
  if (!place) {
    return;
  }
  if (copy) {
    const nodes = nodesOf(moving.map((m) => m.target)).map((n) => n.node);
    if (nodes.length > 0) {
      await insertNodesAt(
        place,
        nodes,
        dragged.kind === "loose" && place.kind === "canvas"
          ? "Copy on the canvas"
          : "Copy"
      );
    }
    return;
  }
  await moveNodes(moving, place);
};

// ---- Placing something new without a drag ----

/** Where something new put at this canvas point would land. */
export const placementAt = (x: number, y: number) =>
  placingDropAt(x, y, { kind: "new", name: "" });
