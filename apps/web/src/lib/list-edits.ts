/**
 * Changes to the items of a list prop (ADR 0015), a Select's or a Menubar's, as the inspector makes
 * them: each is worked out from the instance's props and is one undo step, with the values that name
 * the items it renames or takes out. An item keeps what it says besides its label through all of them.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type {
  ItemDetail,
  ListForm,
  PropMeta,
} from "@ultrapaint/contracts/catalogue";
import {
  itemNames,
  nameOf,
  SEPARATOR,
  titleOf,
} from "@ultrapaint/system-components/list-items";

export type Props = Readonly<Record<string, JsonValue>>;
/** The props an edit sets, worked out from those the instance has; none for an edit that changes nothing. */
export type PropsChange = (props: Props) => Record<string, JsonValue>;

export type ItemKind = "item" | "heading" | "separator";

const LINE_RE = /\r?\n/;

const split = (text: string, by: RegExp | string): string[] =>
  text
    .split(by)
    .map((label) => label.trim())
    .filter((label) => label !== "");

/** The labels of a text: one a line, or between commas in a text of one line. */
export const labelsIn = (text: string): string[] => {
  const lines = split(text, LINE_RE);
  return lines.length > 1 ? lines : split(text, ",");
};

/** The items of a list prop as they are stored, or null for a value that is no list. */
export const listOf = (value: JsonValue): readonly JsonValue[] | null => {
  if (value === null) {
    return [];
  }
  if (typeof value === "string") {
    return split(value, ",");
  }
  return Array.isArray(value) ? value : null;
};

export const labelOf = (item: JsonValue): string => {
  const label =
    typeof item === "object" && item !== null && "label" in item
      ? item.label
      : item;
  return typeof label === "string" || typeof label === "number"
    ? String(label)
    : "";
};

export const kindOf = (item: JsonValue, form?: ListForm): ItemKind => {
  const label = labelOf(item);
  if (label === SEPARATOR && form?.parts?.includes("separator")) {
    return "separator";
  }
  return titleOf(label) && form?.parts?.includes("heading")
    ? "heading"
    : "item";
};

/** A heading's label: the text and its colon, which may have been typed with it. */
export const headingOf = (text: string) => `${titleOf(text) || text}:`;

/** What an item's field shows: its label, a heading without the colon that makes it one. */
export const shownLabel = (item: JsonValue, form?: ListForm) =>
  kindOf(item, form) === "heading" ? titleOf(labelOf(item)) : labelOf(item);

/** An item that says more than its label. */
const isDetailed = (
  item: JsonValue
): item is { readonly [key: string]: JsonValue } =>
  typeof item === "object" && item !== null && !Array.isArray(item);

const withLabel = (item: JsonValue, label: string): JsonValue =>
  isDetailed(item) ? { ...item, label } : label;

/** An item of the list as it will be, and where it was; null for one that is new. */
export interface Placed {
  readonly from: number | null;
  readonly item: JsonValue;
}
export type ListEdit = (
  list: readonly JsonValue[],
  form: ListForm | undefined
) => readonly Placed[];

const kept = (list: readonly JsonValue[]): Placed[] =>
  list.map((item, from) => ({ from, item }));

/** Where the items inside another are, when its label is the one they go through. */
const insideOf = (
  list: readonly JsonValue[],
  at: number,
  form: ListForm | undefined
): readonly number[] => {
  const inside = form?.inside;
  if (!inside) {
    return [];
  }
  const names = list.map((item) => nameOf(labelOf(item), inside));
  const own = names[at];
  return own && names.indexOf(own) === at
    ? names.flatMap((name, i) => (name.startsWith(own + inside) ? [i] : []))
    : [];
};

/**
 * Where an item is now that was at a place, `called` what its field showed then: the list may have
 * changed since. -1 when it is gone.
 */
const placeNow = (
  list: readonly JsonValue[],
  form: ListForm | undefined,
  place: number,
  called?: string
) => {
  const isIt = (item: JsonValue | undefined) =>
    item !== undefined &&
    (called === undefined || shownLabel(item, form) === called);
  return isIt(list[place]) ? place : list.findIndex(isIt);
};

/**
 * An item with another label, and those inside it with it. `called` is what the item was when it
 * was typed over: the list may have changed since, and it is that item that is renamed.
 */
export const renamed =
  (place: number, text: string, called?: string): ListEdit =>
  (list, form) => {
    const at = placeNow(list, form, place, called);
    if (at < 0) {
      return kept(list);
    }
    const was = list[at] ?? "";
    const label = kindOf(was, form) === "heading" ? headingOf(text) : text;
    const inside = form?.inside;
    const within = new Set(insideOf(list, at, form));
    const own = nameOf(labelOf(was), inside).length;
    return kept(list).map(({ from, item }) => {
      if (from === at) {
        return { from, item: withLabel(item, label) };
      }
      if (from === null || !within.has(from)) {
        return { from, item };
      }
      const old = labelOf(item);
      const rest = nameOf(old, inside).slice(own);
      // A branch with nothing in it says so with its last slash.
      const end = inside === "/" && old.trim().endsWith("/") ? "/" : "";
      return {
        from,
        item: withLabel(item, nameOf(text, inside) + rest + end),
      };
    });
  };

