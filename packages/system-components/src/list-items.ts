/**
 * How the items of a list are read by their labels (ADR 0015): headings and separators among them, and
 * the names a Tree's and a Waterfall's go by. The views draw by it and the inspector edits by it.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { ItemDetail, ListForm } from "@ultrapaint/contracts/catalogue";

/** The item that is a line between its neighbours. */
export const SEPARATOR = "-";

/** The title an item gives the section it starts (`File:`); empty for one that starts none. */
export const titleOf = (label: string) =>
  label.endsWith(":") ? label.slice(0, -1).trim() : "";

export type ItemKind = "item" | "heading" | "separator";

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

/** An item that says more than its label. */
export const isDetailed = (
  item: JsonValue
): item is { readonly [key: string]: JsonValue } =>
  typeof item === "object" && item !== null && !Array.isArray(item);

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

/** The names a Tree's path goes through. */
export const namesOf = (path: string) =>
  path.split("/").map((name) => name.trim());
/** A path without the slashes and spaces around its names. */
export const pathOf = (path: string) => namesOf(path).filter(Boolean).join("/");

/** What parts a span's name from that of the one it is in: spaced, for a request has slashes of its own. */
export const INSIDE = " / ";
const INSIDE_RE = /\s+\/\s+/;
export const wholeName = (name: string) =>
  name.trim().split(INSIDE_RE).filter(Boolean).join(INSIDE);

/** What each span is named by, given their whole names: a number after it where another before it has the same. */
export const spanNames = (names: readonly string[]): string[] => {
  const listed = new Set(names);
  const known = new Set<string>();
  return names.map((name) => {
    let value = name;
    // Never the name another span is listed by.
    for (
      let count = 2;
      known.has(value) || (value !== name && listed.has(value));
      count += 1
    ) {
      value = `${name} (${count})`;
    }
    known.add(value);
    return value;
  });
};

/** A label as the others are compared with: by its path or whole name where items go inside one another. */
export const nameOf = (label: string, inside?: ListForm["inside"]) => {
  if (inside === "/") {
    return pathOf(label);
  }
  return inside === INSIDE ? wholeName(label) : label;
};

/**
 * What a value names each item by, for the labels of a list: the first of a label has it, and
 * null is one no value can name.
 */
export const itemNames = (
  labels: readonly string[],
  inside?: ListForm["inside"]
): (string | null)[] => {
  const names = labels.map((label) => nameOf(label, inside));
  if (inside === INSIDE) {
    const given = spanNames(names.filter(Boolean));
    return names.map((name) => (name ? (given.shift() ?? null) : null));
  }
  return names.map((name, at) =>
    name && names.indexOf(name) === at ? name : null
  );
};
