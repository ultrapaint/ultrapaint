/**
 * The catalogue (ADR 0001): every component a design can place, system and app (ADR 0015), as
 * the palette, the inspector, the renderer and the agents read it. It is a view over the
 * component files, made by system-components' `catalogueOf`; nothing keeps it.
 */
import { Schema } from "effect";
import { Json } from "./base.ts";
import { APP_FROM } from "./component-names.ts";
import { CrossAlign, InstanceFrom } from "./document.ts";

const PropType = Schema.Struct({
  kind: Schema.Literals(["string", "number", "boolean", "enum", "list"]),
  members: Schema.optional(Schema.Array(Schema.String)),
});
type PropType = typeof PropType.Type;

/** What an item of a list may be instead of a label: a heading (`File:`), which starts a section, or a separator (`-`). */
const ItemPart = Schema.Literals(["heading", "separator"]);

/**
 * What an item may say besides its label, which its component draws: where its link goes, the keys
 * it is said to have, a line about it, when it was, and when it starts and how long it lasts, in
 * milliseconds.
 */
const ItemDetail = Schema.Literals([
  "href",
  "shortcut",
  "description",
  "time",
  "start",
  "duration",
]);
export type ItemDetail = typeof ItemDetail.Type;

/**
 * What the items of a list prop are besides labels (ADR 0015), which the inspector offers. A list
 * without it holds plain labels.
 */
const ListForm = Schema.Struct({
  /** What an item, no heading, may say besides its label. */
  details: Schema.optional(Schema.Array(ItemDetail)),
  /** Which items say them, where not all do: those of a section, under a heading. */
  detailsIn: Schema.optional(Schema.Literal("sections")),
  /** An item is inside the one its label goes through, these between their names: `src/lib`. */
  inside: Schema.optional(Schema.Literals(["/", " / "])),
  parts: Schema.optional(Schema.Array(ItemPart)),
});
export type ListForm = typeof ListForm.Type;

/** What an instance sets, by name: its type, and the value it falls to when it sets none. */
export const PropMeta = Schema.Struct({
  defaultValue: Schema.optional(Json),
  /** A list prop's form, when it holds more than labels. */
  form: Schema.optional(ListForm),
  name: Schema.String,
  /** What it names, by label: some of the component's `items`, those others are inside, or their headings. */
  names: Schema.optional(Schema.Literals(["items", "branches", "headings"])),
  type: PropType,
});
export type PropMeta = typeof PropMeta.Type;

/** A prop's type as an agent or a tooltip reads it: `"sm" | "md"`, `boolean`. */
export const typeText = (type: PropType): string =>
  type.kind === "enum"
    ? (type.members ?? []).map((m) => JSON.stringify(m)).join(" | ")
    : type.kind;

/**
 * A part of a component (ADR 0015): a system component's by `data-slot`, an app component's
 * slot. A slot that `holds` nodes is filled by the instance's children that name it; `default`
 * takes the rest.
 */
export const SlotLayout = Schema.Literals(["row", "column", "block"]);
export type SlotLayout = typeof SlotLayout.Type;

export const ComponentSlot = Schema.Struct({
  /** How it places what it holds across it: a look's or a container's `crossAlign`. */
  across: Schema.optional(CrossAlign),
  /** How it places them across it where that differs, by the keys of `layoutIn`. */
  acrossIn: Schema.optional(Schema.Record(Schema.String, CrossAlign)),
  holds: Schema.optional(Schema.Literals(["nodes", "default"])),
  label: Schema.String,
  /** How it lays out what it holds: the catalogue's, a look's `direction` at its base over it. */
  layout: Schema.optional(SlotLayout),
  /**
   * How it lays them out where that differs: in a variant whose look sets a `direction` or whose
   * container's type differs (`<axis>=<member>`), at a breakpoint an app component's container
   * turns at (`md`).
   */
  layoutIn: Schema.optional(Schema.Record(Schema.String, SlotLayout)),
  name: Schema.String,
});
export type ComponentSlot = typeof ComponentSlot.Type;

