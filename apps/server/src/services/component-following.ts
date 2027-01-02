/**
 * What follows a change to an app component's properties outside its own file (ADR 0015): a
 * property, or a choice's member, renamed or taken out is renamed or taken out of what every
 * instance of it is given. A document gives it in an instance's own props and, where the instance
 * is in another component, in its instance overrides (`instanceOps`); a component that holds an
 * instance gives it through its own properties (`settersFollowed`). A member taken out that such
 * a property still passes draws the default. What a document swapped the instance for is given
 * what it was (`documentFollowed`).
 *
 * Pure: `ComponentService` follows with it in the change's own undo step.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { PropertyTarget } from "@ultrapaint/contracts/component-parts";
import {
  APP_FROM,
  type AppComponentFile,
  type ComponentChange,
  type ComponentFile,
} from "@ultrapaint/contracts/components";
import type {
  DesignNode,
  DocOp,
  InstanceNode,
} from "@ultrapaint/contracts/document";
import type { Breakpoint } from "@ultrapaint/design-document/breakpoints";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import type { AppFileOf } from "@ultrapaint/design-document/instance-layers";
import { applyOps } from "@ultrapaint/design-document/ops";
import {
  hasSwaps,
  layerNamed,
  swapsKept,
} from "@ultrapaint/design-document/overrides-following";
import {
  passedAsVariants,
  setterOf,
} from "@ultrapaint/design-document/properties-around";
import { findNode, walk } from "@ultrapaint/design-document/tree";
import { appFileAmong } from "./detach-following.ts";

type Props = Readonly<Record<string, JsonValue>>;
type Overrides = NonNullable<InstanceNode["overrides"]>;
/** What an instance, or an instance override, sets: its props, and those under each name of `at`. */
interface Given {
  readonly at?: Readonly<Record<string, Given>>;
  readonly props?: Props;
}

/**
 * Whether a change may be followed outside the component's file: a property or a member renamed or
 * taken out, or a choice's members given, which may leave one out. No document is read for any
 * other.
 */
export const isFollowed = (change: ComponentChange): boolean =>
  change.op === "renameProperty" ||
  change.op === "removeProperty" ||
  change.op === "renameMember" ||
  (change.op === "setProperty" && change.members !== undefined);

/**
 * What a change does to an instance's props (a property renamed or taken out, a member renamed
 * or gone), as `setProps` takes them; null when it does nothing to them.
 */
const propsChange = (
  change: ComponentChange,
  props: Props | undefined
): Record<string, JsonValue> | null => {
  if (!props) {
    return null;
  }
  switch (change.op) {
    case "renameProperty":
      return change.name in props
        ? {
            [change.name]: null,
            [change.to.trim()]: props[change.name] ?? null,
          }
        : null;
    case "removeProperty":
      return change.name in props ? { [change.name]: null } : null;
    case "renameMember":
      return props[change.property] === change.member
        ? { [change.property]: change.to.trim() }
        : null;
    case "setProperty": {
      const value = props[change.name];
      return change.members !== undefined &&
        typeof value === "string" &&
        !change.members.includes(value)
        ? { [change.name]: null }
        : null;
    }
    default:
      return null;
  }
};

/** Whether a node is an instance of this app component. */
const isOf = (node: DesignNode | null, component: string) =>
  node?.type === "instance" &&
  node.from === APP_FROM &&
  node.component === component;

/** The operations that set an instance's own props as a change leaves them. */
const ownOps = (node: InstanceNode, change: ComponentChange): DocOp[] => {
  const { at = {}, props } = node as Given;
  const base = propsChange(change, props);
  return [
    ...(base ? [{ id: node.id, op: "setProps" as const, props: base }] : []),
    ...Object.entries(at).flatMap(([key, over]): DocOp[] => {
      const set = propsChange(change, over.props);
      return set ? [{ at: key, id: node.id, op: "setProps", props: set }] : [];
    }),
  ];
};

/**
 * An instance override's props as a change leaves them, the same where it does nothing to them. A
 * `null`, which takes the main component's value out, goes on taking it out under the new name.
 */
