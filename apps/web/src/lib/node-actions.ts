/**
 * Every edit the editor makes to nodes, from the keyboard, the layers panel, the inspector, the
 * Library, the Insert menu, the context menu, the clipboard and the canvas's drags alike: nothing else sends
 * the documents operations. Each is one request to the server and one undo step, however many
 * nodes it changes. An action takes the node it is for, and the rest of the selection with it when
 * the node is selected; the selection when it is not given one. Renaming, selecting a parent and
 * arranging are about one node: the one the inspector shows.
 *
 * A caller says which frame an edit is made in, and this module says where it lands (ADR 0011): a
 * field at the breakpoint of the view, a node inserted in a view above the base hidden below it.
 * Moving, wrapping and removing change the one tree every view draws. What an edit makes or moves
 * is selected afterwards, in the frame that shows it.
 */

import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  APP_FROM,
  componentOfDoc,
} from "@ultrapaint/contracts/component-names";
import type { PartsMoved } from "@ultrapaint/contracts/component-parts";
import type {
  CombineOperation,
  DesignNode,
  DocOp,
  DocumentEdit,
  UpdateOp,
} from "@ultrapaint/contracts/document";
import { isBorderSides } from "@ultrapaint/design-document/border";
import {
  type Visibility,
  withVisibility,
} from "@ultrapaint/design-document/breakpoints";
import {
  type ColourUsed,
  recolourOps,
} from "@ultrapaint/design-document/colours-used";
import {
  type ElementId,
  newElement,
} from "@ultrapaint/design-document/factories";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import {
  isLayerOf,
  throughProperties,
} from "@ultrapaint/design-document/instance-layers";
import { detachedOf } from "@ultrapaint/design-document/instance-place";
import { foldOps, wrapperOf } from "@ultrapaint/design-document/page-root";
import { parentPlaceHolding } from "@ultrapaint/design-document/parent-place";
import {
  COMBINE_LABELS,
  canvasDocOf,
  childrenOf,
  idsOf,
  isContainer,
  isPlaced,
  nodeLabel,
} from "@ultrapaint/design-document/tree";
import { flattens } from "@ultrapaint/design-document/vector-draw";
import { promptDialog } from "../components/dialogs.tsx";
import {
  pickedRoots,
  settledPicks,
  useCanvasPicks,
} from "../state/canvas-picks.ts";
import {
  appComponentOf,
  holdsChildren,
  useComponents,
} from "../state/components.ts";
import { currentBreakpoints } from "../state/design-system.ts";
import {
  appFileOf,
  applyEdits,
  canvasNodes,
  docOfFrame,
  frameOfCanvasNode,
  nodeIn,
  pathIn,
  rootOfFrame,
  useDocuments,
} from "../state/documents.ts";
import { type Selection, useEditor } from "../state/editor.ts";
import { frameRefOf, nodeFrameOf, ownFrameOf } from "../state/frame-ref.ts";
import { leftPanelShows, showLeftPanel } from "../state/panels.ts";
import {
  asDrawnIn,
  editedFrameOf,
  isSelected,
  select,
  selectMany,
} from "../state/selection.ts";
import { surfaceNow } from "../state/surface.ts";
import { insertedAt, propsOpsAt, updateOpsAt } from "./breakpoint-edits.ts";
import type { PropsChange } from "./list-edits.ts";
import { isPageRoot } from "./menu-model.ts";
import { type NodeField, unsetValueOf } from "./node-fields.ts";

interface Context {
  readonly activePage: string | null;
  readonly canvas: string | null;
  readonly docs: ReturnType<typeof useDocuments.getState>["docs"];
  readonly selection: ReturnType<typeof useEditor.getState>["selection"];
}

const liveContext = (): Context => ({
  ...useEditor.getState(),
  docs: useDocuments.getState().docs,
});

/** The editor as it is, with `target` standing in for the selection when there is one. */
export const nodeContext = (target?: Selection): Context => {
  const ctx = liveContext();
  return target ? { ...ctx, selection: target } : ctx;
};

/** The editor as it is, with a page selected as a whole: its root (ADR 0011). */
export const pageContext = (pageId: string): Context => {
  const ctx = liveContext();
  const root = rootOfFrame(ctx.docs, ctx.canvas, pageId);
  return {
    ...ctx,
    selection: root ? { frame: pageId, nodeId: root.id } : null,
  };
};

/** The selected node, its frame and its document, or null when nothing is selected. */
export const selected = (ctx: Context = liveContext()) => {
  const { docs, selection, canvas } = ctx;
  if (!selection) {
    return null;
  }
  const node = nodeIn(docs, canvas, selection.frame, selection.nodeId);
  return node
    ? { doc: docOfFrame(selection.frame, canvas), frame: selection.frame, node }
    : null;
};

/**
 * The nodes an action on `target` is for: the whole selection when the target is one of it, the
 * target alone when it is not. Without a target, every node selected, the roots of the frames
 * picked together, or the root of the page selected as a whole.
 */
export const actedOn = (target?: Selection): Selection[] => {
  const all = allSelected();
  if (target) {
    return isSelected(target.frame, target.nodeId) ? all : [target];
  }
  if (all.length > 0) {
    return all;
  }
  // Frames picked together: the inspector edits each one's root (ADR 0024).
  const picks = settledPicks(useCanvasPicks.getState());
  if (picks.length > 0) {
    const { canvas } = useEditor.getState();
    return pickedRoots(picks, useDocuments.getState().docs, canvas);
  }
  const page = selected();
  return page ? [{ frame: page.frame, nodeId: page.node.id }] : [];
};

