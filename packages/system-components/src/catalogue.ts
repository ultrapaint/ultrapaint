/**
 * The editor's own system components (ADR 0040), as data: what each is for, the props a design sets, its
 * variant axes, its parts (`data-slot`, which a look styles and a design fills) and the states a
 * look styles. No React here: the server, the agents' briefings and the editor's panels read it
 * without loading a component.
 *
 * A system component's behaviour is Base UI's, run by the editor; its look is the design's (a file per
 * system component, over the default look in `look.ts`). Implementing a design hands the look of each
 * part in each state to an agent, which applies it to whatever the application uses.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type {
  Catalogue,
  ComponentMeta,
  PropMeta,
} from "@ultrapaint/contracts/catalogue";
import {
  APP_FROM,
  ROOT_SLOT,
  SYSTEM_FROM,
  variantKey,
} from "@ultrapaint/contracts/component-names";
import {
  type AppComponentFile,
  appComponentsIn,
  type ComponentFile,
  type ComponentProperty,
  type SystemComponentFile,
  systemComponentsIn,
} from "@ultrapaint/contracts/components";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { componentSlotOf } from "@ultrapaint/design-document/app-components";
import { findNode } from "@ultrapaint/design-document/tree";

/** A part of a system component. */
interface SystemComponentSlot {
  /**
   * The design puts nodes in it: an instance's children marked with this `slot`. The one marked
   * `default` takes the children that name no slot.
   */
  readonly holds?: "nodes" | "default";
  readonly label: string;
  /** How a slot that holds nodes lays them out. */
  readonly layout?: "row" | "column" | "block";
  /** `root`, or the part's `data-slot`. */
  readonly name: string;
  /**
   * A look can leave it out (`hidden`): a part that shows something, not one that does
   * something. A behavioural part (a trigger, a popup, an item, a tab list) is never optional.
   */
  readonly optional?: true;
}

export interface SystemComponentMeta {
  readonly category: string;
  readonly description: string;
  /** The props a new instance starts with. */
  readonly example: Readonly<Record<string, JsonValue>>;
  readonly name: string;
  readonly props: readonly PropMeta[];
  /** Its parts, the root first. */
  readonly slots: readonly SystemComponentSlot[];
  /** The states its look can be given for (`COMPONENT_STATES`). */
  readonly states: readonly string[];
  /** Its items can be drawn by a template of design nodes (`item`): a Select's, a Menu's. */
  readonly templatedItems?: true;
  /** The text a new instance shows, for one that shows text. */
  readonly text?: string;
  /** Variant axes and their members; the first member is the default. */
  readonly variants: Readonly<Record<string, readonly string[]>>;
}

const prop = (
  name: string,
  kind: PropMeta["type"]["kind"],
  extra: Pick<PropMeta, "defaultValue"> & {
    readonly members?: readonly string[];
  } = {}
): PropMeta => ({
  name,
  type: {
    kind,
    ...(extra.members && { members: extra.members }),
  },
  ...(extra.defaultValue !== undefined && {
    defaultValue: extra.defaultValue,
  }),
});

const text = (name: string, defaultValue?: string) =>
  prop(name, "string", {
    ...(defaultValue !== undefined && { defaultValue }),
  });
const flag = (name: string) => prop(name, "boolean", { defaultValue: false });
const choice = (name: string, members: readonly string[]) =>
  prop(name, "enum", { defaultValue: members[0], members });
const list = (name: string) => prop(name, "list");

const OPEN = flag("open");
const DISABLED = flag("disabled");

const BUTTON_VARIANTS = [
  "primary",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
] as const;
const SIZES = ["md", "sm", "lg"] as const;

/** A badge's members: the neutral three, the destructive, and the three statuses (ADR 0162). */
const BADGE_VARIANTS = [
  "default",
  "secondary",
  "outline",
  "destructive",
  "warning",
  "success",
  "info",
] as const;

