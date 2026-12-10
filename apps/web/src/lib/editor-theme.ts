/**
 * The editor's own colours (ADR 0013), made the way a design system's are from a background: the
 * page's colour, the primary and a contrast make every role. A colour preset gives the light theme and the
 * dark one each their own three: one of the colour presets the editor offers, or the person's own, from
 * Settings › Appearance, made in the browser as they change (`state/preferences.ts`). `theme.css`
 * holds the default colour preset, written by `pnpm --filter @ultrapaint/web theme`; a test holds the two
 * equal. The canvas's own colours (a selection, an agent, the boards) are not made here: they are
 * the canvas's language, never the panels'.
 */
import type {
  ColorFamily,
  ColorSystem,
} from "@ultrapaint/contracts/color-system";
import type { Token } from "@ultrapaint/contracts/design-system";
import { parseColor } from "@ultrapaint/contracts/token-value";
import {
  cssOf,
  type PaletteStep,
} from "@ultrapaint/design-document/color-palettes";
import {
  colorTokensOf,
  palettesOf,
} from "@ultrapaint/design-document/color-system";

/**
 * How far surfaces, edges and text stand from the page, between `min` and `max`. At the default
 * the foreground reads about 14:1, muted text 6.3:1 and faint text 4:1; at `min`, 11:1, 5.3:1
 * and 3.5:1, the lowest at which muted text still reads at 4.5:1 and faint at 3:1, with the edges
 * still drawn.
 */
export const EDITOR_CONTRAST = { default: 35, max: 100, min: 20 } as const;

/** A contrast the editor takes: a whole number from `min` to `max`, else none. */
const contrastOf = (value: unknown): number | null =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= EDITOR_CONTRAST.min &&
  value <= EDITOR_CONTRAST.max
    ? Math.round(value)
    : null;

type Theme = "light" | "dark";
const THEMES = ["light", "dark"] as const;

/** One theme's three choices: the page's colour, the accent (the primary) and the contrast. */
export interface ColorPresetTheme {
  readonly accent: string;
  readonly background: string;
  readonly contrast: number;
}

/** The editor's colours: each theme's three choices. */
export type ColorPreset = Readonly<Record<Theme, ColorPresetTheme>>;

/** The colour presets the editor offers, each named for its colours. */
export type ColorPresetId = "paper" | "graphite" | "moss" | "clay" | "tide";

const both = (
  light: ColorPresetTheme,
  dark: Omit<ColorPresetTheme, "contrast">
): ColorPreset => ({
  dark: { ...dark, contrast: light.contrast },
  light,
});

const ULTRAMARINE = "oklch(53% 0.21 263)";

export const COLOR_PRESETS: readonly {
  readonly id: ColorPresetId;
  readonly label: string;
  readonly colorPreset: ColorPreset;
}[] = [
  {
    colorPreset: both(
      {
        accent: ULTRAMARINE,
        background: "oklch(99% 0.002 75)",
        contrast: EDITOR_CONTRAST.default,
      },
      { accent: ULTRAMARINE, background: "oklch(17.5% 0.002 75)" }
    ),
    id: "paper",
    label: "Paper",
  },
  {
    colorPreset: both(
      {
        accent: "oklch(21% 0.006 60)",
        background: "oklch(98.5% 0 0)",
        contrast: 45,
      },
      { accent: "oklch(93% 0.003 80)", background: "oklch(16% 0 0)" }
    ),
    id: "graphite",
    label: "Graphite",
  },
  {
    colorPreset: both(
      {
        accent: "oklch(50% 0.13 150)",
        background: "oklch(97.8% 0.014 150)",
        contrast: EDITOR_CONTRAST.default,
      },
      { accent: "oklch(66% 0.14 155)", background: "oklch(21% 0.022 160)" }
    ),
    id: "moss",
    label: "Moss",
  },
  {
    colorPreset: both(
      {
        accent: "oklch(54% 0.16 45)",
        background: "oklch(98% 0.014 60)",
        contrast: EDITOR_CONTRAST.default,
      },
      { accent: "oklch(68% 0.15 45)", background: "oklch(21% 0.02 45)" }
    ),
    id: "clay",
    label: "Clay",
  },
  {
    colorPreset: both(
      {
        accent: "oklch(50% 0.1 195)",
        background: "oklch(97.8% 0.012 230)",
        contrast: EDITOR_CONTRAST.default,
      },
      { accent: "oklch(68% 0.11 200)", background: "oklch(21% 0.024 240)" }
    ),
    id: "tide",
    label: "Tide",
  },
];

