import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  DISABLED,
  flag,
  prop,
  SIZES,
  type SystemComponentMeta,
  text,
} from "../catalogue-kit.ts";

export const FIELDS: readonly SystemComponentMeta[] = [
  {
    category: "Forms",
    description:
      "A text field, with an optional label above it and an icon at the start of its box (input-icon).",
    example: { label: "Email", placeholder: "you@example.com" },
    name: "Input",
    props: [
      text("label"),
      text("placeholder"),
      text("value"),
      choice("type", [
        "text",
        "email",
        "password",
        "number",
        "search",
        "url",
        "tel",
      ]),
      choice("size", SIZES),
      DISABLED,
      flag("invalid"),
    ],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label", optional: true },
      { label: "Input", name: "input" },
      { holds: "nodes", label: "Icon", layout: "row", name: "input-icon" },
    ],
    states: ["hover", "focus", "disabled", "invalid"],
    variants: { size: SIZES },
  },
  {
    category: "Forms",
    description:
      "A text field of several lines, with an optional label above it.",
    example: { label: "Message", placeholder: "Write something…" },
    name: "Textarea",
    props: [
      text("label"),
      text("placeholder"),
      text("value"),
      prop("rows", "number", {
        defaultValue: 3,
      }),
      DISABLED,
      flag("invalid"),
    ],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label", optional: true },
      { label: "Textarea", name: "textarea" },
    ],
    states: ["hover", "focus", "disabled", "invalid"],
    variants: {},
  },
  {
    category: "Forms",
    description:
      "The name of a control placed beside it. Most form components have a label of their own.",
    example: {},
    name: "Label",
    props: [flag("required"), DISABLED],
    slots: [
      { holds: "default", label: "Label", layout: "row", name: ROOT_SLOT },
      { label: "Required mark", name: "label-required", optional: true },
    ],
    states: ["disabled"],
    text: "Label",
    variants: {},
  },
  {
    category: "Forms",
    description:
      "A label, a description and an error around the control placed in it, which they name and describe.",
    example: {
      description: "We only write about your order.",
      error: "Enter an email address.",
      label: "Email",
    },
    name: "Field",
    props: [
      text("label"),
      text("description"),
      text("error"),
      flag("required"),
      flag("invalid"),
      DISABLED,
    ],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label", optional: true },
      { label: "Required mark", name: "field-required", optional: true },
      {
        holds: "default",
        label: "Control",
        layout: "column",
        name: "field-content",
      },
      { label: "Description", name: "field-description", optional: true },
      { label: "Error", name: "field-error", optional: true },
    ],
    states: ["disabled", "invalid"],
    variants: {},
  },
];
