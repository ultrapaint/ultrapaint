import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  DISABLED,
  flag,
  list,
  naming,
  number,
  OPEN,
  type SystemComponentMeta,
  text,
} from "../catalogue-kit.ts";

/** What a bar or a search over actions lists: headings and separators among its items. */
const SECTIONS = { parts: ["heading", "separator"] } as const;
const COMMANDS = { ...SECTIONS, details: ["shortcut"] } as const;

export const MENUS: readonly SystemComponentMeta[] = [
  {
    boardWidth: 544,
    category: "Navigation",
    description:
      "A search over actions. An item `Pages:` starts a group, `-` is a separator, an item's `shortcut` shows its keys. With `dialog` it opens over the page from its trigger slot.",
    example: {
      items: [
        "Suggestions:",
        "Calendar",
        "Search files",
        "-",
        "Settings:",
        { label: "Profile", shortcut: "⌘P" },
        { label: "Billing", shortcut: "⌘B" },
      ],
      placeholder: "Search commands",
    },
    name: "Command",
    props: [
      list("items", COMMANDS),
      text("placeholder", "Search"),
      text("empty", "No results"),
      flag("dialog"),
      OPEN,
    ],
    slots: [
      { label: "Command", name: ROOT_SLOT },
      { holds: "nodes", label: "Trigger", layout: "row", name: "trigger" },
      { label: "Backdrop", name: "command-backdrop" },
      { label: "Dialog", name: "command-dialog" },
      { label: "Panel", name: "command" },
      { label: "Search", name: "command-input" },
      { label: "Search icon", name: "command-input-icon", optional: true },
      { label: "List", name: "command-list" },
      { label: "Group label", name: "command-group-label" },
      { label: "Item", name: "command-item" },
      { label: "Shortcut", name: "command-shortcut", optional: true },
      { label: "Separator", name: "command-separator" },
      { label: "Nothing found", name: "command-empty" },
    ],
    states: ["open", "highlighted", "focus"],
    templatedItems: true,
    variants: {},
  },
  {
    category: "Navigation",
    description:
      "A desktop application's bar of menus. An item `File:` starts a menu, `-` is a separator in it, an item's `shortcut` shows its keys. `open` shows the menu `value` names, or the first.",
    example: {
      items: [
        "File:",
        { label: "New", shortcut: "⌘N" },
        { label: "Open", shortcut: "⌘O" },
        "-",
        "Print",
        "Edit:",
        "Undo",
        "Redo",
        "View:",
        "Zoom in",
        "Zoom out",
      ],
    },
    name: "Menubar",
    openedStates: ["highlighted"],
    pointedByPart: true,
    props: [
      // What comes before the first menu is a word of the bar, which has no keys.
      list("items", { ...COMMANDS, detailsIn: "sections" }),
      naming(text("value"), "headings"),
      OPEN,
    ],
    slots: [
      { label: "Bar", name: ROOT_SLOT },
      { label: "Trigger", name: "menubar-trigger" },
      { label: "Popup", name: "menubar-popup" },
      { label: "Item", name: "menubar-item" },
      { label: "Shortcut", name: "menubar-shortcut", optional: true },
      { label: "Separator", name: "menubar-separator" },
    ],
    states: ["open", "highlighted", "hover", "focus"],
    templatedItems: true,
    variants: {},
  },
  {
    category: "Navigation",
    description:
      "A site's navigation. An item is a link to its `href`; `Products:` starts a panel of links, which `-` ends. `current` names the page it is on. `open` shows the panel `value` names, or the first.",
    example: {
      current: "Pricing",
      items: [
        "Products:",
        "Analytics",
        "Automation",
        "Reports",
        "-",
        "Pricing",
        "Docs",
      ],
    },
    name: "NavigationMenu",
    pointedByPart: true,
    props: [
      list("items", { ...SECTIONS, details: ["href"] }),
      naming(text("current")),
      naming(text("value"), "headings"),
      OPEN,
    ],
    slots: [
      { label: "Navigation", name: ROOT_SLOT },
      { label: "List", name: "navigation-menu-list" },
      { label: "Bar item", name: "navigation-menu-trigger" },
      { label: "Icon", name: "navigation-menu-icon", optional: true },
      { label: "Panel", name: "navigation-menu-popup" },
      { label: "Link", name: "navigation-menu-link" },
    ],
    states: ["open", "hover", "focus", "active"],
    templatedItems: true,
    variants: {},
  },
  {
    category: "Navigation",
    description:
      "A text field that suggests names or commands: typing `char` opens the list at the caret, and a picked item is written there.",
    example: {
      items: ["Ada", "Grace", "Linus"],
      label: "Comment",
      placeholder: "Type @ to mention someone",
    },
    name: "TriggerMenu",
    openedStates: ["highlighted"],
    props: [
      text("label"),
      text("placeholder"),
      text("value"),
      text("char", "@"),
      list("items"),
      text("empty", "No results"),
      number("rows", 3),
      flag("invalid"),
      DISABLED,
      OPEN,
    ],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label" },
      { label: "Box", name: "trigger-menu-input" },
      { label: "Popup", name: "trigger-menu-popup" },
      { label: "Item", name: "trigger-menu-item" },
      { label: "Nothing found", name: "trigger-menu-empty" },
    ],
    states: ["focus", "open", "highlighted", "disabled", "invalid"],
    templatedItems: true,
    variants: {},
  },
];