export const ComponentMeta = Schema.Struct({
  category: Schema.String,
  description: Schema.optional(Schema.String),
  /** The props a new instance starts with, and its thumbnail is drawn with. */
  example: Schema.optional(Schema.Record(Schema.String, Json)),
  /** What an instance names as `from`: `@ultrapaint/system` or `#app`. */
  importFrom: InstanceFrom,
  name: Schema.String,
  props: Schema.Array(PropMeta),
  /** Its parts, the root first. */
  slots: Schema.Array(ComponentSlot),
  /** The text a new instance shows, for one that shows text. */
  text: Schema.optional(Schema.String),
  /** Variant axes: name -> members. */
  variants: Schema.Record(Schema.String, Schema.Array(Schema.String)),
});
export type ComponentMeta = typeof ComponentMeta.Type;

/** The system components, then the project's app components. */
export type Catalogue = readonly ComponentMeta[];

/**
 * Whether what is put inside an instance has a place in it: its component has a default slot,
 * which a child naming no slot fills (`fillSlots`). An insert or a drop names none, so it lands
 * in the default slot, whatever other slots hold nodes; a component whose slots are all named
 * (an app component's may be) is filled from the inspector's slots, which name theirs.
 */
export const componentTakesChildren = (component: {
  readonly slots: readonly Pick<ComponentSlot, "holds">[];
}) => component.slots.some((s) => s.holds === "default");

/** The catalogue's entry for an instance: the same name from the same origin. */
export const metaOf = (
  catalogue: Catalogue,
  instance: { readonly component: string; readonly from: string }
): ComponentMeta | undefined =>
  catalogue.find(
    (c) => c.name === instance.component && c.importFrom === instance.from
  );

const UPPER_RE = /([a-z0-9])([A-Z])/g;
/** Where a word of a component's name starts, after an acronym too: `OTPInput` is OTP and Input. */
const WORD_START_RE = /([a-z0-9])([A-Z])|([A-Z])([A-Z][a-z])/g;

/**
 * The file the application keeps its own component for a system component in (ADR 0015), by name
 * under its components directory's `ui/`: `radio-group` for RadioGroup, `otp-input` for OTPInput.
 * The starter application is written with it and the Code tab imports from it.
 */
export const applicationFileOf = (component: string) =>
  component.replace(WORD_START_RE, "$1$3-$2$4").toLowerCase();

/**
 * The file the application keeps an app component in, by name in its components directory:
 * `order-summary` for OrderSummary. An acronym is not a word of its own here, `faqsection` for
 * FAQSection, as in the applications that have one already.
 */
export const appComponentFileOf = (component: string) =>
  component.replace(UPPER_RE, "$1-$2").toLowerCase();

/**
 * The name the application gives a component, or one of its parts that holds nodes (ADR 0015):
 * `Dialog`, `DialogFooter` for its `dialog-footer`, `DialogTrigger` for its `trigger`.
 */
export const applicationNameOf = (component: string, slot?: string) => {
  if (slot === undefined) {
    return component;
  }
  const own = `${applicationFileOf(component)}-`;
  const part = slot.startsWith(own) ? slot.slice(own.length) : slot;
  return [
    component,
    ...part
      .split("-")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1)),
  ].join("");
};

/** Enough of the components to choose from, as an agent is told them; it reads the rest when it needs to. */
export const COMPONENT_LIMIT = 60;

/**
 * A component in one line, as an agent picks one: the project's own marked (app), its variants,
 * with `props` its other props, and the slots its children fill, the default one marked `*`
 * (`Dialog — size: md|sm|lg; slots: trigger, dialog-content*, dialog-footer`).
 */
export const componentLine = (
  component: ComponentMeta,
  options: { readonly props?: boolean } = {}
): string => {
  const variants = Object.entries(component.variants).map(
    ([name, members]) => `${name}: ${members.join("|")}`
  );
  const others = options.props
    ? component.props
        .map((p) => p.name)
        .filter((name) => !(name in component.variants))
    : [];
  const slots = component.slots.flatMap((slot) => {
    if (slot.holds === undefined) {
      return [];
    }
    return [slot.holds === "default" ? `${slot.name}*` : slot.name];
  });
  const about = [
    ...variants,
    ...(others.length > 0 ? [`props: ${others.join(", ")}`] : []),
    ...(slots.length > 0 ? [`slots: ${slots.join(", ")}`] : []),
  ].join("; ");
  const origin = component.importFrom === APP_FROM ? " (app)" : "";
  return `${component.name}${origin}${about ? ` — ${about}` : ""}`;
};
