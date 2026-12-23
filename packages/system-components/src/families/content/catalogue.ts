import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  DISABLED,
  flag,
  list,
  number,
  OPEN,
  SIZES,
  type SystemComponentMeta,
  text,
} from "../catalogue-kit.ts";

/** What a measure can mean; the first is the default. */
const METER_VARIANTS = [
  "default",
  "success",
  "warning",
  "destructive",
] as const;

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
    props: [list("items"), list("value"), flag("multiple"), DISABLED],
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
];
