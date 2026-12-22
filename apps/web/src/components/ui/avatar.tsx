import {
  AvatarFallback as FallbackPrimitive,
  AvatarImage as ImagePrimitive,
  Avatar as RootPrimitive,
} from "@ui-sdk/react/avatar";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

function Avatar({
  className,
  size = "default",
  ...props
}: Styled<typeof RootPrimitive> & { size?: "sm" | "default" | "lg" }) {
  return (
    <RootPrimitive
      className={cn(
        "group/avatar relative inline-flex shrink-0 select-none overflow-hidden rounded-full bg-secondary text-secondary-foreground data-[size=default]:size-control data-[size=lg]:size-control-lg data-[size=sm]:size-control-sm",
        className
      )}
      data-size={size}
      {...props}
    />
  );
}

/** ui-sdk hides it until it has loaded. */
function AvatarImage({ className, ...props }: Styled<typeof ImagePrimitive>) {
  return (
    <ImagePrimitive
      className={cn("size-full object-cover", className)}
      {...props}
    />
  );
}

/** The person's initials, or an icon, while there is no picture. */
function AvatarFallback({
  className,
  ...props
}: Styled<typeof FallbackPrimitive>) {
  return (
    <FallbackPrimitive
      className={cn(
        "flex size-full items-center justify-center font-body-small-medium [&_svg:not([class*='size-'])]:size-3.5",
        className
      )}
      {...props}
    />
  );
}

export { Avatar, AvatarFallback, AvatarImage };
