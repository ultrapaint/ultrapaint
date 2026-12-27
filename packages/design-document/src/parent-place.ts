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
import { CANVAS_ROOT_ID, findPath } from "./tree.ts";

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

/** Where the last node of a path sits at a breakpoint, the first being where `own` says. */
const placeAlong = (
  path: readonly DesignNode[],
  own: ParentPlace,
  sources: PlaceSources,
  name: string | null
): ParentPlace => {
  let place = own;
  path.slice(1).forEach((child, index) => {
    const parent = path[index];
    if (parent?.type === "instance") {
      place = placeInInstance(parent, child, place, sources, name);
    } else if (parent && parent.id !== CANVAS_ROOT_ID) {
      place = placeOf(
        resolveAtBreakpoint(parent, sources.breakpoints, name),
        place
      );
    }
  });
  return place;
};

/**
 * Where a node of an instance sits at a breakpoint, the instance being where `own` says: among an
 * app component's layers as the instance draws them, one of its own or a child in a slot; and in
 * the slot it fills, as the catalogue says, in a system component or one whose file is not known.
 */
export const placeInInstance = (
  instance: InstanceNode,
  child: DesignNode,
  own: ParentPlace,
  sources: PlaceSources,
  name: string | null
): ParentPlace => {
  const { breakpoints, catalogue, fileOf } = sources;
  const at = resolveAtBreakpoint(instance, breakpoints, name) as InstanceNode;
  const file = at.from === APP_FROM ? fileOf(at.component) : undefined;
  const way =
    file && findPath(treeInPlaceOf(instanceLayers(file, at), at), child.id);
  return way
    ? placeAlong(way, own, sources, name)
    : slotPlaceOf(at, child.slot, catalogue, upTo(breakpoints, name));
};

const isSamePlace = (a: ParentPlace, b: ParentPlace) =>
  a.across === b.across &&
  a.parent === b.parent &&
  a.tall === b.tall &&
  a.wraps === b.wraps;

/**
 * Where the last node of a path from the root sits, which its `fill` and `hug` are written
 * against, and where that changes: free without a parent or on the canvas's top level, where it
 * has its place on the canvas.
 */
export const parentPlaceOf = (
  path: readonly DesignNode[],
  sources: PlaceSources
): PlaceByBreakpoint => {
  const base = placeAlong(path, FREE, sources, null);
  const at: Record<string, ParentPlace> = {};
  let below = base;
  for (const { name } of sources.breakpoints) {
    const place = placeAlong(path, FREE, sources, name);
    if (!isSamePlace(place, below)) {
      at[name] = place;
      below = place;
    }
  }
  return Object.keys(at).length > 0 ? { ...base, at } : base;
};
