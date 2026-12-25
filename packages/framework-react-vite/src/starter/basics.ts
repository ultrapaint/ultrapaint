const BUTTON = `import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/cn";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent font-medium text-sm leading-none outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 data-loading:opacity-75 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "md",
      variant: "primary",
    },
    variants: {
      size: {
        icon: "size-9",
        lg: "h-11 px-6 text-[0.9375rem] leading-none",
        md: "h-9 px-4",
        sm: "h-8 px-3 text-[0.8125rem] leading-none",
      },
      variant: {
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        ghost: "text-foreground hover:bg-accent hover:text-accent-foreground",
        link: "h-auto px-0 text-primary underline underline-offset-4",
        outline: "border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
        primary: "bg-primary text-primary-foreground hover:bg-primary/90",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
      },
    },
  }
);

/** The action of a screen or a form; a spinner before its label while it is loading. */
function Button({
  children,
  className,
  disabled,
  loading = false,
  size = "md",
  type = "button",
  variant = "primary",
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { loading?: boolean }) {
  return (
    <button
      className={cn(buttonVariants({ className, size, variant }))}
      data-loading={loading || undefined}
      data-slot="root"
      disabled={disabled || loading}
      type={type}
      {...props}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent"
          data-slot="button-spinner"
        />
      ) : null}
      {children}
    </button>
  );
}

export { Button, buttonVariants };
`;

const BADGE = `import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/cn";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-transparent px-2.5 py-0.5 font-semibold text-xs [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        destructive: "bg-destructive text-destructive-foreground",
        info: "bg-info text-info-foreground",
        outline: "border-border text-foreground",
        secondary: "bg-secondary text-secondary-foreground",
        success: "bg-success text-success-foreground",
        warning: "bg-warning text-warning-foreground",
      },
    },
  }
);

/** A short label: a status, a count, a tag. */
function Badge({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ className, variant }))} data-slot="root" {...props} />;
}

export { Badge, badgeVariants };
`;

const SPINNER = `import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/cn";

const spinnerVariants = cva(
  "inline-block shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "size-6",
        md: "size-4",
        sm: "size-3 border-[1.5px]",
      },
    },
  }
);

/** Something is under way. */
function Spinner({
  className,
  size = "md",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof spinnerVariants>) {
  return (
    <span
      aria-label="Loading"
      className={cn(spinnerVariants({ className, size }))}
      data-slot="root"
      role="status"
      {...props}
    />
  );
}

export { Spinner, spinnerVariants };
`;

const AVATAR = `import { AvatarFallback, AvatarImage, Avatar as AvatarPrimitive } from "@ui-sdk/react/avatar";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/cn";

const avatarVariants = cva(
  "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary font-medium text-secondary-foreground",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "size-14 text-lg",
        md: "size-10 text-sm",
        sm: "size-8 text-xs",
      },
    },
  }
);

/** A picture of a person, or their initials when there is none. */
function Avatar({
  className,
  fallback,
  size = "md",
  src,
  ...props
}: Omit<React.ComponentProps<typeof AvatarPrimitive>, "children" | "className"> &
  VariantProps<typeof avatarVariants> & { className?: string; fallback?: string; src?: string }) {
  return (
    <AvatarPrimitive
      className={cn(avatarVariants({ className, size }))}
      render={<span data-slot="root" />}
      {...props}
    >
      {src ? <AvatarImage className="size-full object-cover" data-slot="avatar-image" src={src} /> : null}
      <AvatarFallback data-slot="avatar-fallback">{fallback}</AvatarFallback>
    </AvatarPrimitive>
  );
}

export { Avatar, avatarVariants };
`;

const CARD = `import type * as React from "react";
import { cn } from "@/lib/cn";
import { part, split } from "@/lib/parts";

/** What goes in a card's header in place of its title and description. */
const CardHeader = part("CardHeader");
/** What goes in a card's footer: its actions. */
const CardFooter = part("CardFooter");

/** A surface that groups content: a header with a title and a description, content, a footer. */
function Card({
  children,
  className,
  description,
  title,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & { description?: string; title?: string }) {
  const [content, header, footer] = split(children, CardHeader, CardFooter);
  return (
    <div
      className={cn(
        "flex flex-col gap-6 rounded-lg border bg-card py-6 text-card-foreground shadow-sm",
        className
      )}
      data-slot="root"
      {...props}
    >
      {header.length > 0 || title || description ? (
        <div className="flex flex-col gap-1.5 px-6" data-slot="card-header">
          {header.length > 0 ? (
            header
          ) : (
            <>
              {title ? (
                <div className="font-semibold leading-tight" data-slot="card-title">
                  {title}
                </div>
              ) : null}
              {description ? (
                <div className="text-muted-foreground text-sm" data-slot="card-description">
                  {description}
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {content.length > 0 ? (
        <div className="flex flex-col gap-3 px-6" data-slot="card-content">
          {content}
        </div>
      ) : null}
      {footer.length > 0 ? (
        <div className="flex items-center gap-2 px-6" data-slot="card-footer">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

export { Card, CardFooter, CardHeader };
`;

const SEPARATOR = `import { Separator as SeparatorPrimitive } from "@ui-sdk/react/separator";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/cn";

const separatorVariants = cva("shrink-0 bg-border", {
  defaultVariants: {
    orientation: "horizontal",
  },
  variants: {
    orientation: {
      horizontal: "h-px w-full",
      vertical: "w-px self-stretch",
    },
  },
});

/** A line between groups of content. */
function Separator({
  className,
  orientation = "horizontal",
  ...props
}: Omit<React.ComponentProps<typeof SeparatorPrimitive>, "className" | "orientation"> &
  VariantProps<typeof separatorVariants> & { className?: string }) {
  return (
    <SeparatorPrimitive
      className={cn(separatorVariants({ className, orientation }))}
      orientation={orientation ?? "horizontal"}
      render={<div data-slot="root" />}
      {...props}
    />
  );
}

export { Separator, separatorVariants };
`;

/** The family's sources, by component. */
export const BASICS_STARTERS: Readonly<Record<string, string>> = {
  Avatar: AVATAR,
  Badge: BADGE,
  Button: BUTTON,
  Card: CARD,
  Separator: SEPARATOR,
  Spinner: SPINNER,
};
