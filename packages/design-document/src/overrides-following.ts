/**
 * The instance overrides that reach into an instance, once the component it is in has detached it
 * (ADR 0015). A document that places that component names the instance's layers by the way to them
 * (`button/label`), and the layers it detached to have other ids: each override goes on with the
 * layer its layer became (`PartsMoved`), so the document draws what it drew. What it set on the
 * instance itself, its look, its place and its properties, is worked out as the canvas draws it
 * with the files there were, at the base and at each breakpoint, and set on the layers it changed.
 *
 * Pure: the server follows with it in every document, in the detach's own step.
 */
import { APP_FROM } from "@ultrapaint/contracts/component-names";
import type { PartsMoved } from "@ultrapaint/contracts/component-parts";
import type { AppComponentFile } from "@ultrapaint/contracts/components";
import type {
  DesignNode,
  DocOp,
  InstanceNode,
} from "@ultrapaint/contracts/document";
import { asNone } from "./across-levels.ts";
import { expandAppInstance, layOverride } from "./app-components.ts";
import {
  type Breakpoint,
  FIXED_FIELDS,
  resolveHolding,
  upTo,
} from "./breakpoints.ts";
import {
  type AppFileOf,
  FIELD_OF_KIND,
  LAYER_SEPARATOR,
  layerPath,
} from "./instance-layers.ts";
import { fieldUnder, rootInForce } from "./instance-place.ts";
import { type PlaceSources, parentPlaceHolding } from "./parent-place.ts";
import { mapTree } from "./properties-around.ts";
import { childrenOf, findNode, isRecord, sameJson, walk } from "./tree.ts";

type Fields = Record<string, unknown>;
type Overrides = NonNullable<InstanceNode["overrides"]>;

/** What following a detach takes: the components' files before the step, and after its edits. */
export interface FollowSources extends Omit<PlaceSources, "fileOf"> {
  readonly after: AppFileOf;
  readonly before: AppFileOf;
  /** What the step detached, by the component it was in. */
  readonly moved: ReadonlyMap<string, readonly PartsMoved[]>;
}

/** What a document takes to follow a change of a component it places. */
export interface Following {
  /** Of each instance that changes, and no other. */
  readonly ops: readonly DocOp[];
  /** The components with no file to be read that an instance override to follow is reached through. */
  readonly unread: readonly string[];
}

/** Follows a change of a component in one document, or in a component's own tree. */
export type Follow = (root: DesignNode) => Following;

/** An instance that was detached, as an instance that draws its component reaches it. */
interface Reached {
  readonly moved: PartsMoved;
  /** The layers on the way to the component it was in, none where the instance is of that one. */
  readonly way: readonly string[];
}

const wayOf = (key: string) => key.split(LAYER_SEPARATOR);
const keyOf = (way: readonly string[]) => way.join(LAYER_SEPARATOR);

/**
 * The tree the last instance of a way draws where these keys hold, and the component with no file
 * that stops it. Of each instance on the way the component's own content is drawn, whatever fills
 * its slots: what an instance fills hides a layer, and its overrides of the layer are kept.
 */
const treeThrough = (
  instance: InstanceNode,
  way: readonly string[],
  holds: readonly string[],
  fileOf: AppFileOf
): { readonly tree?: DesignNode; readonly unread?: string } => {
  let node: DesignNode | null = instance;
  let tree: DesignNode | undefined;
  for (const id of [null, ...way]) {
    if (tree !== undefined && id !== null) {
      node = findNode(tree, id);
    }
    if (node?.type !== "instance" || node.from !== APP_FROM) {
      return {};
    }
    const empty = { ...node, children: undefined, text: undefined };
    const at = resolveHolding(empty as InstanceNode, holds) as InstanceNode;
    const file = fileOf(at.component);
    if (!file) {
      return { unread: at.component };
    }
    ({ tree } = expandAppInstance(file, at));
  }
  return tree === undefined ? {} : { tree };
};

/**
 * The layer that the key of an instance override names, as `instance` draws it. An instance on the
 * way that was swapped is read through the component it was swapped for. Null where a component on
 * the way has no file to be read, or no such layer.
 */
