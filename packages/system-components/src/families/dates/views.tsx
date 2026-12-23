/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  Calendar,
  CalendarDay,
  type CalendarDayState,
  CalendarGrid,
  CalendarHeading,
  type CalendarMode,
  CalendarNext,
  CalendarPrevious,
  type CalendarValue,
  CalendarWeekdays,
  CalendarWeeks,
} from "@ui-sdk/react/calendar";
import { datePattern, isISODate } from "@ui-sdk/react/date";
import {
  DateInput,
  DateInputSegment,
  type DateInputState,
} from "@ui-sdk/react/date-input";
import { DatePicker, DatePickerInput } from "@ui-sdk/react/date-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import {
  TimeInput,
  TimeInputSegment,
  type TimeInputState,
} from "@ui-sdk/react/time-input";
import { type ComponentProps, useCallback, useState } from "react";
import { useComponentFrame, useOverlay, usePlacement } from "../../frame.ts";
import {
  anchoredProps,
  BESIDE,
  bool,
  CalendarIcon,
  Chevron,
  InFrame,
  labelsOf,
  named,
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  startKey,
  startsAt,
  str,
  useDisabled,
  useFieldLabel,
  useFocusMark,
  useInvalid,
} from "../views-kit.tsx";

/** The language of a date whose design names none: the canvas has no page to take one from. */
const DEFAULT_LOCALE = "en-US";
/** The month of a calendar that says neither one nor a day: any, so long as it is always the same. */
const DEFAULT_MONTH = "2027-01";
const MONTH_RE = /^\d{4}-(?:0[1-9]|1[0-2])$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const MODES: readonly CalendarMode[] = ["single", "multiple", "range"];

/**
 * A language `Intl` has the words of. One half typed in the inspector would throw, and one it does
 * not have, as "english", would be drawn in the machine's own.
 */
