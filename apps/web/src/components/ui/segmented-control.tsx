import {
  SegmentedControlIndicator as IndicatorPrimitive,
  SegmentedControlItem as ItemPrimitive,
  SegmentedControl as RootPrimitive,
} from "@ui-sdk/react/segmented-control";
import { cn } from "@/lib/cn";
import { classed, type Styled } from "./styled.ts";

/** One of a few options, on a muted track. Named by its field's label, or by `aria-label`. */
const SegmentedControl: typeof RootPrimitive = ({
  className,
  children,
  ...props
}) => (
  <RootPrimitive
    className={classed(
      "relative isolate flex h-control w-full min-w-0 items-stretch gap-0.5 rounded-md bg-muted p-0.5 data-[orientation=vertical]:h-fit data-[orientation=vertical]:flex-col",
      className
    )}
    {...props}
  >
    {(state) => {
      const options =
        typeof children === "function" ? children(state) : children;
      return (
        <>
          <SegmentedControlIndicator />
          {options}
        </>
      );
    }}
  </RootPrimitive>
);

/** The chip under the option chosen, where the option is. `SegmentedControl` draws it. */
function SegmentedControlIndicator({
  className,
  ...props
}: Styled<typeof IndicatorPrimitive>) {
  return (
    <IndicatorPrimitive
      className={cn(
        "absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) -z-1 not-data-visible:hidden h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) rounded-[calc(var(--radius-md)-2px)] bg-card dark:bg-foreground/13",
        className
      )}
      {...props}
    />
  );
}

/** One option. Its sides give first in a narrow row of the inspector (`@container/fields`). */
function SegmentedControlItem({
  className,
  ...props
}: Styled<typeof ItemPrimitive>) {
  return (
    <ItemPrimitive
      className={cn(
        "inline-flex in-data-[orientation=vertical]:min-h-row min-w-fit flex-1 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[calc(var(--radius-md)-2px)] @max-[11rem]/fields:px-px px-1.5 font-control text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-disabled:pointer-events-none data-checked:text-foreground data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      )}
      {...props}
    />
  );
}

export { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem };
