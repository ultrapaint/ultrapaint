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
  pad,
  popup,
  popupColors,
  ring,
  UNUSABLE,
} from "../looks-kit.ts";

/** An item that leaves its start to the tick of the one that is picked. */
const ticked = {
  ...item,
  padding: { ...pad("0.375rem", "0.5rem"), left: "1.75rem" },
};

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
