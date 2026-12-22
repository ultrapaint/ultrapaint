import {
  ToastAction as ActionPrimitive,
  ToastClose as ClosePrimitive,
  createToaster,
  ToastDescription as DescriptionPrimitive,
  Toast as RootPrimitive,
  ToastTitle as TitlePrimitive,
  type ToastRegionProps,
} from "@ui-sdk/react/toast";
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  type LucideIcon,
  OctagonXIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/**
 * Says a thing that happened, from anywhere: `toast("Copied")`, `toast.success(…)`. It shows
 * where the page's `OverlayHost` draws it (`overlays.tsx`).
 */
const toast = createToaster({ duration: 4000 });

/** A toast as `toast()` was told it, its type and id settled. */
type ToastData = Parameters<NonNullable<ToastRegionProps["children"]>>[0];

/** What a toast carries for its own drawing: an icon in place of its type's. */
interface ToastExtras {
  readonly icon?: ReactNode;
}

const ICONS: Partial<Record<string, LucideIcon>> = {
  error: OctagonXIcon,
  info: InfoIcon,
  loading: Loader2Icon,
  success: CircleCheckIcon,
  warning: TriangleAlertIcon,
};

const iconOf = (item: ToastData): ReactNode => {
  const own = (item.data as ToastExtras | undefined)?.icon;
  if (own) {
    return own;
  }
  const Icon = ICONS[item.type];
  return Icon ? (
    <Icon className={cn("size-4", item.type === "loading" && "animate-spin")} />
  ) : null;
};

/**
 * One toast of the stack: the newest in front, two more peeking out behind it, and all of them
 * laid out one above another while the pointer or the keyboard is on them.
 */
function Toast({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(
        "group/toast wrap-anywhere absolute inset-x-0 bottom-0 z-[calc(100-var(--toast-index))] flex h-(--toast-height) touch-none items-center gap-1.5 rounded-lg border bg-popover p-4 font-body text-popover-foreground shadow-overlay outline-none",
        "[--toast-y:calc(var(--toast-index)*-14px)] data-expanded:[--toast-y:calc((var(--toast-offset)+var(--toast-index)*14px)*-1)]",
        "translate-x-(--toast-swipe-x,0px) translate-y-[calc(var(--toast-y)+var(--toast-swipe-y,0px))] scale-[calc(1-var(--toast-index)*0.05)] data-expanded:scale-100",
        "transition-[translate,scale,opacity,height] duration-400 ease-[ease] data-swiping:transition-none motion-reduce:transition-opacity",
        // Behind the front one, in a stack at rest, only an edge shows.
        "not-data-front:not-data-expanded:h-(--toast-front-height) not-data-front:not-data-expanded:*:opacity-0 *:transition-opacity *:duration-400",
        "data-ending-style:opacity-0 data-starting-style:opacity-0 data-starting-style:[--toast-y:100%]",
        "data-ending-style:data-expanded:[--toast-y:calc(100%-var(--toast-offset)-var(--toast-index)*14px)] data-ending-style:data-front:[--toast-y:100%] data-ending-style:not-data-front:not-data-expanded:[--toast-y:40%]",
        "data-[swipe-direction=right]:translate-x-full data-[swipe-direction=down]:translate-y-full data-swipe-direction:duration-200",
        className
      )}
      {...props}
    />
  );
}

function ToastTitle({ className, ...props }: Styled<typeof TitlePrimitive>) {
  return (
    <TitlePrimitive className={cn("font-body-medium", className)} {...props} />
  );
}

function ToastDescription({
  className,
  ...props
}: Styled<typeof DescriptionPrimitive>) {
  return (
    <DescriptionPrimitive
      className={cn(
        "whitespace-pre-wrap font-body-small text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

function ToastAction({ className, ...props }: Styled<typeof ActionPrimitive>) {
  return (
    <ActionPrimitive
      className={cn(
        "ml-auto flex h-control-sm shrink-0 cursor-pointer items-center rounded-sm bg-popover-foreground px-2 font-body-small-medium text-popover outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
      {...props}
    />
  );
}

function ToastClose({ className, ...props }: Styled<typeof ClosePrimitive>) {
  return (
    <ClosePrimitive
      aria-label="Close toast"
      className={cn(
        "absolute top-0 left-0 flex size-5 -translate-x-[35%] -translate-y-[35%] cursor-pointer items-center justify-center rounded-full border bg-popover text-popover-foreground outline-none transition-colors duration-200 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
      {...props}
    >
      <XIcon className="size-3" />
    </ClosePrimitive>
  );
}

/** A toast as the editor draws it, from what `toast()` was told. */
const ToastItem = ({ item }: { item: ToastData }) => {
  const icon = iconOf(item);
  return (
    <Toast>
      <ToastClose />
      {icon ? (
        <span
          aria-hidden
          className="relative mr-1 -ml-[3px] flex size-4 shrink-0 items-center justify-start *:-ml-px *:shrink-0"
        >
          {icon}
        </span>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <ToastTitle />
        <ToastDescription />
      </div>
      <ToastAction />
    </Toast>
  );
};

export { type ToastExtras, ToastItem, toast };
