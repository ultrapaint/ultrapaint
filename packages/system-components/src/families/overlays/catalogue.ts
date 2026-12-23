import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  list,
  OPEN,
  SIZES,
  type SystemComponentMeta,
  text,
} from "../catalogue-kit.ts";

const ALERT_VARIANTS = ["default", "destructive"] as const;
/** The sides a drawer slides in from. */
const EDGES = ["bottom", "right", "left", "top"] as const;

export const OVERLAYS: readonly SystemComponentMeta[] = [
  {
    boardWidth: 480,
    category: "Overlays",
    description:
      "A question the page waits on before something that cannot be undone: only Cancel, the action or Escape closes it. The children are its content.",
    example: {
      action: "Delete",
      description: "This cannot be undone.",
      open: true,
      title: "Delete this project?",
      variant: "destructive",
    },
    name: "AlertDialog",
    props: [
      text("title"),
      text("description"),
      text("cancel", "Cancel"),
      text("action", "Continue"),
      choice("variant", ALERT_VARIANTS),
      OPEN,
    ],
    slots: [
      { holds: "nodes", label: "Trigger", layout: "row", name: "trigger" },
      { label: "Backdrop", name: "alert-dialog-backdrop" },
      { label: "Dialog", name: "alert-dialog" },
      { label: "Header", name: "alert-dialog-header" },
      { label: "Title", name: "alert-dialog-title" },
      {
        label: "Description",
        name: "alert-dialog-description",
        optional: true,
      },
      {
        holds: "default",
        label: "Content",
        layout: "column",
        name: "alert-dialog-content",
      },
      { label: "Footer", name: "alert-dialog-footer" },
      { label: "Cancel", name: "alert-dialog-cancel" },
      { label: "Action", name: "alert-dialog-action" },
    ],
    states: ["open", "hover"],
    variants: { variant: ALERT_VARIANTS },
  },
  {
    boardWidth: 480,
    category: "Overlays",
    description:
      "A panel that slides over the page from one side and is dragged back to close: a header with a title and a description, content (the children) and a footer.",
    example: { description: "Refine the list.", open: true, title: "Filters" },
    name: "Drawer",
    props: [text("title"), text("description"), choice("side", EDGES), OPEN],
    slots: [
      { holds: "nodes", label: "Trigger", layout: "row", name: "trigger" },
      { label: "Backdrop", name: "drawer-backdrop" },
      { label: "Drawer", name: "drawer" },
      { label: "Handle", name: "drawer-handle", optional: true },
      {
        holds: "nodes",
        label: "Header",
        layout: "column",
        name: "drawer-header",
      },
      { label: "Title", name: "drawer-title" },
      { label: "Description", name: "drawer-description", optional: true },
      {
        holds: "default",
        label: "Content",
        layout: "column",
        name: "drawer-content",
      },
      { holds: "nodes", label: "Footer", layout: "row", name: "drawer-footer" },
      { label: "Close", name: "drawer-close", optional: true },
    ],
    states: ["open", "hover"],
    variants: { side: EDGES },
  },
  {
    category: "Overlays",
    description:
      "A preview of where a link goes, shown while the pointer or the focus rests on it: the trigger slot holds what the link to `href` says, the children are the card.",
    example: {},
    name: "HoverCard",
    props: [
      text("href"),
      choice("side", ["bottom", "top", "left", "right"]),
      OPEN,
    ],
    slots: [
      { holds: "nodes", label: "Trigger", layout: "row", name: "trigger" },
      { label: "Popup", name: "hover-card" },
      {
        holds: "default",
        label: "Content",
        layout: "column",
        name: "hover-card-content",
      },
    ],
    states: ["open"],
    variants: {},
  },
  {
    category: "Overlays",
    description:
      "A menu of actions, opened by its trigger: the children. An item `-` is a separator, an item's `shortcut` shows its keys.",
    example: {
      items: [
        "Profile",
        { label: "Settings", shortcut: "⌘," },
        "-",
        "Sign out",
      ],
    },
    name: "Menu",
    props: [
      list("items", { details: ["shortcut"], parts: ["separator"] }),
      choice("align", ["start", "center", "end"]),
      OPEN,
    ],
    slots: [
      { holds: "default", label: "Trigger", layout: "row", name: ROOT_SLOT },
      { label: "Popup", name: "menu-popup" },
      { label: "Item", name: "menu-item" },
      { label: "Shortcut", name: "menu-shortcut", optional: true },
      { label: "Separator", name: "menu-separator" },
    ],
    states: ["open", "highlighted"],
    templatedItems: true,
    text: "Open menu",
    variants: {},
  },
  {
    category: "Overlays",
    description:
      "A panel that opens next to its trigger without blocking the page: the trigger slot opens it, the children are its content.",
    example: { title: "Filters" },
    name: "Popover",
    props: [
      text("title"),
      choice("side", ["bottom", "top", "left", "right"]),
      OPEN,
    ],
    slots: [
      { holds: "nodes", label: "Trigger", layout: "row", name: "trigger" },
      { label: "Popup", name: "popover" },
      { label: "Title", name: "popover-title", optional: true },
      {
        holds: "default",
        label: "Content",
        layout: "column",
        name: "popover-content",
      },
    ],
    states: ["open"],
    variants: {},
  },
  {
    category: "Overlays",
    description:
      "A hint that shows when its trigger, the children, is hovered or focused.",
    example: { content: "A helpful hint" },
    name: "Tooltip",
    props: [
      text("content", "A helpful hint"),
      choice("side", ["top", "bottom", "left", "right"]),
      OPEN,
    ],
    slots: [
      { holds: "default", label: "Trigger", layout: "row", name: ROOT_SLOT },
      { label: "Popup", name: "tooltip" },
    ],
    states: ["open"],
    text: "Hover me",
    variants: {},
  },
  {
    boardWidth: 704,
    category: "Overlays",
    description:
      "A dialog over the page, which blocks it: a header with a title and a description, content (the children) and a footer. Centred on a wide page, a sheet at the bottom of a narrow one.",
    example: {
      description: "This cannot be undone.",
      open: true,
      title: "Are you sure?",
    },
    name: "Dialog",
    props: [text("title"), text("description"), choice("size", SIZES), OPEN],
    slots: [
      { holds: "nodes", label: "Trigger", layout: "row", name: "trigger" },
      { label: "Backdrop", name: "dialog-backdrop" },
      { label: "Dialog", name: "dialog" },
      {
        holds: "nodes",
        label: "Header",
        layout: "column",
        name: "dialog-header",
      },
      { label: "Title", name: "dialog-title" },
      { label: "Description", name: "dialog-description", optional: true },
      {
        holds: "default",
        label: "Content",
        layout: "column",
        name: "dialog-content",
      },
      { holds: "nodes", label: "Footer", layout: "row", name: "dialog-footer" },
      { label: "Close", name: "dialog-close", optional: true },
    ],
    states: ["open", "hover"],
    variants: { size: SIZES },
  },
  {
    boardWidth: 384,
    category: "Overlays",
    description:
      "A notification in the page's corner: a title, a description and an action slot.",
    example: { open: true, title: "Changes saved" },
    name: "Toast",
    props: [
      text("title"),
      text("description"),
      choice("variant", ["default", "destructive"]),
      OPEN,
    ],
    slots: [
      { label: "Toast", name: ROOT_SLOT },
      { label: "Title", name: "toast-title" },
      { label: "Description", name: "toast-description", optional: true },
      {
        holds: "default",
        label: "Action",
        layout: "row",
        name: "toast-action",
      },
    ],
    states: ["open"],
    variants: { variant: ["default", "destructive"] },
  },
];
