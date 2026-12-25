/**
 * An app component's instance as the nodes it draws (ADR 0015): the component's tree with the
 * instance's property values in it, the values of each choice's member laid over the nodes that
 * keep them (`at["size=lg"]`, as a breakpoint's), the instance's children in the slots they name,
 * and its instance overrides of its layers over all of it (ADR 0015). The renderer
 * draws it in the instance's place; "Detach" puts it there for good, with ids of its own. Nested
 * app components stay instances, handed the instance overrides of their layers: each is drawn as its own
 * when it is.
 *
 * Pure, and free of the catalogue: the server, the renderer and the editor share it.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { ComponentSlot } from "@ultrapaint/contracts/catalogue";
import {
  APP_FROM,
  isVariantKey,
  variantKey,
} from "@ultrapaint/contracts/component-names";
import type {
  AppComponentFile,
  AppSlot,
  ComponentFile,
  ComponentProperty,
} from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { layOver } from "./breakpoints.ts";
import { type IdGenerator, idPrefix } from "./ids.ts";
import { fillSlots } from "./slots.ts";
import { childrenOf, walk } from "./tree.ts";

type Fields = Record<string, unknown>;

/** What a property is drawn with: the instance's value, or the property's default. */
const propertyValue = (
  property: ComponentProperty,
  props: InstanceNode["props"]
): JsonValue => {
  const given = props?.[property.name];
  if (given === undefined || given === null) {
    return property.default;
  }
  if (property.kind === "choice" && property.members) {
    return typeof given === "string" && property.members.includes(given)
      ? given
      : property.default;
  }
  return given;
};

/** The keys of `at` the instance's choices pick: `size=lg` for a size `lg`. */
const chosenKeys = (
  file: AppComponentFile,
  props: InstanceNode["props"]
): string[] =>
  file.properties.flatMap((p) => {
    const value = propertyValue(p, props);
    return p.kind === "choice" && typeof value === "string"
      ? [variantKey(p.name, value)]
      : [];
  });

/** A node with the chosen members' overrides laid over it, and no variant's left in its `at`. */
const withVariants = (node: DesignNode, chosen: readonly string[]): Fields => {
  const { at, ...own } = node as DesignNode & { at?: Record<string, Fields> };
  const fields: Fields = { ...own };
  if (!at) {
    return fields;
  }
  for (const key of chosen) {
    const over = at[key];
    if (over) {
      layOver(fields, over);
    }
  }
  const breakpoints = Object.entries(at).filter(([key]) => !isVariantKey(key));
  if (breakpoints.length > 0) {
    fields.at = Object.fromEntries(breakpoints);
  }
  return fields;
};

type Overrides = NonNullable<InstanceNode["overrides"]>;

/** The kinds of layer an instance override can turn into one another. */
const CONTAINER_KINDS: ReadonlySet<string> = new Set([
  "group",
  "row",
  "column",
]);

/** Whether a layer of kind `from` may be drawn as `to`: a container as another container. */
const turnsKind = (from: unknown, to: unknown) =>
  CONTAINER_KINDS.has(String(from)) && CONTAINER_KINDS.has(String(to));

/**
 * Props laid over a layer's, a `null` taking one out (a swapped instance's, ADR 0015); over
 * another override's (`onLayer` false), kept as they are.
 */
const layProps = (props: unknown, over: object, onLayer: boolean) => {
  const laid = { ...(props as Fields | undefined), ...over };
  return onLayer
    ? Object.fromEntries(Object.entries(laid).filter(([, v]) => v !== null))
    : laid;
};

/**
 * A layer's instance override laid over it (ADR 0015): its fields over the layer's, a breakpoint's
 * beside the layer's own at that breakpoint, a nested instance's props over its own, a `null` one
 * taking the main's out. Laid over another override (`onLayer` false), it is merged as it is.
 */