const overrideProps = (
  change: ComponentChange,
  props: Props | undefined
): Props | undefined => {
  const set = propsChange(change, props);
  if (!set) {
    return props;
  }
  const to = change.op === "renameProperty" ? change.to.trim() : undefined;
  return Object.fromEntries(
    Object.entries({ ...props, ...set }).filter(
      ([name, value]) => value !== null || !(name in set) || name === to
    )
  );
};

/** What an instance override sets, with its props as a change leaves them; none where nothing is left. */
const withProps = <G extends Given>(
  given: G,
  props: Props | undefined,
  keepsEmpty: boolean
): G | undefined => {
  if (props === given.props) {
    return given;
  }
  const { props: _, ...rest } = given;
  const isEmpty = Object.keys(props ?? {}).length === 0 && !keepsEmpty;
  const next = (isEmpty ? rest : { ...given, props }) as G;
  return Object.keys(next).length > 0 ? next : undefined;
};

/**
 * An instance override as a change leaves it, none where it set nothing else. The props it sets at
 * a breakpoint replace all that `main`, the layer without it, sets there (`layOverride`): where the
 * change empties them and `main` sets another, they stay, empty, to go on hiding it.
 */
const overrideFollowed = (
  given: Given,
  change: ComponentChange,
  main: () => DesignNode | null
): Given | undefined => {
  const at = Object.entries(given.at ?? {}).flatMap(([name, over]) => {
    const props = overrideProps(change, over.props);
    const hides =
      props !== over.props &&
      Object.keys((main() as Given | null)?.at?.[name]?.props ?? {}).some(
        (prop) => !(prop in (over.props ?? {}))
      );
    const next = withProps(over, props, hides);
    return next ? [[name, next] as const] : [];
  });
  const { at: _, ...own } = given;
  return withProps(
    at.length > 0 ? { ...own, at: Object.fromEntries(at) } : own,
    overrideProps(change, given.props),
    false
  );
};

/** Whether a change does something to what an instance override sets. */
const isReached = (given: Given, change: ComponentChange) =>
  [given, ...Object.values(given.at ?? {})].some(
    ({ props }) => propsChange(change, props) !== null
  );

/**
 * An instance's overrides as a change to `component` leaves them; none where it does nothing to
 * them. Followed where the layer a key names is an instance of the component, as the instance
 * draws it.
 */
const overridesFollowed = (
  instance: InstanceNode,
  component: string,
  change: ComponentChange,
  fileOf: AppFileOf
): Overrides | undefined => {
  const all = instance.overrides ?? {};
  const reached = Object.keys(all).filter(
    (key) =>
      isReached(all[key] as Given, change) &&
      isOf(layerNamed(instance, key, fileOf), component)
  );
  if (reached.length === 0) {
    return undefined;
  }
  return Object.fromEntries(
    Object.entries(all).flatMap(([key, given]) => {
      if (!reached.includes(key)) {
        return [[key, given] as const];
      }
      const { [key]: _, ...others } = all;
      const next = overrideFollowed(given as Given, change, () =>
        layerNamed({ ...instance, overrides: others }, key, fileOf)
      );
      return next ? [[key, next] as const] : [];
    })
  ) as Overrides;
};

/**
 * The operations that bring a document along with a change to `component`: its instances' props, at
 * their base and at each breakpoint or variant they set them, and the same of the instances in
 * other components in the instance overrides that change them. An instance override reached
 * through a component with no file to be read is left as it is.
 */
export const instanceOps = (
  root: DesignNode,
  component: string,
  change: ComponentChange,
  fileOf: AppFileOf
): DocOp[] =>
  [...walk(root)].flatMap((node): DocOp[] => {
    if (node.type !== "instance" || node.from !== APP_FROM) {
      return [];
    }
    const overrides = overridesFollowed(node, component, change, fileOf);
    return [
      ...(isOf(node, component) ? ownOps(node, change) : []),
      ...(overrides
        ? [
            {
              id: node.id,
              op: "update" as const,
              set: {
                overrides: Object.keys(overrides).length > 0 ? overrides : null,
              },
            },
          ]
        : []),
    ];
  });

/** A component's file with the properties that set an instance in it followed. */
export interface SettersFollowed {
  readonly file: AppComponentFile;
  /** The same for a tree of the component that is not in its file: one its variations keep. */
  readonly inTree: (tree: DesignNode) => DesignNode;
}

