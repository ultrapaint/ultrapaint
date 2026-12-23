import type { PartStyle } from "@ultrapaint/contracts/components";
import {
  accentColors,
  accented,
  field,
  fieldColors,
  item,
  type Look,
  label,
  line,
  POPUP_SHADOW,
  pad,
  popup,
  popupColors,
  ring,
  UNUSABLE,
  wrong,
} from "../looks-kit.ts";

/** The keys at the end of an item, and a list's word for nothing found, `color` their variable. */
const shortcut = (color: string): PartStyle => ({ color, fontSize: "0.75rem" });
const empty = (color: string): PartStyle => ({
  color,
  fontSize: "0.875rem",
  padding: pad("0.375rem", "0.5rem"),
});
/** The line around what the keys are on in a bar. */
const focused = (at: string): PartStyle => ({
  shadow: `0 0 0 2px var(--${at}-ring)`,
});

export const MENUS_LOOKS: Readonly<Record<string, Look>> = {
  Command: {
    base: {
      command: {
        border: line("$command-border"),
        color: "$command-text",
        fill: "$command-fill",
        fontSize: "0.875rem",
        radius: "$radius-lg",
      },
      "command-backdrop": { fill: "rgb(0 0 0 / 0.5)" },
      "command-dialog": { radius: "$radius-lg", shadow: POPUP_SHADOW },
      "command-empty": {
        ...empty("$command-empty-text"),
        padding: pad("1.5rem", "0.75rem"),
      },
      "command-group-label": {
        color: "$command-label-text",
        fontSize: "0.75rem",
        fontWeight: 500,
        padding: pad("0.375rem", "0.5rem"),
      },
      "command-input": {
        border: { color: "$command-line", width: "0 0 1px 0" },
        color: "$command-text",
        fill: "transparent",
        fontSize: "0.875rem",
        height: "2.75rem",
        padding: pad(0, "0.875rem"),
      },
      "command-input-icon": { color: "$command-icon" },
      "command-item": item,
      "command-list": { padding: "0.25rem" },
      "command-separator": { fill: "$command-separator", height: "1px" },
      "command-shortcut": shortcut("$command-shortcut-text"),
    },
    colors: {
      ...accentColors("command-item"),
      ...popupColors("command"),
      "command-empty-text": "color-muted-foreground",
      "command-icon": "color-muted-foreground",
      "command-label-text": "color-muted-foreground",
      "command-line": "color-border",
      "command-line-focus": "color-ring",
      "command-separator": "color-border",
      "command-shortcut-text": "color-muted-foreground",
    },
    states: {
      focus: { "command-input": { border: { color: "$command-line-focus" } } },
      highlighted: { "command-item": accented("command-item") },
    },
  },
  Menubar: {
    base: {
      "menubar-item": item,
      "menubar-popup": { ...popup("menubar"), padding: "0.25rem" },
      "menubar-separator": { fill: "$menubar-separator", height: "1px" },
      "menubar-shortcut": shortcut("$menubar-shortcut-text"),
      "menubar-trigger": {
        color: "$menubar-text",
        fill: "transparent",
        fontSize: "0.875rem",
        fontWeight: 500,
        padding: pad("0.25rem", "0.625rem"),
        radius: "$radius-sm",
      },
      root: {
        border: line("$menubar-border"),
        fill: "$menubar-fill",
        gap: "0.125rem",
        padding: "0.25rem",
        radius: "$radius-md",
      },
    },
    colors: {
      ...accentColors("menubar-item"),
      ...accentColors("menubar-trigger", "hover"),
      ...accentColors("menubar-trigger", "open"),
      ...popupColors("menubar"),
      "menubar-ring": "color-ring",
      "menubar-separator": "color-border",
      "menubar-shortcut-text": "color-muted-foreground",
    },
    states: {
      focus: { "menubar-trigger": focused("menubar") },
      highlighted: { "menubar-item": accented("menubar-item") },
      hover: { "menubar-trigger": accented("menubar-trigger", "hover") },
      open: { "menubar-trigger": accented("menubar-trigger", "open") },
    },
  },
  NavigationMenu: {
    base: {
      "navigation-menu-icon": { color: "$navigation-menu-icon" },
      "navigation-menu-link": {
        color: "$navigation-menu-text",
        padding: pad("0.5rem", "0.75rem"),
        radius: "$radius-sm",
      },
      "navigation-menu-list": { gap: "0.25rem" },
      "navigation-menu-popup": {
        ...popup("navigation-menu"),
        padding: "0.25rem",
        width: "14rem",
      },
      "navigation-menu-trigger": {
        color: "$navigation-menu-trigger-text",
        fill: "transparent",
        fontSize: "0.875rem",
        fontWeight: 500,
        gap: "0.25rem",
        height: "2.25rem",
        padding: pad(0, "0.75rem"),
        radius: "$radius-md",
      },
    },
    colors: {
      ...accentColors("navigation-menu", "hover"),
      ...accentColors("navigation-menu", "open"),
      ...popupColors("navigation-menu"),
      "navigation-menu-fill-active": "color-muted",
      "navigation-menu-icon": "color-muted-foreground",
      "navigation-menu-ring": "color-ring",
      "navigation-menu-text-active": "color-foreground",
      "navigation-menu-trigger-text": "color-foreground",
    },
    states: {
      active: {
        "navigation-menu-link": accented("navigation-menu", "active"),
        "navigation-menu-trigger": accented("navigation-menu", "active"),
      },
      focus: {
        "navigation-menu-link": focused("navigation-menu"),
        "navigation-menu-trigger": focused("navigation-menu"),
      },
      hover: {
        "navigation-menu-link": accented("navigation-menu", "hover"),
        "navigation-menu-trigger": accented("navigation-menu", "hover"),
      },
      open: { "navigation-menu-trigger": accented("navigation-menu", "open") },
    },
  },
  TriggerMenu: {
    base: {
      "field-label": label("trigger-menu"),
      root: { gap: "0.375rem" },
      "trigger-menu-empty": empty("$trigger-menu-empty-text"),
      "trigger-menu-input": {
        ...field("trigger-menu"),
        padding: pad("0.5rem", "0.75rem"),
      },
      "trigger-menu-item": item,
      "trigger-menu-popup": {
        ...popup("trigger-menu-popup"),
        padding: "0.25rem",
      },
    },
    colors: {
      ...accentColors("trigger-menu-item"),
      ...fieldColors("trigger-menu"),
      ...popupColors("trigger-menu-popup"),
      "trigger-menu-empty-text": "color-muted-foreground",
    },
    states: {
      disabled: { "trigger-menu-input": UNUSABLE },
      focus: { "trigger-menu-input": ring("trigger-menu") },
      highlighted: { "trigger-menu-item": accented("trigger-menu-item") },
      invalid: { "trigger-menu-input": wrong("trigger-menu") },
    },
  },
};