/** Sets fields of the selected nodes, or of `target`'s; `null` removes one. */
export const updateSelection = (
  set: Record<string, JsonValue>,
  label = "Change",
  target?: Selection
) => updateNodes(actedOn(target), set, label);

/** Sets fields of each selected node, worked out from the node itself. */
export const updateSelectionWith = (
  setOf: (node: DesignNode) => Record<string, JsonValue>,
  label = "Change",
  target?: Selection
) => updateNodesWith(actedOn(target), setOf, label);

let lastProps: Promise<unknown> | null = null;

/**
 * Sets props of every instance selected, each worked out from the instance's own. A change waits
 * for the one before it, so it is worked out from what that one left.
 */
export const setPropsOfSelection = (change: PropsChange) => {
  const targets = actedOn();
  const { selection } = useEditor.getState();
  const set = () => setPropsOfNodes(targets, change, selection);
  const setting = lastProps ? lastProps.then(set, set) : set();
  lastProps = setting;
  const landed = () => {
    if (lastProps === setting) {
      lastProps = null;
    }
  };
  setting.then(landed, landed);
  return setting;
};

export const setHidden = (hidden: boolean, target?: Selection) =>
  updateSelection(
    { hidden: hidden ? true : null },
    hidden ? "Hide" : "Show",
    target
  );

/** Locks the node on the canvas, or lets it go again: the layers panel still selects it. */
export const setLocked = (locked: boolean, target?: Selection) =>
  updateSelection(
    { locked: locked ? true : null },
    locked ? "Lock" : "Unlock",
    target
  );

export const deleteSelection = (target?: Selection) =>
  deleteNodes(actedOn(target));

export const duplicateSelection = (target?: Selection) =>
  duplicateNodes(actedOn(target));

/** What nodes are wrapped in. */
export type Wrapper = "row" | "column" | "group";

/** Puts the selected nodes in a new row, column or group, where the first of them was. */
export const wrapSelection = (type: Wrapper, target?: Selection) =>
  wrapNodes(actedOn(target), type);

export const unwrapSelection = (target?: Selection) =>
  unwrapNodes(actedOn(target));

/**
 * Selects the nodes an edit made of others, in the frame that now shows them: the frame given in a
 * page, each one's own on the canvas; as many of them as one frame shows.
 */
const selectLanded = (doc: string, frame: string, ids: readonly string[]) => {
  const { canvas } = useEditor.getState();
  const { docs } = useDocuments.getState();
  if (ids.length === 0) {
    return;
  }
  const loose = canvas !== null && doc === canvasDocOf(canvas);
  selectMany(
    ids.flatMap((id) => {
      const shown = loose ? frameOfCanvasNode(docs, canvas, id) : frame;
      return shown ? [{ frame: shown, nodeId: id }] : [];
    })
  );
};

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * Where nodes go: into a container of a frame, at an index among its children (at the end
 * without one) and, in a group, at a point of it; or onto the canvas, at a point (where they are
 * without one) and an index among its nodes. The frame is the one the edit is made in: a view's
 * says where an insert lands.
 */
export type Place =
  | {
      /**
       * Where in its group it is drawn (ADR 0009), from the group's top left: a drop placing it
       * at the point it was let go.
       */
      readonly at?: Point;
      readonly frame: string;
      /**
       * The height the group was drawn at, given to a group that has none as its first child is
       * placed, so that it keeps it.
       */
      readonly groupHeight?: number;
      readonly index?: number;
      readonly kind: "into";
      readonly parent: string;
    }
  | { readonly at?: Point; readonly index?: number; readonly kind: "canvas" };

/** The document nodes put at `place` land in. */
export const docOfPlace = (place: Place, canvas: string) =>
  place.kind === "into" ? docOfFrame(place.frame, canvas) : canvasDocOf(canvas);

/** The frame that shows a node put at `place`: on the canvas, one of its own. */
export const frameOfPlace = (place: Place, id: string) =>
  place.kind === "into" ? place.frame : nodeFrameOf(id);

/**
 * Selects the nodes an edit put at a place of `canvas`, unless another canvas is open by then. By
 * the place, not the document: one being read again does not have them yet.
 */
const selectPlaced = (place: Place, canvas: string, ids: readonly string[]) => {
  if (ids.length > 0 && useEditor.getState().canvas === canvas) {
    selectMany(
      ids.map((id) => ({ frame: frameOfPlace(place, id), nodeId: id }))
    );
  }
};

/** How far each node put onto the canvas after the first lands from the one before. */
const CASCADE = 24;

/**
 * A node as it goes to a place, the `i`th of those put there together: in a page without the
 * position it had on the canvas, or at the point of a group it is placed at; on the canvas at the
 * point; each a little below and to the right of the one before.
 */
const placedAt = (node: DesignNode, place: Place, i: number): DesignNode => {
  if (place.kind === "into") {
    const { x: _x, y: _y, ...unplaced } = node;
    return place.at
      ? ({
          ...unplaced,
          x: Math.round(place.at.x + i * CASCADE),
          y: Math.round(place.at.y + i * CASCADE),
        } as DesignNode)
      : (unplaced as DesignNode);
  }
  return place.at
    ? {
        ...node,
        x: Math.round(place.at.x + i * CASCADE),
        y: Math.round(place.at.y + i * CASCADE),
      }
    : node;
};

/**
 * Whether a group keeps the height it is drawn at as a layer is placed in it (ADR 0009): it has
 * none of its own and holds no placed layer but those `moving`, so placing one would collapse it.
 */
