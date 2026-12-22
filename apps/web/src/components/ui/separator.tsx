"use client";

import { Separator as SeparatorPrimitive } from "@ui-sdk/react/separator";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

function Separator({
  className,
  orientation = "horizontal",
  ...props
}: Styled<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      className={cn(
        "shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch",
        className
      )}
      orientation={orientation}
      {...props}
    />
  );
}

export { Separator };