export const layerNamed = (
  instance: InstanceNode,
  key: string,
  fileOf: AppFileOf
): DesignNode | null => {
  const way = wayOf(key);
  const { tree } = treeThrough(instance, way.slice(0, -1), [], fileOf);
  return findNode(tree, way.at(-1) ?? "");
};

/** The detached instance an override's key reaches, or the component that keeps it from being told. */
const reachedBy = (
  instance: InstanceNode,
  key: string,
  { before, moved }: FollowSources
): Reached | { readonly unread: string } | null => {
  const way = wayOf(key);
  let { component } = instance;
  for (const [i, id] of way.entries()) {
    const detached = moved.get(component)?.find(({ node }) => node === id);
    if (detached) {
      return { moved: detached, way: way.slice(0, i) };
    }
    const { tree, unread } = treeThrough(instance, way.slice(0, i), [], before);
    if (unread !== undefined) {
      return { unread };
    }
    const layer = tree && findNode(tree, id);
    if (!(layer?.type === "instance" && layer.from === APP_FROM)) {
      return null;
    }
    ({ component } = layer);
  }
  return null;
};

/** What an override sets of a layer: a field, or one property of a nested instance. */
interface Spot {
  readonly field: string;
  readonly prop?: string;
}

const spotKey = ({ field, prop }: Spot) => JSON.stringify([field, prop]);

/** The fields that hold other nodes, other levels or other layers' overrides. */
const HOLDING_OTHERS = new Set(["at", "children", "id", "overrides"]);

const spotsIn = (fields: object): readonly Spot[] =>
  Object.entries(fields).flatMap(([field, value]): readonly Spot[] => {
    if (HOLDING_OTHERS.has(field) || value === undefined || value === null) {
      return [];
    }
    return field === "props" && isRecord(value)
      ? Object.keys(value).map((prop) => ({ field, prop }))
      : [{ field }];
  });

const valueAt = (node: object, { field, prop }: Spot): unknown => {
  const value = (node as Fields)[field];
  const set =
    prop === undefined ? value : (value as Fields | undefined)?.[prop];
  return set ?? undefined;
};

/** A layer's spots with one more, under a name of `at` or the override's own. */
const withValue = (
  over: Fields,
  name: string | null,
  { field, prop }: Spot,
  value: unknown,
  main: DesignNode
): Fields => {
  const at = (over.at ?? {}) as Record<string, Fields>;
  const into = name === null ? over : (at[name] ?? {});
  // An override's properties at a breakpoint stand in for all the main's there: it says them too.
  const mainAt = (main.at ?? {}) as Record<string, Fields | undefined>;
  const under = name === null ? undefined : mainAt[name]?.props;
  const set: Fields = {
    ...into,
    [field]:
      prop === undefined
        ? value
        : {
            ...(under as Fields | undefined),
            ...(into.props as Fields | undefined),
            [prop]: value,
          },
  };
  return name === null ? set : { ...over, at: { ...at, [name]: set } };
};

/** A spot the document sets itself, under a name of `at` or the override's own. */
interface SaidSpot {
  readonly name: string | null;
  readonly spot: Spot;
}

/** What the document says itself of each layer, by level: written whatever the main sets. */
type Said = ReadonlyMap<string, readonly SaidSpot[]>;

/** An override's fields, its own and under each name of its `at`. */
const levelsIn = (
  over: Fields
): readonly (readonly [string | null, Fields])[] => [
  [null, over],
  ...Object.entries((over.at ?? {}) as Record<string, Fields>),
];

/**
 * What the overrides of a detached instance and of its layers say of the layers it became: a
 * layer's fields of that layer, the instance's look and place of the root, and a value of one of
 * its properties of what the property set. A choice says nothing of its own: what its member
 * changes is told off what is drawn.
 */
