/**
 * The operations every change to a document is made of, applied the same way wherever they
 * run: in the server for the editor and for agents, and in tests. Pure: an operation that does
 * not fit the tree throws a `DocumentOpError`, which the server turns into a wire error. Types of
 * field values are not checked here; the server decodes the result against the schema.
 */
import type {
  DesignNode,
  DocOp,
  TextRun,
  VectorNode,
} from "@ultrapaint/contracts/document";
import { settleBorder } from "./border.ts";
import { FIXED_FIELDS } from "./breakpoints.ts";
import { type IdGenerator, idPrefix, withNewIds } from "./ids.ts";
import { instanceLayerOf } from "./instance-layers.ts";
import { settleRuns, wordsOfRuns } from "./text-runs.ts";
import {
  acceptsChildren,
  findPath,
  idsOf,
  isContainer,
  isPlaced,
  isRecord,
  walk,
} from "./tree.ts";
import { cornersFromCurves } from "./vector-corners.ts";
import {
  pathsOfVector,
  sizeOf,
  unreadablePaths,
  writeViewBox,
} from "./vector-draw.ts";

export class DocumentOpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentOpError";
  }
}

type Draft = Record<string, unknown> & {
  children?: Draft[];
  id: string;
  type: string;
  x?: number;
  y?: number;
};

/** Fields an `update` may not touch: they are the tree itself. */
const STRUCTURAL = new Set(["id", "children"]);
const CONTAINER_TYPES = new Set(["group", "row", "column"]);

/**
 * Sets fields of a node from a breakpoint on (ADR 0011), in its `at`; `null` takes the
 * breakpoint's value away, and what is left empty goes with it. Only a row or a column changes
 * its type at a breakpoint, into the other.
 */
const setAt = (node: Draft, name: string, set: Record<string, unknown>) => {
  const at = { ...(node.at as Record<string, Record<string, unknown>>) };
  const over = { ...at[name] };
  for (const [key, value] of Object.entries(set)) {
    if (FIXED_FIELDS.has(key)) {
      fail(`${key} is the same at every breakpoint: set it without "at"`);
    }
    if (key === "text" && value !== null && Array.isArray(node.runs)) {
      fail(
        `${node.id} has runs, whose words are the same at every breakpoint: set its runs without "at"`
      );
    }
    if (
      key === "type" &&
      value !== null &&
      !(
        (node.type === "row" || node.type === "column") &&
        (value === "row" || value === "column")
      )
    ) {
      fail("only a row or a column can become the other at a breakpoint");
    }
    if (value === null) {
      delete over[key];
    } else {
      over[key] = value;
    }
  }
  if (Object.keys(over).length > 0) {
    at[name] = over;
  } else {
    delete at[name];
  }
  if (Object.keys(at).length > 0) {
    node.at = at;
  } else {
    node.at = undefined;
  }
};

/**
 * A text as its runs leave it (ADR 0009): `text` their words joined and the runs settled, or the
 * runs gone when `set` gives the text new words alone. A text links as a whole or by its runs,
 * never both, and has the same words at every breakpoint once it has runs.
 */
const settleText = (node: Draft, set?: Record<string, unknown>) => {
  if (node.type !== "text") {
    return;
  }
  const had = node.runs as TextRun[] | undefined;
  if (
    set &&
    "text" in set &&
    !("runs" in set) &&
    Array.isArray(had) &&
    set.text !== wordsOfRuns(had)
  ) {
    node.runs = undefined;
  }
  if (Array.isArray(node.runs)) {
    const runs = node.runs as TextRun[];
    node.text = wordsOfRuns(runs);
    node.runs = settleRuns(runs) ?? undefined;
  }
  const runs = node.runs as TextRun[] | undefined;
  if (runs?.some((run) => run.link) && typeof node.link === "string") {
    fail(
      set && "link" in set && !("runs" in set)
        ? `${node.id}: its words link (runs), so it cannot link as a whole too: take the runs' links off first`
        : `${node.id} links as a whole (link), so a run of its words cannot link too: take its link off first`
    );
  }
  const at = isRecord(node.at) ? Object.values(node.at) : [];
  if (runs && at.some((over) => isRecord(over) && "text" in over)) {
    fail(
      `${node.id} has words of its own at a breakpoint, and a text with runs has the same words at every one: take its "at" text off first`
    );
  }
};

