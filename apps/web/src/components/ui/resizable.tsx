import {
  ResizableHandle as HandlePrimitive,
  ResizablePanel as PanelPrimitive,
  Resizable as RootPrimitive,
} from "@ui-sdk/react/resizable";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/**
 * Panels beside or over one another, sized by the handles between them. It fills what it is in. A
 * key that moved a handle goes no further: the window's keys are not told of it.
 */
function Resizable({
  className,
  onKeyDown,
  ...props
}: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn("size-full min-h-0 min-w-0", className)}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        // The handle has answered by now: it prevents the default of the keys it takes.
        if (
          e.defaultPrevented &&
          e.target instanceof HTMLElement &&
          e.target.role === "separator"
        ) {
          e.stopPropagation();
        }
      }}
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

/**
 * The line between two panels: thicker under the pointer, without moving them. At the `edge` of a
 * panel that has a border of its own, it is drawn over it, only while it is pointed at, dragged or
 * focused, and takes no room between them. Named by `aria-label`.
 */
function ResizableHandle({
  className,
  edge = false,
  ...props
}: Omit<Styled<typeof HandlePrimitive>, "children"> & { edge?: boolean }) {
  return (
    <HandlePrimitive
      className={cn(
        "relative z-10 outline-none",
        edge
          ? "-mx-1 w-2 before:absolute before:inset-y-3 before:left-1/2 before:w-px before:-translate-x-1/2 before:rounded-full before:transition-colors before:duration-150 focus-visible:before:bg-ring focus-visible:before:ring-1 focus-visible:before:ring-ring data-dragging:before:bg-foreground/40 data-hovering:before:bg-foreground/25"
          : "bg-border ring-foreground/40 transition-[background-color,box-shadow] duration-150 focus-visible:bg-ring focus-visible:ring-1 focus-visible:ring-ring data-[orientation=vertical]:h-px data-[orientation=horizontal]:w-px data-dragging:bg-foreground/40 data-hovering:bg-foreground/40 data-dragging:ring-1 data-hovering:ring-1",
        className
      )}
      {...props}
    />
  );
}

export { Resizable, ResizableHandle, ResizablePanel };
