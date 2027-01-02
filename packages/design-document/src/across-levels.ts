/**
 * One node out of what a layer is at each level (ADR 0011, ADR 0015): the base, each breakpoint,
 * and each variant of the component it is in. A field is set where it changes from what holds
 * below, and where it no longer holds, to the value that draws the same as none. What an instance
 * draws with its properties at each level becomes one tree with it (`detachedOf`).
 */
import type { DesignNode, TextNode } from "@ultrapaint/contracts/document";
import { FIXED_FIELDS, resolveHolding } from "./breakpoints.ts";
import { type ParentPlace, placeOf } from "./css.ts";
import { hasRuns } from "./text-runs.ts";
import { isToken } from "./tokens.ts";
import { childrenOf, isRecord, sameJson } from "./tree.ts";

type Fields = Record<string, unknown>;

/**
 * What a node is drawn at: the base, a breakpoint over the smaller ones, a variant over the base,
 * or two of them at once. Levels come in the order they are laid, each after those below it, and
 * two at once right after the later of the two.
 */
export interface Level {
  /** The keys of `at` that hold, in the order they are laid; none at the base. */
  readonly holds: readonly string[];
  /** What it is written under: a key of `at`, null for the node's own; left out for two at once. */
  readonly name?: string | null | undefined;
  /** Where the node sits there. */
  readonly place: ParentPlace;
}

/** A layer as it is at one level. */
export interface LayerAt extends Level {
  readonly node: DesignNode;
}

/** The value of a field that draws the same as none, whatever the node is. */
const NONE: Readonly<Record<string, unknown>> = {
  align: "start",
  backdropBlur: "none",
  border: { width: 0 },
  case: "none",
  clip: false,
  color: "inherit",
  crossAlign: "stretch",
  gap: 0,
  hidden: false,
  lines: "all",
  margin: 0,
  maxHeight: "none",
  opacity: 1,
  order: 0,
  origin: "center",
  padding: 0,
  radius: 0,
  rotate: 0,
  scale: 1,
  shadow: "none",
  stroke: "none",
  strokeAlign: "center",
  strokeCap: "butt",
  strokeDash: [],
  strokeJoin: "miter",
  strokeWidth: 1,
  textWrap: "wrap",
  wrap: false,
};

/** The look nearly every component gives itself: an instance set to none of it would lose that. */
const GIVEN_BY_COMPONENT = new Set(["fill", "padding", "radius"]);

/** The type settings a text takes from around it, unless its text style says them. */
const INHERITED = new Set(["font", "lineHeight", "size", "tracking", "weight"]);

/** An image drawn as its shape filled with a tint. */
const isTinted = (node: DesignNode) =>
  node.type === "image" && node.tint !== undefined;

/**
 * The size that lays a node out in a row or a column as no size does. There is none for a vector,
 * which has its drawing's, for a text's width along a row, which would no longer wrap, nor for a
 * width in a parent of another kind.
 */
const sizeAsNone = (
  axis: "height" | "width",
  node: DesignNode,
  { across, parent }: ParentPlace
) => {
  if (node.type === "vector") {
    return;
  }
  if (parent !== "row" && parent !== "column") {
    return axis === "height" ? "hug" : undefined;
  }
  if ((parent === "row") === (axis === "width")) {
    return axis === "width" && node.type === "text" ? undefined : "hug";
  }
  return across === undefined || across === "stretch" ? "fill" : "hug";
};

/** A minimum that holds no more: none, or what a node that fills its stack has without one. */
const minAsNone = (fills: boolean) => (fills ? 0 : "auto");

/** The fields whose value for none hangs on the node, or on where it sits. */
const NONE_OF: Readonly<
  Record<string, (node: DesignNode, place: ParentPlace) => unknown>
> = {
  fill: ({ type }) => (type === "vector" ? "currentColor" : "transparent"),
  fit: (node) => (isTinted(node) ? "contain" : "cover"),
  height: (node, place) => sizeAsNone("height", node, place),
  maxWidth: ({ type }) => (type === "image" ? "100%" : "none"),
  // A page's is the larger of its own and the screen's, which takes a length.
  minHeight: ({ height, type }, { parent }) =>
    minAsNone(type === "page" || (parent === "column" && height === "fill")),
  minWidth: ({ width }, { parent }) =>
    minAsNone(parent === "row" && width === "fill"),
  width: (node, place) => sizeAsNone("width", node, place),
};

