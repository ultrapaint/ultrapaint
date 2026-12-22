import {
  ResizableHandle as HandlePrimitive,
  ResizablePanel as PanelPrimitive,
  Resizable as RootPrimitive,
} from "@ui-sdk/react/resizable";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/** Panels beside or over one another, sized by the handles between them. It fills what it is in. */
function Resizable({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn("size-full min-h-0 min-w-0", className)}
      {...props}
    />
  );
}

function ResizablePanel({
  className,
  ...props
}: Styled<typeof PanelPrimitive>) {
  return (
    <PanelPrimitive
      className={cn("min-h-0 min-w-0 overflow-hidden", className)}
      {...props}
    />
  );
}

/** The line between two panels: thicker under the pointer, without moving them. Named by `aria-label`. */
function ResizableHandle({
  className,
  ...props
}: Omit<Styled<typeof HandlePrimitive>, "children">) {
  return (
    <HandlePrimitive
      className={cn(
        "relative z-10 bg-border outline-none ring-foreground/40 transition-[background-color,box-shadow] duration-150 focus-visible:bg-ring focus-visible:ring-1 focus-visible:ring-ring data-[orientation=vertical]:h-px data-[orientation=horizontal]:w-px data-dragging:bg-foreground/40 data-hovering:bg-foreground/40 data-dragging:ring-1 data-hovering:ring-1",
        className
      )}
      {...props}
    />
  );
}

export { Resizable, ResizableHandle, ResizablePanel };