export const keepsDrawnHeight = (
  group: DesignNode,
  moving: readonly string[] = []
) =>
  group.height === undefined &&
  !childrenOf(group).some((c) => !moving.includes(c.id) && isPlaced(c));

/**
 * How far in from a group's outer edge its placed layers' `x` and `y` start: the width of its
 * left and top border, which a position is inside of. A border's width a token gives counts as
 * none.
 */
export const groupInset = (group: DesignNode): Point => {
  const { border } = group;
  const width = (side: { width?: unknown } | undefined) => {
    if (side === undefined) {
      return 0;
    }
    if (side.width === undefined) {
      return 1;
    }
    return typeof side.width === "number" ? side.width : 0;
  };
  if (border === undefined) {
    return { x: 0, y: 0 };
  }
  return isBorderSides(border)
    ? { x: width(border.left), y: width(border.top) }
    : { x: width(border), y: width(border) };
};

/** The group given the height it was drawn at, where its first layer is placed in it. */
const keptHeight = (group: string, height: number | undefined): DocOp[] =>
  height === undefined
    ? []
    : [{ id: group, op: "update", set: { height: Math.round(height) } }];

/** The height a place keeps its group at, when it keeps one. */
const keptHeightOf = (place: Place): DocOp[] =>
  place.kind === "into" ? keptHeight(place.parent, place.groupHeight) : [];

/**
 * Where a layer is drawn in its group, and how tall the group is drawn, as its frame measures
 * them.
 */
export type DrawnInGroup = (
  frame: string,
  node: DesignNode,
  group: DesignNode
) => { readonly at: Point; readonly groupHeight: number } | null;

/**
 * Places the selected layers of a group at `value` on one axis (ADR 0009), each kept where it is
 * drawn on the other; `null` takes their place off, and they stack again. A group that has no
 * height and holds no placed child yet keeps the height it is drawn at, in the same step. A
 * selected node outside a group is left as it is.
 */
export const placeSelection = (
  axis: "x" | "y",
  value: number | null,
  drawn: DrawnInGroup
) => {
  const { canvas } = useEditor.getState();
  const { docs } = useDocuments.getState();
  const other = axis === "x" ? "y" : "x";
  const byDoc = new Map<string, DocOp[]>();
  const kept = new Set<string>();
  for (const { doc, frame, node } of nodesOf(actedOn())) {
    const group = pathIn(docs, canvas, frame, node.id)?.at(-2);
    if (group?.type !== "group") {
      continue;
    }
    const ops = byDoc.get(doc) ?? [];
    byDoc.set(doc, ops);
    if (value === null) {
      ops.push({ id: node.id, op: "update", set: { x: null, y: null } });
      continue;
    }
    const measured = drawn(frame, node, group);
    const where = isPlaced(node) ? (node[other] ?? 0) : measured?.at[other];
    ops.push({
      id: node.id,
      op: "update",
      set: { [axis]: Math.round(value), [other]: Math.round(where ?? 0) },
    });
    if (keepsDrawnHeight(group) && measured && !kept.has(group.id)) {
      kept.add(group.id);
      ops.push(...keptHeight(group.id, measured.groupHeight));
    }
  }
  const edits = [...byDoc].flatMap(([doc, ops]) =>
    ops.length > 0 ? [{ doc, ops }] : []
  );
  return edits.length > 0 ? applyEdits(edits, "Place") : Promise.resolve(null);
};

/**
 * Inserts nodes at a place, side by side, and selects them: something new, pasted or copied.
 * Resolves to the ids the server gave them, none when nothing was inserted.
 */
export const insertNodesAt = async (
  place: Place,
  nodes: readonly DesignNode[],
  label = "Insert"
): Promise<readonly string[]> => {
  const { canvas } = useEditor.getState();
  if (canvas === null || nodes.length === 0) {
    return [];
  }
  const doc = docOfPlace(place, canvas);
  const ops = nodes.map(
    (node, i): DocOp => ({
      ...(place.index !== undefined && { index: place.index + i }),
      // In a view above the base, it shows from the view's breakpoint up (ADR 0011).
      node:
        place.kind === "into"
          ? insertedAt(placedAt(node, place, i), place.frame)
          : placedAt(node, place, i),
      op: "insert",
      parent: place.kind === "into" ? place.parent : null,
    })
  );
  const result = await applyEdits(
    [{ doc, ops: [...ops, ...keptHeightOf(place)] }],
    label
  );
  const created = result?.created ?? [];
  selectPlaced(place, canvas, created);
  return created;
};

/**
 * Moves a node to a place, in its document or out of it into another, and selects it there. A
 * node on the canvas moved to a point of it, and no other place among its nodes, only changes
 * where it is, and stays selected as it was. Resolves to whether it moved.
 */
export const moveNode = (target: Selection, place: Place) =>
  moveNodes([{ target }], place);

/** A node moved with others: where it lands from the place's point, when the place has one. */
export interface Moving {
  readonly offset?: Point;
  readonly target: Selection;
}

/** The ids `place` holds now, in their order: its parent's children, or the canvas's nodes. */
const idsAtPlace = (place: Place, canvas: string): string[] => {
  const { docs } = useDocuments.getState();
  if (place.kind === "canvas") {
    return canvasNodes(docs, canvas).map((n) => n.id);
  }
  const parent = nodeIn(docs, canvas, place.frame, place.parent);
  return parent ? childrenOf(parent).map((n) => n.id) : [];
};

