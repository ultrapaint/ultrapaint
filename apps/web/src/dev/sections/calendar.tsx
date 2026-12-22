import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarMonthSelect,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekdays,
  CalendarWeeks,
  CalendarYearSelect,
} from "../../components/ui/calendar.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const TODAY = "2026-10-14";
/** The days a specimen puts under the pointer, or the keyboard on: a plain one and the chosen one. */
const FORCED_DAYS = ["2026-10-08", "2026-10-16"];

const month = { defaultMonth: "2026-10", today: TODAY } as const;

export default () => (
  <>
    <Specimen name="One day, and today">
      <Calendar aria-label="Due" defaultValue="2026-10-16" {...month} />
    </Specimen>
    <Specimen name="Several days">
      <Calendar
        aria-label="Days off"
        defaultValue={["2026-10-05", "2026-10-06", "2026-10-20"]}
        mode="multiple"
        {...month}
      />
    </Specimen>
    <Specimen name="Month and year to pick">
      <Calendar
        aria-label="Start"
        defaultValue="2026-10-16"
        monthFormat="short"
        {...month}
      >
        <div className="flex items-center gap-1">
          <CalendarPrevious />
          <CalendarMonthSelect />
          <CalendarYearSelect />
          <CalendarNext />
        </div>
        <CalendarGrid />
      </Calendar>
    </Specimen>
    <Specimen className="w-auto" name="A range over two months">
      <Calendar
        aria-label="Sprint"
        defaultValue={["2026-10-21", "2026-11-04"]}
        mode="range"
        months={2}
        {...month}
      />
    </Specimen>
    <Specimen name="Some days out of reach">
      <Calendar
        aria-label="Delivery"
        max="2026-10-28"
        min="2026-10-07"
        unavailable={(date) => date === "2026-10-15"}
        {...month}
      />
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Calendar aria-label={name} defaultValue="2026-10-16" {...month}>
          <CalendarGrid>
            <CalendarWeekdays />
            <CalendarWeeks>
              {({ date }) => (
                <CalendarDay
                  data-force={FORCED_DAYS.includes(date) ? force : undefined}
                  value={date}
                />
              )}
            </CalendarWeeks>
          </CalendarGrid>
        </Calendar>
      </Specimen>
    ))}
    <Specimen name="Disabled">
      <Calendar
        aria-label="Closed"
        defaultValue="2026-10-16"
        disabled
        {...month}
      />
    </Specimen>
  </>
);
