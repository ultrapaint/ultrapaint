import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  DISABLED,
  flag,
  list,
  number,
  ORIENTATIONS,
  type SystemComponentMeta,
  text,
  VALUE,
} from "../catalogue-kit.ts";

export const NAVIGATION: readonly SystemComponentMeta[] = [
  {
    category: "Navigation",
    description:
      "The pages of a long list: `page` of `pageCount`, `siblings` pages on each side of it, the first, the last and a step either way. An empty `previous` or `next` leaves its step the arrow alone.",
    example: { page: 3, pageCount: 10 },
    name: "Pagination",
    pointedByPart: true,
    props: [
      number("page", 1),
      number("pageCount", 1),
      number("siblings", 1),
      text("previous", "Previous"),
      text("next", "Next"),
      DISABLED,
    ],
    slots: [
      { label: "Navigation", name: ROOT_SLOT },
      { label: "List", name: "pagination-list" },
      { label: "Page", name: "pagination-link" },
      { label: "Previous", name: "pagination-previous", optional: true },
      { label: "Next", name: "pagination-next", optional: true },
      { label: "Gap", name: "pagination-ellipsis" },
    ],
    states: ["hover", "focus", "active", "disabled"],
    variants: {},
  },
  {
    category: "Navigation",
    description:
      "The steps of a task, those before `value` done. An item is a label or `{ label, description }`. The children are the current step's panel; an empty `previous` or `next` leaves its button out. With `linear`, only the step after the current one can be gone on to.",
    example: {
      items: [
        "Account",
        { description: "Where it goes", label: "Address" },
        "Payment",
      ],
      value: "Address",
    },
    name: "Stepper",
    pointedByPart: true,
    props: [
      list("items", { details: ["description"] }),
      VALUE,
      text("previous", "Back"),
      text("next", "Continue"),
      flag("linear"),
      choice("orientation", ORIENTATIONS),
    ],
    slots: [
      { label: "Stepper", name: ROOT_SLOT },
      { label: "List", name: "stepper-list" },
      { label: "Step", name: "stepper-trigger" },
      { label: "Number", name: "stepper-indicator" },
      { label: "Title", name: "stepper-title" },
      { label: "Description", name: "stepper-description", optional: true },
      { label: "Line", name: "stepper-separator", optional: true },
      {
        holds: "default",
        label: "Panel",
        layout: "column",
        name: "stepper-panel",
      },
      { label: "Previous", name: "stepper-previous", optional: true },
      { label: "Next", name: "stepper-next", optional: true },
    ],
    states: ["hover", "focus", "active", "checked", "disabled"],
    variants: { orientation: ORIENTATIONS },
  },
  {
    category: "Navigation",
    description:
      "Tabs: one panel at a time. The children are the selected tab's panel.",
    example: { items: ["Overview", "Activity", "Settings"], value: "Overview" },
    name: "Tabs",
    pointedByPart: true,
    props: [list("items"), VALUE],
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
  {
    category: "Navigation",
    description:
      "A bar of tools: an item is a button, one with an `href` a link, `-` a separator. The children come after them; a ToggleGroup there joins its arrow keys.",
    example: { items: ["Undo", "Redo", "-", "Share"] },
    name: "Toolbar",
    pointedByPart: true,
    props: [
      list("items", { details: ["href"], parts: ["separator"] }),
      choice("orientation", ORIENTATIONS),
      DISABLED,
    ],
    slots: [
      { holds: "default", label: "Bar", layout: "row", name: ROOT_SLOT },
      { label: "Button", name: "toolbar-button" },
      { label: "Separator", name: "toolbar-separator" },
    ],
    states: ["hover", "focus", "disabled"],
    templatedItems: true,
    variants: { orientation: ORIENTATIONS },
  },
];
