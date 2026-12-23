/** What a family's catalogue is written with (ADR 0015): an entry's shape, and its props by kind. */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { ListForm, PropMeta } from "@ultrapaint/contracts/catalogue";

/** A part of a system component. */
export interface SystemComponentSlot {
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
   * A look can leave it out (`hidden`): a part the component works without, one that shows
   * something or a second way to close it (a dialog's cross, a drawer's handle). A part it is used
   * through (a trigger, a popup, an item, a tab list) is never optional.
   */
  readonly optional?: true;
  /**
   * The view draws the part around each of the nodes it holds, not once around them all: a
   * carousel's slide. For the `default` slot only.
   */
  readonly wrapsEach?: true;
}

export interface SystemComponentMeta {
  /**
   * How wide its board draws one that `takesWidth`, where the width of the others is too narrow for
   * it; of one that does not, how wide a page its board opens it over (`opened.ts`).
   */
  readonly boardWidth?: number;
  readonly category: string;
  readonly description: string;
  /** The props a new instance starts with. */
  readonly example: Readonly<Record<string, JsonValue>>;
  readonly name: string;
  /**
   * Of its `states`, those of what it opens alone (an item of a list, a day of a month), never one
   * its control has too: its board draws it open in them, as closed it would look as it does at rest.
   */
  readonly openedStates?: readonly string[];
  /** What it opens is part of the page, not a popup over it: at rest it is as open as its design says (ADR 0010). */
  readonly opensInPlace?: true;
  /**
   * How many elements deep in its root its parts are, for a component that goes inside another of
   * its own: a variant or a state of the outer one reaches no part of the inner one.
   */
  readonly partsWithin?: number;
  /** Its parts are pointed at one by one, as a bar's buttons are: the pointer over one, or over the bar, lights no other. */
  readonly pointedByPart?: true;
  readonly props: readonly PropMeta[];
  /** Its parts, the root first. */
  readonly slots: readonly SystemComponentSlot[];
  /** The states its look can be given for (`COMPONENT_STATES`). */
  readonly states: readonly string[];
  /** It takes the width it is given and has none of its own: its board gives it one (`boardWidth`). */
  readonly takesWidth?: true;
  /** Its items can be drawn by a template of design nodes (`item`): a Select's, a Menu's. */
  readonly templatedItems?: true;
  /** The text a new instance shows, for one that shows text. */
  readonly text?: string;
  /** Variant axes and their members; the first member is the default. */
  readonly variants: Readonly<Record<string, readonly string[]>>;
}

export const prop = (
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

export const text = (name: string, defaultValue?: string) =>
  prop(name, "string", {
    ...(defaultValue !== undefined && { defaultValue }),
  });
export const flag = (name: string) =>
  prop(name, "boolean", { defaultValue: false });
export const choice = (name: string, members: readonly string[]) =>
  prop(name, "enum", { defaultValue: members[0], members });
export const number = (name: string, defaultValue?: number) =>
  prop(name, "number", {
    ...(defaultValue !== undefined && { defaultValue }),
  });
/** A list, with what its items are besides labels. */
export const list = (name: string, form?: ListForm): PropMeta => ({
  ...prop(name, "list"),
  ...(form && { form }),
});
/** A prop that says which of the component's `items` it is about, by label. */
export const naming = (
  named: PropMeta,
  names: NonNullable<PropMeta["names"]> = "items"
): PropMeta => ({ ...named, names });
/** The item a component has picked, or is on. */
export const VALUE = naming(text("value"));

/** The language dates and times are written in, and with it the first day of the week. */
export const LOCALE = text("locale", "en-US");
export const OPEN = flag("open");
export const DISABLED = flag("disabled");
export const INVALID = flag("invalid");
/** What a form sends a control as: the application's, for the canvas sends nothing. */
export const NAME = text("name");

export const ORIENTATIONS = ["horizontal", "vertical"] as const;
export const SIZES = ["md", "sm", "lg"] as const;
