/**
 * A vector opened for its points (ADR 0027): a double-click on it, or Enter, shows every point of
 * its paths, and the strip's tools become the edit's: Move, Pen, Bend, Cut and Paint bucket, then
 * Done. Each gesture is saved as one undo step; Enter, Escape, Done, a click outside it or another
 * selection leaves. A shape opened this way becomes its paths when a point moves.
 */
import type { VectorNode } from "@ultrapaint/contracts/document";
import { paintRegion } from "@ultrapaint/design-document/vector-draw";
import {
  type Box,
  HANDLE_MODE_LABELS,
  type HandleMode,
  type Point,
} from "@ultrapaint/design-document/vector-path";
import { create } from "zustand";
import { toast } from "@/components/ui/toast";
import {
  applyEdits,
  docOfFrame,
  nodeIn,
  useDocuments,
} from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { frameOf } from "./editor-frame.ts";
import { followPointer } from "./pointer-gesture.ts";
import {
  addPoint,
  allPoints,
  bendSegment,
  cornersWithRadius,
  cutSegment,
  deletePoints,
  dragHandle,
  type EditLayer,
  extendFrom,
  fromFrame,
  handlesShown,
  isOpenEnd,
  keyOf,
  layersOf,
  movePoints,
  type PointRef,
  pathAround,
  pointsInside,
  pullHandles,
  roundedCorners,
  type SegmentHit,
  segmentAt,
  setHandleMode,
  setPathFill,
  setSubpaths,
  startSubpath,
  toFrame,
  toggleSmooth,
  turnIntoCorners,
  writeLayer,
} from "./vector-edit-model.ts";

/** What a press does while a vector is opened for its points. */
export type EditTool = "move" | "pen" | "bend" | "cut" | "paint";

interface VectorEditStore {
  /** The points set to Free, whose handles move apart even while they line up. */
  free: ReadonlySet<string>;
  /** Where the pointer is over the vector's frame, in its coordinates. */
  hover: Point | null;
  layers: readonly EditLayer[];
  /** The box dragged out to select the points inside it. */
  marquee: Box | null;
  /** The open end the Pen goes on from, after a point it put. */
  penFrom: PointRef | null;
  /** The points selected, as `keyOf` writes them. */
  selected: ReadonlySet<string>;
  target: { frame: string; nodeId: string } | null;
  tool: EditTool;
}

const closed = (): VectorEditStore => ({
  free: new Set(),
  hover: null,
  layers: [],
  marquee: null,
  penFrom: null,
  selected: new Set(),
  target: null,
  tool: "move",
});

export const useVectorEdit = create<VectorEditStore>(closed);

/** How near a point or a handle a press takes it, in pixels of the screen. */
const POINT_REACH = 6;
/** How near a segment a press takes it, in pixels of the screen. */
export const SEGMENT_REACH = 5;
/** How far a press travels before it is a drag, in pixels of the screen. */
const DRAG_SLOP = 3;

const zoom = () => useEditor.getState().view.zoom;
const reach = (px: number) => px / zoom();
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const vectorAt = (frame: string, nodeId: string): VectorNode | null => {
  const { canvas } = useEditor.getState();
  const node = nodeIn(useDocuments.getState().docs, canvas, frame, nodeId);
  return node?.type === "vector" ? node : null;
};

/** The vector's layers as they are saved now, drawn where the canvas measured it. */
const loadLayers = (frame: string, nodeId: string) => {
  const node = vectorAt(frame, nodeId);
  // Measured now when it was selected in the same gesture, before the frame told where it is.
  const rect =
    useEditor.getState().rects[frame]?.[nodeId] ??
    frameOf(frame).measure([nodeId])[nodeId];
  return node && rect ? layersOf(node, rect) : null;
};

/** Opens a vector for its points; false when it is not a vector the canvas has drawn. */
export const enterVectorEdit = (frame: string, nodeId: string): boolean => {
  const layers = loadLayers(frame, nodeId);
  if (!layers) {
    return false;
  }
  useVectorEdit.setState({ ...closed(), layers, target: { frame, nodeId } });
  return true;
};

export const isEditingVector = () => useVectorEdit.getState().target !== null;

/** What the layers write, compared to see whether the saved vector moved on without the edit. */
const signatureOf = (layers: readonly EditLayer[]) =>
  JSON.stringify(layers.map((l) => [l.box, writeLayer(l).paths]));

