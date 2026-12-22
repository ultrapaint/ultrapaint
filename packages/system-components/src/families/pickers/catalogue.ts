import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  DISABLED,
  list,
  OPEN,
  type SystemComponentMeta,
  text,
} from "../catalogue-kit.ts";

export const PICKERS: readonly SystemComponentMeta[] = [
  {
    category: "Forms",
    description: "A choice of one among a list, which opens below its trigger.",
    example: {
      items: ["Active", "Paused", "Archived"],
      label: "Status",
      placeholder: "Choose…",
    },
    name: "Select",
    props: [
      text("label"),
      list("items"),
      text("value"),
      text("placeholder"),
      OPEN,
      DISABLED,
    ],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label", optional: true },
      { label: "Trigger", name: "select-trigger" },
      { label: "Value", name: "select-value" },
      { label: "Icon", name: "select-icon", optional: true },
      { label: "Popup", name: "select-popup" },
      { label: "Item", name: "select-item" },
      { label: "Check", name: "select-item-indicator", optional: true },
    ],
    states: ["hover", "focus", "open", "highlighted", "disabled"],
    templatedItems: true,
    variants: {},
  },
];