const localeOf = (props: SystemComponentProps) => {
  try {
    const [known] = Intl.DateTimeFormat.supportedLocalesOf(str(props.locale));
    return known ?? DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
};
const dateOf = (value: unknown) => {
  const date = str(value).trim();
  return isISODate(date) ? date : undefined;
};
const timeOf = (value: unknown) => {
  const time = str(value).trim();
  return TIME_RE.test(time) ? time : undefined;
};

/**
 * What a month is drawn from, all of it said by the design: without a `month` it is the first day
 * picked's, without a `today` no day is today. Left out, ui-sdk takes both from the clock, and the
 * language from the page (ADR 0015).
 */
const monthOf = (
  props: SystemComponentProps,
  first: string | undefined,
  interactive: boolean
) => {
  const asked = str(props.month).trim();
  const month = MONTH_RE.test(asked)
    ? asked
    : (first ?? DEFAULT_MONTH).slice(0, 7);
  return {
    ...(interactive ? { defaultMonth: month } : { month }),
    locale: localeOf(props),
    max: dateOf(props.max),
    min: dateOf(props.min),
    today: dateOf(props.today) ?? "",
  };
};

/**
 * A day with the states a look draws it in: picked, or the end of a range, `checked`; between the
 * ends, `highlighted`; today, `active`. ui-sdk's `data-selected` is all of the first two at once.
 */
const drawDay = (
  {
    "data-selected": _,
    ...day
  }: ComponentProps<"td"> & {
    readonly "data-selected"?: string;
  },
  { inRange, rangeEnd, rangeStart, selected, today }: CalendarDayState
) => {
  const between = inRange && !(rangeStart || rangeEnd);
  return (
    <td
      {...day}
      data-active={today ? "" : undefined}
      data-checked={selected && !between ? "" : undefined}
      data-highlighted={between ? "" : undefined}
    />
  );
};

/** A month, inside its calendar: its name between the two that turn it, over its days. */
const Month = () => (
  <>
    <div data-system="calendar-header">
      <CalendarPrevious>
        <Chevron />
      </CalendarPrevious>
      <CalendarHeading />
      <CalendarNext>
        <Chevron />
      </CalendarNext>
    </div>
    <CalendarGrid>
      <CalendarWeekdays />
      <CalendarWeeks>
        {({ date }) => <CalendarDay render={drawDay} value={date} />}
      </CalendarWeeks>
    </CalendarGrid>
  </>
);

/** The day the keyboard starts from: the one picked, else the first that can be. */
const DAY_STOP = '[data-slot="calendar-day"][tabindex="0"]';

/** The days picked, in their order, as ui-sdk takes them in each mode: a range is its ends. */
const pickedIn = (
  mode: CalendarMode,
  days: readonly string[]
): CalendarValue => {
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

function SystemCalendar(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const { label, nameProps } = useFieldLabel(props, "Calendar");
  const mode = MODES.find((m) => m === props.mode) ?? "single";
  const days = labelsOf(props.value).filter(isISODate).sort();
  const month = monthOf(props, days[0], interactive);
  return (
    <div {...rootOf(props, "field")}>
      {label}
      <Calendar
        {...month}
        {...startsAt(interactive, pickedIn(mode, days))}
        {...nameProps}
        disabled={useDisabled(props)}
        key={startKey(interactive, `${mode}:${days}:${JSON.stringify(month)}`)}
        mode={mode}
        role="group"
      >
        <Month />
      </Calendar>
    </div>
  );
}

function SystemDatePicker(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const value = dateOf(props.value) ?? "";
  // Starts again when the design's own date changes, as any control does.
  return <DateField key={startKey(interactive, value)} {...props} />;
}

/**
 * ui-sdk's date field beside a popover of its calendar. Its own popup, a DatePickerContent, cannot
 * be told which frame to hear (`hears`), so it stays closed and this one opens.
 */
function DateField(props: SystemComponentProps) {
  const { interactive, ...overlay } = useOverlay(props.open);
  const { onOpenChange } = overlay;
  // Beside the field, not the button at its end.
  const [input, setInput] = useState<HTMLInputElement | null>(null);
  const { content, popup } = usePlacement({
    ...BESIDE,
    anchor: input ?? undefined,
  });
  const designed = dateOf(props.value) ?? null;
  const [picked, setPicked] = useState(designed);
  const value = interactive ? picked : designed;
  // The month the design names is where it starts; from then on it opens on the date picked or typed.
  const month = monthOf(
    value && value !== designed ? { ...props, month: undefined } : props,
    value ?? undefined,
    interactive
  );
  const pick = useCallback(
    (next: CalendarValue) => setPicked(typeof next === "string" ? next : null),
    []
  );
  // The field's keys open the popover. The field takes what was typed as its date only when it is
  // left, so it is left first, for the popover to open on that date's month.
  const openFromKeys = useCallback<typeof onOpenChange>(
    (next, details) => {
      input?.blur();
      onOpenChange(next, details);
    },
    [input, onOpenChange]
  );
  const pickAndClose = useCallback<
    NonNullable<ComponentProps<typeof Calendar>["onValueChange"]>
  >(
    (next, details) => {
      // None is the day already picked, pressed again.
      if (next !== null) {
        pick(next);
      }
      onOpenChange(false, details);
    },
    [onOpenChange, pick]
  );
  const dayStop = useCallback(
    () => popup.current?.querySelector<HTMLElement>(DAY_STOP),
    [popup]
  );
  const { id, nameProps, pointing } = useFieldLabel(props, "Date");
  const disabled = useDisabled(props);
  const invalid = useInvalid(props);
  return (
    <Popover {...overlay} modal={false}>
      <DatePicker
        {...month}
        disabled={disabled}
        onOpenChange={openFromKeys}
        onValueChange={pick}
        open={false}
        // The popup is inside it: a link's press is the field's, not one in the popup.
        render={
          <div
            {...rootOf(props, "field")}
            data-open={overlay.open ? "" : undefined}
            onClickCapture={undefined}
          />
        }
        value={value}
      >
        {pointing}
        <div data-system="end-box" onClickCapture={props.onClickCapture}>
          <DatePickerInput
            {...nameProps}
            placeholder={
              str(props.placeholder) || datePattern(month.locale).placeholder
            }
            ref={setInput}
            render={
              <input
                aria-invalid={invalid || undefined}
                data-invalid={invalid ? "" : undefined}
                id={id}
              />
            }
          />
          <PopoverTrigger
            aria-label="Choose a date"
            disabled={disabled}
            render={<button data-slot="date-picker-trigger" type="button" />}
          >
            <CalendarIcon />
          </PopoverTrigger>
        </div>
        <InFrame>
          <PopoverContent
            {...anchoredProps(props)}
            {...content}
            {...nameProps}
            anchor={input}
            data-system-popup=""
            finalFocus={interactive ? undefined : "none"}
            initialFocus={dayStop}
            ref={popup}
            render={named("date-picker-popup")}
          >
            <Calendar
              {...month}
              deselectable
              disabled={disabled}
              key={startKey(interactive, JSON.stringify(month))}
              onValueChange={pickAndClose}
              value={value}
            >
              <Month />
            </Calendar>
          </PopoverContent>
        </InFrame>
      </DatePicker>
    </Popover>
  );
}

/** What a field typed one part at a time shares with the other: its label, its box and its marks. */
const useSegmented = (props: SystemComponentProps, fallback: string) => {
  const { interactive } = useComponentFrame();
  const { label, nameProps } = useFieldLabel(props, fallback);
  const invalid = useInvalid(props);
  const mark = useFocusMark();
  return {
    box: {
      ...nameProps,
      ...mark,
      disabled: useDisabled(props),
      render: <div data-invalid={invalid ? "" : undefined} />,
    },
    interactive,
    invalid,
    label,
  };
};

/** The parts of a date or a time: a box for each number, and what is written between them. */
const segments = (
  at: "date-input" | "time-input",
  { segments: parts }: Pick<DateInputState | TimeInputState, "segments">,
  invalid: boolean
) => {
  const Segment = at === "date-input" ? DateInputSegment : TimeInputSegment;
  return parts.map((segment) => (
    <Segment
      key={segment.key}
      render={
        segment.editable ? (
          <input aria-invalid={invalid || undefined} />
        ) : (
          <span data-slot={`${at}-separator`} />
        )
      }
      segment={segment}
    />
  ));
};

function SystemDateInput(props: SystemComponentProps) {
  const { box, interactive, invalid, label } = useSegmented(props, "Date");
  const locale = localeOf(props);
  const value = dateOf(props.value) ?? null;
  return (
    <div {...rootOf(props, "field")}>
      {label}
      <DateInput
        {...box}
        {...startsAt(interactive, value)}
        data-slot="date-input"
        key={startKey(interactive, `${value}:${locale}`)}
        locale={locale}
        max={dateOf(props.max)}
        min={dateOf(props.min)}
      >
        {(state) => segments("date-input", state, invalid)}
      </DateInput>
    </div>
  );
}

function SystemTimeInput(props: SystemComponentProps) {
  const { box, interactive, invalid, label } = useSegmented(props, "Time");
  const value = timeOf(props.value) ?? null;
  const granularity = bool(props.seconds) ? "second" : "minute";
  const hourCycle = str(props.hourCycle) === "24" ? 24 : 12;
  return (
    <div {...rootOf(props, "field")}>
      {label}
      <TimeInput
        {...box}
        {...startsAt(interactive, value)}
        data-slot="time-input"
        granularity={granularity}
        hourCycle={hourCycle}
        key={startKey(interactive, `${value}:${granularity}:${hourCycle}`)}
        locale={DEFAULT_LOCALE}
        max={timeOf(props.max)}
        min={timeOf(props.min)}
      >
        {(state) => segments("time-input", state, invalid)}
      </TimeInput>
    </div>
  );
}

/** The family's views, by the name an instance gives. */
export const DATES_VIEWS: SystemComponentViews = {
  Calendar: SystemCalendar,
  DateInput: SystemDateInput,
  DatePicker: SystemDatePicker,
  TimeInput: SystemTimeInput,
};