/** `place` with its point moved by `offset`: where one of several moved together lands. */
const offsetPlace = (place: Place, offset: Point | undefined): Place =>
  place.at && offset
    ? {
        ...place,
        at: { x: place.at.x + offset.x, y: place.at.y + offset.y },
      }
    : place;

/**
 * The index each of `ids`, moved to `place` in turn, lands at, none where the place has none:
 * counted among the place's nodes not moved, so the first lands before the one there and the rest
 * after it, in the place's children as the moves before it leave them.
 */
const indexesAt = (
  place: Place,
  canvas: string,
  ids: readonly string[]
): (number | undefined)[] => {
  if (place.index === undefined) {
    return ids.map(() => undefined);
  }
  const order = idsAtPlace(place, canvas);
  const before = order.filter((id) => !ids.includes(id))[place.index] ?? null;
  return ids.map((id) => {
    const was = order.indexOf(id);
    if (was >= 0) {
      order.splice(was, 1);
    }
    const index = before === null ? order.length : order.indexOf(before);
    order.splice(index, 0, id);
    return index;
  });
};

/** What lands one node at its place: moved within the document, or inserted from another. */
const landingOps = (
  node: DesignNode,
  own: Place,
  index: number | undefined,
  within: boolean
): DocOp[] => {
  const { id } = node;
  const indexed = index === undefined ? {} : { index };
  const parent = own.kind === "into" ? own.parent : null;
  if (!within) {
    return [{ ...indexed, node: placedAt(node, own, 0), op: "insert", parent }];
  }
  const { at } = own;
  return [
    { id, ...indexed, op: "move", parent },
    // Where it lands: a point of the canvas, or of the group it is placed in.
    ...(at
      ? [
          {
            id,
            op: "update" as const,
            set: { x: Math.round(at.x), y: Math.round(at.y) },
          },
        ]
      : []),
  ];
};

/**
 * Moves nodes to a place together, in the order given, in one edit (ADR 0024): each from its
 * document, or out of it into another, landing one after the other where the place's index says,
 * that index counted among the place's nodes not moved. With a point, each lands at it moved by
 * its own offset. They are selected there. Nodes on the canvas moved to points of it, and no
 * other place among its nodes, only change where they are, and stay selected as they were.
 * Resolves to whether they moved.
 */
export const moveNodes = async (
  moving: readonly Moving[],
  place: Place
): Promise<boolean> => {
  const { canvas } = useEditor.getState();
  const { docs } = useDocuments.getState();
  if (canvas === null) {
    return false;
  }
  const found = moving.flatMap((m) =>
    nodesOf([m.target]).map((f) => ({ ...f, offset: m.offset }))
  );
  if (found.length === 0) {
    return false;
  }
  const doc = docOfPlace(place, canvas);
  const loose = new Set(canvasNodes(docs, canvas).map((n) => n.id));
  if (
    place.kind === "canvas" &&
    place.index === undefined &&
    found.every((f) => loose.has(f.node.id))
  ) {
    return placeOnCanvas(found, place, doc);
  }
  const indexes = indexesAt(
    place,
    canvas,
    found.map((f) => f.node.id)
  );
  // What leaves a document is removed before anything lands in the place's.
  const byDoc = new Map<string, DocOp[]>();
  const landing = found.flatMap(({ doc: source, node, offset }, i) => {
    if (source !== doc) {
      byDoc.set(source, [
        ...(byDoc.get(source) ?? []),
        { id: node.id, op: "remove" },
      ]);
    }
    return landingOps(
      node,
      offsetPlace(place, offset),
      indexes[i],
      source === doc
    );
  });
  byDoc.set(doc, [
    ...(byDoc.get(doc) ?? []),
    ...landing,
    ...keptHeightOf(place),
  ]);
  const label =
    place.kind === "canvas" && found.some((f) => f.doc !== doc)
      ? "Move onto the canvas"
      : "Move";
  const result = await applyEdits(
    [...byDoc].map(([d, ops]) => ({ doc: d, ops })),
    label
  );
  if (result) {
    // Those moved within keep their ids; those inserted take the ones made, in turn.
    const created = [...result.created];
    selectPlaced(
      place,
      canvas,
      found.flatMap((f) => {
        const landed = f.doc === doc ? f.node.id : created.shift();
        return landed === undefined ? [] : [landed];
      })
    );
  }
  return result !== null;
};

/** Nodes on the canvas moved to points of it: where each is changes, and nothing else. */
const placeOnCanvas = async (
  found: readonly { node: DesignNode; offset?: Point }[],
  place: Place,
  doc: string
): Promise<boolean> => {
  const ops = found.flatMap(({ node, offset }): DocOp[] => {
    const { at } = offsetPlace(place, offset);
    return at ? [{ id: node.id, op: "update", set: { x: at.x, y: at.y } }] : [];
  });
  return (
    ops.length > 0 &&
    (await applyEdits([{ doc, ops }], "Move on the canvas")) !== null
  );
};

/**
 * Where a node inserted from the Library or the Insert menu goes: into the selected container, or component that
 * takes children, at its end; next to the selected node otherwise; and at the end of the page on
 * screen when nothing is selected.
 */