/** Sets the layers, and saves them as one undo step under `label`. */
/** Sets the selected points' handle mode; a Free point keeps it until the edit ends. */
export const setPointsMode = (mode: HandleMode) => {
  const { free, layers, selected } = useVectorEdit.getState();
  const next = new Set([...free].filter((k) => !selected.has(k)));
  useVectorEdit.setState({
    free: mode === "free" ? new Set([...next, ...selected]) : next,
  });
  return commitLayers(
    setHandleMode(layers, selected, mode),
    `${HANDLE_MODE_LABELS[mode]} handles`
  );
};

export const commitLayers = async (
  layers: readonly EditLayer[],
  label: string
) => {
  const { target } = useVectorEdit.getState();
  if (!target) {
    return;
  }
  useVectorEdit.setState({ layers });
  const { canvas } = useEditor.getState();
  await applyEdits(
    [
      {
        doc: docOfFrame(target.frame, canvas),
        ops: layers.map((l) => ({
          id: l.nodeId,
          op: "update" as const,
          set: writeLayer(l),
        })),
      },
    ],
    label
  );
};

/** Lets go of the Pen's path: a path it began with one point goes. */
const letGoOfPen = () => {
  const { layers, penFrom } = useVectorEdit.getState();
  if (!penFrom) {
    return false;
  }
  useVectorEdit.setState({ penFrom: null });
  // Deleting nothing still takes out what has under two points.
  const kept = deletePoints(layers, new Set());
  if (signatureOf(kept) !== signatureOf(layers)) {
    commitLayers(kept, "Draw a path");
  }
  return true;
};

/** Closes the edit; false when no vector was open. */
export const leaveVectorEdit = (): boolean => {
  if (!isEditingVector()) {
    return false;
  }
  letGoOfPen();
  useVectorEdit.setState(closed());
  return true;
};

/** Opens the vector selected, as Enter does; false when what is selected is not one. */
export const editSelectedVector = (): boolean => {
  const { selection, mode } = useEditor.getState();
  return (
    mode === "select" &&
    selection !== null &&
    !isEditingVector() &&
    enterVectorEdit(selection.frame, selection.nodeId)
  );
};

/** The layers again from the saved vector, when an undo or an agent changed it. */
export const reloadIfChanged = () => {
  const { layers, target } = useVectorEdit.getState();
  if (!target) {
    return;
  }
  const saved = loadLayers(target.frame, target.nodeId);
  if (!saved || saved.length === 0) {
    leaveVectorEdit();
    return;
  }
  if (signatureOf(saved) !== signatureOf(layers)) {
    useVectorEdit.setState({
      layers: saved,
      penFrom: null,
      selected: new Set(),
    });
  }
};

/** The corners of the open vector drawn rounded. */
export const roundedCornersOf = () =>
  roundedCorners(useVectorEdit.getState().layers);

/** Selects `corners` in the open vector; false when there are none. */
const selectCorners = (corners: Set<string>): boolean => {
  if (corners.size === 0) {
    return false;
  }
  useVectorEdit.setState({ selected: corners });
  return true;
};

/** Selects every corner of the open vector drawn rounded; false when it has none. */
export const selectRoundedCorners = () => selectCorners(roundedCornersOf());

/** The corners drawn with a selected corner's radius, within half a pixel. */
export const sameRadiusCorners = () => {
  const { layers, selected } = useVectorEdit.getState();
  return cornersWithRadius(layers, selected);
};

/** Selects the corners drawn with a selected corner's radius; false when none is selected. */
export const selectCornersWithRadius = () => selectCorners(sameRadiusCorners());

/** What Turn into rounded corners would do now: to the selected points' curves, else all. */
export const cornersToTurn = () => {
  const { layers, selected } = useVectorEdit.getState();
  return turnIntoCorners(layers, selected);
};

/**
 * Turns each curve that draws a rounded corner into a corner point with its radius, as one undo
 * step, and says how many it turned; false when none does.
 */
export const turnCurvesIntoCorners = (): boolean => {
  const { layers, selected, turned } = cornersToTurn();
  if (turned === 0) {
    return false;
  }
  useVectorEdit.setState({ layers, selected });
  commitLayers(layers, "Turn into rounded corners");
  toast(
    turned === 1
      ? "Turned 1 curve into a rounded corner"
      : `Turned ${turned} curves into rounded corners`
  );
  return true;
};