const layOverride = (fields: Fields, over: Fields, onLayer = true) => {
  for (const [key, value] of Object.entries(over)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (key === "props" && typeof value === "object") {
      fields.props = layProps(fields.props, value, onLayer);
    } else if (key === "type" && onLayer && !turnsKind(fields.type, value)) {
      // Only a container's kind is turned, a group, a row or a column into another of the three.
    } else if (key === "at" && typeof value === "object") {
      const at = { ...(fields.at as Record<string, Fields> | undefined) };
      for (const [name, set] of Object.entries(
        value as Record<string, Fields>
      )) {
        at[name] = { ...at[name], ...set };
      }
      fields.at = at;
    } else {
      fields[key] = value;
    }
  }
};

/**
 * The overrides a nested instance `layer` is handed: those of the ways through it, `"nav/label"`
 * as its `"label"`, laid over its own, layer by layer.
 */
const handedOn = (
  own: Overrides | undefined,
  overrides: Overrides,
  layer: string
): Overrides | undefined => {
  const prefix = `${layer}/`;
  const handed = Object.entries(overrides).filter(([key]) =>
    key.startsWith(prefix)
  );
  if (handed.length === 0) {
    return own;
  }
  const out: Record<string, Fields> = { ...own };
  for (const [key, over] of handed) {
    const inner = key.slice(prefix.length);
    // Merged as they are: what they may change is checked on the layer they are laid over.
    const fields: Fields = { ...out[inner] };
    layOverride(fields, over, false);
    out[inner] = fields;
  }
  return out as Overrides;
};

/**
 * The instance's own changes to a layer, which win over the main component's, its member's
 * included (ADR 0015); a nested instance is handed the overrides of its layers.
 */
const overrideLayer = (
  fields: Fields,
  overrides: Overrides,
  node: DesignNode
) => {
  const over = overrides[node.id];
  if (over) {
    layOverride(fields, over);
  }
  if (node.type === "instance") {
    const handed = handedOn(
      fields.overrides as Overrides | undefined,
      overrides,
      node.id
    );
    if (handed) {
      fields.overrides = handed;
    }
  }
};

/** What setting a property's value does to a node it targets. */
const setOn = (
  fields: Fields,
  property: ComponentProperty,
  value: JsonValue,
  prop: string | undefined
) => {
  if (prop !== undefined) {
    if (fields.type === "instance") {
      fields.props = { ...(fields.props as Fields | undefined), [prop]: value };
    }
    return;
  }
  if (property.kind === "boolean") {
    fields.hidden = value !== true;
  } else if (property.kind === "text" && typeof value === "string") {
    if (fields.type === "text") {
      fields.text = value;
    } else if (fields.type === "instance" && fields.children === undefined) {
      fields.text = value;
    }
  } else if (
    property.kind === "image" &&
    typeof value === "string" &&
    fields.type === "image"
  ) {
    fields.src = value;
  }
};

/** An app component's slot as the catalogue lists a slot (ADR 0001). */
export const componentSlotOf = (slot: AppSlot): ComponentSlot => ({
  holds: slot.default ? "default" : "nodes",
  label: slot.label ?? slot.name,
  name: slot.name,
});

/** What drawing an instance comes to. */
interface Expanded {
  /** The ids of the instance's own children put in its slots: the page's nodes, not the component's. */
  readonly filled: ReadonlySet<string>;
  readonly tree: DesignNode;
}

/**
 * The tree an instance of `file` draws. `rename` gives the component's nodes other ids (a detach's
 * new ones); the instance's children keep theirs.
 */
