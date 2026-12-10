/**
 * The person's own preferences for how the editor looks and behaves, in every project: kept in
 * the browser, as the theme and the send key are, and drawn on the document's root as data
 * attributes the stylesheet reads, the look as the colours it makes: theirs, or the one the open
 * project sets, or the one they picked for it. They colour and size the
 * editor's chrome only; the designs on the canvas keep their own look.
 */
import { Notifications as NotificationsChoice } from "@ultrapaint/contracts/settings";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { CHAT_GROUPINGS, type ChatGrouping } from "../lib/chat-groups.ts";
import {
  DEFAULT_LOOK,
  editorColorsCss,
  keptLookOf,
  LOOKS,
  type Look,
  type LookId,
  lookOf,
} from "../lib/editor-theme.ts";

/** The editor's colours: one of the looks it offers, or the person's own. */
export type LookChoice = LookId | "custom";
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
  agentsAtWork: AgentsAtWork;
  /** How the chat list groups its chats (ADR 0019): by state by default. */
  chatGrouping: ChatGrouping;
  componentClick: ComponentClick;
  /** The person's own look, each theme's background, accent and contrast: none until made. */
  customLook: Look | null;
  /**
   * A chat shows every step its agent takes, as the agent reports them, rather than each turn's
   * card with its steps folded (ADR 0019).
   */
  everyStep: boolean;
  look: LookChoice;
  motion: Motion;
  notifications: Notifications;
  scrollWheel: ScrollWheel;
  textSize: TextSize;
}

export const DEFAULT_PREFERENCES: Preferences = {
  agentsAtWork: "animated",
  chatGrouping: "state",
  componentClick: "open",
  customLook: null,
  everyStep: false,
  look: DEFAULT_LOOK,
  motion: "system",
  notifications: "off",
  scrollWheel: "pan",
  textSize: "default",
};

const KEY = "ultrapaint:preferences";
/** The colours the look makes, kept for `index.html` to draw before this code. */
const COLORS_KEY = "ultrapaint:editor-colors";
/** The stylesheet they are drawn in, `index.html`'s when it drew them first. */
const COLORS_ID = "editor-colors";

type Choices = Omit<Preferences, "customLook">;

const CHOICES: { [K in keyof Choices]: readonly Choices[K][] } = {
  agentsAtWork: ["animated", "calm"],
  chatGrouping: CHAT_GROUPINGS.map((g) => g.value),
  componentClick: ["open", "insert"],
  everyStep: [false, true],
  look: [...LOOKS.map((l) => l.id), "custom"],
  motion: ["system", "reduced", "full"],
  notifications: NotificationsChoice.literals,
  scrollWheel: ["pan", "zoom"],
  textSize: ["small", "default", "large"],
};

/** The primaries of an older version's accents, light and dark. */
const OLDER_ACCENTS: Readonly<Record<string, readonly [string, string]>> = {
  graphite: ["oklch(21% 0.006 60)", "oklch(93% 0.003 80)"],
  green: ["oklch(50% 0.13 150)", "oklch(50% 0.13 150)"],
  orange: ["oklch(54% 0.16 45)", "oklch(54% 0.16 45)"],
  teal: ["oklch(50% 0.1 195)", "oklch(50% 0.1 195)"],
};

/** The contrast an older version's Increase contrast stood for. */
const MORE_CONTRAST = 70;

/**
 * An older version's accent and Increase contrast, as the person's own look on the default's
 * backgrounds: none when they were the defaults.
 */
const olderLookOf = (parsed: Record<string, unknown>): Look | null => {
  const accents =
    typeof parsed.accent === "string"
      ? OLDER_ACCENTS[parsed.accent]
      : undefined;
  const contrast = parsed.contrast === true ? MORE_CONTRAST : undefined;
  if (!(accents || contrast !== undefined)) {
    return null;
  }
  const base = lookOf(DEFAULT_LOOK);
  return keptLookOf({
    dark: {
      ...base.dark,
      accent: accents?.[1] ?? base.dark.accent,
      contrast: contrast ?? base.dark.contrast,
    },
    light: {
      ...base.light,
      accent: accents?.[0] ?? base.light.accent,
      contrast: contrast ?? base.light.contrast,
    },
  });
};

/**
 * Preferences from what was kept (the browser's or the profile's), each value checked against its
 * choices: anything else is the default. An older version's accent or Increase contrast becomes
 * the person's own look.
 */
