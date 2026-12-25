import type { PartStyle } from "@ultrapaint/contracts/components";
import {
  accentColors,
  accented,
  type Look,
  label,
  line,
  pad,
  ROUND,
  ring,
  UNUSABLE,
  wrong,
} from "../looks-kit.ts";

/** A toggle, alone or in a group: quiet until it is on. */
const toggle = (at: string): PartStyle => ({
  border: line("transparent"),
  color: `$${at}-text`,
  fill: "transparent",
  fontSize: "0.875rem",
  fontWeight: 500,
  gap: "0.5rem",
  height: "2.25rem",
  padding: pad(0, "0.75rem"),
  radius: "$radius-md",
});
const toggleColors = (at: string) => ({
  ...accentColors(at, "checked"),
  [`${at}-border`]: "color-input",
  [`${at}-ring`]: "color-ring",
  [`${at}-text`]: "color-muted-foreground",
  [`${at}-text-hover`]: "color-foreground",
});
/** A toggle's other sizes. */
const SMALL: PartStyle = { height: "2rem", padding: pad(0, "0.625rem") };
const LARGE: PartStyle = { height: "2.75rem", padding: pad(0, "1rem") };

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
      "checkbox-border-invalid": "color-destructive",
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
      invalid: { checkbox: wrong("checkbox") },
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
      "radio-item": { fontSize: "0.875rem", gap: "0.5rem" },
      "radio-label": {
        color: "$radio-group-option-text",
        fontSize: "0.875rem",
      },
      root: { gap: "0.75rem" },
    },
    colors: {
      "radio-group-border": "color-input",
      "radio-group-border-checked": "color-primary",
      "radio-group-border-invalid": "color-destructive",
      "radio-group-dot": "color-primary",
      "radio-group-label-text": "color-foreground",
      "radio-group-option-text": "color-foreground",
      "radio-group-ring": "color-ring",
    },
    states: {
      checked: { radio: { border: { color: "$radio-group-border-checked" } } },
      disabled: { radio: UNUSABLE, "radio-label": UNUSABLE },
      focus: { radio: ring("radio-group") },
      invalid: { radio: wrong("radio-group") },
    },
    variants: {
      orientation: {
        horizontal: { "radio-group": { direction: "row", gap: "1rem" } },
      },
    },
  },
  Rating: {
    base: {
      "field-label": label("rating"),
      "rating-fill": { color: "$rating-star-filled" },
      "rating-item": {
        color: "$rating-star",
        height: "1.75rem",
        padding: "0.25rem",
        radius: "$radius-sm",
        width: "1.75rem",
      },
      root: { gap: "0.375rem" },
    },
    colors: {
      "rating-label-text": "color-foreground",
      "rating-ring": "color-ring",
      "rating-star": "color-muted-foreground",
      // Not `rating-fill`: ui-sdk says on each star how full it is under that name.
      "rating-star-filled": "color-primary",
    },
    states: {
      disabled: { "rating-item": UNUSABLE },
      focus: { "rating-item": { shadow: ring("rating").shadow } },
    },
    variants: {
      size: {
        lg: { "rating-item": { height: "2.25rem", width: "2.25rem" } },
        sm: { "rating-item": { height: "1.5rem", width: "1.5rem" } },
      },
    },
  },
  SegmentedControl: {
    base: {
      "field-label": label("segmented-control"),
      root: { gap: "0.375rem" },
      "segmented-control": {
        fill: "$segmented-control-fill",
        gap: "0.125rem",
        padding: "0.125rem",
        radius: "$radius-md",
      },
      "segmented-control-item": {
        border: line("transparent"),
        color: "$segmented-control-text",
        fill: "transparent",
        fontSize: "0.875rem",
        fontWeight: 500,
        gap: "0.5rem",
        height: "2rem",
        padding: pad(0, "0.75rem"),
        radius: "$radius-sm",
      },
    },
    colors: {
      "segmented-control-fill": "color-muted",
      "segmented-control-fill-checked": "color-background",
      "segmented-control-label-text": "color-foreground",
      "segmented-control-ring": "color-ring",
      "segmented-control-text": "color-foreground",
    },
    states: {
      checked: {
        "segmented-control-item": {
          fill: "$segmented-control-fill-checked",
          shadow: "$shadow-sm",
        },
      },
      disabled: { "segmented-control-item": UNUSABLE },
      focus: { "segmented-control-item": ring("segmented-control") },
    },
    variants: {
      size: {
        lg: {
          "segmented-control-item": {
            height: "2.5rem",
            padding: pad(0, "1rem"),
          },
        },
        sm: {
          "segmented-control-item": {
            height: "1.75rem",
            padding: pad(0, "0.625rem"),
          },
        },
      },
    },
  },
  Slider: {
    base: {
      "field-label": label("slider"),
      root: { gap: "0.5rem" },
      "slider-control": { height: "1.5rem" },
      "slider-indicator": { fill: "$slider-fill", radius: ROUND },
      "slider-thumb": {
        border: line("$slider-thumb-border"),
        fill: "$slider-thumb",
        height: "1.25rem",
        radius: ROUND,
        shadow: "$shadow-sm",
        width: "1.25rem",
      },
      "slider-track": {
        fill: "$slider-track",
        height: "0.375rem",
        radius: ROUND,
      },
      "slider-value": { color: "$slider-value-text", fontSize: "0.875rem" },
    },
    colors: {
      "slider-fill": "color-primary",
      "slider-label-text": "color-foreground",
      "slider-ring": "color-ring",
      "slider-thumb": "color-background",
      "slider-thumb-border": "color-primary",
      "slider-track": "color-input",
      "slider-value-text": "color-muted-foreground",
    },
    states: {
      disabled: { "slider-control": UNUSABLE },
      focus: { "slider-thumb": ring("slider") },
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
      "switch-border-invalid": "color-destructive",
      "switch-fill": "color-input",
      "switch-fill-checked": "color-primary",
      "switch-thumb": "color-background",
    },
    states: {
      checked: { switch: { fill: "$switch-fill-checked" } },
      disabled: { switch: UNUSABLE },
      // The track has no edge to colour, and one would move its thumb.
      invalid: { switch: { shadow: "0 0 0 1px var(--switch-border-invalid)" } },
    },
  },
  Toggle: {
    base: { root: toggle("toggle") },
    colors: toggleColors("toggle"),
    states: {
      checked: { root: accented("toggle", "checked") },
      disabled: { root: UNUSABLE },
      focus: { root: ring("toggle") },
      hover: { root: { color: "$toggle-text-hover" } },
    },
    variants: {
      size: { lg: { root: LARGE }, sm: { root: SMALL } },
      variant: { outline: { root: { border: line("$toggle-border") } } },
    },
  },
  ToggleGroup: {
    base: {
      "field-label": label("toggle-group"),
      root: { gap: "0.375rem" },
      "toggle-group": {
        border: line("$toggle-group-border"),
        direction: "row",
        gap: "0.125rem",
        padding: "0.125rem",
        radius: "$radius-md",
      },
      "toggle-group-item": {
        ...toggle("toggle-group"),
        // With the group's border and padding, as tall as a control of its size.
        height: "1.875rem",
        radius: "$radius-sm",
      },
    },
    colors: {
      ...toggleColors("toggle-group"),
      "toggle-group-label-text": "color-foreground",
    },
    states: {
      checked: { "toggle-group-item": accented("toggle-group", "checked") },
      disabled: { "toggle-group-item": UNUSABLE },
      focus: { "toggle-group-item": ring("toggle-group") },
      hover: { "toggle-group-item": { color: "$toggle-group-text-hover" } },
    },
    variants: {
      orientation: { vertical: { "toggle-group": { direction: "column" } } },
      size: {
        lg: {
          "toggle-group-item": { height: "2.375rem", padding: pad(0, "1rem") },
        },
        sm: {
          "toggle-group-item": {
            height: "1.625rem",
            padding: pad(0, "0.625rem"),
          },
        },
      },
    },
  },
};
