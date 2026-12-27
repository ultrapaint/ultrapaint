/**
 * The person's own preferences for how the editor looks and behaves, in every project: kept in
 * the browser, as the theme and the send key are, and drawn on the document's root as data
 * attributes the stylesheet reads, the colour preset as the colours it makes: theirs, or the one the open
 * project sets, or the one they picked for it. They colour and size the
 * editor's chrome only; the designs on the canvas keep their own colours.
 */
import { Notifications as NotificationsChoice } from "@ultrapaint/contracts/settings";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { CHAT_GROUPINGS, type ChatGrouping } from "../lib/chat-groups.ts";
import {
  COLOR_PRESETS,
  type ColorPreset,
  type ColorPresetId,
  colorPresetOf,
  DEFAULT_COLOR_PRESET,
  EDITOR_CONTRAST,
  editorColorsCss,
  keptColorPresetOf,
} from "../lib/editor-theme.ts";

/** The editor's colours: one of the colour presets it offers, or the person's own. */
export type ColorPresetChoice = ColorPresetId | "custom";
/**
 * How far the editor's text and edges stand off its surfaces: as the computer asks, at the colour
 * preset's own contrast, or high.
 */
export type Contrast = "system" | "standard" | "high";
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
  colorPreset: ColorPresetChoice;
  componentClick: ComponentClick;
  contrast: Contrast;
  /** The person's own colour preset, each theme's background, accent and contrast: none until made. */
  customColorPreset: ColorPreset | null;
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

export const DEFAULT_PREFERENCES: Preferences = {
  agentsAtWork: "animated",
  chatGrouping: "state",
  colorPreset: DEFAULT_COLOR_PRESET,
  componentClick: "open",
  contrast: "system",
  customColorPreset: null,
  everyStep: false,
  motion: "system",
  notifications: "off",
  scrollWheel: "pan",
  textSize: "default",
};

const KEY = "ultrapaint:preferences";
/** The colours the colour preset makes, kept for `index.html` to draw before this code. */
const COLORS_KEY = "ultrapaint:editor-colors";
/** The stylesheet they are drawn in, `index.html`'s when it drew them first. */
const COLORS_ID = "editor-colors";

type Choices = Omit<Preferences, "customColorPreset">;

