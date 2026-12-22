"use client";

import {
  FieldDescription as DescriptionPrimitive,
  FieldError as ErrorPrimitive,
  Field as FieldPrimitive,
  FieldGroup as GroupPrimitive,
  FieldLabel as LabelPrimitive,
  FieldLegend as LegendPrimitive,
  FieldSet as SetPrimitive,
} from "@ui-sdk/react/field";
import { cva, type VariantProps } from "class-variance-authority";
import { useMemo } from "react";
import { labelClass } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

function FieldSet({ className, ...props }: Styled<typeof SetPrimitive>) {
  return (
    <SetPrimitive
      className={cn(
        "flex flex-col gap-4 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
        className
      )}
      {...props}
    />
  );
}

function FieldLegend({
  className,
  variant = "legend",
  ...props
}: Styled<typeof LegendPrimitive> & { variant?: "legend" | "label" }) {
  return (
    <LegendPrimitive
      className={cn(
        "mb-2 data-[variant=label]:font-body-medium data-[variant=legend]:font-heading-xsmall",
        className
      )}
      data-variant={variant}
      {...props}
    />
  );
}

function FieldGroup({ className, ...props }: Styled<typeof GroupPrimitive>) {
  return (
    <GroupPrimitive
      className={cn(
        "group/field-group @container/field-group flex w-full flex-col gap-4 data-[slot=checkbox-group]:gap-3 *:data-[slot=field-group]:gap-4",
        className
      )}
      {...props}
    />
  );
}

const fieldVariants = cva(
  "group/field flex w-full gap-2 data-invalid:text-destructive",
  {
    defaultVariants: {
      orientation: "vertical",
    },
    variants: {
      orientation: {
        horizontal:
          "flex-row items-center has-[>[data-slot=field-content]]:items-start *:data-[slot=field-label]:flex-auto has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
        responsive:
          "@md/field-group:flex-row flex-col @md/field-group:items-center *:w-full @md/field-group:*:w-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:*:data-[slot=field-label]:flex-auto [&>.sr-only]:w-auto @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
        vertical: "flex-col *:w-full [&>.sr-only]:w-auto",
      },
    },
  }
);

function Field({
  className,
  orientation = "vertical",
  ...props
}: Styled<typeof FieldPrimitive> & VariantProps<typeof fieldVariants>) {
  return (
    <FieldPrimitive
      className={cn(fieldVariants({ orientation }), className)}
      data-orientation={orientation}
      {...props}
    />
  );
}

function FieldContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "group/field-content flex flex-1 flex-col gap-0.5",
        className
      )}
      data-slot="field-content"
      {...props}
    />
  );
}

function FieldLabel({ className, ...props }: Styled<typeof LabelPrimitive>) {
  return (
    <LabelPrimitive
      className={cn(
        labelClass,
        "group/field-label peer/field-label flex w-fit gap-2 has-[>[data-slot=field]]:has-[:focus-visible]:border-ring has-[>[data-slot=field]]:has-[:focus-visible]:ring-2 has-[>[data-slot=field]]:has-[:focus-visible]:ring-ring/30 has-[>[data-slot=field]]:rounded-md has-[>[data-slot=field]]:border has-data-checked:bg-primary/5 has-[>[data-slot=field]]:not-has-[:disabled,[data-disabled]]:hover:bg-foreground/6 *:data-[slot=field]:p-2 group-data-disabled/field:opacity-50 dark:has-data-checked:bg-primary/10",
        "has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col",
        className
      )}
      {...props}
    />
  );
}

function FieldTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex w-fit items-center gap-2 font-body-medium group-data-disabled/field:opacity-50",
        className
      )}
      data-slot="field-label"
      {...props}
    />
  );
}

function FieldDescription({
  className,
  ...props
}: Styled<typeof DescriptionPrimitive>) {
  return (
    <DescriptionPrimitive
      className={cn(
        "text-left font-body-small text-muted-foreground group-has-data-horizontal/field:text-balance [[data-variant=legend]+&]:-mt-1.5",
        "nth-last-2:-mt-1 last:mt-0",
        "[&>a:hover]:text-primary [&>a]:underline [&>a]:underline-offset-4",
        className
      )}
      {...props}
    />
  );
}

function FieldSeparator({
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative -my-2 h-5 font-body group-data-[variant=outline]/field-group:-mb-2",
        className
      )}
      data-content={!!children}
      data-slot="field-separator"
      {...props}
    >
      <Separator className="absolute inset-0 top-1/2" />
      {children ? (
        <span
          className="relative mx-auto block w-fit bg-background px-2 text-muted-foreground"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      ) : null}
    </div>
  );
}

function FieldError({
  className,
  children,
  errors,
  ...props
}: Styled<typeof ErrorPrimitive> & {
  errors?: Array<{ message?: string } | undefined>;
}) {
  const content = useMemo(() => {
    if (children) {
      return children;
    }

    if (!errors?.length) {
      return null;
    }

    const uniqueErrors = [
      ...new Map(errors.map((error) => [error?.message, error])).values(),
    ];

    if (uniqueErrors.length === 1) {
      return uniqueErrors[0]?.message;
    }

    return (
      <ul className="ml-4 flex list-disc flex-col gap-1">
        {uniqueErrors.map((error) =>
          error?.message ? <li key={error.message}>{error.message}</li> : null
        )}
      </ul>
    );
  }, [children, errors]);

  if (!content) {
    return null;
  }

  return (
    <ErrorPrimitive
      className={cn("font-body text-destructive", className)}
      match
      {...props}
    >
      {content}
    </ErrorPrimitive>
  );
}

export {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
};
