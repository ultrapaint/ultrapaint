"use client";

import {
  MenuCheckboxItem as CheckboxItemPrimitive,
  MenuContent as ContentPrimitive,
  MenuContextTrigger as ContextTriggerPrimitive,
  MenuGroupLabel as GroupLabelPrimitive,
  MenuGroup as GroupPrimitive,
  MenuItemIndicator as ItemIndicatorPrimitive,
  MenuItem as ItemPrimitive,
  Menu as MenuPrimitive,
  MenuRadioGroup as RadioGroupPrimitive,
  MenuRadioItem as RadioItemPrimitive,
  MenuSeparator as SeparatorPrimitive,
  MenuSubContent as SubContentPrimitive,
  MenuSub as SubPrimitive,
  MenuSubTrigger as SubTriggerPrimitive,
  MenuTrigger as TriggerPrimitive,
} from "@ui-sdk/react/menu";
import { CheckIcon, ChevronRightIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { useId } from "react";
import { cn } from "@/lib/cn";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import type { Styled } from "./styled.ts";

const MenuTrigger = TriggerPrimitive;
const MenuGroup = GroupPrimitive;
const MenuRadioGroup = RadioGroupPrimitive;
const MenuSub = SubPrimitive;

function Menu(props: ComponentProps<typeof MenuPrimitive>) {
  return <MenuPrimitive container={overlayContainer()} {...props} />;
}

/** An area whose right-click opens the menu, at the pointer. */
function MenuContextTrigger({
  className,
  ...props
}: Styled<typeof ContextTriggerPrimitive>) {
  return (
    <ContextTriggerPrimitive
      className={cn("select-none", className)}
      {...props}
    />
  );
}

/** As wide as its trigger: a menu opened at a point says its own width. */
function MenuContent({
  align = "start",
  side = "bottom",
  sideOffset = 4,
  className,
  ...props
}: Styled<typeof ContentPrimitive>) {
  return (
    <ContentPrimitive
      align={align}
      className={cn(
        "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) overflow-y-auto overflow-x-hidden rounded-lg bg-popover p-1 text-popover-foreground shadow-overlay outline-none ring-1 ring-border transition-none duration-150 ease-enter data-closed:animate-out data-open:animate-in data-closed:overflow-hidden",
        className
      )}
      collisionPadding={WINDOW_EDGE}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

function MenuGroupLabel({
  className,
  inset,
  ...props
}: Styled<typeof GroupLabelPrimitive> & { inset?: boolean }) {
  return (
    <GroupLabelPrimitive
      className={cn(
        "px-2 pt-2 pb-1 font-body-small text-muted-foreground data-inset:pl-8",
        className
      )}
      data-inset={inset}
      {...props}
    />
  );
}

/**
 * What `onSelect` returns is not waited on: the menu closes as the item is chosen, and what it
 * started says how it goes in its own place.
 */
function MenuItem({
  className,
  inset,
  variant = "default",
  onSelect,
  ...props
}: Omit<Styled<typeof ItemPrimitive>, "destructive" | "onClick"> & {
  inset?: boolean;
  variant?: "default" | "destructive";
}) {
  return (
    <ItemPrimitive
      className={cn(
        "group/menu-item relative flex min-h-control cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 font-control outline-hidden focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-inset:pl-8 data-[variant=destructive]:text-destructive data-disabled:opacity-50 data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 data-[variant=destructive]:*:[svg]:text-destructive",
        className
      )}
      data-inset={inset}
      data-variant={variant}
      destructive={variant === "destructive"}
      onSelect={
        onSelect &&
        ((event, details) => {
          onSelect(event, details);
        })
      }
      {...props}
    />
  );
}

function MenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: Styled<typeof SubTriggerPrimitive> & { inset?: boolean }) {
  return (
    <SubTriggerPrimitive
      className={cn(
        "flex min-h-control cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 font-control outline-hidden focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-open:bg-accent data-inset:pl-8 data-open:text-accent-foreground [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      )}
      data-inset={inset}
      {...props}
    >
      {children}
      <ChevronRightIcon className="ml-auto" />
    </SubTriggerPrimitive>
  );
}

function MenuSubContent({
  align = "start",
  alignOffset = -3,
  side = "right",
  sideOffset = 0,
  className,
  ...props
}: Styled<typeof SubContentPrimitive>) {
  return (
    <SubContentPrimitive
      align={align}
      alignOffset={alignOffset}
      className={cn(
        "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 max-h-(--available-height) w-auto min-w-32 origin-(--transform-origin) overflow-y-auto overflow-x-hidden rounded-lg bg-popover p-1 text-popover-foreground shadow-overlay outline-none ring-1 ring-border transition-none duration-150 ease-enter data-closed:animate-out data-open:animate-in data-closed:overflow-hidden",
        className
      )}
      collisionPadding={WINDOW_EDGE}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

const TICKED_ITEM =
  "relative flex min-h-control cursor-pointer select-none items-center gap-2 rounded-md py-1 pr-2 pl-8 font-control outline-hidden focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0";

/** The mark of a checkbox or radio item, on its left. */
function ItemMark() {
  return (
    <span
      className="pointer-events-none absolute left-2 flex items-center justify-center"
      data-name="menu-item-mark"
    >
      <ItemIndicatorPrimitive>
        <CheckIcon />
      </ItemIndicatorPrimitive>
    </span>
  );
}

/** `value` names the item; one is made up for it when it is given none. */
function MenuCheckboxItem({
  className,
  children,
  value,
  ...props
}: Omit<Styled<typeof CheckboxItemPrimitive>, "value"> & { value?: string }) {
  const own = useId();
  return (
    <CheckboxItemPrimitive
      className={cn(TICKED_ITEM, className)}
      value={value ?? own}
      {...props}
    >
      <ItemMark />
      {children}
    </CheckboxItemPrimitive>
  );
}

function MenuRadioItem({
  className,
  children,
  ...props
}: Styled<typeof RadioItemPrimitive>) {
  return (
    <RadioItemPrimitive className={cn(TICKED_ITEM, className)} {...props}>
      <ItemMark />
      {children}
    </RadioItemPrimitive>
  );
}

function MenuSeparator({
  className,
  ...props
}: Styled<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

/** The keys that do what the item does, or a detail of it, at its right edge. */
function MenuShortcut({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "ml-auto font-body-small text-muted-foreground group-focus/menu-item:text-accent-foreground",
        className
      )}
      data-slot="menu-shortcut"
      {...props}
    />
  );
}

export {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
};
