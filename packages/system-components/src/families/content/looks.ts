import type { PartStyle } from "@ultrapaint/contracts/components";
import {
  accentColors,
  accented,
  type Colors,
  focused,
  type Look,
  label,
  line,
  pad,
  ROUND,
  UNUSABLE,
} from "../looks-kit.ts";

/** What is pressed to open a section or a collapsible: a line of text and its arrow. */
const opener = (at: string): PartStyle => ({
  color: `$${at}-text`,
  fontSize: "0.875rem",
  fontWeight: 500,
  gap: "0.75rem",
  radius: "$radius-sm",
});
/** Its states, the arrow with them. */
const openerStates = (at: string): Look["states"] => ({
  disabled: { [`${at}-trigger`]: UNUSABLE },
  focus: { [`${at}-trigger`]: focused(at) },
  hover: { [`${at}-trigger`]: { color: `$${at}-text-hover` } },
});
const openerColors = (at: string): Colors => ({
  [`${at}-arrow`]: "color-muted-foreground",
  [`${at}-ring`]: "color-ring",
  [`${at}-text`]: "color-foreground",
  [`${at}-text-hover`]: "color-muted-foreground",
});

/** A bar filled as far as its value goes: a task's or a quantity's, its label and value above it. */
const bar = (at: string, others: Look["variants"] = {}): Look => ({
  base: {
    [`${at}-indicator`]: { fill: `$${at}-fill`, radius: ROUND },
    [`${at}-label`]: label(at),
    [`${at}-track`]: {
      fill: `$${at}-track`,
      height: "0.5rem",
      radius: ROUND,
    },
    [`${at}-value`]: { color: `$${at}-value-text`, fontSize: "0.875rem" },
    root: { gap: "0.5rem" },
  },
  colors: {
    [`${at}-fill`]: "color-primary",
    [`${at}-label-text`]: "color-foreground",
    [`${at}-track`]: "color-muted",
    [`${at}-value-text`]: "color-muted-foreground",
  },
  variants: {
    size: {
      lg: { [`${at}-track`]: { height: "0.75rem" } },
      sm: { [`${at}-track`]: { height: "0.25rem" } },
    },
    ...others,
  },
});

const meter = bar("meter", {
  variant: {
    destructive: { "meter-indicator": { fill: "$meter-destructive-fill" } },
    success: { "meter-indicator": { fill: "$meter-success-fill" } },
    warning: { "meter-indicator": { fill: "$meter-warning-fill" } },
  },
});

