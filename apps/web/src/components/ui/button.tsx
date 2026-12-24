import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2Icon } from "lucide-react";
import { cn } from "@/lib/cn";
import { ringOffButtonClass } from "./looks.ts";
import type { Styled } from "./styled.ts";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-md border border-transparent font-control outline-none transition-[color,background-color,border-color,box-shadow,opacity] focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-disabled:opacity-50 has-data-[show=pending]:data-pending:pointer-events-none has-data-[show=pending]:data-pending:opacity-50 dark:aria-invalid:ring-destructive/40 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default:
          "h-control gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-4",
        icon: "size-control [&_svg:not([class*='size-'])]:size-4",
        "icon-lg": "size-control-lg [&_svg:not([class*='size-'])]:size-4",
        "icon-sm": "size-control-sm [&_svg:not([class*='size-'])]:size-3.5",
        "icon-xs": "size-5 rounded-sm [&_svg:not([class*='size-'])]:size-3",
        lg: "h-control-lg gap-1.5 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-4",
        sm: "h-control-sm gap-1 px-2 font-body-small-medium has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        xs: "h-5 gap-1 rounded-sm px-1.5 font-body-small-medium has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-2.5",
      },
      variant: {
        default: `${ringOffButtonClass} bg-primary text-primary-foreground hover:bg-primary/88 active:bg-primary/80`,
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/16 focus-visible:border-destructive focus-visible:ring-destructive dark:bg-destructive/15 dark:hover:bg-destructive/22",
        ghost:
          "hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        link: "text-foreground underline decoration-foreground/30 underline-offset-3 hover:decoration-foreground",
        outline:
          "border-foreground/15 bg-transparent hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
      },
    },
  }
);

/** A button that is a part of another control: ui-sdk disables some of them with `data-disabled` alone. */
const partButtonVariants = ({
  className,
  ...look
}: VariantProps<typeof buttonVariants> & { className?: string }) =>
  cn(
    buttonVariants(look),
    "cursor-pointer data-disabled:pointer-events-none",
    className
  );

/**
 * With a `pendingAnnouncement`, the button is pending while the promise its press returned runs:
 * it takes no second press, and a screen reader hears the announcement if that takes a while.
 * Without one the promise is let go of, as most presses wait on a question put to the person.
 */
function Button({
  className,
  onClick,
  pendingAnnouncement,
  variant = "default",
  size = "default",
  ...props
}: Styled<typeof ButtonPrimitive> & VariantProps<typeof buttonVariants>) {
  const letGo: typeof onClick =
    onClick &&
    ((event, details) => {
      onClick(event, details);
    });
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ className, size, variant }))}
      onClick={pendingAnnouncement === undefined ? letGo : onClick}
      pendingAnnouncement={pendingAnnouncement}
      {...props}
    />
  );
}

/** Turns in a button while it is pending; nothing at rest. */
function ButtonSpinner() {
  return (
    <Loader2Icon
      aria-hidden
      className="not-in-data-pending:hidden animate-spin"
      data-show="pending"
      data-slot="spinner"
    />
  );
}

/** A button's words, and what they turn to while it is pending. */
function ButtonLabel({
  children,
  pending,
}: {
  children: React.ReactNode;
  pending: string;
}) {
  return (
    <>
      <ButtonSpinner />
      <span className="in-data-pending:hidden" data-show="idle">
        {children}
      </span>
      <span className="not-in-data-pending:hidden" data-show="pending">
        {pending}
      </span>
    </>
  );
}

export {
  Button,
  ButtonLabel,
  ButtonSpinner,
  buttonVariants,
  partButtonVariants,
};
