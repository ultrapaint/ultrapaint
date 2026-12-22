import {
  CarouselContent as ContentPrimitive,
  CarouselIndicatorGroup as IndicatorGroupPrimitive,
  CarouselIndicator as IndicatorPrimitive,
  CarouselItem as ItemPrimitive,
  CarouselNext as NextPrimitive,
  CarouselPlayToggle as PlayTogglePrimitive,
  CarouselPrevious as PreviousPrimitive,
  Carousel as RootPrimitive,
  CarouselViewport as ViewportPrimitive,
} from "@ui-sdk/react/carousel";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PauseIcon,
  PlayIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { partButtonVariants } from "./button.tsx";
import type { Styled } from "./styled.ts";

/** Slides, one page of them in view. Named by `aria-label`. */
function Carousel({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(
        "group/carousel flex w-full min-w-0 flex-col gap-2",
        className
      )}
      {...props}
    />
  );
}

function CarouselViewport({
  className,
  ...props
}: Styled<typeof ViewportPrimitive>) {
  return (
    <ViewportPrimitive
      className={cn(
        "w-full min-w-0 rounded-lg outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
      {...props}
    />
  );
}

function CarouselContent({
  className,
  ...props
}: Styled<typeof ContentPrimitive>) {
  return (
    <ContentPrimitive
      className={cn("gap-2 data-[orientation=vertical]:h-full", className)}
      {...props}
    />
  );
}

/** One slide, the width of the view; several to a view take a `basis-*` of their share. */
function CarouselItem({ className, ...props }: Styled<typeof ItemPrimitive>) {
  return (
    <ItemPrimitive className={cn("min-w-0 basis-full", className)} {...props} />
  );
}

const stepClass = partButtonVariants({ size: "icon", variant: "ghost" });

function CarouselPrevious({
  children = (
    <ChevronLeftIcon
      aria-hidden
      className="group-data-[orientation=vertical]/carousel:rotate-90"
    />
  ),
  className,
  ...props
}: Styled<typeof PreviousPrimitive>) {
  return (
    <PreviousPrimitive
      aria-label="Previous"
      className={cn(stepClass, className)}
      {...props}
    >
      {children}
    </PreviousPrimitive>
  );
}

function CarouselNext({
  children = (
    <ChevronRightIcon
      aria-hidden
      className="group-data-[orientation=vertical]/carousel:rotate-90"
    />
  ),
  className,
  ...props
}: Styled<typeof NextPrimitive>) {
  return (
    <NextPrimitive
      aria-label="Next"
      className={cn(stepClass, className)}
      {...props}
    >
      {children}
    </NextPrimitive>
  );
}

/** A dot for each page, named by `aria-label`. */
function CarouselIndicatorGroup({
  className,
  ...props
}: Styled<typeof IndicatorGroupPrimitive>) {
  return (
    <IndicatorGroupPrimitive
      className={cn("flex items-center", className)}
      {...props}
    />
  );
}

/** The dot is small and its target is not; the current page's is larger and darker. */
function CarouselIndicator({
  children = (
    <span className="size-1.5 rounded-full bg-foreground/50 transition-colors group-hover/carousel-indicator:bg-foreground group-data-selected/carousel-indicator:size-2 group-data-selected/carousel-indicator:bg-foreground" />
  ),
  className,
  ...props
}: Styled<typeof IndicatorPrimitive>) {
  return (
    <IndicatorPrimitive
      className={cn(
        "group/carousel-indicator flex size-6 cursor-pointer items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        className
      )}
      {...props}
    >
      {children}
    </IndicatorPrimitive>
  );
}

/** Starts the slides going round, and stops them: its name is what a press does. */
function CarouselPlayToggle({
  children,
  className,
  ...props
}: Styled<typeof PlayTogglePrimitive>) {
  return (
    <PlayTogglePrimitive className={cn(stepClass, className)} {...props}>
      {children ?? (
        <>
          <PauseIcon
            aria-hidden
            className="hidden group-data-playing/carousel:block"
          />
          <PlayIcon
            aria-hidden
            className="group-data-playing/carousel:hidden"
          />
          <span className="sr-only group-data-playing/carousel:hidden">
            Play
          </span>
          <span className="sr-only not-group-data-playing/carousel:hidden">
            Pause
          </span>
        </>
      )}
    </PlayTogglePrimitive>
  );
}

export {
  Carousel,
  CarouselContent,
  CarouselIndicator,
  CarouselIndicatorGroup,
  CarouselItem,
  CarouselNext,
  CarouselPlayToggle,
  CarouselPrevious,
  CarouselViewport,
};
