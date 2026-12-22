import { Input as InputPrimitive } from "@ui-sdk/react/input";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/** The look of a field of one line, for a wrapper whose own part is one. */
const inputClass =
  "h-control w-full min-w-0 rounded-md border border-transparent bg-muted px-2 py-0.5 font-field outline-none transition-colors file:inline-flex file:h-6 file:border-0 file:bg-transparent file:font-body-medium file:text-foreground placeholder:text-muted-foreground hover:border-input-hover focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

function Input({ className, ...props }: Styled<typeof InputPrimitive>) {
  return <InputPrimitive className={cn(inputClass, className)} {...props} />;
}

export { Input, inputClass };
