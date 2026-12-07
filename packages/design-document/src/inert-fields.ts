/**
 * Inert fields: what an agent's operations set that did nothing to the page, each with why, so
 * that it is told rather than left to believe the page shows it. A field its node's type does not
 * have (dropped when the document is written), a stack's gap or wrap with at most one node to
 * space, a breakpoint's value that is the node's own, a value the node already had, a `null` on
 * a field it did not have, an `x` or a `y` on a node no group places. A layer of an instance,
 * updated or set in the overrides of an instance put in, is judged as its instance draws it
 * (`layerOf`): its main component's layer with the instance override laid over it. Reported,
 * never refused: the operations apply as they are.
 */
import {
  type DesignNode,
  NODE_FIELDS,
  type NodeFields,
} from "@ultrapaint/contracts/document";
import { strayOfSides } from "./border.ts";
import {
  type DrawnLayer,
  instanceLayerOf,
  layerIdOf,
} from "./instance-layers.ts";
import type { Found } from "./ops.ts";
import {
  childrenOf,
  findNode,
  findPath,
  isRecord,
  sameJson,
  walk,
} from "./tree.ts";

/** A field an operation set that did nothing: `at.md.gap` for a breakpoint's. */
export interface InertField {
  readonly field: string;
  readonly id: string;
  readonly why: string;
}

/** A layer of an instance as drawn on the tree the call leaves, by its id; null where it cannot be. */
export type LayerOf = (id: string) => DrawnLayer | null;

const STACKS = new Set(["page", "row", "column"]);
const SPACING = new Set(["gap", "wrap"]);

const fieldsOf = (type: string | undefined): NodeFields | undefined =>
  type === undefined
    ? undefined
    : (NODE_FIELDS as Record<string, NodeFields | undefined>)[type];

/** Why a node of this kind keeps no such field, own or at a breakpoint, if it keeps none. */
const lacks = (
  kind: string | undefined,
  what: string,
  key: string,
  at: string | undefined
): string | null => {
  const fields = fieldsOf(kind);
  if (fields === undefined) {
    return null;
  }
  if (at === undefined ? fields.own.has(key) : fields.at.has(key)) {
    return null;
  }
  return at !== undefined && fields.own.has(key)
    ? `${what} has no ${key} at a breakpoint`
    : `${what} has no ${key}`;
};

/** Why setting the value changed nothing on the node as the operation found it. */
const unchanged = (
  fields: Readonly<Record<string, unknown>> | undefined,
  key: string,
  value: unknown,
  at: string | undefined
): string | null => {
  if (fields === undefined) {
    return null;
  }
  const over =
    at === undefined
      ? fields
      : (fields.at as Record<string, unknown> | undefined)?.[at];
  const held = isRecord(over) ? over[key] : undefined;
  if (value === null) {
    return held === undefined
      ? `it has no ${key}${at === undefined ? "" : ` at ${at}`} to take off`
      : null;
  }
  return sameJson(held, value) ? "already set to that" : null;
};

/**
 * Why a breakpoint's value changes nothing on the node as the call leaves it: it is the value
 * the node already has there, its own (ADR 0011, mobile-first), and no smaller breakpoint
 * (`order`, the design system's, smallest first) sets the field otherwise. One that brings the
 * own value back above a smaller breakpoint's does something.
 */
const sameAsOwn = (
  fields: Readonly<Record<string, unknown>> | null,
  key: string,
  at: string | undefined,
  order: readonly string[]
): string | null => {
  // A breakpoint the design system does not name is not judged: what is below it is unknown.
  if (!fields || at === undefined || !order.includes(at)) {
    return null;
  }
  const own = fields[key];
  const breakpoints = (fields.at ?? {}) as Record<
    string,
    Record<string, unknown> | undefined
  >;
  const over = breakpoints[at]?.[key];
  // The value from below: the nearest smaller breakpoint's that sets the field, or the own.
  const below = order
    .slice(0, order.indexOf(at))
    .toReversed()
    .map((name) => breakpoints[name]?.[key])
    .find((value) => value !== undefined);
  return own !== undefined &&
    over !== undefined &&
    sameJson(own, over) &&
    (below === undefined || sameJson(below, own))
    ? `the same as its own ${key}`
    : null;
};

/** Why a gap or a wrap spaces nothing: its stack holds one node or none as the call leaves it. */
const unspaced = (node: DesignNode | null, key: string): string | null => {
  if (node === null || !SPACING.has(key) || !STACKS.has(node.type)) {
    return null;
  }
  const count = childrenOf(node).length;
  return count > 1
    ? null
    : `the ${node.type} holds ${count === 0 ? "nothing" : "one node"}: ${key} needs two`;
};

/**
 * Why a position places nothing (ADR 0009): only a group places its children at their `x` and
 * `y`, besides the canvas's top level.
 */
