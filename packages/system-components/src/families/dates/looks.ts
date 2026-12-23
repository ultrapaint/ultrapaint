import type { PartStyle, PartStyles } from "@ultrapaint/contracts/components";
import {
  accentColors,
  accented,
  type Colors,
  fieldColors,
  fieldLook,
  filledColors,
  focused,
  type Look,
  label,
  line,
  popup,
  popupColors,
  ring,
  UNUSABLE,
} from "../looks-kit.ts";

/** The width of seven days, their calendar's padding and its edge. */
const MONTH_WIDTH = "17.375rem";
const steps = (style: PartStyle): PartStyles => ({
  "calendar-next": style,
  "calendar-previous": style,
});

/**
 * A month: the day picked filled, today in a quieter fill, the days between two picked ones in a
 * band. The calendar and the picker that opens one each colour it through variables of their own.
 */
const monthLook = (at: "calendar" | "date-picker") => {
  const day = `${at}-day`;
  const step = `${at}-step`;
  return {
    base: {
      "calendar-day": {
        color: `$${day}-text`,
        fontSize: "0.875rem",
        height: "2.25rem",
        radius: "$radius-md",
      },
      "calendar-heading": {
        color: `$${at}-heading-text`,
        fontSize: "0.875rem",
        fontWeight: 500,
      },
      "calendar-weekday": {
        color: `$${at}-weekday-text`,
        fontSize: "0.75rem",
        fontWeight: 400,
        height: "2rem",
      },
      ...steps({
        color: `$${step}-text`,
        height: "1.75rem",
        radius: "$radius-sm",
        width: "1.75rem",
      }),
    } satisfies PartStyles,
    colors: {
      ...accentColors(day),
      ...accentColors(day, "hover"),
      ...accentColors(step, "hover"),
      ...filledColors(`${day}-checked`, "color-primary"),
      [`${at}-heading-text`]: "color-foreground",
      [`${at}-weekday-text`]: "color-muted-foreground",
      [`${day}-fill-active`]: "color-muted",
      [`${day}-ring`]: "color-ring",
      [`${day}-text`]: "color-foreground",
      [`${step}-text`]: "color-muted-foreground",
    } satisfies Colors,
    states: {
      active: {
        "calendar-day": { fill: `$${day}-fill-active`, fontWeight: 600 },
      },
      checked: {
        "calendar-day": {
          color: `$${day}-checked-text`,
          fill: `$${day}-checked-fill`,
        },
      },
      disabled: { "calendar-day": UNUSABLE, ...steps(UNUSABLE) },
      focus: { "calendar-day": focused(day), ...steps(focused(day)) },
      highlighted: { "calendar-day": { ...accented(day), radius: 0 } },
      hover: {
        "calendar-day": accented(day, "hover"),
        ...steps(accented(step, "hover")),
      },
    } satisfies Look["states"],
  };
};

/** A field typed one part at a time: the box as any field's, the part being typed filled. */
const segmented = (at: "date-input" | "time-input"): Look => {
  const { base, states, variants } = fieldLook(at, at);
  return {
    base: {
      ...base,
      [`${at}-segment`]: { radius: "$radius-sm" },
      [`${at}-separator`]: { color: `$${at}-separator-text` },
    },
    colors: {
      ...fieldColors(at),
      ...accentColors(`${at}-segment`, "focus"),
      [`${at}-separator-text`]: "color-muted-foreground",
    },
    states: {
      ...states,
      focus: {
        ...states?.focus,
        [`${at}-segment`]: accented(`${at}-segment`, "focus"),
      },
    },
    variants: variants ?? {},
  };
};

const month = monthLook("calendar");
const pickerMonth = monthLook("date-picker");
const picker = fieldLook("date-picker", "date-picker-input", {
  "date-picker-trigger": { color: "$date-picker-icon", radius: "$radius-sm" },
});

export const DATES_LOOKS: Readonly<Record<string, Look>> = {
  Calendar: {
    base: {
      ...month.base,
      calendar: {
        border: line("$calendar-border"),
        padding: "0.75rem",
        radius: "$radius-lg",
        width: MONTH_WIDTH,
      },
      "field-label": label("calendar"),
      root: { gap: "0.375rem" },
    },
    colors: {
      ...month.colors,
      "calendar-border": "color-border",
      "calendar-label-text": "color-foreground",
    },
    states: month.states,
  },
  DateInput: segmented("date-input"),
  DatePicker: {
    base: {
      ...picker.base,
      ...pickerMonth.base,
      "date-picker-popup": {
        ...popup("date-picker-popup"),
        padding: "0.75rem",
        width: MONTH_WIDTH,
      },
    },
    colors: {
      ...pickerMonth.colors,
      ...fieldColors("date-picker"),
      ...popupColors("date-picker-popup"),
      "date-picker-icon": "color-muted-foreground",
    },
    states: {
      active: pickerMonth.states.active,
      checked: pickerMonth.states.checked,
      disabled: { ...picker.states?.disabled, ...pickerMonth.states.disabled },
      focus: {
        ...picker.states?.focus,
        ...pickerMonth.states.focus,
        "date-picker-trigger": focused("date-picker"),
      },
      highlighted: pickerMonth.states.highlighted,
      hover: pickerMonth.states.hover,
      invalid: picker.states?.invalid ?? {},
      open: { "date-picker-input": ring("date-picker") },
    },
    variants: picker.variants ?? {},
  },
  TimeInput: segmented("time-input"),
};
