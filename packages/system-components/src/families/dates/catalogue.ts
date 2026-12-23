import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  DISABLED,
  flag,
  list,
  OPEN,
  SIZES,
  type SystemComponentMeta,
  type SystemComponentSlot,
  text,
} from "../catalogue-kit.ts";

/** The language dates are written in, and with it the first day of the week. */
const LOCALE = text("locale", "en-US");
/** What a form sends it as: the application's, for the canvas sends nothing. */
const NAME = text("name");
const LABELLED: readonly SystemComponentSlot[] = [
  { label: "Field", name: ROOT_SLOT },
  { label: "Label", name: "field-label", optional: true },
];
/** The parts of a month. */
const MONTH: readonly SystemComponentSlot[] = [
  { label: "Month", name: "calendar-heading" },
  { label: "Previous", name: "calendar-previous" },
  { label: "Next", name: "calendar-next" },
  { label: "Weekday", name: "calendar-weekday" },
  { label: "Day", name: "calendar-day" },
];
/** The parts of a field typed one number at a time. */
const segmented = (at: string): readonly SystemComponentSlot[] => [
  ...LABELLED,
  { label: "Box", name: at },
  { label: "Segment", name: `${at}-segment` },
  { label: "Separator", name: `${at}-separator` },
];

export const DATES: readonly SystemComponentMeta[] = [
  {
    category: "Forms",
    description:
      "A month to pick a day in, or several or a range by mode. Dates are YYYY-MM-DD, month YYYY-MM.",
    example: { label: "Date", value: ["2027-01-14"] },
    name: "Calendar",
    pointedByPart: true,
    props: [
      text("label"),
      list("value"),
      choice("mode", ["single", "multiple", "range"]),
      text("month"),
      text("today"),
      text("min"),
      text("max"),
      LOCALE,
      DISABLED,
    ],
    slots: [...LABELLED, { label: "Calendar", name: "calendar" }, ...MONTH],
    states: ["hover", "focus", "active", "highlighted", "checked", "disabled"],
    variants: {},
  },
  {
    category: "Forms",
    description: "A date typed one part at a time (YYYY-MM-DD).",
    example: { label: "Date of birth", value: "1990-04-23" },
    name: "DateInput",
    props: [
      text("label"),
      text("value"),
      text("min"),
      text("max"),
      LOCALE,
      NAME,
      choice("size", SIZES),
      DISABLED,
      flag("invalid"),
    ],
    slots: segmented("date-input"),
    states: ["hover", "focus", "disabled", "invalid"],
    variants: { size: SIZES },
  },
  {
    category: "Forms",
    description:
      "A date typed, or picked in the month its button opens (YYYY-MM-DD).",
    example: { label: "Start date", value: "2027-01-14" },
    name: "DatePicker",
    pointedByPart: true,
    props: [
      text("label"),
      text("value"),
      text("placeholder"),
      text("month"),
      text("today"),
      text("min"),
      text("max"),
      LOCALE,
      NAME,
      choice("size", SIZES),
      OPEN,
      DISABLED,
      flag("invalid"),
    ],
    slots: [
      ...LABELLED,
      { label: "Input", name: "date-picker-input" },
      { label: "Trigger", name: "date-picker-trigger" },
      { label: "Popup", name: "date-picker-popup" },
      ...MONTH,
    ],
    states: [
      "hover",
      "focus",
      "active",
      "highlighted",
      "open",
      "checked",
      "disabled",
      "invalid",
    ],
    variants: { size: SIZES },
  },
  {
    category: "Forms",
    description: "A time typed one part at a time (24-hour HH:MM or HH:MM:SS).",
    example: { label: "Starts at", value: "09:30" },
    name: "TimeInput",
    props: [
      text("label"),
      text("value"),
      choice("hourCycle", ["12", "24"]),
      flag("seconds"),
      text("min"),
      text("max"),
      NAME,
      choice("size", SIZES),
      DISABLED,
      flag("invalid"),
    ],
    slots: segmented("time-input"),
    states: ["hover", "focus", "disabled", "invalid"],
    variants: { size: SIZES },
  },
];