/**
 * The properties of a component that holds instances of `component` and sets them, as a change to
 * it leaves them: one goes on setting the property renamed, and lets go of one taken out. A choice
 * passes its own member's name, which is not renamed with the nested one's: the instance says what
 * it passed instead (`passedAsVariants`), and follows as any does. Null where nothing changes, as
 * for a member taken out: a choice that passes it goes on doing so.
 */
export const settersFollowed = (
  file: AppComponentFile,
  component: string,
  change: ComponentChange
): SettersFollowed | null => {
  const isInstance = (node: string) =>
    isOf(findNode(file.tree, node), component);
  const withTargets = (
    of: (target: PropertyTarget) => readonly PropertyTarget[]
  ): AppComponentFile => ({
    ...file,
    properties: file.properties.map((property) =>
      property.targets
        ? { ...property, targets: property.targets.flatMap(of) }
        : property
    ),
  });
  const instancesSetBy = (name: string) =>
    new Set(
      file.properties.flatMap(({ targets = [] }) =>
        targets.flatMap((t) =>
          t.prop === name && isInstance(t.node) ? t.node : []
        )
      )
    );
  if (change.op === "renameProperty" || change.op === "removeProperty") {
    const nodes = instancesSetBy(change.name);
    const to = change.op === "renameProperty" ? change.to.trim() : null;
    return nodes.size === 0 || to === change.name
      ? null
      : {
          file: withTargets((target) => {
            if (target.prop !== change.name || !nodes.has(target.node)) {
              return [target];
            }
            return to === null ? [] : [{ ...target, prop: to }];
          }),
          inTree: (tree) => tree,
        };
  }
  if (change.op !== "renameMember" || change.to.trim() === change.member) {
    return null;
  }
  const prop = change.property;
  const passed = Array.from(instancesSetBy(prop), (node) => ({
    by: setterOf(file, node, prop),
    node,
  })).filter(({ by }) => by?.members?.includes(change.member));
  if (passed.length === 0) {
    return null;
  }
  const inTree = (tree: DesignNode) =>
    passed.reduce(
      (now, { by, node }) => (by ? passedAsVariants(now, node, prop, by) : now),
      tree
    );
  const nodes = new Set(passed.map(({ node }) => node));
  const kept = withTargets((target) =>
    target.prop === prop && nodes.has(target.node) ? [] : [target]
  );
  return { file: { ...kept, tree: inTree(file.tree) }, inTree };
};

/** What following a change in the documents takes: the components' files, and the breakpoints. */
export interface ChangeSources {
  /** The files before the change. */
  readonly before: readonly ComponentFile[];
  readonly breakpoints: readonly Breakpoint[];
  /** The files with the component changed and the properties that set its instances followed. */
  readonly files: readonly ComponentFile[];
}

/**
 * Follows a change to `component` in a document: its instances (`instanceOps`), and each layer it
 * swapped for another component, which goes on being given what it was (`swapsKept`).
 */
export const documentFollowed = (
  component: string,
  change: ComponentChange,
  { before, breakpoints, files }: ChangeSources
): ((root: DesignNode) => readonly DocOp[]) => {
  const fileOf = appFileAmong(files);
  const was = appFileAmong(before);
  const withOps = (root: DesignNode, ops: readonly DocOp[]) =>
    ops.length > 0
      ? applyOps(root, ops, { canvas: false, next: makeIdGenerator() }).root
      : root;
  let after: AppFileOf | undefined;
  // The components' own trees hold instances too, which every document that swaps one draws.
  const filesAfter = () => {
    after ??= appFileAmong(
      files.map((file) =>
        file.origin === "app"
          ? {
              ...file,
              tree: withOps(
                file.tree,
                instanceOps(file.tree, component, change, fileOf)
              ),
            }
          : file
      )
    );
    return after;
  };
  return (root) => {
    const ops = instanceOps(root, component, change, fileOf);
    return hasSwaps(root)
      ? [
          ...ops,
          ...swapsKept(root, withOps(root, ops), {
            after: filesAfter(),
            before: was,
            breakpoints,
            component,
          }),
        ]
      : ops;
  };
};
