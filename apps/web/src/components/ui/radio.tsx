import {
  RadioGroup as GroupPrimitive,
  RadioIndicator as IndicatorPrimitive,
  Radio as RadioPrimitive,
} from "@ui-sdk/react/radio";
import { cn } from "@/lib/cn";
import { classed, type Styled } from "./styled.ts";

/** Named by its field's label, or by `aria-label`. */
const RadioGroup: typeof GroupPrimitive = ({ className, ...props }) => (
  <GroupPrimitive
    className={classed("flex flex-col gap-2.5", className)}
    {...props}
  />
);

/** Put it with its text in a `<label>`, which the text presses it through. */
function Radio({
  className,
  ...props
}: Omit<Styled<typeof RadioPrimitive>, "children">) {
  return (
    <RadioPrimitive
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-full border border-muted-foreground outline-none transition-shadow after:absolute after:-inset-x-2 after:-inset-y-1.5 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid focus-visible:outline-offset-2 disabled:cursor-not-allowed aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-disabled:opacity-50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    >
      <RadioIndicator />
    </RadioPrimitive>
  );
}

/** The dot of the radio chosen. `Radio` draws it. */
function RadioIndicator({
  className,
  ...props
}: Styled<typeof IndicatorPrimitive>) {
  return (
    <IndicatorPrimitive
      className={cn("size-1.5 rounded-full bg-current", className)}
      {...props}
    />
  );
}

export { Radio, RadioGroup, RadioIndicator };
