/**
 * A document's variations file (ADR 0021), `notes.variations.json` beside `notes.page.json`: its
 * codec, which file a document keeps them in, and the rules every change of the file keeps. Pure.
 */
import {
  COMPONENT_EXTENSION,
  COMPONENTS_DIR,
} from "@ultrapaint/contracts/components";
import type { DesignNode, DocOp } from "@ultrapaint/contracts/document";
import { Conflict } from "@ultrapaint/contracts/errors";
import {
  ORIGINAL,
  ORIGINAL_ID,
  pageVariantId,
  VARIATIONS_EXTENSION,
  type VariationSet,
  type VariationSets,
  VariationsFile,
  variationsFileOf,
} from "@ultrapaint/contracts/variations";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import { LAYER_SEPARATOR } from "@ultrapaint/design-document/instance-layers";
import { applyOps } from "@ultrapaint/design-document/ops";
import type { Follow } from "@ultrapaint/design-document/overrides-following";
import { mapTree } from "@ultrapaint/design-document/properties-around";
import {
  childrenOf,
  idsOf,
  PAGE_EXTENSION,
  sameJson,
  walk,
} from "@ultrapaint/design-document/tree";
import { CANVAS_FILE } from "@ultrapaint/shared/canvas";
import { humanise } from "@ultrapaint/shared/path";
import { Effect, Schema } from "effect";
import { hashContent, stableJson } from "../hash.ts";
import type { EditFailure, EditTransaction, FileCodec } from "./edit.ts";

const decodeFile = Schema.decodeUnknownEffect(
  Schema.fromJsonString(VariationsFile)
);

/** The file as it is written: its sets by node id in order, so a change reads as one in git. */
export const renderVariations = (sets: VariationSets) =>
  `${JSON.stringify(
    {
      sets: Object.fromEntries(
        Object.entries(sets).sort(([a], [b]) => (a < b ? -1 : 1))
      ),
      version: 1,
    },
    null,
    2
  )}\n`;

/**
 * A variations file as a step reads and writes it: a document without one has no variations
 * yet, and one left with none is written as no file (`writeSets`).
 */
export const variationsCodec = (
  file: string
): FileCodec<VariationSets, Conflict> => ({
  decode: (text) =>
    text === null
      ? Effect.succeed({})
      : decodeFile(text).pipe(
          Effect.map((read) => read.sets),
          Effect.mapError(
            (error) =>
              new Conflict({ message: `${file} is invalid: ${error.message}` })
          )
        ),
  encode: renderVariations,
});

/** The sets as text to write, or null when none are left and the file goes. */
const textOfSets = (sets: VariationSets): string | null =>
  Object.keys(sets).length === 0 ? null : renderVariations(sets);

/** The file written with the sets, or removed when none are left. */
export const writeSets = (
  tx: EditTransaction,
  file: string,
  sets: VariationSets
): Effect.Effect<void, EditFailure> => {
  const text = textOfSets(sets);
  return text === null ? tx.remove(file) : tx.write(file, text);
};

/**
 * A copy of a document's file (`from`, `to` repo-relative) takes its variations along: they name
 * its node ids, which the copy keeps.
 */
export const copyVariationsFile = Effect.fnUntraced(function* (
  tx: EditTransaction,
  from: string,
  to: string
) {
  const text = yield* tx.read(variationsFileOf(from));
  if (text !== null) {
    yield* tx.create(variationsFileOf(to), text);
  }
});

const CANVAS_VARIATIONS = `${CANVAS_FILE.slice(0, -".json".length)}${VARIATIONS_EXTENSION}`;

/**
 * The document file a variations file is beside, both designs-relative and posix: a page's, a
 * canvas's `canvas.json`, a component's.
 */
