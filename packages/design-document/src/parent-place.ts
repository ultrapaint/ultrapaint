/**
 * Where a node sits (`ParentPlace`), read off the nodes around it: in the way down to it, in a
 * slot, inside a component as its instance draws it, and at each breakpoint. The code of a node
 * written on its own takes it from here (the Code tab, Copy as code), as does a component's in
 * JSX, so each places a child as the canvas does, and so does a detached instance, in the variants
 * of the component it is in as well (`parentPlaceHolding`).
 */
import type { Catalogue } from "@ultrapaint/contracts/catalogue";
import { APP_FROM } from "@ultrapaint/contracts/component-names";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { treeInPlaceOf } from "./app-components.ts";
import { type Breakpoint, resolveHolding, upTo } from "./breakpoints.ts";
import { type ParentPlace, placeOf } from "./css.ts";
import { type AppFileOf, instanceLayers } from "./instance-layers.ts";
import { slotPlaceOf } from "./slots.ts";
import { CANVAS_ROOT_ID, childrenOf } from "./tree.ts";

/** Where a node sits, and where it sits instead from each breakpoint up that changes it. */
export interface PlaceByBreakpoint extends ParentPlace {
  readonly at?: Readonly<Record<string, ParentPlace>> | undefined;
}

/** What reading a place takes: the components, their files and the design system's breakpoints. */
export interface PlaceSources {
  readonly breakpoints: readonly Breakpoint[];
  readonly catalogue: Catalogue;
  readonly fileOf: AppFileOf;
}

/** On the canvas's top level, or on its own. */
export const FREE: ParentPlace = { parent: "free" };

/** The place that holds at a level, given the breakpoints that hold there, smallest first. */
export const placeAt = (
  place: PlaceByBreakpoint,
  holding: readonly string[]
): ParentPlace =>
  holding.map((name) => place.at?.[name]).findLast((p) => p !== undefined) ??
  place;

/** Where each child of one node sits at a level. */
type ChildPlace = (child: DesignNode) => ParentPlace;

/** A layer of an instance, and where its own children sit once one has asked. */
interface Layer {
  childPlace: ChildPlace | undefined;
  readonly node: DesignNode;
  readonly parent: Layer | undefined;
}

/** A node as it is drawn at a level, and where it sits there. */
interface Placed {
  readonly node: DesignNode;
  readonly place: ParentPlace;
}

/**
 * The layers an app component's instance draws where these keys hold, by id, those its children
 * fill its slots with among them, the instance being where `own` says. The instance is read once,
 * whatever is asked of it. None for any other instance, for one whose file is not known, and for a
 * component inside itself (`drawing` names those around it), which is not drawn.
 */
const layersOf = (
  instance: InstanceNode,
  own: ParentPlace,
  sources: PlaceSources,
  holding: readonly string[],
  drawing: readonly string[] = []
): ((id: string) => Placed | undefined) => {
  const at = resolveHolding(instance, holding) as InstanceNode;
  const file =
    at.from === APP_FROM && !drawing.includes(at.component)
      ? sources.fileOf(at.component)
      : undefined;
  if (!file) {
    return () => undefined;
  }
  // The tree at that level, then the instance's size over it, as the canvas draws it.
  const root = treeInPlaceOf(
    resolveHolding(instanceLayers(file, at), holding),
    at
  );
  const layers = new Map<string, Layer>();
  const add = (node: DesignNode, parent: Layer | undefined) => {
    const layer: Layer = { childPlace: undefined, node, parent };
    if (!layers.has(node.id)) {
      layers.set(node.id, layer);
    }
    for (const child of childrenOf(node)) {
      add(child, layer);
    }
  };
  add(root, undefined);
  const placeOfLayer = ({ node, parent }: Layer): ParentPlace => {
    if (!parent) {
      return own;
    }
    parent.childPlace ??= childPlaceOf(
      parent.node,
      placeOfLayer(parent),
      sources,
      holding,
      [...drawing, at.component]
    );
    return parent.childPlace(node);
  };
  return (id) => {
    const layer = layers.get(id);
    return layer && { node: layer.node, place: placeOfLayer(layer) };
  };
};

