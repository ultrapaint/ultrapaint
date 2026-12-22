import { type Look, label, line, ROUND, ring, UNUSABLE } from "../looks-kit.ts";

export const CHOICES_LOOKS: Readonly<Record<string, Look>> = {
  Checkbox: {
    base: {
      checkbox: {
        border: line("$checkbox-border"),
        color: "$checkbox-check",
        fill: "transparent",
        height: "1rem",
        radius: "0.25rem",
        width: "1rem",
      },
      root: { fontSize: "0.875rem", gap: "0.5rem" },
    },
    colors: {
      "checkbox-border": "color-input",
      "checkbox-border-checked": "color-primary",
      "checkbox-check": "color-primary-foreground",
      "checkbox-fill-checked": "color-primary",
    },
    states: {
      checked: {
        checkbox: {
          border: { color: "$checkbox-border-checked" },
          fill: "$checkbox-fill-checked",
        },
      },
      disabled: { checkbox: UNUSABLE },
    },
  },
  RadioGroup: {
    base: {
      "field-label": label("radio-group"),
      radio: {
        border: line("$radio-group-border"),
        fill: "transparent",
        height: "1rem",
        radius: ROUND,
        width: "1rem",
      },
      "radio-group": { direction: "column", gap: "0.5rem" },
      "radio-indicator": {
        fill: "$radio-group-dot",
        height: "0.5rem",
        radius: ROUND,
        width: "0.5rem",
      },
      "radio-item": { gap: "0.5rem" },
      "radio-label": {
        color: "$radio-group-option-text",
        fontSize: "0.875rem",
      },
      root: { gap: "0.75rem" },
    },
    colors: {
      "radio-group-border": "color-input",
      "radio-group-border-checked": "color-primary",
      "radio-group-dot": "color-primary",
      "radio-group-label-text": "color-foreground",
      "radio-group-option-text": "color-foreground",
      "radio-group-ring": "color-ring",
    },
    states: {
      checked: { radio: { border: { color: "$radio-group-border-checked" } } },
      disabled: { radio: UNUSABLE, "radio-label": UNUSABLE },
      focus: { radio: ring("radio-group") },
    },
    variants: {
      orientation: {
        horizontal: { "radio-group": { direction: "row", gap: "1rem" } },
      },
    },
  },
  Switch: {
    base: {
      root: { fontSize: "0.875rem", gap: "0.5rem" },
      switch: {
        fill: "$switch-fill",
        height: "1.25rem",
        padding: "2px",
        radius: ROUND,
        width: "2.25rem",
      },
      "switch-thumb": {
        fill: "$switch-thumb",
        height: "1rem",
        radius: ROUND,
        shadow: "$shadow-sm",
        width: "1rem",
      },
    },
    colors: {
      "switch-fill": "color-input",
      "switch-fill-checked": "color-primary",
      "switch-thumb": "color-background",
    },
    states: {
      checked: { switch: { fill: "$switch-fill-checked" } },
      disabled: { switch: UNUSABLE },
    },
  },
};
