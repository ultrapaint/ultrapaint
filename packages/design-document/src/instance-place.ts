/**
 * An app component's instance and its component's root, which are one box on the page (ADR 0015):
 * the instance says where it sits, and the root may set a size, a margin, an order or `hidden` of
 * its own. The canvas lays the instance's style over the root's, each at the breakpoint drawn. The
 * HTML writes that (`declarationsOver`), and a detached instance is the one node that comes
 * closest to it at every breakpoint (`detachedOf`), both reading what stays of the root's off the
 * same styles (`leftInForce`). The detached node has the instance's look too, and its layers what
 * the instance's properties give them at each breakpoint and, inside another component, in each of
 * that one's variants where the instance or a choice sets one.
 */
import {
  isVariantKey,
  variantKey,
} from "@ultrapaint/contracts/component-names";
import type { PartsMoved } from "@ultrapaint/contracts/component-parts";
import type { AppComponentFile } from "@ultrapaint/contracts/components";
import {
  type BoxBorder,
  type DesignNode,
  type InstanceNode,
  NODE_FIELDS,
} from "@ultrapaint/contracts/document";
import type { Declarations } from "@ultrapaint/contracts/node-style";
import {
  fieldAcross,
  type LayerAt,
  type Level,
  setAcross,
  treeAcross,
} from "./across-levels.ts";
import {
  expandAppInstance,
  isPlacement,
  PLACEMENT,
  placementOf,
  unplaced,
} from "./app-components.ts";
import { borderOfSides, borderSidesOf, isBorderSides } from "./border.ts";
import { type Breakpoint, resolveHolding, upTo } from "./breakpoints.ts";
import {
  declarationsOf,
  makeStyleContext,
  type ParentPlace,
  type StyleContext,
  sidesOf,
} from "./css.ts";
import { type IdGenerator, idPrefix } from "./ids.ts";
import { FREE } from "./parent-place.ts";
import { detachedWithin } from "./properties-around.ts";
import { sameJson, walk } from "./tree.ts";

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

/** Where a detached instance sits at one level, a field that says nothing left undefined. */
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

/** What an instance is among: the design system's breakpoints, and where it sits. */
export interface InstancePlace {
  readonly breakpoints: readonly Breakpoint[];
  /** Where it sits where these keys of `at` hold, laid in this order (`parentPlaceHolding`). */
  readonly placeAt: (holding: readonly string[]) => ParentPlace;
  /** The component whose tree the instance is in, whose variants it may set properties in. */
  readonly within?: AppComponentFile | undefined;
}

/** An instance and its component's root (`node`), each as it is at one level. */
interface DrawnAt extends LayerAt {
  readonly instance: InstanceNode;
}

/** The look an instance has of its own: all its `at` can set but its place and contents. */
const LOOK = Array.from(NODE_FIELDS.instance.at).filter(
  (field) => !(isPlacement(field) || field === "props" || field === "text")
);

/** A border over another: each side it draws, in its own style, the one every side then has. */
const borderOver = (over: BoxBorder, under: BoxBorder): BoxBorder | null => {
  const sides = { ...borderSidesOf(under), ...borderSidesOf(over) };
  return borderOfSides({
    ...sides,
    ...(sides.style !== undefined && { style: over.style ?? "solid" }),
  });
};

/** A field of an instance's look over its root's, as the canvas lays one's style over the other's. */
const lookInForce = (field: string, root: unknown, instance: unknown) => {
  if (root === undefined || instance === undefined) {
    return instance ?? root;
  }
  if (field === "padding" && typeof instance === "object") {
    return { ...sidesOf(root as never), ...instance };
  }
  if (field === "border" && isBorderSides(instance)) {
    return borderOver(instance, root as BoxBorder);
  }
  // Nothing is declared by a box that does not clip.
  return field === "clip" ? root || instance : instance;
};

/**
 * The field of a root that an instance's look is laid on: a tinted image is its shape filled with
 * the tint. Null where there is no box to lay it on: a vector's fill and radius are its paths'.
 */
export const fieldUnder = (root: DesignNode, field: string) => {
  if (root.type === "vector" && (field === "fill" || field === "radius")) {
    return null;
  }
  const isTint =
    field === "fill" && root.type === "image" && root.tint !== undefined;
  return isTint ? "tint" : field;
};

