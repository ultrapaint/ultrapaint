import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  list,
  OPEN,
  SIZES,
  type SystemComponentMeta,
  text,
} from "../catalogue-kit.ts";

export const OVERLAYS: readonly SystemComponentMeta[] = [
  {
    category: "Overlays",
    description:
      "A menu of actions, opened by its trigger: the children. An item `-` is a separator.",
    example: { items: ["Profile", "Settings", "-", "Sign out"] },
    name: "Menu",
    props: [list("items"), choice("align", ["start", "center", "end"]), OPEN],
    slots: [
      { holds: "default", label: "Trigger", layout: "row", name: ROOT_SLOT },
      { label: "Popup", name: "menu-popup" },
      { label: "Item", name: "menu-item" },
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
