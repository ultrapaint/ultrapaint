const TABS = `import { TabsIndicator, TabsList, TabsPanel, Tabs as TabsPrimitive, TabsTab } from "@ui-sdk/react/tabs";
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/cn";
import { type Item, itemsOf } from "@/lib/items";

/** Tabs, one panel at a time: the children are the selected tab's panel, which \`onValueChange\` says. */
function Tabs({
  children,
  className,
  items = [],
  onValueChange,
  value,
}: {
  children?: ReactNode;
  className?: string;
  items?: readonly Item[] | string;
  onValueChange?: (value: string) => void;
  /** The tab it starts on; the first when not given. */
  value?: string;
}) {
  const labels = itemsOf(items).map((item) => item.label);
  const [selected, setSelected] = useState(value ?? labels[0]);
  return (
    <TabsPrimitive
      activation="manual"
      className={cn("flex flex-col gap-4", className)}
      onValueChange={(next) => {
        if (next !== null) {
          setSelected(next);
          onValueChange?.(next);
        }
      }}
      render={<div data-slot="root" />}
      value={selected}
    >
      <TabsList className="relative flex gap-1 border-b" data-slot="tabs-list">
        {labels.map((label) => (
          <TabsTab
            className="cursor-pointer px-3 py-2 font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:text-foreground data-selected:text-foreground"
            key={label}
            render={<button data-slot="tab" type="button" />}
            value={label}
          >
            {label}
          </TabsTab>
        ))}
        <TabsIndicator
          className="absolute bottom-[-1px] left-(--active-tab-left) h-0.5 w-(--active-tab-width) bg-primary transition-[left,width]"
          data-slot="tabs-indicator"
        />
      </TabsList>
      <TabsPanel className="flex flex-col gap-3" render={<div data-slot="tab-panel" />} value={selected}>
        {children}
      </TabsPanel>
    </TabsPrimitive>
  );
}

export { Tabs };
`;

/** The family's sources, by component. */
export const NAVIGATION_STARTERS: Readonly<Record<string, string>> = {
  Tabs: TABS,
};
