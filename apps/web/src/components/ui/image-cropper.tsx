import {
  ImageCropperFlip as FlipPrimitive,
  ImageCropperGrid as GridPrimitive,
  ImageCropperHandle as HandlePrimitive,
  ImageCropperImage as ImagePrimitive,
  ImageCropper as RootPrimitive,
  ImageCropperRotate as RotatePrimitive,
  ImageCropperSelection as SelectionPrimitive,
  ImageCropperViewport as ViewportPrimitive,
  ImageCropperZoom as ZoomPrimitive,
} from "@ui-sdk/react/image-cropper";
import {
  ImageOffIcon,
  RotateCwIcon,
  TrianglesCenterlineDashedHorizontalIcon,
  TrianglesCenterlineDashedVerticalIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { partButtonVariants } from "./button.tsx";
import { fadedClass } from "./looks.ts";
import type { Styled } from "./styled.ts";

/** The part of a picture to keep. Named by `aria-label`. */
function ImageCropper({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(
        fadedClass,
        "flex w-full min-w-0 flex-col gap-2",
        className
      )}
      {...props}
    />
  );
}

/** The whole picture, at its own shape once it has loaded; one that does not load says so in its place. */
function ImageCropperViewport({
  children,
  className,
  ...props
}: Styled<typeof ViewportPrimitive>) {
  return (
    <ViewportPrimitive
      className={cn(
        "group/image-cropper-viewport w-full touch-none rounded-md bg-muted data-disabled:pointer-events-none data-[mode=box]:aspect-[var(--image-cropper-aspect-ratio,16/9)] data-[mode=frame]:aspect-square data-loading:animate-pulse motion-reduce:animate-none",
        className
      )}
      {...props}
    >
      {children}
      <span className="absolute inset-0 hidden flex-col items-center justify-center gap-2 p-4 text-center font-body text-muted-foreground group-data-error/image-cropper-viewport:flex">
        <ImageOffIcon aria-hidden className="size-4" />
        The picture did not load
      </span>
    </ViewportPrimitive>
  );
}

function ImageCropperImage({
  className,
  ...props
}: Omit<Styled<typeof ImagePrimitive>, "children">) {
  return (
    <ImagePrimitive
      className={cn(
        "max-w-none select-none data-loading:invisible data-error:hidden",
        className
      )}
      {...props}
    />
  );
}

/**
 * What is kept: its white edge has a dark one around it, and what is outside it is dimmed. Focused,
 * its edge is wider and has the ring in it, all inside, as it may be as large as the picture.
 */
function ImageCropperSelection({
  className,
  ...props
}: Styled<typeof SelectionPrimitive>) {
  return (
    <SelectionPrimitive
      className={cn(
        "shadow-[0_0_0_1px_rgb(0_0_0/0.45),0_0_0_100vmax_rgb(0_0_0/0.5)] outline-1 outline-white -outline-offset-1 focus-visible:shadow-[inset_0_0_0_4px_white,inset_0_0_0_5px_rgb(0_0_0/0.45),0_0_0_1px_rgb(0_0_0/0.45),0_0_0_100vmax_rgb(0_0_0/0.5)] focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-3 data-[shape=circle]:rounded-full",
        className
      )}
      {...props}
    />
  );
}

/** Thirds, while the picture or the selection moves. */
function ImageCropperGrid({
  className,
  ...props
}: Omit<Styled<typeof GridPrimitive>, "children">) {
  return (
    <GridPrimitive
      className={cn(
        "pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 overflow-hidden rounded-[inherit] opacity-0! transition-opacity duration-150 data-dragging:opacity-100!",
        className
      )}
      {...props}
    >
      {["nw", "n", "ne", "w", "c", "e", "sw", "s", "se"].map((cell) => (
        <span
          className="border-white/60 not-nth-[3n]:border-r nth-[-n+6]:border-b"
          key={cell}
        />
      ))}
    </GridPrimitive>
  );
}

/** Beside the selection, not in it: resizes it from its `position`. Focused, it is a dot of the ring in a white edge. */
function ImageCropperHandle({
  className,
  ...props
}: Omit<Styled<typeof HandlePrimitive>, "children">) {
  return (
    <HandlePrimitive
      className={cn(
        "-translate-1/2 size-2.5 rounded-xs border border-black/45 bg-white outline-none after:absolute after:-inset-2 after:content-[''] focus-visible:border-white focus-visible:bg-ring focus-visible:shadow-[0_0_0_2px_white,0_0_0_3px_rgb(0_0_0/0.6)] data-dragging:border-white data-dragging:bg-ring data-dragging:shadow-[0_0_0_2px_white,0_0_0_3px_rgb(0_0_0/0.6)]",
        className
      )}
      {...props}
    />
  );
}

/** How close the picture is: the browser's own slider, in our track and thumb. */
function ImageCropperZoom({
  className,
  ...props
}: Omit<Styled<typeof ZoomPrimitive>, "children">) {
  return (
    <ZoomPrimitive
      className={cn(
        "h-6 w-full min-w-0 cursor-pointer appearance-none bg-transparent outline-none disabled:pointer-events-none disabled:opacity-50 [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-foreground focus-visible:[&::-moz-range-thumb]:outline-2 focus-visible:[&::-moz-range-thumb]:outline-ring focus-visible:[&::-moz-range-thumb]:outline-offset-2 [&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-foreground/15 [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-foreground/15 [&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-foreground focus-visible:[&::-webkit-slider-thumb]:outline-2 focus-visible:[&::-webkit-slider-thumb]:outline-ring focus-visible:[&::-webkit-slider-thumb]:outline-offset-2",
        className
      )}
      {...props}
    />
  );
}

const toolClass = partButtonVariants({ size: "icon", variant: "ghost" });

/** A quarter turn clockwise. */
function ImageCropperRotate({
  children = <RotateCwIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof RotatePrimitive>) {
  return (
    <RotatePrimitive
      aria-label="Rotate"
      className={cn(toolClass, className)}
      {...props}
    >
      {children}
    </RotatePrimitive>
  );
}

/** Mirrors the picture left to right, or top to bottom. */
function ImageCropperFlip({
  children,
  className,
  direction = "horizontal",
  ...props
}: Styled<typeof FlipPrimitive>) {
  // The icons are named for their centre line, which the picture turns over.
  const Icon =
    direction === "horizontal"
      ? TrianglesCenterlineDashedVerticalIcon
      : TrianglesCenterlineDashedHorizontalIcon;
  return (
    <FlipPrimitive
      aria-label={
        direction === "horizontal" ? "Flip horizontally" : "Flip vertically"
      }
      className={cn(toolClass, className)}
      direction={direction}
      {...props}
    >
      {children ?? <Icon aria-hidden />}
    </FlipPrimitive>
  );
}

export {
  ImageCropper,
  ImageCropperFlip,
  ImageCropperGrid,
  ImageCropperHandle,
  ImageCropperImage,
  ImageCropperRotate,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
};
