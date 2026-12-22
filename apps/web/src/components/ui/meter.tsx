import {
  MeterIndicator as IndicatorPrimitive,
  MeterLabel as LabelPrimitive,
  Meter as RootPrimitive,
  MeterTrack as TrackPrimitive,
  MeterValue as ValuePrimitive,
} from "@ui-sdk/react/meter";
import { cn } from "@/lib/cn";
import {
  barClass,
  barLabelClass,
  barTrackClass,
  barValueClass,
} from "./looks.ts";
import type { Styled } from "./styled.ts";

/** How much there is of something with an end: a quota used. A task under way is a `Progress`. */
function Meter({ className, ...props }: Styled<typeof RootPrimitive>) {
  return <RootPrimitive className={cn(barClass, className)} {...props} />;
}

function MeterLabel({ className, ...props }: Styled<typeof LabelPrimitive>) {
  return <LabelPrimitive className={cn(barLabelClass, className)} {...props} />;
}

function MeterValue({ className, ...props }: Styled<typeof ValuePrimitive>) {
  return <ValuePrimitive className={cn(barValueClass, className)} {...props} />;
}

function MeterTrack({ className, ...props }: Styled<typeof TrackPrimitive>) {
  return <TrackPrimitive className={cn(barTrackClass, className)} {...props} />;
}

function MeterIndicator({
  className,
  ...props
}: Styled<typeof IndicatorPrimitive>) {
  return (
    <IndicatorPrimitive
      className={cn("h-full rounded-full bg-primary", className)}
      {...props}
    />
  );
}

export { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue };
