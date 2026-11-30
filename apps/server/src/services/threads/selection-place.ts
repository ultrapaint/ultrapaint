/**
 * Where a node the person selected on the canvas is, as its prompt tells the agent (ADR 0018,
 * 0083): the nodes it sits in, by name, and the reference the editor's tools take, read from the
 * document its file holds. The agent reads what it needs of the page with the tools, or opens the
 * file, rather than being sent the page whole.
 */
import {
  COMPONENT_DOC_PREFIX,
  componentOfDoc,
} from "@ultrapaint/contracts/component-names";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { VariationSets } from "@ultrapaint/contracts/variations";
import {
  canvasOfDoc,
  findPath,
  nodeLabel,
} from "@ultrapaint/design-document/tree";
import { formatNodeRef } from "@ultrapaint/shared/node-ref";
import { Effect } from "effect";
import { DocumentService } from "../documents.ts";
import { entriesOf, variationNameOf } from "../mcp/lookup.ts";
import { PagesService } from "../pages.ts";
import { VariationsService } from "../variations.ts";

export interface SelectionPlace {
  /** The names of the nodes it sits in, outermost first; none for a node at its document's top. */
  readonly parents: readonly string[];
  /**
   * Its reference: `/orders#c_1`, `orders.page.json#c_1` for a page without a URL, `canvas#c_1`
   * beside the pages, `component:Nav#c_1`; its canvas first when the project has several.
   */
  readonly ref: string;
  /** The variation not in use it is a node of, by the name the tools take (`variationNameOf`). */
  readonly variation?: string;
}

/**
 * How the tools refer to a node of a document (a page, the nodes beside a canvas's pages, an app
 * component's tree), and whether the document's root is one the canvas draws: the nodes beside
 * the pages hang from a group no one names. Null for a document of none of these.
 */
const referenceOf = Effect.fnUntraced(function* (doc: string) {
  const { canvases, pages } = yield* (yield* PagesService).list;
  const several = canvases.length > 1;
  const page = pages.find((p) => p.id === doc);
  const canvas = canvasOfDoc(doc);
  const component = componentOfDoc(doc);
  if (page) {
    return {
      // A page without a URL is named by its file inside the canvas.
      refOf: (nodeId: string) =>
        formatNodeRef({
          ...(several && { canvas: page.canvas }),
          nodeId,
          page: page.route ?? page.path,
        }),
      rootDrawn: true,
    };
  }
  if (canvas !== null) {
    return {
      refOf: (nodeId: string) =>
        formatNodeRef({ ...(several && { canvas }), nodeId, page: null }),
      rootDrawn: false,
    };
  }
  if (component !== null) {
    return {
      refOf: (nodeId: string) =>
        `${COMPONENT_DOC_PREFIX}${component}#${nodeId}`,
      rootDrawn: true,
    };
  }
  return null;
});

/**
 * The nodes from the document's root down to `nodeId` in a variation not in use, and that
 * variation's name; null when no such variation holds it. The variation's root stands for its
 * thing, so the path runs through the document to the thing, then into it.
 */
const inVariation = (
  root: DesignNode,
  sets: VariationSets,
  nodeId: string
): { readonly path: DesignNode[]; readonly variation: string } | null => {
  for (const entry of entriesOf(sets)) {
    const { node, set, variation } = entry;
    if (variation.id === set.inUse || variation.tree === undefined) {
      continue;
    }
    const below = findPath(variation.tree, nodeId);
    const above = findPath(root, node);
    if (below && above) {
      return {
        path: [...above.slice(0, -1), ...below],
        variation: variationNameOf(sets, entry),
      };
    }
  }
  return null;
};

/**
 * Where node `nodeId` of `file` is, from its document as the editor holds it; null when `file`
 * holds no document of the designs, or the node is in neither its tree nor a variation of it
 * (deleted since it was picked).
 */
export const placeOfSelection = Effect.fnUntraced(function* (
  file: string,
  nodeId: string
) {
  const documents = yield* DocumentService;
  const doc = documents.documentOf(file);
  const reference = doc === null ? null : yield* referenceOf(doc);
  if (doc === null || reference === null) {
    return null;
  }
  const { root } = yield* documents.get(doc);
  if (!root) {
    return null;
  }
  // A variation's root keeps its thing's id: selected, it reads as the thing in use, which the
  // selection, naming no variation, cannot tell apart.
  const own = findPath(root, nodeId);
  const varied = own
    ? null
    : inVariation(root, yield* (yield* VariationsService).sets(doc), nodeId);
  const path = own ?? varied?.path;
  if (!path) {
    return null;
  }
  return {
    parents: path.slice(reference.rootDrawn ? 0 : 1, -1).map(nodeLabel),
    ref: reference.refOf(nodeId),
    ...(varied && { variation: varied.variation }),
  } satisfies SelectionPlace;
});
