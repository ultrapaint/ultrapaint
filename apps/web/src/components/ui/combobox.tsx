import {
  ComboboxContent as ContentPrimitive,
  createComboboxController as createController,
  ComboboxEmpty as EmptyPrimitive,
  ComboboxGroupLabel as GroupLabelPrimitive,
  ComboboxGroup as GroupPrimitive,
  ComboboxInput as InputPrimitive,
  ComboboxItemIndicator as ItemIndicatorPrimitive,
  ComboboxItem as ItemPrimitive,
  ComboboxList as ListPrimitive,
  Combobox as RootPrimitive,
  ComboboxTrigger as TriggerPrimitive,
} from "@ui-sdk/react/combobox";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { useDense } from "./density.ts";
import { groupLabelClass } from "./looks.ts";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import type { Styled } from "./styled.ts";

const Combobox: typeof RootPrimitive = (props) => (
  <RootPrimitive container={overlayContainer()} {...props} />
);

const ComboboxTrigger = TriggerPrimitive;
const ComboboxInput = InputPrimitive;
const ComboboxGroup = GroupPrimitive;

/** Drives a list from outside it, as an arrow key of the caller's own does. */
const createComboboxController = createController;

/** An item its caller draws whole, as a palette's swatch: no row's look, and no tick. */
const ComboboxCell = ItemPrimitive;

function ComboboxContent({
  className,
  side = "bottom",
  sideOffset = 4,
  align = "start",
  ...props
}: Styled<typeof ContentPrimitive>) {
  const dense = useDense();
  return (
    <ContentPrimitive
      align={align}
      className={cn(
        dense,
        // The room there is does not inherit: the list reads it from here.
        "[--list-available-height:var(--available-height,100vh)]",
        "group/combobox-content data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 relative max-h-(--available-height) w-(--anchor-width) min-w-[calc(var(--anchor-width)+--spacing(7))] max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-overlay ring-1 ring-border transition-none duration-150 ease-enter data-closed:animate-out data-open:animate-in",
        className
      )}
      collisionPadding={WINDOW_EDGE}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

function ComboboxList({ className, ...props }: Styled<typeof ListPrimitive>) {
  return (
    <ListPrimitive
      className={cn(
        "no-scrollbar max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--list-available-height)---spacing(9)))] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0",
        className
      )}
      {...props}
    />
  );
}

function ComboboxItem({
  className,
  children,
  ...props
}: Styled<typeof ItemPrimitive>) {
  return (
    <ItemPrimitive
      className={cn(
        "relative flex min-h-row w-full cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 font-field outline-hidden data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-50 not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      )}
      {...props}
    >
      {children}
      <ItemIndicatorPrimitive className="pointer-events-none absolute right-2 flex items-center justify-center">
        <CheckIcon className="pointer-events-none" />
      </ItemIndicatorPrimitive>
    </ItemPrimitive>
  );
}

/** What the list says while nothing matches; it is drawn only then. */
function ComboboxEmpty({ className, ...props }: Styled<typeof EmptyPrimitive>) {
  return (
    <EmptyPrimitive
      className={cn(
        "flex w-full justify-center not-data-empty:py-0 py-2 text-center font-body text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

function ComboboxGroupLabel({
  className,
  ...props
}: Styled<typeof GroupLabelPrimitive>) {
  return (
    <GroupLabelPrimitive
      className={cn(groupLabelClass, className)}
      {...props}
    />
  );
}

export {
  Combobox,
  ComboboxCell,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  createComboboxController,
};
