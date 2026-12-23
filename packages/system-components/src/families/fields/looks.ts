import {
  field,
  fieldColors,
  fieldLook,
  type Look,
  label,
  pad,
  ring,
  UNUSABLE,
  wrong,
} from "../looks-kit.ts";

/** A button at the end of a field's box: quiet, on the box's own ground. */
const endButton = (at: string) => ({
  color: `$${at}-button-text`,
  radius: "$radius-sm",
});

export const FIELDS_LOOKS: Readonly<Record<string, Look>> = {
  Field: {
    base: {
      "field-content": { gap: "0.5rem" },
      "field-description": {
        color: "$field-description-text",
        fontSize: "0.875rem",
      },
      "field-error": { color: "$field-error-text", fontSize: "0.875rem" },
      "field-label": label("field"),
      "field-required": { color: "$field-required" },
      root: { gap: "0.375rem" },
    },
    colors: {
      "field-description-text": "color-muted-foreground",
      "field-error-text": "color-destructive",
      "field-label-text": "color-foreground",
      "field-required": "color-destructive",
    },
    states: { disabled: { "field-label": UNUSABLE } },
  },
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
  Label: {
    base: {
      "label-required": { color: "$label-required" },
      root: { ...label("label"), color: "$label-text", gap: "0.25rem" },
    },
    colors: {
      "label-required": "color-destructive",
      "label-text": "color-foreground",
    },
    states: { disabled: { root: UNUSABLE } },
  },
  NumberInput: {
    ...fieldLook("number-input", "number-input-control", {
      "number-input-decrement": endButton("number-input"),
      "number-input-increment": endButton("number-input"),
    }),
    colors: {
      ...fieldColors("number-input"),
      "number-input-button-text": "color-muted-foreground",
    },
  },
  OTPInput: {
    base: {
      "field-label": label("otp-input"),
      "otp-input-group": { gap: "0.375rem" },
      "otp-input-separator": { color: "$otp-input-separator" },
      "otp-input-slot": {
        ...field("otp-input"),
        fontSize: "1rem",
        height: "2.25rem",
        width: "2.25rem",
      },
      root: { gap: "0.375rem" },
    },
    colors: {
      ...fieldColors("otp-input"),
      "otp-input-separator": "color-muted-foreground",
    },
    states: {
      disabled: { "otp-input-slot": UNUSABLE },
      focus: { "otp-input-slot": ring("otp-input") },
      invalid: { "otp-input-slot": wrong("otp-input") },
    },
    variants: {
      size: {
        lg: { "otp-input-slot": { height: "2.75rem", width: "2.75rem" } },
        sm: { "otp-input-slot": { height: "2rem", width: "2rem" } },
      },
    },
  },
  PasswordInput: {
    ...fieldLook("password-input", "password-input-control", {
      "password-input-toggle": endButton("password-input"),
    }),
    colors: {
      ...fieldColors("password-input"),
      "password-input-button-text": "color-muted-foreground",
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
