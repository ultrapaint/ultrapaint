import {
  accentColors,
  accented,
  filledColors,
  item,
  type Look,
  line,
  POPUP_SHADOW,
  pad,
  popup,
  popupColors,
} from "../looks-kit.ts";

export const OVERLAYS_LOOKS: Readonly<Record<string, Look>> = {
  Dialog: {
    base: {
      dialog: {
        border: line("$dialog-border"),
        color: "$dialog-text",
        fill: "$dialog-fill",
        gap: "1rem",
        padding: "1.5rem",
        radius: "$radius-lg",
        shadow: POPUP_SHADOW,
      },
      "dialog-backdrop": { fill: "rgb(0 0 0 / 0.5)" },
      "dialog-close": {
        color: "$dialog-close-text",
        fill: "transparent",
        height: "1.75rem",
        radius: "$radius-sm",
        width: "1.75rem",
      },
      "dialog-content": { gap: "0.75rem" },
      "dialog-description": {
        color: "$dialog-description-text",
        fontSize: "0.875rem",
      },
      "dialog-footer": { gap: "0.5rem" },
      "dialog-header": { gap: "0.5rem" },
      "dialog-title": { fontSize: "1.125rem", fontWeight: 600 },
    },
    colors: {
      "dialog-border": "color-border",
      ...accentColors("dialog-close", "hover"),
      "dialog-close-text": "color-muted-foreground",
      "dialog-description-text": "color-muted-foreground",
      "dialog-fill": "color-background",
      "dialog-text": "color-foreground",
    },
    states: { hover: { "dialog-close": accented("dialog-close", "hover") } },
  },
  Menu: {
    base: {
      "menu-item": item,
      "menu-popup": { ...popup("menu"), padding: "0.25rem" },
      "menu-separator": { fill: "$menu-separator", height: "1px" },
    },
    colors: {
      ...accentColors("menu-item"),
      ...popupColors("menu"),
      "menu-separator": "color-border",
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
