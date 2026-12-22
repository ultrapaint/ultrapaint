import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import { list, type SystemComponentMeta, text } from "../catalogue-kit.ts";

export const NAVIGATION: readonly SystemComponentMeta[] = [
  {
    category: "Navigation",
    description:
      "Tabs: one panel at a time. The children are the selected tab's panel.",
    example: { items: ["Overview", "Activity", "Settings"], value: "Overview" },
    name: "Tabs",
    props: [list("items"), text("value")],
    slots: [
      { label: "Tabs", name: ROOT_SLOT },
      { label: "List", name: "tabs-list" },
      { label: "Tab", name: "tab" },
      { label: "Indicator", name: "tabs-indicator", optional: true },
      { holds: "default", label: "Panel", layout: "column", name: "tab-panel" },
    ],
    states: ["hover", "focus", "active"],
    variants: {},
  },
];
