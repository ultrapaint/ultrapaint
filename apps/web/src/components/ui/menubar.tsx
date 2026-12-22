import { Menubar as MenubarPrimitive } from "@ui-sdk/react/menubar";
import { cn } from "@/lib/cn";
import { fadedClass } from "./looks.ts";
import type { Styled } from "./styled.ts";

/** A few `Menu`s in a row, one tab stop: their triggers are ghost buttons. */
function Menubar({ className, ...props }: Styled<typeof MenubarPrimitive>) {
  return (
    <MenubarPrimitive
      className={cn(
        "flex w-fit items-center gap-0.5 data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
        fadedClass,
        className
      )}
      {...props}
    />
  );
}

export { Menubar };
