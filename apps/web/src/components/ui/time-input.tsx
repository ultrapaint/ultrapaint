import {
  TimeInput as RootPrimitive,
  TimeInputSegment as SegmentPrimitive,
} from "@ui-sdk/react/time-input";
import { cn } from "@/lib/cn";
import { fieldBoxClass, segmentClass } from "./looks.ts";
import type { Styled } from "./styled.ts";

/** A time typed a part at a time, on the clock its language uses. Named by its field's label, or by `aria-label`. */
function TimeInput({
  className,
  ...props
}: Omit<Styled<typeof RootPrimitive>, "children">) {
  return (
    <RootPrimitive className={cn(fieldBoxClass, "px-2", className)} {...props}>
      {({ segments }) =>
        segments.map((segment) => (
          <TimeInputSegment key={segment.key} segment={segment} />
        ))
      }
    </RootPrimitive>
  );
}

/** One part, or the text between two. `TimeInput` draws them. */
function TimeInputSegment({
  className,
  ...props
}: Styled<typeof SegmentPrimitive>) {
  return (
    <SegmentPrimitive className={cn(segmentClass, className)} {...props} />
  );
}

export { TimeInput, TimeInputSegment };
