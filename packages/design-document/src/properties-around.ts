/**
 * The properties of the component an instance is in that set it (ADR 0015), and what they set once
 * it is detached (`detachedOf`). A value that any text, picture or yes and no may be goes on being
 * the property's: the property names the layers that showed it. A choice's members are few, so the
 * layers say what each gives their look, as variants; of a component nested deeper it goes on
 * setting the property. What the layers show for another value than the property's default is read
 * off the tree detached with one (`followsIn`), as `expandAppInstance` draws it.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  isVariantKey,
  variantKey,
} from "@ultrapaint/contracts/component-names";
import type {
  PartsMoved,
  PropertyTarget,
} from "@ultrapaint/contracts/component-parts";
import type {
  AppComponentFile,
  ComponentProperty,
} from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { type Breakpoint, resolveHolding, upTo } from "./breakpoints.ts";
import { childrenOf, findNode, sameJson, walk } from "./tree.ts";

type Fields = Record<string, unknown>;
type At = Readonly<Record<string, Fields>>;

/** A property of the component around an instance, and the instance's own it sets; none, whether it shows. */
interface SetAround {
  readonly prop: string | undefined;
  readonly property: ComponentProperty;
}

/**
 * What sets an instance from around it: of each of its properties, and of whether it shows, the
 * last of the component's properties to, as the canvas lays them. A text or a picture that names
 * the instance and none of its properties draws nothing.
 */
const settersOf = (
  within: AppComponentFile | undefined,
  id: string
): readonly SetAround[] => {
  const last = new Map<string | undefined, SetAround>();
  for (const property of within?.properties ?? []) {
    for (const { node, prop } of property.targets ?? []) {
      if (node === id && (prop !== undefined || property.kind === "boolean")) {
        last.set(prop, { prop, property });
      }
    }
  }
  return [...last.values()];
};

const without = (fields: Fields, taken: ReadonlySet<string>): Fields =>
  Object.fromEntries(Object.entries(fields).filter(([key]) => !taken.has(key)));

type ValueOf = (property: ComponentProperty) => JsonValue;

/**
 * An instance as the component around it draws it with a value of each property that sets it: that
 * value over the instance's own in every variant, and a choice's other members as variants.
 */
const drawnAround = (
  instance: InstanceNode,
  setters: readonly SetAround[],
  given: ValueOf
): InstanceNode => {
  const taken = new Set(setters.flatMap(({ prop }) => prop ?? []));
  const shows = setters.find(({ prop }) => prop === undefined)?.property;
  const at: Record<string, Fields> = {};
  for (const [name, set] of Object.entries((instance.at ?? {}) as At)) {
    const { props, ...fields } = set;
    at[name] = isVariantKey(name)
      ? {
          ...(shows ? without(fields, new Set(["hidden"])) : fields),
          ...(props !== undefined && {
            props: without(props as Fields, taken),
          }),
        }
      : set;
  }
  const props: Fields = { ...instance.props };
  for (const { prop, property } of setters) {
    if (prop === undefined) {
      continue;
    }
    props[prop] = given(property);
    const others = choiceMembersOf(property).filter(
      (m) => m !== property.default
    );
    for (const member of others) {
      const key = variantKey(property.name, member);
      const set = at[key]?.props as Fields | undefined;
      at[key] = { ...at[key], props: { ...set, [prop]: member } };
    }
  }
  return {
    ...instance,
    ...(shows && { hidden: given(shows) === true ? undefined : true }),
    at,
    props,
  } as InstanceNode;
};

/** A choice's members; none of a property of another kind. */
const choiceMembersOf = ({ kind, members = [] }: ComponentProperty) =>
  kind === "choice" ? members : [];

/** The field of a layer that a text or a picture sets: an instance's text only where it holds nothing. */
const shownFieldOf = (node: DesignNode | null): "src" | "text" | undefined => {
  if (node?.type === "image") {
    return "src";
  }
  const isText =
    node?.type === "text" ||
    (node?.type === "instance" && node.children === undefined);
  return isText ? "text" : undefined;
};

/** A field of a layer that a property can set: whether it shows, what, or a property of its own. */
interface Spot {
  readonly field: "hidden" | "props" | "src" | "text";
  readonly node: string;
  readonly prop?: string | undefined;
}

const spotsOf = (node: DesignNode): readonly Spot[] => {
  const ofNode = (field: Spot["field"], prop?: string): Spot => ({
    field,
    node: node.id,
    prop,
  });
  const shown = shownFieldOf(node);
  return [
    ofNode("hidden"),
    ...(shown ? [ofNode(shown)] : []),
    ...(node.type === "instance"
      ? Object.keys(node.props ?? {}).map((prop) => ofNode("props", prop))
      : []),
  ];
};