export const preferencesOf = (value: unknown): Preferences => {
  const parsed: Record<string, unknown> =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const out: Preferences = {
    ...DEFAULT_PREFERENCES,
    customLook: keptLookOf(parsed.customLook),
  };
  for (const key of Object.keys(CHOICES) as (keyof Choices)[]) {
    const kept = parsed[key];
    if ((CHOICES[key] as readonly unknown[]).includes(kept)) {
      (out as unknown as Record<string, unknown>)[key] = kept;
    }
  }
  const older = parsed.look === undefined ? olderLookOf(parsed) : null;
  if (older) {
    out.look = "custom";
    out.customLook = older;
  }
  if (out.look === "custom" && !out.customLook) {
    out.look = DEFAULT_LOOK;
  }
  return out;
};

/** A look as it is chosen: one the editor offers, or Custom with its own colours. */
export type LookSetting = Pick<Preferences, "customLook" | "look">;

/** The look a choice draws: its own colours under Custom, else the one picked. */
export const lookNow = (p: LookSetting): Look =>
  p.look === "custom" && p.customLook ? p.customLook : lookOf(p.look);

/**
 * A choice of look as a project's settings or the profile keep it, checked: none when it names no
 * look the editor offers, or is Custom without readable colours.
 */
export const lookSettingOf = (value: unknown): LookSetting | null => {
  if (!value || typeof value !== "object") {
    return null;
  }
  const { customLook, look } = value as Record<string, unknown>;
  if (!CHOICES.look.includes(look as LookChoice)) {
    return null;
  }
  const own = keptLookOf(customLook);
  return look === "custom" && !own
    ? null
    : { customLook: own, look: look as LookChoice };
};

/**
 * Whose look is drawn (ADR 0013): the person's own for every project, the one the project sets
 * for everyone who opens it, or the person's own for the project.
 */
export type LookScope = "everywhere" | "project" | "mine";

/** The looks the open project brings: its own for everyone, and the person's own for it. */
export interface ProjectLooks {
  readonly mine: LookSetting | null;
  readonly project: LookSetting | null;
}

/** The open project's looks; none in a page without a project. */
export const useProjectLooks = create<ProjectLooks>(() => ({
  mine: null,
  project: null,
}));

/**
 * The scope whose look is drawn: the person's own for the project, else the project's, else the
 * person's own for every project.
 */
export const scopeInForce = (looks: ProjectLooks): LookScope => {
  if (looks.mine) {
    return "mine";
  }
  return looks.project ? "project" : "everywhere";
};

/** The choice a scope holds now: none where it holds none, the project's scopes alone. */
export const settingOf = (
  scope: LookScope,
  p: LookSetting,
  looks: ProjectLooks
): LookSetting | null => (scope === "everywhere" ? p : looks[scope]);

/** The look drawn now, of the scope in force. */
export const lookInForce = (p: LookSetting, looks: ProjectLooks): Look =>
  lookNow(settingOf(scopeInForce(looks), p, looks) ?? p);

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

/**
 * Draws the colours a look makes over `theme.css`'s, without keeping them: a contrast as it is
 * dragged, a colour as it is picked.
 */
export const drawColors = (look: Look, doc: Document = document) => {
  let sheet = doc.getElementById(COLORS_ID);
  if (!sheet) {
    sheet = doc.createElement("style");
    sheet.id = COLORS_ID;
    doc.head.append(sheet);
  }
  const css = editorColorsCss(look);
  if (sheet.textContent !== css) {
    sheet.textContent = css;
  }
  return css;
};

/**
 * Draws the preferences: the text size and motion on the root, where the stylesheet reads them,
 * and the colours the look makes, kept for the next start's first paint.
 * Agents at work is not drawn: the canvas's overlays read it (`useAgentSweeps`).
 */
export const applyPreferences = (
  p: Preferences,
  root: HTMLElement = document.documentElement
) => {
  root.dataset.textSize = p.textSize;
  root.dataset.motion = p.motion;
  const css = drawColors(
    lookInForce(p, useProjectLooks.getState()),
    root.ownerDocument
  );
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
  agentsAtWork: s.agentsAtWork,
  chatGrouping: s.chatGrouping,
  componentClick: s.componentClick,
  customLook: s.customLook,
  everyStep: s.everyStep,
  look: s.look,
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

/**
 * Draws the kept preferences as the editor starts, and the colours again whenever the open
 * project's looks change. Returns what stops it.
 */
export const followPreferences = () => {
  applyPreferences(valuesOf(usePreferences.getState()));
  return useProjectLooks.subscribe(() =>
    applyPreferences(valuesOf(usePreferences.getState()))
  );
};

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
