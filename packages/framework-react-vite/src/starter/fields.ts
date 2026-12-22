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

const LABEL = `import { Label as LabelPrimitive } from "@ui-sdk/react/label";
import type * as React from "react";
import { cn } from "@/lib/cn";

/** The name of a control beside it, which it points at with \`htmlFor\`. */
function Label({
  children,
  className,
  disabled,
  required,
  ...props
}: Omit<React.ComponentProps<typeof LabelPrimitive>, "children" | "className"> & {
  children?: React.ReactNode;
  className?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  return (
    <LabelPrimitive
      className={cn(
        "inline-flex items-center gap-1 font-medium text-foreground text-sm leading-tight data-disabled:opacity-50",
        className
      )}
      // biome-ignore lint/a11y/noLabelWithoutControl: the application gives it the control it names.
      render={<label data-disabled={disabled || undefined} data-slot="root" />}
      {...props}
    >
      {children}
      {required ? (
        <span aria-label="required" className="text-destructive" data-slot="label-required" role="img">
          *
        </span>
      ) : null}
    </LabelPrimitive>
  );
}

export { Label };
`;

const FIELD = `import {
  FieldDescription,
  FieldError,
  FieldLabel,
  Field as FieldPrimitive,
} from "@ui-sdk/react/field";
import type * as React from "react";
import { cn } from "@/lib/cn";

/**
 * A label, a description and an error around the control placed in it, which they name and
 * describe. The error shows while the field is \`invalid\`: left out, that is what the browser says
 * of the control.
 */
function Field({
  children,
  className,
  description,
  disabled,
  error,
  invalid,
  label,
  required,
}: {
  children?: React.ReactNode;
  className?: string;
  description?: string;
  disabled?: boolean;
  error?: string;
  invalid?: boolean;
  label?: string;
  required?: boolean;
}) {
  return (
    <FieldPrimitive
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
      disabled={disabled}
      invalid={invalid}
      render={<div data-slot="root" />}
    >
      {label ? (
        <FieldLabel
          className="font-medium text-foreground text-sm leading-tight data-disabled:opacity-50"
          data-slot="field-label"
        >
          {label}
          {required ? (
            <span aria-label="required" className="ms-1 text-destructive" data-slot="field-required" role="img">
              *
            </span>
          ) : null}
        </FieldLabel>
      ) : null}
      <div className="flex min-w-0 flex-col gap-2" data-slot="field-content">
        {children}
      </div>
      {description ? (
        <FieldDescription className="text-muted-foreground text-sm" data-slot="field-description">
          {description}
        </FieldDescription>
      ) : null}
      {error ? (
        <FieldError className="text-destructive text-sm" data-slot="field-error">
          {error}
        </FieldError>
      ) : null}
    </FieldPrimitive>
  );
}

export { Field };
`;

/** The family's sources, by component. */
export const FIELDS_STARTERS: Readonly<Record<string, string>> = {
  Field: FIELD,
  Input: INPUT,
  Label: LABEL,
  Textarea: TEXTAREA,
};