export const setEditTool = (tool: EditTool) => {
  letGoOfPen();
  useVectorEdit.setState({ tool });
};

const NUDGE: Partial<Record<string, [number, number]>> = {
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
};

/**
 * A key while a vector is open: Enter and Escape leave it (Escape first lets go of the Pen's
 * path), Backspace and Delete take the selected points out, the arrows move them a pixel, ten
 * with Shift. False when no vector is open, or the key is not the edit's.
 */
export const vectorEditKey = (key: string, shift = false): boolean => {
  const { layers, penFrom, selected, target } = useVectorEdit.getState();
  if (!target) {
    return false;
  }
  if (key === "Escape" && penFrom) {
    return letGoOfPen();
  }
  if (key === "Enter" || key === "Escape") {
    return leaveVectorEdit();
  }
  if ((key === "Backspace" || key === "Delete") && selected.size > 0) {
    useVectorEdit.setState({ penFrom: null, selected: new Set() });
    commitLayers(deletePoints(layers, selected), "Delete points");
    return true;
  }
  const nudge = NUDGE[key];
  if (nudge && selected.size > 0) {
    const step = shift ? 10 : 1;
    commitLayers(
      movePoints(layers, selected, nudge[0] * step, nudge[1] * step),
      "Move points"
    );
    return true;
  }
  return false;
};

/** A press on the vector's overlay. */
export interface EditPress {
  readonly altKey: boolean;
  readonly button: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly pointerId: number;
  readonly shiftKey: boolean;
}

/** What turns a pointer's place on screen into the frame's coordinates. */
export type ToFrame = (e: { clientX: number; clientY: number }) => Point;

/** The point under `p`, the one drawn last on top. */
const pointUnder = (layers: readonly EditLayer[], p: Point) =>
  allPoints(layers).findLast(({ at, ref }) => {
    const layer = layers[ref.layer];
    return (
      layer !== undefined &&
      distance(toFrame(layer, at), p) <= reach(POINT_REACH)
    );
  })?.ref ?? null;

/** The handle of a selected point under `p`. */
const handleUnder = (
  layers: readonly EditLayer[],
  selected: ReadonlySet<string>,
  p: Point
) =>
  handlesShown(layers, selected).find(
    (h) => distance(h.to, p) <= reach(POINT_REACH)
  ) ?? null;

const segmentUnder = (layers: readonly EditLayer[], p: Point) =>
  segmentAt(layers, p, reach(SEGMENT_REACH));

/** The keys of a segment's two points. */
const endKeys = (layers: readonly EditLayer[], hit: SegmentHit) => {
  const count =
    layers[hit.layer]?.paths[hit.path]?.subpaths[hit.sub]?.anchors.length ?? 1;
  const at = { layer: hit.layer, path: hit.path, sub: hit.sub };
  return new Set([
    keyOf({ ...at, anchor: hit.segment }),
    keyOf({ ...at, anchor: (hit.segment + 1) % count }),
  ]);
};

type Change = (
  base: readonly EditLayer[],
  to: Point,
  start: Point,
  free: boolean
) => readonly EditLayer[];

/**
 * Follows a press that changes the layers as it travels, from the layers it began on, and saves
 * them under `label` when it ends: when it moved, or always when the press itself changed them.
 */
const followEdit = (
  e: EditPress,
  toLocal: ToFrame,
  label: string,
  change: Change,
  changedAtPress = false
) => {
  const base = useVectorEdit.getState().layers;
  const start = toLocal(e);
  let moved = false;
  followPointer(e, {
    cancel: () => useVectorEdit.setState({ layers: base }),
    move: (ev) => {
      const to = toLocal(ev);
      if (!moved && distance(to, start) * zoom() < DRAG_SLOP) {
        return;
      }
      moved = true;
      useVectorEdit.setState({ layers: change(base, to, start, ev.altKey) });
    },
    up: () => {
      if (moved || changedAtPress) {
        commitLayers(useVectorEdit.getState().layers, label);
      }
    },
  });
};

const marqueeOf = (a: Point, b: Point): Box => ({
  height: Math.abs(b.y - a.y),
  width: Math.abs(b.x - a.x),
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
});

