import {
  CALENDAR_ICON,
  END_BUTTON,
  FIELD_BOX,
  fieldVariants,
  GROUP_LABEL,
  NEXT_ICON,
  POINTING_LABEL,
  POPUP,
  PREVIOUS_ICON,
} from "./kit.ts";

/** The width of a month: seven days, the padding around them and its edge. */
const MONTH_BOX = "w-69.5 max-w-full p-3";
const STEP =
  "grid size-7 flex-none cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring data-disabled:cursor-not-allowed data-disabled:opacity-50";
const DAY =
  "h-9 cursor-pointer rounded-md p-0 text-center align-middle text-foreground text-sm tabular-nums outline-none hover:bg-accent hover:text-accent-foreground focus-visible:relative focus-visible:z-1 focus-visible:ring-2 focus-visible:ring-ring data-disabled:cursor-not-allowed data-today:bg-muted data-today:font-semibold data-disabled:opacity-50 data-outside:not-data-selected:opacity-60 data-selected:not-data-range-middle:bg-primary data-selected:not-data-range-middle:text-primary-foreground data-range-middle:rounded-none data-range-middle:bg-accent data-range-middle:text-accent-foreground data-range-start:not-data-range-end:rounded-e-none data-range-end:not-data-range-start:rounded-s-none";
const MONTH_PARTS = `CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,`;
/** A month: its name between the two buttons that turn it, over its days. */
const MONTH = `<div className="mb-1 flex items-center justify-between gap-2">
          <CalendarPrevious className="${STEP}" render={<button data-slot="calendar-previous" type="button" />}>
            ${PREVIOUS_ICON}
          </CalendarPrevious>
          <CalendarHeading className="font-medium text-foreground text-sm leading-tight" render={<h2 data-slot="calendar-heading" />} />
          <CalendarNext className="${STEP}" render={<button data-slot="calendar-next" type="button" />}>
            ${NEXT_ICON}
          </CalendarNext>
        </div>
        <CalendarGrid className="w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-0.5">
          <CalendarWeekdays>
            {(index) => (
              <CalendarWeekday
                className="h-8 p-0 text-center align-middle font-normal text-muted-foreground text-xs"
                index={index}
                render={<th data-slot="calendar-weekday" />}
              />
            )}
          </CalendarWeekdays>
          <CalendarWeeks>
            {({ date }) => <CalendarDay className="${DAY}" render={<td data-slot="calendar-day" />} value={date} />}
          </CalendarWeeks>
        </CalendarGrid>`;
/** What a month takes, in the words of the design, and when it opens on the `month` it is given. */
const monthProps = (opensOn: string) =>
  `/** The language it is written in, and with it the first day of its week; the page's when not given. */
  locale?: string;
  /** The last day that can be picked, YYYY-MM-DD. */
  max?: string;
  /** The first day that can be picked, YYYY-MM-DD. */
  min?: string;
  /** The month it opens on, YYYY-MM${opensOn} */
  month?: string;`;

const CALENDAR = `import {
  ${MONTH_PARTS}
  Calendar as CalendarPrimitive,
  type CalendarValue,
} from "@ui-sdk/react/calendar";
import { isISODate } from "@ui-sdk/react/date";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { type Item, itemsOf } from "@/lib/items";

type Mode = "multiple" | "range" | "single";

/** The days picked, in their order, as each mode takes them: a range is its ends. */
const pickedIn = (mode: Mode, days: readonly string[]): CalendarValue => {
  const [first] = days;
  const last = days.at(-1);
  if (mode === "multiple") {
    return [...days];
  }
  if (mode === "range") {
    return first && last ? [first, last] : null;
  }
  return first ?? null;
};
const daysOf = (value: CalendarValue): string[] => (typeof value === "string" ? [value] : [...(value ?? [])]);

/** A month to pick a day in, or several or a range of them by \`mode\`. Days are written YYYY-MM-DD. */
function Calendar({
  "aria-label": ariaLabel,
  className,
  disabled,
  label,
  locale,
  max,
  min,
  mode = "single",
  month,
  onValueChange,
  today,
  value = [],
}: {
  /** What a calendar that no label names is called; "Calendar" when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  label?: string;
  ${monthProps("; when not given, that of the first day picked, else today's.")}
  mode?: Mode;
  onValueChange?: (value: string[]) => void;
  /** The day marked as today, the real one when not given. */
  today?: string;
  value?: readonly Item[] | string;
}) {
  const { disabled: off, labelId, labelledBy } = useInField(label);
  const days = itemsOf(value)
    .map((day) => day.label)
    .filter(isISODate)
    .sort();
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      ${GROUP_LABEL}
      <CalendarPrimitive
        aria-label={ariaLabel ?? (labelledBy ? undefined : "Calendar")}
        aria-labelledby={labelledBy}
        className="${MONTH_BOX} rounded-lg border"
        data-slot="calendar"
        defaultMonth={month}
        defaultValue={pickedIn(mode, days)}
        disabled={disabled || off}
        locale={locale}
        max={max}
        min={min}
        mode={mode}
        onValueChange={(next) => onValueChange?.(daysOf(next))}
        role="group"
        today={today}
      >
        ${MONTH}
      </CalendarPrimitive>
    </div>
  );
}

export { Calendar };
`;

