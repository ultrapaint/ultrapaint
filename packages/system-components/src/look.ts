/**
 * The system components' default look (ADR 0015), in a layer of its own so that the
 * project's looks (unlayered) and a node's own style win over it. What a part looks like is data:
 * each system component's default file (`defaults.ts`), drawn by `lookCss` over the design
 * system's tokens, each with a neutral value of its own for a design that does not set it. What a
 * file cannot say is written here, after it: layout and positioning, a dialog's sheet on a narrow
 * frame, animations and a focus outline. What a state does to a part, in every variant or in one
 * (a button's hover), is the files'.
 *
 * What a pointer does (`:hover`, ui-sdk's `data-highlighted`) shows only in a frame that runs:
 * a designed frame is inert and takes no pointer, and a state shows there only when the design
 * pins it (`data-ed-state`). Responsive parts answer the frame's width (`@container ed-frame`),
 * not the window's. A rule here that changes what a look sets is as specific as the look's rule,
 * which it follows.
 */

import {
  type ComponentFile,
  systemComponentsIn,
} from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import { themeSelector } from "@ultrapaint/contracts/themes";
import {
  lookCss,
  lookLineHeightsCss,
} from "@ultrapaint/design-document/component-look";
import { makeStyleContext } from "@ultrapaint/design-document/css";
import { designTokenCss } from "@ultrapaint/design-document/tokens";
import { looksOf, SYSTEM_DEFAULTS } from "./defaults.ts";
import { BASICS_LAYOUT } from "./families/basics/layout.ts";
import { CHOICES_LAYOUT } from "./families/choices/layout.ts";
import { CONTENT_LAYOUT } from "./families/content/layout.ts";
import { DATES_LAYOUT } from "./families/dates/layout.ts";
import { FIELDS_LAYOUT } from "./families/fields/layout.ts";
import { MENUS_LAYOUT } from "./families/menus/layout.ts";
import { NAVIGATION_LAYOUT } from "./families/navigation/layout.ts";
import { OVERLAYS_LAYOUT } from "./families/overlays/layout.ts";
import { PANES_LAYOUT } from "./families/panes/layout.ts";
import { PICKERS_LAYOUT } from "./families/pickers/layout.ts";
import { lineHeightOf } from "./type-scale.ts";

/**
 * The status roles Badge's `warning`, `success` and `info` draw with (ADR 0015), each a fill and
 * the text on it at 4.5:1 or more in both themes: a design system without them draws them in
 * these, and the editor's Problems names the ones a placed member needs.
 */
export const STATUS_COLORS: readonly {
  readonly dark: string;
  readonly light: string;
  readonly name: string;
}[] = [
  { dark: "#fbbf24", light: "#f59e0b", name: "color-warning" },
  { dark: "#451a03", light: "#451a03", name: "color-warning-foreground" },
  { dark: "#22c55e", light: "#15803d", name: "color-success" },
  { dark: "#052e16", light: "#ffffff", name: "color-success-foreground" },
  { dark: "#60a5fa", light: "#2563eb", name: "color-info" },
  { dark: "#172554", light: "#ffffff", name: "color-info-foreground" },
];

/**
 * The colours every design draws with until it says otherwise, in the light theme and the dark:
 * the neutral palette, which Design system's Color board draws for a project without a design
 * system (ADR 0016).
 */
export const NEUTRAL_COLORS: readonly {
  readonly dark: string;
  readonly light: string;
  readonly name: string;
}[] = [
  { dark: "#09090b", light: "#ffffff", name: "color-background" },
  { dark: "#fafafa", light: "#09090b", name: "color-foreground" },
  { dark: "#fafafa", light: "#18181b", name: "color-primary" },
  { dark: "#18181b", light: "#fafafa", name: "color-primary-foreground" },
  { dark: "#27272a", light: "#f4f4f5", name: "color-secondary" },
  { dark: "#fafafa", light: "#18181b", name: "color-secondary-foreground" },
  { dark: "#27272a", light: "#f4f4f5", name: "color-muted" },
  { dark: "#a1a1aa", light: "#71717a", name: "color-muted-foreground" },
  { dark: "#27272a", light: "#f4f4f5", name: "color-accent" },
  { dark: "#fafafa", light: "#18181b", name: "color-accent-foreground" },
  { dark: "#ef4444", light: "#dc2626", name: "color-destructive" },
  { dark: "#fafafa", light: "#ffffff", name: "color-destructive-foreground" },
  ...STATUS_COLORS,
  { dark: "#27272a", light: "#e4e4e7", name: "color-border" },
  { dark: "#3f3f46", light: "#e4e4e7", name: "color-input" },
  { dark: "#71717a", light: "#a1a1aa", name: "color-ring" },
  { dark: "#09090b", light: "#ffffff", name: "color-card" },
  { dark: "#fafafa", light: "#09090b", name: "color-card-foreground" },
  { dark: "#18181b", light: "#ffffff", name: "color-popover" },
  { dark: "#fafafa", light: "#09090b", name: "color-popover-foreground" },
];

