import {
  DateInput as RootPrimitive,
  DateInputSegment as SegmentPrimitive,
} from "@ui-sdk/react/date-input";
import { cn } from "@/lib/cn";
import { fieldBoxClass, segmentClass } from "./looks.ts";
import type { Styled } from "./styled.ts";

/** A date typed a part at a time, in the order its language writes it. Named by its field's label, or by `aria-label`. */
function DateInput({
  className,
  ...props
}: Omit<Styled<typeof RootPrimitive>, "children">) {
  return (
    <RootPrimitive className={cn(fieldBoxClass, "px-2", className)} {...props}>
      {({ segments }) =>
        segments.map((segment) => (
          <DateInputSegment key={segment.key} segment={segment} />
        ))
      }
    </RootPrimitive>
  );
}

/** One part, or the text between two. `DateInput` draws them. */
function DateInputSegment({
  className,
  ...props
}: Styled<typeof SegmentPrimitive>) {
  return (
    <SegmentPrimitive className={cn(segmentClass, className)} {...props} />
  );
}

export { DateInput, DateInputSegment };
