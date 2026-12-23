import type { PartStyle, PartStyles } from "@ultrapaint/contracts/components";
import {
  accentColors,
  accented,
  type Colors,
  filledColors,
  item,
  type Look,
  line,
  POPUP_SHADOW,
  pad,
  popup,
  popupColors,
  ROUND,
  shortcut,
} from "../looks-kit.ts";

/** The surface that lies over the page, named `at`, and its parts: a dialog, an alert dialog, a drawer. */
const overPage = (at: string): PartStyles => ({
  [at]: {
    border: line(`$${at}-border`),
    color: `$${at}-text`,
    fill: `$${at}-fill`,
    gap: "1rem",
    padding: "1.5rem",
    radius: "$radius-lg",
    shadow: POPUP_SHADOW,
  },
  [`${at}-backdrop`]: { fill: "rgb(0 0 0 / 0.5)" },
  [`${at}-content`]: { gap: "0.75rem" },
  [`${at}-description`]: {
    color: `$${at}-description-text`,
    fontSize: "0.875rem",
  },
  [`${at}-footer`]: { gap: "0.5rem" },
  [`${at}-header`]: { gap: "0.5rem" },
  [`${at}-title`]: { fontSize: "1.125rem", fontWeight: 600 },
});
const overPageColors = (at: string): Colors => ({
  [`${at}-border`]: "color-border",
  [`${at}-description-text`]: "color-muted-foreground",
  [`${at}-fill`]: "color-background",
  [`${at}-text`]: "color-foreground",
});
/** The cross in its corner. */
const closer = (at: string): PartStyle => ({
  color: `$${at}-text`,
  fill: "transparent",
  height: "1.75rem",
  radius: "$radius-sm",
  width: "1.75rem",
});
const closerColors = (at: string): Colors => ({
  ...accentColors(at, "hover"),
  [`${at}-text`]: "color-muted-foreground",
});
/** An alert dialog's answers, the size of a Button. */
const answer: PartStyle = {
  border: line("transparent"),
  fontSize: "0.875rem",
  fontWeight: 500,
  height: "2.25rem",
  padding: pad(0, "1rem"),
  radius: "$radius-md",
};

export const OVERLAYS_LOOKS: Readonly<Record<string, Look>> = {
  AlertDialog: {
    base: {
      ...overPage("alert-dialog"),
      "alert-dialog-action": {
        ...answer,
        color: "$alert-dialog-action-text",
        fill: "$alert-dialog-action-fill",
      },
      "alert-dialog-cancel": {
        ...answer,
        border: line("$alert-dialog-cancel-border"),
        color: "$alert-dialog-cancel-text",
        fill: "$alert-dialog-cancel-fill",
      },
    },
    colors: {
      ...overPageColors("alert-dialog"),
      ...filledColors("alert-dialog-action", "color-primary"),
      "alert-dialog-action-fill-hover": "color-primary-hover",
      ...accentColors("alert-dialog-cancel", "hover"),
      "alert-dialog-cancel-border": "color-input",
      "alert-dialog-cancel-fill": "color-background",
      "alert-dialog-cancel-text": "color-foreground",
      ...filledColors("alert-dialog-destructive", "color-destructive"),
      "alert-dialog-destructive-fill-hover": "color-destructive-hover",
    },
    states: {
      hover: {
        "alert-dialog-action": { fill: "$alert-dialog-action-fill-hover" },
        "alert-dialog-cancel": accented("alert-dialog-cancel", "hover"),
      },
    },
    variantStates: {
      variant: {
        destructive: {
          hover: {
            "alert-dialog-action": {
              fill: "$alert-dialog-destructive-fill-hover",
            },
          },
        },
      },
    },
    variants: {
      variant: {
        destructive: {
          "alert-dialog-action": {
            color: "$alert-dialog-destructive-text",
            fill: "$alert-dialog-destructive-fill",
          },
        },
      },
    },
  },
  Dialog: {
    base: { ...overPage("dialog"), "dialog-close": closer("dialog-close") },
    colors: {
      ...overPageColors("dialog"),
      ...closerColors("dialog-close"),
    },
    states: { hover: { "dialog-close": accented("dialog-close", "hover") } },
  },
  Drawer: {
    base: {
      ...overPage("drawer"),
      "drawer-close": closer("drawer-close"),
      "drawer-handle": {
        fill: "$drawer-handle",
        height: "0.25rem",
        radius: ROUND,
        width: "2.5rem",
      },
    },
    colors: {
      ...overPageColors("drawer"),
      ...closerColors("drawer-close"),
      "drawer-handle": "color-border",
    },
    states: { hover: { "drawer-close": accented("drawer-close", "hover") } },
  },
  HoverCard: {
    base: {
      "hover-card": { ...popup("hover-card"), padding: "1rem", width: "20rem" },
      "hover-card-content": { gap: "0.5rem" },
    },
    colors: popupColors("hover-card"),
  },
  Menu: {
    base: {
      "menu-item": item,
      "menu-popup": { ...popup("menu"), padding: "0.25rem" },
      "menu-separator": { fill: "$menu-separator", height: "1px" },
      "menu-shortcut": shortcut("$menu-shortcut-text"),
    },
    colors: {
      ...accentColors("menu-item"),
      ...popupColors("menu"),
      "menu-separator": "color-border",
      "menu-shortcut-text": "color-muted-foreground",
    },
    states: { highlighted: { "menu-item": accented("menu-item") } },
  },
  Popover: {
    base: {
      popover: { ...popup("popover"), padding: "1rem", width: "18rem" },
      "popover-content": { gap: "0.5rem" },
      "popover-title": { fontSize: "0.9375rem", fontWeight: 600 },
    },
    colors: popupColors("popover"),
  },
  Toast: {
    base: {
      root: {
        border: line("$toast-border"),
        color: "$toast-text",
        fill: "$toast-fill",
        fontSize: "0.875rem",
        gap: "0.25rem",
        padding: pad("0.875rem", "1rem"),
        radius: "$radius-lg",
        shadow: POPUP_SHADOW,
      },
      "toast-action": { gap: "0.5rem" },
      "toast-description": { opacity: 0.85 },
      "toast-title": { fontWeight: 600 },
    },
    colors: {
      ...popupColors("toast"),
      ...filledColors("toast-destructive", "color-destructive"),
    },
    variants: {
      variant: {
        destructive: {
          root: {
            border: { color: "transparent" },
            color: "$toast-destructive-text",
            fill: "$toast-destructive-fill",
          },
        },
      },
    },
  },
  Tooltip: {
    base: {
      tooltip: {
        color: "$tooltip-text",
        fill: "$tooltip-fill",
        fontSize: "0.75rem",
        padding: pad("0.375rem", "0.625rem"),
        radius: "$radius-sm",
      },
    },
    colors: filledColors("tooltip", "color-primary"),
  },
};
