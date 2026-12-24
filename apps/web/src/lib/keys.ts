/**
 * Keys as the editor writes them and hears them. A chord is written once, in words
 * (`mod+shift+z`, `shift+1`, `?`, `f2`), and the same text is shown the way the platform writes
 * it (`⇧⌘Z` on a Mac, `Ctrl+Shift+Z` elsewhere) and matched against a key pressed.
 *
 * - `mod` is ⌘ on a Mac and Ctrl elsewhere, as it is shown; either is taken for it when pressed,
 *   as the editor always did. `ctrl` is ⌃ itself, `alt` is ⌥, `shift` is ⇧.
 * - A letter is matched by what it types, so a layout's own letters keep their place; with Alt,
 *   which types another character on a Mac, by where it sits too.
 * - A digit is matched by where it sits (`Digit1`): Shift or Alt types another character there
 *   (`⇧1` is `!` on one layout and `1` on another).
 * - A symbol (`?`, `=`, `-`, `'`, `\`, `plus`) is matched by what it types, whatever Shift did to
 *   type it: `?` takes Shift on most layouts. `'` and `\` are matched by where they sit too,
 *   with Shift as written, for a layout that types something else there.
 * - Named keys: `enter`, `escape`, `backspace`, `delete`, `space`, `tab`, `home`, `end`, the four
 *   `arrow…`, `contextmenu`, `f1`–`f12`.
 * - Every modifier the chord does not name must be up: `c` is not `⇧C`.
 *
 * A chord that differs by platform is written once for each (`{ mac: "ctrl+1", other: "alt+1" }`):
 * on a Mac ⌘1 is the browser's, elsewhere Ctrl+1 never reaches the page.
 */
import { fromFrame } from "../canvas/from-frame.ts";

const MAC_RE = /mac|iphone|ipad|ipod/i;

/**
 * Whether the platform a browser names is Apple's. Chromium names it `macOS` (`userAgentData`),
 * Safari and Firefox `MacIntel` (`platform`): the case is not the platform's (ADR 0019).
 */
export const namesMac = (platform: string) => MAC_RE.test(platform);

export const isMac =
  typeof navigator !== "undefined" &&
  namesMac(
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ??
      navigator.platform ??
      navigator.userAgent
  );

/** A key and the modifiers held with it. */
interface Chord {
  alt: boolean;
  /** ⌃ itself, which only a Mac tells from `mod`. */
  ctrl: boolean;
  /**
   * The key: a lower-case letter, a digit, a symbol as it is typed (`?`, `+`), or the
   * `KeyboardEvent.key` of a named key (`Enter`, `F2`, `ArrowUp`).
   */
  key: string;
  /** ⌘ on a Mac, Ctrl elsewhere. */
  mod: boolean;
  shift: boolean;
}

/** A chord as written, or one for each platform. */
export type Keys = string | { readonly mac: string; readonly other: string };

/** The named keys: what the event calls them, and how each platform writes them. */
const NAMED: Readonly<
  Record<string, { key: string; mac: string; other: string }>
> = {
  arrowdown: { key: "ArrowDown", mac: "↓", other: "↓" },
  arrowleft: { key: "ArrowLeft", mac: "←", other: "←" },
  arrowright: { key: "ArrowRight", mac: "→", other: "→" },
  arrowup: { key: "ArrowUp", mac: "↑", other: "↑" },
  backspace: { key: "Backspace", mac: "⌫", other: "Backspace" },
  contextmenu: { key: "ContextMenu", mac: "Menu", other: "Menu" },
  delete: { key: "Delete", mac: "⌦", other: "Delete" },
  end: { key: "End", mac: "End", other: "End" },
  enter: { key: "Enter", mac: "↩", other: "Enter" },
  escape: { key: "Escape", mac: "Esc", other: "Esc" },
  home: { key: "Home", mac: "Home", other: "Home" },
  space: { key: " ", mac: "Space", other: "Space" },
  tab: { key: "Tab", mac: "⇥", other: "Tab" },
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => {
      const name = `F${i + 1}`;
      return [name.toLowerCase(), { key: name, mac: name, other: name }];
    })
  ),
};

/** `+` separates a chord's parts, so the key is written `plus`. */
const SYMBOL_NAMES: Readonly<Record<string, string>> = { plus: "+" };

