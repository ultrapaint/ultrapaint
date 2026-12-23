import { CHEVRON_ICON, MIRROR_ICON, ROTATE_ICON } from "./kit.ts";

/** An arrow of a carousel. */
const ARROW =
  "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border outline-none transition-colors not-data-disabled:hover:bg-accent not-data-disabled:hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring data-disabled:cursor-not-allowed data-disabled:opacity-50";

const CAROUSEL = `import {
  CarouselContent,
  CarouselIndicator,
  CarouselIndicatorGroup,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  Carousel as CarouselPrimitive,
  CarouselViewport,
} from "@ui-sdk/react/carousel";
import { cva, type VariantProps } from "class-variance-authority";
import { Children, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const carouselVariants = cva("flex w-full min-w-0 gap-4", {
  defaultVariants: {
    orientation: "horizontal",
  },
  variants: {
    orientation: {
      horizontal: "flex-col",
      vertical: "h-80 flex-row",
    },
  },
});

/**
 * Slides shown a page at a time, each child a slide, \`slidesPerPage\` of them on a page. It starts
 * at \`page\`, counted from 1, and is moved by its arrows, its dots, a swipe or the keys;
 * \`onPageChange\` says where to.
 */
function Carousel({
  "aria-label": ariaLabel = "Carousel",
  children,
  className,
  loop = false,
  onPageChange,
  orientation = "horizontal",
  page = 1,
  slidesPerPage = 1,
}: {
  "aria-label"?: string;
  children?: ReactNode;
  className?: string;
  loop?: boolean;
  onPageChange?: (page: number) => void;
  page?: number;
  slidesPerPage?: number;
} & VariantProps<typeof carouselVariants>) {
  const slides = Children.toArray(children);
  const perPage = Math.max(1, Math.floor(slidesPerPage));
  const pages = Array.from({ length: Math.ceil(slides.length / perPage) }, (_, at) => at + 1);
  const vertical = orientation === "vertical";
  const tracks = \`repeat(\${perPage}, minmax(0, 1fr))\`;
  return (
    <CarouselPrimitive
      aria-label={ariaLabel}
      className={cn(carouselVariants({ className, orientation }))}
      defaultPage={Math.min(Math.max(1, page), Math.max(1, pages.length))}
      loop={loop}
      onPageChange={(next) => onPageChange?.(next)}
      orientation={orientation ?? "horizontal"}
      render={<div data-slot="root" />}
    >
      <CarouselViewport
        className={cn(
          "rounded-[inherit] outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring",
          vertical ? "min-h-0 min-w-0 flex-1" : "min-w-[min(12rem,100%)] [contain:inline-size]"
        )}
        render={<div data-slot="carousel-viewport" />}
      >
        <CarouselContent
          className="gap-4 data-[orientation=vertical]:h-full"
          render={<div data-slot="carousel-content" />}
        >
          {pages.map((number) => (
            <CarouselItem
              className="grid min-h-0 min-w-0 flex-[0_0_100%] gap-[inherit]"
              key={number}
              render={<div data-slot="carousel-page" />}
              style={vertical ? { gridTemplateRows: tracks } : { gridTemplateColumns: tracks }}
            >
              {slides.slice((number - 1) * perPage, number * perPage).map((slide, at) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a slide's place on its page.
                <div className="flex min-h-0 min-w-0 flex-col" data-slot="carousel-item" key={at}>
                  {slide}
                </div>
              ))}
            </CarouselItem>
          ))}
        </CarouselContent>
      </CarouselViewport>
      {pages.length > 1 ? (
        <div
          className={cn("flex items-center justify-center gap-3", vertical && "flex-col")}
          data-slot="carousel-controls"
        >
          <CarouselPrevious
            aria-label="Previous"
            className={cn("${ARROW}", vertical ? "[&_svg]:rotate-180" : "[&_svg]:rotate-90")}
            render={<button data-slot="carousel-previous" type="button" />}
          >
            ${CHEVRON_ICON}
          </CarouselPrevious>
          <CarouselIndicatorGroup
            aria-label="Pages"
            className={cn("flex flex-wrap items-center justify-center gap-2", vertical && "flex-col")}
            render={<div data-slot="carousel-indicators" />}
          >
            {pages.map((number) => (
              <CarouselIndicator
                aria-label={\`Page \${number}\`}
                className="relative size-2 shrink-0 cursor-pointer rounded-full bg-border outline-none transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 hover:bg-muted-foreground focus-visible:ring-2 focus-visible:ring-ring data-selected:bg-primary"
                key={number}
                page={number}
                render={<button data-slot="carousel-indicator" type="button" />}
              />
            ))}
          </CarouselIndicatorGroup>
          <CarouselNext
            aria-label="Next"
            className={cn("${ARROW}", vertical ? "" : "[&_svg]:-rotate-90")}
            render={<button data-slot="carousel-next" type="button" />}
          >
            ${CHEVRON_ICON}
          </CarouselNext>
        </div>
      ) : null}
    </CarouselPrimitive>
  );
}

export { Carousel, carouselVariants };
`;