export const SYSTEM_COMPONENTS: readonly SystemComponentMeta[] = [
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
  {
    category: "Forms",
    description:
      "A text field, with an optional label above it and an icon at the start of its box (input-icon).",
    example: { label: "Email", placeholder: "you@example.com" },
    name: "Input",
    props: [
      text("label"),
      text("placeholder"),
      text("value"),
      choice("type", [
        "text",
        "email",
        "password",
        "number",
        "search",
        "url",
        "tel",
      ]),
      choice("size", SIZES),
      DISABLED,
      flag("invalid"),
    ],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label", optional: true },
      { label: "Input", name: "input" },
      { holds: "nodes", label: "Icon", layout: "row", name: "input-icon" },
    ],
    states: ["hover", "focus", "disabled", "invalid"],
    variants: { size: SIZES },
  },
  {
    category: "Forms",
    description:
      "A text field of several lines, with an optional label above it.",
    example: { label: "Message", placeholder: "Write something…" },
    name: "Textarea",
    props: [
      text("label"),
      text("placeholder"),
      text("value"),
      prop("rows", "number", {
        defaultValue: 3,
      }),
      DISABLED,
      flag("invalid"),
    ],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label", optional: true },
      { label: "Textarea", name: "textarea" },
    ],
    states: ["hover", "focus", "disabled", "invalid"],
    variants: {},
  },
  {
    category: "Forms",
    description: "A box that is ticked or not, with its label.",
    example: { label: "Remember me" },
    name: "Checkbox",
    props: [text("label"), flag("checked"), DISABLED],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Box", name: "checkbox" },
      { label: "Tick", name: "checkbox-indicator" },
      { label: "Label", name: "field-label", optional: true },
    ],
    states: ["hover", "focus", "checked", "disabled"],
    variants: {},
  },
  {
    category: "Forms",
    description: "A switch that is on or off, with its label.",
    example: { label: "Notifications" },
    name: "Switch",
    props: [text("label"), flag("checked"), DISABLED],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Track", name: "switch" },
      { label: "Thumb", name: "switch-thumb" },
      { label: "Label", name: "field-label", optional: true },
    ],
    states: ["hover", "focus", "checked", "disabled"],
    variants: {},
  },
  {
    category: "Forms",
    description:
      "One choice among a few options, each a circle with its label, under an optional label: in a column or a row.",
    example: {
      items: ["Starter", "Pro", "Enterprise"],
      label: "Plan",
      value: "Starter",
    },
    name: "RadioGroup",
    props: [
      text("label"),
      list("items"),
      text("value"),
      choice("orientation", ["vertical", "horizontal"]),
      DISABLED,
    ],
    // The options come from `items`, as a Select's do: no slot holds children.
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label", optional: true },
      { label: "Group", name: "radio-group" },
      { label: "Option", name: "radio-item" },
      { label: "Circle", name: "radio" },
      { label: "Dot", name: "radio-indicator" },
      { label: "Option label", name: "radio-label" },
    ],
    states: ["hover", "focus", "checked", "disabled"],
    variants: { orientation: ["vertical", "horizontal"] },
  },
  {
    category: "Navigation",
    description:
      "Tabs: one panel at a time. The children are the selected tab's panel.",
    example: { items: ["Overview", "Activity", "Settings"], value: "Overview" },
    name: "Tabs",
    props: [list("items"), text("value")],
    slots: [
      { label: "Tabs", name: ROOT_SLOT },
      { label: "List", name: "tabs-list" },
      { label: "Tab", name: "tab" },
      { label: "Indicator", name: "tabs-indicator", optional: true },
      { holds: "default", label: "Panel", layout: "column", name: "tab-panel" },
    ],
    states: ["hover", "focus", "active"],
    variants: {},
  },
  {
    category: "Forms",
    description: "A choice of one among a list, which opens below its trigger.",
    example: {
      items: ["Active", "Paused", "Archived"],
      label: "Status",
      placeholder: "Choose…",
    },
    name: "Select",
    props: [
      text("label"),
      list("items"),
      text("value"),
      text("placeholder"),
      OPEN,
      DISABLED,
    ],
    slots: [
      { label: "Field", name: ROOT_SLOT },
      { label: "Label", name: "field-label", optional: true },
      { label: "Trigger", name: "select-trigger" },
      { label: "Value", name: "select-value" },
      { label: "Icon", name: "select-icon", optional: true },
      { label: "Popup", name: "select-popup" },
      { label: "Item", name: "select-item" },
      { label: "Check", name: "select-item-indicator", optional: true },
    ],
    states: ["hover", "focus", "open", "highlighted", "disabled"],
    templatedItems: true,
    variants: {},
  },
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

