import { Label as LabelPrimitive } from "@ui-sdk/react/label";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/** The look a label has here and in a field. */
const labelClass =
  "flex select-none items-center gap-2 font-heading-xsmall peer-disabled:cursor-not-allowed peer-disabled:opacity-50 group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50";

function Label({ className, ...props }: Styled<typeof LabelPrimitive>) {
  return <LabelPrimitive className={cn(labelClass, className)} {...props} />;
}

export { Label, labelClass };