/** What an item says of a detail, or null where it says nothing. */
export const detailOf = (item: JsonValue, detail: ItemDetail) =>
  isDetailed(item) ? (item[detail] ?? null) : null;

/** What an item may say besides its label: nothing for a heading, a separator or one no section holds where only those do. */
export const detailsOf = (
  list: readonly JsonValue[],
  at: number,
  form: ListForm | undefined
): readonly ItemDetail[] => {
  const isIn = () =>
    form?.detailsIn !== "sections" ||
    list.slice(0, at).some((item) => kindOf(item, form) === "heading");
  return kindOf(list[at] ?? "", form) === "item" && isIn()
    ? (form?.details ?? [])
    : [];
};

/**
 * An item that says something else of a detail, or nothing: with only its label left, it is that.
 * `called` is what the item was when it was asked, as for a rename.
 */
export const detailed =
  (
    place: number,
    detail: ItemDetail,
    said: string | number | null,
    called?: string
  ): ListEdit =>
  (list, form) => {
    const at = placeNow(list, form, place, called);
    return kept(list).map(({ from, item }) => {
      if (from !== at || detailOf(item, detail) === said) {
        return { from, item };
      }
      const all = isDetailed(item) ? item : { label: item };
      if (said !== null) {
        return { from, item: { ...all, [detail]: said } };
      }
      const { [detail]: _, ...rest }: Record<string, JsonValue> = all;
      const [only, ...others] = Object.keys(rest);
      return {
        from,
        item: only === "label" && others.length === 0 ? labelOf(item) : rest,
      };
    });
  };

/** The list without an item, and without those inside it. */
export const removed =
  (at: number): ListEdit =>
  (list, form) => {
    const gone = new Set([at, ...insideOf(list, at, form)]);
    return kept(list).filter(({ from }) => from === null || !gone.has(from));
  };

/** An item, with those inside it after it, at a gap between the items: 0 is before the first. */
export const moved =
  (at: number, gap: number): ListEdit =>
  (list, form) => {
    const block = [at, ...insideOf(list, at, form)].sort((a, b) => a - b);
    const all = kept(list);
    const rest = all.filter(({ from }) => !block.includes(from ?? -1));
    const to = rest.filter(({ from }) => (from ?? -1) < gap).length;
    return rest.toSpliced(to, 0, ...block.flatMap((from) => all[from] ?? []));
  };

/** The gap one step up or down from an item: past its neighbour, not into what it holds. */
export const stepFrom = (
  list: readonly JsonValue[],
  at: number,
  step: -1 | 1,
  form: ListForm | undefined
): number => {
  const within = new Set(insideOf(list, at, form));
  let next = at + step;
  while (within.has(next)) {
    next += step;
  }
  return Math.min(list.length, Math.max(0, step === 1 ? next + 1 : next));
};

/** New items at a gap. */
export const added =
  (gap: number, items: readonly JsonValue[]): ListEdit =>
  (list) =>
    kept(list).toSpliced(
      gap,
      0,
      ...items.map((item) => ({ from: null, item }))
    );

/** Several labels in place of an item: the first is its own, the rest come after it. */
export const replaced =
  (at: number, [first, ...rest]: readonly string[]): ListEdit =>
  (list, form) =>
    first === undefined
      ? kept(list)
      : renamed(at, first)(list, form).toSpliced(
          at + 1,
          0,
          ...rest.map((item) => ({ from: null, item }))
        );

type Names = NonNullable<PropMeta["names"]>;

/** Each item's label where it is of the kind a value names, and what names it. */
const namedBy = (
  items: readonly JsonValue[],
  form: ListForm | undefined,
  names: Names
) => {
  const named: ItemKind = names === "headings" ? "heading" : "item";
  const labels = items.map((item) =>
    kindOf(item, form) === named ? shownLabel(item, form) : ""
  );
  return { labels, names: itemNames(labels, form?.inside) };
};

/** What a value may name of a list, once each: its items or headings, or what holds others. */
const choicesOf = (
  items: readonly JsonValue[],
  form: ListForm | undefined,
  names: Names
): string[] => {
  const own = namedBy(items, form, names).names.flatMap((name) => name ?? []);
  const inside = form?.inside;
  if (names !== "branches" || !inside) {
    return own;
  }
  const holding = own.flatMap((name) => {
    const through = name.split(inside);
    return through.slice(1).map((_, i) => through.slice(0, i + 1).join(inside));
  });
  return [...new Set(holding)];
};