const byName = new Map(SYSTEM_COMPONENTS.map((p) => [p.name, p]));

/** The system component named `name`, if there is one. */
export const systemComponentOf = (
  name: string
): SystemComponentMeta | undefined => byName.get(name);

/** One variant axis of a system component, as a project's look makes it (ADR 0161). */
export interface LookAxis {
  /** The members the look adds, in its order. */
  readonly added: readonly string[];
  /**
   * The members offered, the first the default: the catalogue's but those taken out, then the
   * added.
   */
  readonly members: readonly string[];
  /** The axis is the project's own: the catalogue's component does not have it. */
  readonly own: boolean;
  /** The catalogue's members the look takes out: no longer offered, their instances kept. */
  readonly removed: readonly string[];
}

/**
 * Each variant axis of a system component as a project's look makes it (ADR 0161): the
 * catalogue's axes, then the look's own, each with the members it offers. What a look's file
 * cannot mean (a member taken out that the axis lacks, one added twice, every member taken out)
 * is its check's to refuse; here it changes nothing.
 */
export const axesOf = (
  meta: SystemComponentMeta,
  look: Pick<SystemComponentFile, "members"> | undefined
): Record<string, LookAxis> => {
  const declared = look?.members ?? {};
  const names = [
    ...new Set([...Object.keys(meta.variants), ...Object.keys(declared)]),
  ];
  return Object.fromEntries(
    names.flatMap((axis): [string, LookAxis][] => {
      const builtIn = meta.variants[axis] ?? [];
      const removed = builtIn.filter((m) =>
        declared[axis]?.remove?.includes(m)
      );
      const added = [...new Set(declared[axis]?.add ?? [])].filter(
        (m) => !builtIn.includes(m)
      );
      const members = [
        ...builtIn.filter((m) => !removed.includes(m)),
        ...added,
      ];
      if (members.length === 0) {
        // Every member taken out, or an axis of its own with none: it changes nothing.
        return builtIn.length === 0
          ? []
          : [[axis, { added: [], members: builtIn, own: false, removed: [] }]];
      }
      return [
        [axis, { added, members, own: !(axis in meta.variants), removed }],
      ];
    })
  );
};

/**
 * A system component as a project's look makes it (ADR 0161): its axes' members as `axesOf`
 * gives them, the prop of each choosing among them and starting in the first, an axis of the
 * project's own a prop after the catalogue's, and a new instance starting in a member it offers.
 * What the catalogue, the inspector, the Library, the tools and the code writer read.
 */
export const systemMetaIn = (
  meta: SystemComponentMeta,
  look: Pick<SystemComponentFile, "members"> | undefined
): SystemComponentMeta => {
  if (!look?.members) {
    return meta;
  }
  const axes = axesOf(meta, look);
  const members = (axis: string) => axes[axis]?.members ?? [];
  const props = meta.props.map((p) =>
    p.name in axes && p.type.kind === "enum"
      ? choice(p.name, members(p.name))
      : p
  );
  const own = Object.entries(axes).flatMap(([axis, a]) =>
    a.own ? [choice(axis, a.members)] : []
  );
  const example = Object.fromEntries(
    Object.entries(meta.example).map(([key, value]) =>
      key in axes && !members(key).includes(String(value))
        ? [key, members(key)[0] ?? value]
        : [key, value]
    )
  );
  return {
    ...meta,
    example,
    props: [...props, ...own],
    variants: Object.fromEntries(
      Object.entries(axes).map(([axis, a]) => [axis, a.members])
    ),
  };
};