/** What a root and an instance over it draw of each field of the look the instance sets. */
const looksInForce = (root: Fields, instance: Fields): Fields =>
  Object.fromEntries(
    LOOK.flatMap((field) => {
      const under = fieldUnder(root as unknown as DesignNode, field);
      return under === null || instance[field] === undefined
        ? []
        : [[under, lookInForce(field, root[under], instance[field])]];
    })
  );

/**
 * What a detached instance's root draws at one level: the tree's, with the look and the place of
 * the instance over it, each as the canvas lays one over the other.
 */
export const rootInForce = (
  root: DesignNode,
  instance: InstanceNode,
  place: ParentPlace
): DesignNode => {
  const { animation } = instance;
  return {
    ...root,
    ...looksInForce(root as unknown as Fields, instance as unknown as Fields),
    ...placementInForce(root, instance, place),
    ...(animation !== undefined && { animation }),
  } as DesignNode;
};

/**
 * The names in a node's `at` that no level has: another system's breakpoint, or a variant the
 * instance sets no property in.
 */
const namesApart = (at: object, drawn: readonly DrawnAt[]) =>
  Object.keys(at).filter((name) => !drawn.some((level) => level.name === name));

/** A tree with the look its instance sets itself over its own, at every level. */
const lookOver = (
  tree: DesignNode,
  instance: InstanceNode,
  drawn: readonly DrawnAt[]
): DesignNode => {
  const looks = drawn.map((level) =>
    looksInForce(
      level.node as unknown as Fields,
      level.instance as unknown as Fields
    )
  );
  const fields = new Map(
    Array.from(new Set(looks.flatMap(Object.keys)), (field) => [
      field,
      drawn.map(
        ({ node }, i) => looks[i]?.[field] ?? (node as unknown as Fields)[field]
      ),
    ])
  );
  const instanceAt = (instance.at ?? {}) as Record<string, Fields>;
  // An instance inside a component says its look in that one's variants, whatever the base's is.
  const said = (field: string, name: string) =>
    isVariantKey(name) &&
    field in looksInForce(drawn[0]?.node as never, instanceAt[name] ?? {});
  const out = setAcross(tree, fields, drawn, said);
  const at: Record<string, Fields> = { ...out.at };
  for (const name of namesApart(instanceAt, drawn)) {
    const root = { ...drawn[0]?.node, ...at[name] };
    const look = looksInForce(root, instanceAt[name] ?? {});
    if (Object.keys(look).length > 0) {
      at[name] = { ...at[name], ...look };
    }
  }
  return Object.keys(at).length > 0 ? ({ ...out, at } as DesignNode) : out;
};

/**
 * The tree an instance draws, put where the instance sits: each field of `PLACEMENT` worked out
 * at every level from what the canvas draws the two with (`fieldInForce`), and set where it
 * changes, or where the instance itself sets it.
 */
const placedOver = (
  tree: DesignNode,
  instance: InstanceNode,
  drawn: readonly DrawnAt[]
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
  // What is set under a name that no level has is kept.
  for (const name of namesApart({ ...ofTree, ...ofInstance }, drawn)) {
    setAt(name, { ...ofTree[name], ...ofInstance[name] });
  }
  const sitting = drawn.map((level) => {
    const inForce = placementInForce(level.node, level.instance, level.place);
    return {
      ...level,
      inForce,
      node: { ...level.node, ...inForce } as DesignNode,
    };
  });
  const settings = PLACEMENT.map((field) => {
    const values = sitting.map(({ inForce }) => inForce[field]);
    const said = (_: string, name: string, value: unknown) =>
      sameJson(ofInstance[name]?.[field], value);
    return [field, fieldAcross(field, values, sitting, said)] as const;
  });
  const setUnder = (name: string | null): Fields =>
    Object.fromEntries(
      settings.flatMap(([field, set]) =>
        set.has(name) ? [[field, set.get(name)]] : []
      )
    );
  for (const { name } of drawn) {
    if (typeof name !== "string") {
      continue;
    }
    const fields = setUnder(name);
    if (Object.keys(fields).length > 0) {
      setAt(name, fields);
    }
  }
  return {
    ...own,
    ...setUnder(null),
    ...(Object.keys(at).length > 0 && { at }),
  } as DesignNode;
};

/** A variant of the component an instance is in: its key in `at`, and the property it is of. */
interface Variant {
  readonly key: string;
  readonly property: string;
}

/**
 * The variants of the component an instance is in that it sets properties in, as the canvas lays
 * them: one property's after another's.
 */