/** What a layer has at a spot where these keys of `at` hold, null for none. */
const shownAt = (
  tree: DesignNode,
  { field, node, prop }: Spot,
  holds: readonly string[]
): JsonValue => {
  const drawn = findNode(resolveHolding(tree, holds), node) as Fields | null;
  if (field === "hidden") {
    return drawn?.hidden === true;
  }
  const set = prop === undefined ? drawn : (drawn?.props as Fields | undefined);
  return (set?.[prop ?? field] ?? null) as JsonValue;
};

/** Whether a spot has a property's value, whichever it is, where these keys of `at` hold. */
type Follows = (spot: Spot, holds: readonly string[]) => boolean;

/**
 * Which spots follow which property, read off trees detached with values told apart where they
 * show: a text of its own for each text and picture, yes and then no for a boolean. A choice's
 * members are in every tree, as variants.
 */
const followsIn = (
  detachWith: (given: ValueOf) => DesignNode
): ((property: ComponentProperty) => Follows) => {
  const probeOf: ValueOf = ({ default: first, kind, name }) =>
    ({ boolean: true, choice: first, image: `\0${name}`, text: `\0${name}` })[
      kind
    ];
  const probed = detachWith(probeOf);
  return (property) => {
    const { kind, name } = property;
    if (kind === "choice") {
      // A choice sets no field of a layer, only a property.
      return (spot, holds) =>
        spot.field === "props" &&
        choiceMembersOf(property).every(
          (member) =>
            shownAt(probed, spot, [variantKey(name, member), ...holds]) ===
            member
        );
    }
    if (kind !== "boolean") {
      return (spot, holds) =>
        shownAt(probed, spot, holds) === probeOf(property);
    }
    const probedOff = detachWith(
      (other) => other.name !== name && probeOf(other)
    );
    return (spot, holds) => {
      const yes = spot.field !== "hidden";
      return (
        shownAt(probed, spot, holds) === yes &&
        shownAt(probedOff, spot, holds) === !yes
      );
    };
  };
};

/** A field of a layer's own that a property of the component around sets from now on. */
interface Link {
  readonly follows: Follows;
  readonly property: ComponentProperty;
  readonly spot: Spot;
}

const linksOf = (
  tree: DesignNode,
  setters: readonly SetAround[],
  followsOf: (property: ComponentProperty) => Follows
): readonly Link[] => {
  // One property sets a field: of two that do, as each can hide the root, the last.
  const links = new Map<string, Link>();
  const spots = Array.from(walk(tree)).flatMap(spotsOf);
  for (const property of new Set(setters.map((set) => set.property))) {
    const follows = followsOf(property);
    for (const spot of spots) {
      const isStart =
        spot.field !== "hidden" ||
        shownAt(tree, spot, []) === (property.default !== true);
      if (isStart && follows(spot, [])) {
        links.set(JSON.stringify(spot), { follows, property, spot });
      }
    }
  }
  return [...links.values()];
};

/** Fields with one of a spot's set, or taken out where `value` is left out. */
const withSpot = (
  fields: Fields,
  { field, prop }: Spot,
  value?: JsonValue
): Fields => {
  const { [field]: had, ...rest } = fields;
  if (prop === undefined) {
    return value === undefined ? rest : { ...rest, [field]: value };
  }
  const { [prop]: _, ...others } = (had ?? {}) as Fields;
  const props = value === undefined ? others : { ...others, [prop]: value };
  return Object.keys(props).length > 0 ? { ...rest, props } : rest;
};

/**
 * A layer whose fields properties set: none is set in a variant, where the canvas lays the
 * property's value over it, and one is set from a breakpoint where it has a value of its own, the
 * property's default too.
 */
const withLinks = (
  node: DesignNode,
  links: readonly Link[],
  tree: DesignNode,
  breakpoints: readonly Breakpoint[]
): DesignNode => {
  const at: Record<string, Fields> = { ...(node.at as At | undefined) };
  for (const { follows, spot } of links) {
    const names = breakpoints.map(({ name }) => name);
    for (const name of Object.keys(at).filter(
      (key) => isVariantKey(key) || names.includes(key)
    )) {
      at[name] = withSpot(at[name] ?? {}, spot);
    }
    let under: JsonValue | undefined;
    for (const name of names) {
      const holds = upTo(breakpoints, name);
      const value = shownAt(tree, spot, holds);
      const isOwn = under !== undefined || !follows(spot, holds);
      if (isOwn && !sameJson(under, value)) {
        at[name] = withSpot(at[name] ?? {}, spot, value);
        under = value;
      }
    }
  }
  const { at: _, ...own } = node;
  const kept = Object.entries(at).filter(
    ([, set]) => Object.keys(set).length > 0
  );
  return {
    ...own,
    ...(kept.length > 0 && { at: Object.fromEntries(kept) }),
  } as DesignNode;
};

/** A tree with each node changed by itself, its children kept under it. */
export const mapTree = (
  node: DesignNode,
  change: (node: DesignNode) => DesignNode
): DesignNode => {
  const out = change(node);
  const children = childrenOf(node);
  return children.length > 0
    ? ({
        ...out,
        children: children.map((child) => mapTree(child, change)),
      } as DesignNode)
    : out;
};

