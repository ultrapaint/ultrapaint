import {
  CalendarDay as DayPrimitive,
  CalendarGrid as GridPrimitive,
  CalendarHeading as HeadingPrimitive,
  CalendarMonthSelect as MonthSelectPrimitive,
  CalendarNext as NextPrimitive,
  CalendarPrevious as PreviousPrimitive,
  Calendar as RootPrimitive,
  CalendarWeekday as WeekdayPrimitive,
  CalendarWeekdays as WeekdaysPrimitive,
  CalendarWeeks as WeeksPrimitive,
  CalendarYearSelect as YearSelectPrimitive,
} from "@ui-sdk/react/calendar";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { partButtonVariants } from "./button.tsx";
import { fadedClass, ringOffClass } from "./looks.ts";
import type { Styled } from "./styled.ts";

/** What a calendar holds unless it is given parts: the month between its steps, over its days. */
function CalendarMonths({ months = 1 }: { months?: number }) {
  return (
    <>
      <div className="flex items-center gap-1">
        <CalendarPrevious />
        <CalendarHeading />
        <CalendarNext />
      </div>
      <div className="flex items-start gap-4">
        {Array.from({ length: months }, (_, offset) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a month is its place after the first
          <CalendarGrid key={offset} offset={offset} />
        ))}
      </div>
    </>
  );
}

function Calendar({
  children,
  className,
  ...props
}: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(fadedClass, "flex w-fit flex-col gap-2", className)}
      {...props}
    >
      {children ?? <CalendarMonths months={props.months} />}
    </RootPrimitive>
  );
}

/** The month shown, or the first and the last of several. */
function CalendarHeading({
  className,
  ...props
}: Styled<typeof HeadingPrimitive>) {
  return (
    <HeadingPrimitive
      className={cn(
        "min-w-0 flex-1 truncate text-center font-control",
        className
      )}
      {...props}
    />
  );
}

const stepClass = partButtonVariants({ size: "icon-sm", variant: "ghost" });

function CalendarPrevious({
  children = <ChevronLeftIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof PreviousPrimitive>) {
  return (
    <PreviousPrimitive className={cn(stepClass, className)} {...props}>
      {children}
    </PreviousPrimitive>
  );
}

function CalendarNext({
  children = <ChevronRightIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof NextPrimitive>) {
  return (
    <NextPrimitive className={cn(stepClass, className)} {...props}>
      {children}
    </NextPrimitive>
  );
}

/** The browser's own select, so its list is the system's. */
const selectClass =
  "h-control-sm w-full min-w-0 cursor-pointer appearance-none rounded-md border border-transparent bg-muted pr-6 pl-2 font-field outline-none transition-colors hover:border-input-hover focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&_option]:bg-popover [&_option]:text-popover-foreground";

/** As wide as its longest name: `monthFormat="short"` keeps a calendar as narrow as its days. */
const SelectBox = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <span className={cn("relative flex shrink-0 items-center", className)}>
    {children}
    <ChevronDownIcon
      aria-hidden
      className="pointer-events-none absolute right-1.5 size-3 text-muted-foreground"
    />
  </span>
);

function CalendarMonthSelect({
  className,
  ...props
}: Styled<typeof MonthSelectPrimitive>) {
  return (
    <SelectBox className="grow">
      <MonthSelectPrimitive className={cn(selectClass, className)} {...props} />
    </SelectBox>
  );
}

function CalendarYearSelect({
  className,
  ...props
}: Styled<typeof YearSelectPrimitive>) {
  return (
    <SelectBox>
      <YearSelectPrimitive className={cn(selectClass, className)} {...props} />
    </SelectBox>
  );
}

/** One month's days; `offset` counts the months after the first shown. */
function CalendarGrid({
  children = (
    <>
      <CalendarWeekdays />
      <CalendarWeeks />
    </>
  ),
  className,
  ...props
}: Styled<typeof GridPrimitive>) {
  return (
    <GridPrimitive
      className={cn(
        "border-separate border-spacing-x-0 border-spacing-y-0.5",
        className
      )}
      {...props}
    >
      {children}
    </GridPrimitive>
  );
}

function CalendarWeekdays({
  children = (index) => <CalendarWeekday index={index} />,
  ...props
}: ComponentProps<typeof WeekdaysPrimitive>) {
  return <WeekdaysPrimitive {...props}>{children}</WeekdaysPrimitive>;
}

function CalendarWeekday({
  className,
  ...props
}: Styled<typeof WeekdayPrimitive>) {
  return (
    <WeekdayPrimitive
      className={cn(
        "size-7 p-0 text-center font-body-small text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

function CalendarWeeks({
  children = (cell) => <CalendarDay value={cell.date} />,
  ...props
}: ComponentProps<typeof WeeksPrimitive>) {
  return <WeeksPrimitive {...props}>{children}</WeeksPrimitive>;
}

/** A day: today is ringed, a chosen one filled, and the days between two ends join them. */
function CalendarDay({ className, ...props }: Styled<typeof DayPrimitive>) {
  return (
    <DayPrimitive
      className={cn(
        ringOffClass,
        "size-7 cursor-pointer select-none rounded-md p-0 text-center font-field tabular-nums hover:bg-accent focus-visible:relative focus-visible:outline-offset-1 data-disabled:pointer-events-none data-range-middle:rounded-none data-range-start:not-data-range-end:rounded-r-none data-range-end:not-data-range-start:rounded-l-none data-preview:bg-accent data-range-end:bg-primary data-range-middle:bg-accent data-range-start:bg-primary data-selected:not-data-range-middle:bg-primary data-outside:not-data-selected:text-muted-foreground data-range-end:text-primary-foreground data-range-start:text-primary-foreground data-selected:not-data-range-middle:text-primary-foreground data-unavailable:text-muted-foreground data-unavailable:line-through data-disabled:opacity-50 data-today:not-data-selected:ring-1 data-today:not-data-selected:ring-input-hover data-today:not-data-selected:ring-inset",
        className
      )}
      {...props}
    />
  );
}

export {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarMonthSelect,
  CalendarMonths,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  CalendarYearSelect,
};
