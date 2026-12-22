import { FIELD_BOX, FIELD_LABEL } from "./kit.ts";

const INPUT = `import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/cn";
import { part, split } from "@/lib/parts";

/** The icon at the start of the field's box: an envelope in an email field. */
const InputIcon = part("InputIcon");

const inputVariants = cva(
  "${FIELD_BOX}",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "h-11",
        md: "h-9",
        sm: "h-8",
      },
    },
  }
);

/** A text field, with an optional label above it and an icon at the start of its box. */
function Input({
  children,
  className,
  invalid,
  label,
  size = "md",
  ...props
}: Omit<React.ComponentProps<"input">, "size"> &
  VariantProps<typeof inputVariants> & { invalid?: boolean; label?: string }) {
  const [, icon] = split(children, InputIcon);
  const input = (
    <input
      aria-invalid={invalid || undefined}
      className={cn(inputVariants({ size }), icon.length > 0 && "ps-9")}
      data-slot="input"
      {...props}
    />
  );
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      {label ? ${FIELD_LABEL}{label}</span> : null}
      {icon.length > 0 ? (
        <span className="relative flex min-w-0 flex-col">
          <span
            className="pointer-events-none absolute inset-y-0 start-3 flex items-center gap-1 text-muted-foreground data-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0"
            data-disabled={props.disabled || undefined}
            data-slot="input-icon"
          >
            {icon}
          </span>
          {input}
        </span>
      ) : (
        input
      )}
    </label>
  );
}

export { Input, InputIcon, inputVariants };
`;

const TEXTAREA = `import type * as React from "react";
import { cn } from "@/lib/cn";

/** A text field of several lines, with an optional label above it. */
function Textarea({
  className,
  invalid,
  label,
  rows = 3,
  ...props
}: React.ComponentProps<"textarea"> & { invalid?: boolean; label?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      {label ? ${FIELD_LABEL}{label}</span> : null}
      <textarea
        aria-invalid={invalid || undefined}
        className="${FIELD_BOX} min-h-16 resize-y py-2"
        data-slot="textarea"
        rows={rows}
        {...props}
      />
    </label>
  );
}

export { Textarea };
`;

/** The family's sources, by component. */
export const FIELDS_STARTERS: Readonly<Record<string, string>> = {
  Input: INPUT,
  Textarea: TEXTAREA,
};