/** Where a child sits in the slot of an instance it fills, as the catalogue says. */
const slotPlaceAt = (
  instance: InstanceNode,
  child: DesignNode,
  { catalogue }: PlaceSources,
  holding: readonly string[]
): ParentPlace =>
  slotPlaceOf(
    resolveHolding(instance, holding) as InstanceNode,
    child.slot,
    catalogue,
    holding
  );

/**
 * Where the children of a node sit where these keys hold, the node being where `own` says. An
 * instance's sit among its layers as it draws them; in a system component, or one whose file is
 * not known, in the slot each fills, as the catalogue says.
 */
const childPlaceOf = (
  parent: DesignNode,
  own: ParentPlace,
  sources: PlaceSources,
  holding: readonly string[],
  drawing?: readonly string[]
): ChildPlace => {
  if (parent.id === CANVAS_ROOT_ID) {
    return () => own;
  }
  if (parent.type !== "instance") {
    const place = placeOf(resolveHolding(parent, holding), own);
    return () => place;
  }
  const layers = layersOf(parent, own, sources, holding, drawing);
  return (child) =>
    layers(child.id)?.place ?? slotPlaceAt(parent, child, sources, holding);
};

/**
 * Where the last node of a path sits where these keys hold, laid in this order: a breakpoint and
 * those below it, variants of the component it is in, or both. The first is on its own. The
 * layers of an instance on the way are those it draws there, which a property set there changes.
 */
export const parentPlaceHolding = (
  path: readonly DesignNode[],
  sources: PlaceSources,
  holding: readonly string[]
): ParentPlace => {
  const [root, ...rest] = path;
  if (!root) {
    return FREE;
  }
  let last: Placed = { node: root, place: FREE };
  let layers: ReturnType<typeof layersOf> | undefined;
  for (const node of rest) {
    const drawn = layers?.(node.id);
    if (drawn) {
      last = drawn;
      continue;
    }
    const { node: parent, place: own } = last;
    if (parent.type === "instance") {
      layers = layersOf(parent, own, sources, holding);
      last = layers(node.id) ?? {
        node,
        place: slotPlaceAt(parent, node, sources, holding),
      };
    } else {
      last = { node, place: childPlaceOf(parent, own, sources, holding)(node) };
    }
  }
  return last.place;
};

const isSamePlace = (a: ParentPlace, b: ParentPlace) =>
  a.across === b.across &&
  a.hugs === b.hugs &&
  a.parent === b.parent &&
  a.tall === b.tall &&
  a.wraps === b.wraps;

/**
 * Where an instance's children sit in it (`childPlaceOf`), given where the instance sits at a
 * breakpoint: read once for each breakpoint, however many children ask.
 */
export const placesInInstance = (
  instance: InstanceNode,
  sources: PlaceSources
) => {
  const read = new Map<
    string | null,
    { readonly own: ParentPlace; readonly places: ChildPlace }
  >();
  return (
    child: DesignNode,
    own: ParentPlace,
    name: string | null
  ): ParentPlace => {
    let known = read.get(name);
    if (!(known && isSamePlace(known.own, own))) {
      known = {
        own,
        places: childPlaceOf(
          instance,
          own,
          sources,
          upTo(sources.breakpoints, name)
        ),
      };
      read.set(name, known);
    }
    return known.places(child);
  };
};

/**
 * Where the last node of a path from the root sits, which its `fill` and `hug` are written
 * against, and where that changes: free without a parent or on the canvas's top level, where it
 * has its place on the canvas.
 */
export const parentPlaceOf = (
  path: readonly DesignNode[],
  sources: PlaceSources
): PlaceByBreakpoint => {
  const base = parentPlaceHolding(path, sources, []);
  const at: Record<string, ParentPlace> = {};
  let below = base;
  for (const { name } of sources.breakpoints) {
    const place = parentPlaceHolding(
      path,
      sources,
      upTo(sources.breakpoints, name)
    );
    if (!isSamePlace(place, below)) {
      at[name] = place;
      below = place;
    }
  }
  return Object.keys(at).length > 0 ? { ...base, at } : base;
};
