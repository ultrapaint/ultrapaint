/**
 * An app component's instance and its component's root, which are one box on the page (ADR 0015):
 * the instance says where it sits, and the root may set a size, a margin, an order or `hidden` of
 * its own. The canvas lays the instance's style over the root's, each at the breakpoint drawn. The
 * HTML writes that (`declarationsOver`), and a detached instance is the one node that comes
 * closest to it at every breakpoint (`detachedOf`), both reading what stays of the root's off the
 * same styles (`leftInForce`).
 */
import type { AppComponentFile } from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import type { Declarations } from "@ultrapaint/contracts/node-style";
import {
  expandAppInstance,
  PLACEMENT,
  placementOf,
  unplaced,
} from "./app-components.ts";
import { type Breakpoint, resolveAtBreakpoint, upTo } from "./breakpoints.ts";
import {
  declarationsOf,
  makeStyleContext,
  type ParentPlace,
  type StyleContext,
  sidesOf,
} from "./css.ts";
import { type IdGenerator, idPrefix } from "./ids.ts";
import { FREE, type PlaceByBreakpoint, placeAt } from "./parent-place.ts";
import { walk } from "./tree.ts";

type Fields = Record<string, unknown>;

const MARGINS = ["marginTop", "marginRight", "marginBottom", "marginLeft"];

/** A style with its margin side by side, where it sets every side at once. */
const marginBySide = (style: Declarations): Declarations => {
  if (!("margin" in style)) {
    return style;
  }
  const { margin, ...rest } = style;
  const { bottom, left, right, top } = sidesOf(margin);
  return Object.fromEntries([
    ...Object.entries(rest),
    ...[top, right, bottom, left].map((side, n) => [MARGINS[n], side]),
  ]);
};

/**
 * The declarations of a style that another laid over it leaves in force. A margin on every side
 * at once takes each side's, and one on some sides leaves the others.
 */
const leftInForce = (under: Declarations, over: Declarations): Declarations => {
  const sides = MARGINS.some((side) => side in over);
  return Object.fromEntries(
    Object.entries(sides ? marginBySide(under) : under).filter(
      ([property]) =>
        !(property in over || (MARGINS.includes(property) && "margin" in over))
    )
  );
};

/**
 * What an instance is drawn with at a breakpoint, as the canvas does: its own declarations in its
 * parent place, over those of the root it draws, which has none. The nodes are the instance, then
 * its component's root, then that one's own where the root is an instance too.
 */
export const declarationsOver = (
  [instance, ...roots]: readonly [DesignNode, ...DesignNode[]],
  styles: StyleContext,
  place: ParentPlace
): Declarations => {
  let over = declarationsOf(instance, { ...styles, ...place });
  for (const root of roots) {
    const under = declarationsOf(root, { ...styles, ...FREE });
    over = { ...leftInForce(under, over), ...over };
  }
  return over;
};

/** Reads which properties a field declares; a value is never read, so no token has to be known. */
const ANY_TOKENS = makeStyleContext(null);

/** What one field of a node declares where it sits. */
const declaredBy = (field: string, value: unknown, place: ParentPlace) =>
  declarationsOf(
    { children: [], id: "", type: "group", [field]: value } as DesignNode,
    { ...ANY_TOKENS, ...place }
  );

/**
 * A field of where a detached instance sits: the instance's, unless what the root sets stays in
 * force on the canvas under it (a fixed width under `fill` across a column, `hidden` under an
 * instance that shows). `over` is what the instance declares where it sits.
 */
const fieldInForce = (
  field: string,
  root: unknown,
  instance: unknown,
  over: Declarations,
  place: ParentPlace
): unknown => {
  if (root === undefined) {
    return instance;
  }
  if (field === "margin" && typeof instance === "object") {
    return { ...sidesOf(root as never), ...instance };
  }
  const drawn = declaredBy(field, root, FREE);
  if (Object.keys(drawn).length === 0) {
    // The root has no place: a position of its own, which only a group gives, is never drawn.
    const isPosition = Object.keys(declaredBy(field, root, place)).length > 0;
    return isPosition ? instance : (instance ?? root);
  }
  const left = leftInForce(drawn, over);
  // Growing into the free room takes no notice of the size along that axis, except a width in a
  // row that hugs: the row is as wide as it asks, which leaves it that width.
  const grown = place.parent === "row" ? "width" : "height";
  const asksWidth = place.hugs === true && typeof root === "number";
  const stays = Object.keys(left).some(
    (property) => asksWidth || !("flexBasis" in over && property === grown)
  );
  return stays ? root : instance;
};

