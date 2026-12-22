import {
  SliderControl as ControlPrimitive,
  SliderIndicator as IndicatorPrimitive,
  Slider as RootPrimitive,
  SliderThumb as ThumbPrimitive,
  SliderTrack as TrackPrimitive,
} from "@ui-sdk/react/slider";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

const Slider = RootPrimitive;

function SliderControl({
  className,
  ...props
}: Styled<typeof ControlPrimitive>) {
  return (
    <ControlPrimitive
      className={cn(
        "in-data-disabled:pointer-events-none relative flex h-6 cursor-pointer touch-none items-center in-data-disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

function SliderTrack({ className, ...props }: Styled<typeof TrackPrimitive>) {
  return (
    <TrackPrimitive
      className={cn(
        "relative h-1 w-full rounded-full bg-foreground/15",
        className
      )}
      {...props}
    />
  );
}

function SliderIndicator({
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

/** The focus is on the range input inside it, so the ring is drawn around what holds it. */
function SliderThumb({ className, ...props }: Styled<typeof ThumbPrimitive>) {
  return (
    <ThumbPrimitive
      className={cn(
        "size-4 rounded-full bg-foreground outline-none after:absolute after:-inset-1 after:content-[''] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-solid has-[:focus-visible]:outline-offset-2",
        className
      )}
      {...props}
    />
  );
}

export { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack };
