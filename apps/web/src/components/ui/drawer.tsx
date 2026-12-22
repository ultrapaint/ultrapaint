import {
  DrawerBackdrop as BackdropPrimitive,
  DrawerClose as ClosePrimitive,
  DrawerContent as ContentPrimitive,
  DrawerDescription as DescriptionPrimitive,
  DrawerHandle as HandlePrimitive,
  DrawerOutlet as OutletPrimitive,
  Drawer as RootPrimitive,
  DrawerShortcut as ShortcutPrimitive,
  DrawerTitle as TitlePrimitive,
  DrawerTrigger as TriggerPrimitive,
} from "@ui-sdk/react/drawer";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { overlayContainer } from "./overlay-container.ts";
import type { Styled } from "./styled.ts";

const DrawerTrigger = TriggerPrimitive;
const DrawerClose = ClosePrimitive;
const DrawerOutlet = OutletPrimitive;

/** A sheet from an edge of the window, dragged or pressed away. */
function Drawer(props: ComponentProps<typeof RootPrimitive>) {
  return <RootPrimitive container={overlayContainer()} {...props} />;
}

/** How dark it is follows the sheet, so its opacity is the drawer's to set. */
function DrawerBackdrop({
  className,
  ...props
}: Styled<typeof BackdropPrimitive>) {
  return (
    <BackdropPrimitive
      className={cn("fixed inset-0 bg-black/30 dark:bg-black/60", className)}
      {...props}
    />
  );
}

/** The sheet over its backdrop. Past its edge it goes on, so a hard drag shows no gap. */
function DrawerContent({
  children,
  className,
  ...props
}: Styled<typeof ContentPrimitive>) {
  return (
    <>
      <DrawerBackdrop />
      <ContentPrimitive
        className={cn(
          "relative flex flex-col gap-4 bg-popover p-5 font-body text-popover-foreground shadow-overlay outline-none ring-1 ring-border after:absolute after:bg-popover after:content-[''] data-[side=left]:h-full data-[side=right]:h-full data-[side=bottom]:max-h-[85dvh] data-[side=top]:max-h-[85dvh] data-[side=bottom]:w-full data-[side=left]:w-80 data-[side=right]:w-80 data-[side=top]:w-full data-[side=left]:max-w-[85vw] data-[side=right]:max-w-[85vw] data-[side=bottom]:rounded-t-2xl data-[side=left]:rounded-r-2xl data-[side=top]:rounded-b-2xl data-[side=right]:rounded-l-2xl data-[side=bottom]:after:inset-x-0 data-[side=top]:after:inset-x-0 data-[side=left]:after:inset-y-0 data-[side=right]:after:inset-y-0 data-[side=bottom]:after:top-full data-[side=left]:after:right-full data-[side=top]:after:bottom-full data-[side=right]:after:left-full data-[side=bottom]:after:h-48 data-[side=top]:after:h-48 data-[side=left]:after:w-48 data-[side=right]:after:w-48",
          className
        )}
        {...props}
      >
        {children}
      </ContentPrimitive>
    </>
  );
}

/** The grip at the sheet's edge: dragged, or pressed to its next height. */
function DrawerHandle({
  children = <span className="h-1 w-9 rounded-full bg-foreground/50" />,
  className,
  ...props
}: Styled<typeof HandlePrimitive>) {
  return (
    <HandlePrimitive
      aria-label="Resize"
      className={cn(
        "-my-3 flex h-6 w-16 shrink-0 cursor-grab items-center justify-center self-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing",
        className
      )}
      {...props}
    >
      {children}
    </HandlePrimitive>
  );
}

function DrawerHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-1", className)}
      data-slot="drawer-header"
      {...props}
    />
  );
}

function DrawerFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("mt-auto flex justify-end gap-2", className)}
      data-slot="drawer-footer"
      {...props}
    />
  );
}

function DrawerTitle({ className, ...props }: Styled<typeof TitlePrimitive>) {
  return (
    <TitlePrimitive
      className={cn("font-heading-small", className)}
      {...props}
    />
  );
}

function DrawerDescription({
  className,
  ...props
}: Styled<typeof DescriptionPrimitive>) {
  return (
    <DescriptionPrimitive
      className={cn("font-body text-muted-foreground", className)}
      {...props}
    />
  );
}

/** The keys that open it, in its trigger. */
function DrawerShortcut({
  className,
  ...props
}: Styled<typeof ShortcutPrimitive>) {
  return (
    <ShortcutPrimitive
      className={cn("font-body-small text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHandle,
  DrawerHeader,
  DrawerOutlet,
  DrawerShortcut,
  DrawerTitle,
  DrawerTrigger,
};