/** A button of a cropper's tools. */
const TOOL =
  "inline-grid size-8 flex-none cursor-pointer place-items-center rounded-md outline-none transition-colors not-disabled:hover:bg-accent not-disabled:hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

const IMAGE_CROPPER = `import {
  type ImageCrop,
  ImageCropperFlip,
  ImageCropperGrid,
  ImageCropperHandle,
  type ImageCropperHandlePosition,
  ImageCropperImage,
  ImageCropper as ImageCropperPrimitive,
  ImageCropperRotate,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
} from "@ui-sdk/react/image-cropper";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const imageCropperVariants = cva(
  "w-full rounded-md bg-muted data-disabled:opacity-50",
  {
    defaultVariants: {
      mode: "box",
    },
    variants: {
      mode: {
        box: "aspect-[var(--image-cropper-aspect-ratio,3/2)] p-2",
        frame: "aspect-square p-6",
      },
    },
  }
);

const cropVariants = cva(
  "border border-white shadow-[0_0_0_100vmax_rgb(0_0_0/0.5)] outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--color-ring),inset_0_0_0_3px_#fff,0_0_0_100vmax_rgb(0_0_0/0.5)]",
  {
    defaultVariants: {
      shape: "rectangle",
    },
    variants: {
      shape: {
        circle: "rounded-full",
        rectangle: "",
      },
    },
  }
);

/** The edges and the corners a crop is sized from. */
const HANDLES: readonly ImageCropperHandlePosition[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
/** What stands for a picture there is none of yet: hills, in greys. */
const NO_PICTURE = \`data:image/svg+xml,\${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><path fill="#d4d4d8" d="M0 0h600v400H0z"/><circle cx="440" cy="110" r="44" fill="#f4f4f5"/><path fill="#a1a1aa" d="m0 290 170-150 140 140 90-70 200 150v40H0z"/><path fill="#71717a" d="m0 350 220-90 380 110v30H0z"/></svg>'
)}\`;

/**
 * The part of a picture to keep: a crop moved and sized over the whole picture, or, in a \`frame\`,
 * a picture moved and zoomed under a crop that stays. \`onCropChange\` says the crop, in the
 * picture's own pixels, which \`cropImage\` of \`@ui-sdk/react/image\` cuts out.
 */
function ImageCropper({
  alt = "",
  aspectRatio,
  className,
  crop,
  disabled,
  mode = "box",
  onCropChange,
  shape = "rectangle",
  src,
}: {
  /** What the picture is. */
  alt?: string;
  /** What the crop's width is over its height; when not given, 1 for a circle and any for a rectangle. */
  aspectRatio?: number;
  className?: string;
  /** The crop it starts with; as much as there is of the picture when not given. */
  crop?: ImageCrop;
  disabled?: boolean;
  onCropChange?: (crop: Required<ImageCrop>) => void;
  src?: string;
} & VariantProps<typeof cropVariants> &
  VariantProps<typeof imageCropperVariants>) {
  return (
    <ImageCropperPrimitive
      aria-label={alt || "Image"}
      aspectRatio={aspectRatio ?? (shape === "circle" ? 1 : undefined)}
      className={cn("flex w-full min-w-0 flex-col gap-2", className)}
      defaultCrop={crop}
      disabled={disabled}
      mode={mode ?? "box"}
      onCropChange={(next) => onCropChange?.(next)}
      render={<div data-slot="root" />}
      shape={shape ?? "rectangle"}
      src={src || NO_PICTURE}
    >
      <ImageCropperViewport className={imageCropperVariants({ mode })} data-slot="image-cropper-viewport">
        <ImageCropperImage
          alt={alt}
          className="data-loading:absolute data-loading:inset-0 data-loading:size-full data-loading:object-contain data-loading:p-[inherit]"
          data-slot="image-cropper-image"
        />
        <ImageCropperSelection
          className={cropVariants({ shape })}
          data-slot="image-cropper-selection"
        >
          <ImageCropperGrid
            className="overflow-hidden rounded-[inherit] text-white/50 [--third:transparent_calc(100%/3-0.5px),currentColor_0_calc(100%/3+0.5px),transparent_0_calc(200%/3-0.5px),currentColor_0_calc(200%/3+0.5px),transparent_0] [background:linear-gradient(to_right,var(--third)),linear-gradient(to_bottom,var(--third))]"
            data-slot="image-cropper-grid"
          />
        </ImageCropperSelection>
        {mode === "frame"
          ? null
          : HANDLES.map((position) => (
              <ImageCropperHandle
                className="size-2.5 -translate-1/2 rounded-xs border border-black/45 bg-white outline-none after:absolute after:-inset-2 focus-visible:border-white focus-visible:bg-ring focus-visible:shadow-[0_0_0_1px_#fff,0_0_0_2px_rgb(0_0_0/0.6)] active:bg-ring"
                data-slot="image-cropper-handle"
                key={position}
                position={position}
              />
            ))}
      </ImageCropperViewport>
      <div className="flex min-w-0 items-center gap-1" data-slot="image-cropper-tools">
        <ImageCropperZoom
          className="me-1 h-6 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-transparent text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-current [&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-current/20 [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-current/20 [&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-current"
          data-slot="image-cropper-zoom"
        />
        <ImageCropperRotate aria-label="Rotate" className="${TOOL}" data-slot="image-cropper-rotate">
          ${ROTATE_ICON}
        </ImageCropperRotate>
        <ImageCropperFlip aria-label="Flip horizontally" className="${TOOL}" data-slot="image-cropper-flip">
          ${MIRROR_ICON}
        </ImageCropperFlip>
        <ImageCropperFlip
          aria-label="Flip vertically"
          className="${TOOL} [&_svg]:rotate-90"
          data-slot="image-cropper-flip"
          direction="vertical"
        >
          ${MIRROR_ICON}
        </ImageCropperFlip>
      </div>
    </ImageCropperPrimitive>
  );
}

export { cropVariants, ImageCropper, imageCropperVariants };
`;

