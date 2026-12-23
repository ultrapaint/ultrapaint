import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  DISABLED,
  flag,
  LOCALE,
  list,
  naming,
  number,
  OPEN,
  SIZES,
  type SystemComponentMeta,
  text,
  VALUE,
} from "../catalogue-kit.ts";

/** What a measure can mean; the first is the default. */
const METER_VARIANTS = [
  "default",
  "success",
  "warning",
  "destructive",
] as const;

/** A list of events runs down the page unless it is told otherwise. */
const TIMELINE_ORIENTATIONS = ["vertical", "horizontal"] as const;

export const CONTENT: readonly SystemComponentMeta[] = [
  {
    category: "Display",
    description:
      "Titled sections that open and close, one at a time or, with `multiple`, several. An item is a label or `{ label, description }`, what its section says; `value` lists the open ones. The children go in the open section, after what it says.",
    example: {
      items: [
        {
          description: "Two to four working days.",
          label: "How long does delivery take?",
        },
        {
          description: "Within 30 days, free of charge.",
          label: "Can I send it back?",
        },
        {
          description: "By card or by bank transfer.",
          label: "How can I pay?",
        },
      ],
      value: ["How long does delivery take?"],
    },
    name: "Accordion",
    pointedByPart: true,
    props: [
      list("items", { details: ["description"] }),
      naming(list("value")),
      flag("multiple"),
      DISABLED,
    ],
    slots: [
      { label: "Accordion", name: ROOT_SLOT },
      { label: "Section", name: "accordion-item" },
      { label: "Title", name: "accordion-trigger" },
      { label: "Arrow", name: "accordion-indicator", optional: true },
      {
        holds: "default",
        label: "Panel",
        layout: "column",
        name: "accordion-panel",
      },
      { label: "Text", name: "accordion-description" },
    ],
    states: ["hover", "focus", "open", "disabled"],
    variants: {},
  },
  {
    category: "Display",
    description:
      "A label that shows and hides what is under it. The children are what it shows; `open` draws them.",
    example: { label: "Show details", open: true },
    name: "Collapsible",
    opensInPlace: true,
    pointedByPart: true,
    props: [text("label"), OPEN, DISABLED],
    slots: [
      { label: "Collapsible", name: ROOT_SLOT },
      { label: "Label", name: "collapsible-trigger" },
      { label: "Arrow", name: "collapsible-indicator", optional: true },
      {
        holds: "default",
        label: "Panel",
        layout: "column",
        name: "collapsible-panel",
      },
    ],
    states: ["hover", "focus", "open", "disabled"],
    variants: {},
  },
  {
    category: "Display",
    description:
      "How far a task is: `value` of `max`, in percent beside its label with `showValue`; `indeterminate` while that is not known. For a quantity that is no task, a Meter.",
    example: { label: "Uploading", showValue: true, value: 40 },
    name: "Progress",
    props: [
      text("label"),
      number("value", 0),
      number("max", 100),
      flag("showValue"),
      flag("indeterminate"),
      choice("size", SIZES),
    ],
    slots: [
      { label: "Progress", name: ROOT_SLOT },
      { label: "Label", name: "progress-label", optional: true },
      { label: "Value", name: "progress-value", optional: true },
      { label: "Track", name: "progress-track" },
      { label: "Filled track", name: "progress-indicator" },
    ],
    states: [],
    variants: { size: SIZES },
  },
  {
    category: "Display",
    description:
      "A quantity within a known range (storage used, a score): `value` between `min` and `max`, in percent beside its label with `showValue`. For a task under way, a Progress.",
    example: { label: "Storage", showValue: true, value: 70 },
    name: "Meter",
    props: [
      text("label"),
      number("value", 0),
      number("min", 0),
      number("max", 100),
      flag("showValue"),
      choice("variant", METER_VARIANTS),
      choice("size", SIZES),
    ],
    slots: [
      { label: "Meter", name: ROOT_SLOT },
      { label: "Label", name: "meter-label", optional: true },
      { label: "Value", name: "meter-value", optional: true },
      { label: "Track", name: "meter-track" },
      { label: "Filled track", name: "meter-indicator" },
    ],
    states: [],
    variants: { size: SIZES, variant: METER_VARIANTS },
  },
  {
    category: "Display",
    description:
      "Events in order: an activity feed, an order's history. An item is a label or `{ label, time, description }`. With `value`, the title of the event it is at (the first of that title), those before it are done. For steps a person goes through, a Stepper.",
    example: {
      items: [
        { label: "Ordered", time: "Mon 9:12" },
        {
          description: "It left our warehouse.",
          label: "Sent",
          time: "Tue 14:30",
        },
        { label: "Delivered", time: "Expected Thu" },
      ],
      value: "Sent",
    },
    name: "Timeline",
    pointedByPart: true,
    props: [
      list("items", { details: ["time", "description"] }),
      VALUE,
      choice("orientation", TIMELINE_ORIENTATIONS),
    ],
    slots: [
      { label: "Timeline", name: ROOT_SLOT },
      { label: "Event", name: "timeline-item" },
      { label: "Dot", name: "timeline-marker" },
      { label: "Line", name: "timeline-connector", optional: true },
      { label: "Text", name: "timeline-content" },
      { label: "Title", name: "timeline-title" },
      { label: "Time", name: "timeline-time" },
      { label: "Description", name: "timeline-description" },
    ],
    states: ["focus", "active", "checked"],
    variants: { orientation: TIMELINE_ORIENTATIONS },
  },
  {
    category: "Navigation",
    description:
      "Files, folders or pages inside each other. An item is its path (`src/lib/format.ts`), which makes the branches it goes through; one ending in `/` is an empty branch. `value` is the selected path, `expanded` the open ones.",
    example: {
      expanded: ["src", "src/lib"],
      items: [
        "src/lib/format.ts",
        "src/lib/parse.ts",
        "src/index.ts",
        "tests/format.test.ts",
        "package.json",
      ],
      value: "src/lib/format.ts",
    },
    name: "Tree",
    pointedByPart: true,
    props: [
      list("items", { inside: "/" }),
      VALUE,
      naming(list("expanded"), "branches"),
      DISABLED,
    ],
    slots: [
      { label: "Tree", name: ROOT_SLOT },
      { label: "Row", name: "tree-label" },
      { label: "Arrow", name: "tree-indicator", optional: true },
      { label: "Branch", name: "tree-group" },
    ],
    states: ["hover", "focus", "active", "open", "disabled"],
    variants: {},
  },
  {
    boardWidth: 440,
    category: "Display",
    description:
      "Spans of time on one axis, a row each: a trace, a page's requests. An item is `{ label, start, duration }` in milliseconds, with what a column beside its name says as `description`; one named under another (`Checkout / Charge`) is inside it. `value` is the selected one and `expanded` the open ones, by whole name; `marks` are moments across the rows (`{ label, start }`).",
    example: {
      expanded: ["Checkout"],
      items: [
        { description: "920 ms", duration: 920, label: "Checkout", start: 0 },
        {
          description: "180 ms",
          duration: 180,
          label: "Checkout / Read the basket",
          start: 40,
        },
        {
          description: "480 ms",
          duration: 480,
          label: "Checkout / Charge the card",
          start: 230,
        },
        {
          description: "160 ms",
          duration: 160,
          label: "Checkout / Send the receipt",
          start: 740,
        },
      ],
      marks: [{ label: "Paid", start: 710 }],
      value: "Checkout / Charge the card",
    },
    name: "Waterfall",
    pointedByPart: true,
    props: [
      list("items", {
        details: ["start", "duration", "description"],
        inside: " / ",
      }),
      VALUE,
      naming(list("expanded"), "branches"),
      list("marks", { details: ["start"] }),
      text("label", "Name"),
      LOCALE,
    ],
    slots: [
      { label: "Waterfall", name: ROOT_SLOT },
      { label: "Headings", name: "waterfall-header-row" },
      { label: "Heading", name: "waterfall-column-header" },
      { label: "Time", name: "waterfall-tick" },
      { label: "Mark", name: "waterfall-mark" },
      { label: "Row", name: "waterfall-row" },
      { label: "Arrow", name: "waterfall-indicator", optional: true },
      { label: "Name", name: "waterfall-row-header" },
      { label: "Detail", name: "waterfall-cell" },
      { label: "Track", name: "waterfall-track" },
      { label: "Bar", name: "waterfall-bar" },
    ],
    states: ["hover", "focus", "active", "open"],
    takesWidth: true,
    variants: {},
  },
];
