/**
 * The paper under a page (ADR 0011). A page with no fill leaves its background to the application
 * (ADR 0017), and the paper stands in for it wherever the editor draws the page: white in a light
 * theme, and in a dark one the design's `color-background` in that theme, so that its light text
 * is read. It is the editor's alone: the document and the code say nothing of it. Whether a page
 * lies on it and what colour it is are decided here; the preview draws it.
 */
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { PageDefaults } from "@ultrapaint/contracts/pages";
import {
  defaultTheme,
  isDarkTheme,
  themeWord,
  valueInTheme,
} from "@ultrapaint/contracts/themes";
import { roleTokenOf } from "@ultrapaint/contracts/token-presets";
import { allTokens, variableOf } from "@ultrapaint/contracts/token-table";
import { resolveVars } from "@ultrapaint/contracts/token-value";
import { NEUTRAL_COLORS } from "./neutral-colors.ts";

/** The colour of a text that names none: its theme's, which every theme has a value for. */
export const TEXT_COLOR = "$color-foreground";

/** What lies under a design in a light theme, whatever the design's background is. */
export const LIGHT_PAPER = "#ffffff";

/** The colour of the paper in a dark theme, by its role. */
const BACKGROUND = "color-background";

/** The default look's dark colour for a variable, where it has one. */
const darkNeutral = (variable: string) =>
  NEUTRAL_COLORS.find((c) => variableOf(c.name) === variable)?.dark;

const isNamedDark = (theme: string) => themeWord(theme) === "dark";

/** The token a design system gives a role by, among those that have a value. */
const tokenOf = (ds: DesignSystem | null, role: string) =>
  ds
    ? roleTokenOf(
        ds,
        role,
        new Set(allTokens(ds).flatMap((t) => (t.value === "" ? [] : [t.name])))
      )
    : undefined;

/**
 * Whether the frames declare the design's colours for a theme: its default, one it lists or has a
 * value in (`designTokenCss`). In any other, the default look's for `dark` win over the design's.
 */
const declares = (ds: DesignSystem, theme: string) =>
  !isNamedDark(theme) ||
  theme === defaultTheme(ds) ||
  (ds.themes ?? []).includes(theme) ||
  allTokens(ds).some((t) => t.values?.[theme] !== undefined);

/**
 * The background in a dark theme: the design's, else the default look's dark one. A design's that
 * names a colour only the look has is the look's; one that names none there is, the look's
 * background.
 */
const darkBackground = (ds: DesignSystem | null, theme: string): string => {
  const token = tokenOf(ds, BACKGROUND);
  const value =
    ds && token !== undefined && declares(ds, theme)
      ? valueInTheme(ds, token, theme, { follow: true })
      : undefined;
  const found =
    value === undefined ? undefined : resolveVars(value, darkNeutral);
  return found === undefined || found.includes("var(")
    ? (darkNeutral(variableOf(BACKGROUND)) ?? "")
    : found;
};

/** The colour of the paper in `theme`: the design's background in a dark one, else white. */
export const paperIn = (ds: DesignSystem | null, theme: string): string =>
  isDarkTheme(theme) ? darkBackground(ds, theme) : LIGHT_PAPER;

/**
 * What is declared for a design drawn on the dark paper of a theme that is not `dark` by name
 * (`midnight-dark`): the default look's dark colours, for each the design system gives no value.
 * The look has them for `dark` alone, and its light ones would be dark text on dark paper.
 */
export const darkNeutrals = (
  ds: DesignSystem | null,
  theme: string
): Readonly<Record<string, string>> =>
  isDarkTheme(theme) && !isNamedDark(theme)
    ? Object.fromEntries(
        NEUTRAL_COLORS.flatMap(({ dark, name }) =>
          tokenOf(ds, name) === undefined ? [[variableOf(name), dark]] : []
        )
      )
    : {};

/**
 * Whether a page lies on dark paper: drawn in a dark theme, with no fill of its own nor of its
 * canvas's.
 */
export const onDarkPaper = (
  root: DesignNode | null,
  defaults: Pick<PageDefaults, "fill"> | undefined,
  theme: string
): boolean =>
  root?.type === "page" &&
  root.fill === undefined &&
  defaults?.fill === undefined &&
  isDarkTheme(theme);