/** Where a detached instance sits at one breakpoint, a field that says nothing left undefined. */
const placementInForce = (
  root: DesignNode,
  instance: DesignNode,
  place: ParentPlace
): Fields => {
  const over = declarationsOf(instance, { ...ANY_TOKENS, ...place });
  return Object.fromEntries(
    PLACEMENT.map((field) => [
      field,
      fieldInForce(
        field,
        (root as unknown as Fields)[field],
        (instance as unknown as Fields)[field],
        over,
        place
      ),
    ])
  );
};

const isSame = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/** Where an instance sits at each breakpoint, and the design system's breakpoints. */
export interface InstancePlace {
  readonly breakpoints: readonly Breakpoint[];
  readonly place: PlaceByBreakpoint;
}

/**
 * The tree an instance draws, put where the instance sits: each field of `PLACEMENT` worked out
 * at every breakpoint from what the canvas draws the two with (`fieldInForce`), and set where it
 * changes, or where the instance itself sets it.
 */
const placedOver = (
  tree: DesignNode,
  instance: InstanceNode,
  { breakpoints, place }: InstancePlace
): DesignNode => {
  const ofTree = placementOf(tree).at ?? {};
  const ofInstance = placementOf(instance).at ?? {};
  const { at: look, ...own } = unplaced(tree) as DesignNode & {
    at?: Record<string, Fields>;
  };
  const at: Record<string, Fields> = { ...look };
  const setAt = (name: string, fields: Fields) => {
    at[name] = { ...at[name], ...fields };
  };
  // A breakpoint the design system does not name is drawn nowhere: what it sets is kept.
  for (const name of Object.keys({ ...ofTree, ...ofInstance })) {
    if (!breakpoints.some((b) => b.name === name)) {
      setAt(name, { ...ofTree[name], ...ofInstance[name] });
    }
  }
  const drawnAt = (name: string | null) =>
    placementInForce(
      resolveAtBreakpoint(tree, breakpoints, name),
      resolveAtBreakpoint(instance, breakpoints, name),
      placeAt(place, upTo(breakpoints, name))
    );
  const base = drawnAt(null);
  let below = base;
  for (const { name } of breakpoints) {
    const drawn = drawnAt(name);
    for (const field of PLACEMENT) {
      // A breakpoint cannot take a field away: a minimum that no longer holds is none.
      const value =
        drawn[field] ?? (below[field] === undefined ? undefined : 0);
      const isSaid = isSame(ofInstance[name]?.[field], value);
      if (value !== undefined && (isSaid || !isSame(below[field], value))) {
        setAt(name, { [field]: value });
      }
      drawn[field] = value;
    }
    below = drawn;
  }
  return {
    ...own,
    ...Object.fromEntries(
      Object.entries(base).filter(([, value]) => value !== undefined)
    ),
    ...(Object.keys(at).length > 0 && { at }),
  } as DesignNode;
};

/**
 * An instance detached from its component (ADR 0015): the tree it draws, with its property values,
 * its choices' overrides and its slots' contents baked in, its nodes given new ids by `next`, and
 * its root where the instance was, as close to how it was drawn there at every breakpoint as one
 * node comes. Nested components stay instances.
 */
export const detachedOf = (
  file: AppComponentFile,
  instance: InstanceNode,
  next: IdGenerator,
  where: InstancePlace
): DesignNode => {
  const types = new Map(
    Array.from(walk(file.tree), (node) => [node.id, node.type] as const)
  );
  const { tree } = expandAppInstance(file, instance, (id) =>
    next(idPrefix(types.get(id) ?? "n"))
  );
  return placedOver(tree, instance, where);
};
