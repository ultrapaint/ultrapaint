/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@ui-sdk/react/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { Menubar } from "@ui-sdk/react/menubar";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@ui-sdk/react/navigation-menu";
import {
  createTriggerMenuController,
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuList,
} from "@ui-sdk/react/trigger-menu";
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useMemo,
  useState,
} from "react";
import {
  characterIn,
  useBarOfMenus,
  useComponentFrame,
  useOverlay,
  usePlacement,
} from "../../frame.ts";
import {
  anchoredProps,
  bool,
  Chevron,
  has,
  InFrame,
  isSeparator,
  type ListItem,
  type ListSection,
  linkTo,
  named,
  num,
  optionsOf,
  overPageProps,
  overPageTrigger,
  rootOf,
  Search,
  type SystemComponentProps,
  type SystemComponentViews,
  sectionsOf,
  specMarksOf,
  str,
  useDisabled,
  useFieldLabel,
  useInvalid,
} from "../views-kit.tsx";

/** What an item says: the look's template or its label, and the keys it is said to have. */
const itemBody = (
  item: ListItem,
  { drawItem }: SystemComponentProps,
  shortcutSlot?: string
) => (
  <>
    <div>{drawItem ? drawItem(item) : item.label}</div>
    {shortcutSlot && item.shortcut ? (
      <kbd data-slot={shortcutSlot}>{item.shortcut}</kbd>
    ) : null}
  </>
);

/** Its search and its commands, on the page or in a dialog; `onRun` is told that one ran. */
function CommandPanel({
  onRun,
  props,
}: {
  readonly onRun?: (() => void) | undefined;
  readonly props: SystemComponentProps;
}) {
  const { interactive } = useComponentFrame();
  const placeholder = str(props.placeholder, "Search");
  const drawn = ({ items }: ListSection, at: number): ReactNode[] =>
    items.map((item, i) => {
      const key = `${at}.${i}`;
      return isSeparator(item) ? (
        <CommandSeparator key={key} />
      ) : (
        <CommandItem key={key} label={item.label} value={key}>
          {itemBody(item, props, "command-shortcut")}
        </CommandItem>
      );
    });
  return (
    <Command
      // Designed, every command the design gives it is there.
      {...(interactive ? {} : { filter: false as const })}
      onAction={onRun}
    >
      <div data-system="command-search">
        <span data-slot="command-input-icon">
          <Search />
        </span>
        <CommandInput
          aria-label={placeholder || "Search"}
          placeholder={placeholder}
        />
      </div>
      <CommandList aria-label={placeholder || "Search"}>
        {sectionsOf(props.items).map((section, at) =>
          section.label ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: two groups may have the same heading
            <CommandGroup key={at}>
              <CommandGroupLabel>{section.label}</CommandGroupLabel>
              {drawn(section, at)}
            </CommandGroup>
          ) : (
            drawn(section, at)
          )
        )}
      </CommandList>
      <CommandEmpty>{str(props.empty, "No results")}</CommandEmpty>
    </Command>
  );
}

/** One over the page: a dialog named as its search is, that a command closes as it runs. */
function CommandDialog(props: SystemComponentProps) {
  const { interactive, ...overlay } = useOverlay(props.open);
  const { open } = overlay;
  const trigger = props.slots?.trigger;
  const { onOpenChange } = overlay;
  const onRun = useCallback(
    () =>
      onOpenChange(false, { cancel: () => undefined, reason: "imperative" }),
    [onOpenChange]
  );
  return (
    <Dialog {...overlay} modal={interactive ? "trap-focus" : false}>
      {has(trigger) && (
        <DialogTrigger render={overPageTrigger(props, open)}>
          {trigger}
        </DialogTrigger>
      )}
      <InFrame>
        <DialogBackdrop
          {...specMarksOf(props)}
          render={named("command-backdrop")}
        />
        <DialogContent
          {...overPageProps(props, "command-dialog", { interactive, open })}
          aria-label={str(props.placeholder, "Search") || "Search"}
        >
          <CommandPanel onRun={onRun} props={props} />
        </DialogContent>
      </InFrame>
    </Dialog>
  );
}

function SystemCommand(props: SystemComponentProps) {
  return bool(props.dialog) ? (
    <CommandDialog {...props} />
  ) : (
    <div {...rootOf(props, "command")}>
      <CommandPanel props={props} />
    </div>
  );
}

/** Under what opens it, from its start. */
const BESIDE = { align: "start", offset: 6, side: "bottom" } as const;

/**
 * Which menu of a bar a design shows, by its place in the bar: the one `value` names, else the
 * first of those that have something to show.
 */