export const CONTENT_LOOKS: Readonly<Record<string, Look>> = {
  Accordion: {
    base: {
      "accordion-description": {
        color: "$accordion-description-text",
        fontSize: "0.875rem",
      },
      "accordion-indicator": { color: "$accordion-arrow" },
      "accordion-item": {
        border: { color: "$accordion-border", width: "0 0 1px 0" },
      },
      "accordion-panel": {
        gap: "0.75rem",
        padding: { bottom: "1rem" },
      },
      "accordion-trigger": {
        ...opener("accordion"),
        padding: pad("0.875rem", 0),
      },
    },
    colors: {
      ...openerColors("accordion"),
      "accordion-border": "color-border",
      "accordion-description-text": "color-muted-foreground",
    },
    states: openerStates("accordion"),
  },
  Collapsible: {
    base: {
      "collapsible-indicator": { color: "$collapsible-arrow" },
      "collapsible-panel": { gap: "0.75rem", padding: { top: "0.75rem" } },
      "collapsible-trigger": opener("collapsible"),
    },
    colors: openerColors("collapsible"),
    states: openerStates("collapsible"),
  },
  Meter: {
    ...meter,
    colors: {
      ...meter.colors,
      "meter-destructive-fill": "color-destructive",
      "meter-success-fill": "color-success",
      "meter-warning-fill": "color-warning",
    },
  },
  Progress: bar("progress"),
  Timeline: {
    base: {
      "timeline-connector": { fill: "$timeline-line" },
      "timeline-content": {
        fontSize: "0.875rem",
        gap: "0.125rem",
        padding: { bottom: "1.5rem" },
      },
      "timeline-description": {
        color: "$timeline-quiet-text",
        fontSize: "0.875rem",
      },
      "timeline-item": { gap: "0.75rem", radius: "$radius-sm" },
      "timeline-marker": {
        border: line("$timeline-dot"),
        height: "0.75rem",
        radius: ROUND,
        width: "0.75rem",
      },
      "timeline-time": {
        color: "$timeline-quiet-text",
        fontSize: "0.8125rem",
      },
      "timeline-title": {
        color: "$timeline-text",
        fontSize: "0.875rem",
        fontWeight: 500,
      },
    },
    colors: {
      "timeline-dot": "color-muted-foreground",
      "timeline-dot-active": "color-primary",
      "timeline-line": "color-border",
      "timeline-quiet-text": "color-muted-foreground",
      "timeline-ring": "color-ring",
      "timeline-text": "color-foreground",
    },
    states: {
      active: {
        "timeline-marker": {
          border: { color: "$timeline-dot-active", width: "4px" },
        },
      },
      checked: {
        "timeline-connector": { fill: "$timeline-dot-active" },
        "timeline-marker": {
          border: { color: "$timeline-dot-active" },
          fill: "$timeline-dot-active",
        },
      },
      focus: { "timeline-item": focused("timeline") },
    },
    variants: {
      orientation: {
        horizontal: {
          "timeline-content": { padding: { bottom: 0, right: "1.5rem" } },
        },
      },
    },
  },
  Tree: {
    base: {
      "tree-group": { padding: { left: "1rem" } },
      "tree-indicator": { color: "$tree-arrow" },
      "tree-label": {
        color: "$tree-text",
        fontSize: "0.875rem",
        gap: "0.375rem",
        padding: pad("0.25rem", "0.5rem"),
        radius: "$radius-sm",
      },
    },
    colors: {
      ...accentColors("tree", "active"),
      "tree-arrow": "color-muted-foreground",
      "tree-fill-hover": "color-muted",
      "tree-ring": "color-ring",
      "tree-text": "color-foreground",
    },
    states: {
      active: {
        "tree-label": { ...accented("tree", "active"), fontWeight: 500 },
      },
      disabled: { "tree-label": UNUSABLE },
      focus: { "tree-label": focused("tree") },
      hover: { "tree-label": { fill: "$tree-fill-hover" } },
    },
  },
  Waterfall: {
    base: {
      root: { fontSize: "0.8125rem" },
      "waterfall-bar": {
        fill: "$waterfall-bar-fill",
        height: "0.5rem",
        radius: "2px",
      },
      "waterfall-cell": {
        color: "$waterfall-quiet-text",
        padding: pad(0, "0.5rem"),
        radius: "$radius-sm",
      },
      "waterfall-column-header": {
        color: "$waterfall-quiet-text",
        padding: pad(0, "0.5rem"),
      },
      "waterfall-indicator": { color: "$waterfall-quiet-text" },
      "waterfall-mark": { color: "$waterfall-text" },
      "waterfall-row": { height: "2rem", radius: "$radius-sm" },
      "waterfall-row-header": {
        color: "$waterfall-text",
        gap: "0.25rem",
        padding: pad(0, "0.5rem"),
        radius: "$radius-sm",
      },
      "waterfall-tick": { color: "$waterfall-quiet-text" },
      "waterfall-track": { radius: "$radius-sm" },
    },
    colors: {
      "waterfall-bar-fill": "color-muted-foreground",
      "waterfall-bar-fill-active": "color-primary",
      "waterfall-fill-active": "color-accent",
      "waterfall-fill-hover": "color-muted",
      "waterfall-quiet-text": "color-muted-foreground",
      "waterfall-ring": "color-ring",
      "waterfall-text": "color-foreground",
      "waterfall-text-active": "color-accent-foreground",
    },
    states: {
      active: {
        "waterfall-bar": { fill: "$waterfall-bar-fill-active" },
        "waterfall-row": { fill: "$waterfall-fill-active" },
        "waterfall-row-header": {
          color: "$waterfall-text-active",
          fontWeight: 500,
        },
      },
      focus: {
        "waterfall-cell": focused("waterfall"),
        "waterfall-row": focused("waterfall"),
        "waterfall-row-header": focused("waterfall"),
        "waterfall-track": focused("waterfall"),
      },
      hover: { "waterfall-row": { fill: "$waterfall-fill-hover" } },
    },
  },
};
