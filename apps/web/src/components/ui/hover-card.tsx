import {
  HoverCardArrow as ArrowPrimitive,
  HoverCardContent as ContentPrimitive,
  HoverCard as RootPrimitive,
  HoverCardTrigger as TriggerPrimitive,
} from "@ui-sdk/react/hover-card";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { linkClass, popupArrowClass, popupClass } from "./looks.ts";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import type { Styled } from "./styled.ts";

/** Where a link goes, shown to who pauses on it. */
function HoverCard(props: ComponentProps<typeof RootPrimitive>) {
  return <RootPrimitive container={overlayContainer()} {...props} />;
}

function HoverCardTrigger({
  className,
  ...props
}: Styled<typeof TriggerPrimitive>) {
  return <TriggerPrimitive className={cn(linkClass, className)} {...props} />;
}

function HoverCardContent({
  className,
  sideOffset = 4,
  ...props
}: Styled<typeof ContentPrimitive>) {
  return (
    <ContentPrimitive
      className={cn(popupClass, "w-64 p-3 font-body", className)}
      collisionPadding={WINDOW_EDGE}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

/** With one, the content takes a `sideOffset` of its height. */
function HoverCardArrow({
  className,
  ...props
}: Omit<Styled<typeof ArrowPrimitive>, "children">) {
  return (
    <ArrowPrimitive className={cn(popupArrowClass, className)} {...props} />
  );
}

export { HoverCard, HoverCardArrow, HoverCardContent, HoverCardTrigger };
