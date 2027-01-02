"use client";

import {
  PopoverClose as ClosePrimitive,
  PopoverContent as ContentPrimitive,
  PopoverDescription as DescriptionPrimitive,
  Popover as PopoverPrimitive,
  PopoverTitle as TitlePrimitive,
  PopoverTrigger as TriggerPrimitive,
} from "@ui-sdk/react/popover";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { useDense } from "./density.ts";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import type { Styled } from "./styled.ts";

const PopoverTrigger = TriggerPrimitive;
const PopoverClose = ClosePrimitive;

function Popover(props: ComponentProps<typeof PopoverPrimitive>) {
  return <PopoverPrimitive container={overlayContainer()} {...props} />;
}

function PopoverContent({
  className,
  align = "center",
  side = "bottom",
  sideOffset = 4,
  ...props
}: Styled<typeof ContentPrimitive>) {
  const dense = useDense();
  return (
    <ContentPrimitive
      align={align}
      className={cn(
        dense,
        "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 flex w-72 origin-(--transform-origin) flex-col gap-4 rounded-lg bg-popover p-2.5 font-body text-popover-foreground shadow-overlay outline-hidden ring-1 ring-border transition-none duration-150 ease-enter data-closed:animate-out data-open:animate-in",
        className
      )}
      collisionPadding={WINDOW_EDGE}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

function PopoverHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-1 font-body", className)}
      data-slot="popover-header"
      {...props}
    />
  );
}

function PopoverTitle({ className, ...props }: Styled<typeof TitlePrimitive>) {
  return (
    <TitlePrimitive
      className={cn("font-heading-small", className)}
      {...props}
    />
  );
}

function PopoverDescription({
  className,
  ...props
}: Styled<typeof DescriptionPrimitive>) {
  return (
    <DescriptionPrimitive
      className={cn("text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
};