const saidIn = (
  overrides: Overrides,
  way: readonly string[],
  file: AppComponentFile,
  layers: ReadonlyMap<string, string>
): Said => {
  const said = new Map<string, readonly SaidSpot[]>();
  const say = (layer: string, name: string | null, spot: Spot) => {
    const node = layers.get(layer);
    if (node !== undefined) {
      said.set(node, [...(said.get(node) ?? []), { name, spot }]);
    }
  };
  const ofProperty = (prop: string, name: string | null) => {
    const property = file.properties.find((p) => p.name === prop);
    const field = FIELD_OF_KIND[property?.kind ?? ""];
    if (field === undefined) {
      return;
    }
    for (const target of property?.targets ?? []) {
      say(
        target.node,
        name,
        target.prop === undefined
          ? { field }
          : { field: "props", prop: target.prop }
      );
    }
  };
  for (const [name, fields] of levelsIn(overrides[keyOf(way)] ?? {})) {
    for (const { field, prop } of spotsIn(fields)) {
      if (prop === undefined) {
        const under = fieldUnder(file.tree, field);
        if (under !== null) {
          say(file.tree.id, name, { field: under });
        }
      } else {
        ofProperty(prop, name);
      }
    }
  }
  for (const layer of layers.keys()) {
    for (const [name, fields] of levelsIn(
      overrides[keyOf([...way, layer])] ?? {}
    )) {
      for (const spot of spotsIn(fields)) {
        say(layer, name, spot);
      }
    }
  }
  return said;
};

/** A layer without what it holds. */
const alone = (node: DesignNode): DesignNode =>
  childrenOf(node).length > 0
    ? ({ ...node, children: [] } as DesignNode)
    : node;

/** An instance's layers as they are drawn, by the id each has once it is detached. */
type Layers = ReadonlyMap<string, DesignNode>;

/** A level, and the layers of a detached instance as the document draws them there. */
interface LevelDrawn {
  /** With none of the document's overrides of them, before the detach. */
  readonly bare: Layers;
  readonly holds: readonly string[];
  readonly name: string | null;
  /** The component's layers after the detach, with what each sets at its breakpoints. */
  readonly now: Layers;
  /** With the document's overrides, before the detach: what it goes on drawing. */
  readonly was: Layers;
}

/** The overrides of a detached instance without what makes it an instance of another component. */
const notSwapped = (overrides: Overrides, key: string): Overrides => {
  const own = overrides[key];
  if (own === undefined || !("component" in own)) {
    return overrides;
  }
  const { component: _, from: _from, props: _props, ...kept } = own;
  return { ...overrides, [key]: kept };
};

type NoneAt = (
  field: string,
  node: DesignNode,
  holds: readonly string[]
) => unknown;

/** What the document's overrides change of a layer as it is drawn, and what they say of it. */
const spotsOf = (
  id: string,
  levels: readonly LevelDrawn[],
  said: readonly SaidSpot[]
): readonly Spot[] => {
  const spots = new Map(said.map(({ spot }) => [spotKey(spot), spot]));
  for (const { bare, was } of levels) {
    const [before, without] = [was.get(id) ?? {}, bare.get(id) ?? {}];
    for (const spot of [...spotsIn(before), ...spotsIn(without)]) {
      if (!sameJson(valueAt(before, spot), valueAt(without, spot))) {
        spots.set(spotKey(spot), spot);
      }
    }
  }
  return [...spots.values()];
};

/** What a layer's override is, for the document to draw it as it did. */
const overrideOf = (
  id: string,
  levels: readonly LevelDrawn[],
  spots: readonly Spot[],
  said: readonly SaidSpot[],
  noneAt: NoneAt
): Fields => {
  let over: Fields = {};
  /** The value to write for the layer to draw what it did at a level, none where it does. */
  const neededAt = (
    { holds, name }: LevelDrawn,
    spot: Spot,
    main: DesignNode,
    before: DesignNode
  ): unknown => {
    const laid = { ...main } as unknown as Fields;
    layOverride(laid, over);
    const drawn = valueAt(
      resolveHolding(laid as unknown as DesignNode, holds),
      spot
    );
    const wanted = valueAt(before, spot);
    const isSaid = said.some(
      (one) => one.name === name && spotKey(one.spot) === spotKey(spot)
    );
    if (isSaid && wanted !== undefined) {
      return wanted;
    }
    const none =
      spot.prop === undefined ? noneAt(spot.field, before, holds) : null;
    // Where no value draws as none, the main's stays.
    const value = wanted ?? none;
    return sameJson(value, drawn ?? none) ? undefined : value;
  };
  for (const level of levels) {
    const [main, before] = [level.now.get(id), level.was.get(id)];
    if (!(main && before)) {
      continue;
    }
    for (const spot of spots) {
      const value =
        level.name !== null && FIXED_FIELDS.has(spot.field)
          ? undefined
          : neededAt(level, spot, main, before);
      if (value !== undefined) {
        over = withValue(over, level.name, spot, value, main);
      }
    }
  }
  return over;
};

