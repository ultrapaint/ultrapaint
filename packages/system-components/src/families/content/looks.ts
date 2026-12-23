import type { PartStyle } from "@ultrapaint/contracts/components";
import {
  type Colors,
  focused,
  type Look,
  label,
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
};
