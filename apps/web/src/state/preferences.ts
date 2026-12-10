/**
 * The person's own preferences for how the editor looks and behaves, in every project: kept in
 * the browser, as the theme and the send key are, and drawn on the document's root as data
 * attributes the stylesheet reads, the accent and the contrast as the colours they make. They
 * colour and size the editor's chrome only; the designs on the canvas keep their own look.
 */
import { Notifications as NotificationsChoice } from "@ultrapaint/contracts/settings";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { CHAT_GROUPINGS, type ChatGrouping } from "../lib/chat-groups.ts";
import {
  EDITOR_CONTRAST,
  editorColorsCss,
  editorContrastOf,
} from "../lib/editor-theme.ts";

/** The editor's accent: what is acted on, a checked control, the focus ring (DESIGN.md). */
export type Accent = "ultramarine" | "teal" | "green" | "orange" | "graphite";
export type TextSize = "small" | "default" | "large";
export type Motion = "system" | "reduced" | "full";
/** How an agent's work is marked on the canvas: a light passing through it, or a still outline. */
export type AgentsAtWork = "animated" | "calm";
/**
 * What a click on a component in Components does (ADR 0016): open its board, or insert it. The
 * other is the row's action on hover; a drag places it either way.
 */
export type ComponentClick = "open" | "insert";
/** What a plain mouse wheel does over the canvas; pinch and ⌘/Ctrl+wheel always zoom. */
export type ScrollWheel = "pan" | "zoom";
/** How the editor tells of an agent that finished or asks, while the window is away. */
export type Notifications = typeof NotificationsChoice.Type;

export interface Preferences {
  accent: Accent;
  agentsAtWork: AgentsAtWork;
  /** How the chat list groups its chats (ADR 0019): by state by default. */
  chatGrouping: ChatGrouping;
  componentClick: ComponentClick;
  /** How far text, edges and fills stand from the page (`EDITOR_CONTRAST`). */
  contrast: number;
  /**
   * A chat shows every step its agent takes, as the agent reports them, rather than each turn's
   * card with its steps folded (ADR 0019).
   */
  everyStep: boolean;
  motion: Motion;
  notifications: Notifications;
  scrollWheel: ScrollWheel;
  textSize: TextSize;
}

export const ACCENTS: readonly { label: string; value: Accent }[] = [
  { label: "Ultramarine", value: "ultramarine" },
  { label: "Teal", value: "teal" },
  { label: "Green", value: "green" },
  { label: "Orange", value: "orange" },
  { label: "Graphite", value: "graphite" },
];

export const DEFAULT_PREFERENCES: Preferences = {
  accent: "ultramarine",
  agentsAtWork: "animated",
  chatGrouping: "state",
  componentClick: "open",
  contrast: EDITOR_CONTRAST.default,
  everyStep: false,
  motion: "system",
  notifications: "off",
  scrollWheel: "pan",
  textSize: "default",
};

const KEY = "ultrapaint:preferences";
/** The colours the accent and the contrast make, kept for `index.html` to draw before this code. */
const COLORS_KEY = "ultrapaint:editor-colors";
/** The stylesheet they are drawn in, `index.html`'s when it drew them first. */
const COLORS_ID = "editor-colors";
/** The contrast an older version's Increase contrast stood for. */
const MORE_CONTRAST = 70;

type Choices = Omit<Preferences, "contrast">;

const CHOICES: { [K in keyof Choices]: readonly Choices[K][] } = {
  accent: ACCENTS.map((a) => a.value),
  agentsAtWork: ["animated", "calm"],
  chatGrouping: CHAT_GROUPINGS.map((g) => g.value),
  componentClick: ["open", "insert"],
  everyStep: [false, true],
  motion: ["system", "reduced", "full"],
  notifications: NotificationsChoice.literals,
  scrollWheel: ["pan", "zoom"],
  textSize: ["small", "default", "large"],
};

/**
 * Preferences from what was kept (the browser's or the profile's), each value checked against its
 * choices: anything else is the default. A contrast an older version kept as Increase contrast
 * on is the contrast it drew.
 */
export const preferencesOf = (value: unknown): Preferences => {
  const parsed: Record<string, unknown> =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const out = {
    ...DEFAULT_PREFERENCES,
    contrast: editorContrastOf(
      parsed.contrast === true ? MORE_CONTRAST : parsed.contrast
    ),
  };
  for (const key of Object.keys(CHOICES) as (keyof Choices)[]) {
    const kept = parsed[key];
    if ((CHOICES[key] as readonly unknown[]).includes(kept)) {
      (out as Record<string, unknown>)[key] = kept;
    }
  }
  return out;
};

/** What the browser kept, as text: unreadable, the defaults. */
export const readPreferences = (raw: string | null): Preferences => {
  try {
    return preferencesOf(JSON.parse(raw ?? "{}"));
  } catch {
    // A value another version wrote, or nothing: the defaults stand.
    return { ...DEFAULT_PREFERENCES };
  }
};