/** A box dragged from an empty place selects the points inside it; a click selects none. */
const followMarquee = (e: EditPress, toLocal: ToFrame) => {
  const { layers, selected } = useVectorEdit.getState();
  const before = e.shiftKey ? selected : new Set<string>();
  const start = toLocal(e);
  followPointer(e, {
    cancel: () => useVectorEdit.setState({ marquee: null, selected }),
    move: (ev) => {
      const marquee = marqueeOf(start, toLocal(ev));
      useVectorEdit.setState({
        marquee,
        selected: new Set([...before, ...pointsInside(layers, marquee)]),
      });
    },
    up: () => {
      const { marquee } = useVectorEdit.getState();
      useVectorEdit.setState(
        marquee ? { marquee: null } : { selected: before }
      );
    },
  });
};

const moveFrom =
  (keys: ReadonlySet<string>): Change =>
  (base, to, start) =>
    movePoints(base, keys, to.x - start.x, to.y - start.y);

/** The selection with `keys` added, or taken out where they all were in it. */
const toggled = (selected: ReadonlySet<string>, keys: ReadonlySet<string>) => {
  const all = [...keys].every((k) => selected.has(k));
  const next = new Set(selected);
  for (const key of keys) {
    if (all) {
      next.delete(key);
    } else {
      next.add(key);
    }
  }
  return next;
};

/**
 * Move: a handle drags, a point selects and drags, a segment selects its ends and bends as it is
 * dragged, an empty place selects by box.
 */
const pressMove = (e: EditPress, p: Point, toLocal: ToFrame) => {
  const { layers, selected } = useVectorEdit.getState();
  const handle = handleUnder(layers, selected, p);
  if (handle) {
    const set = useVectorEdit.getState().free.has(keyOf(handle.ref));
    followEdit(e, toLocal, "Move a handle", (base, to, _start, free) =>
      dragHandle(base, handle.ref, handle.which, to, free || set || e.altKey)
    );
    return;
  }
  const point = pointUnder(layers, p);
  const hit = point ? null : segmentUnder(layers, p);
  let keys: ReadonlySet<string> | null = null;
  if (point) {
    keys = new Set([keyOf(point)]);
  } else if (hit) {
    keys = endKeys(layers, hit);
  }
  if (!keys) {
    followMarquee(e, toLocal);
    return;
  }
  if (e.shiftKey) {
    useVectorEdit.setState({ selected: toggled(selected, keys) });
    return;
  }
  if (hit) {
    useVectorEdit.setState({ selected: keys });
    followEdit(e, toLocal, "Bend a segment", (base, to) =>
      bendSegment(base, hit, to)
    );
    return;
  }
  const dragged = [...keys].every((k) => selected.has(k)) ? selected : keys;
  useVectorEdit.setState({ selected: dragged });
  followEdit(e, toLocal, "Move points", moveFrom(dragged));
};

/** Whether the Pen, going on from `from`, puts its points before the path's first. */
const runsBack = (layers: readonly EditLayer[], from: PointRef) =>
  from.anchor === 0 &&
  (layers[from.layer]?.paths[from.path]?.subpaths[from.sub]?.anchors.length ??
    0) > 1;

/**
 * Pen: a press on an open end goes on from it, on the other end of the path closes it, on a
 * segment puts a point there; elsewhere it puts a point after the last, or begins a path, and a
 * drag pulls out its handles.
 */
const pressPenInEdit = (e: EditPress, p: Point, toLocal: ToFrame) => {
  const { layers, penFrom } = useVectorEdit.getState();
  const point = pointUnder(layers, p);
  if (penFrom && point) {
    const closing = extendFrom(layers, penFrom, point);
    useVectorEdit.setState({ penFrom: null });
    if (closing.point !== penFrom) {
      commitLayers(closing.layers, "Close a path");
      return;
    }
  }
  if (point && isOpenEnd(layers, point)) {
    useVectorEdit.setState({
      penFrom: point,
      selected: new Set([keyOf(point)]),
    });
    return;
  }
  const hit = penFrom ? null : segmentUnder(layers, p);
  if (hit) {
    const added = addPoint(layers, hit);
    useVectorEdit.setState({ selected: new Set([keyOf(added.point)]) });
    commitLayers(added.layers, "Add a point");
    return;
  }
  const reversed = penFrom !== null && runsBack(layers, penFrom);
  const put = penFrom
    ? extendFrom(layers, penFrom, p)
    : startSubpath(layers, 0, p);
  useVectorEdit.setState({
    layers: put.layers,
    penFrom: put.point,
    selected: new Set([keyOf(put.point)]),
  });
  followEdit(
    e,
    toLocal,
    "Draw a path",
    (base, to) => pullHandles(base, put.point, to, reversed),
    true
  );
};

