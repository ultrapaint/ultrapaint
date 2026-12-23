import type { PartStyles } from "@ultrapaint/contracts/components";
import {
  accentColors,
  accented,
  field,
  fieldColors,
  fieldLook,
  item,
  type Look,
  label,
  line,
  pad,
  popup,
  popupColors,
  ring,
  UNUSABLE,
  wrong,
} from "../looks-kit.ts";

/** An item that leaves its start to the tick of the one that is picked. */
const ticked = {
  ...item,
  padding: { ...pad("0.375rem", "0.5rem"), left: "1.75rem" },
};

/** The ring of what is any colour itself: a gap in the popup's own fill, then the ring's variable. */
const standsOff = (color: string) =>
  `0 0 0 2px var(--color-picker-popup-fill), 0 0 0 4px var(--${color})`;

/** A field whose list opens under it: `inBox` is what else its box draws, `others` its list. */
const listField = (
  at: "autocomplete" | "combobox",
  others: PartStyles,
  inBox?: PartStyles
) => {
  const { base, states, variants } = fieldLook(at, `${at}-input`, inBox);
  return {
    base: {
      ...base,
      [`${at}-popup`]: { ...popup(`${at}-popup`), padding: "0.25rem" },
      ...others,
    },
    states: {
      ...states,
      highlighted: { [`${at}-item`]: accented(`${at}-item`) },
      open: { [`${at}-input`]: ring(at) },
    },
    variants,
  };
};
const listColors = (at: "autocomplete" | "combobox") => ({
  ...accentColors(`${at}-item`),
  ...popupColors(`${at}-popup`),
  ...fieldColors(at),
});

export const PICKERS_LOOKS: Readonly<Record<string, Look>> = {
  Autocomplete: {
    ...listField("autocomplete", {
      "autocomplete-item": { ...item, padding: pad("0.375rem", "0.5rem") },
    }),
    colors: listColors("autocomplete"),
  },
  ColorPicker: {
    base: {
      "color-picker-area": { radius: "$radius-sm" },
      "color-picker-eye-dropper": {
        color: "$color-picker-icon",
        radius: "$radius-sm",
      },
      "color-picker-input": {
        ...field("color-picker"),
        height: "2rem",
        padding: pad(0, "0.5rem"),
      },
      "color-picker-popup": {
        ...popup("color-picker-popup"),
        direction: "column",
        gap: "0.75rem",
        padding: "0.75rem",
        width: "15rem",
      },
      "color-picker-swatch": {
        border: line("$color-picker-border"),
        height: "1.25rem",
        radius: "$radius-sm",
        width: "1.25rem",
      },
      "color-picker-swatch-item": {
        border: line("$color-picker-border"),
        height: "1.5rem",
        radius: "$radius-sm",
        width: "1.5rem",
      },
      "color-picker-swatches": { gap: "0.5rem" },
      "color-picker-trigger": {
        ...field("color-picker"),
        gap: "0.5rem",
        height: "2.25rem",
        padding: pad(0, "0.5rem"),
      },
      "field-label": label("color-picker"),
      root: { gap: "0.375rem" },
    },
    colors: {
      ...fieldColors("color-picker"),
      "color-picker-icon": "color-muted-foreground",
      ...popupColors("color-picker-popup"),
      "color-picker-ring-checked": "color-foreground",
    },
    states: {
      checked: {
        "color-picker-swatch-item": {
          shadow: standsOff("color-picker-ring-checked"),
        },
      },
      disabled: { "color-picker-trigger": UNUSABLE },
      focus: {
        "color-picker-area-thumb": {
          shadow: standsOff("color-picker-ring"),
        },
        "color-picker-eye-dropper": { shadow: ring("color-picker").shadow },
        "color-picker-input": ring("color-picker"),
        "color-picker-slider-thumb": {
          shadow: standsOff("color-picker-ring"),
        },
        "color-picker-swatch-item": {
          shadow: standsOff("color-picker-ring"),
        },
        "color-picker-trigger": ring("color-picker"),
      },
      invalid: { "color-picker-trigger": wrong("color-picker") },
      open: { "color-picker-trigger": ring("color-picker") },
    },
    variants: {
      size: {
        lg: { "color-picker-trigger": { height: "2.75rem" } },
        sm: { "color-picker-trigger": { height: "2rem" } },
      },
    },
  },
  Combobox: {
    ...listField(
      "combobox",
      {
        "combobox-empty": {
          color: "$combobox-empty-text",
          fontSize: "0.875rem",
          padding: pad("0.375rem", "0.5rem"),
        },
        "combobox-item": ticked,
      },
      { "combobox-trigger": { color: "$combobox-icon", radius: "$radius-sm" } }
    ),
    colors: {
      ...listColors("combobox"),
      "combobox-empty-text": "color-muted-foreground",
      "combobox-icon": "color-muted-foreground",
    },
  },
  Listbox: {
    base: {
      "field-label": label("listbox"),
      listbox: { ...field("listbox"), padding: "0.25rem" },
      "listbox-item": ticked,
      root: { gap: "0.375rem" },
    },
    colors: {
      "listbox-border": "color-input",
      ...accentColors("listbox-item"),
      "listbox-label-text": "color-foreground",
      "listbox-ring": "color-ring",
      "listbox-text": "color-foreground",
    },
    states: {
      disabled: { "listbox-item": UNUSABLE },
      focus: { listbox: ring("listbox") },
      highlighted: { "listbox-item": accented("listbox-item") },
    },
  },
  Select: {
    base: {
      "field-label": label("select"),
      root: { gap: "0.375rem" },
      "select-item": ticked,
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
      "select-border-invalid": "color-destructive",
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
      invalid: { "select-trigger": wrong("select") },
      open: { "select-trigger": ring("select") },
    },
  },
};
