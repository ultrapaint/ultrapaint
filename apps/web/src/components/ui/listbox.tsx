import { type ListboxPrimitive, listbox } from "@ui-sdk/core/listbox";
import {
  createListboxController as createController,
  ListboxGroupLabel as GroupLabelPrimitive,
  ListboxGroup as GroupPrimitive,
  ListboxItemIcon as ItemIconPrimitive,
  ListboxItemIndicator as ItemIndicatorPrimitive,
  ListboxItem as ItemPrimitive,
  ListboxItems as ItemsPrimitive,
  Listbox as RootPrimitive,
  ListboxSeparator as SeparatorPrimitive,
} from "@ui-sdk/react/listbox";
import { PartAttributesProvider } from "@ui-sdk/react/primitive";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  groupLabelClass,
  listSeparatorClass,
  rowClass,
  rowIconClass,
  rowIconGapClass,
} from "./looks.ts";
import { partsLook } from "./styled.ts";

const look = partsLook<ListboxPrimitive>(
  {
    group: "flex flex-col gap-0.5",
    "group-label": groupLabelClass,
    item: cn(
      rowClass,
      rowIconGapClass,
      "pr-7 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-highlighted:bg-transparent data-highlighted:text-foreground [[data-slot=listbox]:focus-visible_&]:data-highlighted:ring-2 [[data-slot=listbox]:focus-visible_&]:data-highlighted:ring-ring [[data-slot=listbox]:focus-visible_&]:data-highlighted:ring-inset"
    ),
    "item-icon": rowIconClass,
    "item-indicator":
      "pointer-events-none absolute right-2 flex items-center justify-center",
    root: "no-scrollbar flex w-full min-w-0 scroll-py-1 flex-col gap-0.5 overflow-y-auto overscroll-contain outline-none data-[orientation=horizontal]:flex-row data-[orientation=horizontal]:[&_[role=option]]:w-auto",
    separator: listSeparatorClass,
  },
  {
    item: (children) => (
      <>
        {children}
        <ItemIndicatorPrimitive>
          <CheckIcon aria-hidden />
        </ItemIndicatorPrimitive>
      </>
    ),
  }
);

/** A list to choose from that is always open: what is chosen has a tick. Named by `aria-label` or a field's label. */
const Listbox: typeof RootPrimitive = (props) => (
  <PartAttributesProvider attributes={look} primitive={listbox}>
    <RootPrimitive {...props} />
  </PartAttributesProvider>
);

const ListboxGroup = GroupPrimitive;
const ListboxGroupLabel = GroupLabelPrimitive;
const ListboxItem = ItemPrimitive;
const ListboxItemIcon = ItemIconPrimitive;
/** The tick, which every item ends with. */
const ListboxItemIndicator = ItemIndicatorPrimitive;
const ListboxItems = ItemsPrimitive;
const ListboxSeparator = SeparatorPrimitive;

/** Drives the list from outside it. */
const createListboxController = createController;

export {
  createListboxController,
  Listbox,
  ListboxGroup,
  ListboxGroupLabel,
  ListboxItem,
  ListboxItemIcon,
  ListboxItemIndicator,
  ListboxItems,
  ListboxSeparator,
};