const DATE_PICKER = `import { datePattern } from "@ui-sdk/react/date";
import {
  ${MONTH_PARTS}
  DatePickerContent,
  DatePickerInput,
  DatePicker as DatePickerPrimitive,
  DatePickerTrigger,
} from "@ui-sdk/react/date-picker";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { overlayContainer } from "@/lib/overlay";

${fieldVariants("datePicker")}

/** How a date is written in the language of the field, or of the page. */
const patternOf = (locale?: string) =>
  datePattern(locale ?? (typeof document === "undefined" ? undefined : document.documentElement.lang || undefined)).placeholder;

/** A date typed, or picked in the month that the button at the end of its field opens. */
function DatePicker({
  "aria-label": ariaLabel,
  className,
  disabled,
  invalid,
  label,
  locale,
  max,
  min,
  month,
  name,
  onValueChange,
  open,
  placeholder,
  size = "md",
  today,
  value,
}: {
  /** What a field that no label names is called; "Date" when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  label?: string;
  ${monthProps(" while it has no date; today's when not given.")}
  name?: string;
  onValueChange?: (value: string) => void;
  open?: boolean;
  placeholder?: string;
  /** The day marked as today, the real one when not given. */
  today?: string;
  /** Its date, YYYY-MM-DD, as a form sends it. */
  value?: string;
} & VariantProps<typeof datePickerVariants>) {
  const { id, labelId, labelledBy } = useInField(label);
  return (
    <DatePickerPrimitive
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
      container={overlayContainer()}
      defaultMonth={month}
      defaultOpen={open}
      defaultValue={value || null}
      disabled={disabled}
      locale={locale}
      max={max}
      min={min}
      name={name}
      onValueChange={(next) => onValueChange?.(typeof next === "string" ? next : "")}
      render={<div data-slot="root" />}
      today={today}
    >
      ${POINTING_LABEL}
      <div className="relative flex min-w-0 flex-col">
        <DatePickerInput
          aria-label={ariaLabel ?? (labelledBy ? undefined : "Date")}
          aria-labelledby={labelledBy}
          className={cn(datePickerVariants({ size }), "pe-9 tabular-nums")}
          data-slot="date-picker-input"
          placeholder={placeholder || patternOf(locale)}
          render={<input aria-invalid={invalid || undefined} id={id} />}
        />
        <DatePickerTrigger className="${END_BUTTON} end-1.5" data-slot="date-picker-trigger">
          ${CALENDAR_ICON}
        </DatePickerTrigger>
      </div>
      <DatePickerContent className="${POPUP} ${MONTH_BOX}" render={<div data-slot="date-picker-popup" />} sideOffset={6}>
        ${MONTH}
      </DatePickerContent>
    </DatePickerPrimitive>
  );
}

export { DatePicker, datePickerVariants };
`;

/** The box of a field typed one part at a time: a field's, whose marks are those of what is in it. */
const SEGMENTED_BOX = `inline-flex items-center cursor-text ${FIELD_BOX.replaceAll(
  "focus-visible:",
  "focus-within:"
)
  .replaceAll("disabled:", "data-disabled:")
  .replace("aria-invalid:", "data-invalid:")}`;