/** A scrollbar along \`way\`, and its thumb. */
const bar = (way: "horizontal" | "vertical") => `<ScrollAreaScrollbar
          className="${way === "vertical" ? "flex w-2.5" : "flex h-2.5 flex-col"} p-0.5 opacity-0 transition-opacity data-visible:opacity-100"
          orientation="${way}"
          render={<div data-slot="scroll-area-scrollbar" />}
        >
          <ScrollAreaThumb
            className="flex-1 rounded-full bg-border transition-colors hover:bg-muted-foreground data-dragging:bg-foreground"
            render={<div data-slot="scroll-area-thumb" />}
          />
        </ScrollAreaScrollbar>`;

const SCROLL_AREA = `import {
  ScrollAreaContent,
  ScrollAreaCorner,
  ScrollArea as ScrollAreaPrimitive,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@ui-sdk/react/scroll-area";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const scrollAreaVariants = cva("flex min-h-0 min-w-0 flex-col", {
  defaultVariants: {
    orientation: "vertical",
  },
  variants: {
    orientation: {
      both: "h-40",
      horizontal: "h-auto",
      vertical: "h-40",
    },
  },
});

const scrollAreaContentVariants = cva("flex gap-3 text-sm leading-normal", {
  defaultVariants: {
    orientation: "vertical",
  },
  variants: {
    orientation: {
      both: "flex-col pr-3.5 pb-3.5",
      horizontal: "w-max min-w-full! flex-row pb-3.5",
      vertical: "flex-col pr-3.5",
    },
  },
});

/**
 * A box whose children scroll inside it, with bars of its own: \`type\` says when they show. Give
 * it a height, or a width where it scrolls sideways, and an \`aria-label\` that says what is in it.
 */
function ScrollArea({
  "aria-label": ariaLabel = "Scrollable content",
  children,
  className,
  orientation = "vertical",
  type = "auto",
}: {
  "aria-label"?: string;
  children?: ReactNode;
  className?: string;
  type?: "always" | "auto" | "hover" | "scroll";
} & VariantProps<typeof scrollAreaVariants>) {
  return (
    <ScrollAreaPrimitive
      className={cn(scrollAreaVariants({ className, orientation }))}
      render={<div data-slot="root" />}
      type={type}
    >
      <ScrollAreaViewport
        aria-label={ariaLabel}
        className="min-h-0 w-full flex-auto rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ring"
        render={<div data-slot="scroll-area-viewport" />}
        role="region"
      >
        <ScrollAreaContent
          className={scrollAreaContentVariants({ orientation })}
          render={<div data-slot="scroll-area-content" />}
        >
          {children}
        </ScrollAreaContent>
      </ScrollAreaViewport>
      {orientation === "horizontal" ? null : (
        ${bar("vertical")}
      )}
      {orientation === "horizontal" || orientation === "both" ? (
        ${bar("horizontal")}
      ) : null}
      {orientation === "both" ? <ScrollAreaCorner /> : null}
    </ScrollAreaPrimitive>
  );
}

export { ScrollArea, scrollAreaVariants };
`;