const variantsSet = (
  { at = {} }: InstanceNode,
  within: AppComponentFile | undefined
): readonly Variant[] => {
  const set = at as Record<string, { readonly props?: object } | undefined>;
  return (within?.properties ?? [])
    .flatMap(({ members = [], name }) =>
      members.map((member) => ({
        key: variantKey(name, member),
        property: name,
      }))
    )
    .filter(({ key }) => Object.keys(set[key]?.props ?? {}).length > 0);
};

/**
 * What an instance is drawn at: the base, each variant it sets properties in, and each breakpoint,
 * in the order the canvas lays them. After each come the two at once it is the later of: with
 * a variant of another property, or a breakpoint with a variant.
 */
const levelsOf = (
  breakpoints: readonly Breakpoint[],
  variants: readonly Variant[]
): readonly [Omit<Level, "place">, ...Omit<Level, "place">[]] => [
  { holds: [], name: null },
  ...variants.flatMap(({ key: name, property }, i) => [
    { holds: [name], name },
    ...variants
      .slice(0, i)
      .filter((other) => other.property !== property)
      .map(({ key }) => ({ holds: [key, name] })),
  ]),
  ...breakpoints.flatMap(({ name }) => {
    const holds = upTo(breakpoints, name);
    return [
      { holds, name },
      ...variants.map(({ key }) => ({ holds: [key, ...holds] })),
    ];
  }),
];

/** An instance's layers in its place, and what the component it is in names in them. */
export interface Detached {
  /**
   * What the component it is in, and the documents that place that one, name now of what named it
   * (`withPartsMoved`, `overridesFollowing`); none of an instance in no component.
   */
  readonly moved: PartsMoved | undefined;
  readonly tree: DesignNode;
}

/**
 * An instance detached from its component (ADR 0015): the tree it draws at every breakpoint, and in
 * every variant of the component it is in where it or a choice sets a property of it, with its
 * property values there, its choices' overrides and its slots' contents baked in, its nodes given new ids by
 * `next`, and its root with the instance's own look and where the instance was, as close to how it
 * was drawn there as one node comes. What the properties of the component it is in set in it, they
 * set in those nodes (`detachedWithin`). Nested components stay instances.
 */
export const detachedOf = (
  file: AppComponentFile,
  placed: InstanceNode,
  next: IdGenerator,
  { breakpoints, placeAt, within }: InstancePlace
): Detached => {
  const types = new Map(
    Array.from(walk(file.tree), (node) => [node.id, node.type] as const)
  );
  // The layers come in one order at every level, and each keeps its one id: a file made by
  // hand may say the same id twice, so it is the order that tells them.
  const ids: string[] = [];
  const idOf = new Map<string, string>();
  const layersOf = (instance: InstanceNode): DesignNode => {
    const drawnWith = (props: InstanceNode["props"]) => {
      let n = 0;
      return expandAppInstance(file, { ...instance, props }, (id) => {
        const given = ids[n] ?? next(idPrefix(types.get(id) ?? "n"));
        ids[n] = given;
        idOf.set(id, given);
        n += 1;
        return given;
      }).tree;
    };
    const versionAt = (level: Omit<Level, "place">): DrawnAt => {
      const drawn = resolveHolding(instance, level.holds) as InstanceNode;
      return {
        ...level,
        instance: drawn,
        node: drawnWith(drawn.props),
        place: placeAt(level.holds),
      };
    };
    const [base, ...over] = levelsOf(
      breakpoints,
      variantsSet(instance, within)
    );
    const versions = [versionAt(base), ...over.map(versionAt)] as const;
    const drawn = versions.map((version) => ({
      ...version,
      node: resolveHolding(version.node, version.holds),
    }));
    const tree = lookOver(treeAcross(versions), instance, drawn);
    return placedOver(
      instance.animation === undefined
        ? tree
        : ({ ...tree, animation: instance.animation } as DesignNode),
      instance,
      drawn
    );
  };
  const { targets, tree } = detachedWithin(
    placed,
    within,
    breakpoints,
    layersOf
  );
  const inside = file.slots.find((one) => one.default)?.node;
  const isSlot = within?.slots.some(({ node }) => node === placed.id) === true;
  const slot = isSlot && inside !== undefined ? idOf.get(inside) : undefined;
  return {
    moved: within && {
      layers: Object.fromEntries(idOf),
      node: placed.id,
      targets,
      ...(slot !== undefined && { slot }),
    },
    tree,
  };
};