export const insertTarget = (
  ctx: Context = liveContext()
): {
  doc: string;
  frame: string;
  index?: number;
  parent: string;
  name: string;
} | null => {
  const { activePage, docs, canvas } = ctx;
  const node = selected(ctx);
  if (node) {
    if (holdsChildren(node.node)) {
      return {
        doc: node.doc,
        frame: node.frame,
        name:
          node.node.name ??
          (node.node.type === "instance"
            ? node.node.component
            : node.node.type),
        parent: node.node.id,
      };
    }
    const path = pathIn(docs, canvas, node.frame, node.node.id);
    const parent = path?.at(-2);
    if (parent) {
      const siblings = "children" in parent ? (parent.children ?? []) : [];
      return {
        doc: node.doc,
        frame: node.frame,
        index: siblings.findIndex((c) => c.id === node.node.id) + 1,
        name: parent.name ?? parent.type,
        parent: parent.id,
      };
    }
  }
  // With nothing selected, the page last worked on, when the canvas open draws it: a Stage that
  // does not draw it inserts nowhere.
  const page =
    activePage && surfaceNow().takesSelection(activePage)
      ? docs[activePage]?.root
      : null;
  return activePage && page
    ? { doc: activePage, frame: activePage, name: "the page", parent: page.id }
    : null;
};

/**
 * Inserts nodes where `insertTarget` says, one after the other, and selects them. In a page they
 * are laid out with the others: where they stood on the canvas, if they were there, no longer
 * means anything.
 */
export const insertNodes = (
  nodes: readonly DesignNode[],
  ctx: Context = liveContext(),
  label = "Insert"
) => {
  const target = insertTarget(ctx);
  if (!target) {
    return [];
  }
  const { frame, index, parent } = target;
  return insertNodesAt(
    { frame, kind: "into", parent, ...(index !== undefined && { index }) },
    nodes,
    label
  );
};

/** Inserts a node where `insertTarget` says, and selects it. */
export const insertNode = (
  node: DesignNode,
  ctx: Context = liveContext(),
  label = "Insert"
) => insertNodes([node], ctx, label);

/**
 * The elements the tools' Insert menu offers (ADR 0016), in its order: text is a paragraph, and
 * a group is drawn with the group tool.
 */
export const INSERTED_ELEMENTS: readonly { id: ElementId; name: string }[] = [
  { id: "row", name: "Row" },
  { id: "column", name: "Column" },
  { id: "paragraph", name: "Text" },
  { id: "image", name: "Image" },
];

/** Inserts a new element where `insertTarget` says, as the Insert menu does, and selects it. */
export const insertElement = (id: ElementId) =>
  insertNode(newElement(id, makeIdGenerator()));

/**
 * Where a node sits: the node it is inside (null for the top of the canvas) and its siblings,
 * itself among them.
 */
export const placeOf = (ctx: Context = liveContext()) => {
  const current = selected(ctx);
  if (!current) {
    return null;
  }
  const { docs, canvas } = ctx;
  const path = pathIn(docs, canvas, current.frame, current.node.id);
  const parent = path?.at(-2) ?? null;
  if (parent) {
    return { current, parent, siblings: childrenOf(parent) };
  }
  // A node on the canvas is the root of its own frame; its siblings are the canvas's.
  if (frameRefOf(current.frame).kind === "node") {
    return { current, parent: null, siblings: canvasNodes(docs, canvas) };
  }
  return null;
};

export type Arrangement = "up" | "down" | "top" | "bottom";

/** Moves the node among its siblings, in the order the layers list them. */
export const arrangeNode = async (to: Arrangement, target?: Selection) => {
  const place = placeOf(nodeContext(target));
  if (!place || isPageRoot(place.current.node)) {
    return;
  }
  const { current, parent, siblings } = place;
  const at = siblings.findIndex((c) => c.id === current.node.id);
  // Indices leave the moved node out, so the last place is one less than the count.
  const last = siblings.length - 1;
  const index = {
    bottom: last,
    down: Math.min(at + 1, last),
    top: 0,
    up: Math.max(at - 1, 0),
  }[to];
  if (index === at) {
    return;
  }
  await applyToEach(
    [{ frame: current.frame, nodeId: current.node.id }],
    (node) => [{ id: node.id, index, op: "move", parent: parent?.id ?? null }],
    "Arrange"
  );
};

/** Selects what the node is inside, short of the page itself. */
export const selectParent = (target?: Selection) => {
  const place = placeOf(nodeContext(target));
  if (place?.parent && place.parent.type !== "page") {
    select({ frame: place.current.frame, nodeId: place.parent.id });
  }
};

/**
 * Gives the node a name, which is what the layers call it. A name left empty, or the one the
 * node already goes by, changes nothing.
 */
export const renameNodeTo = async (name: string, target?: Selection) => {
  const current = selected(nodeContext(target));
  const trimmed = name.trim();
  if (
    !current ||
    isPageRoot(current.node) ||
    trimmed === "" ||
    trimmed === nodeLabel(current.node)
  ) {
    return;
  }
  await updateNodes(
    [{ frame: current.frame, nodeId: current.node.id }],
    { name: trimmed },
    "Rename"
  );
};

/**
 * Names the node: in its row of the layers panel when the panel is on screen, the way Figma does,
 * and in a dialog when it is not (another panel, or the panel put away).
 */
export const renameNode = async (target?: Selection) => {
  const current = selected(nodeContext(target));
  if (!current || isPageRoot(current.node)) {
    return;
  }
  const at = { frame: current.frame, nodeId: current.node.id };
  const editor = useEditor.getState();
  if (
    editor.selection?.frame !== at.frame ||
    editor.selection.nodeId !== at.nodeId
  ) {
    select(at);
  }
  if (leftPanelShows("layers")) {
    showLeftPanel({ layers: { rename: at } });
    return;
  }
  const name = await promptDialog({
    confirmLabel: "Rename",
    defaultValue: current.node.name ?? nodeLabel(current.node),
    title: "Rename element",
  });
  if (name !== null) {
    await renameNodeTo(name, at);
  }
};