/** An update's `set` with its border as it is written: sides that agree as one (ADR 0009). */
const settledSet = <T extends Record<string, unknown>>(set: T): T =>
  set.border === undefined || set.border === null
    ? set
    : { ...set, border: settleBorder(set.border) };

/** A node's border as it is written (`settledSet`), its own and at each breakpoint. */
const settleBorders = (node: Draft) => {
  Object.assign(node, settledSet(node));
  if (isRecord(node.at)) {
    node.at = Object.fromEntries(
      Object.entries(node.at).map(([at, over]) => [
        at,
        isRecord(over) ? settledSet(over) : over,
      ])
    );
  }
};

/** Settles every text and border of a tree put in (`settleText`, `settleBorders`). */
const settleTree = (node: Draft) => {
  settleText(node);
  settleBorders(node);
  for (const child of node.children ?? []) {
    settleTree(child);
  }
};

/** What a layer of an instance may have set: any field, but its structure or its kind. */
const checkLayerFields = (set: Record<string, unknown>) => {
  for (const [key, value] of Object.entries(set)) {
    if (STRUCTURAL.has(key)) {
      fail(
        `${key} of a layer of an instance cannot be set: change its main component`
      );
    }
    if (
      key === "type" &&
      value !== null &&
      !(typeof value === "string" && CONTAINER_TYPES.has(value))
    ) {
      fail("only a group, a row or a column can become another of the three");
    }
  }
};

/**
 * Whether a layer's kind may be turned into `to`: the layer's own kind known, where the
 * components are, and a group, a row or a column's, as a node's is. From a breakpoint on, the
 * row or column rule is the draft's, which is set on the layer's own kind.
 */
const checkLayerKind = (
  id: string,
  to: unknown,
  kind: string | undefined,
  known: boolean,
  at: string | undefined
) => {
  if (typeof to !== "string") {
    return;
  }
  if (known && kind === undefined) {
    fail(`the kind of ${id} is not known: it cannot be turned into a ${to}`);
  }
  if (at === undefined && kind !== undefined && !CONTAINER_TYPES.has(kind)) {
    fail(`a ${kind} layer cannot become a ${to}`);
  }
};

/** A field set or taken out of `fields`: `null` takes it out. */
const setOrDrop = (
  fields: Record<string, unknown>,
  set: Record<string, unknown>
) => {
  for (const [key, value] of Object.entries(set)) {
    if (value === null) {
      delete fields[key];
    } else {
      fields[key] = value;
    }
  }
};

/**
 * The kind an instance override's draft is set on as, while the override gives the layer no kind
 * of its own: a row, which a breakpoint may turn into a column, as it may a layer of the main.
 */
const DRAFT_KIND = "row";

/** How far a copy on the canvas lands from its original. */
const DUPLICATE_OFFSET = 40;

interface ApplyOptions {
  /** The document is a canvas: its top-level nodes have a position. */
  readonly canvas: boolean;
  /**
   * The kind of a layer of an instance as the instance draws it (ADR 0015), when the components
   * are known: what its kind may be turned into, as a node's may.
   */
  readonly kindOf?:
    | ((layer: string, tree: DesignNode) => string | undefined)
    | undefined;
  readonly next: IdGenerator;
  /**
   * What an operation is made before it is applied, on the tree as the operations before it made
   * it: a field of an instance's layer that a property sets, set as that property (ADR 0015).
   */
  readonly route?:
    | ((op: DocOp, tree: DesignNode) => readonly DocOp[])
    | undefined;
}

/**
 * A node an operation gave a new id, by the id it had: each node of a duplicate, and each node of
 * an inserted or replacing tree one of whose ids was taken.
 */
export interface Copy {
  readonly from: string;
  readonly to: string;
}

/**
 * An update, an insert or a replace as it was applied, with what it found: what tells a field it
 * set that did nothing (`inertFields`).
 */
export interface Found {
  /** The fields of the node an update found, its children left out: a layer's instance override. */
  readonly fields?: Readonly<Record<string, unknown>> | undefined;
  /** Set when the update was of a layer of an instance: the layer's kind, when it is known. */
  readonly layer?: { readonly kind: string | undefined } | undefined;
  readonly op: DocOp;
  /** The tree an insert or a replace put in, by the ids it has in the document. */
  readonly placed?: DesignNode | undefined;
}