/**
 * The shadows of the levels until the design says otherwise, which the looks name
 * (`$shadow-lg`, a popup's) and the default look lists (`default-look.ts`).
 */
export const NEUTRAL_SHADOWS: readonly {
  readonly name: string;
  readonly value: string;
}[] = [
  { name: "shadow-sm", value: "0 1px 2px 0 rgb(0 0 0 / 0.05)" },
  {
    name: "shadow-md",
    value: "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
  },
  {
    name: "shadow-lg",
    value: "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
  },
];

const neutralIn = (theme: "dark" | "light") =>
  NEUTRAL_COLORS.map((c) => `--${c.name}: ${c[theme]};`).join(" ");

/**
 * What every token the system components and a new canvas draw with is until the design says otherwise:
 * a neutral theme, so a project with no design system yet draws as one, on the frame's root
 * (`:host`). The design's own values (unlayered) win over these.
 */
const DEFAULT_TOKENS = `
  :host {
    ${neutralIn("light")}
    --radius-sm: 0.375rem; --radius-md: 0.5rem; --radius-lg: 0.75rem;
    ${NEUTRAL_SHADOWS.map((s) => `--${s.name}: ${s.value};`).join(" ")}
    --font-sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-family: var(--font-sans); line-height: 1.5; color: var(--color-foreground);
    -webkit-font-smoothing: antialiased;
  }
  ${themeSelector("dark")} {
    ${neutralIn("dark")}
  }
`;

/** The default looks as rules: what each part looks like, over the tokens. */
const DEFAULT_LOOK = lookCss(looksOf(SYSTEM_DEFAULTS), makeStyleContext(null));

/** The line height of each text of the default looks, which a layout's own wins over. */
const DEFAULT_LINE_HEIGHTS = lookLineHeightsCss(
  looksOf(SYSTEM_DEFAULTS),
  lineHeightOf(makeStyleContext(null))
);

export const SYSTEM_COMPONENTS_CSS = `
@layer system-components {
${DEFAULT_TOKENS}
  /* A control's text is the text around it, as an application's reset has it, not the browser's own. */
  :where([data-system], [data-system-portal], [data-system] *, [data-system-portal] *):where(button, input, textarea) { font: inherit; }
${DEFAULT_LINE_HEIGHTS}
${DEFAULT_LOOK}
  [data-system] { box-sizing: border-box; font-family: inherit; }
  [data-system] *, :is([data-slot="dialog-backdrop"], [data-slot="alert-dialog-backdrop"], [data-slot="drawer-backdrop"], [data-slot="command-backdrop"]), [data-system-portal], [data-system-portal] * { box-sizing: border-box; }

  /* ---- Triggers and popups ---- */
  [data-system="trigger"] { display: inline-flex; align-items: center; gap: 0.5rem; }
  [data-system-portal] { z-index: 50; outline: 0; }
  :where([data-system-popup], [data-slot="tooltip"]) { width: max-content; }
  [data-system-popup] {
    min-width: max(var(--anchor-width, 0px), 10rem); max-height: 20rem; overflow: auto;
    outline: 0; transform-origin: var(--transform-origin); transition: opacity 0.14s, scale 0.14s;
  }
  [data-system-popup]:is([data-starting-style], [data-ending-style]) { opacity: 0; scale: 0.96; }
  :is([data-slot="select-item"], [data-slot="menu-item"], [data-slot="listbox-item"], [data-slot="combobox-item"], [data-slot="autocomplete-item"], [data-slot="menubar-item"], [data-slot="command-item"], [data-slot="trigger-menu-item"]) {
    display: flex; align-items: center; cursor: default; outline: 0; user-select: none; position: relative;
  }
${BASICS_LAYOUT}
${FIELDS_LAYOUT}
${CHOICES_LAYOUT}
${PICKERS_LAYOUT}
${DATES_LAYOUT}
${NAVIGATION_LAYOUT}
${CONTENT_LAYOUT}
${PANES_LAYOUT}
${OVERLAYS_LAYOUT}
${MENUS_LAYOUT}
}
`;

/**
 * The design's stylesheet (ADRs 0013 and 0015): every token's value in every theme, and the looks of
 * the system components the project owns, unlayered over the default ones. The line height of a size a
 * look sets is in the default looks' layer, where a layout's own still wins over it. Made once per
 * look (`Preview.setLook`), not per frame.
 */
export const designCss = (
  components: readonly ComponentFile[],
  designSystem: DesignSystem | null
): string => {
  const looks = looksOf(systemComponentsIn(components));
  const ctx = makeStyleContext(designSystem);
  const lineHeights = lookLineHeightsCss(looks, lineHeightOf(ctx));
  return [
    designTokenCss(designSystem),
    lineHeights && `@layer system-components {\n${lineHeights}}`,
    lookCss(looks, ctx),
  ]
    .filter(Boolean)
    .join("\n\n");
};
