import {
  CHEVRON_ICON,
  FIELD_BOX,
  LIST_ITEM,
  POINTING_LABEL,
  POPUP,
  SEARCH_ICON,
  SEPARATOR,
} from "./kit.ts";

/** The keys at the end of a command or of a menu's item. */
const SHORTCUT = "ms-auto ps-6 font-sans text-muted-foreground text-xs";
/** What a list says when nothing in it matches; ui-sdk draws it, empty, while something does. */
const NOTHING = "text-muted-foreground text-sm empty:hidden";
/** A button or a link of a site's bar. */
const BAR_LINK =
  "inline-flex h-9 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-3 font-medium text-foreground text-sm leading-tight outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring data-open:bg-accent data-open:text-accent-foreground data-active:bg-muted";

const COMMAND = `import {
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  Command as CommandPrimitive,
  CommandSeparator,
} from "@ui-sdk/react/command";
import {
  DialogBackdrop,
  DialogContent,
  Dialog as DialogPrimitive,
  DialogTrigger as DialogTriggerPrimitive,
} from "@ui-sdk/react/dialog";
import type * as React from "react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { type Item, isSeparator, sectionsOf } from "@/lib/items";
import { overlayContainer } from "@/lib/overlay";
import { part, split } from "@/lib/parts";

/** What opens the commands when they are a dialog. */
const CommandTrigger = part("CommandTrigger");

/** The search and the commands. */
function CommandPanel({
  empty,
  items,
  onSelect,
  placeholder,
}: {
  empty: string;
  items: readonly Item[] | string;
  onSelect: (item: string) => void;
  placeholder: string;
}) {
  return (
    <CommandPrimitive
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground text-sm outline-none"
      render={<div data-slot="command" />}
    >
      <div className="relative flex-none">
        <span
          className="pointer-events-none absolute inset-y-0 start-3.5 flex items-center text-muted-foreground"
          data-slot="command-input-icon"
        >
          ${SEARCH_ICON}
        </span>
        <CommandInput
          aria-label={placeholder || "Search"}
          className="h-11 w-full min-w-0 border-b bg-transparent ps-10 pe-3.5 outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring"
          data-slot="command-input"
          placeholder={placeholder}
        />
      </div>
      <CommandList aria-label={placeholder || "Search"} className="max-h-80 overflow-auto p-1 outline-none" data-slot="command-list">
        {sectionsOf(items).map((section, at) => {
          const drawn = section.items.map((item, i) =>
            isSeparator(item) ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: separators have no other name.
              <CommandSeparator className="${SEPARATOR}" data-slot="command-separator" key={i} />
            ) : (
              <CommandItem
                className="${LIST_ITEM} pl-2"
                data-slot="command-item"
                // biome-ignore lint/suspicious/noArrayIndexKey: two commands may have the same label.
                key={i}
                label={item.label}
                onSelect={() => {
                  onSelect(item.label);
                }}
                value={\`\${at}.\${i}\`}
              >
                {item.label}
                {item.shortcut ? (
                  <kbd className="${SHORTCUT}" data-slot="command-shortcut">
                    {item.shortcut}
                  </kbd>
                ) : null}
              </CommandItem>
            )
          );
          return section.label ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: two groups may have the same heading.
            <CommandGroup key={at}>
              <CommandGroupLabel
                className="px-2 py-1.5 font-medium text-muted-foreground text-xs"
                data-slot="command-group-label"
              >
                {section.label}
              </CommandGroupLabel>
              {drawn}
            </CommandGroup>
          ) : (
            drawn
          );
        })}
      </CommandList>
      <CommandEmpty className="${NOTHING} px-3 py-6" data-slot="command-empty">
        {empty}
      </CommandEmpty>
    </CommandPrimitive>
  );
}

/**
 * A search over actions, on the page or, with \`dialog\`, over it: a CommandTrigger among the
 * children opens it there, and a command closes it as it runs. An item \`Pages:\` starts a
 * group, \`-\` is a separator.
 */
function Command({
  children,
  className,
  dialog = false,
  empty = "No results",
  items = [],
  onSelect,
  open = false,
  placeholder = "Search",
}: {
  children?: React.ReactNode;
  className?: string;
  dialog?: boolean;
  empty?: string;
  items?: readonly Item[] | string;
  onSelect?: (item: string) => void;
  open?: boolean;
  placeholder?: string;
}) {
  const [shown, setShown] = useState(open);
  const [, trigger] = split(children, CommandTrigger);
  const panel = (
    <CommandPanel
      empty={empty}
      items={items}
      onSelect={(item) => {
        setShown(false);
        onSelect?.(item);
      }}
      placeholder={placeholder}
    />
  );
  if (!dialog) {
    return (
      <div className={className} data-slot="root">
        {panel}
      </div>
    );
  }
  return (
    <DialogPrimitive container={overlayContainer()} onOpenChange={(next) => setShown(next)} open={shown}>
      {trigger.length > 0 ? (
        <DialogTriggerPrimitive className="inline-flex items-center gap-2" render={<span data-slot="trigger" />}>
          {trigger}
        </DialogTriggerPrimitive>
      ) : null}
      <DialogBackdrop
        className="fixed inset-0 size-full bg-black/50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
        render={<div data-slot="command-backdrop" />}
      />
      <DialogContent
        aria-label={placeholder || "Search"}
        className={cn(
          "fixed inset-auto top-[12%] left-1/2 flex max-h-[calc(88%-1rem)] w-[min(32rem,100%-2rem)] -translate-x-1/2 flex-col overflow-hidden rounded-lg shadow-lg outline-none transition-[opacity,scale] duration-200 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
          className
        )}
        render={<div data-slot="command-dialog" />}
      >
        {panel}
      </DialogContent>
    </DialogPrimitive>
  );
}

export { Command, CommandTrigger };
`;

