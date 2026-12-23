/**
 * What the default looks are written with (`defaults.ts`, ADR 0015): a look's shape, and what its
 * families share: a popup's surface, a field's box, a state's colours.
 */
import type {
  PartStyle,
  PartStyles,
  SystemComponentFile,
} from "@ultrapaint/contracts/components";
import type { Sides } from "@ultrapaint/contracts/document";

/** The same length above and below, and the same on either side. */
export const pad = (
  block: string | number,
  inline: string | number
): Sides => ({
  bottom: block,
  left: inline,
  right: inline,
  top: block,
});
export const line = (color: string): PartStyle["border"] => ({
  color,
  width: "1px",
});

/** The shadow of what opens over the page: the overlay level's, as the design system lists it. */
export const POPUP_SHADOW = "$shadow-lg";
export const ROUND = "9999px";

/**
 * A popup's surface: a select's, a menu's, a popover's, edged as a dialog and a toast are, in the
 * colour variables named from `at` (`menu-fill`), which `popupColors` points at their roles.
 */
export const popup = (at: string): PartStyle => ({
  border: line(`$${at}-border`),
  color: `$${at}-text`,
  fill: `$${at}-fill`,
  fontSize: "0.875rem",
  radius: "$radius-md",
  shadow: POPUP_SHADOW,
});
export const popupColors = (at: string): Colors => ({
  [`${at}-border`]: "color-border",
  [`${at}-fill`]: "color-popover",
  [`${at}-text`]: "color-popover-foreground",
});
/** An item of a list to pick from or of a menu. */
export const item: PartStyle = {
  gap: "0.5rem",
  padding: pad("0.375rem", "0.5rem"),
  radius: "$radius-sm",
};
/** The keys at the end of a command or of a menu's item, `color` their variable. */
export const shortcut = (color: string): PartStyle => ({
  color,
  fontSize: "0.75rem",
});
/** A field's label and the box a value is typed or chosen in. */
export const label = (at: string): PartStyle => ({
  color: `$${at}-label-text`,
  fontSize: "0.875rem",
  fontWeight: 500,
});
export const field = (at: string): PartStyle => ({
  border: line(`$${at}-border`),
  color: `$${at}-text`,
  fill: "transparent",
  fontSize: "0.875rem",
  radius: "$radius-md",
});
/** A field's colours: its label, its edge, its text, its focus ring and its edge when wrong. */
export const fieldColors = (at: string): Colors => ({
  [`${at}-border`]: "color-input",
  [`${at}-border-invalid`]: "color-destructive",
  [`${at}-label-text`]: "color-foreground",
  [`${at}-ring`]: "color-ring",
  [`${at}-text`]: "color-foreground",
});

/** The role each colour variable of a look reads, by the variable's name (ADR 0013). */
export type Colors = Readonly<Record<string, string>>;

export interface Look {
  readonly base: PartStyles;
  readonly colors: Colors;
  readonly states?: SystemComponentFile["states"];
  readonly variantStates?: SystemComponentFile["variantStates"];
  readonly variants?: SystemComponentFile["variants"];
}

/** A field's ring while it has the focus or its popup is open, in its `-ring` variable. */
export const ring = (at: string): PartStyle => ({
  border: { color: `$${at}-ring` },
  shadow: `0 0 0 3px color-mix(in oklab, var(--${at}-ring) 35%, transparent)`,
});
/**
 * An item of a list to pick from or of a menu while the pointer or the keys are on it, or a quiet button while
 * the pointer is: filled and set in the variables `-fill-<state>` and `-text-<state>`.
 */
export const accented = (at: string, state = "highlighted"): PartStyle => ({
  color: `$${at}-text-${state}`,
  fill: `$${at}-fill-${state}`,
});
/** The roles of `accented`'s variables: the accent and the text on it. */
export const accentColors = (at: string, state = "highlighted"): Colors => ({
  [`${at}-fill-${state}`]: "color-accent",
  [`${at}-text-${state}`]: "color-accent-foreground",
});
/** The line around a button of a bar or of a list of steps while the keys are on it. */
export const focused = (at: string): PartStyle => ({
  shadow: `0 0 0 2px var(--${at}-ring)`,
});
/** A field that cannot be used. */
export const UNUSABLE: PartStyle = { opacity: 0.5 };
/** A field drawn as wrong. */
export const wrong = (at: string): PartStyle => ({
  border: { color: `$${at}-border-invalid` },
});

/**
 * The look of a field of one line under its label, as tall as a control of its size: its box is
 * `part`, its colours are `at`'s (`fieldColors`), with what else it draws.
 */
export const fieldLook = (
  at: string,
  part: string,
  others: PartStyles = {}
): Omit<Look, "colors"> => ({
  base: {
    "field-label": label(at),
    [part]: { ...field(at), height: "2.25rem", padding: pad(0, "0.75rem") },
    root: { gap: "0.375rem" },
    ...others,
  },
  states: {
    disabled: Object.fromEntries(
      [part, ...Object.keys(others)].map((slot) => [slot, UNUSABLE])
    ),
    focus: { [part]: ring(at) },
    invalid: { [part]: wrong(at) },
  },
  variants: {
    size: {
      lg: { [part]: { height: "2.75rem" } },
      sm: { [part]: { height: "2rem" } },
    },
  },
});

/** A part filled with a variable and set in another, borderless as a badge's base is. */
export const filledWith = (at: string): PartStyles => ({
  root: { color: `$${at}-text`, fill: `$${at}-fill` },
});
/** The roles of a fill and the text on it: `color-success` and `color-success-foreground`. */
export const filledColors = (at: string, role: string): Colors => ({
  [`${at}-fill`]: role,
  [`${at}-text`]: `${role}-foreground`,
});
