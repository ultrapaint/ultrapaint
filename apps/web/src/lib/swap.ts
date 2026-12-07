/**
 * A placed instance swapped for another component (ADR 0015), by a Library drag with Alt held or
 * from its menu: the new instance keeps the old one's id, where it sits and what it is called, the
 * props the new component takes and, when it takes a default slot, its content; the rest is the
 * new component's own. A page's instance is replaced in one change; a layer of an app component's
 * instance (ADR 0015) is swapped for that instance alone, as its instance override.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  type ComponentMeta,
  componentTakesChildren,
  type PropMeta,
} from "@ultrapaint/contracts/catalogue";
import type {
  DesignNode,
  DocOp,
  InstanceNode,
} from "@ultrapaint/contracts/document";
import { placementOf } from "@ultrapaint/design-document/app-components";
import { isLayerOf } from "@ultrapaint/design-document/instance-layers";
import {
  applyEdits,
  docOfFrame,
  nodeIn,
  rootOfFrame,
  useDocuments,
} from "../state/documents.ts";
import type { Selection } from "../state/editor.ts";
import { useEditor } from "../state/editor.ts";
import { noteLanded } from "../state/recent-components.ts";

type Props = Readonly<Record<string, JsonValue>>;

/** Whether a prop of the new component takes this value: its kind, and an enum's members. */
const accepts = (prop: PropMeta, value: JsonValue): boolean => {
  switch (prop.type.kind) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number";
    case "boolean":
      return typeof value === "boolean";
    case "enum":
      return (
        typeof value === "string" && (prop.type.members ?? []).includes(value)
      );
    case "list":
      return Array.isArray(value);
    default:
      return false;
  }
};

/** The props the new component takes of these, by name and value. */
const carried = (props: Props | undefined, meta: ComponentMeta): Props =>
  Object.fromEntries(
    Object.entries(props ?? {}).filter(([name, value]) => {
      const prop = meta.props.find((p) => p.name === name);
      return prop !== undefined && accepts(prop, value);
    })
  );

/** What a new instance of the component starts with, with what it takes of the old one's. */
const propsFor = (old: Props | undefined, meta: ComponentMeta): Props => ({
  ...meta.example,
  ...carried(old, meta),
});

/** The component an instance places, by its name and where it is imported from. */
export interface Placed {
  readonly component: string;
  readonly from: string;
}

/** Whether the component is the one the instance already places. */
export const placesComponent = (placed: Placed, meta: ComponentMeta) =>
  placed.component === meta.name && placed.from === meta.importFrom;

/**
 * The children the new component has a place for: those that fill its default slot, and those
 * naming one of its slots that holds nodes. None when it takes none.
 */
const childrenFor = (
  children: readonly DesignNode[] | undefined,
  meta: ComponentMeta
): readonly DesignNode[] | undefined => {
  if (!(children && componentTakesChildren(meta))) {
    return;
  }
  const holds = new Set(
    meta.slots.filter((s) => s.holds !== undefined).map((s) => s.name)
  );
  const kept = children.filter(
    (c) => c.slot === undefined || holds.has(c.slot)
  );
  return kept.length > 0 ? kept : undefined;
};

/**
 * The new instance an instance of the page becomes: its id, where it sits (its breakpoints' too)
 * and its name kept, the props the new component takes, and its children and text when it takes a
 * default slot. Its overrides were of the old component's layers, and go.
 */
export const swappedInstance = (
  old: InstanceNode,
  meta: ComponentMeta
): InstanceNode => {
  const takesChildren = componentTakesChildren(meta);
  const props = propsFor(old.props, meta);
  const children = childrenFor(old.children, meta);
  const text = takesChildren ? (old.text ?? meta.text) : meta.text;
  const at = Object.entries(old.at ?? {}).flatMap(([name, set]) => {
    const kept = placementOf(set as DesignNode);
    return Object.keys(kept).length > 0 ? [[name, kept] as const] : [];
  });
  return {
    ...(placementOf(old) as Partial<InstanceNode>),
    ...(old.order !== undefined && { order: old.order }),
    ...(at.length > 0 && {
      at: Object.fromEntries(at) as InstanceNode["at"],
    }),
    ...(children && { children }),
    component: meta.name,
    from: meta.importFrom,
    id: old.id,
    ...(Object.keys(props).length > 0 && { props }),
    ...(text !== undefined && { text }),
    type: "instance",
  };
};

/**
 * What a layer's instance override sets to swap it (ADR 0015): its component, and its props as
 * `swappedInstance` keeps them, a prop the main component sets that the new one refuses set back
 * to the new one's default, or taken out (`null`) when it has none. Its content stays the main
 * component's, drawn only in the slots the new component has (`slots.ts`); its text, when it
 * takes no children, is the new component's.
 */
const layerSwap = (
  layer: InstanceNode,
  meta: ComponentMeta
): Record<string, JsonValue> => {
  const kept = propsFor(layer.props, meta);
  const refused = Object.fromEntries(
    Object.keys(layer.props ?? {}).flatMap((name) =>
      name in kept
        ? []
        : [
            [
              name,
              meta.props.find((p) => p.name === name)?.defaultValue ?? null,
            ] as const,
          ]
    )
  );
  const props = { ...refused, ...kept };
  return {
    component: meta.name,
    from: meta.importFrom,
    props: Object.keys(props).length > 0 ? props : null,
    ...(!componentTakesChildren(meta) && { text: meta.text ?? null }),
  };
};

/**
 * Swaps the instance `target` names for `meta`'s component, as one undo step, and notes the new
 * component in Recent once it lands. Nothing is done for an instance of the same component, or a
 * node that is no instance.
 */
export const swapInstance = async (target: Selection, meta: ComponentMeta) => {
  const { docs } = useDocuments.getState();
  const { canvas } = useEditor.getState();
  const node = nodeIn(docs, canvas, target.frame, target.nodeId);
  if (node?.type !== "instance" || placesComponent(node, meta)) {
    return null;
  }
  const layer = isLayerOf(rootOfFrame(docs, canvas, target.frame), node.id);
  const op: DocOp = layer
    ? { id: node.id, op: "update", set: layerSwap(node, meta) }
    : { ids: [node.id], node: swappedInstance(node, meta), op: "replace" };
  const result = await applyEdits(
    [{ doc: docOfFrame(target.frame, canvas), ops: [op] }],
    `Swap for ${meta.name}`
  );
  if (result) {
    noteLanded({
      component: meta.name,
      from: meta.importFrom,
      id: node.id,
      type: "instance",
    })([node.id]);
  }
  return result;
};
