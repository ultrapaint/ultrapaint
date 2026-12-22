/**
 * The Group, Text and Shape tools of the strip. A press on the canvas makes one where a drop at
 * that point would land: inside the container under it, where its layout puts it, or on the
 * canvas at the press, standing on its own. A group or a shape can be drawn to a size, and a click
 * gives it a default one; a text is edited as soon as the preview has drawn it. Either way the tool
 * hands back to Select, as in every design tool.
 */
import type { DesignNode, ShapeKind } from "@ultrapaint/contracts/document";
import { tokenOf } from "@ultrapaint/contracts/token-table";
import { newElement } from "@ultrapaint/design-document/factories";
import { idPrefix, makeIdGenerator } from "@ultrapaint/design-document/ids";
import { SHAPE_LABELS } from "@ultrapaint/design-document/tree";
import { create } from "zustand";
import { insertNodesAt } from "../lib/node-actions.ts";
import { canvasPoint } from "../state/camera.ts";
import { placeOnCanvas } from "../state/canvas-grid.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useEditor } from "../state/editor.ts";
import { type Drop, placementAt, placeOfDrop } from "./drag.ts";
import { type EditorFrame, frameOf } from "./editor-frame.ts";

type CreateTool = "group" | "text" | "shape";

/** The shape the Shape tool draws: the one picked last (ADR 0027). */
export const useShapeKind = create<{ kind: ShapeKind }>(() => ({
  kind: "rectangle",
}));

interface Point {
  x: number;
  y: number;
}

interface CreateStore {
  /** Where the next one would land, under the pointer or at the press. */
  drop: Drop | null;
  /** The press and the pointer while a group is drawn, in the canvas's coordinates. */
  from: Point | null;
  /** Shift keeps a shape's sides equal; Alt draws it from its centre (ADR 0027). */
  keys: { centre: boolean; equal: boolean };
  to: Point | null;
}

const NO_KEYS = { centre: false, equal: false };

export const useCreate = create<CreateStore>(() => ({
  drop: null,
  from: null,
  keys: NO_KEYS,
  to: null,
}));

export const isCreateTool = (mode: string): mode is CreateTool =>
  mode === "group" || mode === "text" || mode === "shape";

/** Below this, in canvas pixels, a drawn group was a click. */
const CLICK_SIZE = 4;
const DEFAULT_GROUP = { height: 120, width: 200 };
const DEFAULT_SHAPE = { height: 100, width: 100 };

/**
 * The rectangle between two points, whichever way it was drawn: with `equal`, as wide as it is
 * high; with `centre`, the press at its centre.
 */
export const boxOf = (a: Point, b: Point, keys = NO_KEYS) => {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (keys.equal) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * side;
    dy = Math.sign(dy || 1) * side;
  }
  const from = keys.centre ? { x: a.x - dx, y: a.y - dy } : a;
  const to = { x: a.x + dx, y: a.y + dy };
  return {
    height: Math.abs(to.y - from.y),
    width: Math.abs(to.x - from.x),
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
  };
};

/**
 * Whether a line was drawn up the box's other diagonal (bottom-left to top-right), which its box
 * alone cannot say.
 */
const risesRight = (a: Point, b: Point) => (b.x - a.x) * (b.y - a.y) < 0;

/** Shows where a press at `p` would put what the tool makes. */
const followDrop = (p: Point) =>
  useCreate.setState({ drop: placementAt(p.x, p.y) });

/** The pointer over the canvas with a tool picked: shows where a press would put it. */
export const hoverCreate = (clientX: number, clientY: number) => {
  if (!useCreate.getState().from) {
    followDrop(canvasPoint(clientX, clientY));
  }
};

/** With the grid on, both corners of what is drawn go on it, unless `free` (⌘/Ctrl) is held. */
export const beginCreate = (clientX: number, clientY: number, free = false) => {
  const p = placeOnCanvas(canvasPoint(clientX, clientY), free);
  useCreate.setState({ from: p, to: p });
  followDrop(p);
};

export const moveCreate = (
  clientX: number,
  clientY: number,
  free = false,
  keys = NO_KEYS
) => {
  if (useCreate.getState().from) {
    useCreate.setState({
      keys,
      to: placeOnCanvas(canvasPoint(clientX, clientY), free),
    });
  }
};

export const cancelCreate = () =>
  useCreate.setState({ drop: null, from: null, keys: NO_KEYS, to: null });

