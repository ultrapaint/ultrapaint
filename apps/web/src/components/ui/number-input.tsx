import {
  NumberInputControl as ControlPrimitive,
  NumberInputDecrement as DecrementPrimitive,
  NumberInputGroup as GroupPrimitive,
  NumberInputIncrement as IncrementPrimitive,
  NumberInput as RootPrimitive,
  NumberInputScrubAreaCursor as ScrubAreaCursorPrimitive,
  NumberInputScrubArea as ScrubAreaPrimitive,
} from "@ui-sdk/react/number-input";
import { MinusIcon, MoveHorizontalIcon, PlusIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  fieldBoxButtonClass,
  fieldBoxClass,
  fieldBoxInputClass,
} from "./looks.ts";
import type { Styled } from "./styled.ts";

/** A number typed, stepped, or scrubbed by its label. */
function NumberInput({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn("flex w-full min-w-0 flex-col gap-1.5", className)}
      {...props}
    />
  );
}

/** The field's box, with what is in it: the number, a label to scrub, the buttons that step it. */
function NumberInputGroup({
  className,
  ...props
}: Styled<typeof GroupPrimitive>) {
  return <GroupPrimitive className={cn(fieldBoxClass, className)} {...props} />;
}

function NumberInputControl({
  className,
  ...props
}: Omit<Styled<typeof ControlPrimitive>, "children">) {
  return (
    <ControlPrimitive
      className={cn(fieldBoxInputClass, "tabular-nums", className)}
      {...props}
    />
  );
}

function NumberInputDecrement({
  children = <MinusIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof DecrementPrimitive>) {
  return (
    <DecrementPrimitive
      aria-label="Decrease"
      className={cn(fieldBoxButtonClass, "first:ml-px last:mr-px", className)}
      {...props}
    >
      {children}
    </DecrementPrimitive>
  );
}

function NumberInputIncrement({
  children = <PlusIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof IncrementPrimitive>) {
  return (
    <IncrementPrimitive
      aria-label="Increase"
      className={cn(fieldBoxButtonClass, "first:ml-px last:mr-px", className)}
      {...props}
    >
      {children}
    </IncrementPrimitive>
  );
}

/** What is dragged to scrub the number: its label, over the box or in it. */
function NumberInputScrubArea({
  className,
  ...props
}: Styled<typeof ScrubAreaPrimitive>) {
  return (
    <ScrubAreaPrimitive
      className={cn(
        "inline-flex w-fit cursor-ew-resize touch-none select-none items-center data-[orientation=vertical]:cursor-ns-resize data-disabled:cursor-default [[data-slot=number-input-group]>&]:h-full [[data-slot=number-input-group]>&]:shrink-0 [[data-slot=number-input-group]>&]:pl-2 [[data-slot=number-input-group]>&]:text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

/** The pointer while it scrubs, which goes on past the edge of the window. */
function NumberInputScrubAreaCursor({
  children = <MoveHorizontalIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof ScrubAreaCursorPrimitive>) {
  return (
    <ScrubAreaCursorPrimitive
      className={cn(
        "z-50 text-foreground drop-shadow-[0_0_1px_var(--background)] [&_svg]:size-4",
        className
      )}
      {...props}
    >
      {children}
    </ScrubAreaCursorPrimitive>
  );
}

export {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
  NumberInputScrubArea,
  NumberInputScrubAreaCursor,
};