// ---- Several nodes at once ----

/** Every node selected: the one the inspector shows first, then the others, in one frame. */
export const allSelected = (): Selection[] => {
  const { also, selection } = useEditor.getState();
  return selection ? [selection, ...also] : [];
};

/** The nodes of these selections that still exist, with their document. */
export const nodesOf = (targets: readonly Selection[]) => {
  const { docs } = useDocuments.getState();
  const { canvas } = useEditor.getState();
  return targets.flatMap((t) => {
    const node = nodeIn(docs, canvas, t.frame, t.nodeId);
    return node
      ? [{ doc: docOfFrame(t.frame, canvas), frame: t.frame, node }]
      : [];
  });
};

/**
 * Instances of app components detached (ADR 0015), each where it was, with the size it was drawn
 * at there at every breakpoint and in every variant of the component it is in: the nodes its
 * component draws, with its property values and its slots' contents, plain nodes of the page, or of
 * that component, from now on, where its properties and slots go on with the nodes.
 */
export const detachInstances = (target?: Selection) => {
  const { docs } = useDocuments.getState();
  const { canvas } = useEditor.getState();
  const { catalogue, components } = useComponents.getState();
  const breakpoints = currentBreakpoints();
  const sources = { breakpoints, catalogue, fileOf: appFileOf };
  const byDoc = new Map<string, { moved: PartsMoved[]; ops: DocOp[] }>();
  for (const { doc, frame, node } of nodesOf(outermost(actedOn(target)))) {
    const file =
      node.type === "instance" && node.from === APP_FROM
        ? appComponentOf(components, node.component)
        : undefined;
    if (!(file?.origin === "app" && node.type === "instance")) {
      continue;
    }
    const root = rootOfFrame(docs, canvas, frame);
    const next = makeIdGenerator(root ? idsOf(root) : []);
    const path = pathIn(docs, canvas, frame, node.id) ?? [node];
    const around = componentOfDoc(doc);
    const within =
      around === null ? undefined : appComponentOf(components, around);
    const { moved, tree } = detachedOf(file, node, next, {
      breakpoints,
      placeAt: (holding) => parentPlaceHolding(path, sources, holding),
      within,
    });
    const edit = byDoc.get(doc) ?? { moved: [], ops: [] };
    edit.ops.push({ ids: [node.id], node: tree, op: "replace" });
    edit.moved.push(...(moved ? [moved] : []));
    byDoc.set(doc, edit);
  }
  const edits = [...byDoc].map(([doc, { moved, ops }]) => ({
    doc,
    ops,
    ...(moved.length > 0 && { moved }),
  }));
  return edits.length > 0
    ? applyEdits(edits, "Detach from the component")
    : Promise.resolve(null);
};

/**
 * A field taken off a layer of an instance (ADR 0015) as the value it then has: its default, so
 * that it overrides what the main component sets (No wrap `false`, a text's align `start`), rather
 * than giving the main component's value back. A field without a default is taken off.
 */
const withDefaults = (
  node: DesignNode,
  set: Record<string, JsonValue>
): Record<string, JsonValue> =>
  Object.fromEntries(
    Object.entries(set).map(([key, value]) => {
      const drawn = (node as unknown as Record<string, JsonValue | undefined>)[
        key
      ];
      if (value !== null || drawn === undefined || drawn === null) {
        return [key, value];
      }
      const unset = unsetValueOf(node, key);
      if (unset !== undefined) {
        return [key, unset];
      }
      return [key, typeof drawn === "boolean" ? false : null];
    })
  );

/**
 * The same operations for each node, as edits of their documents. A field lands at the
 * breakpoint of the view it is edited in (ADR 0011), and what an edit works out from the node
 * (the rest of its border) is the node as drawn there; `asStored` is for the edits that name
 * their breakpoints themselves, which are worked out from the node as it is stored and sent as
 * they are.
 */
const editsOfEach = (
  targets: readonly Selection[],
  /** The node as its frame draws it (as it is stored, with `asStored`), then as it is stored. */
  opsOf: (node: DesignNode, stored: DesignNode) => DocOp[],
  asStored = false,
  /** What was selected when the edit was made, whose frame says the breakpoint. */
  selection = useEditor.getState().selection
): DocumentEdit[] => {
  const byDoc = new Map<string, DocOp[]>();
  const { canvas } = useEditor.getState();
  const { docs } = useDocuments.getState();
  for (const { doc, frame: named, node } of nodesOf(targets)) {
    // A layer of an instance's field that is a property is set as the property (ADR 0015).
    const landed = (made: readonly DocOp[]) =>
      throughProperties(made, rootOfFrame(docs, canvas, named), appFileOf);
    if (asStored) {
      byDoc.set(doc, [...(byDoc.get(doc) ?? []), ...landed(opsOf(node, node))]);
      continue;
    }
    const frame = editedFrameOf(selection, named);
    const layer = isLayerOf(rootOfFrame(docs, canvas, named), node.id);
    const ops = opsOf(asDrawnIn(node, frame), node).flatMap((op): DocOp[] => {
      if (op.op === "update" && op.at === undefined) {
        return updateOpsAt(
          node,
          frame,
          layer ? withDefaults(node, op.set) : op.set,
          layer
        );
      }
      if (op.op === "setProps" && op.at === undefined) {
        return propsOpsAt(node, frame, op.props, layer);
      }
      return [op];
    });
    byDoc.set(doc, [...(byDoc.get(doc) ?? []), ...landed(ops)]);
  }
  return [...byDoc].flatMap(([doc, ops]) =>
    ops.length > 0 ? [{ doc, ops }] : []
  );
};