const unplaced = (
  parent: DesignNode | undefined,
  key: string
): string | null =>
  (key === "x" || key === "y") &&
  parent !== undefined &&
  parent.type !== "group"
    ? `its parent is a ${parent.type === "instance" ? "component" : parent.type}: only a group places a node at x and y`
    : null;

/**
 * Why a border side by side draws a colour or a width of its own on no side (ADR 0009): its sides
 * each take theirs.
 */
const strayBorder = (key: string, value: unknown): string | null =>
  key === "border" && strayOfSides(value).length > 0
    ? 'a border side by side takes its color and width on each side: {"bottom": {"color", "width"}}'
    : null;

/** A field an operation set: at a breakpoint, or inside a whole `at` it set at once. */
interface Setting {
  readonly at: string | undefined;
  /** Set inside a whole `at`: what the breakpoint held before is replaced, not compared. */
  readonly inner: boolean;
  readonly key: string;
  readonly value: unknown;
}

/** The fields a `set` (or a node put in) sets, a whole `at` also read breakpoint by breakpoint. */
const settingsOf = (
  set: Readonly<Record<string, unknown>>,
  at: string | undefined
): Setting[] =>
  Object.entries(set).flatMap(([key, value]): Setting[] => {
    if (value === undefined) {
      return [];
    }
    const own = { at, inner: false, key, value };
    if (at !== undefined || key !== "at" || !isRecord(value)) {
      return [own];
    }
    return [
      own,
      ...Object.entries(value).flatMap(([name, fields]) =>
        Object.entries(isRecord(fields) ? fields : {}).map(([inner, v]) => ({
          at: name,
          inner: true,
          key: inner,
          value: v,
        }))
      ),
    ];
  });

const fieldName = ({ at, key }: Setting) =>
  at === undefined ? key : `at.${at}.${key}`;

/**
 * Why a layer's breakpoint value changes nothing: the value its main component already sets at
 * that breakpoint, where its instance override held no other there before (`held`), or, where
 * the main component sets none there, the value the layer has as its own as drawn
 * (`sameAsOwn`). A main component's value otherwise at that breakpoint is the override's to beat.
 */
const sameAtBreakpoint = (
  { drawn, main }: DrawnLayer,
  held: Readonly<Record<string, unknown>> | undefined,
  key: string,
  at: string | undefined,
  order: readonly string[]
): string | null => {
  const mainAt =
    at !== undefined && order.includes(at) ? valueAt(main, at, key) : undefined;
  if (at === undefined || mainAt === undefined) {
    return sameAsOwn(asFields(drawn), key, at, order);
  }
  const value = valueAt(drawn, at, key);
  const before = held === undefined ? undefined : valueAt(held, at, key);
  // The override held another value there: bringing back the main component's changes it.
  if (before !== undefined && !sameJson(before, value)) {
    return null;
  }
  return sameJson(value, mainAt)
    ? `its main component already sets that at ${at}`
    : null;
};

/** A node's value of `key` at the breakpoint `at`. */
const valueAt = (
  node: DesignNode | Readonly<Record<string, unknown>>,
  at: string,
  key: string
): unknown =>
  (
    node.at as Record<string, Record<string, unknown> | undefined> | undefined
  )?.[at]?.[key];

/** What a field is judged on: a node of the document, or a layer of an instance as drawn. */
interface Target {
  /** A layer's instance override as the update found it: what it held before. */
  readonly held?: Readonly<Record<string, unknown>> | undefined;
  readonly kind: string | undefined;
  /** The layer as drawn, for a layer its main component could be read for. */
  readonly layer: DrawnLayer | null;
  readonly node: DesignNode | null;
  /** The node's parent on the page the call leaves; undefined for a layer or the root. */
  readonly parent?: DesignNode | undefined;
  /** How the answer names its kind: `a row`, `a text layer`. */
  readonly what: string;
}

/**
 * Why a field set on a node or a layer did nothing, once what it held before is judged
 * (`before`): one rule for both, a layer judged as its instance draws it.
 */
const reasonOf = (
  { held, kind, layer, node, parent, what }: Target,
  { at, key, value }: Setting,
  before: string | null,
  order: readonly string[]
): string | null =>
  lacks(kind, what, key, at) ??
  before ??
  (layer
    ? sameAtBreakpoint(layer, held, key, at, order)
    : sameAsOwn(asFields(node), key, at, order)) ??
  unspaced(node, key) ??
  unplaced(parent, key) ??
  strayBorder(key, value);

/** What a node of the document is judged on, on the page the call leaves. */
const ofNode = (after: DesignNode, id: string): Target => {
  const path = findPath(after, id);
  const node = path?.at(-1) ?? null;
  return {
    kind: node?.type,
    layer: null,
    node,
    parent: path?.at(-2),
    what: `a ${node?.type}`,
  };
};

