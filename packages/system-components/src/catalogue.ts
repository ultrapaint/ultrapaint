import type {
  Catalogue,
  ComponentMeta,
  ComponentSlot,
  PropMeta,
} from "@ultrapaint/contracts/catalogue";
import {
  APP_FROM,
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
import type {
  CrossAlign,
  DesignNode,
  InstanceNode,
} from "@ultrapaint/contracts/document";
import { componentSlotOf } from "@ultrapaint/design-document/app-components";
import { findNode } from "@ultrapaint/design-document/tree";
import { BASICS } from "./families/basics/catalogue.ts";
import { choice, type SystemComponentMeta } from "./families/catalogue-kit.ts";
import { CHOICES } from "./families/choices/catalogue.ts";
import { CONTENT } from "./families/content/catalogue.ts";
import { DATES } from "./families/dates/catalogue.ts";
import { FIELDS } from "./families/fields/catalogue.ts";
import { MENUS } from "./families/menus/catalogue.ts";
import { NAVIGATION } from "./families/navigation/catalogue.ts";
import { OVERLAYS } from "./families/overlays/catalogue.ts";
import { PANES } from "./families/panes/catalogue.ts";
import { PICKERS } from "./families/pickers/catalogue.ts";

export type { SystemComponentMeta } from "./families/catalogue-kit.ts";

/** Every system component, family by family (`families/`). */
export const SYSTEM_COMPONENTS: readonly SystemComponentMeta[] = [
  ...BASICS,
  ...FIELDS,
  ...CHOICES,
  ...PICKERS,
  ...DATES,
  ...NAVIGATION,
  ...CONTENT,
  ...PANES,
  ...OVERLAYS,
  ...MENUS,
];

const byName = new Map(SYSTEM_COMPONENTS.map((p) => [p.name, p]));

/** The system component named `name`, if there is one. */
export const systemComponentOf = (
  name: string
): SystemComponentMeta | undefined => byName.get(name);

/**
 * The props that hold text no one reads on the design: an address, a form's name, a date, the
 * items that are open or current, which its `items` draw.
 */
const UNSEEN = new Set([
  "accept",
  "alt",
  "current",
  "expanded",
  "href",
  "max",
  "min",
  "month",
  "name",
  "src",
  "today",
]);

/**
 * Whether a component's `value` only says which of its items is picked (Tabs, a RadioGroup): the
 * items draw the words. A field with items (a Select, a Combobox) writes its value itself, and is
 * told by its placeholder.
 */
const picksItem = ({ props }: SystemComponentMeta): boolean =>
  props.some((p) => p.name === "items") &&
  !props.some((p) => p.name === "placeholder");

/** Whether a prop at this value draws words or figures in its component, as it is placed. */
const drawsProp = (
  meta: SystemComponentMeta,
  { name, type }: SystemComponentMeta["props"][number],
  value: unknown,
  placed: Pick<InstanceNode, "props">
): boolean => {
  if (type.kind === "boolean") {
    // A Progress, a Meter and a Slider write their figure where it is asked for; a Progress that
    // does not know how far it is has none.
    return (
      name === "showValue" &&
      value === true &&
      placed.props?.indeterminate !== true
    );
  }
  if (type.kind === "number") {
    return (
      meta.name === "NumberInput" && name === "value" && value !== undefined
    );
  }
  if (
    (type.kind !== "string" && type.kind !== "list") ||
    UNSEEN.has(name) ||
    (name === "value" && picksItem(meta))
  ) {
    return false;
  }
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
};

/**
 * Whether a system component, as it is placed, draws words or figures of its own: its text, which
 * the nodes it holds take the place of, or a prop that holds some, given or by default. What tells that it is set in the font it inherits
 * (`tokensUsed`); the nodes it holds are the design's own.
 */
export const drawsWords = (
  placed: Pick<InstanceNode, "children" | "component" | "props" | "text">
): boolean => {
  if (placed.text && !placed.children?.length) {
    return true;
  }
  const meta = systemComponentOf(placed.component);
  return (
    meta?.props.some((p) =>
      drawsProp(meta, p, placed.props?.[p.name] ?? p.defaultValue, placed)
    ) ?? false
  );
};

/** One variant axis of a system component, as a project's look makes it (ADR 0015). */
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
 * Each variant axis of a system component as a project's look makes it (ADR 0015): the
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
 * A system component as a project's look makes it (ADR 0015): its axes' members as `axesOf`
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

/** What each variant of a look says of a part, where it says it, by `<axis>=<member>`. */
const saidIn = <K extends "crossAlign" | "direction">(
  look: SystemComponentFile | undefined,
  part: string,
  field: K
) =>
  Object.fromEntries(
    Object.entries(look?.variants ?? {}).flatMap(([axis, members]) =>
      Object.entries(members).flatMap(([member, styles]) => {
        const value = styles[part]?.[field];
        return value === undefined
          ? []
          : [[variantKey(axis, member), value] as const];
      })
    )
  );

/** How a slot lays out and places what it holds, as the catalogue keeps it. */
const slotPlace = ({
  across,
  acrossIn,
  layout,
  layoutIn,
}: Pick<ComponentSlot, "across" | "acrossIn" | "layout" | "layoutIn">) => ({
  ...(layout && { layout }),
  ...(layoutIn && Object.keys(layoutIn).length > 0 && { layoutIn }),
  ...(across && { across }),
  ...(acrossIn && Object.keys(acrossIn).length > 0 && { acrossIn }),
});

/**
 * A system component as the catalogue lists a component, its slots laid out as the project's look
 * says (`direction` and `crossAlign`, at its base and in each variant) over the catalogue's own layout, its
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
    const base = look?.base[s.name];
    return {
      label: s.label,
      name: s.name,
      ...(s.holds && { holds: s.holds }),
      ...slotPlace({
        across: s.holds && base?.crossAlign,
        acrossIn: s.holds && saidIn(look, s.name, "crossAlign"),
        layout: base?.direction ?? s.layout,
        layoutIn: s.holds && saidIn(look, s.name, "direction"),
      }),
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
 * How a slot's container lays out and places what it holds: at its base, and where its type or
 * its `crossAlign` turns, in a choice's member (`size=lg`) or at a breakpoint (`md`), as its `at`
 * keeps it.
 */
const slotPlaceIn = (tree: DesignNode, id: string) => {
  const node = findNode(tree, id);
  const at = Object.entries(
    (node?.at ?? {}) as Record<
      string,
      { crossAlign?: CrossAlign; type?: string }
    >
  );
  return slotPlace({
    across: node && "crossAlign" in node ? node.crossAlign : undefined,
    acrossIn: Object.fromEntries(
      at.flatMap(([key, { crossAlign }]) =>
        crossAlign === undefined ? [] : [[key, crossAlign] as const]
      )
    ),
    layout: layoutOfType(node?.type),
    layoutIn: Object.fromEntries(
      at.flatMap(([key, { type }]) =>
        type === undefined ? [] : [[key, layoutOfType(type)] as const]
      )
    ),
  });
};

/**
 * An app component as the catalogue lists a component (ADR 0015): its properties as props, its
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
    ...slotPlaceIn(file.tree, s.node),
  })),
  variants: Object.fromEntries(
    file.properties.flatMap((p) =>
      p.kind === "choice" ? [[p.name, [...(p.members ?? [])]]] : []
    )
  ),
});

/**
 * The catalogue (ADR 0001): what a design can place, over the project's component files. The
 * system components, each as the editor ships it laid out as its look says, then the app
 * components that read; the server gives it to the agents and the web to its panels, from the
 * same files. A name is one component's: a project whose app component had it before the system
 * component of that name came has its own, and not that one.
 */
export const catalogueOf = (files: readonly ComponentFile[]): Catalogue => {
  const looks = new Map(systemComponentsIn(files).map((f) => [f.name, f]));
  const apps = appComponentsIn(files);
  const taken = new Set(apps.map((f) => f.name));
  return [
    ...SYSTEM_COMPONENTS.filter((meta) => !taken.has(meta.name)).map((meta) => {
      const look = looks.get(meta.name);
      return systemEntryOf(systemMetaIn(meta, look), look);
    }),
    ...apps.map(appEntryOf),
  ];
};
