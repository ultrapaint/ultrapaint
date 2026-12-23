/**
 * The addresses the components of a tree lead to (ADR 0015), rewritten where a page's URL changes:
 * an item's `href` in a list whose items have one, a component's own `href`, and an app
 * component's property that sets either. Which props those are is the catalogue's to say, so a
 * component that gains an address needs nothing here; an `href` its component does not draw is
 * left as it is.
 *
 * Pure: the tree given back is the same object when nothing in it changed.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { PropMeta } from "@ultrapaint/contracts/catalogue";
import { APP_FROM, SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import {
  type AppComponentFile,
  appComponentsIn,
  type ComponentFile,
} from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import {
  type AppFileOf,
  LAYER_SEPARATOR,
} from "@ultrapaint/design-document/instance-layers";
import {
  childrenOf,
  findNode,
  isRecord,
} from "@ultrapaint/design-document/tree";
import { systemComponentOf } from "./catalogue.ts";
import { detailsOf, isDetailed } from "./list-items.ts";

/** What an address becomes, or undefined to leave it. */
export type AddressMap = (address: string) => string | undefined;

type Placed = Pick<InstanceNode, "component" | "from">;
type Props = Readonly<Record<string, JsonValue>>;

const fileFinder = (files: readonly ComponentFile[]): AppFileOf => {
  const apps = new Map(appComponentsIn(files).map((f) => [f.name, f]));
  return (name) => apps.get(name);
};

/** Whether a system component's prop is an address, or a list whose items have one. */
const holdsAddress = ({ form, name, type }: PropMeta): boolean =>
  type.kind === "list"
    ? (form?.details?.includes("href") ?? false)
    : name === "href";

/**
 * The system component's prop an instance's prop sets: its own, or the one an app component's
 * property is put in, through as many app components as it takes. A property that sets several
 * is known by the first that holds an address.
 */
const drawnProp = (
  placed: Placed,
  name: string,
  fileOf: AppFileOf,
  through: readonly string[] = []
): PropMeta | undefined => {
  if (placed.from === SYSTEM_FROM) {
    const prop = systemComponentOf(placed.component)?.props.find(
      (p) => p.name === name
    );
    return prop && holdsAddress(prop) ? prop : undefined;
  }
  const file = fileOf(placed.component);
  // A component that places itself is refused where it is read; here it only ends.
  if (!file || through.includes(file.name)) {
    return undefined;
  }
  const targets = file.properties.find((p) => p.name === name)?.targets ?? [];
  for (const { node, prop } of targets) {
    const target = prop === undefined ? null : findNode(file.tree, node);
    const drawn =
      prop !== undefined && target?.type === "instance"
        ? drawnProp(target, prop, fileOf, [...through, file.name])
        : undefined;
    if (drawn) {
      return drawn;
    }
  }
  return undefined;
};

/**
 * What a layer an instance overrides places, by the way to it (`nav/card`): found in the files of
 * the components on that way, so whether or not the instance draws the layer now.
 */
const placedAt = (
  instance: Placed,
  layer: string,
  fileOf: AppFileOf
): Placed | undefined => {
  let placed: Placed | undefined = instance;
  for (const id of layer.split(LAYER_SEPARATOR)) {
    const file: AppComponentFile | undefined =
      placed?.from === APP_FROM ? fileOf(placed.component) : undefined;
    const node: DesignNode | null = file ? findNode(file.tree, id) : null;
    placed = node?.type === "instance" ? node : undefined;
  }
  return placed;
};

const mapped = (address: string, map: AddressMap) => map(address) ?? address;

/** A prop's value with its addresses rewritten; the same value when none changed. */
const valueAt = (
  prop: PropMeta,
  value: JsonValue,
  map: AddressMap
): JsonValue => {
  if (typeof value === "string") {
    // A list written as text holds labels alone.
    return prop.type.kind === "list" ? value : mapped(value, map);
  }
  if (!Array.isArray(value)) {
    return value;
  }
  const list: readonly JsonValue[] = value;
  const items = list.map((item, at) => {
    if (
      !(
        isDetailed(item) &&
        typeof item.href === "string" &&
        detailsOf(list, at, prop.form).includes("href")
      )
    ) {
      return item;
    }
    const href = mapped(item.href, map);
    return href === item.href ? item : { ...item, href };
  });
  return items.some((item, at) => item !== list[at]) ? items : value;
};

/** An object with some of its values changed; the same object when none did. */
const changedIn = <T extends object>(
  from: T,
  change: (key: string, value: unknown) => unknown
): T => {
  const entries = Object.entries(from);
  const next = entries.map(
    ([key, value]) => [key, change(key, value)] as const
  );
  return next.some(([, value], at) => value !== entries[at]?.[1])
    ? (Object.fromEntries(next) as T)
    : from;
};

/**
 * The tree's components with the addresses they hold rewritten as `map` says: set on an instance,
 * at a breakpoint or in a variant alone, on a layer of an app component's instance, and on what a
 * slot of either holds. `files` are the project's components.
 */
export const withAddresses = (
  root: DesignNode,
  files: readonly ComponentFile[],
  map: AddressMap
): DesignNode => {
  const fileOf = fileFinder(files);
  /** The `props` of an instance's fields, and those of each place of its `at`. */
  const fieldsOf = <T extends object>(placed: Placed, fields: T): T =>
    changedIn(fields, (key, value) => {
      if (key === "props" && isRecord(value)) {
        return changedIn(value as Props, (name, set) => {
          const prop = drawnProp(placed, name, fileOf);
          return prop ? valueAt(prop, set as JsonValue, map) : set;
        });
      }
      return key === "at" && isRecord(value)
        ? changedIn(value, (_, over) =>
            isRecord(over) ? fieldsOf(placed, over) : over
          )
        : value;
    });
  const overridesOf = (instance: InstanceNode) =>
    changedIn(instance.overrides ?? {}, (layer, over) => {
      const placed = placedAt(instance, layer, fileOf);
      return placed && isRecord(over) ? fieldsOf(placed, over) : over;
    });
  const visit = (node: DesignNode): DesignNode => {
    const own = node.type === "instance" ? fieldsOf(node, node) : node;
    return changedIn(own, (key, value) => {
      if (key === "overrides" && node.type === "instance") {
        return isRecord(value) ? overridesOf(node) : value;
      }
      if (key !== "children") {
        return value;
      }
      const children = childrenOf(node);
      const next = children.map(visit);
      return next.some((child, at) => child !== children[at]) ? next : value;
    });
  };
  return visit(root);
};

/** An app component with the addresses its properties start as rewritten as `map` says. */
export const withStartAddresses = (
  file: AppComponentFile,
  files: readonly ComponentFile[],
  map: AddressMap
): AppComponentFile => {
  const fileOf = fileFinder(files);
  const properties = file.properties.map((property) => {
    const prop = drawnProp(
      { component: file.name, from: APP_FROM },
      property.name,
      fileOf
    );
    const value = prop ? valueAt(prop, property.default, map) : undefined;
    return value === undefined || value === property.default
      ? property
      : { ...property, default: value };
  });
  return properties.every((property, at) => property === file.properties[at])
    ? file
    : { ...file, properties };
};
