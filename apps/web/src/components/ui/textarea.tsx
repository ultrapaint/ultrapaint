import { Textarea as TextareaPrimitive } from "@ui-sdk/react/textarea";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/** The look of a field of more lines, for a wrapper whose own part is one. */
const textareaClass =
  "flex min-h-16 w-full resize-none rounded-md border border-transparent bg-muted px-2 py-2 font-field outline-none transition-colors placeholder:text-muted-foreground hover:border-input-hover focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

/** Grows with its text between its `min-h` and `max-h`; `autoResize={false}` keeps its size. */
function Textarea({
  autoResize = true,
  className,
  ...props
}: Styled<typeof TextareaPrimitive>) {
  return (
    <TextareaPrimitive
      autoResize={autoResize}
      className={cn(textareaClass, className)}
      {...props}
    />
  );
}

export { Textarea, textareaClass };
