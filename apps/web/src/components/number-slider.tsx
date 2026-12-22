import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@/components/ui/slider";
import { cn } from "@/lib/cn";

/**
 * A whole number on a track, its value written at its end: drawn as it is dragged (`onDrag`),
 * taken once it is let go (`onCommit`).
 */
export const NumberSlider = ({
  "aria-label": ariaLabel,
  className,
  max,
  min,
  onCommit,
  onDrag,
  value,
}: {
  "aria-label": string;
  className?: string;
  max: number;
  min: number;
  onCommit: (value: number) => void;
  onDrag: (value: number) => void;
  value: number;
}) => (
  <div className={cn("flex min-w-0 items-center gap-2", className)}>
    <Slider
      className="min-w-0 flex-1"
      max={max}
      min={min}
      onValueChange={onDrag}
      onValueCommit={onCommit}
      step={1}
      value={value}
    >
      <SliderControl>
        <SliderTrack>
          <SliderIndicator />
          <SliderThumb
            aria-label={ariaLabel}
            className="size-3.5 after:-inset-1.5"
          />
        </SliderTrack>
      </SliderControl>
    </Slider>
    <span className="w-7 text-right font-body-small text-muted-foreground tabular-nums">
      {value}
    </span>
  </div>
);
