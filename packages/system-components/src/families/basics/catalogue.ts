import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  DISABLED,
  flag,
  SIZES,
  type SystemComponentMeta,
  text,
} from "../catalogue-kit.ts";

const BUTTON_VARIANTS = [
  "primary",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
] as const;

/** A badge's members: the neutral three, the destructive, and the three statuses (ADR 0015). */
const BADGE_VARIANTS = [
  "default",
  "secondary",
  "outline",
  "destructive",
  "warning",
  "success",
  "info",
] as const;

export const BASICS: readonly SystemComponentMeta[] = [
  {
    category: "Actions",
    description:
      "A button: its label and any icon are its children, a spinner while it is loading.",
    example: { variant: "primary" },
    name: "Button",
    props: [
      choice("variant", BUTTON_VARIANTS),
      choice("size", [...SIZES, "icon"]),
      DISABLED,
      flag("loading"),
    ],
    slots: [
      { holds: "default", label: "Button", layout: "row", name: ROOT_SLOT },
      { label: "Spinner", name: "button-spinner" },
    ],
    states: ["hover", "focus", "active", "disabled", "open"],
    text: "Button",
    variants: { size: [...SIZES, "icon"], variant: BUTTON_VARIANTS },
  },
  {
    category: "Display",
    description: "A short label: a status, a count, a tag.",
    example: { variant: "default" },
    name: "Badge",
    props: [choice("variant", BADGE_VARIANTS)],
    slots: [
      { holds: "default", label: "Badge", layout: "row", name: ROOT_SLOT },
    ],
    states: [],
    text: "Badge",
    variants: { variant: BADGE_VARIANTS },
  },
  {
    category: "Display",
    description: "A spinner: something is under way.",
    example: {},
    name: "Spinner",
    props: [choice("size", SIZES)],
    slots: [{ label: "Spinner", name: ROOT_SLOT }],
    states: [],
    variants: { size: SIZES },
  },
  {
    category: "Display",
    description: "A picture of a person, or their initials when there is none.",
    example: { fallback: "AL" },
    name: "Avatar",
    props: [text("src"), text("fallback", "AL"), choice("size", SIZES)],
    slots: [
      { label: "Avatar", name: ROOT_SLOT },
      { label: "Image", name: "avatar-image" },
      { label: "Fallback", name: "avatar-fallback" },
    ],
    states: [],
    variants: { size: SIZES },
  },
  {
    category: "Layout",
    description:
      "A surface that groups content: a header with a title and a description, content, a footer.",
    example: { description: "A short description.", title: "Card title" },
    name: "Card",
    props: [text("title"), text("description")],
    slots: [
      { label: "Card", name: ROOT_SLOT },
      {
        holds: "nodes",
        label: "Header",
        layout: "column",
        name: "card-header",
      },
      { label: "Title", name: "card-title", optional: true },
      { label: "Description", name: "card-description", optional: true },
      {
        holds: "default",
        label: "Content",
        layout: "column",
        name: "card-content",
      },
      { holds: "nodes", label: "Footer", layout: "row", name: "card-footer" },
    ],
    states: [],
    variants: {},
  },
  {
    category: "Layout",
    description: "A line between groups of content.",
    example: { orientation: "horizontal" },
    name: "Separator",
    props: [choice("orientation", ["horizontal", "vertical"])],
    slots: [{ label: "Separator", name: ROOT_SLOT }],
    states: [],
    variants: { orientation: ["horizontal", "vertical"] },
  },
];
