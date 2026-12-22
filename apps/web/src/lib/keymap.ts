/**
 * The editor's key handler, made from the command list's bindings: a key pressed is matched
 * against the chords of the scopes it reaches, and the command it is runs by its own `run`, the
 * one the palette calls. The window has one listener that runs them, for `always`, `editor` and
 * `canvas`; what has the focus and keys of its own (a row of the Layers panel, a canvas in the
 * list) hosts its scope with `scopeKeyDown`, whose keys go first and stop there. A key a command
 * declines (⌘D with nothing selected) is left to the browser.
 */
import { type KeyboardEvent as ReactKeyboardEvent, useEffect } from "react";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { surfaceNow } from "../state/surface.ts";
import {
  chordsNow,
  commandList,
  type FocusScope,
  type FocusTargets,
  focusBindings,
  type WindowScope,
} from "./commands.ts";
import {
  chordText,
  isMac,
  isTyping,
  type KeyPress,
  type Keys,
  matchesChord,
  overlayOpen,
  parseChord,
} from "./keys.ts";
import { useClipboardEvents } from "./shortcuts.ts";

interface Chorded {
  also?: readonly Keys[];
  id?: string;
  keys?: readonly Keys[];
  scope?: string;
}

/** Every chord of a binding now, shown or not, the person's own, as this platform presses them. */
const chordsOf = (binding: Chorded, mac = isMac) =>
  chordsNow(binding).map((k) => parseChord(chordText(k, mac)));

/** The scope a window's binding works in: the editor's when it says none. */
export const scopeOf = (binding: Chorded) => binding.scope ?? "editor";

/** The binding a key pressed is, among those of the scopes it reaches. */
export const bindingFor = <B extends Chorded>(
  e: KeyPress,
  bindings: readonly B[],
  scopes: readonly string[],
  mac = isMac
): B | undefined =>
  bindings.find(
    (b) =>
      scopes.includes(scopeOf(b)) &&
      chordsOf(b, mac).some((c) => matchesChord(c, e))
  );

/**
 * Whether the key now down was pressed while a dialog, a menu or a list was open. The key may close
 * it, which is then gone before the window's turn, and at each repeat of the key held: an Escape
 * that closed a list is not also a step back.
 */
let pressedInOverlay = false;

const onKeyArrives = (e: KeyboardEvent) => {
  if (!e.repeat) {
    pressedInOverlay = overlayOpen();
  }
};

/**
 * The window's scopes a key reaches now: none while a dialog, a menu or the settings are open
 * (a dialog over the editor: nothing under it is to be acted on); in a text
 * field, only what nothing is typed with; else the editor's, and the canvas's on the canvas.
 */
const windowScopes = (e: Event): readonly WindowScope[] => {
  if (pressedInOverlay || overlayOpen() || useProject.getState().settingsOpen) {
    return [];
  }
  if (isTyping(e)) {
    return ["always"];
  }
  return useEditor.getState().workspace === "presentation"
    ? ["always", "editor"]
    : ["always", "editor", "canvas"];
};

/** What Enter presses while it has the focus. */
const PRESSED_BY_ENTER = "a[href], button, summary, [role=button], [role=tab]";

/**
 * What the keyboard brought the focus to, until the pointer is pressed anywhere. It is read as the
 * focus arrives: at the next key a browser shows the focus of a button clicked with the pointer too.
 */
let reached: EventTarget | null = null;

const onFocusIn = ({ target }: FocusEvent) => {
  reached =
    target instanceof HTMLElement && target.matches(":focus-visible")
      ? target
      : null;
};

const onPointerDown = () => {
  reached = null;
};

/**
 * Enter on a control the keyboard reached, which it presses. After a click Enter is the canvas's,
 * as where a tool or a variation clicked is finished with it.
 */
const pressesControl = (e: KeyboardEvent) =>
  e.key === "Enter" &&
  e.target instanceof HTMLElement &&
  e.target === reached &&
  e.target.matches(PRESSED_BY_ENTER);

/** A row that is only walked with the keys: every other one it prevents is passed on, not taken. */
const WALKED_ROW = "[data-walk-only] [role=treeitem]";

/**
 * A key the control with the focus took: an arrow among a segmented control's options, a letter
 * typed on a closed select. Enter and Escape are weighed by what has the focus and what is open.
 */
const takenByControl = (e: KeyboardEvent) =>
  e.defaultPrevented &&
  e.key !== "Enter" &&
  e.key !== "Escape" &&
  !(e.target instanceof Element && e.target.matches(WALKED_ROW));

/** Runs the command a key pressed in the window is; true when it ran, the key's default then prevented. */
export const pressWindowKey = (e: KeyboardEvent): boolean => {
  if (pressesControl(e) || takenByControl(e)) {
    return false;
  }
  const binding = bindingFor(e, commandList(), windowScopes(e));
  // A clipboard chord is left to the browser, whose clipboard event the editor takes; a key of
  // what the main area does not offer (the grid on a board view) is the browser's too.
  if (
    !(binding?.run && surfaceNow().offers(binding.id)) ||
    binding.run(e.key) === false
  ) {
    return false;
  }
  e.preventDefault();
  return true;
};

/**
 * The keydown handler of what hosts a focus scope: `targetOf` says what the key was pressed on,
 * or null when it is nothing of the scope's (a field inside it). A key of the scope goes no
 * further: the window's keys are not told of it.
 */
export const scopeKeyDown =
  <S extends FocusScope>(
    scope: S,
    targetOf: (e: ReactKeyboardEvent) => FocusTargets[S] | null
  ) =>
  (e: ReactKeyboardEvent) => {
    const target = targetOf(e);
    if (target === null) {
      return;
    }
    const binding = bindingFor(e.nativeEvent, focusBindings[scope], [scope]);
    if (binding && binding.run(target) !== false) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

/** The window's keys, and the clipboard's events its copy, cut and paste chords become. */
export const useKeymap = () => {
  useClipboardEvents();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      pressWindowKey(e);
    };
    window.addEventListener("keydown", onKeyArrives, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyArrives, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("focusin", onFocusIn, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, []);
};