/** The same operations for each node (`editsOfEach`), one undo step for all of them. */
const applyToEach = (
  targets: readonly Selection[],
  opsOf: (node: DesignNode, stored: DesignNode) => DocOp[],
  label: string,
  asStored = false,
  selection = useEditor.getState().selection
) => {
  const edits = editsOfEach(targets, opsOf, asStored, selection);
  return edits.length > 0 ? applyEdits(edits, label) : Promise.resolve(null);
};

/**
 * These selections less those inside another of them: what goes with its container is not
 * removed, copied or duplicated a second time.
 */
export const outermost = (targets: readonly Selection[]): Selection[] => {
  const { docs } = useDocuments.getState();
  const { canvas } = useEditor.getState();
  const ids = new Set(targets.map((t) => t.nodeId));
  return targets.filter((t) => {
    const path = pathIn(docs, canvas, t.frame, t.nodeId) ?? [];
    return !path.slice(0, -1).some((n) => ids.has(n.id));
  });
};

/** Sets fields of every one of these nodes; `null` removes one. */
export const updateNodes = (
  targets: readonly Selection[],
  set: Record<string, JsonValue>,
  label = "Change"
) =>
  applyToEach(targets, (node) => [{ id: node.id, op: "update", set }], label);

/**
 * Sets a field of the table the inspector edits (`node-fields`) on
 * these nodes, the selection's when none are given, under the field's own undo label.
 */
export const setField = <Write>(
  field: NodeField<JsonValue, Write>,
  value: Write,
  targets: readonly Selection[] = actedOn()
) => updateNodes(targets, field.write(value), field.label(value));

/** Fields to set of a node, worked out from the node itself; none leaves it alone. */
type SetOf = (node: DesignNode) => Record<string, JsonValue>;

const updateWith =
  (setOf: SetOf) =>
  (node: DesignNode): DocOp[] => {
    const set = setOf(node);
    return Object.keys(set).length > 0
      ? [{ id: node.id, op: "update", set }]
      : [];
  };

/**
 * Sets fields of each of these nodes, worked out from the node itself. A node given nothing to
 * set is left alone.
 */
export const updateNodesWith = (
  targets: readonly Selection[],
  setOf: SetOf,
  label = "Change"
) => applyToEach(targets, updateWith(setOf), label);

/** What `updateNodesWith` sends of nodes on the canvas, to be saved with its pages. */
export const updatesOfNodes = (
  targets: readonly Selection[],
  setOf: SetOf
): UpdateOp[] =>
  editsOfEach(targets, updateWith(setOf)).flatMap(({ ops }) =>
    ops.filter((op) => op.op === "update")
  );

/**
 * Operations for each node of the selection, worked out from it as its frame draws it and as it
 * is stored, in one undo step: an update that names no breakpoint lands where the inspector's
 * edits land, one that names its breakpoint is sent as it is (a text style's steps, ADR 0013).
 */
export const updateSelectionWithOps = (
  opsOf: (drawn: DesignNode, stored: DesignNode) => DocOp[],
  label: string
) => applyToEach(actedOn(), opsOf, label);

/** Sets props of every instance among these nodes, worked out from its own; none leaves it alone. */
const setPropsOfNodes = (
  targets: readonly Selection[],
  change: PropsChange,
  selection: Selection | null
) =>
  applyToEach(
    targets,
    (node) => {
      const props = node.type === "instance" ? change(node.props ?? {}) : {};
      return Object.keys(props).length > 0
        ? [{ id: node.id, op: "setProps", props }]
        : [];
    },
    "Change a prop",
    false,
    selection
  );

/** How an undo step that acts on several nodes is named. */
const labelFor = (verb: string, count: number) =>
  count > 1 ? `${verb} ${count} elements` : verb;

export const deleteNodes = async (targets: readonly Selection[]) => {
  const gone = outermost(targets);
  const result = await applyToEach(
    gone,
    (node) => (isPageRoot(node) ? [] : [{ id: node.id, op: "remove" }]),
    labelFor("Delete", gone.length)
  );
  if (result) {
    select(null);
  }
};

/** Copies of these nodes, each beside its original, selected in their place. */
const duplicateNodes = async (targets: readonly Selection[]) => {
  const copied = outermost(targets);
  const [first] = nodesOf(copied);
  const result = await applyToEach(
    copied,
    (node) => (isPageRoot(node) ? [] : [{ id: node.id, op: "duplicate" }]),
    labelFor("Duplicate", copied.length)
  );
  if (first && result) {
    selectLanded(first.doc, first.frame, result.created);
  }
};

/**
 * The fold of a page's wrapper, when the one node unwrapped is that: its layout goes onto the
 * page, which is the screen's container (ADR 0011), instead of going with it.
 */
const pageFold = (targets: readonly Selection[]) => {
  const [only, ...more] = targets;
  if (!only || more.length > 0) {
    return null;
  }
  const { docs } = useDocuments.getState();
  const { canvas, frames } = useEditor.getState();
  const root = rootOfFrame(docs, canvas, only.frame);
  if (!root || wrapperOf(root)?.id !== only.nodeId) {
    return null;
  }
  const page = ownFrameOf(only.frame);
  const ops = foldOps(root, frames[page]?.height);
  return ops
    ? { doc: docOfFrame(only.frame, canvas), frame: only.frame, ops, root }
    : null;
};

