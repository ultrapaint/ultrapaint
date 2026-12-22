import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  DISABLED,
  flag,
  list,
  type SystemComponentMeta,
  text,
} from "../catalogue-kit.ts";

export const CHOICES: readonly SystemComponentMeta[] = [
  {
    category: "Forms",
    description: "A box that is ticked or not, with its label.",
    example: { label: "Remember me" },
    name: "Checkbox",
    props: [text("label"), flag("checked"), DISABLED],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Box", name: "checkbox" },
      { label: "Tick", name: "checkbox-indicator" },
      { label: "Label", name: "field-label", optional: true },
    ],
    states: ["hover", "focus", "checked", "disabled"],
    variants: {},
  },
  {
    category: "Forms",
    description: "A switch that is on or off, with its label.",
    example: { label: "Notifications" },
    name: "Switch",
    props: [text("label"), flag("checked"), DISABLED],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Track", name: "switch" },
      { label: "Thumb", name: "switch-thumb" },
      { label: "Label", name: "field-label", optional: true },
    ],
    states: ["hover", "focus", "checked", "disabled"],
    variants: {},
  },
  {
    category: "Forms",
    description:
      "One choice among a few options, each a circle with its label, under an optional label: in a column or a row.",
    example: {
      items: ["Starter", "Pro", "Enterprise"],
      label: "Plan",
      value: "Starter",
    },
    name: "RadioGroup",
    props: [
      text("label"),
      list("items"),
      text("value"),
      choice("orientation", ["vertical", "horizontal"]),
      DISABLED,
    ],
    // The options come from `items`, as a Select's do: no slot holds children.
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label", optional: true },
      { label: "Group", name: "radio-group" },
      { label: "Option", name: "radio-item" },
      { label: "Circle", name: "radio" },
      { label: "Dot", name: "radio-indicator" },
      { label: "Option label", name: "radio-label" },
    ],
    states: ["hover", "focus", "checked", "disabled"],
    variants: { orientation: ["vertical", "horizontal"] },
  },
];