export const expandAppInstance = (
  file: AppComponentFile,
  instance: InstanceNode,
  rename: (id: string) => string = (id) => id
): Expanded => {
  const chosen = chosenKeys(file, instance.props);
  const targets = new Map<
    string,
    {
      property: ComponentProperty;
      prop: string | undefined;
      value: JsonValue;
    }[]
  >();
  for (const property of file.properties) {
    const value = propertyValue(property, instance.props);
    for (const target of property.targets ?? []) {
      targets.set(target.node, [
        ...(targets.get(target.node) ?? []),
        { prop: target.prop, property, value },
      ]);
    }
  }
  // The slots' containers, by id, hold the children that fill them (`fillSlots`).
  const fills = new Map<string, DesignNode[]>();
  const bySlot = fillSlots(instance, file.slots.map(componentSlotOf));
  for (const slot of file.slots) {
    const fill = bySlot.get(slot.name);
    if (fill?.given) {
      fills.set(
        slot.node,
        fill.nodes.map(({ slot: _slot, ...child }) => child as DesignNode)
      );
    }
  }
  const filled = new Set<string>();
  const overrides: Overrides = instance.overrides ?? {};
  const visit = (node: DesignNode): DesignNode => {
    const fields = withVariants(node, chosen);
    for (const { property, prop, value } of targets.get(node.id) ?? []) {
      setOn(fields, property, value, prop);
    }
    overrideLayer(fields, overrides, node);
    fields.id = rename(node.id);
    const fill = fills.get(node.id);
    if (fill) {
      for (const child of fill) {
        filled.add(child.id);
      }
      fields.children = fill;
      if (fields.type === "instance") {
        fields.text = undefined;
      }
    } else if ("children" in node && node.children) {
      fields.children = childrenOf(node).map(visit);
    }
    return fields as unknown as DesignNode;
  };
  return { filled, tree: visit(file.tree) };
};

/**
 * What a node says of where it sits on its page, and what it is called there: what the instance
 * made of nodes keeps of them, and the nodes detached from an instance keep of it.
 */
const PLACEMENT = [
  "height",
  "hidden",
  "link",
  "locked",
  "margin",
  "maxHeight",
  "maxWidth",
  "minHeight",
  "minWidth",
  "name",
  "pageChange",
  "slot",
  "width",
  "x",
  "y",
] as const;

/**
 * An instance detached from its component (ADR 0015): the tree it draws, with its property values,
 * its choices' overrides and its slots' contents baked in, its nodes given new ids by `next`, and
 * its root where the instance was at every breakpoint. Nested components stay instances.
 */
export const detachedOf = (
  file: AppComponentFile,
  instance: InstanceNode,
  next: IdGenerator
): DesignNode => {
  const types = new Map<string, string>();
  const visit = (node: DesignNode) => {
    types.set(node.id, node.type);
    childrenOf(node).forEach(visit);
  };
  visit(file.tree);
  const { tree } = expandAppInstance(file, instance, (id) =>
    next(idPrefix(types.get(id) ?? "n"))
  );
  return treeInPlaceOf(tree, instance);
};

/** A node's fields that `keep` takes, its own and each of its `at`'s; one left with none is out. */
const fieldsWhere = (node: DesignNode, keep: (key: string) => boolean) => {
  const { at, ...own } = node as DesignNode & { at?: Record<string, Fields> };
  const kept = (fields: object): Fields =>
    Object.fromEntries(
      Object.entries(fields).filter(
        ([key, value]) => value !== undefined && keep(key)
      )
    );
  const keptAt = Object.entries(at ?? {}).flatMap(([name, set]) => {
    const fields = kept(set);
    return Object.keys(fields).length > 0 ? [[name, fields] as const] : [];
  });
  return {
    ...kept(own),
    ...(keptAt.length > 0 && { at: Object.fromEntries(keptAt) }),
  };
};

const isPlacement = (key: string) =>
  (PLACEMENT as readonly string[]).includes(key);

/** Where a node sits, as `PLACEMENT` says, its own and at each breakpoint. */
export const placementOf = (
  node: DesignNode
): Fields & { readonly at?: Record<string, Fields> } =>
  fieldsWhere(node, isPlacement);

/** A node without where it sits at any width: what a component's tree keeps of it. */
const unplaced = (node: DesignNode): DesignNode =>
  fieldsWhere(node, (key) => !isPlacement(key)) as unknown as DesignNode;

/**
 * The tree an instance draws, put where the instance sits: its place over the tree's own, at every
 * breakpoint, and whatever else the tree sets at one kept.
 */
export const treeInPlaceOf = (
  tree: DesignNode,
  instance: DesignNode
): DesignNode => {
  const { at: placedAt = {}, ...placed } = placementOf(instance);
  const at = { ...(tree.at as Record<string, Fields> | undefined) };
  for (const [name, set] of Object.entries(placedAt)) {
    at[name] = { ...at[name], ...set };
  }
  return {
    ...tree,
    ...placed,
    ...(Object.keys(at).length > 0 && { at }),
  } as DesignNode;
};

