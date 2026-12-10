/**
 * The editor's own colours (ADR 0013), made the way a design system's are from a background: the
 * page's colour, the primary and a contrast make every role, in the light theme and its dark
 * twin. The person's accent is the primary and their contrast the system's, both from Settings ›
 * Appearance, made in the browser as they change (`state/preferences.ts`). `theme.css` holds the
 * default accent at the default contrast, written by `pnpm --filter @ultrapaint/web theme`; a test
 * holds the two equal. The canvas's own colours (a selection, an agent, the boards) are not made
 * here: they are the canvas's language, never the panels'. Pure.
 */
import type {
  ColorFamily,
  ColorSystem,
} from "@ultrapaint/contracts/color-system";
import type { Token } from "@ultrapaint/contracts/design-system";
import {
  cssOf,
  type PaletteStep,
} from "@ultrapaint/design-document/color-palettes";
import {
  colorTokensOf,
  palettesOf,
} from "@ultrapaint/design-document/color-system";
import type { Accent } from "../state/preferences.ts";

/** The page's colour: a warm white, the dark theme its twin of the same hue. */
export const EDITOR_BACKGROUND = "oklch(99% 0.002 75)";

/**
 * How far surfaces, edges and text stand from the page, the person's to set between `min` and
 * `max`. At the default the foreground reads about 14:1, muted text 6.3:1 and faint text 4:1; at
 * `min`, 11:1, 5.3:1 and 3.5:1, the lowest at which muted text still reads at 4.5:1 and faint at
 * 3:1, with the edges still drawn.
 */
export const EDITOR_CONTRAST = { default: 35, max: 100, min: 20 } as const;

/** A contrast the editor takes: a whole number from `min` to `max`, else the default. */
export const editorContrastOf = (value: unknown): number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= EDITOR_CONTRAST.min &&
  value <= EDITOR_CONTRAST.max
    ? Math.round(value)
    : EDITOR_CONTRAST.default;

/** Each accent's primary, and its colour in the dark theme when that is another. */
const PRIMARIES: Readonly<
  Record<Accent, { readonly color: string; readonly darkColor?: string }>
> = {
  graphite: { color: "oklch(21% 0.006 60)", darkColor: "oklch(93% 0.003 80)" },
  green: { color: "oklch(50% 0.13 150)" },
  orange: { color: "oklch(54% 0.16 45)" },
  teal: { color: "oklch(50% 0.1 195)" },
  ultramarine: { color: "oklch(53% 0.21 263)" },
};

const DEFAULT_ACCENT: Accent = "ultramarine";

const STATUSES: readonly ColorFamily[] = [
  { color: "oklch(58% 0.21 27)", kind: "status", name: "danger" },
  { color: "oklch(80% 0.16 80)", kind: "status", name: "warning" },
  { color: "oklch(60% 0.16 150)", kind: "status", name: "success" },
];

/** The colour system the editor's colours are made from, for an accent and a contrast. */
export const editorColorSystem = (
  accent: Accent,
  contrast: number
): ColorSystem => ({
  background: EDITOR_BACKGROUND,
  contrast,
  families: [
    { color: EDITOR_BACKGROUND, kind: "neutral", name: "neutral" },
    { ...PRIMARIES[accent], kind: "primary", name: "primary" },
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

type Theme = "light" | "dark";
const THEMES = ["light", "dark"] as const;

/** A colour variable of the editor: `--background`, `--muted-foreground`. */
export type EditorColor = keyof typeof ROLES | keyof typeof NEUTRAL_STEPS;
type EditorColors = Readonly<Record<EditorColor, string>>;

/** Every colour variable of the editor in each theme, for an accent and a contrast. */
export const editorColors = (
  accent: Accent,
  contrast: number
): Readonly<Record<Theme, EditorColors>> => {
  const system = editorColorSystem(accent, contrast);
  const tokens = new Map<string, Token>(
    colorTokensOf(system, "simple")
      .flatMap((g) => g.tokens)
      .map((t) => [t.name, t])
  );
  const neutral = palettesOf(system).get("neutral");
  const inTheme = (theme: Theme): EditorColors => {
    const colorOf = (role: string) => {
      const t = tokens.get(role);
      const value = theme === "dark" ? (t?.values?.dark ?? t?.value) : t?.value;
      return typeof value === "string" ? value : "";
    };
    // Every key of both tables, each with its colour.
    return {
      ...Object.fromEntries(
        Object.entries(ROLES).map(([name, role]) => [name, colorOf(role)])
      ),
      ...Object.fromEntries(
        Object.entries(NEUTRAL_STEPS).map(([name, step]) => [
          name,
          neutral ? cssOf(neutral[theme][step]) : "",
        ])
      ),
    } as Record<EditorColor, string>;
  };
  return { dark: inTheme("dark"), light: inTheme("light") };
};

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

/** Every colour variable of the editor for an accent and a contrast, as a stylesheet. */
export const editorColorsCss = (
  accent: Accent,
  contrast: number,
  selectors: ThemeSelectors = PERSON_SELECTORS
): string => {
  const colors = editorColors(accent, contrast);
  return THEMES.map((theme) => block(selectors[theme], colors[theme])).join(
    "\n"
  );
};

/** `theme.css`: the default accent at the default contrast, before the person's preferences. */
export const editorThemeCss = (): string =>
  [
    "/* Made from the editor's colour system by lib/editor-theme.ts: `pnpm --filter @ultrapaint/web theme` writes it again. */\n",
    editorColorsCss(DEFAULT_ACCENT, EDITOR_CONTRAST.default, DEFAULT_SELECTORS),
  ].join("\n");
