import { CROSS_ICON, POPUP, SEPARATOR, SHORTCUT } from "./kit.ts";

/** A dialog's surface: centred on a wide screen, a sheet at the bottom of a narrow one. */
const CENTRED =
  "fixed inset-auto top-1/2 left-1/2 flex max-h-[calc(100%-3rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-auto rounded-lg border bg-background p-6 text-foreground shadow-lg outline-none transition-[opacity,scale] duration-200 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:border-b-0";
/** An alert dialog's answer, the size of a Button. */
const ANSWER =
  "inline-flex h-9 items-center justify-center whitespace-nowrap rounded-md border px-4 font-medium text-sm leading-none outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const ALERT_DIALOG = `import {
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialog as AlertDialogPrimitive,
  AlertDialogTitle,
  AlertDialogTrigger as AlertDialogTriggerPrimitive,
} from "@ui-sdk/react/alert-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { overlayContainer } from "@/lib/overlay";
import { part, split } from "@/lib/parts";

/** What opens the alert dialog. */
const AlertDialogTrigger = part("AlertDialogTrigger");

/** The action's button, by what the action does. */
const alertDialogVariants = cva(
  "${ANSWER} border-transparent",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
      },
    },
  }
);

/**
 * A question the page waits on before something that cannot be undone: only Cancel, the action or
 * Escape closes it. A promise \`onAction\` returns keeps it open until it settles.
 */
function AlertDialog({
  action = "Continue",
  cancel = "Cancel",
  children,
  description,
  onAction,
  open,
  title,
  variant = "default",
}: VariantProps<typeof alertDialogVariants> & {
  action?: string;
  cancel?: string;
  children?: React.ReactNode;
  description?: string;
  onAction?: () => void | Promise<void>;
  open?: boolean;
  title?: string;
}) {
  const [content, trigger] = split(children, AlertDialogTrigger);
  return (
    <AlertDialogPrimitive container={overlayContainer()} defaultOpen={open}>
      {trigger.length > 0 ? (
        <AlertDialogTriggerPrimitive className="inline-flex items-center gap-2" render={<span data-slot="trigger" />}>
          {trigger}
        </AlertDialogTriggerPrimitive>
      ) : null}
      <AlertDialogBackdrop
        className="fixed inset-0 bg-black/50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
        data-slot="alert-dialog-backdrop"
      />
      <AlertDialogContent
        className="${CENTRED} w-[min(28rem,100%-2rem)]"
        render={<div data-slot="alert-dialog" />}
      >
        {title || description ? (
          <div className="flex flex-col gap-2" data-slot="alert-dialog-header">
            {title ? (
              <AlertDialogTitle className="font-semibold text-lg leading-snug" data-slot="alert-dialog-title">
                {title}
              </AlertDialogTitle>
            ) : null}
            {description ? (
              <AlertDialogDescription className="text-muted-foreground text-sm" data-slot="alert-dialog-description">
                {description}
              </AlertDialogDescription>
            ) : null}
          </div>
        ) : null}
        {content.length > 0 ? (
          <div className="flex flex-col gap-3" data-slot="alert-dialog-content">
            {content}
          </div>
        ) : null}
        <div className="flex justify-end gap-2 max-sm:flex-col-reverse" data-slot="alert-dialog-footer">
          {cancel ? (
            <AlertDialogClose
              className="${ANSWER} border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground"
              render={<button data-slot="alert-dialog-cancel" type="button" />}
            >
              {cancel}
            </AlertDialogClose>
          ) : null}
          <AlertDialogClose
            action={onAction}
            className={alertDialogVariants({ variant })}
            render={<button data-slot="alert-dialog-action" type="button" />}
            value="confirm"
          >
            {action}
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialogPrimitive>
  );
}

export { AlertDialog, AlertDialogTrigger, alertDialogVariants };
`;

const DRAWER = `import {
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  Drawer as DrawerPrimitive,
  DrawerTitle,
  DrawerTrigger as DrawerTriggerPrimitive,
} from "@ui-sdk/react/drawer";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { overlayContainer } from "@/lib/overlay";
import { part, split } from "@/lib/parts";

/** What opens the drawer. */
const DrawerTrigger = part("DrawerTrigger");
/** What goes in the drawer's header in place of its title and description. */
const DrawerHeader = part("DrawerHeader");
/** The drawer's actions. */
const DrawerFooter = part("DrawerFooter");

const drawerVariants = cva(
  "relative flex flex-none flex-col gap-4 overflow-auto bg-background p-6 text-foreground shadow-lg outline-none",
  {
    defaultVariants: {
      side: "bottom",
    },
    variants: {
      side: {
        bottom: "max-h-[calc(100%-3rem)] w-full rounded-t-lg border-t",
        left: "h-full w-[min(24rem,100%-3rem)] rounded-r-lg border-r",
        right: "h-full w-[min(24rem,100%-3rem)] rounded-l-lg border-l",
        top: "max-h-[calc(100%-3rem)] w-full rounded-b-lg border-b",
      },
    },
  }
);

