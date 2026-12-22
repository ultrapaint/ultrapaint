import {
  createFileInputController as createController,
  FileInputDropzone as DropzonePrimitive,
  FileInputItem as ItemPrimitive,
  FileInputItemRemove as ItemRemovePrimitive,
  FileInputList as ListPrimitive,
  FileInput as RootPrimitive,
  FileInputTrigger as TriggerPrimitive,
} from "@ui-sdk/react/file-input";
import type { VariantProps } from "class-variance-authority";
import { PaperclipIcon, XIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { type buttonVariants, partButtonVariants } from "./button.tsx";
import { fadedClass, fieldBoxButtonClass } from "./looks.ts";
import { classed, type Styled } from "./styled.ts";

/** Files chosen, dropped or pasted. */
function FileInput({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn("flex w-full flex-col gap-2", className)}
      {...props}
    />
  );
}

/** Where files are dropped: its edge says whether it takes them. */
function FileInputDropzone({
  className,
  ...props
}: Styled<typeof DropzonePrimitive>) {
  return (
    <DropzonePrimitive
      className={cn(
        fadedClass,
        "flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-foreground/25 border-dashed p-4 text-center font-body text-muted-foreground transition-colors data-dragging:data-drag-reject:border-destructive data-dragging:data-drag-reject:bg-destructive/10 data-dragging:data-drag-reject:text-destructive data-dragging:border-ring data-dragging:border-solid data-dragging:bg-accent data-dragging:text-foreground [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0",
        className
      )}
      {...props}
    />
  );
}

/**
 * A box of something else, a composer, that takes files too: while they are over it, it takes a
 * ring, and says over what it holds what dropping them does.
 */
function FileInputBox({
  children,
  className,
  hint,
  ...props
}: Omit<Styled<typeof DropzonePrimitive>, "children"> & {
  children?: ReactNode;
  hint: string;
}) {
  return (
    <DropzonePrimitive
      className={cn(
        className,
        "group/file-box relative data-dragging:border-ring data-dragging:ring-2 data-dragging:ring-ring/25 data-dragging:hover:border-ring"
      )}
      {...props}
    >
      <div className="pointer-events-none absolute inset-0 z-10 hidden items-center justify-center gap-1.5 rounded-[inherit] bg-muted font-body-small text-foreground group-data-dragging/file-box:flex [&_svg]:size-4 [&_svg]:text-muted-foreground">
        <PaperclipIcon aria-hidden />
        {hint}
      </div>
      {children}
    </DropzonePrimitive>
  );
}

/** Opens the system's file picker. In the drop area it is in the middle, and out of it at the start. */
function FileInputTrigger({
  className,
  size = "default",
  variant = "outline",
  ...props
}: Styled<typeof TriggerPrimitive> & VariantProps<typeof buttonVariants>) {
  return (
    <TriggerPrimitive
      className={cn(
        partButtonVariants({ size, variant }),
        "text-foreground [[data-slot=file-input]>&]:self-start",
        className
      )}
      {...props}
    />
  );
}

function FileInputList({ className, ...props }: Styled<typeof ListPrimitive>) {
  return (
    <ListPrimitive
      className={cn("flex w-full flex-col gap-0.5 empty:hidden", className)}
      {...props}
    />
  );
}

/** One file, drawn for each: its children are a function of the file. */
function FileInputItem({
  className,
  ...props
}: ComponentProps<typeof ItemPrimitive>) {
  return (
    <ItemPrimitive
      className={classed(
        `${fadedClass} flex min-h-control w-full min-w-0 items-center gap-2 rounded-md pl-2 font-field outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:shrink-0`,
        className
      )}
      {...props}
    />
  );
}

function FileInputItemRemove({
  children = <XIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof ItemRemovePrimitive>) {
  return (
    <ItemRemovePrimitive
      className={cn(fieldBoxButtonClass, "mr-px ml-auto", className)}
      {...props}
    >
      {children}
    </ItemRemovePrimitive>
  );
}

/** Opens the system's file picker from outside the parts, as from a menu's item. */
const createFileInputController = createController;

export {
  createFileInputController,
  FileInput,
  FileInputBox,
  FileInputDropzone,
  FileInputItem,
  FileInputItemRemove,
  FileInputList,
  FileInputTrigger,
};
