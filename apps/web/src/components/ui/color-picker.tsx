import {
  ColorPickerAreaCanvas as AreaCanvasPrimitive,
  ColorPickerArea as AreaPrimitive,
  ColorPickerAreaThumb as AreaThumbPrimitive,
  ColorPickerChannelInput as ChannelInputPrimitive,
  ColorPickerEyeDropper as EyeDropperPrimitive,
  ColorPickerInput as InputPrimitive,
  ColorPicker as RootPrimitive,
  ColorPickerSlider as SliderPrimitive,
  ColorPickerSliderThumb as SliderThumbPrimitive,
  ColorPickerSwatches as SwatchesPrimitive,
  ColorPickerSwatchItem as SwatchItemPrimitive,
  ColorPickerSwatch as SwatchPrimitive,
} from "@ui-sdk/react/color-picker";
import { PipetteIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { buttonVariants } from "./button.tsx";
import { fadedClass, fieldBoxClass } from "./looks.ts";
import type { Styled } from "./styled.ts";

/** A colour, by its area, its channels or its text. Named by `aria-label`, or by its field's label. */
function ColorPicker({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(
        fadedClass,
        "flex w-full min-w-0 flex-col gap-3",
        className
      )}
      {...props}
    />
  );
}

function ColorPickerArea({
  className,
  ...props
}: Styled<typeof AreaPrimitive>) {
  return (
    <AreaPrimitive
      className={cn(
        "relative h-36 w-full cursor-crosshair touch-none rounded-md [background:var(--color-area-background)] data-disabled:pointer-events-none",
        className
      )}
      {...props}
    />
  );
}

/** For channels no gradient draws: it paints the area. */
function ColorPickerAreaCanvas({
  className,
  ...props
}: Omit<Styled<typeof AreaCanvasPrimitive>, "children">) {
  return (
    <AreaCanvasPrimitive
      className={cn("absolute inset-0 size-full rounded-[inherit]", className)}
      {...props}
    />
  );
}

/** A thumb is on any colour at all, its own included: a white ring with a dark edge shows on each. */
const thumbClass =
  "size-4 -translate-1/2 cursor-grab rounded-full border-2 border-white bg-(--color-picker-color) shadow-[0_0_0_1px_rgb(0_0_0/0.45),inset_0_0_0_1px_rgb(0_0_0/0.25)] outline-none after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 active:cursor-grabbing";

function ColorPickerAreaThumb({
  className,
  ...props
}: Omit<Styled<typeof AreaThumbPrimitive>, "children">) {
  return (
    <AreaThumbPrimitive className={cn(thumbClass, className)} {...props} />
  );
}

/** The squares a see-through colour is shown over. */
const CHECKER =
  "repeating-conic-gradient(color-mix(in oklch, var(--foreground) 25%, var(--background)) 0% 25%, var(--background) 0% 50%) 0 0 / 8px 8px";

/** One channel; its colours are drawn along it, over squares where they are see-through. */
function ColorPickerSlider({
  className,
  style,
  ...props
}: Styled<typeof SliderPrimitive>) {
  const drawn =
    props.channel === "hue"
      ? "var(--color-slider-spectrum)"
      : "var(--color-slider-background)";
  return (
    <SliderPrimitive
      className={cn(
        "relative touch-none rounded-full data-disabled:pointer-events-none data-[orientation=horizontal]:h-3 data-[orientation=vertical]:h-36 data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-3",
        className
      )}
      style={{
        background: props.channel === "alpha" ? `${drawn}, ${CHECKER}` : drawn,
        ...style,
      }}
      {...props}
    />
  );
}

function ColorPickerSliderThumb({
  className,
  ...props
}: Omit<Styled<typeof SliderThumbPrimitive>, "children">) {
  return (
    <SliderThumbPrimitive
      className={cn(
        thumbClass,
        "data-[orientation=horizontal]:top-1/2 data-[orientation=vertical]:left-1/2 data-[orientation=vertical]:translate-y-1/2",
        className
      )}
      {...props}
    />
  );
}

const inputClass = cn(
  fieldBoxClass,
  "px-2 tabular-nums focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring aria-invalid:border-destructive"
);

/** The colour as text, in any form CSS reads. */
function ColorPickerInput({
  className,
  ...props
}: Omit<Styled<typeof InputPrimitive>, "children">) {
  return <InputPrimitive className={cn(inputClass, className)} {...props} />;
}

/** One channel's number. */
function ColorPickerChannelInput({
  className,
  ...props
}: Omit<Styled<typeof ChannelInputPrimitive>, "children">) {
  return (
    <ChannelInputPrimitive className={cn(inputClass, className)} {...props} />
  );
}

function ColorPickerEyeDropper({
  children = <PipetteIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof EyeDropperPrimitive>) {
  return (
    <EyeDropperPrimitive
      className={cn(
        buttonVariants({ size: "icon", variant: "ghost" }),
        "cursor-pointer data-disabled:pointer-events-none data-unsupported:hidden",
        className
      )}
      {...props}
    >
      {children}
    </EyeDropperPrimitive>
  );
}

const swatchStyle = {
  background: `linear-gradient(var(--color-picker-color), var(--color-picker-color)), ${CHECKER}`,
};

/** The colour as it is, with an edge for one near its surface's. */
function ColorPickerSwatch({
  className,
  style,
  ...props
}: Omit<Styled<typeof SwatchPrimitive>, "children">) {
  return (
    <SwatchPrimitive
      className={cn(
        "size-control shrink-0 rounded-md shadow-[inset_0_0_0_1px_var(--color-input)]",
        className
      )}
      style={{ ...swatchStyle, ...style }}
      {...props}
    />
  );
}

function ColorPickerSwatches({
  className,
  ...props
}: Styled<typeof SwatchesPrimitive>) {
  return (
    <SwatchesPrimitive
      className={cn("flex flex-wrap gap-1.5", className)}
      {...props}
    />
  );
}

/** A colour to take: the ring of the chosen one stands off it, so it shows on any. */
function ColorPickerSwatchItem({
  className,
  style,
  ...props
}: Omit<Styled<typeof SwatchItemPrimitive>, "children">) {
  return (
    <SwatchItemPrimitive
      className={cn(
        "size-6 shrink-0 cursor-pointer rounded-md shadow-[inset_0_0_0_1px_var(--color-input)] outline-none hover:shadow-[inset_0_0_0_1px_var(--color-input-hover)] focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-1 data-disabled:pointer-events-none data-selected:outline-2 data-selected:outline-foreground data-selected:outline-offset-1 data-selected:focus-visible:outline-ring",
        className
      )}
      style={{ ...swatchStyle, ...style }}
      {...props}
    />
  );
}

export {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaCanvas,
  ColorPickerAreaThumb,
  ColorPickerChannelInput,
  ColorPickerEyeDropper,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
};