/**
 * What an override says under the names of `at` that the design system has no breakpoint for (any
 * more): kept for the layer as they are, of the instance itself its look and place.
 */
const saidApart = (
  over: Fields | undefined,
  known: ReadonlySet<string>,
  isRoot: boolean
): Record<string, Fields> =>
  Object.fromEntries(
    Object.entries((over?.at ?? {}) as Record<string, Fields>).flatMap(
      ([name, set]) => {
        if (known.has(name)) {
          return [];
        }
        const { props: _, ...look } = set;
        return [[name, isRoot ? look : set]];
      }
    )
  );

/** Whether a key is of a detached instance, or of one of its layers. */
const isOf = ({ moved, way }: Reached, key: string) => {
  const own = keyOf([...way, moved.node]);
  return key === own || key.startsWith(`${own}${LAYER_SEPARATOR}`);
};

/**
 * What an instance's overrides of one detached instance become, `kept` being those of no detached
 * one; null where the layers it became are not drawn.
 */
const followedIn = (
  root: DesignNode,
  instance: InstanceNode,
  { moved, way }: Reached,
  kept: Overrides,
  sources: FollowSources
): Overrides | null => {
  const { after, before, breakpoints, catalogue } = sources;
  const ownWay = [...way, moved.node];
  const own = keyOf(ownWay);
  const under = `${own}${LAYER_SEPARATOR}`;
  const all = instance.overrides ?? {};
  const shown = { ...instance, overrides: notSwapped(all, own) };
  const bare = { ...instance, overrides: kept };
  const placeSources = { breakpoints, catalogue, fileOf: before };
  const layers = new Map(Object.entries(moved.layers));
  const paths = new Map<string, readonly DesignNode[]>();
  /** Where a layer of the detached instance sits, the instance itself without one. */
  const placeOfLayer = (layer: string | null, holds: readonly string[]) => {
    const id = keyOf([
      instance.id,
      ...ownWay,
      ...(layer === null ? [] : [layer]),
    ]);
    const path =
      paths.get(id) ??
      layerPath(root, id, before) ??
      layerPath(
        { ...shown, children: undefined, text: undefined } as InstanceNode,
        id,
        before
      ) ??
      [];
    paths.set(id, path);
    return parentPlaceHolding(path, placeSources, holds);
  };
  let file: AppComponentFile | undefined;
  const layersOf = (from: InstanceNode, holds: readonly string[]): Layers => {
    const { tree } = treeThrough(from, way, holds, before);
    const node = tree && findNode(tree, moved.node);
    if (node?.type !== "instance") {
      return new Map();
    }
    const at = resolveHolding(node, holds) as InstanceNode;
    file = before(at.component);
    if (!file) {
      return new Map();
    }
    const drawn = resolveHolding(
      expandAppInstance(file, at, (id) => layers.get(id) ?? id).tree,
      holds
    );
    const top = rootInForce(drawn, at, placeOfLayer(null, holds));
    return new Map(
      Array.from(walk(drawn), (layer) => [
        layer.id,
        alone(layer === drawn ? top : layer),
      ])
    );
  };
  const layersNow = (holds: readonly string[]): Layers => {
    const { tree } = treeThrough(bare, way, holds, after);
    return new Map(
      tree ? Array.from(walk(tree), (layer) => [layer.id, alone(layer)]) : []
    );
  };
  const levels = [null, ...breakpoints.map(({ name }) => name)].map(
    (name): LevelDrawn => {
      const holds = upTo(breakpoints, name);
      return {
        bare: layersOf(bare, holds),
        holds,
        name,
        now: layersNow(holds),
        was: layersOf(shown, holds),
      };
    }
  );
  if (!file || levels.some(({ now }) => now.size === 0)) {
    return null;
  }
  const said = saidIn(shown.overrides, ownWay, file, layers);
  const known = new Set(breakpoints.map(({ name }) => name));
  const out: Record<string, Fields> = {};
  for (const [layer, id] of layers) {
    if (!levels[0]?.now.has(id)) {
      continue;
    }
    const says = said.get(id) ?? [];
    const over = overrideOf(
      id,
      levels,
      spotsOf(id, levels, says),
      says,
      (field, node, holds) =>
        asNone(
          field,
          node,
          placeOfLayer(layer === file?.tree.id ? null : layer, holds)
        )
    );
    const apart = saidApart(all[`${under}${layer}`], known, false);
    if (layer === file.tree.id) {
      // As the canvas lays the two: the instance's look over its root's.
      for (const [name, set] of Object.entries(
        saidApart(all[own], known, true)
      )) {
        apart[name] = { ...apart[name], ...set };
      }
    }
    const at = { ...(over.at as Fields | undefined), ...apart };
    const fields = { ...over, ...(Object.keys(at).length > 0 && { at }) };
    if (Object.keys(fields).length > 0) {
      out[keyOf([...way, id])] = fields;
    }
    // What reaches through the layer, an instance, to a layer of its own goes on as it is.
    for (const [key, through] of Object.entries(all)) {
      const inside = `${under}${layer}${LAYER_SEPARATOR}`;
      if (key.startsWith(inside)) {
        out[keyOf([...way, id, key.slice(inside.length)])] = through;
      }
    }
  }
  return out as Overrides;
};

