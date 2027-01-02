/**
 * Where a node sits (`ParentPlace`), read off the nodes around it: in the way down to it, in a
 * slot, inside a component as its instance draws it, and at each breakpoint. The code of a node
 * written on its own takes it from here (the Code tab, Copy as code), as does a component's in
 * JSX, so each places a child as the canvas does.
 */
import type { Catalogue } from "@ultrapaint/contracts/catalogue";
import { APP_FROM } from "@ultrapaint/contracts/component-names";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { treeInPlaceOf } from "./app-components.ts";
import { type Breakpoint, resolveAtBreakpoint, upTo } from "./breakpoints.ts";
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

/** Where each child of one node sits at a breakpoint. */
type ChildPlace = (child: DesignNode) => ParentPlace;

/** A layer of an instance, and where its own children sit once one has asked. */
interface Layer {
  childPlace: ChildPlace | undefined;
  readonly node: DesignNode;
  readonly parent: Layer | undefined;
}

/** A node as it is drawn at a breakpoint, and where it sits there. */
interface Placed {
  readonly node: DesignNode;
  readonly place: ParentPlace;
}

/**
 * The layers an app component's instance draws at a breakpoint, by id, those its children fill
 * its slots with among them, the instance being where `own` says. The instance is read once,
 * whatever is asked of it. None for any other instance, for one whose file is not known, and for a
 * component inside itself (`drawing` names those around it), which is not drawn.
 */
const layersOf = (
  instance: InstanceNode,
  own: ParentPlace,
  sources: PlaceSources,
  name: string | null,
  drawing: readonly string[] = []
): ((id: string) => Placed | undefined) => {
  const at = resolveAtBreakpoint(
    instance,
    sources.breakpoints,
    name
  ) as InstanceNode;
  const file =
    at.from === APP_FROM && !drawing.includes(at.component)
      ? sources.fileOf(at.component)
      : undefined;
  if (!file) {
    return () => undefined;
  }
  // The tree at the breakpoint, then the instance's size over it, as the canvas draws it.
  const root = treeInPlaceOf(
    resolveAtBreakpoint(instanceLayers(file, at), sources.breakpoints, name),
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
      name,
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
  { breakpoints, catalogue }: PlaceSources,
  name: string | null
): ParentPlace =>
  slotPlaceOf(
    resolveAtBreakpoint(instance, breakpoints, name) as InstanceNode,
    child.slot,
    catalogue,
    upTo(breakpoints, name)
  );

/**
 * Where the children of a node sit at a breakpoint, the node being where `own` says. An
 * instance's sit among its layers as it draws them; in a system component, or one whose file is
 * not known, in the slot each fills, as the catalogue says.
 */
const childPlaceOf = (
  parent: DesignNode,
  own: ParentPlace,
  sources: PlaceSources,
  name: string | null,
  drawing?: readonly string[]
): ChildPlace => {
  if (parent.id === CANVAS_ROOT_ID) {
    return () => own;
  }
  if (parent.type !== "instance") {
    const place = placeOf(
      resolveAtBreakpoint(parent, sources.breakpoints, name),
      own
    );
    return () => place;
  }
  const layers = layersOf(parent, own, sources, name, drawing);
  return (child) =>
    layers(child.id)?.place ?? slotPlaceAt(parent, child, sources, name);
};

/**
 * Where the last node of a path sits at a breakpoint, the first being on its own. The layers of
 * an instance on the way are those it draws there, which a property set at a breakpoint changes.
 */
const placeAlong = (
  path: readonly DesignNode[],
  sources: PlaceSources,
  name: string | null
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
      layers = layersOf(parent, own, sources, name);
      last = layers(node.id) ?? {
        node,
        place: slotPlaceAt(parent, node, sources, name),
      };
    } else {
      last = { node, place: childPlaceOf(parent, own, sources, name)(node) };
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
      known = { own, places: childPlaceOf(instance, own, sources, name) };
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
  const base = placeAlong(path, sources, null);
  const at: Record<string, ParentPlace> = {};
  let below = base;
  for (const { name } of sources.breakpoints) {
    const place = placeAlong(path, sources, name);
    if (!isSamePlace(place, below)) {
      at[name] = place;
      below = place;
    }
  }
  return Object.keys(at).length > 0 ? { ...base, at } : base;
};
