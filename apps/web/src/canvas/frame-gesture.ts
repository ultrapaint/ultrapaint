/**
 * Frame gestures: moving and sizing a page's frame, sizing a node on the canvas or an element
 * inside a page (`beginNodeResize`), and dragging a stack's gap or padding (`beginSpacingDrag`),
 * from the press on the frame's name, a corner or a spacing band to the release. The gesture follows the pointer as every
 * gesture on the canvas does (`pointer-gesture.ts`, ADR 0024), snaps to the grid or the frames
 * around it, and is saved once when it is let go: a page's frame rounded to the pixel
 * (`setFrame`), a node in one "Resize" edit. A cancelled pointer or Escape puts it back as it was,
 * and saves nothing. A node on the canvas moved by its name is a drag (`drag.ts`, which knows
 * where it lands), followed the same way. The frames selected as wholes (those picked together, or
 * a page) are moved as well by a press inside one that travels (`movesFrames`, ADR 0024), and those
 * picked together sized by a corner of the box around them (`beginPicksResize`). What a
 * gesture moves or sizes is **carried** (`carryFrame` and its siblings), as the arrow keys carry it
 * (`frame-keys.ts`).
 */

import type { JsonValue } from "@ultrapaint/contracts/base";
import type { Box } from "@ultrapaint/contracts/canvas-layout";
import type { DesignNode, Padding } from "@ultrapaint/contracts/document";
import type { FrameLayout } from "@ultrapaint/contracts/pages";
import { create } from "zustand";
import { isMac } from "../lib/keys.ts";
import {
  setField,
  updateNodes,
  updateNodesWith,
  updatesOfNodes,
} from "../lib/node-actions.ts";
import { TOKEN_FIELDS } from "../lib/node-fields.ts";
import { ACROSS, type Side, withSides } from "../lib/sides.ts";
import { snapsToGrid } from "../state/canvas-grid.ts";
import {
  isPicked,
  pickedFrameOf,
  picksWith,
  settledPicks,
  togglePick,
  useCanvasPicks,
} from "../state/canvas-picks.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf } from "../state/frame-ref.ts";
import {
  type HeldSize,
  holdSize,
  holdSizeUntil,
  isSaving,
  useHeldSizes,
} from "../state/node-sizing.ts";
import {
  doneDrawingFrames,
  drawingFrames,
  hold,
  holdAgain,
  holdUntil,
  placedAs,
  placePicked,
  setFrame,
  setFrames,
  showFrame,
} from "../state/page-layout.ts";
import { select, selectedPageNow, selectPage } from "../state/selection.ts";
import { allFrames } from "../state/surface.ts";
import {
  leastAround,
  roundEdges,
  sameBox,
  scaledInto,
  unionOf,
} from "./boxes.ts";
import { cancelCreate, useCreate } from "./create-tool.ts";
import { beginDrag, cancelDrag, endDrag, moveDrag, useDrag } from "./drag.ts";
import type { Corner } from "./frame.tsx";
import { isFrameLocked } from "./hit-test.ts";
import {
  followPointer,
  type Gesture,
  putBackGesture,
} from "./pointer-gesture.ts";
import { sayFramesSized, sayMoved, saySized } from "./say-box.ts";
import {
  holdsFree,
  type Least,
  leastSides,
  type Snapped,
  snapBox,
  snapBoxToEdges,
  snapPoint,
  snapToEdges,
} from "./snap.ts";
import { clearSnapGuides, showSnapGuides } from "./snap-guides.ts";
import {
  type Band,
  snapSpacing,
  spacingLabel,
  spacingTargets,
} from "./spacing-bands.ts";