/** On the canvas a group stands alone, like a frame: it gets the design's background. */
const canvasFill = () => {
  const ds = useDesignSystem.getState().designSystem;
  return tokenOf(ds, "color-background") ? "$color-background" : "#ffffff";
};

const groupNode = (box: ReturnType<typeof boxOf>, drop: Drop): DesignNode => {
  const drawn = box.width >= CLICK_SIZE && box.height >= CLICK_SIZE;
  const size = drawn
    ? { height: Math.round(box.height), width: Math.round(box.width) }
    : DEFAULT_GROUP;
  return {
    ...newElement("group", makeIdGenerator()),
    ...size,
    ...(drop.kind === "canvas" && { fill: canvasFill() }),
  } as DesignNode;
};

/** A colour of the design system's, when it has the token, else the plain one. */
const paintOf = (token: string, plain: string) => {
  const ds = useDesignSystem.getState().designSystem;
  return tokenOf(ds, token) ? `$${token}` : plain;
};

/**
 * A shape drawn with the Shape tool (ADR 0027): filled in a quiet grey, a line stroked in the
 * text's colour; drawn up the other diagonal, a line is a path, as its box cannot say which way.
 */
export const shapeNode = (
  kind: ShapeKind,
  box: ReturnType<typeof boxOf>,
  flipped = false
): DesignNode => {
  const line = kind === "line";
  const drawn = line
    ? box.width + box.height >= CLICK_SIZE
    : box.width >= CLICK_SIZE && box.height >= CLICK_SIZE;
  const size = drawn
    ? { height: Math.round(box.height), width: Math.round(box.width) }
    : { ...DEFAULT_SHAPE, ...(line && { height: 0 }) };
  const id = makeIdGenerator()(idPrefix("vector"));
  const name = SHAPE_LABELS[kind];
  if (line) {
    return {
      ...size,
      fill: "none",
      id,
      name,
      ...(flipped
        ? { paths: [{ d: `M0 ${size.height}L${size.width} 0` }] }
        : { shape: { kind } }),
      stroke: paintOf("color-foreground", "#000000"),
      strokeWidth: 1,
      type: "vector",
    };
  }
  return {
    ...size,
    fill: paintOf("color-muted", "#d9d9d9"),
    id,
    name,
    shape: { kind },
    type: "vector",
  };
};

const EDIT_TRIES = 30;
const EDIT_INTERVAL_MS = 100;

/** Whether the frame's preview is up and has the node on screen. */
const isDrawn = (frame: EditorFrame, nodeId: string) =>
  frame.ready && nodeId in frame.measure([nodeId]);

/**
 * Starts editing a new text once its frame has drawn it. A text placed on the canvas gets a frame
 * of its own, which has to load first.
 */
const editWhenDrawn = async (nodeId: string) => {
  for (let i = 0; i < EDIT_TRIES; i += 1) {
    const { selection } = useEditor.getState();
    // Selected something else meanwhile: that is where the user went.
    if (selection?.nodeId !== nodeId) {
      return;
    }
    const frame = frameOf(selection.frame);
    if (isDrawn(frame, nodeId)) {
      frame.editText(nodeId);
      return;
    }
    // biome-ignore lint/performance/noAwaitInLoops: each try waits for the preview to catch up.
    await new Promise((resolve) => setTimeout(resolve, EDIT_INTERVAL_MS));
  }
};

const nodeOf = (
  tool: CreateTool,
  from: Point,
  to: Point,
  keys: CreateStore["keys"],
  drop: Drop
) => {
  const box = boxOf(from, to, keys);
  switch (tool) {
    case "group":
      return groupNode(box, drop);
    case "shape":
      return shapeNode(useShapeKind.getState().kind, box, risesRight(from, to));
    default:
      return newElement("paragraph", makeIdGenerator());
  }
};

/** The press is over: makes the group, the shape or the text where it was. */
export const endCreate = async (tool: CreateTool) => {
  const { from, keys, to } = useCreate.getState();
  cancelCreate();
  if (!(from && to)) {
    return;
  }
  const box = boxOf(from, to, keys);
  const drop = placementAt(box.x, box.y) ?? { kind: "canvas" };
  const node = nodeOf(tool, from, to, keys, drop);
  useEditor.getState().setMode("select");
  const [id] = await insertNodesAt(placeOfDrop(drop, { x: box.x, y: box.y }), [
    node,
  ]);
  if (id && tool === "text") {
    await editWhenDrawn(id);
  }
};
