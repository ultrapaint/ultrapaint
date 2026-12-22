import {
  field,
  fieldColors,
  type Look,
  label,
  pad,
  ring,
  UNUSABLE,
  wrong,
} from "../looks-kit.ts";

export const FIELDS_LOOKS: Readonly<Record<string, Look>> = {
  Input: {
    base: {
      "field-label": label("input"),
      input: {
        ...field("input"),
        height: "2.25rem",
        padding: pad(0, "0.75rem"),
      },
      // The placeholder's colour: an icon tinted `currentColor` takes it.
      "input-icon": { color: "$input-icon-text" },
      root: { gap: "0.375rem" },
    },
    colors: {
      ...fieldColors("input"),
      "input-icon-text": "color-muted-foreground",
    },
    states: {
      disabled: { input: UNUSABLE, "input-icon": UNUSABLE },
      focus: { input: ring("input") },
      invalid: { input: wrong("input") },
    },
    variants: {
      size: {
        lg: { input: { height: "2.75rem" } },
        sm: { input: { height: "2rem" } },
      },
    },
  },
  Textarea: {
    base: {
      "field-label": label("textarea"),
      root: { gap: "0.375rem" },
      textarea: { ...field("textarea"), padding: pad("0.5rem", "0.75rem") },
    },
    colors: fieldColors("textarea"),
    states: {
      disabled: { textarea: UNUSABLE },
      focus: { textarea: ring("textarea") },
      invalid: { textarea: wrong("textarea") },
    },
  },
};