/**
 * A panel that slides over the page from one side and is dragged back to close: a header with a
 * title and a description, content (the children), and a footer.
 */
function Drawer({
  children,
  description,
  open,
  side = "bottom",
  title,
}: {
  children?: React.ReactNode;
  description?: string;
  open?: boolean;
  side?: NonNullable<VariantProps<typeof drawerVariants>["side"]>;
  title?: string;
}) {
  const [content, trigger, header, footer] = split(children, DrawerTrigger, DrawerHeader, DrawerFooter);
  return (
    <DrawerPrimitive container={overlayContainer()} defaultOpen={open} side={side}>
      {trigger.length > 0 ? (
        <DrawerTriggerPrimitive className="inline-flex items-center gap-2" render={<span data-slot="trigger" />}>
          {trigger}
        </DrawerTriggerPrimitive>
      ) : null}
      <DrawerBackdrop className="fixed inset-0 bg-black/50" data-slot="drawer-backdrop" />
      <DrawerContent className={drawerVariants({ side })} render={<div data-slot="drawer" />}>
        {side === "bottom" || side === "top" ? (
          <DrawerHandle
            aria-label="Drag to close"
            className={\`h-1 w-10 flex-none cursor-grab -mt-3 self-center rounded-full bg-border \${side === "top" ? "relative top-3 order-1" : ""}\`}
            data-slot="drawer-handle"
          />
        ) : null}
        {header.length > 0 || title || description ? (
          <div className="flex flex-col gap-2 pr-6" data-slot="drawer-header">
            {header.length > 0 ? (
              header
            ) : (
              <>
                {title ? (
                  <DrawerTitle className="font-semibold text-lg leading-snug" data-slot="drawer-title">
                    {title}
                  </DrawerTitle>
                ) : null}
                {description ? (
                  <DrawerDescription className="text-muted-foreground text-sm" data-slot="drawer-description">
                    {description}
                  </DrawerDescription>
                ) : null}
              </>
            )}
          </div>
        ) : null}
        {content.length > 0 ? (
          <div className="flex flex-auto flex-col gap-3" data-slot="drawer-content">
            {content}
          </div>
        ) : null}
        {footer.length > 0 ? (
          <div className="flex justify-end gap-2" data-slot="drawer-footer">
            {footer}
          </div>
        ) : null}
        <DrawerClose
          aria-label="Close"
          className="absolute top-4 right-4 grid size-7 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          data-slot="drawer-close"
        >
          ${CROSS_ICON}
        </DrawerClose>
      </DrawerContent>
    </DrawerPrimitive>
  );
}

export { Drawer, DrawerFooter, DrawerHeader, DrawerTrigger, drawerVariants };
`;

const HOVER_CARD = `import {
  HoverCardContent,
  HoverCard as HoverCardPrimitive,
  HoverCardTrigger as HoverCardTriggerPrimitive,
} from "@ui-sdk/react/hover-card";
import type * as React from "react";
import { overlayContainer } from "@/lib/overlay";
import { part, split } from "@/lib/parts";

/** The words or the picture of the link a card is of. */
const HoverCardTrigger = part("HoverCardTrigger");

/**
 * A preview of where a link goes, shown while the pointer or the focus rests on it: a
 * HoverCardTrigger among the children is what the link to \`href\` says, the rest are the card.
 */
function HoverCard({
  children,
  href,
  open,
  side = "bottom",
}: {
  children?: React.ReactNode;
  href?: string;
  open?: boolean;
  side?: "bottom" | "top" | "left" | "right";
}) {
  const [content, trigger] = split(children, HoverCardTrigger);
  return (
    <HoverCardPrimitive container={overlayContainer()} defaultOpen={open}>
      <HoverCardTriggerPrimitive
        className="inline-flex w-fit items-center gap-2"
        href={href}
        render={<a data-slot="trigger" />}
        role="link"
        tabIndex={0}
      >
        {trigger}
      </HoverCardTriggerPrimitive>
      <HoverCardContent
        align="center"
        className="${POPUP} w-80 p-4"
        render={<div data-slot="hover-card" />}
        side={side}
        sideOffset={8}
      >
        <div className="flex flex-col gap-2" data-slot="hover-card-content">
          {content}
        </div>
      </HoverCardContent>
    </HoverCardPrimitive>
  );
}

export { HoverCard, HoverCardTrigger };
`;

const MENU = `import {
  MenuContent,
  MenuItem,
  Menu as MenuPrimitive,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import type * as React from "react";
import { everyItemOf, type Item, isSeparator } from "@/lib/items";
import { overlayContainer } from "@/lib/overlay";

/** A menu of actions, opened by its trigger: the children. An item \`-\` is a separator, an item's \`shortcut\` shows its keys. */
function Menu({
  align = "start",
  children,
  items = [],
  onSelect,
  open,
}: {
  align?: "start" | "center" | "end";
  children?: React.ReactNode;
  items?: readonly Item[] | string;
  onSelect?: (item: string) => void;
  open?: boolean;
}) {
  return (
    <MenuPrimitive container={overlayContainer()} defaultOpen={open}>
      <MenuTrigger className="inline-flex items-center gap-2" render={<span data-slot="root" />}>
        {children}
      </MenuTrigger>
      <MenuContent
        align={align}
        className="${POPUP} max-h-(--available-height) w-max min-w-40 max-w-(--available-width) overflow-auto p-1"
        render={<div data-slot="menu-popup" />}
        sideOffset={6}
      >
        {everyItemOf(items).map((item, at) =>
          isSeparator(item) ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: separators have no other name.
            <MenuSeparator className="${SEPARATOR}" data-slot="menu-separator" key={at} />
          ) : (
            <MenuItem
              className="flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
              data-slot="menu-item"
              // biome-ignore lint/suspicious/noArrayIndexKey: two items may have the same label.
              key={at}
              onSelect={() => {
                onSelect?.(item.label);
              }}
            >
              {item.label}
              {item.shortcut ? (
                <kbd className="${SHORTCUT}" data-slot="menu-shortcut">
                  {item.shortcut}
                </kbd>
              ) : null}
            </MenuItem>
          )
        )}
      </MenuContent>
    </MenuPrimitive>
  );
}

export { Menu };
`;

const POPOVER = `import {
  PopoverContent,
  Popover as PopoverPrimitive,
  PopoverTitle,
  PopoverTrigger as PopoverTriggerPrimitive,
} from "@ui-sdk/react/popover";
import type * as React from "react";
import { overlayContainer } from "@/lib/overlay";
import { part, split } from "@/lib/parts";

/** What opens a popover. */
const PopoverTrigger = part("PopoverTrigger");

/**
 * A panel that opens next to its trigger without blocking the page: a PopoverTrigger among the
 * children opens it, the rest are its content.
 */
function Popover({
  children,
  open,
  side = "bottom",
  title,
}: {
  children?: React.ReactNode;
  open?: boolean;
  side?: "bottom" | "top" | "left" | "right";
  title?: string;
}) {
  const [content, trigger] = split(children, PopoverTrigger);
  return (
    <PopoverPrimitive container={overlayContainer()} defaultOpen={open} modal={false}>
      <PopoverTriggerPrimitive className="inline-flex items-center gap-2" render={<span data-slot="trigger" />}>
        {trigger}
      </PopoverTriggerPrimitive>
      <PopoverContent
        align="center"
        className="${POPUP} w-72 p-4"
        render={<div data-slot="popover" />}
        side={side}
        sideOffset={8}
      >
        {title ? (
          <PopoverTitle className="mb-2 font-semibold text-[0.9375rem] leading-snug" data-slot="popover-title">
            {title}
          </PopoverTitle>
        ) : null}
        <div className="flex flex-col gap-2" data-slot="popover-content">
          {content}
        </div>
      </PopoverContent>
    </PopoverPrimitive>
  );
}

export { Popover, PopoverTrigger };
`;

const TOOLTIP = `import { TooltipContent, Tooltip as TooltipPrimitive, TooltipTrigger } from "@ui-sdk/react/tooltip";
import type * as React from "react";
import { overlayContainer } from "@/lib/overlay";

/** A hint that shows when its trigger, the children, is hovered or focused, and names them as a group. */
function Tooltip({
  children,
  content,
  open,
  side = "top",
}: {
  children?: React.ReactNode;
  content?: string;
  open?: boolean;
  side?: "top" | "bottom" | "left" | "right";
}) {
  return (
    <TooltipPrimitive container={overlayContainer()} defaultOpen={open} delay={300} type="label">
      <TooltipTrigger className="inline-flex items-center gap-2" render={<span data-slot="root" role="group" />}>
        {children}
      </TooltipTrigger>
      <TooltipContent
        align="center"
        className="inset-auto w-max max-w-64 origin-(--transform-origin) rounded-sm bg-primary px-2.5 py-1.5 text-primary-foreground text-xs leading-snug transition-[opacity,scale] duration-100 data-ending-style:scale-95 data-starting-style:scale-95 data-ending-style:opacity-0 data-starting-style:opacity-0"
        render={<div data-slot="tooltip" />}
        side={side}
        sideOffset={8}
      >
        {content}
      </TooltipContent>
    </TooltipPrimitive>
  );
}

export { Tooltip };
`;

const DIALOG = `import {
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  Dialog as DialogPrimitive,
  DialogTitle,
  DialogTrigger as DialogTriggerPrimitive,
} from "@ui-sdk/react/dialog";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { overlayContainer } from "@/lib/overlay";
import { part, split } from "@/lib/parts";

/** What opens the dialog. */
const DialogTrigger = part("DialogTrigger");
/** What goes in the dialog's header in place of its title and description. */
const DialogHeader = part("DialogHeader");
/** The dialog's actions. */
const DialogFooter = part("DialogFooter");

const dialogVariants = cva(
  "${CENTRED}",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "w-[min(42rem,100%-2rem)]",
        md: "w-[min(32rem,100%-2rem)]",
        sm: "w-[min(24rem,100%-2rem)]",
      },
    },
  }
);

/**
 * A dialog over the page, which blocks it: a header with a title and a description, content (the
 * children), and a footer. Centred on a wide screen, a sheet at the bottom of a narrow one.
 */
function Dialog({
  children,
  description,
  open,
  size = "md",
  title,
}: VariantProps<typeof dialogVariants> & {
  children?: React.ReactNode;
  description?: string;
  open?: boolean;
  title?: string;
}) {
  const [content, trigger, header, footer] = split(children, DialogTrigger, DialogHeader, DialogFooter);
  return (
    <DialogPrimitive container={overlayContainer()} defaultOpen={open}>
      {trigger.length > 0 ? (
        <DialogTriggerPrimitive className="inline-flex items-center gap-2" render={<span data-slot="trigger" />}>
          {trigger}
        </DialogTriggerPrimitive>
      ) : null}
      <DialogBackdrop
        className="fixed inset-0 bg-black/50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
        data-slot="dialog-backdrop"
      />
      <DialogContent className={dialogVariants({ size })} render={<div data-slot="dialog" />}>
        {header.length > 0 || title || description ? (
          <div className="flex flex-col gap-2 pr-6" data-slot="dialog-header">
            {header.length > 0 ? (
              header
            ) : (
              <>
                {title ? (
                  <DialogTitle className="font-semibold text-lg leading-snug" data-slot="dialog-title">
                    {title}
                  </DialogTitle>
                ) : null}
                {description ? (
                  <DialogDescription className="text-muted-foreground text-sm" data-slot="dialog-description">
                    {description}
                  </DialogDescription>
                ) : null}
              </>
            )}
          </div>
        ) : null}
        {content.length > 0 ? (
          <div className="flex flex-col gap-3" data-slot="dialog-content">
            {content}
          </div>
        ) : null}
        {footer.length > 0 ? (
          <div className="flex justify-end gap-2 max-sm:flex-col-reverse" data-slot="dialog-footer">
            {footer}
          </div>
        ) : null}
        <DialogClose
          aria-label="Close"
          className="absolute top-4 right-4 grid size-7 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          data-slot="dialog-close"
        >
          <svg aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </DialogClose>
      </DialogContent>
    </DialogPrimitive>
  );
}

export { Dialog, DialogFooter, DialogHeader, DialogTrigger, dialogVariants };
`;

const TOAST = `import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/cn";

const toastVariants = cva(
  "flex flex-col gap-1 rounded-lg border px-4 py-3.5 text-sm shadow-lg",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "bg-popover text-popover-foreground",
        destructive: "border-transparent bg-destructive text-destructive-foreground",
      },
    },
  }
);

/**
 * A notification in the screen's corner: a title, a description and its actions, the children.
 * Shown while \`open\`; an application usually shows it from a toaster of its own.
 */
function Toast({
  children,
  className,
  description,
  open = false,
  title,
  variant = "default",
}: VariantProps<typeof toastVariants> & {
  children?: React.ReactNode;
  className?: string;
  description?: string;
  open?: boolean;
  title?: string;
}) {
  if (!open) {
    return null;
  }
  return (
    <div className="fixed right-4 bottom-4 z-50 w-88 max-w-[calc(100%-2rem)] max-sm:right-3 max-sm:left-3 max-sm:w-auto max-sm:max-w-none">
      <div className={cn(toastVariants({ className, variant }))} data-slot="root" role="status">
        <div className="font-semibold" data-slot="toast-title">
          {title}
        </div>
        {description ? (
          <div className="opacity-85" data-slot="toast-description">
            {description}
          </div>
        ) : null}
        {children ? (
          <div className="mt-2 flex gap-2" data-slot="toast-action">
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export { Toast, toastVariants };
`;

/** The family's sources, by component. */
export const OVERLAYS_STARTERS: Readonly<Record<string, string>> = {
  AlertDialog: ALERT_DIALOG,
  Dialog: DIALOG,
  Drawer: DRAWER,
  HoverCard: HOVER_CARD,
  Menu: MENU,
  Popover: POPOVER,
  Toast: TOAST,
  Tooltip: TOOLTIP,
};
