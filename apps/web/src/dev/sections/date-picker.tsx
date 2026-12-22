import { CalendarMonths } from "../../components/ui/calendar.tsx";
import {
  DatePicker,
  DatePickerClear,
  DatePickerContent,
  DatePickerHint,
  DatePickerInput,
  DatePickerPreset,
  DatePickerTrigger,
} from "../../components/ui/date-picker.tsx";
import { Field, FieldLabel } from "../../components/ui/field.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Typed, or picked from its calendar">
      <DatePicker defaultValue="2026-10-16" today="2026-10-14">
        <DatePickerInput aria-label="Due" />
        <DatePickerTrigger />
        <DatePickerContent />
      </DatePicker>
    </Specimen>
    <Specimen name="Empty, in a field, with its format">
      <Field>
        <FieldLabel>Launch</FieldLabel>
        <DatePicker>
          <DatePickerInput placeholder="" />
          <DatePickerHint />
          <DatePickerTrigger />
          <DatePickerContent />
        </DatePicker>
      </Field>
    </Specimen>
    <Specimen name="Presets, and a way to empty it">
      <DatePicker defaultValue="2026-10-16" today="2026-10-14">
        <DatePickerInput aria-label="Review" />
        <DatePickerClear />
        <DatePickerTrigger />
        <DatePickerContent className="flex-row gap-3">
          <div className="flex w-24 flex-col gap-0.5">
            <DatePickerPreset value="2026-10-14">Today</DatePickerPreset>
            <DatePickerPreset value="2026-10-16">Friday</DatePickerPreset>
            <DatePickerPreset value="2026-10-21">In a week</DatePickerPreset>
          </div>
          <div className="flex flex-col gap-2">
            <CalendarMonths />
          </div>
        </DatePickerContent>
      </DatePicker>
    </Specimen>
    <Specimen className="w-64" name="A range">
      <DatePicker
        defaultValue={["2026-10-21", "2026-11-04"]}
        mode="range"
        months={2}
        today="2026-10-14"
      >
        <DatePickerInput aria-label="From" />
        <span aria-hidden className="text-muted-foreground">
          –
        </span>
        <DatePickerInput aria-label="To" end />
        <DatePickerTrigger />
        <DatePickerContent />
      </DatePicker>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <DatePicker data-force={force} defaultValue="2026-10-16">
          <DatePickerInput aria-label={name} data-force={force} />
          <DatePickerTrigger />
          <DatePickerContent />
        </DatePicker>
      </Specimen>
    ))}
    <Specimen name="Invalid">
      <DatePicker defaultValue="2026-10-16">
        <DatePickerInput aria-invalid aria-label="Starts" />
        <DatePickerTrigger />
        <DatePickerContent />
      </DatePicker>
    </Specimen>
    <Specimen name="Disabled">
      <DatePicker defaultValue="2026-10-16" disabled>
        <DatePickerInput aria-label="Closed" />
        <DatePickerTrigger />
        <DatePickerContent />
      </DatePicker>
    </Specimen>
  </>
);
