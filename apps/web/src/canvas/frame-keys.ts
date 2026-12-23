/**
 * The arrow keys on the canvas (ADR 0024). They move what is selected as a whole there: a page's
 * frame, a node beside the pages, or the frames picked together; and size what a focused corner's
 * handle is of. A key held is one undo step: what it moves is drawn as it goes and saved once it is
 * let go, as the pointer's gestures save it (`frame-gesture.ts`), and each tap is a step of its own.
 * Any other key finds it saved, a press and the window left too; Escape puts it back, and does
 * nothing else.
 *
 * A corner's keys are ui-sdk's, which work out the box, keep it over its least size and say the
 * size. Its keys for a move ask for ⌥, which measures here, so those are ours.
 */
import { createResize, type Store } from "@ui-sdk/core";
import type { Box } from "@ultrapaint/contracts/canvas-layout";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { framesPickedNow, useCanvasPicks } from "../state/canvas-picks.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf } from "../state/frame-ref.ts";
import { useHeldSizes } from "../state/node-sizing.ts";
import { allFrames, onPageCanvas } from "../state/surface.ts";
import { useVariations } from "../state/variations.ts";
import { roundEdges } from "./boxes.ts";
import type { Corner } from "./frame.tsx";
import {
  type Carried,
  type CarriedBox,
  carryElement,
  carryFrame,
  carryFrames,
  carryNode,
  ELEMENT_LEAST,
  NODE_LEAST,
  PAGE_LEAST,
  roundBox,
  sizingPicks,
} from "./frame-gesture.ts";
import { isFrameLocked } from "./hit-test.ts";
import { isFollowing } from "./pointer-gesture.ts";
import { nameOf, nameOfFrames, sayMoved, sayPutBack } from "./say-box.ts";
import { type Least, leastSides } from "./snap.ts";

/** The way each arrow goes. */
export const ARROWS: Readonly<Record<string, { x: number; y: number }>> = {
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
};

/** What an arrow moves by, in the canvas's pixels, and with Shift. */
const STEP = 1;
const STEP_LARGE = 10;

/** What the arrows carry while one is down. */
interface Keyed {
  readonly carried: Carried;
  /** The arrows down now: it is let go with the last of them. */
  readonly down: Set<string>;
  /** What it is, and how: another selection or another corner is another step. */
  readonly id: string;
  /** Whether it is elsewhere than where it began. */
  moved: boolean;
  /** How far from where it began a move has it. */
  way: { readonly x: number; readonly y: number };
}

let keyed: Keyed | null = null;

const stopListening = () => {
  window.removeEventListener("keydown", onKeyDown, true);
  window.removeEventListener("keyup", onKeyUp, true);
  window.removeEventListener("pointerdown", letGo, true);
  window.removeEventListener("blur", letGo);
};

/** Saves what the arrows moved, one undo step; back where it began, there is nothing to save. */
const letGo = () => {
  if (keyed) {
    const { carried, moved } = keyed;
    keyed = null;
    stopListening();
    if (moved) {
      carried.save();
    } else {
      carried.cancel();
    }
  }
};

/** The Escape that put it back, still held: its repeats are for what its press was. */
const onEscapeHeld = (e: KeyboardEvent) => {
  if (e.key === "Escape" && e.repeat) {
    e.preventDefault();
    e.stopPropagation();
  } else {
    window.removeEventListener("keydown", onEscapeHeld, true);
  }
};