/** A text's own setting given back to what is around it; none under a text style, which says it. */
const inheritedAsNone = (field: string, node: TextNode) =>
  // A size token brings a line height of its own.
  node.textStyle === undefined &&
  !(field === "lineHeight" && isToken(node.size))
    ? "inherit"
    : undefined;

/**
 * What a field of a node is set to at a level where it no longer holds, as `node` is drawn there:
 * a key of `at` can replace a field, never take it away. Undefined where no value draws the same
 * as none (a text style, a tint, what its component gives an instance).
 */
export const asNone = (
  field: string,
  node: DesignNode,
  place: ParentPlace
): unknown => {
  if (node.type === "instance" && GIVEN_BY_COMPONENT.has(field)) {
    return;
  }
  if (node.type === "text" && INHERITED.has(field)) {
    return inheritedAsNone(field, node);
  }
  return NONE_OF[field]?.(node, place) ?? NONE[field];
};

/** Whether a field is written under a name even where the value below it is the same. */
type Said = (field: string, name: string, value: unknown) => boolean;

/**
 * What a field (or one prop, whose none is `noneAt`'s) is set to, and under which names, for a
 * node to be drawn with `values`, one at each level: where it changes from what holds below, or is
 * `said`. Where the later of two at once would let the other's value show and the canvas does not,
 * the later says its own: `quiet` from `md` is written over a base that is quiet, for the variant
 * that is loud.
 */
const writesOf = (
  values: readonly unknown[],
  drawn: readonly Level[],
  noneAt: (level: number) => unknown,
  isSaid: (name: string, value: unknown) => boolean
): ReadonlyMap<string | null, unknown> => {
  const set = new Map<string | null, unknown>();
  // The last level with a name, which the two at once after it are laid with.
  let later: { readonly i: number; readonly name: string | null } | undefined;
  // A null is a value: it gives a prop back to the component.
  const given = (i: number) =>
    values[i] === undefined ? noneAt(i) : values[i];
  for (const [i, { holds, name }] of drawn.entries()) {
    const under = set.get(holds.findLast((key) => set.has(key)) ?? null);
    // A field nothing has set yet needs no none. One that no longer holds takes it, and stays as it
    // is where no value draws as none.
    const held = under === undefined ? values[i] : given(i);
    const value = held === undefined ? under : held;
    const isChange = value !== undefined && !sameJson(under, value);
    if (name !== undefined) {
      later = { i, name };
      const isSet = value !== undefined && name !== null;
      if (isChange || (isSet && isSaid(name, value))) {
        set.set(name, value);
      }
    } else if (isChange && later && sameJson(given(i), given(later.i))) {
      set.set(later.name, given(later.i));
    }
  }
  return set;
};

/** What a field of a layer is set to for it to be drawn with `values` (`writesOf`). */
export const fieldAcross = (
  field: string,
  values: readonly unknown[],
  drawn: readonly LayerAt[],
  said: Said = () => false
): ReadonlyMap<string | null, unknown> =>
  writesOf(
    values,
    drawn,
    (i) => {
      const level = drawn[i];
      return level && asNone(field, level.node, level.place);
    },
    (name, value) => said(field, name, value)
  );

const without = (fields: Fields, taken: ReadonlyMap<string, unknown>): Fields =>
  Object.fromEntries(Object.entries(fields).filter(([key]) => !taken.has(key)));

/** What is laid under one name over the fields a node sets there already. */
type Write = readonly [
  name: string | null,
  lay: (into: Fields) => Readonly<Fields>,
];

/** What an instance's props are set to for it to be drawn with `values`: those that change. */
const propWrites = (
  values: readonly unknown[],
  drawn: readonly LayerAt[]
): readonly Write[] => {
  const props = values.map((value) => (isRecord(value) ? value : {}));
  const settings = Array.from(new Set(props.flatMap(Object.keys)), (prop) => {
    const given = props.map((at) => at[prop]);
    const set = writesOf(
      given,
      drawn,
      // Given back to the component, which a prop set to null is.
      () => null,
      () => false
    );
    return [prop, set] as const;
  });
  const writes = drawn.flatMap(({ name }) =>
    settings.flatMap(([prop, set]): Write[] => {
      if (name === undefined || !set.has(name)) {
        return [];
      }
      const value = set.get(name);
      return [
        [
          name,
          ({ props: had }) => ({
            props: { ...(had as Fields), [prop]: value },
          }),
        ],
      ];
    })
  );
  // The base's are written anew, an empty `props` kept as one.
  return isRecord(values[0])
    ? [[null, () => ({ props: {} })], ...writes]
    : writes;
};