interface Applied {
  /** Each node the operations gave a new id, by the id it had, in the order they made them. */
  readonly copies: Copy[];
  /** Ids of the nodes the operations created: inserted, duplicated, wrapped. */
  readonly created: string[];
  /** Each update, insert and replace, in order, with what it found. */
  readonly found: Found[];
  readonly root: DesignNode;
}

/** Documents are JSON: a copy through JSON is a deep copy. */
export const cloneJson = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value)) as T;

const fail = (message: string): never => {
  throw new DocumentOpError(message);
};

const pathTo = (root: Draft, id: string): Draft[] =>
  (findPath(root as unknown as DesignNode, id) as unknown as Draft[] | null) ??
  fail(`no node ${id} in this document`);

const slotOf = (node: Draft): Draft[] => {
  if (!acceptsChildren(node as unknown as DesignNode)) {
    return fail(`a ${node.type} cannot hold other nodes`);
  }
  if (!node.children) {
    node.children = [];
  }
  return node.children;
};

/** The fields of a text node that says nothing but its words: what an instance's text becomes. */
const PLAIN_TEXT = new Set(["id", "role", "text", "type"]);

const isPlainText = (node: Draft | undefined): node is Draft =>
  node?.type === "text" &&
  node.role === "paragraph" &&
  Object.keys(node).every((key) => PLAIN_TEXT.has(key));

/**
 * What `arrival` does, undone: an instance left holding a plain text node alone shows those
 * words as its text again. Only on the way out, so a text node put in on purpose stays a node.
 */
const foldText = (parent: Draft) => {
  const [only, ...rest] = parent.children ?? [];
  if (parent.type === "instance" && rest.length === 0 && isPlainText(only)) {
    parent.text = only.text;
    parent.children = undefined;
  }
};

interface Position {
  readonly x: number;
  readonly y: number;
}

/** Where a node says it is drawn, or undefined when it says nothing (it stacks). */
const positionOf = (node: Draft): Position | undefined =>
  isPlaced(node as unknown as DesignNode)
    ? { x: Number(node.x ?? 0), y: Number(node.y ?? 0) }
    : undefined;

/** A node with no place of its own. */
const unplace = (node: Draft) => {
  node.x = undefined;
  node.y = undefined;
};

/** A row's or a column's children, which it lays out where a group placed them. */
const unplaceUnlessGroup = (node: Draft) => {
  if (node.type !== "group") {
    for (const child of node.children ?? []) {
      unplace(child);
    }
  }
};

const clampIndex = (index: number | undefined, length: number) =>
  index === undefined || index < 0 || index > length ? length : index;

/**
 * Every vector's path data reads, and only a combined vector holds nodes, all of them vectors
 * (ADR 0027): what is refused before a document is saved, naming the vector and its path.
 */
const checkVectors = (root: DesignNode) => {
  for (const node of walk(root)) {
    if (node.type !== "vector") {
      continue;
    }
    const [unreadable] = unreadablePaths(node);
    if (unreadable) {
      fail(`vector ${node.id}, ${unreadable}`);
    }
    if (node.children && node.children.length > 0) {
      if (!node.combine) {
        fail(
          `vector ${node.id} holds nodes but combines nothing: give it "combine"`
        );
      }
      const other = node.children.find((c) => c.type !== "vector");
      if (other) {
        fail(
          `vector ${node.id} combines vectors only: ${other.id} is a ${other.type}`
        );
      }
    }
  }
};