/** The items a list prop names, and those it may: one at most, `alone`, where `multiple` is off. */
export const chosenOf = (
  metas: readonly PropMeta[],
  name: string,
  props: Props
) => {
  const form = metas.find((meta) => meta.name === "items")?.form;
  const names = metas.find((meta) => meta.name === name)?.names ?? "items";
  const chosen = (listOf(props[name] ?? null) ?? []).map(labelOf);
  const choices = choicesOf(listOf(props.items ?? null) ?? [], form, names);
  const named = chosen.map((label) => nameOf(label, form?.inside));
  return {
    alone:
      metas.some((meta) => meta.name === "multiple") && props.multiple !== true,
    // One no item has any more is listed, so that it can be taken out.
    choices: [...new Set([...choices, ...named])],
    chosen,
    isChosen: (choice: string) => named.includes(choice),
  };
};

/** The props that picking an item sets: a list prop names it too, or no longer does. */
export const chosenChange =
  (metas: readonly PropMeta[], name: string, choice: string): PropsChange =>
  (props) => {
    const form = metas.find((meta) => meta.name === "items")?.form;
    const { alone, chosen, isChosen } = chosenOf(metas, name, props);
    if (isChosen(choice)) {
      return {
        [name]: chosen.filter((own) => nameOf(own, form?.inside) !== choice),
      };
    }
    return { [name]: alone ? [choice] : [...chosen, choice] };
  };

/**
 * What a value names once the list is another: the item it named, by what that item is called now;
 * null when the item is gone. A branch no item names, which is there for those inside it, is called
 * what the first of them now goes through. What named nothing is left as it is.
 */
const renames = (
  list: readonly JsonValue[],
  next: readonly Placed[],
  form: ListForm | undefined,
  names: Names
) => {
  const inside = form?.inside;
  const before = namedBy(list, form, names);
  const after = namedBy(
    next.map(({ item }) => item),
    form,
    names
  );
  const nowOf = (at: number): string | null => {
    const to = next.findIndex(({ from }) => from === at);
    if (to >= 0) {
      return after.names[to] ?? nameOf(after.labels[to] ?? "", inside);
    }
    const name = before.names[at] ?? null;
    return after.names.includes(name) ? name : null;
  };
  return (value: string): string | null => {
    const name = nameOf(value, inside);
    const at = name ? before.names.indexOf(name) : -1;
    if (at >= 0) {
      const now = nowOf(at);
      return now === name ? value : now || null;
    }
    const within = inside && name ? name + inside : null;
    const [first] = before.names.flatMap((own, i) =>
      within && own?.startsWith(within) ? [i] : []
    );
    if (
      !within ||
      first === undefined ||
      after.names.some((own) => own?.startsWith(within))
    ) {
      return value;
    }
    const rest = before.names[first]?.slice(name.length) ?? "";
    const now = nowOf(first);
    return now?.endsWith(rest) ? now.slice(0, -rest.length) : null;
  };
};

/**
 * A value that names items, once each name is what `now` says; a list of them, or one alone. It is
 * empty when none is left, as the list is: above the base, a prop taken away is the level below's again.
 */
const renamedValue = (
  value: JsonValue,
  { type }: PropMeta,
  now: (label: string) => string | null
): JsonValue => {
  if (type.kind !== "list") {
    return typeof value === "string" ? (now(value) ?? "") : value;
  }
  const chosen = (listOf(value) ?? []).map(labelOf);
  const still = chosen.flatMap((label) => now(label) ?? []);
  if (
    still.length === chosen.length &&
    still.every((label, at) => label === chosen[at])
  ) {
    return value;
  }
  return still;
};

const isSame = (list: readonly JsonValue[], next: readonly Placed[]) =>
  next.length === list.length &&
  next.every(({ from, item }, at) => from === at && item === list[at]);

/** The props an edit of the list `name` sets: the list, and each value that names an item it changed. */
export const listChange =
  (metas: readonly PropMeta[], name: string, edit: ListEdit): PropsChange =>
  (props) => {
    const list = listOf(props[name] ?? null);
    const form = metas.find((meta) => meta.name === name)?.form;
    const next = list && edit(list, form);
    if (!(list && next) || isSame(list, next)) {
      return {};
    }
    // What a component's other lists hold is named by nothing.
    const naming = name === "items" ? metas.filter(({ names }) => names) : [];
    const values = naming.flatMap((meta) => {
      const value = props[meta.name] ?? null;
      const now = renames(list, next, form, meta.names ?? "items");
      const named = value === null ? null : renamedValue(value, meta, now);
      return named === value ? [] : [[meta.name, named] as const];
    });
    return {
      [name]: next.map(({ item }) => item),
      ...Object.fromEntries(values),
    };
  };
