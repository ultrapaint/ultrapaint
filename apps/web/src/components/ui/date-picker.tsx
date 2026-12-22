import {
  DatePickerClear as ClearPrimitive,
  DatePickerContent as ContentPrimitive,
  DatePickerHint as HintPrimitive,
  DatePickerInput as InputPrimitive,
  DatePickerPreset as PresetPrimitive,
  DatePicker as RootPrimitive,
  DatePickerTrigger as TriggerPrimitive,
} from "@ui-sdk/react/date-picker";
import { CalendarIcon, XIcon } from "lucide-react";
import { createContext, use } from "react";
import { cn } from "@/lib/cn";
import { partButtonVariants } from "./button.tsx";
import { CalendarMonths } from "./calendar.tsx";
import {
  fieldBoxButtonClass,
  fieldBoxClass,
  fieldBoxInputClass,
  popupClass,
} from "./looks.ts";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import { classed, type Styled } from "./styled.ts";

const Months = createContext<number | undefined>(undefined);

/** A date typed or picked: the field's box, with its input and the button that opens the calendar. */
const DatePicker: typeof RootPrimitive = ({ className, ...props }) => (
  <Months value={props.months}>
    <RootPrimitive
      className={classed(fieldBoxClass, className)}
      container={overlayContainer()}
      {...props}
    />
  </Months>
);

/** The date typed; in a range, a second one with `end`, and the first as wide as its date. */
function DatePickerInput({
  className,
  ...props
}: Omit<Styled<typeof InputPrimitive>, "children">) {
  return (
    <InputPrimitive
      className={cn(
        fieldBoxInputClass,
        "tabular-nums in-data-[mode=range]:[field-sizing:content] in-data-[mode=range]:has-[~[data-slot=date-picker-input]]:w-auto in-data-[mode=range]:has-[~[data-slot=date-picker-input]]:flex-none",
        className
      )}
      {...props}
    />
  );
}

function DatePickerTrigger({
  children = <CalendarIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof TriggerPrimitive>) {
  return (
    <TriggerPrimitive
      className={cn(fieldBoxButtonClass, "last:mr-px", className)}
      {...props}
    >
      {children}
    </TriggerPrimitive>
  );
}

/**
 * The calendar, or what is given in its place: its presets beside a `CalendarMonths`. What
 * it holds of a calendar are the parts of `calendar.tsx`, which read the picker they are in.
 */
function DatePickerContent({
  align = "start",
  children,
  className,
  sideOffset = 4,
  ...props
}: Styled<typeof ContentPrimitive>) {
  const months = use(Months);
  return (
    <ContentPrimitive
      align={align}
      className={cn(popupClass, "flex w-max flex-col gap-2 p-3", className)}
      collisionPadding={WINDOW_EDGE}
      sideOffset={sideOffset}
      {...props}
    >
      {children ?? <CalendarMonths months={months} />}
    </ContentPrimitive>
  );
}

/** The format a date is typed in, for a field that does not show it. */
function DatePickerHint({ className, ...props }: Styled<typeof HintPrimitive>) {
  return (
    <HintPrimitive
      className={cn(
        "shrink-0 px-1 font-field text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

/** Empties the field; hidden while it is empty. */
function DatePickerClear({
  children = <XIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof ClearPrimitive>) {
  return (
    <ClearPrimitive
      aria-label="Clear"
      className={cn(fieldBoxButtonClass, "data-empty:invisible", className)}
      {...props}
    >
      {children}
    </ClearPrimitive>
  );
}

/** A date set in one press: "Today". */
function DatePickerPreset({
  className,
  ...props
}: Styled<typeof PresetPrimitive>) {
  return (
    <PresetPrimitive
      className={cn(
        partButtonVariants({ size: "sm", variant: "ghost" }),
        "justify-start data-selected:bg-accent",
        className
      )}
      {...props}
    />
  );
}

export {
  DatePicker,
  DatePickerClear,
  DatePickerContent,
  DatePickerHint,
  DatePickerInput,
  DatePickerPreset,
  DatePickerTrigger,
};