export const documentFileOfVariations = (file: string): string => {
  const base = file.slice(0, file.length - VARIATIONS_EXTENSION.length);
  if (file === CANVAS_VARIATIONS || file.endsWith(`/${CANVAS_VARIATIONS}`)) {
    return `${base}.json`;
  }
  const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
  return dir === COMPONENTS_DIR
    ? `${base}${COMPONENT_EXTENSION}`
    : `${base}${PAGE_EXTENSION}`;
};

/** Every node the variations of a set keep a tree of. */
const nodesKeptBy = (set: VariationSet): DesignNode[] =>
  set.variations.flatMap((v) => (v.tree ? Array.from(walk(v.tree)) : []));

/**
 * The sets that still have their thing: drawn in the document, or in a variation not in use of a
 * set kept (a page's original that holds a heading with variations of its own). A set whose
 * thing is in none of them is gone with it; its own variations do not keep it.
 */
export const setsStillDrawn = (
  sets: VariationSets,
  root: DesignNode | null
): VariationSets => {
  const drawn = new Set(root === null ? [] : idsOf(root));
  const kept = new Set<string>();
  let grown = true;
  while (grown) {
    const reached = Object.entries(sets).filter(
      ([id]) => !kept.has(id) && drawn.has(id)
    );
    for (const [id, set] of reached) {
      kept.add(id);
      for (const node of nodesKeptBy(set)) {
        drawn.add(node.id);
      }
    }
    grown = reached.length > 0;
  }
  const entries = Object.entries(sets);
  return kept.size === entries.length
    ? sets
    : Object.fromEntries(entries.filter(([id]) => kept.has(id)));
};

/**
 * The operations that put `take` in place of the node with its id. A page's root cannot be
 * replaced, so its fields are set and its children put in its place instead; every id the take
 * holds is kept.
 */
export const opsPutting = (
  root: DesignNode,
  take: DesignNode
): readonly DocOp[] => {
  if (take.id !== root.id) {
    return [{ ids: [take.id], node: take, op: "replace" }];
  }
  const fieldsOf = (node: DesignNode) =>
    Object.fromEntries(
      Object.entries(node).filter(
        ([key]) => key !== "id" && key !== "children" && key !== "type"
      )
    );
  const now = fieldsOf(root);
  const next = fieldsOf(take);
  // A component's root may be a group, a row or a column in one variation and another in the next.
  const set: Record<string, unknown> = {
    ...next,
    ...(take.type !== root.type && { type: take.type }),
  };
  for (const key of Object.keys(now)) {
    if (!(key in next)) {
      set[key] = null;
    }
  }
  return [
    { id: root.id, op: "update", set: set as Record<string, never> },
    ...childrenOf(root).map((child): DocOp => ({ id: child.id, op: "remove" })),
    ...childrenOf(take).map(
      (child, index): DocOp => ({
        index,
        node: child,
        op: "insert",
        parent: root.id,
      })
    ),
  ];
};

/** A page variant from before ADR 0021: its name (`bold`) and the page it draws. */
export interface PageVariant {
  /** Its file, repository-relative, while it is one: read before it is folded. */
  readonly file?: string;
  readonly name: string;
  readonly root: DesignNode;
}

/**
 * A page's sets with its page variants from before ADR 0021 as variations of its root, after
 * those it has: each by its name as id (`bold`), named as people read it ("Bold"), its tree the
 * variant's page with the root's id. One the set has already is left as it is, so folding again
 * changes nothing. The original stays in use where the set has none in use yet.
 */
export const withPageVariants = (
  sets: VariationSets,
  rootId: string,
  variants: readonly PageVariant[]
): VariationSets => {
  const set = sets[rootId];
  const had = new Set(set?.variations.map((v) => v.id));
  const added = variants
    .filter((v) => !had.has(pageVariantId(v.name)))
    .map((v) => ({
      id: pageVariantId(v.name),
      name: humanise(v.name),
      tree: { ...v.root, id: rootId } as DesignNode,
    }));
  if (added.length === 0) {
    return sets;
  }
  return {
    ...sets,
    [rootId]: {
      inUse: set === undefined ? ORIGINAL_ID : set.inUse,
      variations: [...(set?.variations ?? [ORIGINAL]), ...added],
    },
  };
};

