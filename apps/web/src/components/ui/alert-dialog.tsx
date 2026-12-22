"use client";

import {
  AlertDialog as AlertDialogPrimitive,
  AlertDialogBackdrop as BackdropPrimitive,
  AlertDialogClose as ClosePrimitive,
  AlertDialogContent as ContentPrimitive,
  AlertDialogDescription as DescriptionPrimitive,
  AlertDialogTitle as TitlePrimitive,
  AlertDialogTrigger as TriggerPrimitive,
} from "@ui-sdk/react/alert-dialog";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { overlayContainer } from "./overlay-container.ts";
import type { Styled } from "./styled.ts";

const AlertDialogTrigger = TriggerPrimitive;

function AlertDialog(props: ComponentProps<typeof AlertDialogPrimitive>) {
  return <AlertDialogPrimitive container={overlayContainer()} {...props} />;
}

function AlertDialogBackdrop({
  className,
  ...props
}: Styled<typeof BackdropPrimitive>) {
  return (
    <BackdropPrimitive
      className={cn(
        "data-open:fade-in-0 data-closed:fade-out-0 fixed inset-0 bg-black/30 duration-150 data-closed:animate-out data-open:animate-in dark:bg-black/60",
        className
      )}
      {...props}
    />
  );
}

function AlertDialogContent({
  className,
  size = "default",
  ...props
}: Styled<typeof ContentPrimitive> & {
  size?: "default" | "sm";
}) {
  return (
    <>
      <AlertDialogBackdrop />
      <ContentPrimitive
        className={cn(
          "group/alert-dialog-content data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 fixed top-1/2 left-1/2 grid w-full -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl bg-popover p-5 text-popover-foreground shadow-overlay outline-none ring-1 ring-border duration-150 data-[size=default]:max-w-xs data-[size=sm]:max-w-64 data-closed:animate-out data-open:animate-in data-[size=default]:sm:max-w-md",
          className
        )}
        data-size={size}
        {...props}
      />
    </>
  );
}

function AlertDialogHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "grid grid-rows-[auto_1fr] place-items-center gap-1 text-center has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-4 sm:group-data-[size=default]/alert-dialog-content:place-items-start sm:group-data-[size=default]/alert-dialog-content:text-left sm:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]",
        className
      )}
      data-slot="alert-dialog-header"
      {...props}
    />
  );
}

function AlertDialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 group-data-[size=sm]/alert-dialog-content:grid group-data-[size=sm]/alert-dialog-content:grid-cols-2 sm:flex-row sm:justify-end",
        className
      )}
      data-slot="alert-dialog-footer"
      {...props}
    />
  );
}

function AlertDialogMedia({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "mb-2 inline-flex size-8 items-center justify-center rounded-md bg-muted sm:group-data-[size=default]/alert-dialog-content:row-span-2 *:[svg:not([class*='size-'])]:size-4",
        className
      )}
      data-slot="alert-dialog-media"
      {...props}
    />
  );
}

function AlertDialogTitle({
  className,
  ...props
}: Styled<typeof TitlePrimitive>) {
  return (
    <TitlePrimitive
      className={cn(
        "font-heading-small sm:group-data-[size=default]/alert-dialog-content:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2",
        className
      )}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: Styled<typeof DescriptionPrimitive>) {
  return (
    <DescriptionPrimitive
      className={cn(
        "text-balance font-body text-muted-foreground md:text-pretty *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  );
}

/** The answer that goes on; the caller closes the dialog. */
function AlertDialogAction(props: ComponentProps<typeof Button>) {
  return <Button {...props} />;
}

function AlertDialogCancel({
  variant = "outline",
  size = "default",
  ...props
}: Styled<typeof ClosePrimitive> &
  Pick<ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <ClosePrimitive
      render={<Button size={size} variant={variant} />}
      {...props}
    />
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
};