const CHOICES: { [K in keyof Choices]: readonly Choices[K][] } = {
  agentsAtWork: ["animated", "calm"],
  chatGrouping: CHAT_GROUPINGS.map((g) => g.value),
  colorPreset: [...COLOR_PRESETS.map((l) => l.id), "custom"],
  componentClick: ["open", "insert"],
  contrast: ["system", "standard", "high"],
  everyStep: [false, true],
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

/**
 * An older version's accent, as the person's own colour preset on the default's backgrounds: none
 * when it was the default.
 */
const olderColorPresetOf = (accent: unknown): ColorPreset | null => {
  const accents =
    typeof accent === "string" ? OLDER_ACCENTS[accent] : undefined;
  if (!accents) {
    return null;
  }
  const base = colorPresetOf(DEFAULT_COLOR_PRESET);
  return keptColorPresetOf({
    dark: { ...base.dark, accent: accents[1] },
    light: { ...base.light, accent: accents[0] },
  });
};

/** A colour preset at the high contrast, or its own where that is higher. */
const highContrast = ({ dark, light }: ColorPreset): ColorPreset => {
  const raised = (t: ColorPreset["light"]) => ({
    ...t,
    contrast: Math.max(t.contrast, EDITOR_CONTRAST.high),
  });
  return { dark: raised(dark), light: raised(light) };
};

/**
 * Preferences from what was kept (the browser's or the profile's), each value checked against its
 * choices: anything else is the default. An older version's accent becomes the person's own colour
 * preset, its Increase contrast High.
 */
export const preferencesOf = (value: unknown): Preferences => {
  const parsed: Record<string, unknown> =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const out: Preferences = {
    ...DEFAULT_PREFERENCES,
    customColorPreset: keptColorPresetOf(parsed.customColorPreset),
  };
  for (const key of Object.keys(CHOICES) as (keyof Choices)[]) {
    const kept = parsed[key];
    if ((CHOICES[key] as readonly unknown[]).includes(kept)) {
      (out as unknown as Record<string, unknown>)[key] = kept;
    }
  }
  const older =
    parsed.colorPreset === undefined ? olderColorPresetOf(parsed.accent) : null;
  if (older) {
    out.colorPreset = "custom";
    out.customColorPreset =
      parsed.contrast === true ? highContrast(older) : older;
  }
  if (parsed.contrast === true) {
    out.contrast = "high";
  }
  if (out.colorPreset === "custom" && !out.customColorPreset) {
    out.colorPreset = DEFAULT_COLOR_PRESET;
  }
  return out;
};

/** A colour preset as it is chosen: one the editor offers, or Custom with its own colours. */
export type ColorPresetSetting = Pick<
  Preferences,
  "customColorPreset" | "colorPreset"
>;

/** The colour preset a choice draws: its own colours under Custom, else the one picked. */
export const colorPresetNow = (p: ColorPresetSetting): ColorPreset =>
  p.colorPreset === "custom" && p.customColorPreset
    ? p.customColorPreset
    : colorPresetOf(p.colorPreset);

/**
 * A choice of colour preset as a project's settings or the profile keep it, checked: none when it names no
 * colour preset the editor offers, or is Custom without readable colours.
 */
export const colorPresetSettingOf = (
  value: unknown
): ColorPresetSetting | null => {
  if (!value || typeof value !== "object") {
    return null;
  }
  const { customColorPreset, colorPreset } = value as Record<string, unknown>;
  if (!CHOICES.colorPreset.includes(colorPreset as ColorPresetChoice)) {
    return null;
  }
  const own = keptColorPresetOf(customColorPreset);
  return colorPreset === "custom" && !own
    ? null
    : { colorPreset: colorPreset as ColorPresetChoice, customColorPreset: own };
};

/**
 * Whose colour preset is drawn (ADR 0013): the person's own for every project, the one the project sets
 * for everyone who opens it, or the person's own for the project.
 */
export type ColorPresetScope = "everywhere" | "project" | "mine";

/** The colour presets the open project brings: its own for everyone, and the person's own for it. */
export interface ProjectColorPresets {
  readonly mine: ColorPresetSetting | null;
  readonly project: ColorPresetSetting | null;
}

/** The open project's colour presets; none in a page without a project. */
export const useProjectColorPresets = create<ProjectColorPresets>(() => ({
  mine: null,
  project: null,
}));

/**
 * The scope whose colour preset is drawn: the person's own for the project, else the project's, else the
 * person's own for every project.
 */
export const scopeInForce = (
  colorPresets: ProjectColorPresets
): ColorPresetScope => {
  if (colorPresets.mine) {
    return "mine";
  }
  return colorPresets.project ? "project" : "everywhere";
};

/** The choice a scope holds now: none where it holds none, the project's scopes alone. */
export const settingOf = (
  scope: ColorPresetScope,
  p: ColorPresetSetting,
  colorPresets: ProjectColorPresets
): ColorPresetSetting | null =>
  scope === "everywhere" ? p : colorPresets[scope];

const MORE_CONTRAST = "(prefers-contrast: more)";

/** Whether the computer asks for more contrast; no answer where there is no media query. */
const systemWantsContrast = () =>
  typeof matchMedia !== "undefined" && matchMedia(MORE_CONTRAST).matches;

/**
 * Whether the colours drawn are the person's own Custom, whose contrast they set for each theme:
 * the Contrast preference leaves it as it is, and is not offered.
 */
export const ownContrast = (
  p: ColorPresetSetting,
  colorPresets: ProjectColorPresets
) => {
  const scope = scopeInForce(colorPresets);
  return (
    scope !== "project" &&
    settingOf(scope, p, colorPresets)?.colorPreset === "custom"
  );
};

/** The colour preset drawn now: that of the scope in force, at the contrast the person asks for. */
export const colorPresetInForce = (
  p: ColorPresetSetting & Pick<Preferences, "contrast">,
  colorPresets: ProjectColorPresets
): ColorPreset => {
  const drawn = colorPresetNow(
    settingOf(scopeInForce(colorPresets), p, colorPresets) ?? p
  );
  const high =
    p.contrast === "high" || (p.contrast === "system" && systemWantsContrast());
  if (!high || ownContrast(p, colorPresets)) {
    return drawn;
  }
  return highContrast(drawn);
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

/**
 * Draws the colours a colour preset makes over `theme.css`'s, without keeping them: a contrast as it is
 * dragged, a colour as it is picked.
 */
export const drawColors = (
  colorPreset: ColorPreset,
  doc: Document = document
) => {
  let sheet = doc.getElementById(COLORS_ID);
  if (!sheet) {
    sheet = doc.createElement("style");
    sheet.id = COLORS_ID;
    doc.head.append(sheet);
  }
  const css = editorColorsCss(colorPreset);
  if (sheet.textContent !== css) {
    sheet.textContent = css;
  }
  return css;
};

/**
 * Draws the preferences: the text size, motion and how high the contrast is on the root, where the
 * stylesheet reads them, and the colours the colour preset makes, kept for the next start's first paint.
 * Agents at work is not drawn: the canvas's overlays read it (`useAgentSweeps`).
 */
export const applyPreferences = (
  p: Preferences,
  root: HTMLElement = document.documentElement
) => {
  root.dataset.textSize = p.textSize;
  root.dataset.motion = p.motion;
  const colors = colorPresetInForce(p, useProjectColorPresets.getState());
  // At a high contrast the bars over the canvas are solid and the frame has no grain.
  const contrast = Math.max(colors.dark.contrast, colors.light.contrast);
  root.dataset.contrast =
    contrast >= EDITOR_CONTRAST.high ? "high" : "standard";
  const css = drawColors(colors, root.ownerDocument);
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
  colorPreset: s.colorPreset,
  componentClick: s.componentClick,
  contrast: s.contrast,
  customColorPreset: s.customColorPreset,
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

/** Hears the computer's answer to a media query change. */
const followMedia = (media: string) => (listener: () => void) => {
  if (typeof matchMedia === "undefined") {
    return () => undefined;
  }
  const query = matchMedia(media);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/**
 * Draws the kept preferences as the editor starts, and the colours again whenever the open
 * project's colour presets or the computer's contrast change. Returns what stops it.
 */
export const followPreferences = () => {
  const draw = () => applyPreferences(preferencesNow());
  draw();
  const stopPresets = useProjectColorPresets.subscribe(draw);
  const stopContrast = followMedia(MORE_CONTRAST)(draw);
  return () => {
    stopPresets();
    stopContrast();
  };
};

const REDUCE = "(prefers-reduced-motion: reduce)";

/** Whether the computer asks for reduced motion; no answer where there is no media query. */
const systemReduces = () =>
  typeof matchMedia !== "undefined" && matchMedia(REDUCE).matches;

const followReduce = followMedia(REDUCE);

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
  const system = useSyncExternalStore(followReduce, systemReduces);
  return usePreferences((s) => agentSweeps(s, system));
};
