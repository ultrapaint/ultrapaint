import {
  accentColors,
  accented,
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
  FileInput: {
    base: {
      "field-label": label("file-input"),
      "file-input-dropzone": {
        border: {
          color: "$file-input-border",
          style: "dashed",
          width: "1px",
        },
        crossAlign: "center",
        direction: "column",
        gap: "0.5rem",
        padding: pad("1.5rem", "1rem"),
        radius: "$radius-md",
      },
      "file-input-item": {
        color: "$file-input-text",
        fill: "$file-input-item-fill",
        fontSize: "0.875rem",
        gap: "0.5rem",
        padding: { ...pad("0.25rem", "0.75rem"), right: "0.375rem" },
        radius: "$radius-sm",
      },
      "file-input-item-remove": endButton("file-input"),
      "file-input-list": { gap: "0.25rem" },
      "file-input-prompt": {
        color: "$file-input-prompt-text",
        fontSize: "0.875rem",
      },
      "file-input-trigger": {
        ...field("file-input"),
        fontWeight: 500,
        height: "2.25rem",
        padding: pad(0, "1rem"),
      },
      root: { gap: "0.375rem" },
    },
    colors: {
      ...fieldColors("file-input"),
      ...accentColors("file-input"),
      "file-input-button-text": "color-muted-foreground",
      "file-input-item-fill": "color-muted",
      "file-input-prompt-text": "color-muted-foreground",
    },
    states: {
      disabled: {
        "file-input-dropzone": UNUSABLE,
        "file-input-item": UNUSABLE,
      },
      focus: {
        "file-input-item": { shadow: ring("file-input").shadow },
        "file-input-trigger": ring("file-input"),
      },
      highlighted: {
        "file-input-dropzone": {
          border: { color: "$file-input-ring" },
          ...accented("file-input"),
        },
      },
      invalid: { "file-input-dropzone": wrong("file-input") },
    },
    // Alone, the button is the field: what is wrong shows on it.
    variantStates: {
      variant: {
        button: { invalid: { "file-input-trigger": wrong("file-input") } },
      },
    },
    variants: {
      variant: {
        button: {
          "file-input-dropzone": {
            border: { width: 0 },
            crossAlign: "start",
            padding: 0,
          },
        },
      },
    },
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
  TokenInput: {
    base: {
      "field-label": label("token-input"),
      root: { gap: "0.375rem" },
      "token-input-editor": {
        ...field("token-input"),
        padding: pad("0.5rem", "0.75rem"),
      },
      "token-input-token": {
        color: "$token-input-token-text",
        fill: "$token-input-token-fill",
        gap: "0.125rem",
        padding: pad(0, "0.375rem"),
        radius: "$radius-sm",
      },
      "token-input-token-remove": {
        ...endButton("token-input"),
        height: "1rem",
        width: "1rem",
      },
    },
    colors: {
      ...fieldColors("token-input"),
      "token-input-button-text": "color-muted-foreground",
      "token-input-button-text-hover": "color-foreground",
      "token-input-token-fill": "color-secondary",
      "token-input-token-fill-active": "color-primary",
      "token-input-token-text": "color-secondary-foreground",
      "token-input-token-text-active": "color-primary-foreground",
    },
    states: {
      active: {
        "token-input-token": accented("token-input-token", "active"),
      },
      disabled: { "token-input-editor": UNUSABLE },
      focus: { "token-input-editor": ring("token-input") },
      hover: {
        "token-input-token-remove": { color: "$token-input-button-text-hover" },
      },
      invalid: { "token-input-editor": wrong("token-input") },
    },
  },
};
