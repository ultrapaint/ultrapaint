"use client";

import {
  DialogBackdrop as BackdropPrimitive,
  DialogClose as ClosePrimitive,
  DialogContent as ContentPrimitive,
  DialogDescription as DescriptionPrimitive,
  Dialog as DialogPrimitive,
  DialogTitle as TitlePrimitive,
  DialogTrigger as TriggerPrimitive,
} from "@ui-sdk/react/dialog";
import { XIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { DenseContext } from "./density.ts";
import { overlayContainer } from "./overlay-container.ts";
import type { Styled } from "./styled.ts";

const DialogTrigger = TriggerPrimitive;
const DialogClose = ClosePrimitive;

function Dialog(props: ComponentProps<typeof DialogPrimitive>) {
  return <DialogPrimitive container={overlayContainer()} {...props} />;
}

function DialogBackdrop({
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

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: Styled<typeof ContentPrimitive> & {
  showCloseButton?: boolean;
}) {
  return (
    <DenseContext value={false}>
      <DialogBackdrop />
      <ContentPrimitive
        className={cn(
          "data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 fixed top-1/2 left-1/2 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl bg-popover p-5 font-body text-popover-foreground shadow-overlay outline-none ring-1 ring-border duration-150 data-closed:animate-out data-open:animate-in sm:max-w-md",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton ? (
          <ClosePrimitive
            render={
              <Button
                className="absolute top-2 right-2"
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </ClosePrimitive>
        ) : null}
      </ContentPrimitive>
    </DenseContext>
  );
}

function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-1", className)}
      data-slot="dialog-header"
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      data-slot="dialog-footer"
      {...props}
    >
      {children}
      {showCloseButton ? (
        <ClosePrimitive render={<Button variant="outline" />}>
          Close
        </ClosePrimitive>
      ) : null}
    </div>
  );
}

function DialogTitle({ className, ...props }: Styled<typeof TitlePrimitive>) {
  return (
    <TitlePrimitive
      className={cn("font-heading-small", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: Styled<typeof DescriptionPrimitive>) {
  return (
    <DescriptionPrimitive
      className={cn(
        "font-body text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
};
