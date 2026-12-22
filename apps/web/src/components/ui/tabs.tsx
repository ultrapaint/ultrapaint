"use client";

import {
  TabsList as ListPrimitive,
  TabsPanel as PanelPrimitive,
  TabsTab as TabPrimitive,
  Tabs as TabsPrimitive,
} from "@ui-sdk/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/** The arrow keys move along the tabs; Enter or Space opens one, as `activation` says. */
function Tabs({
  activation = "manual",
  className,
  orientation = "horizontal",
  ...props
}: Styled<typeof TabsPrimitive>) {
  return (
    <TabsPrimitive
      activation={activation}
      className={cn(
        "group/tabs flex gap-2 data-horizontal:flex-col",
        className
      )}
      orientation={orientation}
      {...props}
    />
  );
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-0.5 text-muted-foreground data-[variant=line]:rounded-none group-data-horizontal/tabs:h-control group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "bg-muted",
        line: "gap-1 bg-transparent",
      },
    },
  }
);

function TabsList({
  className,
  variant = "default",
  ...props
}: Styled<typeof ListPrimitive> & VariantProps<typeof tabsListVariants>) {
  return (
    <ListPrimitive
      className={cn(tabsListVariants({ variant }), className)}
      data-variant={variant}
      {...props}
    />
  );
}

function TabsTab({ className, ...props }: Styled<typeof TabPrimitive>) {
  return (
    <TabPrimitive
      className={cn(
        "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-2 py-0.5 font-control text-muted-foreground outline-none transition-[color,background-color,border-color,box-shadow,opacity] hover:text-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 aria-disabled:pointer-events-none aria-disabled:opacity-50 group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start group-data-vertical/tabs:py-[calc(--spacing(1.25))] [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        "group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-selected:bg-transparent dark:group-data-[variant=line]/tabs-list:data-selected:border-transparent dark:group-data-[variant=line]/tabs-list:data-selected:bg-transparent",
        "data-selected:bg-background data-selected:text-foreground dark:data-selected:bg-foreground/13",
        "after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-horizontal/tabs:after:bottom-[-7px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-selected:after:opacity-100",
        className
      )}
      {...props}
    />
  );
}

function TabsPanel({ className, ...props }: Styled<typeof PanelPrimitive>) {
  return (
    <PanelPrimitive
      className={cn("flex-1 font-body outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsPanel, TabsTab, tabsListVariants };