export const DEFAULT_COLOR_PRESET: ColorPresetId = "paper";

/** A colour preset the editor offers, by its id; the default's for any other. */
export const colorPresetOf = (id: string): ColorPreset =>
  (COLOR_PRESETS.find((l) => l.id === id) ?? COLOR_PRESETS[0])
    ?.colorPreset as ColorPreset;

/** A colour the editor reads: kept as it was written, else none. */
const colorOf = (value: unknown): string | null =>
  typeof value === "string" && parseColor(value.trim()) ? value.trim() : null;

/**
 * A colour preset from what was kept: each theme's choices checked, any that is not one taken from the
 * default colour preset. None when nothing kept is a colour preset.
 */
export const keptColorPresetOf = (value: unknown): ColorPreset | null => {
  if (!value || typeof value !== "object") {
    return null;
  }
  const kept = value as Record<string, unknown>;
  const fallback = colorPresetOf(DEFAULT_COLOR_PRESET);
  const themeOf = (theme: Theme): ColorPresetTheme => {
    const t = (kept[theme] ?? {}) as Record<string, unknown>;
    return {
      accent: colorOf(t.accent) ?? fallback[theme].accent,
      background: colorOf(t.background) ?? fallback[theme].background,
      contrast: contrastOf(t.contrast) ?? fallback[theme].contrast,
    };
  };
  return { dark: themeOf("dark"), light: themeOf("light") };
};

const STATUSES: readonly ColorFamily[] = [
  { color: "oklch(58% 0.21 27)", kind: "status", name: "danger" },
  { color: "oklch(80% 0.16 80)", kind: "status", name: "warning" },
  { color: "oklch(60% 0.16 150)", kind: "status", name: "success" },
];

/** The colour system one theme of a colour preset is made from. */
export const editorColorSystem = (t: ColorPresetTheme): ColorSystem => ({
  background: t.background,
  contrast: t.contrast,
  families: [
    { color: t.background, kind: "neutral", name: "neutral" },
    { color: t.accent, kind: "primary", name: "primary" },
    ...STATUSES,
  ],
  layout: "roles",
  method: "background",
  template: "linear",
});

/**
 * Each of the editor's colour variables and the role it takes. A status is one colour for its
 * text, its edge and its fill, so it takes the role read as text on the page.
 */
const ROLES = {
  accent: "color-accent",
  "accent-foreground": "color-accent-foreground",
  background: "color-background",
  border: "color-border",
  card: "color-card",
  "card-foreground": "color-card-foreground",
  destructive: "color-destructive-text",
  "faint-foreground": "color-faint-foreground",
  foreground: "color-foreground",
  muted: "color-muted",
  "muted-foreground": "color-muted-foreground",
  popover: "color-popover",
  "popover-foreground": "color-popover-foreground",
  primary: "color-primary",
  "primary-foreground": "color-primary-foreground",
  ring: "color-ring",
  secondary: "color-secondary",
  "secondary-foreground": "color-secondary-foreground",
  success: "color-success-text",
  warning: "color-warning-text",
} as const satisfies Readonly<Record<string, string>>;

/**
 * A field's edge is a quiet line at rest, a step past the rules, and reaches the role's edge,
 * which reads at 3:1, only under the pointer: the fill, the value and the chevron say it is a
 * field.
 */
