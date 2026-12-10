/**
 * The editor's own colours (ADR 0013), made the way a design system's are from a background: the
 * page's colour, the primary and a contrast make every role, in the light theme and its dark
 * twin. The person's accent is the primary, and More contrast a higher contrast. `theme.css` is
 * this module's stylesheet, written by `pnpm --filter @ultrapaint/web theme`; a test holds the two
 * equal. The canvas's own colours (a selection, an agent, the boards) are not made here: they are
 * the canvas's language, never the panels'. Pure.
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
 * How far surfaces, edges and text stand from the page: the foreground at 15:1 or more, muted
 * text about 7:1 and faint text about 4:1 by default; with More contrast, every level firmer.
 */
export const EDITOR_CONTRAST = { default: 45, more: 70 } as const;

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
const ACCENT_ORDER: readonly Accent[] = [
  "ultramarine",
  "teal",
  "green",
  "orange",
  "graphite",
];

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
type Variables = Readonly<Record<string, string>>;

/** A colour variable of the editor: `--background`, `--muted-foreground`. */
export type EditorColor = keyof typeof ROLES | keyof typeof NEUTRAL_STEPS;

/** Every colour variable of the editor in a theme, for an accent and a contrast. */
export const editorColors = (
  accent: Accent,
  contrast: number,
  theme: Theme
): Readonly<Record<EditorColor, string>> => {
  const system = editorColorSystem(accent, contrast);
  const tokens = new Map<string, Token>(
    colorTokensOf(system, "simple")
      .flatMap((g) => g.tokens)
      .map((t) => [t.name, t])
  );
  const colorOf = (role: string) => {
    const t = tokens.get(role);
    const value = theme === "dark" ? (t?.values?.dark ?? t?.value) : t?.value;
    return typeof value === "string" ? value : "";
  };
  const neutral = palettesOf(system).get("neutral");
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

const SCHEME: Readonly<Record<Theme, string>> = {
  dark: ":root.dark",
  light: ":root:not(.dark)",
};

const block = (selector: string, variables: Variables) => {
  const lines = Object.keys(variables)
    .sort()
    .map((name) => `  --${name}: ${variables[name]};`);
  return lines.length === 0 ? "" : `${selector} {\n${lines.join("\n")}\n}\n`;
};

/** What `next` sets that `under` does not already. */
const changed = (next: Variables, under: Variables): Variables =>
  Object.fromEntries(
    Object.entries(next).filter(([name, value]) => under[name] !== value)
  );

/**
 * The editor's colour stylesheet: the default accent at the default contrast on the root and in
 * `.dark`, then what More contrast changes, what each other accent changes, and what each accent
 * changes with More contrast, each in each theme.
 */
export const editorThemeCss = (): string => {
  const colors = (accent: Accent, more: boolean, theme: Theme) =>
    editorColors(
      accent,
      more ? EDITOR_CONTRAST.more : EDITOR_CONTRAST.default,
      theme
    );
  const parts = [
    "/* Made from the editor's colour system by lib/editor-theme.ts: `pnpm --filter @ultrapaint/web theme` writes it again. */\n",
    block(":root", colors(DEFAULT_ACCENT, false, "light")),
    block(".dark", colors(DEFAULT_ACCENT, false, "dark")),
  ];
  for (const theme of ["light", "dark"] as const) {
    const base = colors(DEFAULT_ACCENT, false, theme);
    const more = colors(DEFAULT_ACCENT, true, theme);
    parts.push(
      block(`${SCHEME[theme]}[data-contrast="more"]`, changed(more, base))
    );
    for (const accent of ACCENT_ORDER.filter((a) => a !== DEFAULT_ACCENT)) {
      const own = colors(accent, false, theme);
      parts.push(
        block(`${SCHEME[theme]}[data-accent="${accent}"]`, changed(own, base)),
        block(
          `${SCHEME[theme]}[data-accent="${accent}"][data-contrast="more"]`,
          changed(colors(accent, true, theme), {
            ...base,
            ...changed(more, base),
            ...changed(own, base),
          })
        )
      );
    }
  }
  return parts.filter((part) => part !== "").join("\n");
};
