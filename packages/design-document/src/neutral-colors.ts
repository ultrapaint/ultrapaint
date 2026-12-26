/** The colours of the default look (ADR 0015), which a design is drawn in until it has its own. */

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