const NEUTRAL_STEPS = {
  input: 500,
  "input-hover": 600,
} as const satisfies Readonly<Record<string, PaletteStep>>;

/** A colour variable of the editor: `--background`, `--muted-foreground`. */
export type EditorColor = keyof typeof ROLES | keyof typeof NEUTRAL_STEPS;
type EditorColors = Readonly<Record<EditorColor, string>>;

/** One theme's colours, made once per visit for each theme's three choices. */
const made = new Map<string, EditorColors>();

/**
 * Every colour variable of a theme: the system its choices make is a background's, so it makes
 * both themes, the background's own and its twin; the theme asked for is taken. A dark theme
 * given a light page is drawn in the page's dark twin.
 */
const colorsIn = (t: ColorPresetTheme, theme: Theme): EditorColors => {
  const key = `${theme} ${t.background} ${t.accent} ${t.contrast}`;
  const kept = made.get(key);
  if (kept) {
    return kept;
  }
  const system = editorColorSystem(t);
  const tokens = new Map<string, Token>(
    colorTokensOf(system, "simple")
      .flatMap((g) => g.tokens)
      .map((token) => [token.name, token])
  );
  const neutral = palettesOf(system).get("neutral");
  const colorOfRole = (role: string) => {
    const token = tokens.get(role);
    const value =
      theme === "dark" ? (token?.values?.dark ?? token?.value) : token?.value;
    return typeof value === "string" ? value : "";
  };
  // Every key of both tables, each with its colour.
  const colors = {
    ...Object.fromEntries(
      Object.entries(ROLES).map(([name, role]) => [name, colorOfRole(role)])
    ),
    ...Object.fromEntries(
      Object.entries(NEUTRAL_STEPS).map(([name, step]) => [
        name,
        neutral ? cssOf(neutral[theme][step]) : "",
      ])
    ),
  } as Record<EditorColor, string>;
  made.set(key, colors);
  return colors;
};

/** Every colour variable of the editor in each theme, for a colour preset. */
export const editorColors = (
  colorPreset: ColorPreset
): Readonly<Record<Theme, EditorColors>> => ({
  dark: colorsIn(colorPreset.dark, "dark"),
  light: colorsIn(colorPreset.light, "light"),
});

/** Where each theme's colours are declared: on the root and under `.dark`. */
export interface ThemeSelectors {
  readonly dark: string;
  readonly light: string;
}

/** `theme.css`'s selectors, the editor's defaults. */
const DEFAULT_SELECTORS: ThemeSelectors = { dark: ".dark", light: ":root" };

/**
 * The person's colours, written over `theme.css`'s: each selector outweighs the default's, so the
 * two can sit in either order in the document.
 */
export const PERSON_SELECTORS: ThemeSelectors = {
  dark: "html:root.dark",
  light: "html:root:not(.dark)",
};

const block = (selector: string, colors: EditorColors) => {
  const lines = Object.entries(colors)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, value]) => `  --${name}: ${value};`);
  return `${selector} {\n${lines.join("\n")}\n}\n`;
};

/** Every colour variable of the editor for a colour preset, as a stylesheet. */
export const editorColorsCss = (
  colorPreset: ColorPreset,
  selectors: ThemeSelectors = PERSON_SELECTORS
): string => {
  const colors = editorColors(colorPreset);
  return THEMES.map((theme) => block(selectors[theme], colors[theme])).join(
    "\n"
  );
};

/** `theme.css`: the default colour preset, before the person's preferences. */
export const editorThemeCss = (): string =>
  [
    "/* Made from the editor's colour system by lib/editor-theme.ts: `pnpm --filter @ultrapaint/web theme` writes it again. */\n",
    editorColorsCss(colorPresetOf(DEFAULT_COLOR_PRESET), DEFAULT_SELECTORS),
  ].join("\n");