/** What a layer is judged on: as drawn, or by its kind alone where it cannot be drawn. */
const ofLayer = (
  layer: DrawnLayer | null,
  kind: string | undefined,
  held?: Readonly<Record<string, unknown>>
): Target => {
  const drawnKind = layer?.drawn.type ?? kind;
  return {
    held,
    kind: drawnKind,
    layer,
    node: layer?.drawn ?? null,
    what: `a ${drawnKind} layer`,
  };
};

/** Why a field an update set did nothing; a `null` only for what it found to take off. */
const updateWhy = (
  target: Target,
  fields: Found["fields"],
  setting: Setting,
  order: readonly string[]
): string | null => {
  const { at, inner, key, value } = setting;
  const before = inner ? null : unchanged(fields, key, value, at);
  return value === null ? before : reasonOf(target, setting, before, order);
};

const asFields = (node: DesignNode | null) =>
  node as unknown as Readonly<Record<string, unknown>> | null;

/**
 * The kind a layer of an instance is drawn as where its main component cannot be read: its
 * instance override's, or the kind the update found.
 */
const layerKind = (
  after: DesignNode,
  id: string,
  main: string | undefined
): string | undefined => {
  const way = instanceLayerOf(id);
  const instance = way === null ? null : findNode(after, way.instance);
  const own =
    instance?.type === "instance" && way !== null
      ? instance.overrides?.[way.layer]?.type
      : undefined;
  return typeof own === "string" ? own : main;
};

/** A field an operation set, by the id it has on the page, with why it did nothing. */
interface Judgement {
  readonly field: string;
  readonly id: string;
  readonly why: string | null;
}

/**
 * The fields set inside the overrides of an instance put in (`given`, as the agent wrote it),
 * each by its layer's id on the page: judged as an update of the layer is, nothing having been
 * there before. A layer `layerOf` cannot draw is not judged.
 */
const overridesJudged = (
  given: DesignNode,
  node: DesignNode,
  layerOf: LayerOf,
  order: readonly string[]
): Judgement[] =>
  given.type === "instance" && node.type === "instance"
    ? Object.entries(given.overrides ?? {}).flatMap(([key, over]) => {
        const id = layerIdOf(node.id, key);
        const layer = layerOf(id);
        return layer === null || !isRecord(over)
          ? []
          : settingsOf(over, undefined).map((s) => ({
              field: fieldName(s),
              id,
              why:
                s.value === null
                  ? null
                  : reasonOf(ofLayer(layer, undefined), s, null, order),
            }));
      })
    : [];

/** What one operation set that did nothing, each field with why, or `null` where it did. */
const judged = (
  entry: Found,
  after: DesignNode,
  order: readonly string[],
  layerOf: LayerOf
): Judgement[] => {
  const { op } = entry;
  if (op.op === "insert" || op.op === "replace") {
    // A node put in, by the id it has on the page, judged on the page the call leaves.
    return Array.from(entry.placed ? walk(entry.placed) : []).flatMap(
      (given) => {
        const target = ofNode(after, given.id);
        const { node } = target;
        return node === null
          ? []
          : [
              ...settingsOf(asFields(given) ?? {}, undefined).map((s) => ({
                field: fieldName(s),
                id: node.id,
                why: reasonOf(target, s, null, order),
              })),
              ...overridesJudged(given, node, layerOf, order),
            ];
      }
    );
  }
  if (op.op !== "update") {
    return [];
  }
  const settings = settingsOf(op.set, op.at);
  const target = entry.layer
    ? ofLayer(
        layerOf(op.id),
        layerKind(after, op.id, entry.layer.kind),
        entry.fields
      )
    : ofNode(after, op.id);
  return settings.map((s) => ({
    field: fieldName(s),
    id: op.id,
    why: updateWhy(target, entry.fields, s, order),
  }));
};

/**
 * Each field the operations set that did nothing, in their order, once: an update's judged
 * against the node as it found it for a value it already had, and on the tree the call leaves
 * (`after`) for the rest; a node an insert or a replace put in by the ids it has on the page.
 */
export const inertFields = (
  found: readonly Found[],
  after: DesignNode,
  /** The design system's breakpoints, smallest first: what a breakpoint's value is judged by. */
  order: readonly string[],
  /** Each layer of an instance in `after` as drawn (`drawnLayerOf`), null where it cannot be. */
  layerOf: LayerOf
): InertField[] => {
  const inert = new Map<string, InertField>();
  for (const { field, id, why } of found.flatMap((f) =>
    judged(f, after, order, layerOf)
  )) {
    if (why !== null) {
      inert.set(`${id}\u0000${field}\u0000${why}`, { field, id, why });
    }
  }
  return [...inert.values()];
};