/** The property of the component `within` that sets `prop` of its instance `node`: the last one to. */
export const setterOf = (
  within: AppComponentFile,
  node: string,
  prop: string
): ComponentProperty | undefined =>
  settersOf(within, node).find((set) => set.prop === prop)?.property;

/**
 * A component's tree where the instance `node` says itself what the component's choice `property`
 * passed to its `prop`: the default member as its own value, each other as a variant. Drawn without
 * the choice's target, it is what it was with it.
 */
export const passedAsVariants = (
  tree: DesignNode,
  node: string,
  prop: string,
  property: ComponentProperty
): DesignNode =>
  mapTree(tree, (own) => {
    if (own.id !== node || own.type !== "instance") {
      return own;
    }
    const { at, ...set } = drawnAround(
      own,
      [{ prop, property }],
      (by) => by.default
    );
    const kept = Object.entries((at ?? {}) as At).flatMap(([name, fields]) => {
      const { props, ...rest } = fields;
      const left = Object.keys(props ?? {}).length > 0 ? fields : rest;
      return Object.keys(left).length > 0 ? [[name, left] as const] : [];
    });
    return {
      ...set,
      ...(kept.length > 0 && { at: Object.fromEntries(kept) }),
    } as DesignNode;
  });

/** An instance's layers, and what the properties around it set in them. */
interface LayersSet {
  readonly targets: PartsMoved["targets"];
  readonly tree: DesignNode;
}

/**
 * The layers of an instance that `detach` makes of it as the component `within` draws it, with
 * what that one's properties set in them: each instance of the component goes on drawing its own.
 */
export const detachedWithin = (
  instance: InstanceNode,
  within: AppComponentFile | undefined,
  breakpoints: readonly Breakpoint[],
  detach: (instance: InstanceNode) => DesignNode
): LayersSet => {
  const setters = settersOf(within, instance.id);
  if (setters.length === 0) {
    return { targets: [], tree: detach(instance) };
  }
  const detachWith = (given: ValueOf) =>
    detach(drawnAround(instance, setters, given));
  const tree = detachWith((property) => property.default);
  const links = linksOf(tree, setters, followsIn(detachWith));
  const properties = new Set(links.map(({ property }) => property));
  return {
    targets: Array.from(properties, (property) => ({
      property: property.name,
      to: links.flatMap(({ property: by, spot: { node, prop } }) =>
        by === property ? [{ node, ...(prop !== undefined && { prop }) }] : []
      ),
    })),
    tree: mapTree(tree, (node) => {
      const own = links.filter(({ spot }) => spot.node === node.id);
      return own.length > 0 ? withLinks(node, own, tree, breakpoints) : node;
    }),
  };
};

/**
 * A property that sets these targets, `to` the layers of an instance among them. One made from an
 * instance's picture is a text (its catalogue lists both as strings), which sets no image: where
 * it sets nothing else it becomes one of its layers' kind, and a target that it set nothing in,
 * which it would set now, goes.
 */
const settingLayers = (
  property: ComponentProperty,
  targets: readonly PropertyTarget[],
  to: readonly PropertyTarget[],
  tree: DesignNode
): ComponentProperty => {
  const { kind } = property;
  const set = { ...property, targets };
  if (kind !== "image" && kind !== "text") {
    return set;
  }
  const other = kind === "text" ? "image" : "text";
  const setsAs = (as: "image" | "text", { node, prop }: PropertyTarget) =>
    prop === undefined &&
    shownFieldOf(findNode(tree, node)) === (as === "image" ? "src" : "text");
  return targets.some((target) => setsAs(kind, target)) ||
    !to.some((target) => setsAs(other, target))
    ? set
    : {
        ...set,
        kind: other,
        targets: targets.filter((t) => to.includes(t) || !setsAs(other, t)),
      };
};

/**
 * An app component's file with its properties and slots moved to the layers of its instances that
 * an edit detached, which `tree` has: each property goes on setting the same things. What goes
 * with an instance still names it here, until the file takes the tree and lets go of nodes gone.
 */
export const withPartsMoved = (
  file: AppComponentFile,
  moved: readonly PartsMoved[],
  tree: DesignNode
): AppComponentFile => {
  let { properties, slots } = file;
  for (const { node: gone, slot, targets } of moved) {
    properties = properties.map((property) => {
      const to = targets.find((t) => t.property === property.name)?.to;
      const had = property.targets ?? [];
      const first = had.findIndex(({ node }) => node === gone);
      if (to === undefined || first < 0) {
        return property;
      }
      const kept = had
        .toSpliced(first, 1, ...to)
        .filter(({ node }) => node !== gone);
      return settingLayers(property, kept, to, tree);
    });
    slots = slots.map((s) =>
      s.node === gone && slot !== undefined ? { ...s, node: slot } : s
    );
  }
  return { ...file, properties, slots };
};