const RESIZABLE = `import {
  ResizableHandle,
  ResizablePanel,
  Resizable as ResizablePrimitive,
} from "@ui-sdk/react/resizable";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { part, split as splitChildren } from "@/lib/parts";

const resizableVariants = cva("w-full min-w-0 overflow-hidden rounded-lg border", {
  defaultVariants: {
    orientation: "horizontal",
  },
  variants: {
    orientation: {
      horizontal: "h-48",
      vertical: "h-80",
    },
  },
});

/** What goes in the second panel; the other children go in the first. */
const ResizableEnd = part("ResizableEnd");

/**
 * Two panels and the handle that shares the space out between them. The first starts with
 * \`split\` percent of it, neither gets less than \`minSize\`, and \`onSplitChange\` says the first
 * one's share as it changes. Another goes inside a panel for a third.
 */
function Resizable({
  "aria-label": ariaLabel = "Resize",
  children,
  className,
  disabled = false,
  minSize = 10,
  onSplitChange,
  orientation = "horizontal",
  split = 50,
}: {
  "aria-label"?: string;
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  minSize?: number;
  onSplitChange?: (split: number) => void;
  split?: number;
} & VariantProps<typeof resizableVariants>) {
  const [start, end] = splitChildren(children, ResizableEnd);
  const least = Math.min(50, Math.max(0, minSize));
  const first = Math.min(100 - least, Math.max(least, split));
  const panel = "flex flex-col gap-3 overflow-auto p-4";
  return (
    <ResizablePrimitive
      className={cn(resizableVariants({ className, orientation }))}
      defaultLayout={[first, 100 - first]}
      disabled={disabled}
      onLayoutChange={([next]) => {
        if (next !== undefined) {
          onSplitChange?.(next);
        }
      }}
      orientation={orientation ?? "horizontal"}
      render={<div data-slot="root" />}
    >
      <ResizablePanel
        className={panel}
        defaultSize={first}
        minSize={least}
        render={<div data-slot="resizable-start" />}
      >
        {start}
      </ResizablePanel>
      <ResizableHandle
        aria-label={ariaLabel}
        className="group relative z-1 flex w-px cursor-col-resize items-center justify-center bg-border outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[orientation=vertical]:h-px data-[orientation=vertical]:w-auto data-[orientation=vertical]:cursor-row-resize data-disabled:cursor-not-allowed data-hovering:bg-muted-foreground data-dragging:bg-primary"
        render={<div data-slot="resizable-handle" />}
      >
        <span
          className="h-6 w-1 shrink-0 rounded-full bg-muted-foreground transition-colors group-data-[orientation=vertical]:h-1 group-data-[orientation=vertical]:w-6 group-data-disabled:opacity-50 group-data-dragging:bg-primary"
          data-slot="resizable-grip"
        />
      </ResizableHandle>
      <ResizablePanel
        className={panel}
        defaultSize={100 - first}
        minSize={least}
        render={<div data-slot="resizable-end" />}
      >
        {end}
      </ResizablePanel>
    </ResizablePrimitive>
  );
}

export { Resizable, ResizableEnd, resizableVariants };
`;

/** The Carousel, the ImageCropper, the Resizable and the ScrollArea as the starter writes them. */
export const PANES_STARTERS: Readonly<Record<string, string>> = {
  Carousel: CAROUSEL,
  ImageCropper: IMAGE_CROPPER,
  Resizable: RESIZABLE,
  ScrollArea: SCROLL_AREA,
};