const MENUBAR = `import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import { Menubar as MenubarPrimitive } from "@ui-sdk/react/menubar";
import { cn } from "@/lib/cn";
import { type Item, isSeparator, sectionsOf } from "@/lib/items";
import { overlayContainer } from "@/lib/overlay";

/**
 * A desktop application's bar of menus. An item \`File:\` starts a menu, \`-\` is a separator in it.
 * \`open\` shows the menu \`value\` names, or the first, when the page loads.
 */
function Menubar({
  className,
  items = [],
  onSelect,
  open = false,
  value,
}: {
  className?: string;
  items?: readonly Item[] | string;
  onSelect?: (item: string, menu: string) => void;
  open?: boolean;
  value?: string;
}) {
  // An item before any heading is a menu with nothing in it yet.
  const menus = sectionsOf(items).flatMap((section) =>
    section.label
      ? [section]
      : section.items.filter((item) => !isSeparator(item)).map(({ label }) => ({ items: [], label }))
  );
  const named = menus.findIndex((menu) => menu.label === value && menu.items.length > 0);
  const first = named >= 0 ? named : menus.findIndex((menu) => menu.items.length > 0);
  return (
    <MenubarPrimitive
      className={cn(
        "flex w-fit max-w-full items-center gap-0.5 rounded-md border bg-popover p-1 text-popover-foreground",
        className
      )}
      render={<div data-slot="root" />}
    >
      {menus.map((menu, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two menus may have the same label.
        <Menu container={overlayContainer()} defaultOpen={open && at === first} key={at}>
          <MenuTrigger
            className="inline-flex cursor-default select-none items-center whitespace-nowrap rounded-sm px-2.5 py-1 font-medium text-sm leading-tight outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring data-open:bg-accent data-open:text-accent-foreground"
            render={<button data-slot="menubar-trigger" type="button" />}
          >
            {menu.label}
          </MenuTrigger>
          {menu.items.length > 0 ? (
            <MenuContent
              align="start"
              className="${POPUP} max-h-(--available-height) w-max min-w-40 max-w-(--available-width) overflow-auto p-1"
              render={<div data-slot="menubar-popup" />}
              sideOffset={6}
            >
              {menu.items.map((item, i) =>
                isSeparator(item) ? (
                  <MenuSeparator
                    className="${SEPARATOR}"
                    // biome-ignore lint/suspicious/noArrayIndexKey: separators have no other name.
                    key={i}
                    render={<div data-slot="menubar-separator" />}
                  />
                ) : (
                  <MenuItem
                    className="${LIST_ITEM} pl-2"
                    // biome-ignore lint/suspicious/noArrayIndexKey: two items may have the same label.
                    key={i}
                    label={item.label}
                    onSelect={() => {
                      onSelect?.(item.label, menu.label);
                    }}
                    render={<div data-slot="menubar-item" />}
                  >
                    {item.label}
                    {item.shortcut ? (
                      <kbd className="${SHORTCUT}" data-slot="menubar-shortcut">
                        {item.shortcut}
                      </kbd>
                    ) : null}
                  </MenuItem>
                )
              )}
            </MenuContent>
          ) : null}
        </Menu>
      ))}
    </MenubarPrimitive>
  );
}

export { Menubar };
`;

