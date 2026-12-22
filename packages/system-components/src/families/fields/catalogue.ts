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
];