/**
 * A node with some of its fields drawn with these values, one at each level: the base's its own,
 * the others' in its `at` where it changes, of an instance's props those that do. `drawn` is the
 * node at each level, which says what stands for a value that no longer holds. What the node sets
 * under a name that is none of the levels' stays. `said` is `writesOf`'s.
 */
export const setAcross = (
  node: DesignNode,
  fields: ReadonlyMap<string, readonly unknown[]>,
  drawn: readonly LayerAt[],
  said?: Said
): DesignNode => {
  if (fields.size === 0) {
    return node;
  }
  const { at: had, ...own } = node as DesignNode & {
    at?: Record<string, Fields>;
  };
  const names = new Set(drawn.map(({ name }) => name));
  const at: Record<string, Fields> = Object.fromEntries(
    Object.entries(had ?? {}).map(([name, set]) => [
      name,
      names.has(name) ? without(set, fields) : set,
    ])
  );
  const out = without(own, fields);
  const writes = Array.from(fields).flatMap(([field, values]) =>
    field === "props"
      ? propWrites(values, drawn)
      : Array.from(
          fieldAcross(field, values, drawn, said),
          ([name, value]): Write => [name, () => ({ [field]: value })]
        )
  );
  for (const [name, lay] of writes) {
    if (name === null) {
      Object.assign(out, lay(out));
    } else {
      at[name] = { ...at[name], ...lay(at[name] ?? {}) };
    }
  }
  const kept = Object.entries(at).filter(
    ([, set]) => Object.keys(set).length > 0
  );
  return {
    ...out,
    ...(kept.length > 0 && { at: Object.fromEntries(kept) }),
  } as unknown as DesignNode;
};

/** A field as a node sets it: its own and under each key of its `at`. */
const settingOf = (node: DesignNode, field: string): readonly unknown[] => [
  (node as unknown as Fields)[field],
  Object.fromEntries(
    Object.entries((node.at ?? {}) as Record<string, Fields>).map(
      ([name, set]) => [name, set[field]]
    )
  ),
];

/** The fields that are not set alike in every version of a layer, but for those no `at` sets. */
const fieldsApart = (versions: readonly DesignNode[]): string[] => {
  const [first] = versions;
  const names = new Set(
    versions.flatMap((node) => [
      ...Object.keys(node),
      ...Object.values((node.at ?? {}) as Record<string, Fields>).flatMap(
        (set) => Object.keys(set)
      ),
    ])
  );
  return first === undefined
    ? []
    : Array.from(names).filter(
        (field) =>
          !(
            FIXED_FIELDS.has(field) ||
            // Its runs are drawn, whatever its text says.
            (field === "text" && hasRuns(first)) ||
            versions.every((node) =>
              sameJson(settingOf(node, field), settingOf(first, field))
            )
          )
      );
};

/**
 * One tree out of what it is at each level (`versions`, the base first), which have the same
 * layers, each with the same id. A field every version sets alike is left as it is.
 */
export const treeAcross = (
  versions: readonly [LayerAt, ...LayerAt[]]
): DesignNode => {
  const [{ node: first }] = versions;
  const nodes = versions.map(({ node }) => node);
  if (nodes.every((node) => sameJson(node, first))) {
    return first;
  }
  const drawn = versions.map((version) => ({
    ...version,
    node: resolveHolding(version.node, version.holds),
  }));
  const fields = new Map(
    fieldsApart(nodes).map((field) => [
      field,
      drawn.map(({ node }) => (node as unknown as Fields)[field]),
    ])
  );
  const own = setAcross(first, fields, drawn);
  const inside = drawn.map(({ holds, name, node, place }, i) => ({
    children: childrenOf(nodes[i] ?? first),
    level: { holds, name, place: placeOf(node, place) },
  }));
  const children = childrenOf(first).map((child, n) => {
    const [base, ...over] = inside.map((around) => ({
      ...around.level,
      node: around.children[n] ?? child,
    }));
    return base ? treeAcross([base, ...over]) : child;
  });
  return children.length > 0 ? ({ ...own, children } as DesignNode) : own;
};