const onKeyDown = (e: KeyboardEvent) => {
  if (e.key in ARROWS || e.key === "Shift" || !keyed) {
    return;
  }
  if (e.key !== "Escape") {
    letGo();
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  const { carried } = keyed;
  keyed = null;
  stopListening();
  window.addEventListener("keydown", onEscapeHeld, true);
  carried.cancel();
  sayPutBack();
};

const onKeyUp = (e: KeyboardEvent) => {
  if (keyed?.down.delete(e.key) && keyed.down.size === 0) {
    letGo();
  }
};

/** Goes on with what the arrows down carry, now with `key` too, or picks up what `carry` gives. */
const pickUp = <C extends Carried>(
  key: string,
  id: string,
  carry: () => C
): Keyed & { readonly carried: C } => {
  if (keyed?.id !== id) {
    letGo();
    keyed = {
      carried: carry(),
      down: new Set(),
      id,
      moved: false,
      way: { x: 0, y: 0 },
    };
    // Heard as they begin their way: whatever a key does, it does to what is already saved.
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("pointerdown", letGo, true);
    window.addEventListener("blur", letGo);
  }
  keyed?.down.add(key);
  // The same id is the same thing, carried the same way.
  return keyed as Keyed & { readonly carried: C };
};

/**
 * The frames an arrow moves, by id: those picked together, or the one selected as a whole, in the
 * view of the page it was selected in; none while what is selected is inside a frame.
 */
const wholeFrames = (): readonly string[] => {
  const { selection } = useEditor.getState();
  const picked = framesPickedNow();
  if (useCanvasPicks.getState().drawing || picked.length === 0) {
    return [];
  }
  return picked.length === 1 && selection ? [selection.frame] : picked;
};

/** Pages and nodes together, or one view of a page, which is moved as its page's frame is. */
const carryWhole = (frames: readonly string[]) => {
  const [only] = frames;
  const start =
    frames.length === 1 && only !== undefined
      ? useEditor.getState().frames[only]
      : undefined;
  if (!(start && only !== undefined)) {
    return carryFrames(frames);
  }
  const carried = carryFrame(only, start);
  return {
    ...carried,
    ids: [only],
    show: (dx: number, dy: number) =>
      carried.show({ x: start.x + dx, y: start.y + dy }),
  };
};

/**
 * Moves what is selected as a whole on the page canvas by an arrow, one pixel or, with Shift
 * (`far`), ten: wherever the grid is, as nothing is aimed. False when nothing is, and the arrow is
 * the tree's or the canvas's. A page being tried out takes the arrows itself, and the thing whose
 * variations are open stays under them.
 */
export const moveByKey = (key: string, far = false): boolean => {
  const to = ARROWS[key];
  const frames = to && onPageCanvas() ? wholeFrames() : [];
  if (
    !to ||
    frames.length === 0 ||
    useEditor.getState().mode === "interact" ||
    useVariations.getState().open !== null
  ) {
    return false;
  }
  // A gesture that follows the pointer has them.
  if (isFollowing()) {
    return true;
  }
  const moving = pickUp(key, `move ${frames.join(" ")}`, () =>
    carryWhole(frames)
  );
  const { carried } = moving;
  if (carried.ids.length > 0) {
    const step = far ? STEP_LARGE : STEP;
    const x = moving.way.x + to.x * step;
    const y = moving.way.y + to.y * step;
    moving.way = { x, y };
    moving.moved = x !== 0 || y !== 0;
    carried.show(x, y);
    sayMoved(carried.ids);
  }
  return true;
};

/**
 * What a corner's handle sizes: a frame, an element drawn at `rect` in it, or the frames picked
 * together as one box.
 */
export type Sized =
  | {
      readonly frame: string;
      readonly node?: { readonly id: string; readonly rect: Box };
    }
  | { readonly picks: readonly string[] };

/** What a corner's handle sizes, as the keys size it. */
interface Sizing {
  readonly box: Box;
  readonly carry: () => CarriedBox;
  readonly least: Least;
  /** What it is called as its size is said. */
  readonly name: string;
}

/** Its box now, the least it is sized to, and what carries it; null when it cannot be sized. */
const sizingOf = (sized: Sized): Sizing | null => {
  if ("picks" in sized) {
    const picks = sizingPicks(sized.picks);
    return picks && { ...picks, name: nameOfFrames(picks.ids) };
  }
  const { frame, node } = sized;
  const name = nameOf(frame, node?.id);
  if (node) {
    // One let go of a moment ago is drawn, and measured, once the frame has drawn it.
    const held = useHeldSizes.getState().byFrame[frame];
    const { height, width } =
      held?.nodeId === node.id
        ? { ...node.rect, ...definedSize(held) }
        : node.rect;
    return {
      box: roundBox({ ...node.rect, height, width }),
      carry: () => carryElement(frame, node.id),
      least: ELEMENT_LEAST,
      name,
    };
  }
  const ref = frameRefOf(frame);
  if (ref.kind === "node") {
    const box = allFrames()[frame];
    return box && !isFrameLocked(frame)
      ? {
          box: roundEdges(box),
          carry: () => carryNode(frame, ref.node),
          least: NODE_LEAST,
          name,
        }
      : null;
  }
  const start = useEditor.getState().frames[frame];
  if (!start) {
    return null;
  }
  const { height, width, x, y } = start;
  return {
    box: roundEdges({ height, width, x, y }),
    carry: () => {
      const carried = carryFrame(frame, start);
      return {
        ...carried,
        show: (box) => carried.show({ ...box, preset: "custom" }),
      };
    },
    least: PAGE_LEAST,
    name,
  };
};

const definedSize = ({
  height,
  width,
}: {
  readonly height?: number | undefined;
  readonly width?: number | undefined;
}) => ({
  ...(height !== undefined && { height }),
  ...(width !== undefined && { width }),
});

/** The one box ui-sdk is asked about, by what sizes it, where it began, and the arrow pressed. */
let asked:
  | (Sizing & {
      readonly id: string;
      readonly key: string;
      readonly start: Box;
    })
  | null = null;

interface State {
  readonly boxes: Record<string, Box>;
  readonly draft: null;
}

const corners = createResize<State>(
  {
    onDestroy: () => undefined,
    // Its keys read the boxes and nothing else; its drags, which write a draft, are not used.
    store: {
      get: (): State => ({
        boxes: asked ? { [asked.id]: asked.box } : {},
        draft: null,
      }),
    } as unknown as Store<State>,
  },
  {
    boxes: (s) => s.boxes,
    draft: "draft",
    label: () => asked?.name,
    largeStep: () => STEP_LARGE,
    min: () => leastSides(asked?.least ?? ELEMENT_LEAST),
    set: (next) => {
      const box = asked && next[asked.id];
      if (!(asked && box)) {
        return false;
      }
      const { carry, id, key, start } = asked;
      const sizing = pickUp(key, id, carry);
      asked = { ...asked, box };
      sizing.carried.show(box);
      sizing.moved = box.width !== start.width || box.height !== start.height;
      return true;
    },
    step: () => STEP,
  }
);

/**
 * An arrow pressed on a focused corner's handle takes the corner that way, one pixel or ten with
 * Shift, the opposite corner staying where it is. It goes no further: any other key is the
 * canvas's.
 */
export const sizeByKey = (
  e: Pick<ReactKeyboardEvent, "key" | "nativeEvent" | "preventDefault">,
  corner: Corner,
  sized: Sized
) => {
  if (!(e.key in ARROWS)) {
    return;
  }
  const what =
    "picks" in sized ? sized.picks : [sized.frame, sized.node?.id ?? ""];
  const id = `size ${corner} ${what.join(" ")}`;
  if (keyed?.id !== id) {
    letGo();
    const now = isFollowing() ? null : sizingOf(sized);
    if (!now) {
      e.preventDefault();
      return;
    }
    asked = { ...now, id, key: e.key, start: now.box };
  }
  asked = asked && { ...asked, key: e.key };
  corners.keydown(e.nativeEvent, id, corner);
};