const SEGMENT =
  "field-sizing-content box-content w-[2ch] flex-none rounded-sm bg-transparent p-0.5 text-center text-inherit tabular-nums leading-tight outline-none selection:bg-transparent placeholder:text-muted-foreground focus:bg-accent focus:text-accent-foreground disabled:cursor-not-allowed data-[type=dayPeriod]:ms-1 data-[type=dayPeriod]:w-[3ch] data-[type=year]:w-[4ch]";

/** A date or a time typed one part at a time: ui-sdk's, its parts named and its label beside it. */
const segmented = ({
  about,
  at,
  module,
  own,
  pass,
  props,
  takes,
}: {
  readonly about: string;
  readonly at: "date-input" | "time-input";
  readonly module: "DateInput" | "TimeInput";
  readonly own: string;
  readonly pass: string;
  readonly props: string;
  readonly takes: string;
}) => {
  const variants = `${module.charAt(0).toLowerCase()}${module.slice(1)}Variants`;
  return `import { ${module} as ${module}Primitive, ${module}Segment } from "@ui-sdk/react/${at}";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";

const ${variants} = cva(
  "${SEGMENTED_BOX}",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "h-11",
        md: "h-9",
        sm: "h-8",
      },
    },
  }
);

/** ${about} */
function ${module}({
  "aria-label": ariaLabel,
  className,
  disabled,
${takes}
  invalid,
  label,
  max,
  min,
  name,
  onValueChange,
  size = "md",
  value,
}: {
  /** What a field that no label names is called; "${own}" when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
${props}
  invalid?: boolean;
  label?: string;
  max?: string;
  min?: string;
  name?: string;
  onValueChange?: (value: string) => void;
  value?: string;
} & VariantProps<typeof ${variants}>) {
  const { invalid: refused, labelId, labelledBy } = useInField(label);
  const wrong = invalid || refused;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      ${GROUP_LABEL}
      <${module}Primitive
        aria-label={ariaLabel ?? (labelledBy ? undefined : "${own}")}
        aria-labelledby={labelledBy}
        className={${variants}({ size })}
        data-slot="${at}"
        defaultValue={value || null}
        disabled={disabled}
${pass}
        max={max}
        min={min}
        name={name}
        onValueChange={(next) => onValueChange?.(next ?? "")}
        render={<div data-invalid={wrong ? "" : undefined} />}
      >
        {({ segments }) =>
          segments.map((segment) => (
            <${module}Segment
              className={segment.editable ? "${SEGMENT}" : "whitespace-pre text-muted-foreground"}
              key={segment.key}
              render={
                segment.editable ? (
                  <input aria-invalid={wrong || undefined} data-slot="${at}-segment" />
                ) : (
                  <span data-slot="${at}-separator" />
                )
              }
              segment={segment}
            />
          ))
        }
      </${module}Primitive>
    </div>
  );
}

export { ${module}, ${variants} };
`;
};

const DATE_INPUT = segmented({
  about: "A date typed one part at a time, YYYY-MM-DD as a form sends it.",
  at: "date-input",
  module: "DateInput",
  own: "Date",
  pass: "        locale={locale}",
  props: `  /** The language that orders its parts; the page's when not given. */
  locale?: string;`,
  takes: "  locale,",
});

const TIME_INPUT = segmented({
  about:
    "A time typed one part at a time, HH:MM or HH:MM:SS of 24 hours as a form sends it.",
  at: "time-input",
  module: "TimeInput",
  own: "Time",
  pass: `        granularity={seconds ? "second" : "minute"}
        hourCycle={hourCycle === "24" ? 24 : 12}`,
  props: `  /** How it is typed; what a form sends is of 24 hours. */
  hourCycle?: "12" | "24";
  seconds?: boolean;`,
  takes: `  hourCycle = "12",
  seconds,`,
});

export const DATES_STARTERS: Readonly<Record<string, string>> = {
  Calendar: CALENDAR,
  DateInput: DATE_INPUT,
  DatePicker: DATE_PICKER,
  TimeInput: TIME_INPUT,
};
