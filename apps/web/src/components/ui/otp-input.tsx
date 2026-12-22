import {
  OTPInputGroup as GroupPrimitive,
  OTPInput as RootPrimitive,
  OTPInputSeparator as SeparatorPrimitive,
  OTPInputSlot as SlotPrimitive,
} from "@ui-sdk/react/otp-input";
import { MinusIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/** A one-time code, a slot for each character. Named by its field's label, or by `aria-label`. */
function OTPInput({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(
        "group/otp-input flex w-fit items-center gap-2 data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

function OTPInputGroup({ className, ...props }: Styled<typeof GroupPrimitive>) {
  return (
    <GroupPrimitive
      className={cn("flex items-center gap-1", className)}
      {...props}
    />
  );
}

/** One character, and the caret where the next one goes. */
function OTPInputSlot({
  className,
  ...props
}: Omit<Styled<typeof SlotPrimitive>, "children">) {
  return (
    <SlotPrimitive
      className={cn(
        "group/otp-input-slot relative flex size-control items-center justify-center rounded-md border border-transparent bg-muted font-field tabular-nums transition-colors group-hover/otp-input:not-data-active:border-input-hover group-has-aria-invalid/otp-input:border-destructive group-has-aria-invalid/otp-input:ring-2 group-has-aria-invalid/otp-input:ring-destructive/20 data-active:border-ring data-active:ring-1 data-active:ring-ring dark:group-has-aria-invalid/otp-input:ring-destructive/40",
        className
      )}
      {...props}
    >
      {(state) => (
        <>
          {state.char}
          <span
            aria-hidden
            className="absolute not-group-data-fake-caret/otp-input-slot:hidden h-3.5 w-px animate-pulse bg-foreground motion-reduce:animate-none"
          />
        </>
      )}
    </SlotPrimitive>
  );
}

function OTPInputSeparator({
  children = <MinusIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      className={cn(
        "flex items-center text-muted-foreground [&_svg]:size-3.5",
        className
      )}
      {...props}
    >
      {children}
    </SeparatorPrimitive>
  );
}

export { OTPInput, OTPInputGroup, OTPInputSeparator, OTPInputSlot };