/** Symbols also matched by where they sit, for a layout that types something else there. */
const SYMBOL_CODES: Readonly<Record<string, string>> = {
  "'": "Quote",
  "\\": "Backslash",
};

const LETTER_RE = /^[a-z]$/;
const DIGIT_RE = /^[0-9]$/;
const SYMBOL_RE = /^[^\sa-zA-Z0-9+]$/;

const keyOf = (name: string, text: string): string => {
  const named = NAMED[name];
  if (named) {
    return named.key;
  }
  const symbol = SYMBOL_NAMES[name];
  if (symbol) {
    return symbol;
  }
  if (LETTER_RE.test(name) || DIGIT_RE.test(name) || SYMBOL_RE.test(name)) {
    return name;
  }
  throw new Error(`No key "${name}" in the chord "${text}"`);
};

/** A chord as written (`mod+shift+z`); an unknown key or modifier is a mistake in the list. */
export const parseChord = (text: string): Chord => {
  const parts = text.toLowerCase().split("+");
  const name = parts.pop() ?? "";
  const chord: Chord = {
    alt: false,
    ctrl: false,
    key: keyOf(name, text),
    mod: false,
    shift: false,
  };
  for (const part of parts) {
    if (
      part !== "alt" &&
      part !== "ctrl" &&
      part !== "mod" &&
      part !== "shift"
    ) {
      throw new Error(`No modifier "${part}" in the chord "${text}"`);
    }
    chord[part] = true;
  }
  return chord;
};

/** The chord this platform presses. */
export const chordText = (keys: Keys, mac = isMac): string =>
  typeof keys === "string" ? keys : keys[mac ? "mac" : "other"];

const NAMED_BY_KEY = new Map(Object.values(NAMED).map((n) => [n.key, n]));

/** A chord's keys one by one, as the platform writes them: `⇧`, `⌘`, `Z`, or `Ctrl`, `Shift`, `Z`. */
export const chordParts = (text: string, mac = isMac): string[] => {
  const chord = parseChord(text);
  const named = NAMED_BY_KEY.get(chord.key);
  const key = named ? named[mac ? "mac" : "other"] : chord.key.toUpperCase();
  // Apple's order: ⌃ ⌥ ⇧ ⌘.
  const mods = mac
    ? [
        chord.ctrl && "⌃",
        chord.alt && "⌥",
        chord.shift && "⇧",
        chord.mod && "⌘",
      ]
    : [
        (chord.ctrl || chord.mod) && "Ctrl",
        chord.alt && "Alt",
        chord.shift && "Shift",
      ];
  return [...mods.filter((m): m is string => typeof m === "string"), key];
};

/** A chord as the platform writes it: `⇧⌘Z` on a Mac, `Ctrl+Shift+Z` elsewhere. */
export const chordLabel = (text: string, mac = isMac): string =>
  chordParts(text, mac).join(mac ? "" : "+");

/** Chords as the platform writes them, side by side: `↑ ↓`. */
export const keysLabel = (keys: readonly Keys[], mac = isMac): string =>
  keys.map((k) => chordLabel(chordText(k, mac), mac)).join(" ");

/** The part of a key event a chord is matched against. */
export type KeyPress = Pick<
  KeyboardEvent,
  "altKey" | "code" | "ctrlKey" | "key" | "metaKey" | "shiftKey"
>;

/**
 * Whether two chords fire on the same press, as `matchesChord` matches them: a `mod` chord takes
 * ⌘ or Ctrl (⌃ on a Mac) whatever else is held, so `ctrl` and `mod` collide on every platform,
 * and ⌃Z recorded on a Mac would also be Undo's ⌘Z.
 */
export const sameChord = (a: Keys, b: Keys, mac = isMac): boolean => {
  const x = parseChord(chordText(a, mac));
  const y = parseChord(chordText(b, mac));
  return (
    x.key === y.key &&
    x.alt === y.alt &&
    x.shift === y.shift &&
    (x.mod || x.ctrl) === (y.mod || y.ctrl)
  );
};

const NAME_BY_KEY = new Map(
  Object.entries(NAMED).map(([name, n]) => [n.key, name])
);
const KEY_CODE_RE = /^Key[A-Z]$/;
const DIGIT_CODE_RE = /^Digit[0-9]$/;

