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
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  ImageOffIcon,
  RotateCwIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { buttonVariants } from "./button.tsx";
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

/** The whole picture, at its own shape once it has loaded; a broken one in its place when it does not. */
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
      <ImageOffIcon
        aria-hidden
        className="absolute inset-0 m-auto hidden size-5 text-muted-foreground group-data-error/image-cropper-viewport:block"
      />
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

/** What is kept: its white edge has a dark one around it, and what is outside it is dimmed. */
function ImageCropperSelection({
  className,
  ...props
}: Styled<typeof SelectionPrimitive>) {
  return (
    <SelectionPrimitive
      className={cn(
        "shadow-[0_0_0_1px_rgb(0_0_0/0.45),0_0_0_100vmax_rgb(0_0_0/0.5)] outline-1 outline-white -outline-offset-1 focus-visible:outline-2 focus-visible:outline-ring data-[shape=circle]:rounded-full",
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
        "pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 overflow-hidden rounded-[inherit] opacity-0 transition-opacity duration-150 data-dragging:opacity-100",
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

/** Beside the selection, not in it: resizes it from its `position`. */
function ImageCropperHandle({
  className,
  ...props
}: Omit<Styled<typeof HandlePrimitive>, "children">) {
  return (
    <HandlePrimitive
      className={cn(
        "-translate-1/2 size-2.5 rounded-xs border border-black/45 bg-white outline-none after:absolute after:-inset-2 after:content-[''] focus-visible:ring-2 focus-visible:ring-ring data-dragging:ring-2 data-dragging:ring-ring",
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

const toolClass = cn(
  buttonVariants({ size: "icon", variant: "ghost" }),
  "cursor-pointer"
);

/** A quarter turn clockwise. */
function ImageCropperRotate({
  children = <RotateCwIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof RotatePrimitive>) {
  return (
    <RotatePrimitive className={cn(toolClass, className)} {...props}>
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
  const Icon =
    direction === "horizontal" ? FlipHorizontal2Icon : FlipVertical2Icon;
  return (
    <FlipPrimitive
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