/** Bend: a segment dragged bends through the pointer; a point dragged pulls out its handles. */
const pressBend = (e: EditPress, p: Point, toLocal: ToFrame) => {
  const { layers } = useVectorEdit.getState();
  const point = pointUnder(layers, p);
  if (point) {
    useVectorEdit.setState({ selected: new Set([keyOf(point)]) });
    followEdit(e, toLocal, "Bend a point", (base, to) =>
      pullHandles(base, point, to)
    );
    return;
  }
  const hit = segmentUnder(layers, p);
  if (hit) {
    followEdit(e, toLocal, "Bend a segment", (base, to) =>
      bendSegment(base, hit, to)
    );
  }
};

const pressCut = (p: Point) => {
  const { layers } = useVectorEdit.getState();
  const hit = segmentUnder(layers, p);
  if (hit) {
    useVectorEdit.setState({ selected: new Set() });
    commitLayers(cutSegment(layers, hit), "Cut a segment");
  }
};

/** What the paint bucket gives an empty area: the vector's fill, else its stroke's colour. */
const fillFor = (node: VectorNode) =>
  node.fill === "none" ? (node.stroke ?? "currentColor") : undefined;

/**
 * Paint bucket: the region pressed in is emptied when it is filled and filled when it is empty; a
 * path without a fill takes the vector's paint whole.
 */
const pressPaint = (p: Point) => {
  const { layers, target } = useVectorEdit.getState();
  const at = pathAround(layers, p);
  const layer = at ? layers[at.layer] : undefined;
  const path = at ? layer?.paths[at.path] : undefined;
  const node = layer && target ? vectorAt(target.frame, layer.nodeId) : null;
  if (!(at && layer && path && node)) {
    return;
  }
  if ((path.paint.fill ?? node.fill) === "none") {
    commitLayers(setPathFill(layers, at, fillFor(node)), "Fill an area");
    return;
  }
  const painted = paintRegion(
    path.subpaths,
    path.paint.fillRule ?? "nonzero",
    fromFrame(layer, p)
  );
  if (!painted) {
    return;
  }
  const label = painted.filled ? "Fill an area" : "Empty an area";
  commitLayers(
    painted.subpaths.length > 0
      ? setSubpaths(layers, at, painted.subpaths)
      : setPathFill(layers, at, "none"),
    label
  );
};

/** A press on the open vector, as its tool says. */
export const pressVectorEdit = (e: EditPress, toLocal: ToFrame) => {
  const p = toLocal(e);
  switch (useVectorEdit.getState().tool) {
    case "move":
      pressMove(e, p, toLocal);
      return;
    case "pen":
      pressPenInEdit(e, p, toLocal);
      return;
    case "bend":
      pressBend(e, p, toLocal);
      return;
    case "cut":
      pressCut(p);
      return;
    default:
      pressPaint(p);
  }
};

/**
 * A double-click with Move: on a point it turns a corner smooth or a smooth point a corner, on a
 * segment it puts a point there, anywhere else it leaves the edit. With the Pen it lets go.
 */
export const doubleClickVectorEdit = (p: Point) => {
  const { layers, tool } = useVectorEdit.getState();
  if (tool === "pen") {
    letGoOfPen();
    return;
  }
  if (tool !== "move") {
    return;
  }
  const point = pointUnder(layers, p);
  if (point) {
    commitLayers(toggleSmooth(layers, point), "Change a point");
    return;
  }
  const hit = segmentUnder(layers, p);
  if (hit) {
    const added = addPoint(layers, hit);
    useVectorEdit.setState({ selected: new Set([keyOf(added.point)]) });
    commitLayers(added.layers, "Add a point");
    return;
  }
  leaveVectorEdit();
};

/**
 * A right-click on the open vector: the point under it is selected first, unless it already is,
 * so the menu's actions take the point that was clicked.
 */
export const pointForMenu = (p: Point) => {
  const { layers, selected } = useVectorEdit.getState();
  const point = pointUnder(layers, p);
  if (point && !selected.has(keyOf(point))) {
    useVectorEdit.setState({ selected: new Set([keyOf(point)]) });
  }
};