export const applyOps = (
  root: DesignNode,
  ops: readonly DocOp[],
  options: ApplyOptions
): Applied => {
  const draft = cloneJson(root) as unknown as Draft;
  const created: string[] = [];
  const copies: Copy[] = [];
  const found: Found[] = [];
  const copied = (from: string, to: string) => {
    copies.push({ from, to });
  };
  const { canvas, kindOf, next, route } = options;

  const parentId = (parent: string | null) => parent ?? draft.id;
  /** Whether a parent is the canvas's top level, where every node has a place on the canvas. */
  const onCanvas = (parent: Draft) => canvas && parent === draft;

  /**
   * Where a node is drawn in its parent (ADR 0009). On the canvas's top level it has a position,
   * its own or `at`; in a group, its own or `at` when it has either, and none (it stacks) when it
   * has neither; under a row, a column or a page, none.
   */
  const place = (node: Draft, parent: Draft, at?: Position) => {
    const x = node.x ?? at?.x;
    const y = node.y ?? at?.y;
    if (
      onCanvas(parent) ||
      (parent.type === "group" && (x !== undefined || y !== undefined))
    ) {
      node.x = Math.round(x ?? 0);
      node.y = Math.round(y ?? 0);
    } else {
      unplace(node);
    }
  };

  /** The node where it is, with the list holding it and its index there. */
  const locate = (id: string) => {
    if (id === draft.id) {
      return fail("the root of a document cannot be moved or removed");
    }
    const path = pathTo(draft, id);
    const parent = path.at(-2) as Draft;
    const siblings = parent.children as Draft[];
    const index = siblings.findIndex((c) => c.id === id);
    return { index, node: siblings[index] as Draft, parent, siblings };
  };

  /**
   * The list a node arriving in `parent` joins, and where in it. An instance that shows text and
   * holds nothing would stop showing the text once it holds a node, so the text becomes its first
   * child, and what arrives goes after it: the index counted children that were not there.
   */
  const arrival = (parent: Draft, index: number | undefined) => {
    const slot = slotOf(parent);
    if (
      parent.type === "instance" &&
      slot.length === 0 &&
      typeof parent.text === "string"
    ) {
      slot.push({
        id: next(idPrefix("text")),
        role: "paragraph",
        text: parent.text,
        type: "text",
      });
      parent.text = undefined;
      return { at: slot.length, slot };
    }
    return { at: clampIndex(index, slot.length), slot };
  };

  /** The inserted tree keeps its ids unless one is already taken in the document. */
  const fresh = (node: DesignNode): Draft => {
    const taken = idsOf(draft as unknown as DesignNode);
    const clash = Array.from(walk(node)).some((n) => taken.has(n.id));
    const inserted = clash ? withNewIds(node, next, copied) : node;
    return cloneJson(inserted) as unknown as Draft;
  };

  /** An insert or a replace, with the tree it put in as it went in. */
  const putIn = (op: DocOp, node: Draft) => {
    found.push({ op, placed: cloneJson(node) as unknown as DesignNode });
  };

  const insertOp = (op: Extract<DocOp, { op: "insert" }>) => {
    const [parent] = pathTo(draft, parentId(op.parent)).slice(-1) as [Draft];
    const { at, slot } = arrival(parent, op.index);
    const node = fresh(op.node);
    settleTree(node);
    place(node, parent);
    slot.splice(at, 0, node);
    created.push(node.id);
    putIn(op, node);
  };

  const replaceOp = (op: Extract<DocOp, { op: "replace" }>) => {
    // Each node once: an id named twice would be taken out twice.
    const ids = [...new Set(op.ids)];
    const located = ids.map(locate);
    const [first] = located;
    if (!first || located.some((f) => f.parent !== first.parent)) {
      return fail(
        "only nodes side by side in the same parent can be replaced together"
      );
    }
    const { node: was, parent, siblings } = first;
    // Where the first of them was, counting the siblings left before it.
    const at = Math.min(...located.map((f) => f.index));
    for (const id of ids) {
      siblings.splice(
        siblings.findIndex((c) => c.id === id),
        1
      );
    }
    // Taken out first: the node may keep an id of one it replaces.
    const node = fresh(op.node);
    settleTree(node);
    place(node, parent, positionOf(was));
    siblings.splice(at, 0, node);
    created.push(node.id);
    putIn(op, node);
  };

  const removeOp = (op: Extract<DocOp, { op: "remove" }>) => {
    const { parent, siblings, index } = locate(op.id);
    siblings.splice(index, 1);
    foldText(parent);
  };

  const moveOp = (op: Extract<DocOp, { op: "move" }>) => {
    const { node, parent, siblings, index } = locate(op.id);
    const targetPath = pathTo(draft, parentId(op.parent));
    if (targetPath.some((n) => n.id === op.id)) {
      fail("a node cannot be moved into itself");
    }
    const target = targetPath.at(-1) as Draft;
    const { at, slot } = arrival(target, op.index);
    siblings.splice(index, 1);
    if (onCanvas(parent) !== onCanvas(target)) {
      // A place on the canvas is no place in a group, nor the other way round.
      unplace(node);
    }
    place(node, target);
    slot.splice(at, 0, node);
    if (parent !== target) {
      foldText(parent);
    }
  };

  const updateOp = (op: Extract<DocOp, { op: "update" }>) => {
    const [node] = pathTo(draft, op.id).slice(-1) as [Draft];
    const { children: _children, ...fields } = node;
    found.push({ fields: cloneJson(fields), op });
    if (op.at !== undefined) {
      setAt(node, op.at, op.set);
      return;
    }
    for (const [key, value] of Object.entries(op.set)) {
      if (STRUCTURAL.has(key)) {
        fail(`${key} cannot be set; move or insert nodes instead`);
      }
      if (
        key === "type" &&
        !(
          CONTAINER_TYPES.has(node.type) &&
          typeof value === "string" &&
          CONTAINER_TYPES.has(value)
        )
      ) {
        fail("only a group, a row or a column can become another of the three");
      }
      if (value === null) {
        delete node[key];
      } else {
        node[key] = value;
      }
    }
    if ("type" in op.set) {
      unplaceUnlessGroup(node);
    }
    settleText(node, op.set);
  };

  const setPropsOp = (op: Extract<DocOp, { op: "setProps" }>) => {
    const [node] = pathTo(draft, op.id).slice(-1) as [Draft];
    if (node.type !== "instance") {
      fail(`${op.id} is a ${node.type}, not an instance: it has no props`);
    }
    if (op.at !== undefined) {
      const over = (node.at as Record<string, Draft> | undefined)?.[op.at];
      const props = {
        ...(over?.props as Record<string, unknown> | undefined),
      };
      for (const [key, value] of Object.entries(op.props)) {
        if (value === null) {
          delete props[key];
        } else {
          props[key] = value;
        }
      }
      setAt(node, op.at, {
        props: Object.keys(props).length > 0 ? props : null,
      });
      return;
    }
    const props = { ...(node.props as Record<string, unknown> | undefined) };
    for (const [key, value] of Object.entries(op.props)) {
      if (value === null) {
        delete props[key];
      } else {
        props[key] = value;
      }
    }
    if (Object.keys(props).length === 0) {
      node.props = undefined;
    } else {
      node.props = props;
    }
  };

  const wrapOp = (op: Extract<DocOp, { op: "wrap" }>) => {
    // Each node once: an id named twice would be wrapped twice.
    const located = [...new Set(op.ids)].map(locate);
    const [first] = located;
    if (!first) {
      return;
    }
    if (located.some((l) => l.parent !== first.parent)) {
      fail(
        "only nodes side by side in the same parent can be wrapped together"
      );
    }
    const { parent, siblings } = first;
    const ordered = [...located].sort((a, b) => a.index - b.index);
    const at = (ordered[0] as { index: number }).index;
    // On the canvas every node has a place, in a group only those placed: the container's is
    // their top left.
    const placed = ordered.filter(
      (l) => onCanvas(parent) || positionOf(l.node) !== undefined
    );
    const position =
      placed.length > 0 && (onCanvas(parent) || parent.type === "group")
        ? {
            x: Math.min(...placed.map((l) => l.node.x ?? 0)),
            y: Math.min(...placed.map((l) => l.node.y ?? 0)),
          }
        : undefined;
    for (const l of ordered.toReversed()) {
      siblings.splice(siblings.indexOf(l.node), 1);
    }
    const container: Draft = {
      children: ordered.map((l) => l.node),
      id: next(idPrefix(op.type)),
      type: op.type,
    };
    // What is wrapped stacks in its container.
    for (const child of container.children as Draft[]) {
      unplace(child);
    }
    place(container, parent, position);
    siblings.splice(at, 0, container);
    created.push(container.id);
  };

  const unwrapOp = (op: Extract<DocOp, { op: "unwrap" }>) => {
    const { node, parent, siblings, index } = locate(op.id);
    if (!CONTAINER_TYPES.has(node.type)) {
      fail(`a ${node.type} has nothing to unwrap`);
    }
    const inner = node.children ?? [];
    // Each where it was drawn: a placed child at its place in the node, the others cascading
    // from the node's own place, where the node had one.
    const from = positionOf(node);
    inner.forEach((child, i) => {
      const own = positionOf(child);
      const offset = own ?? {
        x: i * DUPLICATE_OFFSET,
        y: i * DUPLICATE_OFFSET,
      };
      unplace(child);
      place(
        child,
        parent,
        own === undefined && from === undefined && !onCanvas(parent)
          ? undefined
          : { x: (from?.x ?? 0) + offset.x, y: (from?.y ?? 0) + offset.y }
      );
    });
    siblings.splice(index, 1, ...inner);
  };

  const duplicateOp = (op: Extract<DocOp, { op: "duplicate" }>) => {
    const { node, parent, siblings, index } = locate(op.id);
    const copy = cloneJson(
      withNewIds(node as unknown as DesignNode, next, copied)
    ) as unknown as Draft;
    if (onCanvas(parent)) {
      const width = typeof node.width === "number" ? node.width : 0;
      copy.x = (node.x ?? 0) + width + DUPLICATE_OFFSET;
      copy.y = node.y ?? 0;
    }
    siblings.splice(index + 1, 0, copy);
    created.push(copy.id);
  };

  /**
   * Sibling vectors made the shapes of a new combined vector (ADR 0027), where the first of them
   * was, in its paint: each placed in it by where it was, the combined vector's box around them.
   */
  const combineOp = (op: Extract<DocOp, { op: "combine" }>) => {
    const located = [...new Set(op.ids)].map(locate);
    const [first] = located;
    if (!first || located.length < 2) {
      return fail("combining takes two vectors or more");
    }
    if (located.some((l) => l.parent !== first.parent)) {
      fail("only vectors side by side in the same parent can be combined");
    }
    for (const l of located) {
      if (l.node.type !== "vector") {
        fail(`only vectors are combined: ${l.node.id} is a ${l.node.type}`);
      }
    }
    const { parent, siblings } = first;
    const ordered = [...located].sort((a, b) => a.index - b.index);
    const boxes = ordered.map((l) => {
      const size = sizeOf(l.node as unknown as VectorNode);
      return { ...size, x: Number(l.node.x ?? 0), y: Number(l.node.y ?? 0) };
    });
    const minX = Math.min(...boxes.map((b) => b.x));
    const minY = Math.min(...boxes.map((b) => b.y));
    const width = Math.max(...boxes.map((b) => b.x + b.width)) - minX;
    const height = Math.max(...boxes.map((b) => b.y + b.height)) - minY;
    const bottom = (ordered[0] as { node: Draft }).node;
    const children = ordered.map((l, i) => {
      const box = boxes[i] as {
        height: number;
        width: number;
        x: number;
        y: number;
      };
      return {
        ...l.node,
        height: box.height,
        width: box.width,
        x: box.x - minX,
        y: box.y - minY,
      };
    });
    for (const l of ordered.toReversed()) {
      siblings.splice(siblings.indexOf(l.node), 1);
    }
    const paint = Object.fromEntries(
      [
        "fill",
        "stroke",
        "strokeWidth",
        "strokeAlign",
        "strokeCap",
        "strokeJoin",
        "strokeDash",
      ].flatMap((key) =>
        bottom[key] === undefined ? [] : [[key, bottom[key]]]
      )
    );
    const combined: Draft = {
      ...paint,
      children,
      combine: op.operation,
      height: Math.round(height * 1000) / 1000,
      id: next(idPrefix("vector")),
      type: "vector",
      viewBox: writeViewBox({ height, width, x: 0, y: 0 }),
      width: Math.round(width * 1000) / 1000,
    };
    place(
      combined,
      parent,
      onCanvas(parent) || parent.type === "group"
        ? { x: minX, y: minY }
        : undefined
    );
    siblings.splice((ordered[0] as { index: number }).index, 0, combined);
    created.push(combined.id);
  };

  /** A vector replaced by one vector of the paths it draws, its corners baked in (ADR 0027). */
  const flattenOp = (op: Extract<DocOp, { op: "flatten" }>) => {
    const { node, siblings, index } = locate(op.id);
    if (node.type !== "vector") {
      fail(`only a vector is flattened: ${node.id} is a ${node.type}`);
    }
    siblings.splice(
      index,
      1,
      cloneJson(
        pathsOfVector(node as unknown as VectorNode, { bakeCorners: true })
      ) as unknown as Draft
    );
  };

  /** A vector's curves that draw rounded corners made corner points with a radius again (ADR 0027). */
  const cornersFromCurvesOp = (
    op: Extract<DocOp, { op: "cornersFromCurves" }>
  ) => {
    const { node, siblings, index } = locate(op.id);
    if (node.type !== "vector") {
      fail(`only a vector has corners: ${node.id} is a ${node.type}`);
    }
    const vector = node as unknown as VectorNode;
    if (vector.shape || vector.combine) {
      fail(`${node.id} is a shape or combined: flatten it first`);
    }
    siblings.splice(
      index,
      1,
      cloneJson(cornersFromCurves(vector, op.points).node) as unknown as Draft
    );
  };

  /**
   * A layer of an instance (ADR 0015) is changed as the instance's instance override of it: `set`
   * laid over it (or its `at`'s breakpoint), `null` giving a field back to the main component, an
   * instance override left empty taken out.
   */
  const overrideOp = (
    id: string,
    set: Record<string, unknown>,
    at: string | undefined
  ) => {
    const { instance, layer } = instanceLayerOf(id) ?? fail(`no layer ${id}`);
    const [node] = pathTo(draft, instance).slice(-1) as [Draft];
    if (node.type !== "instance") {
      fail(`${instance} is a ${node.type}: only an instance has layers`);
    }
    checkLayerFields(set);
    // Read off the tree as the batch has made it so far: an instance inserted in it is there.
    const kind =
      typeof set.type === "string"
        ? kindOf?.(id, draft as unknown as DesignNode)
        : undefined;
    checkLayerKind(id, set.type, kind, kindOf !== undefined, at);
    const overrides = {
      ...(node.overrides as
        | Record<string, Record<string, unknown>>
        | undefined),
    };
    // A draft to set fields on as a node's are: the layer's key, and the kind its instance
    // override gives it, or a stand-in that is dropped again.
    const own = overrides[layer];
    const ownKind = typeof own?.type === "string" ? own.type : undefined;
    const over: Draft = {
      ...own,
      id: layer,
      type: ownKind ?? kind ?? DRAFT_KIND,
    };
    if (at === undefined) {
      setOrDrop(over, set);
    } else {
      setAt(over, at, set);
    }
    const { id: _id, type, ...fields } = over;
    const setsKind = at === undefined && typeof set.type === "string";
    if (type !== undefined && (ownKind !== undefined || setsKind)) {
      fields.type = type;
    }
    const kept = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined)
    );
    if (Object.keys(kept).length > 0) {
      overrides[layer] = kept;
    } else {
      delete overrides[layer];
    }
    node.overrides = Object.keys(overrides).length > 0 ? overrides : undefined;
  };

  /** A nested instance's props set for this instance alone, as its instance override's `props`. */
  const setLayerProps = (
    id: string,
    props: Record<string, unknown>,
    at: string | undefined
  ) => {
    const { instance, layer } = instanceLayerOf(id) ?? fail(`no layer ${id}`);
    const [node] = pathTo(draft, instance).slice(-1) as [Draft];
    const over = (
      node.overrides as Record<string, Record<string, unknown>> | undefined
    )?.[layer];
    const held =
      at === undefined
        ? over?.props
        : (over?.at as Record<string, Record<string, unknown>> | undefined)?.[
            at
          ]?.props;
    const merged = { ...(held as Record<string, unknown> | undefined) };
    for (const [key, value] of Object.entries(props)) {
      if (value === null) {
        delete merged[key];
      } else {
        merged[key] = value;
      }
    }
    overrideOp(
      id,
      { props: Object.keys(merged).length > 0 ? merged : null },
      at
    );
  };

  /**
   * Whether an id names a layer of an instance (ADR 0015): the way to it, and no node of the
   * document's own, which keeps any id it was given.
   */
  const isLayer = (id: string) =>
    instanceLayerOf(id) !== null &&
    findPath(draft as unknown as DesignNode, id) === null;

  /** What only a document's own nodes take: a layer of an instance is the main component's. */
  const ownNodes = (op: DocOp) => {
    const named = [
      ...("id" in op ? [op.id] : []),
      ...("ids" in op ? op.ids : []),
      ...("parent" in op && op.parent !== null ? [op.parent] : []),
    ];
    const layer = named.find(isLayer);
    if (layer !== undefined) {
      fail(
        `${layer} is a layer of an instance: it is moved, wrapped or given nodes in its main component`
      );
    }
  };

  /** A layer's update, with its instance override and its kind as the update found them. */
  const foundLayer = (op: Extract<DocOp, { op: "update" }>) => {
    const { instance, layer } =
      instanceLayerOf(op.id) ?? fail(`no layer ${op.id}`);
    const node = findPath(draft as unknown as DesignNode, instance)?.at(-1);
    const own = node?.type === "instance" ? node.overrides?.[layer] : undefined;
    found.push({
      fields: cloneJson(own ?? {}),
      layer: { kind: kindOf?.(op.id, draft as unknown as DesignNode) },
      op,
    });
  };

  const applyOne = (given: DocOp) => {
    const op: DocOp =
      given.op === "update" ? { ...given, set: settledSet(given.set) } : given;
    if (op.op === "update" && isLayer(op.id)) {
      foundLayer(op);
    }
    if ((op.op === "update" || op.op === "remove") && isLayer(op.id)) {
      overrideOp(
        op.id,
        op.op === "update" ? op.set : { hidden: true },
        op.op === "update" ? op.at : undefined
      );
      return;
    }
    if (op.op === "setProps" && isLayer(op.id)) {
      setLayerProps(op.id, op.props, op.at);
      return;
    }
    ownNodes(op);
    switch (op.op) {
      case "insert":
        insertOp(op);
        break;
      case "remove":
        removeOp(op);
        break;
      case "move":
        moveOp(op);
        break;
      case "update":
        updateOp(op);
        break;
      case "setProps":
        setPropsOp(op);
        break;
      case "wrap":
        wrapOp(op);
        break;
      case "unwrap":
        unwrapOp(op);
        break;
      case "duplicate":
        duplicateOp(op);
        break;
      case "replace":
        replaceOp(op);
        break;
      case "combine":
        combineOp(op);
        break;
      case "flatten":
        flattenOp(op);
        break;
      case "cornersFromCurves":
        cornersFromCurvesOp(op);
        break;
      default:
        break;
    }
  };

  // Each operation as `route` makes it on the tree the ones before it made (ADR 0015).
  for (const given of ops) {
    for (const op of route
      ? route(given, draft as unknown as DesignNode)
      : [given]) {
      applyOne(op);
    }
  }

  // An app component made of one layer has that layer as its root: an instance, a text (ADR 0015).
  if (isContainer(root) && !isContainer(draft as unknown as DesignNode)) {
    fail("the root of a document must stay a container");
  }
  checkVectors(draft as unknown as DesignNode);
  // Through JSON once more: a field an operation cleared is gone, not `undefined`.
  return {
    copies,
    created,
    found,
    root: cloneJson(draft) as unknown as DesignNode,
  };
};

/**
 * The nodes a batch of operations left changed: what it set, moved or made, not what it removed,
 * nor the document's root. What the canvas shows as an agent's work.
 */
export const touchedBy = (
  ops: readonly DocOp[],
  created: readonly string[],
  after: DesignNode
): string[] => {
  const ids = new Set(created);
  const present = idsOf(after);
  for (const op of ops) {
    if (
      op.op === "update" ||
      op.op === "setProps" ||
      op.op === "move" ||
      op.op === "remove" ||
      op.op === "cornersFromCurves"
    ) {
      // A layer of an instance is changed on its instance (ADR 0015).
      const layer = present.has(op.id) ? null : instanceLayerOf(op.id);
      if (layer) {
        ids.add(layer.instance);
      } else if (op.op !== "remove") {
        ids.add(op.id);
      }
    }
  }
  return [...ids].filter((id) => id !== after.id && present.has(id));
};