const stored = (): Preferences => {
  try {
    return readPreferences(localStorage.getItem(KEY));
  } catch {
    // Storage the browser refuses (a private window): the defaults, for this visit.
    return { ...DEFAULT_PREFERENCES };
  }
};

const madeColors = new Map<string, string>();

/** The colours an accent and a contrast make, each pair made once per visit. */
export const colorsCssOf = (accent: Accent, contrast: number) => {
  const key = `${accent} ${contrast}`;
  let css = madeColors.get(key);
  if (css === undefined) {
    css = editorColorsCss(accent, contrast);
    madeColors.set(key, css);
  }
  return css;
};

/**
 * Draws the colours an accent and a contrast make over `theme.css`'s, without keeping them: a
 * contrast as it is dragged.
 */
export const drawColors = (
  accent: Accent,
  contrast: number,
  doc: Document = document
) => {
  let sheet = doc.getElementById(COLORS_ID);
  if (!sheet) {
    sheet = doc.createElement("style");
    sheet.id = COLORS_ID;
    doc.head.append(sheet);
  }
  const css = colorsCssOf(accent, contrast);
  if (sheet.textContent !== css) {
    sheet.textContent = css;
  }
  return css;
};

/**
 * Draws the preferences: the text size and motion on the root, where the stylesheet reads them,
 * and the colours the accent and the contrast make, kept for the next start's first paint.
 * Agents at work is not drawn: the canvas's overlays read it (`useAgentSweeps`).
 */
export const applyPreferences = (
  p: Preferences,
  root: HTMLElement = document.documentElement
) => {
  root.dataset.textSize = p.textSize;
  root.dataset.motion = p.motion;
  const css = drawColors(p.accent, p.contrast, root.ownerDocument);
  try {
    localStorage.setItem(COLORS_KEY, css);
  } catch {
    // Not kept: the next start draws the default colours until this code arrives.
  }
};

interface PreferencesStore extends Preferences {
  /** Puts one back to its default. */
  reset: (key: keyof Preferences) => void;
  /** Changes one preference, kept at once. */
  set: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  /** Takes every preference at once: the profile's, as the editor starts. */
  setAll: (preferences: Preferences) => void;
}

const valuesOf = (s: PreferencesStore): Preferences => ({
  accent: s.accent,
  agentsAtWork: s.agentsAtWork,
  chatGrouping: s.chatGrouping,
  componentClick: s.componentClick,
  contrast: s.contrast,
  everyStep: s.everyStep,
  motion: s.motion,
  notifications: s.notifications,
  scrollWheel: s.scrollWheel,
  textSize: s.textSize,
});

export const usePreferences = create<PreferencesStore>((set, get) => {
  const keep = (next: Preferences) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Not kept past this visit; it still applies now.
    }
    applyPreferences(next);
    set(next);
  };
  return {
    ...stored(),
    reset: (key) =>
      keep({ ...valuesOf(get()), [key]: DEFAULT_PREFERENCES[key] }),
    set: (key, value) => keep({ ...valuesOf(get()), [key]: value }),
    setAll: keep,
  };
});

/** The preferences now, as they are kept. */
export const preferencesNow = () => valuesOf(usePreferences.getState());

/** Draws the kept preferences as the editor starts. */
export const followPreferences = () =>
  applyPreferences(valuesOf(usePreferences.getState()));

const REDUCE = "(prefers-reduced-motion: reduce)";

/** Whether the computer asks for reduced motion; no answer where there is no media query. */
const systemReduces = () =>
  typeof matchMedia !== "undefined" && matchMedia(REDUCE).matches;

/** Hears the computer's setting change. */
const followSystemMotion = (listener: () => void) => {
  if (typeof matchMedia === "undefined") {
    return () => undefined;
  }
  const query = matchMedia(REDUCE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/** Whether motion is reduced under this choice: by the person's, or by the computer's under System. */
const reducedUnder = (motion: Motion, systemReducesMotion: boolean) =>
  motion === "system" ? systemReducesMotion : motion === "reduced";

/** Whether motion is reduced now: by the person's choice, or by the system's under System. */
export const motionReduced = () =>
  reducedUnder(usePreferences.getState().motion, systemReduces());

/**
 * Whether an agent's work is drawn with a light passing through it: under Animated, with motion
 * not reduced. Otherwise it is a still outline, never a gradient stopped in place.
 */
export const agentSweeps = (
  p: Pick<Preferences, "agentsAtWork" | "motion">,
  systemReducesMotion: boolean
) =>
  p.agentsAtWork === "animated" && !reducedUnder(p.motion, systemReducesMotion);

/** `agentSweeps` now, redrawn when the person's choices or the computer's setting change. */
export const useAgentSweeps = () => {
  const system = useSyncExternalStore(followSystemMotion, systemReduces);
  return usePreferences((s) => agentSweeps(s, system));
};