const shownIn = (
  { open, value }: SystemComponentProps,
  menus: readonly (readonly [label: string, shows: boolean])[]
): string | null => {
  if (!bool(open)) {
    return null;
  }
  const asked = menus.findIndex(([label]) => label === str(value));
  const at = asked >= 0 ? asked : menus.findIndex(([, shows]) => shows);
  return at < 0 ? null : String(at);
};

/** Its menus: a section each, and an item before any heading one that has nothing in it yet. */
const menusOf = (value: unknown): ListSection[] =>
  sectionsOf(value).flatMap((section) =>
    section.label
      ? [section]
      : section.items
          .filter((item) => !isSeparator(item))
          .map(({ label }) => ({ items: [], label }))
  );

function BarMenu({
  bar,
  menu,
  props,
  value,
}: {
  readonly bar: ReturnType<typeof useBarOfMenus>;
  readonly menu: ListSection;
  readonly props: SystemComponentProps;
  readonly value: string;
}) {
  const { hears, interactive, onOpenChangeOf, opened } = bar;
  const { content, popup, trigger } = usePlacement(BESIDE);
  return (
    <Menu
      hears={hears}
      onOpenChange={onOpenChangeOf(value)}
      open={opened === value}
    >
      <MenuTrigger ref={trigger} render={named("menubar-trigger", "button")}>
        {menu.label}
      </MenuTrigger>
      {menu.items.length > 0 && (
        <InFrame>
          <MenuContent
            {...anchoredProps(props)}
            {...content}
            data-system-popup=""
            finalFocus={interactive ? undefined : "none"}
            ref={popup}
            render={named("menubar-popup")}
          >
            {menu.items.map((item, i) =>
              isSeparator(item) ? (
                <MenuSeparator
                  // biome-ignore lint/suspicious/noArrayIndexKey: two items may have the same label
                  key={i}
                  render={named("menubar-separator")}
                />
              ) : (
                <MenuItem
                  // biome-ignore lint/suspicious/noArrayIndexKey: two items may have the same label
                  key={i}
                  label={item.label}
                  render={named("menubar-item")}
                >
                  {itemBody(item, props, "menubar-shortcut")}
                </MenuItem>
              )
            )}
          </MenuContent>
        </InFrame>
      )}
    </Menu>
  );
}

/** The bar says a menu of it is open on itself, where a look's `open` would find every trigger. */
const Bar = ({
  "data-open": _,
  ...bar
}: ComponentProps<"div"> & { readonly "data-open"?: string }) => (
  <div {...bar} />
);

function SystemMenubar(props: SystemComponentProps) {
  const menus = menusOf(props.items);
  const bar = useBarOfMenus(
    shownIn(
      props,
      menus.map(({ items, label }) => [label, items.length > 0])
    )
  );
  return (
    <Menubar
      modal={bar.interactive ? "pointer" : false}
      render={<Bar {...rootOf(props, "menubar")} />}
    >
      {menus.map((menu, at) => (
        <BarMenu
          bar={bar}
          // biome-ignore lint/suspicious/noArrayIndexKey: two menus may have the same label
          key={at}
          menu={menu}
          props={props}
          value={String(at)}
        />
      ))}
    </Menubar>
  );
}

/** An entry of a site's bar: a link, or a panel of links under its heading. */
interface BarEntry {
  readonly item: ListItem;
  readonly links: readonly ListItem[];
}
/** Its bar: a section's links up to a separator are its panel, and what follows are the bar's own. */
const barEntriesOf = (value: unknown): BarEntry[] =>
  sectionsOf(value).flatMap(({ items, label }) => {
    const end = items.findIndex(isSeparator);
    const links = label && end >= 0 ? items.slice(0, end) : items;
    const after = label && end >= 0 ? items.slice(end) : [];
    const own = (label ? after : items).filter((item) => !isSeparator(item));
    return [
      ...(label ? [{ item: { label }, links }] : []),
      ...own.map((item) => ({ item, links: [] })),
    ];
  });

/** The link to the page it is on, in the state a look draws a selected one in. */
const currentMark = (current: boolean) => ({
  "data-active": current ? "" : undefined,
});