/** An instance's overrides once what it detached is followed, and what could not be read. */
const followedAt = (
  root: DesignNode,
  node: InstanceNode,
  gone: ReadonlySet<string>,
  sources: FollowSources
): { readonly overrides?: Overrides; readonly unread: readonly string[] } => {
  const all = Object.entries(node.overrides ?? {});
  const unread: string[] = [];
  const reached = new Map<string, Reached>();
  for (const [key] of all) {
    const found = wayOf(key).some((id) => gone.has(id))
      ? reachedBy(node, key, sources)
      : null;
    if (found && "unread" in found) {
      unread.push(found.unread);
    } else if (found) {
      reached.set(keyOf([...found.way, found.moved.node]), found);
    }
  }
  if (reached.size === 0) {
    return { unread };
  }
  const detached = [...reached.values()];
  const kept = Object.fromEntries(
    all.filter(([key]) => !detached.some((one) => isOf(one, key)))
  ) as Overrides;
  const overrides = { ...kept };
  for (const one of detached) {
    Object.assign(
      overrides,
      followedIn(root, node, one, kept, sources) ??
        Object.fromEntries(all.filter(([key]) => isOf(one, key)))
    );
  }
  return sameJson(overrides, node.overrides)
    ? { unread }
    : { overrides, unread };
};

/** The overrides of each instance of a tree that change, by its id, and what could not be read. */
const followedOf = (root: DesignNode, sources: FollowSources) => {
  const gone = new Set(
    [...sources.moved.values()].flat().map(({ node }) => node)
  );
  const changed = new Map<string, Overrides>();
  const unread = new Set<string>();
  for (const node of walk(root)) {
    if (node.type !== "instance" || node.from !== APP_FROM) {
      continue;
    }
    const followed = followedAt(root, node, gone, sources);
    for (const name of followed.unread) {
      unread.add(name);
    }
    if (followed.overrides) {
      changed.set(node.id, followed.overrides);
    }
  }
  return { changed, unread: [...unread] };
};

/**
 * What a document's tree takes for its instance overrides to follow what a step detached: an
 * operation for each instance that has such an override, none where it has none. A component's own
 * tree is followed in before the documents that place it, which are drawn from it.
 */
export const overridesFollowing = (sources: FollowSources): Follow => {
  const followed = new Map<string, AppComponentFile | undefined>();
  const after: AppFileOf = (name) => {
    if (!followed.has(name)) {
      const file = sources.after(name);
      // A component that places itself draws nothing there, whichever of its files is read.
      followed.set(name, file);
      if (file) {
        const { changed } = followedOf(file.tree, { ...sources, after });
        followed.set(
          name,
          changed.size === 0
            ? file
            : {
                ...file,
                tree: mapTree(file.tree, (node) => {
                  const overrides = changed.get(node.id);
                  return overrides
                    ? ({ ...node, overrides } as DesignNode)
                    : node;
                }),
              }
        );
      }
    }
    return followed.get(name);
  };
  return (root) => {
    const { changed, unread } = followedOf(root, { ...sources, after });
    return {
      ops: Array.from(changed, ([id, overrides]) => ({
        id,
        op: "update" as const,
        set: {
          overrides: Object.keys(overrides).length > 0 ? overrides : null,
        },
      })),
      unread,
    };
  };
};

