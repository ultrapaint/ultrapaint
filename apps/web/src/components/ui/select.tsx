import {
  SelectContent as ContentPrimitive,
  SelectGroupLabel as GroupLabelPrimitive,
  SelectGroup as GroupPrimitive,
  SelectItemIndicator as ItemIndicatorPrimitive,
  SelectItem as ItemPrimitive,
  SelectItemText as ItemTextPrimitive,
  SelectList as ListPrimitive,
  Select as RootPrimitive,
  SelectScrollDownArrow as ScrollDownArrowPrimitive,
  SelectScrollUpArrow as ScrollUpArrowPrimitive,
  SelectSeparator as SeparatorPrimitive,
  SelectTrigger as TriggerPrimitive,
  SelectValue as ValuePrimitive,
} from "@ui-sdk/react/select";
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import type { Styled } from "./styled.ts";

const Select: typeof RootPrimitive = (props) => (
  <RootPrimitive container={overlayContainer()} {...props} />
);

function SelectGroup({ className, ...props }: Styled<typeof GroupPrimitive>) {
  return (
    <GroupPrimitive className={cn("scroll-my-1 p-1", className)} {...props} />
  );
}

function SelectValue({ className, ...props }: Styled<typeof ValuePrimitive>) {
  return (
    <ValuePrimitive
      className={cn("flex flex-1 text-left", className)}
      {...props}
    />
  );
}

/** The trigger's look, for a control that opens something else as a select would (a popover). */
const selectTriggerClass =
  "flex w-fit items-center justify-between gap-1.5 whitespace-nowrap rounded-md border border-transparent bg-muted px-2 py-1.5 font-field outline-none transition-colors hover:border-input-hover focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-[size=default]:h-control data-[size=sm]:h-control-sm data-placeholder:text-muted-foreground *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:pointer-events-none [&_svg]:shrink-0";

function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: Styled<typeof TriggerPrimitive> & {
  size?: "sm" | "default";
}) {
  return (
    <TriggerPrimitive
      className={cn(selectTriggerClass, className)}
      data-size={size}
      {...props}
    >
      {children}
      <ChevronDownIcon
        aria-hidden
        className="pointer-events-none size-3.5 text-muted-foreground"
      />
    </TriggerPrimitive>
  );
}

/**
 * An arrow starts hidden, and ui-sdk shows it once there is more to scroll to: the list is laid
 * over its trigger from its first measure, which an arrow shown for nothing would push down.
 */
const scrollArrowClass =
  "z-10 flex w-full shrink-0 cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-3.5";

function SelectContent({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "center",
  alignItemWithTrigger = true,
  ...props
}: Styled<typeof ContentPrimitive>) {
  return (
    <ContentPrimitive
      align={align}
      alignItemWithTrigger={alignItemWithTrigger}
      className={cn(
        "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 relative flex max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-overlay ring-1 ring-border transition-none duration-150 ease-enter data-[align-trigger=true]:animate-none data-closed:animate-out data-open:animate-in",
        className
      )}
      collisionPadding={WINDOW_EDGE}
      data-align-trigger={alignItemWithTrigger}
      side={side}
      sideOffset={sideOffset}
      {...props}
    >
      <ScrollUpArrowPrimitive className={scrollArrowClass} hidden>
        <ChevronUpIcon />
      </ScrollUpArrowPrimitive>
      <ListPrimitive className="min-h-0 overflow-y-auto overflow-x-hidden outline-none">
        {children}
      </ListPrimitive>
      <ScrollDownArrowPrimitive className={scrollArrowClass} hidden>
        <ChevronDownIcon />
      </ScrollDownArrowPrimitive>
    </ContentPrimitive>
  );
}

function SelectGroupLabel({
  className,
  ...props
}: Styled<typeof GroupLabelPrimitive>) {
  return (
    <GroupLabelPrimitive
      className={cn(
        "px-2 pt-2 pb-1 font-body-small text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  ...props
}: Styled<typeof ItemPrimitive>) {
  return (
    <ItemPrimitive
      className={cn(
        "relative flex min-h-control w-full cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 font-field outline-hidden focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className
      )}
      {...props}
    >
      <ItemTextPrimitive className="flex flex-1 shrink-0 gap-2 whitespace-nowrap">
        {children}
      </ItemTextPrimitive>
      <ItemIndicatorPrimitive className="pointer-events-none absolute right-2 flex items-center justify-center">
        <CheckIcon className="pointer-events-none" />
      </ItemIndicatorPrimitive>
    </ItemPrimitive>
  );
}

function SelectSeparator({
  className,
  ...props
}: Styled<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  selectTriggerClass,
};