/**
 * What a variation's tree hashes to: what `read_page` answers with for a variation not in use,
 * and what `apply_operations`' `expectedHash` is checked against (ADR 0003).
 */
export const variationHash = (tree: DesignNode): string =>
  hashContent(stableJson(tree));

/**
 * The document's tree drawn with `tree` in place of its node with the same id, as it would be
 * with that variation in use; null when the document does not draw that node.
 */
export const drawnWith = (
  root: DesignNode,
  tree: DesignNode
): DesignNode | null => {
  let found = false;
  const swap = (node: DesignNode): DesignNode => {
    if (node.id === tree.id) {
      found = true;
      return tree;
    }
    const children = childrenOf(node);
    const next = children.map(swap);
    // Only a node that holds others has a child changed.
    return next.some((child, i) => child !== children[i])
      ? ({ ...node, children: next } as DesignNode)
      : node;
  };
  const drawn = swap(root);
  return found ? drawn : null;
};

/**
 * The document drawn with a variation's tree in its node's place, where each id of the tree names
 * the tree's own node: a node moved out of the thing on the page since is in both, and there it
 * takes another id. The tree alone where the document does not draw its node.
 */
const inItsPlace = (root: DesignNode | null, tree: DesignNode): DesignNode => {
  if (root === null) {
    return tree;
  }
  const own = new Set(idsOf(tree));
  const apart = mapTree(root, (node) =>
    node.id !== tree.id && own.has(node.id)
      ? { ...node, id: `${node.id}~` }
      : node
  );
  return drawnWith(apart, tree) ?? tree;
};

/** The sets with each variation not in use as `change` leaves its tree: the same sets where none changes. */
export const withTrees = (
  sets: VariationSets,
  change: (tree: DesignNode) => DesignNode
): VariationSets => {
  let changed = false;
  const next = Object.entries(sets).map(
    ([id, set]): readonly [string, VariationSet] => [
      id,
      {
        ...set,
        variations: set.variations.map((variation) => {
          const tree = variation.tree && change(variation.tree);
          if (!tree || sameJson(tree, variation.tree)) {
            return variation;
          }
          changed = true;
          return { ...variation, tree };
        }),
      },
    ]
  );
  return changed ? Object.fromEntries(next) : sets;
};

/**
 * A document's variations not in use with a change followed in them (ADR 0015), each in its
 * node's place, where its layers sit as they would with it in use; with what could not be read.
 * Throws where a tree to change is one no edit would leave, as `applyOps` does.
 */
export const setsFollowed = (
  sets: VariationSets,
  root: DesignNode | null,
  follow: Follow
): { readonly sets: VariationSets; readonly unread: readonly string[] } => {
  const unreadable = new Set<string>();
  const followed = withTrees(sets, (tree) => {
    const { ops, unread } = follow(inItsPlace(root, tree));
    for (const name of unread) {
      unreadable.add(name);
    }
    const ids = new Set(idsOf(tree));
    const own = ops.filter((op) => "id" in op && ids.has(op.id));
    return own.length === 0
      ? tree
      : applyOps(tree, own, { canvas: false, next: makeIdGenerator() }).root;
  });
  return { sets: followed, unread: [...unreadable] };
};

/**
 * The nodes operations name, by id: what each changes, moves into or puts beside. A layer of an
 * instance (`inst/layer`) is named by its instance.
 */
export const nodesNamedBy = (ops: readonly DocOp[]): string[] =>
  ops.flatMap((op) => {
    const ids = [
      ...("id" in op ? [op.id] : []),
      ...("ids" in op ? op.ids : []),
      ...("parent" in op && op.parent !== null ? [op.parent] : []),
    ];
    return ids.map((id) => id.split(LAYER_SEPARATOR)[0] ?? id);
  });