/** The key of a chord pressed, as a chord names it, and whether it is a symbol. */
const nameOf = (e: KeyPress): { key: string; symbol: boolean } | null => {
  const typed = e.key.toLowerCase();
  // `KeyG`, `Digit1`: where the key sits.
  const letter = KEY_CODE_RE.test(e.code) ? e.code.slice(3) : "";
  const digit = DIGIT_CODE_RE.test(e.code) ? e.code.slice(5) : "";
  const name = NAME_BY_KEY.get(e.key);
  if (LETTER_RE.test(typed)) {
    return { key: typed, symbol: false };
  }
  if (letter && e.altKey) {
    return { key: letter.toLowerCase(), symbol: false };
  }
  if (digit) {
    return { key: digit, symbol: false };
  }
  if (name) {
    return { key: name, symbol: false };
  }
  if (e.key === "+") {
    return { key: "plus", symbol: true };
  }
  return SYMBOL_RE.test(e.key) ? { key: e.key, symbol: true } : null;
};

/**
 * The chord a key pressed is, written as the list writes it (`mod+shift+z`), to be matched later
 * the way `matchesChord` matches it: a letter by what it types, or by where it sits when Alt
 * typed another character; a digit by where it sits; a symbol by what it types, without the
 * Shift that typed it. Null while only modifiers are down, or for a key the editor cannot name
 * (a dead key, an input method's).
 */
export const chordOf = (e: KeyPress, mac = isMac): string | null => {
  const named = nameOf(e);
  if (named === null) {
    return null;
  }
  const { key, symbol } = named;
  const mod = mac ? e.metaKey : e.metaKey || e.ctrlKey;
  const ctrl = mac && e.ctrlKey;
  return [
    mod && "mod",
    ctrl && "ctrl",
    e.altKey && "alt",
    e.shiftKey && !symbol && "shift",
    key,
  ]
    .filter((p): p is string => typeof p === "string")
    .join("+");
};

/** ⌘ or Ctrl for `mod`, ⌃ alone for `ctrl`, neither for a chord without them. */
const holdsMod = (chord: Chord, e: KeyPress) => {
  if (chord.mod) {
    return e.metaKey || e.ctrlKey;
  }
  if (chord.ctrl) {
    return e.ctrlKey && !e.metaKey;
  }
  return !(e.metaKey || e.ctrlKey);
};

/** Whether the key is the chord's, and Shift is as the chord says or what typed a symbol. */
const isKey = (chord: Chord, e: KeyPress) => {
  const { key } = chord;
  const shift = e.shiftKey === chord.shift;
  if (LETTER_RE.test(key)) {
    const placed = e.altKey && e.code === `Key${key.toUpperCase()}`;
    return shift && (e.key.toLowerCase() === key || placed);
  }
  if (DIGIT_RE.test(key)) {
    return shift && e.code === `Digit${key}`;
  }
  if (NAMED_BY_KEY.has(key)) {
    return shift && e.key === key;
  }
  return e.key === key || (shift && SYMBOL_CODES[key] === e.code);
};

/** Whether a key pressed is the chord. */
export const matchesChord = (chord: Chord, e: KeyPress): boolean =>
  holdsMod(chord, e) && e.altKey === chord.alt && isKey(chord, e);

/**
 * Dialogs, menus and select popups are not page-blocking the way native confirm/prompt were, so
 * while one is open keys must not reach the canvas (Backspace would delete the selection behind
 * it). Focus can stay on the trigger, so the target is no guide. Most are only mounted while open;
 * a select's list stays once closed, `hidden`.
 */
export const overlayOpen = () =>
  [
    ...document.querySelectorAll(
      '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]'
    ),
  ].some((overlay) => overlay.closest("[hidden]") === null);

/** An element that takes keys of its own: a text field, a select, an editable node. */
export const takesKeys = (el: HTMLElement | null) =>
  !!el &&
  (el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable);

/**
 * The event is aimed at a field that takes keys of its own: text, a select, an editable node, or
 * a page in a frame (`fromFrame`).
 */
export const isTyping = (e: Event) =>
  fromFrame(e) || takesKeys(e.target as HTMLElement | null);