/** Where the pointer is and the keys held with it, as a pointer event says. */
interface PointerAt {
  altKey: boolean;
  clientX: number;
  clientY: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/** A press on a frame's name or corner, as its chrome hands it on. */
export interface Press extends PointerAt {
  button: number;
  currentTarget: EventTarget;
  pointerId: number;
  preventDefault: () => void;
  stopPropagation: () => void;
}

/**
 * Puts back whatever the pointer is doing on the canvas: the gesture it follows (a frame moved or
 * sized, a marquee, a drag, a group being drawn, `pointer-gesture.ts`), or a component from the
 * Library dragged over it. Whether there was one: Escape stops there when there was.
 */
export const cancelGesture = (): boolean => {
  const followed = putBackGesture();
  const dragged = useDrag.getState().dragged !== null;
  const creating = useCreate.getState().from !== null;
  if (dragged) {
    cancelDrag();
  }
  if (creating) {
    cancelCreate();
  }
  return followed || dragged || creating;
};

/** Drags a node on the canvas by its name: put back, it stays where it was. */
export const followLooseDrag = (
  node: { frame: string; nodeId: string; origin: { x: number; y: number } },
  e: PointerAt & { readonly pointerId: number }
) => {
  followPointer(e, {
    cancel: cancelDrag,
    move: (ev) => moveDrag(ev.clientX, ev.clientY, ev.altKey, holdsFree(ev)),
    up: () => {
      const { copy, drop } = useDrag.getState();
      endDrag();
      // Held where it was let go: said when that is on the canvas, not in a frame, and elsewhere.
      const at = useEditor.getState().held[node.frame];
      const { x, y } = node.origin;
      if (at && !(copy || drop) && (at.x !== x || at.y !== y)) {
        sayMoved([node.frame]);
      }
    },
  });
  beginDrag(
    { ...node, kind: "loose" },
    e.clientX,
    e.clientY,
    e.altKey,
    holdsFree(e)
  );
};

/** Where a press was in the window, which a gesture measures the pointer's way from. */
type PressedAt = Pick<PointerAt, "clientX" | "clientY">;

/** The way the pointer has moved since the press, in the canvas's units. */
const movedBy = (from: PressedAt, to: PressedAt) => {
  const { zoom } = useEditor.getState().view;
  return {
    dx: (to.clientX - from.clientX) / zoom,
    dy: (to.clientY - from.clientY) / zoom,
  };
};

/** How near an edge of another frame lines up with it, in pixels of the screen. */
const SNAP_PX = 8;

/** The least a side is sized to: a page's frame, a node on the canvas, an element of a page. */
export const PAGE_LEAST = 120;
export const NODE_LEAST = 8;
export const ELEMENT_LEAST = 1;

export const roundBox = (b: Box): Box => ({
  height: Math.round(b.height),
  width: Math.round(b.width),
  x: Math.round(b.x),
  y: Math.round(b.y),
});

/**
 * Something of the canvas on its way elsewhere, by the pointer (this module) or by the arrow keys
 * (`frame-keys.ts`): drawn there and saved nowhere, until it is let go, one undo step, or put back.
 */
export interface Carried {
  /** Draws it as it was, and saves nothing. */
  readonly cancel: () => void;
  /** Saves it where it is drawn; nothing when it was never drawn elsewhere. */
  readonly save: () => void;
}

/** What is carried box by box: a page's frame, a node on the canvas or an element of a page. */
export interface CarriedBox extends Carried {
  readonly show: (box: Box) => void;
}

/**
 * Draws a page's frame (or a view's) at `frame`, its place and its size alone: its views and its
 * theme are no gesture's, and stay as a layout pushed meanwhile has them. One deleted since the
 * press is not brought back.
 */
const redraw = (pageId: string, frame: FrameLayout) => {
  const { [pageId]: drawn } = useEditor.getState().frames;
  if (drawn) {
    showFrame(pageId, placedAs(drawn, frame));
  }
};

/** Ends the drawing of pages, each shown as a layout pushed meanwhile has it. */
const showPushed = () => {
  for (const [page, frame] of doneDrawingFrames()) {
    if (useEditor.getState().frames[page]) {
      showFrame(page, frame);
    }
  }
};

/**
 * A page's frame (or a view's) moved or sized. Carried from now: its frame is the one a layout
 * pushed meanwhile does not move.
 */
export const carryFrame = (pageId: string, start: FrameLayout) => {
  let moved = false;
  drawingFrames([pageId]);
  return {
    // Shown where it was, as saved, or as a layout pushed meanwhile has it; nothing is sent.
    cancel: () => {
      redraw(pageId, start);
      showPushed();
    },
    // Saved as drawn, the save winning over a layout pushed meanwhile; not moved, shown as
    // that layout has it.
    save: () => {
      const f = useEditor.getState().frames[pageId];
      if (moved && f) {
        doneDrawingFrames();
        setFrame(pageId, { ...f, ...roundEdges(f) });
      } else {
        showPushed();
      }
    },
    show: (frame: Partial<FrameLayout>) => {
      moved = true;
      redraw(pageId, { ...start, ...frame });
    },
  };
};

/**
 * Moves or sizes a page's frame (or a view's): drawn as it goes, saved once when let go. Moved, the
 * lines it snaps to are shown as it goes, and taken away when it is let go or put back.
 */
const frameGesture = (
  pageId: string,
  kind: "move" | "resize",
  corner: Corner,
  start: FrameLayout,
  from: PressedAt
): Gesture => {
  const carried = carryFrame(pageId, start);
  let moved = false;
  return {
    cancel: () => {
      clearSnapGuides();
      carried.cancel();
    },
    move: (e) => {
      const { dx, dy } = movedBy(from, e);
      // With the grid on, what is moved or resized snaps to it unless ⌘/Ctrl is held.
      const onGrid = snapsToGrid(holdsFree(e));
      moved = true;
      if (kind === "move") {
        const to = { ...start, x: start.x + dx, y: start.y + dy };
        const placed = placeFrame(to, pageId, onGrid, e);
        carried.show(placed.frame);
        showSnapGuides(placed.guides);
        return;
      }
      const resized = resizeFrom(start, corner, dx, dy, PAGE_LEAST, e.shiftKey);
      carried.show({
        ...(onGrid
          ? snapBox(resized, start, corner, PAGE_LEAST, e.shiftKey)
          : resized),
        preset: "custom",
      });
    },
    up: () => {
      clearSnapGuides();
      carried.save();
      const f = useEditor.getState().frames[pageId];
      if (moved && f) {
        if (kind === "move") {
          sayMoved([pageId]);
        } else {
          saySized(f, pageId);
        }
      }
    },
  };
};

/** Whether the last press on a picked frame's name moved them: its click then picks nothing. */
let movedPicks = false;

/** Whether the last press on a frame's name added it to the frames picked or took it out. */
let toggledPick = false;

/**
 * Whether the press before this click on a frame's name settled what is picked (the frames picked
 * moved together, or one added or taken out with Shift or ⌘/Ctrl): its click then picks nothing,
 * whatever keys are held by then. Asked once, by that click; the next press forgets it, when the
 * pointer was let go elsewhere and no click came.
 */
export const pickedFramesMoved = () => {
  const was = movedPicks || toggledPick;
  movedPicks = false;
  toggledPick = false;
  return was;
};

/**
 * Whether a click on a frame's name selects the frame: not the click after a press that settled
 * what is picked (`pickedFramesMoved`), whose flag it takes; always one that no press made, from
 * the keyboard (`detail` 0) or the right-click's (none).
 */
export const nameClickSelects = (detail: number | undefined): boolean => {
  const settled = pickedFramesMoved();
  return !settled || detail === undefined || detail === 0;
};

/** Which of the frames picked are moved or sized: a locked node stays as it is. */
export const unlockedPicks = (picked: readonly string[]) =>
  picked.filter((id) => {
    const { kind } = frameRefOf(id);
    return kind === "page" || (kind === "node" && !isFrameLocked(id));
  });

/** What pages and nodes carried together are given: a place alone, or a place and a size. */
const CARRIED_AS = {
  Move: {
    nodeFields: ({ x, y }: Box) => ({ x, y }),
    page: {},
  },
  Resize: {
    nodeFields: ({ height, width, x, y }: Box) => ({ height, width, x, y }),
    page: { preset: "custom" as const },
  },
};

/**
 * Pages and nodes on the canvas carried together, each drawn where `show` puts its box, and saved
 * as one step, whatever is among them; the nodes held where they go until their document has them.
 * A locked node stays as it is; `ids` are those that are carried. A layout pushed meanwhile moves
 * none of the pages.
 */
const carryPicked = (
  picked: readonly string[],
  kind: keyof typeof CARRIED_AS
) => {
  const s = useEditor.getState();
  const boxes = allFrames();
  const as = CARRIED_AS[kind];
  const unlocked = unlockedPicks(picked);
  const pages = unlocked.flatMap((id) => {
    const frame = s.frames[id];
    return frameRefOf(id).kind === "page" && frame ? [{ box: frame, id }] : [];
  });
  const nodes = unlocked.flatMap((id) => {
    const ref = frameRefOf(id);
    const box = boxes[id];
    return ref.kind === "node" && box
      ? [{ before: s.held[id] ?? null, box, id, nodeId: ref.node }]
      : [];
  });
  drawingFrames(pages.map(({ id }) => id));
  let placeOf: ((box: Box) => Box) | null = null;
  return {
    cancel: () => {
      for (const page of pages) {
        redraw(page.id, page.box);
      }
      showPushed();
      for (const node of nodes) {
        holdAgain(node.id, node.before);
      }
    },
    ids: [...pages, ...nodes].map(({ id }) => id),
    save: () => {
      const place = placeOf;
      if (!place) {
        showPushed();
        return;
      }
      doneDrawingFrames();
      const { frames } = useEditor.getState();
      const placed = pages.flatMap((page) => {
        const f = frames[page.id];
        return f ? [[page.id, { ...f, ...roundBox(f) }] as const] : [];
      });
      if (nodes.length === 0) {
        setFrames(placed);
        return;
      }
      // One save for them all, so undo takes them back together.
      const given = new Map(
        nodes.map((node) => [
          node.nodeId,
          as.nodeFields(roundBox(place(node.box))),
        ])
      );
      const targets = nodes.map(({ id, nodeId }) => ({ frame: id, nodeId }));
      const setOf = (node: DesignNode) => given.get(node.id) ?? {};
      const saving =
        pages.length > 0
          ? placePicked(placed, updatesOfNodes(targets, setOf), kind)
          : updateNodesWith(targets, setOf, kind);
      for (const { before, id, nodeId } of nodes) {
        holdUntil<unknown>(
          id,
          { ...before, ...given.get(nodeId) },
          () => saving
        );
      }
    },
    show: (place: (box: Box) => Box) => {
      placeOf = place;
      for (const { box, id } of pages) {
        redraw(id, { ...box, ...place(box), ...as.page });
      }
      // A node moved keeps the size it is drawn at: only what the gesture changes is held.
      for (const { before, box, id } of nodes) {
        hold(id, { ...before, ...as.nodeFields(place(box)) });
      }
    },
  };
};

/** Pages and nodes on the canvas moved together; `ids` are those that move. */
export const carryFrames = (picked: readonly string[]) => {
  const { cancel, ids, save, show } = carryPicked(picked, "Move");
  let moved = false;
  return {
    cancel,
    ids,
    // Back where they began, there is nothing to save.
    save: () => (moved ? save() : cancel()),
    /** Draws them this far from where they were. */
    show: (dx: number, dy: number) => {
      moved = dx !== 0 || dy !== 0;
      show((box) => ({ ...box, x: box.x + dx, y: box.y + dy }));
    },
  };
};

/** The frames picked together as one box to size. */
export interface SizingPicks {
  readonly box: Box;
  readonly carry: () => CarriedBox;
  /** Those that are sized: a locked node is not. */
  readonly ids: readonly string[];
  readonly least: Least;
}

/**
 * The frames picked together as one box to size (ADR 0024): the box around those that are sized,
 * on whole pixels, the least it goes to, and what carries them, each keeping its share of the box.
 * Null when none of them can be sized.
 */
export const sizingPicks = (picked: readonly string[]): SizingPicks | null => {
  const boxes = allFrames();
  const parts = unlockedPicks(picked).flatMap((id) => {
    const box = boxes[id];
    const least = frameRefOf(id).kind === "page" ? PAGE_LEAST : NODE_LEAST;
    return box ? [{ box: roundEdges(box), id, least }] : [];
  });
  const box = unionOf(parts.map((part) => part.box));
  if (!box) {
    return null;
  }
  const ids = parts.map(({ id }) => id);
  return {
    box,
    carry: (): CarriedBox => {
      const carried = carryPicked(picked, "Resize");
      let sized = false;
      useCanvasPicks.setState({ sizing: ids });
      const letGo = (end: () => void) => {
        end();
        useCanvasPicks.setState({ sizing: null });
      };
      return {
        cancel: () => letGo(carried.cancel),
        // Back at the size it began with, there is nothing to save.
        save: () => letGo(sized ? carried.save : carried.cancel),
        show: (to) => {
          sized = !sameBox(to, box);
          // From the edges the box is around, or its opposite edge would go to another pixel.
          carried.show((b) => (sized ? scaledInto(roundEdges(b), box, to) : b));
        },
      };
    },
    ids,
    least: leastAround(box, parts),
  };
};

/** Moves the frames picked together by a press on any one's name or inside it. */
const picksGesture = (ids: readonly string[], from: PressedAt): Gesture => {
  const carried = carryFrames(ids);
  let moved = false;
  movedPicks = false;
  return {
    cancel: carried.cancel,
    move: (e) => {
      const { dx, dy } = movedBy(from, e);
      moved = true;
      carried.show(dx, dy);
    },
    up: () => {
      carried.save();
      if (moved) {
        movedPicks = true;
        sayMoved(carried.ids);
      }
    },
  };
};

/**
 * Where the box around the frames picked goes as its corner is dragged: on the grid when it snaps,
 * otherwise against the edges of the frames around it, unless ⌘/Ctrl is held, with the lines it
 * snapped to. Shift keeps its proportions.
 */
const sizePicks = (
  { box, ids, least }: SizingPicks,
  corner: Corner,
  dx: number,
  dy: number,
  e: PointerAt
) => {
  const resized = resizeFrom(box, corner, dx, dy, least, e.shiftKey);
  const free = holdsFree(e);
  if (snapsToGrid(free)) {
    const onGrid = snapBox(resized, box, corner, least, e.shiftKey);
    return { box: roundEdges(onGrid), guides: [] };
  }
  if (free) {
    return { box: roundEdges(resized), guides: [] };
  }
  // Neither what is sized nor the views that follow it.
  const others = Object.entries(allFrames()).flatMap(([id, frame]) =>
    ids.includes(pickedFrameOf(id)) ? [] : [frame]
  );
  const snapped = snapBoxToEdges(
    resized,
    { corner, from: box, keepRatio: e.shiftKey, least },
    others,
    SNAP_PX / useEditor.getState().view.zoom
  );
  return { box: roundEdges(snapped.box), guides: snapped.guides };
};

/** Sizes the frames picked together by a press on a corner's handle of the box around them. */
export const beginPicksResize = (e: Press, corner: Corner) => {
  if (opensMenuOnMac(e) || !takesElementPress(e)) {
    return;
  }
  const sizing = sizingPicks(settledPicks(useCanvasPicks.getState()));
  if (!sizing) {
    return;
  }
  const carried = sizing.carry();
  let to = sizing.box;
  followPointer(e, {
    cancel: () => {
      clearSnapGuides();
      carried.cancel();
    },
    move: (ev) => {
      const { dx, dy } = movedBy(e, ev);
      const placed = sizePicks(sizing, corner, dx, dy, ev);
      to = placed.box;
      carried.show(to);
      showSnapGuides(placed.guides);
    },
    up: () => {
      clearSnapGuides();
      carried.save();
      if (!sameBox(to, sizing.box)) {
        sayFramesSized(sizing.ids, to);
      }
    },
  });
};

/**
 * What a press inside frame `frameId` moves once it travels (ADR 0024): every frame picked
 * together when it is one of them, or the page selected as a whole (its frame, or this view's),
 * as a press on the frame's name moves them. Null when it moves no frame: what is inside is
 * dragged, or a marquee drawn, as before.
 */
export const movesFrames = (
  frameId: string,
  from: PressedAt
): Gesture | null => {
  const picks = useCanvasPicks.getState().ids;
  if (isPicked(picks, frameId)) {
    return picksGesture(picks, from);
  }
  const frame = useEditor.getState().frames[frameId];
  const pageSelected =
    frameRefOf(frameId).kind !== "node" &&
    selectedPageNow() === pickedFrameOf(frameId);
  return pageSelected && frame
    ? frameGesture(frameId, "move", "se", frame, from)
    : null;
};

/**
 * A node on the canvas sized, which gives it a fixed size: held at the box it is given, so its frame
 * draws it so; kept there once let go until its document has it.
 */
export const carryNode = (frame: string, nodeId: string): CarriedBox => {
  const before = useEditor.getState().held[frame] ?? null;
  let to: Box | null = null;
  return {
    // Drawn as it was held before, its document's size when it was not.
    cancel: () => holdAgain(frame, before),
    save: () => {
      const resized = to;
      if (!resized || useEditor.getState().canvas === null) {
        holdAgain(frame, before);
        return;
      }
      const { height, width, x, y } = resized;
      holdUntil(frame, resized, () =>
        updateNodes([{ frame, nodeId }], { height, width, x, y }, "Resize")
      );
    },
    show: (box) => {
      to = box;
      hold(frame, box);
    },
  };
};

/** Sizes a node on the canvas by a corner of its frame. */
const followNodeResize = (
  frame: string,
  nodeId: string,
  corner: Corner,
  start: Box,
  from: Press
) =>
  followPointer(
    from,
    sizeGesture(frame, carryNode(frame, nodeId), from, (dx, dy, e) => {
      const resized = resizeFrom(start, corner, dx, dy, NODE_LEAST, e.shiftKey);
      return roundEdges(
        snapsToGrid(holdsFree(e))
          ? snapBox(resized, start, corner, NODE_LEAST, e.shiftKey)
          : resized
      );
    })
  );

/** A corner dragged: what it sizes is drawn at `boxOf` the pointer's way, and its size said once. */
const sizeGesture = (
  frame: string,
  carried: CarriedBox,
  from: PressedAt,
  boxOf: (dx: number, dy: number, e: PointerAt) => Box,
  nodeId?: string
): Gesture => {
  let to: Box | null = null;
  return {
    cancel: carried.cancel,
    move: (e) => {
      const { dx, dy } = movedBy(from, e);
      to = roundBox(boxOf(dx, dy, e));
      carried.show(to);
    },
    up: () => {
      carried.save();
      if (to) {
        saySized(to, frame, nodeId);
      }
    },
  };
};

/**
 * Whether a press on the selection's chrome begins its gesture: the main button, unless Space or
 * the Pan tool pans. Taken, it goes no further, a gesture still followed is put back, and the
 * pointer's events go to the canvas until it is let go.
 */
export const takesElementPress = (e: Press): boolean => {
  const s = useEditor.getState();
  if (e.button !== 0 || s.spacePan || s.mode === "pan") {
    return false;
  }
  e.preventDefault();
  e.stopPropagation();
  putBackGesture();
  (e.currentTarget as Element | null)
    ?.closest?.("[data-canvas]")
    ?.setPointerCapture(e.pointerId);
  return true;
};

/**
 * An element inside a page sized, which gives it a fixed width and height at the view's breakpoint:
 * drawn at the size it is given, saved in one "Resize" edit when let go. Put back, it keeps what a
 * size let go of before and still being saved gives it.
 */
export const carryElement = (frame: string, nodeId: string): CarriedBox => {
  const before = useHeldSizes.getState().byFrame[frame];
  let to: Pick<Box, "height" | "width"> | null = null;
  return {
    cancel: () => holdSize(frame, isSaving(before) ? before : null),
    save: () => {
      const resized = to;
      if (resized) {
        holdSizeUntil(frame, { ...resized, nodeId }, () =>
          updateNodes([{ frame, nodeId }], { ...resized }, "Resize")
        );
      }
    },
    show: ({ height, width }) => {
      to = { height, width };
      holdSize(frame, { height, nodeId, width });
    },
  };
};

/** Sizes an element inside a page by a corner of its selection (ADR 0024). */
export const beginNodeResize = (
  e: Press,
  frame: string,
  nodeId: string,
  corner: Corner,
  rect: Box
) => {
  if (!takesElementPress(e)) {
    return;
  }
  followPointer(
    e,
    sizeGesture(
      frame,
      carryElement(frame, nodeId),
      e,
      (dx, dy, ev) =>
        resizeFrom(rect, corner, dx, dy, ELEMENT_LEAST, ev.shiftKey),
      nodeId
    )
  );
};

/** The spacing band being dragged, which the chrome keeps drawn with its value in the pill. */
export const useSpacingDrag = create<{
  dragged: {
    readonly frame: string;
    /** The bands it changes: its own, and the opposite side's with Shift. */
    readonly keys: readonly string[];
    readonly label: string;
  } | null;
}>(() => ({ dragged: null }));

/**
 * Drags a selected stack's gap or a side of its padding by its band (ADR 0024): the length
 * follows the pointer along the band's axis, snapped to the spacing scale's named steps and the
 * design system's named spacings (to the pixel with ⌘/Ctrl held), Shift giving a padding both
 * sides of its axis. Drawn live as the stack held at it, and saved once let go in one edit, as
 * the inspector's Gap and Padding write it, at the view's breakpoint. Put back, it is drawn as its
 * document has it.
 */
export const beginSpacingDrag = (
  e: Press,
  frame: string,
  node: Pick<DesignNode, "id" | "padding">,
  band: Band
) => {
  if (!takesElementPress(e)) {
    return;
  }
  const targets = spacingTargets(useDesignSystem.getState().designSystem);
  // Dragged before the last drag's save has landed, it builds on what that one holds, not on the
  // document: saved after it, a padding would put back the side the last one changed. Put back,
  // what that one holds stays held until its save lands.
  const before = useHeldSizes.getState().byFrame[frame];
  const pending =
    isSaving(before) && before.nodeId === node.id ? before : undefined;
  const padding = (pending?.padding ?? undefined) as Padding | undefined;
  let to: { held: HeldSize; sides: Side[]; value: JsonValue } | null = null;
  const done = () => useSpacingDrag.setState({ dragged: null });
  followPointer(e, {
    cancel: () => {
      done();
      holdSize(frame, isSaving(before) ? before : null);
    },
    move: (ev) => {
      const { dx, dy } = movedBy(e, ev);
      const moved = band.axis === "x" ? dx : dy;
      const snapped = snapSpacing(
        band.px + band.sign * moved,
        targets,
        holdsFree(ev)
      );
      const { side } = band;
      const sides = side ? [side, ...(ev.shiftKey ? [ACROSS[side]] : [])] : [];
      const held: HeldSize =
        band.field === "gap"
          ? { ...pending, gap: snapped.value, nodeId: node.id }
          : {
              ...pending,
              nodeId: node.id,
              padding: withSides(padding ?? node.padding, sides, snapped.value),
            };
      to = { held, sides, value: snapped.value };
      holdSize(frame, held);
      useSpacingDrag.setState({
        dragged: {
          frame,
          keys: side ? sides.map((each) => `padding-${each}`) : [band.key],
          label: spacingLabel(band.field, snapped.px, snapped.name),
        },
      });
    },
    up: () => {
      done();
      const dragged = to;
      if (!dragged) {
        return;
      }
      const target = [{ frame, nodeId: node.id }];
      const { sides, value } = dragged;
      holdSizeUntil(frame, dragged.held, () =>
        band.field === "gap"
          ? setField(TOKEN_FIELDS.gap, value, target)
          : // Each side but those dragged kept as the view draws it.
            updateNodesWith(
              target,
              (n) => ({
                padding: withSides(padding ?? n.padding, sides, value),
              }),
              "Change the padding"
            )
      );
    },
  });
};

/** A press of the main button that a Mac follows with the context menu: Ctrl held. */
const opensMenuOnMac = (e: Press) => isMac && e.ctrlKey;

/**
 * A press on a frame's name (`move`) or corner (`resize`) begins its gesture, and selects the
 * frame. A node on the canvas moved by its name is dragged; a locked one is only selected. A press
 * of the middle button, or with Space held or the Pan tool, is left to the canvas, which pans. A
 * press that opens a context menu, the right button's or Ctrl's on a Mac, begins nothing: the
 * pointer it would hold for the canvas would take the menu's event from the name, and a Ctrl
 * press would pick the frame on its way to the menu.
 */
export const beginFrameGesture = (
  e: Press,
  frameId: string,
  kind: "move" | "resize",
  corner: Corner = "se"
) => {
  const { mode, spacePan } = useEditor.getState();
  if (e.button !== 0 || opensMenuOnMac(e) || spacePan || mode === "pan") {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  // A gesture still followed (its release never came) is put back before anything of this press
  // is read: what this one starts from is where that one was, not where it was drawn meanwhile.
  putBackGesture();
  const s = useEditor.getState();
  // A press starts afresh: what the last one settled is forgotten, its click there or not.
  movedPicks = false;
  toggledPick = false;
  // A name pressed with Shift or ⌘/Ctrl adds its frame to the frames picked, or takes it out.
  if (kind === "move" && e.button === 0 && picksWith(e)) {
    togglePick(frameId);
    toggledPick = true;
    return;
  }
  // The pointer's events go to the canvas while the gesture lasts, not to the frames under it.
  const capture = () =>
    (e.currentTarget as Element | null)
      ?.closest?.("[data-canvas]")
      ?.setPointerCapture(e.pointerId);
  // A picked frame's name moves every frame picked with it.
  const picks = useCanvasPicks.getState().ids;
  if (kind === "move" && isPicked(picks, frameId)) {
    capture();
    followPointer(e, picksGesture(picks, e));
    return;
  }
  const ref = frameRefOf(frameId);
  if (ref.kind === "node") {
    const nodeId = ref.node;
    const box = allFrames()[frameId];
    if (!box) {
      return;
    }
    select({ frame: frameId, nodeId });
    // A locked node is picked up by its name, and stays where it is and the size it is.
    if (isFrameLocked(frameId)) {
      return;
    }
    if (kind === "move") {
      followLooseDrag(
        { frame: frameId, nodeId, origin: { x: box.x, y: box.y } },
        e
      );
      return;
    }
    capture();
    followNodeResize(frameId, nodeId, corner, box, e);
    return;
  }
  const frame = s.frames[frameId];
  if (!frame) {
    return;
  }
  capture();
  followPointer(e, frameGesture(frameId, kind, corner, frame, e));
  selectPage(frameId);
};

/**
 * The box left once `corner` is dragged by (dx, dy): the opposite corner stays where it was, and
 * neither side goes under its least. Keeping the ratio (Shift), the side the pointer moved further
 * decides.
 */
export const resizeFrom = (
  box: Box,
  corner: Corner,
  dx: number,
  dy: number,
  least: Least,
  keepRatio: boolean
): Box => {
  const min = leastSides(least);
  const west = corner.endsWith("w");
  const north = corner.startsWith("n");
  let width = Math.max(min.width, box.width + (west ? -dx : dx));
  let height = Math.max(min.height, box.height + (north ? -dy : dy));
  if (keepRatio) {
    const sx = width / box.width;
    const sy = height / box.height;
    const k = Math.max(
      Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy,
      min.width / box.width,
      min.height / box.height
    );
    width = box.width * k;
    height = box.height * k;
  }
  return {
    height,
    width,
    x: west ? box.x + box.width - width : box.x,
    y: north ? box.y + box.height - height : box.y,
  };
};

/**
 * Where a page frame being moved goes: on the grid when it snaps, otherwise against the edges of
 * the frames around it, unless Shift or ⌘/Ctrl is held; with the lines it snapped to, which only
 * the edges give.
 */
export const placeFrame = (
  f: FrameLayout,
  pageId: string,
  onGrid: boolean,
  e: Pick<PointerAt, "ctrlKey" | "metaKey" | "shiftKey">
): Snapped => {
  if (onGrid) {
    return { frame: { ...f, ...snapPoint(f) }, guides: [] };
  }
  if (e.shiftKey || holdsFree(e)) {
    return { frame: f, guides: [] };
  }
  const s = useEditor.getState();
  const others = Object.entries(s.frames)
    .filter(([id]) => id !== pageId)
    .map(([, o]) => o);
  return snapToEdges(f, others, SNAP_PX / s.view.zoom);
};
