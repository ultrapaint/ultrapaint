import {
  ProgressIndicator as IndicatorPrimitive,
  ProgressLabel as LabelPrimitive,
  Progress as RootPrimitive,
  ProgressTrack as TrackPrimitive,
  ProgressValue as ValuePrimitive,
} from "@ui-sdk/react/progress";
import { cn } from "@/lib/cn";
import {
  barClass,
  barLabelClass,
  barTrackClass,
  barValueClass,
} from "./looks.ts";
import type { Styled } from "./styled.ts";

/** How far a task is: `value={null}` while it is under way and no one knows how far. */
function Progress({ className, ...props }: Styled<typeof RootPrimitive>) {
  return <RootPrimitive className={cn(barClass, className)} {...props} />;
}

function ProgressLabel({ className, ...props }: Styled<typeof LabelPrimitive>) {
  return <LabelPrimitive className={cn(barLabelClass, className)} {...props} />;
}

function ProgressValue({ className, ...props }: Styled<typeof ValuePrimitive>) {
  return <ValuePrimitive className={cn(barValueClass, className)} {...props} />;
}

function ProgressTrack({ className, ...props }: Styled<typeof TrackPrimitive>) {
  return <TrackPrimitive className={cn(barTrackClass, className)} {...props} />;
}

/** With no value it passes along the track, and with motion reduced it stands, half as strong. */
function ProgressIndicator({
  className,
  ...props
}: Styled<typeof IndicatorPrimitive>) {
  return (
    <IndicatorPrimitive
      className={cn(
        "h-full rounded-full bg-primary data-indeterminate:w-1/3 data-indeterminate:animate-progress motion-reduce:data-indeterminate:w-full motion-reduce:data-indeterminate:animate-none motion-reduce:data-indeterminate:opacity-50",
        className
      )}
      {...props}
    />
  );
}

export {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
};