function BarPanel({
  entry,
  props,
}: {
  readonly entry: BarEntry;
  readonly props: SystemComponentProps;
}) {
  const { content, popup, trigger } = usePlacement(BESIDE);
  const current = str(props.current);
  return (
    <>
      <NavigationMenuTrigger
        ref={trigger}
        render={
          <button
            {...currentMark(
              current !== "" && entry.links.some((l) => l.label === current)
            )}
            data-slot="navigation-menu-trigger"
            type="button"
          />
        }
      >
        {entry.item.label}
        <span data-slot="navigation-menu-icon">
          <Chevron />
        </span>
      </NavigationMenuTrigger>
      <InFrame>
        <NavigationMenuContent
          {...anchoredProps(props)}
          {...content}
          data-system-popup=""
          ref={popup}
          render={named("navigation-menu-popup")}
        >
          {entry.links.map((link, i) => (
            <NavigationMenuLink
              current={link.label === current}
              // biome-ignore lint/suspicious/noArrayIndexKey: two links may have the same label
              key={i}
              render={
                <a
                  {...linkTo(str(link.href))}
                  {...currentMark(link.label === current)}
                  data-slot="navigation-menu-link"
                />
              }
            >
              {props.drawItem ? props.drawItem(link) : link.label}
            </NavigationMenuLink>
          ))}
        </NavigationMenuContent>
      </InFrame>
    </>
  );
}

function SystemNavigationMenu(props: SystemComponentProps) {
  const entries = barEntriesOf(props.items);
  const { hears, onValueChange, opened } = useBarOfMenus(
    shownIn(
      props,
      entries.map(({ item, links }) => [item.label, links.length > 0])
    )
  );
  const current = str(props.current);
  return (
    <NavigationMenu
      aria-label="Main"
      hears={hears}
      onValueChange={onValueChange}
      render={<nav {...rootOf(props, "navigation-menu")} />}
      value={opened}
    >
      <NavigationMenuList>
        {entries.map((entry, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two entries may have the same label
          <NavigationMenuItem key={at} value={String(at)}>
            {entry.links.length > 0 ? (
              <BarPanel entry={entry} props={props} />
            ) : (
              <NavigationMenuLink
                current={entry.item.label === current}
                render={
                  <a
                    {...linkTo(str(entry.item.href))}
                    {...currentMark(entry.item.label === current)}
                    data-slot="navigation-menu-trigger"
                  />
                }
              >
                {entry.item.label}
              </NavigationMenuLink>
            )}
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
}

function SystemTriggerMenu(props: SystemComponentProps) {
  const { drawItem } = props;
  const { interactive, open, ...overlay } = useOverlay(props.open);
  const [controller] = useState(createTriggerMenuController);
  const [field, setField] = useState<HTMLTextAreaElement | null>(null);
  const char = str(props.char) || "@";
  // The list is beside the character that opened it: running, where one was typed; designed, the last one.
  const anchor = useMemo(
    () => ({
      getBoundingClientRect: () =>
        characterIn(
          field,
          controller.getMatch()?.start ??
            Math.max(0, field?.value.lastIndexOf(char) ?? 0)
        ),
    }),
    [char, controller, field]
  );
  const { content, popup } = usePlacement({ ...BESIDE, anchor });
  const placeholder = str(props.placeholder);
  const { describedBy, id, nameProps, pointing } = useFieldLabel(
    props,
    placeholder || "Message"
  );
  const disabled = useDisabled(props);
  const invalid = useInvalid(props);
  const value = str(props.value);
  return (
    <TriggerMenu
      {...overlay}
      controller={controller}
      // ui-sdk draws its list when it opens, never one that is open from the start: it opens once its field is there.
      open={open && field !== null}
      triggers={[{ char }]}
    >
      <div {...rootOf(props, "field")}>
        {pointing}
        <TriggerMenuInput
          {...nameProps}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          defaultValue={value}
          disabled={disabled}
          key={`${interactive}:${value}`}
          placeholder={placeholder}
          ref={setField}
          render={<textarea id={id} />}
          rows={num(props.rows, 3)}
        />
      </div>
      <InFrame>
        <TriggerMenuContent
          {...anchoredProps(props)}
          {...content}
          anchor={anchor}
          data-system-popup=""
          ref={popup}
          render={named("trigger-menu-popup")}
        >
          <TriggerMenuList>
            {optionsOf(props.items).map((option) => (
              <TriggerMenuItem
                key={option.label}
                label={option.label}
                value={option.label}
              >
                <div>{drawItem ? drawItem(option) : option.label}</div>
              </TriggerMenuItem>
            ))}
          </TriggerMenuList>
          <TriggerMenuEmpty>{str(props.empty, "No results")}</TriggerMenuEmpty>
        </TriggerMenuContent>
      </InFrame>
    </TriggerMenu>
  );
}

/** The family's views, by the name an instance gives. */
export const MENUS_VIEWS: SystemComponentViews = {
  Command: SystemCommand,
  Menubar: SystemMenubar,
  NavigationMenu: SystemNavigationMenu,
  TriggerMenu: SystemTriggerMenu,
};
