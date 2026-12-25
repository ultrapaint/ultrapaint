/**
 * What the components are drawn with where the two sides of each are compared: a system component
 * as the canvas draws it, and the one a new application starts with (ADR 0015). For the tests and
 * for `pnpm measure:components`.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  SYSTEM_COMPONENTS,
  type SystemComponentMeta,
} from "@ultrapaint/system-components/catalogue";

type Props = Readonly<Record<string, JsonValue>>;

/** The items of a command list and of a bar of menus, and of a site's navigation. */
export const COMMANDS = [
  "File:",
  { label: "New", shortcut: "⌘N" },
  "-",
  "Print",
  "Edit:",
  "Undo",
  "-",
  "Cut",
  "-",
  "Print",
];
export const PAGES = [
  "Products:",
  { href: "/analytics", label: "Analytics" },
  "Reports",
  "-",
  { href: "/pricing", label: "Pricing" },
  "Docs",
];

const TITLED = { description: "Description", title: "Title" };

/** What a component is drawn with where a label, two items and one of them picked draw too little. */
const DRAWN_WITH: Readonly<Record<string, Props>> = {
  Accordion: {
    items: [{ description: "Description", label: "One" }, "Two"],
  },
  AlertDialog: TITLED,
  // Given a value, the application lists only what matches it; at rest the canvas lists every item.
  Autocomplete: { value: "" },
  Avatar: { fallback: "AL" },
  Calendar: { value: ["2027-01-14"] },
  Card: TITLED,
  Checkbox: { checked: true },
  ColorPicker: { alpha: true, swatches: ["#ff0000", "#0000ff"], value: "" },
  Command: { items: COMMANDS },
  DateInput: { value: "2027-01-14" },
  DatePicker: { value: "2027-01-14" },
  Dialog: TITLED,
  Drawer: TITLED,
  Field: {
    description: "Description",
    error: "Error",
    invalid: true,
    required: true,
  },
  FileInput: { value: ["photo.png"] },
  Label: { required: true },
  Menu: { items: ["Edit", "-", { label: "Delete", shortcut: "⌫" }] },
  Menubar: { items: COMMANDS },
  Meter: { showValue: true, value: 40 },
  NavigationMenu: { items: PAGES },
  OTPInput: { grouped: true },
  Pagination: { page: 5, pageCount: 10 },
  Popover: { title: "Title" },
  Progress: { showValue: true, value: 40 },
  Rating: { value: 3 },
  Slider: { showValue: true, value: 40 },
  Stepper: { items: [{ description: "Description", label: "One" }, "Two"] },
  Switch: { checked: true },
  TimeInput: { value: "09:30" },
  Timeline: {
    items: [{ description: "Description", label: "One", time: "Now" }, "Two"],
  },
  Toast: TITLED,
  TokenInput: { value: "[@Ada](person:ada)" },
  Toolbar: { items: ["One", "-", "Two"] },
  Tooltip: { content: "Content" },
  Tree: { expanded: ["One"], items: ["One/Two"] },
  TriggerMenu: { value: "@" },
  Waterfall: {
    items: [
      { description: "Description", duration: 90, label: "One" },
      { duration: 40, label: "One / Two", start: 20 },
    ],
    marks: [{ label: "Mark", start: 60 }],
  },
};

/** What is drawn besides, for the parts that only a prop of their own draws. */
const DRAWN_TOO: Readonly<Record<string, readonly Props[]>> = {
  Autocomplete: [{ items: [] }],
  Avatar: [
    {
      src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
    },
  ],
  Button: [{ loading: true }],
  Combobox: [{ value: "" }, { items: [], value: "" }],
  Command: [{ dialog: true }, { items: [] }],
  Drawer: [{ title: "" }],
  Popover: [{ title: "" }],
  Rating: [{ readOnly: true }],
  Select: [{ value: "" }],
  TokenInput: [{ value: "" }],
  TriggerMenu: [{ items: [] }],
};

const given = (meta: SystemComponentMeta, props: Props): Props =>
  Object.fromEntries(
    Object.entries(props).filter(([name]) =>
      meta.props.some((p) => p.name === name)
    )
  );

/** The props that draw every part of a component they can, open. */
const openedWith = (meta: SystemComponentMeta): Props =>
  given(meta, {
    items: ["One", "Two"],
    label: "Label",
    open: true,
    value: "One",
    ...DRAWN_WITH[meta.name],
  });

/** A component with its props, and the words in each of its slots that takes nodes. */
export interface Drawn {
  readonly component: string;
  readonly props: Props;
  /** By slot; the one marked `default` under its own name. A header's title and description are its props. */
  readonly words: Readonly<Record<string, readonly string[]>>;
}

/** The words a slot is given: two slides for a carousel, a part's name in any other. */
const wordsOf = ({ slots, text }: SystemComponentMeta): Drawn["words"] =>
  Object.fromEntries(
    slots.flatMap((slot) => {
      if (!slot.holds || slot.name.endsWith("-header")) {
        return [];
      }
      const words = slot.holds === "default" && text ? text : slot.label;
      return [[slot.name, slot.wrapsEach ? [words, "Two"] : [words]]];
    })
  );

/**
 * Everything the two sides of a component are compared at: as it is placed, with every part it has
 * drawn and open, and so in each other member of each of its variants.
 */
export const drawnOf = (meta: SystemComponentMeta): readonly Drawn[] => {
  const opened = openedWith(meta);
  const words = wordsOf(meta);
  return [
    given(meta, meta.example),
    opened,
    ...Object.entries(meta.variants).flatMap(([axis, [, ...members]]) =>
      members.map((member) => ({ ...opened, [axis]: member }))
    ),
    ...(DRAWN_TOO[meta.name] ?? []).map((props) => ({ ...opened, ...props })),
  ].map((props) => ({ component: meta.name, props, words }));
};

export const EVERY_DRAWN = SYSTEM_COMPONENTS.flatMap(drawnOf);
