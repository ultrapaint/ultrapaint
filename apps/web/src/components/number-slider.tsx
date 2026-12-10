import { Slider } from "@base-ui/react/slider";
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
  surface,
  value,
}: {
  "aria-label": string;
  className?: string;
  max: number;
  min: number;
  onCommit: (value: number) => void;
  onDrag: (value: number) => void;
  /** The surface the slider sits on, which the focus ring stands off from. */
  surface: "popover" | "sidebar";
  value: number;
}) => (
  <div className={cn("flex min-w-0 items-center gap-2", className)}>
    <Slider.Root
      aria-label={ariaLabel}
      className="min-w-0 flex-1"
      max={max}
      min={min}
      onValueChange={(next) => onDrag(next as number)}
      onValueCommitted={(next) => onCommit(next as number)}
      step={1}
      value={value}
    >
      <Slider.Control className="relative flex h-6 cursor-pointer touch-none items-center">
        <Slider.Track className="relative h-1 w-full rounded-full bg-foreground/15">
          <Slider.Indicator className="rounded-full bg-primary" />
          <Slider.Thumb
            className={cn(
              "size-3.5 rounded-full bg-foreground outline-none after:absolute after:-inset-1.5 after:content-[''] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              surface === "popover"
                ? "focus-visible:ring-offset-popover"
                : "focus-visible:ring-offset-sidebar"
            )}
          />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
    <span className="w-7 text-right font-body-small text-muted-foreground tabular-nums">
      {value}
    </span>
  </div>
);