/** How each variant of a look lays a part out, where it says (`direction`), by `<axis>=<member>`. */
const layoutsIn = (
  look: SystemComponentFile | undefined,
  part: string
): Record<string, "row" | "column"> =>
  Object.fromEntries(
    Object.entries(look?.variants ?? {}).flatMap(([axis, members]) =>
      Object.entries(members).flatMap(([member, styles]) => {
        const direction = styles[part]?.direction;
        return direction
          ? [[variantKey(axis, member), direction] as const]
          : [];
      })
    )
  );

/**
 * A system component as the catalogue lists a component, its slots laid out as the project's look
 * says (`direction`, at its base and in each variant) over the catalogue's own layout, its
 * members the look's (`systemMetaIn`).
 */
const systemEntryOf = (
  meta: SystemComponentMeta,
  look: SystemComponentFile | undefined
): ComponentMeta => ({
  category: meta.category,
  description: meta.description,
  example: meta.example,
  importFrom: SYSTEM_FROM,
  name: meta.name,
  props: meta.props,
  slots: meta.slots.map((s) => {
    const layout = look?.base[s.name]?.direction ?? s.layout;
    const layoutIn = s.holds ? layoutsIn(look, s.name) : {};
    return {
      label: s.label,
      name: s.name,
      ...(s.holds && { holds: s.holds }),
      ...(layout && { layout }),
      ...(Object.keys(layoutIn).length > 0 && { layoutIn }),
    };
  }),
  ...(meta.text !== undefined && { text: meta.text }),
  variants: Object.fromEntries(
    Object.entries(meta.variants).map(([axis, members]) => [axis, [...members]])
  ),
});

/** A property as a catalogue's prop: what the inspector edits and an agent reads. */
const propOf = (property: ComponentProperty): PropMeta => ({
  defaultValue: property.default,
  name: property.name,
  type:
    property.kind === "choice"
      ? { kind: "enum", members: property.members ?? [] }
      : { kind: property.kind === "boolean" ? "boolean" : "string" },
});

/** How a container of a type lays out what it holds. */
const layoutOfType = (type: string | undefined): "row" | "column" | "block" => {
  if (type === "row" || type === "column") {
    return type;
  }
  return type === "page" ? "column" : "block";
};

/**
 * How a slot's container lays out what it holds: at its base, and where its type turns, in a
 * choice's member (`size=lg`) or at a breakpoint (`md`), as its `at` keeps it.
 */
const slotLayoutsOf = (tree: DesignNode, id: string) => {
  const node = findNode(tree, id);
  const at = (node?.at ?? {}) as Record<string, { type?: string }>;
  const layoutIn = Object.fromEntries(
    Object.entries(at).flatMap(([key, over]) =>
      over.type === undefined ? [] : [[key, layoutOfType(over.type)] as const]
    )
  );
  return {
    layout: layoutOfType(node?.type),
    ...(Object.keys(layoutIn).length > 0 && { layoutIn }),
  };
};

/**
 * An app component as the catalogue lists a component (ADR 0041): its properties as props, its
 * choices as variant axes, its slots as a system component's are, placed with `from: "#app"`.
 */
const appEntryOf = (file: AppComponentFile): ComponentMeta => ({
  category: file.category ?? "App",
  ...(file.description !== undefined && { description: file.description }),
  importFrom: APP_FROM,
  name: file.name,
  props: file.properties.map(propOf),
  slots: file.slots.map((s) => ({
    ...componentSlotOf(s),
    ...slotLayoutsOf(file.tree, s.node),
  })),
  variants: Object.fromEntries(
    file.properties.flatMap((p) =>
      p.kind === "choice" ? [[p.name, [...(p.members ?? [])]]] : []
    )
  ),
});

/**
 * The catalogue (ADR 0042): what a design can place, over the project's component files. The
 * system components, each as the editor ships it laid out as its look says, then the app
 * components that read; the server gives it to the agents and the web to its panels, from the
 * same files.
 */
export const catalogueOf = (files: readonly ComponentFile[]): Catalogue => {
  const looks = new Map(systemComponentsIn(files).map((f) => [f.name, f]));
  return [
    ...SYSTEM_COMPONENTS.map((meta) => {
      const look = looks.get(meta.name);
      return systemEntryOf(systemMetaIn(meta, look), look);
    }),
    ...appComponentsIn(files).map(appEntryOf),
  ];
};
