import { type CommandPrimitive, command } from "@ui-sdk/core/command";
import {
  createCommandController as createController,
  CommandEmpty as EmptyPrimitive,
  CommandGroupLabel as GroupLabelPrimitive,
  CommandGroup as GroupPrimitive,
  CommandInput as InputPrimitive,
  CommandItemIcon as ItemIconPrimitive,
  CommandItem as ItemPrimitive,
  CommandItems as ItemsPrimitive,
  CommandItemText as ItemTextPrimitive,
  CommandList as ListPrimitive,
  CommandPage as PagePrimitive,
  Command as RootPrimitive,
  CommandSeparator as SeparatorPrimitive,
  CommandShortcut as ShortcutPrimitive,
  CommandStatus as StatusPrimitive,
} from "@ui-sdk/react/command";
import { PartAttributesProvider } from "@ui-sdk/react/primitive";
import { SearchIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import {
  groupLabelClass,
  listNoteClass,
  listSeparatorClass,
  rowClass,
  rowIconClass,
  rowIconGapClass,
  rowTextClass,
} from "./looks.ts";
import { partsLook } from "./styled.ts";

const look = partsLook<CommandPrimitive>({
  empty: listNoteClass,
  "group-label": groupLabelClass,
  input:
    "h-full w-full min-w-0 flex-1 bg-transparent font-body outline-none placeholder:text-muted-foreground",
  item: cn(
    rowClass,
    rowIconGapClass,
    "data-pending:cursor-progress data-pending:text-muted-foreground"
  ),
  "item-icon": rowIconClass,
  "item-text": rowTextClass,
  list: "no-scrollbar max-h-80 scroll-py-1 overflow-y-auto overscroll-contain p-1 not-has-[[role=option]:not([hidden])]:py-0",
  root: "flex w-full min-w-0 flex-col overflow-hidden text-foreground",
  separator: listSeparatorClass,
  shortcut:
    "ml-auto shrink-0 pl-4 font-body-small text-muted-foreground in-data-highlighted:text-accent-foreground",
  status: listNoteClass,
});

/** A search over a list of actions, always open. It has no surface: a dialog or a popover gives it. */
const Command = (props: ComponentProps<typeof RootPrimitive>) => (
  <PartAttributesProvider attributes={look} primitive={command}>
    <RootPrimitive {...props} />
  </PartAttributesProvider>
);

/** The search, in a band of its own over the list. */
const CommandInput = (props: ComponentProps<typeof InputPrimitive>) => (
  <div className="flex h-10 shrink-0 items-center gap-2 border-border border-b px-3">
    <SearchIcon
      aria-hidden
      className="size-3.5 shrink-0 text-muted-foreground"
    />
    <InputPrimitive {...props} />
  </div>
);

const CommandEmpty = EmptyPrimitive;
const CommandGroup = GroupPrimitive;
const CommandGroupLabel = GroupLabelPrimitive;
const CommandItem = ItemPrimitive;
const CommandItemIcon = ItemIconPrimitive;
const CommandItems = ItemsPrimitive;
const CommandItemText = ItemTextPrimitive;
const CommandList = ListPrimitive;
const CommandPage = PagePrimitive;
const CommandSeparator = SeparatorPrimitive;
const CommandShortcut = ShortcutPrimitive;
const CommandStatus = StatusPrimitive;

/** Drives the search from outside it. */
const createCommandController = createController;

export {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandItems,
  CommandItemText,
  CommandList,
  CommandPage,
  CommandSeparator,
  CommandShortcut,
  CommandStatus,
  createCommandController,
};
