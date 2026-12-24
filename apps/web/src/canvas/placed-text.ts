/**
 * The keyboard of a text just placed (ADR 0024). From the press of the Text tool until the text's
 * frame has drawn it and opens it, there is nothing to type in yet: what is typed meanwhile is held
 * here, runs no shortcut, and becomes the text's words as it opens.
 *
 * The keys are given back when the text opens, and before that when the person goes elsewhere
 * (Escape or Enter, a press anywhere, another selection, tool or canvas, the window left, a field
 * or a dialog that takes them) or when it is not drawn in time. The text then keeps the words typed
 * so far, or its placeholder when there are none.
 */
import type { DocOp } from "@ultrapaint/contracts/document";
import { findNode } from "@ultrapaint/design-document/tree";
import { updateOpsAt } from "../lib/breakpoint-edits.ts";
import { isTyping, overlayOpen, takesKeys } from "../lib/keys.ts";
import { applyEdits, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { type EditorFrame, frameOf } from "./editor-frame.ts";
import { ignoreHeld } from "./held-key.ts";

/** How long a text is waited for, from its release and again from when it is in the document. */
const WAIT_MS = 3000;
const DRAWN_EVERY_MS = 100;

/** The browser's own, never typed: a reload (F5) goes on while a text opens. */
const FUNCTION_KEY = /^F\d+$/;

/** What a key types, one character or a line break; null for a key that types nothing. */
const typedBy = (e: KeyboardEvent): string | null => {
  if (e.key === "Enter") {
    return "\n";
  }
  return [...e.key].length === 1 ? e.key : null;
};

/** Whether something else has taken the keys: a field, a dialog, a menu or the settings. */
const takenElsewhere = () =>
  takesKeys(document.activeElement as HTMLElement | null) ||
  overlayOpen() ||
  useProject.getState().settingsOpen;

/**
 * A key held with Ctrl, Cmd or Alt, which is a shortcut's. AltGr is not one of them: it types
 * (`@`, `€`), though Windows reports it as Ctrl and Alt.
 */
const isChord = (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState("AltGraph");

/** The keys held for a text from its press on. */
export interface HeldKeys {
  /** Gives the keys back. */
  readonly end: () => void;
  /** Once the keys are given back, however that came. */
  readonly ended: Promise<void>;
  readonly isOver: () => boolean;
  /** The text is in the document as `nodeId`: it is waited for while it is selected. */
  readonly landed: (nodeId: string) => void;
  /** The press was let go: it is waited for while the canvas and the tool stay as they are. */
  readonly released: () => void;
  readonly words: () => string;
}

let held: HeldKeys | null = null;

/** Whether a text just placed has the keys: only a chord is a shortcut then, and Space does not pan. */
export const holdsKeys = () => held !== null;

/** Holds the keys for the text being placed, from its press on. */
export const holdKeys = (): HeldKeys => {
  held?.end();
  const typed: string[] = [];
  let over = false;
  let pressed = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unwatch = () => {
    // Nothing is watched until the release.
  };
  let settle = () => {
    // The promise's own, set as it is made.
  };
  const ended = new Promise<void>((resolve) => {
    settle = resolve;
  });

  const end = () => {
    if (over) {
      return;
    }
    over = true;
    held = null;
    clearTimeout(timer);
    unwatch();
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("pointerdown", end, true);
    window.removeEventListener("blur", end);
    settle();
  };

  const hold = (e: KeyboardEvent) => {
    if (e.key === "Backspace") {
      typed.pop();
      return;
    }
    const words = typedBy(e);
    // A key already down at the press, the T that picked the tool, repeats what it was for.
    if (words !== null && !(e.repeat && typed.length === 0)) {
      typed.push(words);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (isTyping(e) || takenElsewhere()) {
      end();
      return;
    }
    // A chord is not a word, and an Escape before the release puts the press back.
    if (isChord(e) || (pressed && e.key === "Escape")) {
      return;
    }
    e.stopImmediatePropagation();
    if (!FUNCTION_KEY.test(e.key)) {
      e.preventDefault();
    }
    if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
      end();
      ignoreHeld(e.key);
    } else {
      hold(e);
    }
  };

  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(end, WAIT_MS);
  };

  window.addEventListener("keydown", onKey, true);
  window.addEventListener("pointerdown", end, true);
  window.addEventListener("blur", end);

  /** Watches the editor for as long as `stays` holds. */
  const watch = (
    stays: (s: ReturnType<typeof useEditor.getState>) => boolean
  ) => {
    unwatch();
    unwatch = useEditor.subscribe((s) => {
      if (!stays(s)) {
        end();
      }
    });
    if (!stays(useEditor.getState())) {
      end();
    }
  };

  const { canvas, workspace } = useEditor.getState();
  const inPlace = (s: ReturnType<typeof useEditor.getState>) =>
    s.mode === "select" && s.canvas === canvas && s.workspace === workspace;

  held = {
    end,
    ended,
    isOver: () => over,
    landed: (nodeId) => {
      if (!over) {
        wait();
        watch((s) => inPlace(s) && s.selection?.nodeId === nodeId);
      }
    },
    released: () => {
      if (!over) {
        pressed = false;
        wait();
        watch(inPlace);
      }
    },
    words: () => typed.join(""),
  };
  return held;
};

/** Whether the frame's preview is up and has the node on screen. */
const isDrawn = (frame: EditorFrame, nodeId: string) =>
  frame.ready && nodeId in frame.measure([nodeId]);

/** A text just placed: its document, the frame that shows it, its id. */
interface PlacedText {
  readonly doc: string;
  readonly frame: string;
  readonly nodeId: string;
}

const nodeOf = ({ doc, nodeId }: PlacedText) =>
  findNode(useDocuments.getState().docs[doc]?.root, nodeId);

/**
 * The words typed for a text that did not open, written where typing them in it would have: at the
 * breakpoint of the view it was placed in (ADR 0011). A document still being read again does not
 * have the text yet, and is sent them all the same.
 */
const writeWords = async (placed: PlacedText, text: string) => {
  const { doc, frame, nodeId } = placed;
  const node = nodeOf(placed);
  const ops: DocOp[] = node
    ? updateOpsAt(node, frame, { text })
    : [{ id: nodeId, op: "update", set: { text } }];
  await applyEdits([{ doc, ops }], "Edit text");
};

/**
 * Opens a text just placed once its frame has drawn it, with the words typed meanwhile in place of
 * its placeholder. A text placed on the canvas gets a frame of its own, which has to load first.
 */
export const openPlacedText = async (keys: HeldKeys, placed: PlacedText) => {
  const { nodeId } = placed;
  // Taken away meanwhile (an undo, an agent): nothing is left to open or to write in.
  let known = nodeOf(placed) !== null;
  let gone = false;
  const unwatch = useDocuments.subscribe(() => {
    const here = nodeOf(placed) !== null;
    gone ||= known && !here;
    known = here;
    if (gone) {
      keys.end();
    }
  });
  keys.landed(nodeId);
  while (!keys.isOver()) {
    const frame = frameOf(placed.frame);
    if (takenElsewhere()) {
      keys.end();
    } else if (isDrawn(frame, nodeId)) {
      keys.end();
      unwatch();
      frame.editText(nodeId, keys.words());
      return;
    }
    // biome-ignore lint/performance/noAwaitInLoops: each look waits for the preview to catch up.
    await Promise.race([
      keys.ended,
      new Promise((resolve) => setTimeout(resolve, DRAWN_EVERY_MS)),
    ]);
  }
  unwatch();
  if (!gone && keys.words() !== "") {
    await writeWords(placed, keys.words());
  }
};