const NAVIGATION_MENU = `import {
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenu as NavigationMenuPrimitive,
  NavigationMenuTrigger,
} from "@ui-sdk/react/navigation-menu";
import { cn } from "@/lib/cn";
import { type Item, isSeparator, itemsOf, sectionsOf } from "@/lib/items";
import { overlayContainer } from "@/lib/overlay";

type Link = ReturnType<typeof itemsOf>[number];

/** The bar's entries: a section's links up to a separator are its panel, what follows are the bar's own. */
const entriesOf = (items: readonly Item[] | string) =>
  sectionsOf(items).flatMap(({ items: links, label }): { item: Link; links: Link[] }[] => {
    const at = links.findIndex(isSeparator);
    const end = at < 0 ? links.length : at;
    const own = (label ? links.slice(end) : links).filter((item) => !isSeparator(item));
    return [
      ...(label ? [{ item: { label }, links: links.slice(0, end) }] : []),
      ...own.map((item) => ({ item, links: [] })),
    ];
  });

/**
 * A site's navigation. An item is a link to its \`href\`; \`Products:\` starts a panel of links,
 * which \`-\` ends. \`current\` names the page it is on. \`open\` shows the panel \`value\` names,
 * or the first, when the page loads.
 */
function NavigationMenu({
  "aria-label": ariaLabel = "Main",
  className,
  current,
  items = [],
  open = false,
  value,
}: {
  "aria-label"?: string;
  className?: string;
  current?: string;
  items?: readonly Item[] | string;
  open?: boolean;
  value?: string;
}) {
  const entries = entriesOf(items);
  const named = entries.findIndex((entry) => entry.item.label === value && entry.links.length > 0);
  const first = named >= 0 ? named : entries.findIndex((entry) => entry.links.length > 0);
  const active = (label: string) => (label === current ? "" : undefined);
  return (
    <NavigationMenuPrimitive
      aria-label={ariaLabel}
      className={className}
      container={overlayContainer()}
      defaultValue={open && first >= 0 ? String(first) : null}
      render={<nav data-slot="root" />}
    >
      <NavigationMenuList className="flex flex-wrap items-center gap-1" data-slot="navigation-menu-list">
        {entries.map(({ item, links }, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two entries may have the same label.
          <NavigationMenuItem key={at} value={String(at)}>
            {links.length > 0 ? (
              <>
                <NavigationMenuTrigger
                  className="group ${BAR_LINK}"
                  render={
                    <button
                      data-active={links.some((link) => link.label === current) ? "" : undefined}
                      data-slot="navigation-menu-trigger"
                      type="button"
                    />
                  }
                >
                  {item.label}
                  <span
                    className="flex text-muted-foreground transition-[rotate] duration-200 group-data-open:rotate-180"
                    data-slot="navigation-menu-icon"
                  >
                    ${CHEVRON_ICON}
                  </span>
                </NavigationMenuTrigger>
                <NavigationMenuContent
                  align="start"
                  className="${POPUP} w-56 p-1"
                  render={<div data-slot="navigation-menu-popup" />}
                  sideOffset={6}
                >
                  {links.map((link, i) => (
                    <NavigationMenuLink
                      className="block rounded-sm px-3 py-2 outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring data-active:bg-muted"
                      current={link.label === current}
                      href={link.href}
                      // biome-ignore lint/suspicious/noArrayIndexKey: two links may have the same label.
                      key={i}
                      render={<a data-active={active(link.label)} data-slot="navigation-menu-link" />}
                    >
                      {link.label}
                    </NavigationMenuLink>
                  ))}
                </NavigationMenuContent>
              </>
            ) : (
              <NavigationMenuLink
                className="${BAR_LINK}"
                current={item.label === current}
                href={item.href}
                render={<a data-active={active(item.label)} data-slot="navigation-menu-trigger" />}
              >
                {item.label}
              </NavigationMenuLink>
            )}
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenuPrimitive>
  );
}

export { NavigationMenu };
`;

