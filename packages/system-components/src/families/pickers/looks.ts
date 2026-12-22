import {
  accentColors,
  accented,
  field,
  item,
  type Look,
  label,
  pad,
  popup,
  popupColors,
  ring,
  UNUSABLE,
} from "../looks-kit.ts";

export const PICKERS_LOOKS: Readonly<Record<string, Look>> = {
  Select: {
    base: {
      "field-label": label("select"),
      root: { gap: "0.375rem" },
      "select-item": {
        ...item,
        padding: { ...pad("0.375rem", "0.5rem"), left: "1.75rem" },
      },
      "select-popup": { ...popup("select-popup"), padding: "0.25rem" },
      "select-trigger": {
        ...field("select"),
        gap: "0.5rem",
        height: "2.25rem",
        padding: pad(0, "0.75rem"),
      },
    },
    colors: {
      "select-border": "color-input",
      ...accentColors("select-item"),
      "select-label-text": "color-foreground",
      ...popupColors("select-popup"),
      "select-ring": "color-ring",
      "select-text": "color-foreground",
    },
    states: {
      disabled: { "select-trigger": UNUSABLE },
      focus: { "select-trigger": ring("select") },
      highlighted: { "select-item": accented("select-item") },
      open: { "select-trigger": ring("select") },
    },
  },
};