/**
 * Sibling nodes of a page made an app component named `name` (ADR 0015), as `detachedOf` undoes:
 * its tree is the one node without where it sits, or several in a row or a column as `container`
 * lays them out; the instance that takes their place keeps where the one node sat at every
 * breakpoint, and its id.
 */
export const appComponentFrom = (
  name: string,
  nodes: readonly DesignNode[],
  container: DesignNode,
  next: IdGenerator
): { readonly file: AppComponentFile; readonly instance: InstanceNode } => {
  const [only, ...more] = nodes;
  const one = only && more.length === 0 ? only : undefined;
  const type = container.type === "row" ? "row" : "column";
  const tree: DesignNode = one
    ? unplaced(one)
    : ({
        // Each keeps its size in the new container; the slot it filled was the page's.
        children: nodes.map(({ slot: _slot, ...node }) => node as DesignNode),
        gap: 8,
        id: next(idPrefix(type)),
        type,
      } as DesignNode);
  return {
    file: {
      name,
      origin: "app",
      properties: [],
      slots: [],
      tree,
      version: 1,
    },
    instance: {
      ...(one && placementOf(one)),
      component: name,
      from: APP_FROM,
      id: one?.id ?? next(idPrefix("instance")),
      type: "instance",
    } as InstanceNode,
  };
};

/** The components a tree places itself, by name: the system's and the app's. */
export const componentsPlaced = (
  root: DesignNode | null | undefined
): Set<string> => {
  const placed = new Set<string>();
  if (root) {
    for (const node of walk(root)) {
      if (node.type === "instance") {
        placed.add(node.component);
      }
    }
  }
  return placed;
};

/**
 * The components a tree is drawn from, by name: those it places (`componentsPlaced`), and those they
 * place in turn. A change to the file of any of them changes how the tree is drawn.
 */
export const componentsDrawn = (
  placed: ReadonlySet<string>,
  files: readonly ComponentFile[]
): Set<string> => {
  const drawn = new Set(placed);
  // What is added while the set is read is read too.
  for (const name of drawn) {
    const file = files.find((c) => c.name === name);
    if (file?.origin === "app") {
      for (const inner of componentsPlaced(file.tree)) {
        drawn.add(inner);
      }
    }
  }
  return drawn;
};

/** The files of the components a tree is drawn from (`componentsDrawn`), in the files' order. */
export const componentFilesDrawn = (
  placed: ReadonlySet<string>,
  files: readonly ComponentFile[]
): readonly ComponentFile[] => {
  const drawn = componentsDrawn(placed, files);
  return files.filter(({ name }) => drawn.has(name));
};

/** The app components a tree places, by name, nested ones not included. */
const appComponentsPlaced = (root: DesignNode): Set<string> => {
  const names = new Set<string>();
  const visit = (node: DesignNode) => {
    if (node.type === "instance" && node.from === APP_FROM) {
      names.add(node.component);
    }
    for (const child of childrenOf(node)) {
      visit(child);
    }
  };
  visit(root);
  return names;
};

/**
 * A way round through the app components, when there is one: `["Card", "Row", "Card"]` for a Card
 * that places a Row that places a Card. Such a component would draw itself forever. `through`: only
 * a way round that component, whatever other one there is.
 */
export const appComponentCycle = (
  files: readonly AppComponentFile[],
  through?: string
): readonly string[] | null => {
  const byName = new Map(files.map((f) => [f.name, f]));
  const done = new Set<string>();
  const visit = (name: string, path: readonly string[]): string[] | null => {
    if (path.includes(name)) {
      return through === undefined || name === through
        ? [...path.slice(path.indexOf(name)), name]
        : null;
    }
    if (done.has(name)) {
      return null;
    }
    const file = byName.get(name);
    if (file) {
      for (const inner of appComponentsPlaced(file.tree)) {
        const cycle = visit(inner, [...path, name]);
        if (cycle) {
          return cycle;
        }
      }
    }
    done.add(name);
    return null;
  };
  for (const file of files) {
    if (through !== undefined && file.name !== through) {
      continue;
    }
    const cycle = visit(file.name, []);
    if (cycle) {
      return cycle;
    }
  }
  return null;
};
