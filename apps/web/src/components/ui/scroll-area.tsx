import {
  ScrollAreaContent as ContentPrimitive,
  ScrollArea as RootPrimitive,
  ScrollAreaScrollToEnd as ScrollToEndPrimitive,
  ScrollAreaViewport as ViewportPrimitive,
} from "@ui-sdk/react/scroll-area";
import { ArrowDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/** A region that scrolls on its own; with `stickToEnd`, it follows what is added at its end. */
function ScrollArea({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(
        "relative flex size-full min-h-0 flex-col overflow-hidden",
        className
      )}
      {...props}
    />
  );
}

function ScrollAreaViewport({
  className,
  ...props
}: Styled<typeof ViewportPrimitive>) {
  return (
    <ViewportPrimitive
      className={cn(
        "scroll-fade-b scrollbar-thin scrollbar-gutter-stable size-full min-h-0 min-w-0 overflow-y-auto overscroll-contain contain-content",
        className
      )}
      {...props}
    />
  );
}

function ScrollAreaContent({
  className,
  ...props
}: Styled<typeof ContentPrimitive>) {
  return (
    <ContentPrimitive
      className={cn("flex h-max min-h-full flex-col gap-6", className)}
      {...props}
    />
  );
}

/** One of a long list's items: what is out of view is neither laid out nor painted. */
function ScrollAreaItem({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "min-w-0 shrink-0 [contain-intrinsic-size:auto_10rem] [content-visibility:auto]",
        className
      )}
      data-slot="scroll-area-item"
      {...props}
    />
  );
}

/** Back to the end, over it, while the view is away from it. */
function ScrollAreaScrollToEnd({
  className,
  ...props
}: Styled<typeof ScrollToEndPrimitive>) {
  return (
    <ScrollToEndPrimitive
      className={cn(
        "absolute inset-s-1/2 bottom-4 -translate-x-1/2 translate-y-full scale-95 border-border bg-background text-foreground opacity-0 transition-[translate,scale,opacity] duration-400 ease-[cubic-bezier(0.7,0,0.84,0)] hover:bg-muted hover:text-foreground data-visible:translate-y-0 data-visible:scale-100 data-visible:opacity-100 data-visible:duration-200 data-visible:ease-[cubic-bezier(0.23,1,0.32,1)] rtl:translate-x-1/2",
        className
      )}
      render={<Button size="icon-sm" variant="secondary" />}
      {...props}
    >
      <ArrowDownIcon />
      <span className="sr-only">Scroll to end</span>
    </ScrollToEndPrimitive>
  );
}

export {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaItem,
  ScrollAreaScrollToEnd,
  ScrollAreaViewport,
};