const TRIGGER_MENU = `import {
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuList,
  TriggerMenu as TriggerMenuPrimitive,
} from "@ui-sdk/react/trigger-menu";
import type * as React from "react";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { type Item, itemsOf } from "@/lib/items";
import { overlayContainer } from "@/lib/overlay";

/**
 * A text field that suggests names or commands: typing \`char\` opens the list at the caret, and a
 * picked item is written there.
 */
function TriggerMenu({
  "aria-label": ariaLabel,
  char = "@",
  className,
  empty = "No results",
  invalid,
  items = [],
  label,
  onValueChange,
  open: _open,
  placeholder,
  rows = 3,
  value,
  ...props
}: Omit<React.ComponentProps<"textarea">, "defaultValue" | "onChange" | "value"> & {
  char?: string;
  empty?: string;
  invalid?: boolean;
  items?: readonly Item[] | string;
  label?: string;
  onValueChange?: (value: string) => void;
  /** How a design shows its list; here typing \`char\` opens it. */
  open?: boolean;
  /** What it starts with. */
  value?: string;
}) {
  const { id, labelId, labelledBy } = useInField(label);
  return (
    <TriggerMenuPrimitive container={overlayContainer()} triggers={[{ char: char || "@" }]}>
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
        ${POINTING_LABEL}
        <TriggerMenuInput
          aria-invalid={invalid || undefined}
          aria-label={ariaLabel ?? (labelledBy ? undefined : placeholder || "Message")}
          aria-labelledby={labelledBy}
          className="${FIELD_BOX} min-h-16 resize-y py-2"
          data-slot="trigger-menu-input"
          defaultValue={value}
          id={id}
          onChange={(event) => onValueChange?.(event.currentTarget.value)}
          placeholder={placeholder}
          rows={rows}
          {...props}
        />
      </div>
      <TriggerMenuContent
        align="start"
        className="${POPUP} max-h-(--available-height) w-max min-w-40 max-w-(--available-width) overflow-auto p-1"
        render={<div data-slot="trigger-menu-popup" />}
        sideOffset={6}
      >
        <TriggerMenuList>
          {itemsOf(items).map((item) => (
            <TriggerMenuItem
              className="${LIST_ITEM} pl-2"
              data-slot="trigger-menu-item"
              key={item.label}
              label={item.label}
              value={item.label}
            >
              {item.label}
            </TriggerMenuItem>
          ))}
        </TriggerMenuList>
        <TriggerMenuEmpty className="${NOTHING} px-2 py-1.5" data-slot="trigger-menu-empty">
          {empty}
        </TriggerMenuEmpty>
      </TriggerMenuContent>
    </TriggerMenuPrimitive>
  );
}

export { TriggerMenu };
`;

/** The family's sources, by component. */
export const MENUS_STARTERS: Readonly<Record<string, string>> = {
  Command: COMMAND,
  Menubar: MENUBAR,
  NavigationMenu: NAVIGATION_MENU,
  TriggerMenu: TRIGGER_MENU,
};