/** What keeping a swapped layer as it was takes: the components' files before a change, and after. */
export interface SwapSources {
  readonly after: AppFileOf;
  readonly before: AppFileOf;
  readonly breakpoints: readonly Breakpoint[];
  /** The component changed, whose own instances are followed by its new names. */
  readonly component: string;
}

/** The keys of an instance's overrides that swap a layer for an instance of another component. */
const swapsIn = (instance: InstanceNode): readonly string[] =>
  Object.entries(instance.overrides ?? {}).flatMap(([key, over]) =>
    "component" in over ? [key] : []
  );

/** Whether a document swaps a layer of an instance for an instance of another component. */
export const hasSwaps = (root: DesignNode): boolean =>
  [...walk(root)].some(
    (node) => node.type === "instance" && swapsIn(node).length > 0
  );

/**
 * What the override of a swapped layer has to say for the layer to be given what it was before a
 * change: the properties its component has that no longer reach it, and `null` for those that do
 * only now.
 */
const givenBefore = (
  was: InstanceNode,
  now: InstanceNode,
  key: string,
  { after, before, breakpoints, component }: SwapSources
): Fields => {
  const way = wayOf(key);
  const id = way.at(-1) ?? "";
  let swappedFor: string | undefined;
  const levels = [null, ...breakpoints.map(({ name }) => name)].map(
    (name): LevelDrawn => {
      const holds = upTo(breakpoints, name);
      const layerOf = (instance: InstanceNode, fileOf: AppFileOf) =>
        findNode(
          treeThrough(instance, way.slice(0, -1), holds, fileOf).tree,
          id
        );
      const layers = (layer: DesignNode | null): Layers =>
        new Map(layer?.type === "instance" ? [[id, layer]] : []);
      const held = (layer: DesignNode | null) =>
        layer && resolveHolding(layer, holds);
      const [old, next] = [layerOf(was, before), layerOf(now, after)];
      if (old?.type === "instance" && old.from === APP_FROM) {
        swappedFor = old.component;
      }
      return {
        bare: layers(held(next)),
        holds,
        name,
        now: layers(next),
        was: layers(held(old)),
      };
    }
  );
  if (swappedFor === component) {
    return {};
  }
  const file = swappedFor === undefined ? undefined : before(swappedFor);
  const spots = spotsOf(id, levels, []).filter(
    ({ field, prop }) =>
      field === "props" &&
      (!file || file.properties.some((property) => property.name === prop))
  );
  return overrideOf(id, levels, spots, [], () => null);
};

/**
 * The operations that leave each layer a document swapped for another component given what it was
 * before a change to the components around it, which set what the component has there and not what
 * it was swapped for. `now` is the document with the change followed. None where nothing differs.
 */
export const swapsKept = (
  root: DesignNode,
  now: DesignNode,
  sources: SwapSources
): DocOp[] =>
  [...walk(root)].flatMap((was): DocOp[] => {
    const keys = was.type === "instance" ? swapsIn(was) : [];
    const next = keys.length > 0 ? findNode(now, was.id) : null;
    if (was.type !== "instance" || next?.type !== "instance") {
      return [];
    }
    const kept = keys.flatMap((key) => {
      const given = givenBefore(was, next, key, sources);
      if (Object.keys(given).length === 0) {
        return [];
      }
      const over: Fields = { ...next.overrides?.[key] };
      layOverride(over, given, false);
      return [[key, over] as const];
    });
    return kept.length > 0
      ? [
          {
            id: was.id,
            op: "update",
            set: {
              overrides: {
                ...next.overrides,
                ...Object.fromEntries(kept),
              } as Overrides,
            },
          },
        ]
      : [];
  });
