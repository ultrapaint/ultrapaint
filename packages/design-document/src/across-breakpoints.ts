/**
 * One node out of what a layer is at each breakpoint (ADR 0011, ADR 0015): a field set where it
 * changes from the smaller width, and where it no longer holds, the value that draws the same as
 * none. What an instance draws with its properties at each breakpoint becomes one tree with it
 * (`detachedOf`).
 */
import type { DesignNode, TextNode } from "@ultrapaint/contracts/document";
import {
  type Breakpoint,
  FIXED_FIELDS,
  resolveAtBreakpoint,
} from "./breakpoints.ts";
import { type ParentPlace, placeOf } from "./css.ts";
import { hasRuns } from "./text-runs.ts";
import { isToken } from "./tokens.ts";
import { childrenOf, isRecord, sameJson } from "./tree.ts";

type Fields = Record<string, unknown>;

/** A width a node is drawn at: the base (null) or a breakpoint, and where the node sits there. */
export interface Level {
  readonly name: string | null;
  readonly place: ParentPlace;
}

/** A layer as it is at one width. */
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
 * What a field of a node is set to at a breakpoint where it no longer holds, as `node` is drawn
 * there: a breakpoint can replace a field, never take it away. Undefined where no value draws the
 * same as none (a text style, a tint, what its component gives an instance).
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

/** An instance's props with those of the smaller width it no longer sets given back (`null`). */
const withPropsBelow = (props: unknown, below: unknown): Fields => ({
  ...Object.fromEntries(
    Object.keys(isRecord(below) ? below : {}).map((key) => [key, null])
  ),
  ...(props as Fields | undefined),
});

/** The values of a field at each level, none left where a smaller width has one. */
const heldValues = (
  field: string,
  drawn: readonly LayerAt[],
  values: readonly unknown[]
): unknown[] => {
  let below: unknown;
  return drawn.map(({ node, place }, i) => {
    const value = values[i];
    if (below !== undefined && field === "props") {
      below = withPropsBelow(value, below);
    } else if (value === undefined && below !== undefined) {
      below = asNone(field, node, place) ?? below;
    } else {
      below = value;
    }
    return below;
  });
};

const without = (fields: Fields, taken: ReadonlyMap<string, unknown>): Fields =>
  Object.fromEntries(Object.entries(fields).filter(([key]) => !taken.has(key)));

/** What a field is set to at a breakpoint over the smaller width's: of props, those that change. */
const changeFrom = (field: string, below: unknown, value: unknown) =>
  field === "props" && isRecord(below) && isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(([key, v]) => !sameJson(v, below[key]))
      )
    : value;

/**
 * A node with some of its fields drawn with these values, one at each level: the base's its own,
 * a breakpoint's in its `at` where it changes. `drawn` is the node at each level, which says what
 * stands for a value that no longer holds. What the node sets at a breakpoint that is none of
 * the levels stays.
 */
export const setAcross = (
  node: DesignNode,
  fields: ReadonlyMap<string, readonly unknown[]>,
  drawn: readonly LayerAt[]
): DesignNode => {
  if (fields.size === 0) {
    return node;
  }
  const { at: had, ...own } = node as DesignNode & {
    at?: Record<string, Fields>;
  };
  const names = new Set(drawn.map(({ name }) => name));
  const at = Object.fromEntries(
    Object.entries(had ?? {}).map(([name, set]) => [
      name,
      names.has(name) ? without(set, fields) : set,
    ])
  );
  const out = without(own, fields);
  for (const [field, values] of fields) {
    const held = heldValues(field, drawn, values);
    let below: unknown;
    for (const [i, { name }] of drawn.entries()) {
      const value = held[i];
      if (value !== undefined && !sameJson(below, value)) {
        if (name === null) {
          out[field] = value;
        } else {
          at[name] = { ...at[name], [field]: changeFrom(field, below, value) };
        }
      }
      below = value;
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

/** A field as a node sets it: its own and at each breakpoint. */
const settingOf = (node: DesignNode, field: string): readonly unknown[] => [
  (node as unknown as Fields)[field],
  Object.fromEntries(
    Object.entries((node.at ?? {}) as Record<string, Fields>).map(
      ([name, set]) => [name, set[field]]
    )
  ),
];

/** The fields that are not set alike in every version of a layer, but for those no breakpoint sets. */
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
  versions: readonly [LayerAt, ...LayerAt[]],
  breakpoints: readonly Breakpoint[]
): DesignNode => {
  const [{ node: first }] = versions;
  const nodes = versions.map(({ node }) => node);
  if (nodes.every((node) => sameJson(node, first))) {
    return first;
  }
  const drawn = versions.map((version) => ({
    ...version,
    node: resolveAtBreakpoint(version.node, breakpoints, version.name),
  }));
  const fields = new Map(
    fieldsApart(nodes).map((field) => [
      field,
      drawn.map(({ node }) => (node as unknown as Fields)[field]),
    ])
  );
  const own = setAcross(first, fields, drawn);
  const inside = drawn.map(({ name, node, place }, i) => ({
    children: childrenOf(nodes[i] ?? first),
    name,
    place: placeOf(node, place),
  }));
  const children = childrenOf(first).map((child, n) => {
    const [base, ...larger] = inside.map((level) => ({
      name: level.name,
      node: level.children[n] ?? child,
      place: level.place,
    }));
    return base ? treeAcross([base, ...larger], breakpoints) : child;
  });
  return children.length > 0 ? ({ ...own, children } as DesignNode) : own;
};
