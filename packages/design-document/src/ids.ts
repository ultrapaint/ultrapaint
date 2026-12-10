/**
 * Node ids. A document names every node, so that an operation, a selection, a comment and an
 * agent can point at one; a file written by hand or by an agent may leave ids out, and they are
 * filled in when it is read.
 */
import type { Animation } from "@ultrapaint/contracts/animation";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { childrenOf } from "./tree.ts";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A short id that does not collide with any of `taken`. */
export const makeIdGenerator = (
  taken: Iterable<string> = [],
  random: () => number = Math.random
) => {
  const used = new Set(taken);
  return (prefix = "n"): string => {
    for (;;) {
      let id = `${prefix}_`;
      for (let i = 0; i < 6; i += 1) {
        id += ALPHABET[Math.floor(random() * ALPHABET.length)];
      }
      if (!used.has(id)) {
        used.add(id);
        return id;
      }
    }
  };
};

export type IdGenerator = ReturnType<typeof makeIdGenerator>;

/** The prefix an id of this type starts with: `t_` for text, `r_` for a row. */
export const idPrefix = (type: string): string => {
  switch (type) {
    case "column":
      return "c";
    case "group":
      return "g";
    case "image":
      return "img";
    case "instance":
      return "i";
    case "row":
      return "r";
    case "text":
      return "t";
    case "vector":
      return "v";
    default:
      return "n";
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Fills in the ids a raw document leaves out, and replaces those used twice, before it is
 * decoded. Works on untyped JSON: a node is any object with a string `type`. Returns whether
 * anything changed, so the caller can write the ids back.
 */
export const fillIds = (json: unknown): boolean => {
  const nodes: Record<string, unknown>[] = [];
  const collect = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) {
        collect(item);
      }
      return;
    }
    if (!isRecord(value)) {
      return;
    }
    if (typeof value.type === "string") {
      nodes.push(value);
    }
    for (const key of ["root", "children", "nodes"]) {
      if (key in value) {
        collect(value[key]);
      }
    }
  };
  collect(json);
  const taken = new Set<string>();
  const missing: Record<string, unknown>[] = [];
  for (const node of nodes) {
    if (typeof node.id === "string" && node.id !== "" && !taken.has(node.id)) {
      taken.add(node.id);
    } else {
      missing.push(node);
    }
  }
  const next = makeIdGenerator(taken);
  for (const node of missing) {
    node.id = next(idPrefix(String(node.type)));
  }
  return missing.length > 0;
};

/**
 * A copy of the node with a new id on it and on everything inside it, each told to `renamed`
 * by the id it had, the node before what is inside it. What the copy points at inside itself (a
 * press that plays an animation, the place an animation moves to, a morph's pair) points at the
 * copy of that element; what it points at outside, at the same element as before.
 */
export const withNewIds = (
  node: DesignNode,
  next: IdGenerator,
  renamed?: (from: string, to: string) => void
): DesignNode => {
  const ids = new Map<string, string>();
  const copy = copyWithNewIds(node, next, (from, to) => {
    ids.set(from, to);
    renamed?.(from, to);
  });
  return pointedAtCopies(copy, ids);
};

const copyWithNewIds = (
  node: DesignNode,
  next: IdGenerator,
  renamed: (from: string, to: string) => void
): DesignNode => {
  const copy = { ...node, id: next(idPrefix(node.type)) } as DesignNode;
  renamed(node.id, copy.id);
  const children = childrenOf(node);
  if (children.length === 0 && !("children" in node)) {
    return copy;
  }
  return {
    ...copy,
    children: children.map((child) => copyWithNewIds(child, next, renamed)),
  } as DesignNode;
};

/** The node and everything inside it, each id it points at that `ids` renames renamed. */
const pointedAtCopies = (
  node: DesignNode,
  ids: ReadonlyMap<string, string>
): DesignNode => {
  const id = (old: string) => ids.get(old) ?? old;
  const pose = <T extends { readonly at?: string | undefined }>(p: T): T =>
    p.at === undefined ? p : { ...p, at: id(p.at) };
  const track = (a: Animation): Animation => ({
    ...a,
    ...(a.from && { from: pose(a.from) }),
    ...(a.on && a.on !== "leave" && { on: { press: id(a.on.press) } }),
    ...(a.to && { to: pose(a.to) }),
    ...(a.via && { via: a.via.map(pose) }),
  });
  const { animation, pageChange } = node;
  const out = {
    ...node,
    ...(animation && {
      animation: Array.isArray(animation)
        ? animation.map(track)
        : track(animation as Animation),
    }),
    ...(pageChange?.pairs && {
      pageChange: {
        ...pageChange,
        pairs: Object.fromEntries(
          Object.entries(pageChange.pairs).map(([from, to]) => [id(from), to])
        ),
      },
    }),
  } as DesignNode;
  const children = childrenOf(node);
  return children.length === 0
    ? out
    : ({
        ...out,
        children: children.map((child) => pointedAtCopies(child, ids)),
      } as DesignNode);
};
