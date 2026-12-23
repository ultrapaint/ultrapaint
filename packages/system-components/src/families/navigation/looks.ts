import type { PartStyle } from "@ultrapaint/contracts/components";
import {
  accentColors,
  accented,
  filledColors,
  focused,
  type Look,
  line,
  pad,
  ROUND,
  UNUSABLE,
} from "../looks-kit.ts";

/** A button of the family: a page, a step either way, a tool. */
const button = (at: string): PartStyle => ({
  color: `$${at}-text`,
  fill: "transparent",
  fontSize: "0.875rem",
  fontWeight: 500,
  height: "2.25rem",
  radius: "$radius-md",
});

const pageStep: PartStyle = {
  ...button("pagination"),
  gap: "0.25rem",
  padding: pad(0, "0.75rem"),
};
const stepAction: PartStyle = {
  ...button("stepper-previous"),
  border: line("transparent"),
  padding: pad(0, "1rem"),
};

export const NAVIGATION_LOOKS: Readonly<Record<string, Look>> = {
  Pagination: {
    base: {
      "pagination-ellipsis": { color: "$pagination-ellipsis-text" },
      "pagination-link": {
        ...button("pagination"),
        border: line("transparent"),
        padding: pad(0, "0.5rem"),
      },
      "pagination-list": { gap: "0.25rem" },
      "pagination-next": pageStep,
      "pagination-previous": pageStep,
    },
    colors: {
      ...accentColors("pagination", "hover"),
      "pagination-border-active": "color-input",
      "pagination-ellipsis-text": "color-muted-foreground",
      "pagination-ring": "color-ring",
      "pagination-text": "color-foreground",
    },
    states: {
      active: {
        "pagination-link": { border: { color: "$pagination-border-active" } },
      },
      disabled: {
        "pagination-link": UNUSABLE,
        "pagination-next": UNUSABLE,
        "pagination-previous": UNUSABLE,
      },
      focus: {
        "pagination-link": focused("pagination"),
        "pagination-next": focused("pagination"),
        "pagination-previous": focused("pagination"),
      },
      hover: {
        "pagination-link": accented("pagination", "hover"),
        "pagination-next": accented("pagination", "hover"),
        "pagination-previous": accented("pagination", "hover"),
      },
    },
  },
  Stepper: {
    base: {
      root: { direction: "column", gap: "1.5rem" },
      "stepper-description": {
        color: "$stepper-description-text",
        fontSize: "0.8125rem",
        fontWeight: 400,
      },
      "stepper-indicator": {
        border: line("$stepper-border"),
        color: "$stepper-text",
        fontSize: "0.8125rem",
        height: "1.75rem",
        radius: ROUND,
        width: "1.75rem",
      },
      "stepper-list": { direction: "row", gap: "0.75rem" },
      "stepper-next": {
        ...stepAction,
        color: "$stepper-next-text",
        fill: "$stepper-next-fill",
      },
      "stepper-panel": { gap: "0.75rem" },
      "stepper-previous": {
        ...stepAction,
        border: line("$stepper-previous-border"),
      },
      "stepper-separator": { fill: "$stepper-border" },
      "stepper-trigger": {
        color: "$stepper-text",
        fontSize: "0.875rem",
        fontWeight: 500,
        gap: "0.625rem",
        radius: "$radius-sm",
      },
    },
    colors: {
      ...filledColors("stepper-checked", "color-primary"),
      ...filledColors("stepper-next", "color-primary"),
      ...accentColors("stepper-previous", "hover"),
      "stepper-border": "color-border",
      "stepper-border-active": "color-primary",
      "stepper-description-text": "color-muted-foreground",
      "stepper-next-fill-hover": "color-primary-hover",
      "stepper-previous-border": "color-input",
      "stepper-previous-text": "color-foreground",
      "stepper-ring": "color-ring",
      "stepper-text": "color-muted-foreground",
      "stepper-text-active": "color-foreground",
    },
    states: {
      active: {
        "stepper-indicator": {
          border: { color: "$stepper-border-active" },
          color: "$stepper-text-active",
        },
        "stepper-trigger": { color: "$stepper-text-active" },
      },
      checked: {
        "stepper-indicator": {
          border: { color: "$stepper-border-active" },
          color: "$stepper-checked-text",
          fill: "$stepper-checked-fill",
        },
        "stepper-separator": { fill: "$stepper-border-active" },
        "stepper-trigger": { color: "$stepper-text-active" },
      },
      disabled: { "stepper-next": UNUSABLE, "stepper-previous": UNUSABLE },
      focus: {
        "stepper-next": focused("stepper"),
        "stepper-previous": focused("stepper"),
        "stepper-trigger": focused("stepper"),
      },
      hover: {
        "stepper-next": { fill: "$stepper-next-fill-hover" },
        "stepper-previous": accented("stepper-previous", "hover"),
        "stepper-trigger": { color: "$stepper-text-active" },
      },
    },
    variants: {
      orientation: {
        vertical: {
          root: { direction: "row", gap: "2.5rem" },
          "stepper-list": { direction: "column", gap: "0.5rem" },
        },
      },
    },
  },
  Tabs: {
    base: {
      root: { gap: "1rem" },
      tab: {
        color: "$tabs-text",
        fontSize: "0.875rem",
        fontWeight: 500,
        padding: pad("0.5rem", "0.75rem"),
      },
      "tab-panel": { gap: "0.75rem" },
      "tabs-indicator": { fill: "$tabs-indicator", height: "2px" },
      "tabs-list": {
        border: { color: "$tabs-border", width: "0 0 1px 0" },
        gap: "0.25rem",
      },
    },
    colors: {
      "tabs-border": "color-border",
      "tabs-indicator": "color-primary",
      "tabs-text": "color-muted-foreground",
      "tabs-text-active": "color-foreground",
      "tabs-text-hover": "color-foreground",
    },
    states: {
      active: { tab: { color: "$tabs-text-active" } },
      hover: { tab: { color: "$tabs-text-hover" } },
    },
  },
  Toolbar: {
    base: {
      root: {
        border: line("$toolbar-border"),
        direction: "row",
        fill: "$toolbar-fill",
        gap: "0.125rem",
        padding: "0.25rem",
        radius: "$radius-md",
      },
      "toolbar-button": {
        ...button("toolbar"),
        gap: "0.5rem",
        height: "2rem",
        padding: pad(0, "0.625rem"),
        radius: "$radius-sm",
      },
      "toolbar-separator": { fill: "$toolbar-border" },
    },
    colors: {
      ...accentColors("toolbar", "hover"),
      "toolbar-border": "color-border",
      "toolbar-fill": "color-background",
      "toolbar-ring": "color-ring",
      "toolbar-text": "color-foreground",
    },
    states: {
      disabled: { "toolbar-button": UNUSABLE },
      focus: { "toolbar-button": focused("toolbar") },
      hover: { "toolbar-button": accented("toolbar", "hover") },
    },
    variants: { orientation: { vertical: { root: { direction: "column" } } } },
  },
};