/** Takes the children of every container among these nodes out of it, where it was. */
const unwrapNodes = async (targets: readonly Selection[]) => {
  const fold = pageFold(targets);
  if (fold) {
    const folded = await applyEdits(
      [{ doc: fold.doc, ops: fold.ops }],
      "Unwrap"
    );
    if (folded) {
      select({ frame: fold.frame, nodeId: fold.root.id });
    }
    return;
  }
  const result = await applyToEach(
    targets,
    (node) =>
      isContainer(node) && !isPageRoot(node)
        ? [{ id: node.id, op: "unwrap" }]
        : [],
    "Unwrap"
  );
  if (result) {
    select(null);
  }
};

/** Whether these nodes are siblings, as wrapping them together needs. */
export const areSiblings = (targets: readonly Selection[]) => {
  const { docs } = useDocuments.getState();
  const { canvas } = useEditor.getState();
  const parents = new Set(
    targets.map((t) => pathIn(docs, canvas, t.frame, t.nodeId)?.at(-2)?.id)
  );
  const [parent] = parents;
  return parents.size === 1 && parent !== undefined && targets.length > 0;
};

/** Puts sibling nodes into a new row, column or group, where the first of them was. */
export const wrapNodes = async (
  targets: readonly Selection[],
  type: Wrapper
) => {
  const found = nodesOf(targets).filter((f) => !isPageRoot(f.node));
  const [first] = found;
  if (!first || found.some((f) => f.doc !== first.doc)) {
    return;
  }
  const result = await applyEdits(
    [
      {
        doc: first.doc,
        ops: [{ ids: found.map((f) => f.node.id), op: "wrap", type }],
      },
    ],
    `Wrap in a ${type}`
  );
  if (result) {
    selectLanded(first.doc, first.frame, result.created.slice(0, 1));
  }
};

/** Whether each target is a node standing on the canvas, by its own frame: all side by side there. */
const looseOnCanvas = (targets: readonly Selection[]) =>
  targets.every((t) => {
    const ref = frameRefOf(t.frame);
    return ref.kind === "node" && ref.node === t.nodeId;
  });

/** Whether the selection is two vectors or more side by side, which combine into one. */
export const canCombine = (targets: readonly Selection[] = actedOn()) => {
  const found = nodesOf(targets);
  return (
    found.length > 1 &&
    found.every((f) => f.node.type === "vector") &&
    (areSiblings(targets) || looseOnCanvas(targets))
  );
};

/** Makes one vector of the selected ones, where the first of them was (ADR 0027). */
export const combineSelection = async (operation: CombineOperation) => {
  const targets = actedOn();
  if (!canCombine(targets)) {
    return;
  }
  const found = nodesOf(targets);
  const [first] = found;
  if (!first || found.some((f) => f.doc !== first.doc)) {
    return;
  }
  const result = await applyEdits(
    [
      {
        doc: first.doc,
        ops: [{ ids: found.map((f) => f.node.id), op: "combine", operation }],
      },
    ],
    COMBINE_LABELS[operation]
  );
  if (result) {
    selectLanded(first.doc, first.frame, result.created.slice(0, 1));
  }
};

/** Replaces each selected vector by one of the paths it draws, its corners baked in (ADR 0027). */
export const flattenSelection = () =>
  applyToEach(
    actedOn().filter((t) => {
      const [found] = nodesOf([t]);
      return found !== undefined && flattens(found.node);
    }),
    (node) => [{ id: node.id, op: "flatten" }],
    "Flatten",
    true
  );

/**
 * Changes a colour the selection uses to `to` everywhere it is used (Colours used): each use where
 * it is stored, at its breakpoint and on an instance's layer, in one undo step.
 */
export const changeColourUsed = (
  frame: string,
  used: ColourUsed,
  to: string
) => {
  const { docs } = useDocuments.getState();
  const { canvas } = useEditor.getState();
  // A layer's field that is a property is set as the property (ADR 0015), as any edit's is.
  const ops = throughProperties(
    recolourOps(used, to),
    rootOfFrame(docs, canvas, frame),
    appFileOf
  );
  return ops.length > 0
    ? applyEdits(
        [{ doc: docOfFrame(frame, canvas), ops }],
        "Change a colour used"
      )
    : Promise.resolve(null);
};

// ---- At a breakpoint named ----

/**
 * Takes away what a node sets for a field at a breakpoint (`props.<name>` for a prop): it shows
 * what it inherits there again, whichever view it is done from.
 */
export const resetAt = (target: Selection, at: string, field: string) =>
  applyToEach(
    [target],
    (node): DocOp[] => [
      field.startsWith("props.")
        ? {
            at,
            id: node.id,
            op: "setProps",
            props: { [field.slice("props.".length)]: null },
          }
        : { at, id: node.id, op: "update", set: { [field]: null } },
    ],
    `Reset ${field} at ${at}`,
    true
  );

/**
 * Shows a node by one rule, whichever view it is chosen in: its own `hidden` and each
 * breakpoint's are written together.
 */
export const showBy = (
  target: Selection,
  rule: Exclude<Visibility, { kind: "custom" }>,
  label: string
) =>
  applyToEach(
    [target],
    (node) => [
      {
        id: node.id,
        op: "update",
        // Plain JSON: the document's own fields, rewritten.
        set: withVisibility(node, rule) as unknown as Record<string, JsonValue>,
      },
    ],
    label,
    true
  );
