import {
  NavigationMenuContent as ContentPrimitive,
  NavigationMenuIndicator as IndicatorPrimitive,
  NavigationMenuItem as ItemPrimitive,
  NavigationMenuLinkIcon as LinkIconPrimitive,
  NavigationMenuLink as LinkPrimitive,
  NavigationMenuList as ListPrimitive,
  NavigationMenu as RootPrimitive,
  NavigationMenuTrigger as TriggerPrimitive,
  NavigationMenuViewport as ViewportPrimitive,
} from "@ui-sdk/react/navigation-menu";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { buttonVariants } from "./button.tsx";
import { popupClass } from "./looks.ts";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import { classed, type Styled } from "./styled.ts";

/** Links, and groups of them that open under their names. Named by `aria-label`. */
const NavigationMenu: typeof RootPrimitive = ({ className, ...props }) => (
  <RootPrimitive
    className={classed("relative w-fit max-w-full", className)}
    container={overlayContainer()}
    {...props}
  />
);

function NavigationMenuList({
  className,
  ...props
}: Styled<typeof ListPrimitive>) {
  return (
    <ListPrimitive
      className={cn(
        "relative flex gap-0.5 data-[orientation=vertical]:flex-col data-[orientation=horizontal]:items-center",
        className
      )}
      {...props}
    />
  );
}

const NavigationMenuItem = ItemPrimitive;

function NavigationMenuTrigger({
  children,
  className,
  ...props
}: Styled<typeof TriggerPrimitive>) {
  return (
    <TriggerPrimitive
      className={cn(
        buttonVariants({ variant: "ghost" }),
        "group/navigation-menu-trigger cursor-pointer border-0 px-[11px] text-muted-foreground focus-visible:ring-2 focus-visible:ring-inset data-open:bg-accent data-open:text-foreground",
        className
      )}
      {...props}
    >
      {children}
      <ChevronDownIcon
        aria-hidden
        className="size-3.5 transition-transform duration-150 group-data-open/navigation-menu-trigger:rotate-180 motion-reduce:transition-none"
      />
    </TriggerPrimitive>
  );
}

/** What a name opens. In a `NavigationMenuViewport` it takes the viewport's surface; alone it has its own. */
function NavigationMenuContent({
  className,
  sideOffset = 4,
  ...props
}: Styled<typeof ContentPrimitive>) {
  return (
    <ContentPrimitive
      className={cn(
        popupClass,
        "in-data-[slot=navigation-menu-viewport]:absolute in-data-[slot=navigation-menu-viewport]:start-0 in-data-[slot=navigation-menu-viewport]:top-0 w-64 in-data-[slot=navigation-menu-viewport]:animate-none p-1 in-data-[slot=navigation-menu-viewport]:shadow-none in-data-[slot=navigation-menu-viewport]:ring-0",
        className
      )}
      collisionPadding={WINDOW_EDGE}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

/** A link in a panel is a row of it, a title over what it adds; beside the names it looks as they do. */
function NavigationMenuLink({
  className,
  ...props
}: Styled<typeof LinkPrimitive>) {
  return (
    <LinkPrimitive
      className={cn(
        "flex min-h-row cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 font-field outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-current:bg-accent data-current:text-foreground [[data-slot=navigation-menu-list]>li>&]:min-h-control [[data-slot=navigation-menu-list]>li>&]:px-[11px] [[data-slot=navigation-menu-list]>li>&]:font-control [[data-slot=navigation-menu-list]>li>&]:not-data-current:not-hover:text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

function NavigationMenuLinkIcon({
  className,
  ...props
}: Styled<typeof LinkIconPrimitive>) {
  return (
    <LinkIconPrimitive
      className={cn(
        "flex shrink-0 text-muted-foreground data-mirror:rtl:-scale-x-100 [&_svg]:size-3.5",
        className
      )}
      {...props}
    />
  );
}

/** One panel for every name, sized to what is open in it. */
function NavigationMenuViewport({
  align = "start",
  className,
  sideOffset = 4,
  ...props
}: Styled<typeof ViewportPrimitive>) {
  return (
    <ViewportPrimitive
      align={align}
      className={cn(
        popupClass,
        "h-(--viewport-height) w-(--viewport-width) overflow-hidden",
        className
      )}
      collisionPadding={WINDOW_EDGE}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

/** The line under the open name, or under the current page's; in a list that goes down, before it. */
function NavigationMenuIndicator({
  className,
  ...props
}: Styled<typeof IndicatorPrimitive>) {
  return (
    <IndicatorPrimitive
      className={cn(
        "pointer-events-none absolute rounded-full bg-primary opacity-0 data-[orientation=vertical]:top-(--active-item-top) data-[orientation=horizontal]:bottom-0 data-[orientation=horizontal]:left-(--active-item-left) data-[orientation=vertical]:left-0 data-[orientation=horizontal]:h-0.5 data-[orientation=vertical]:h-(--active-item-height) data-[orientation=horizontal]:w-(--active-item-width) data-[orientation=vertical]:w-0.5 data-visible:opacity-100",
        className
      )}
      {...props}
    />
  );
}

export {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuIndicator,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuLinkIcon,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
};
