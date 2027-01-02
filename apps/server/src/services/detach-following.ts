/**
 * What an instance detached inside an app component takes of the files that place that component
 * (ADR 0015): which texts may hold an instance override of it, and the variations not in use
 * whose instance overrides follow it. Pure; `DocumentService` reads and writes the files, in the detach's step.
 */
import type { PartsMoved } from "@ultrapaint/contracts/component-parts";
import {
  appComponentsIn,
  type ComponentFile,
  componentOfDoc,
} from "@ultrapaint/contracts/components";
import type { DesignNode, DocumentEdit } from "@ultrapaint/contracts/document";
import type {
  Variation,
  VariationSet,
  VariationSets,
} from "@ultrapaint/contracts/variations";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import {
  type AppFileOf,
  LAYER_SEPARATOR,
} from "@ultrapaint/design-document/instance-layers";
import { applyOps } from "@ultrapaint/design-document/ops";
import type { Follow } from "@ultrapaint/design-document/overrides-following";
import { idsOf } from "@ultrapaint/design-document/tree";
import { drawnWith } from "./variations-file.ts";

/** What a step's edits detached inside app components, by the component each was in. */
export const movedIn = (
  edits: readonly DocumentEdit[]
): ReadonlyMap<string, readonly PartsMoved[]> => {
  const moved = new Map<string, readonly PartsMoved[]>();
  for (const { doc, moved: ofDoc = [] } of edits) {
    const name = componentOfDoc(doc);
    if (name !== null && ofDoc.length > 0) {
      moved.set(name, [...(moved.get(name) ?? []), ...ofDoc]);
    }
  }
  return moved;
};

/** An app component's file, by its name, among the files there are. */
export const appFileAmong = (files: readonly ComponentFile[]): AppFileOf => {
  const byName = new Map(
    appComponentsIn(files).map((file) => [file.name, file])
  );
  return (name) => byName.get(name);
};

/**
 * Whether a file's text, which may not read as JSON, has an instance override that reaches into
 * one of the detached instances: a key that names it, or a layer under it.
 */
export const overridesInText = (
  text: string,
  moved: readonly PartsMoved[]
): boolean =>
  Array.from(text.matchAll(/"(?<key>(?:[^"\\\n]|\\.)*)"\s*:/gu)).some(
    (match) => {
      // A tool may have written its slashes escaped, as JSON lets it.
      const key = (match.groups?.key ?? "").replaceAll("\\/", "/");
      const way = key.split(LAYER_SEPARATOR);
      return moved.some(({ node }) => way.includes(node));
    }
  );

/** A variation not in use with its instance overrides followed, itself where none reaches a detached one. */
const followedVariation = (
  variation: Variation,
  root: DesignNode | null,
  follow: Follow
): { readonly unread: readonly string[]; readonly variation: Variation } => {
  const { tree } = variation;
  if (!tree) {
    return { unread: [], variation };
  }
  // In its node's place, where its layers sit as they would with it in use.
  const { ops, unread } = follow((root && drawnWith(root, tree)) ?? tree);
  const ids = new Set(idsOf(tree));
  const own = ops.filter((op) => "id" in op && ids.has(op.id));
  return own.length === 0
    ? { unread, variation }
    : {
        unread,
        variation: {
          ...variation,
          tree: applyOps(tree, own, {
            canvas: false,
            next: makeIdGenerator(),
          }).root,
        },
      };
};

/** A document's variations with their instance overrides followed: the same sets where none changes. */
export const setsFollowed = (
  sets: VariationSets,
  root: DesignNode | null,
  follow: Follow
): { readonly sets: VariationSets; readonly unread: readonly string[] } => {
  const unread = new Set<string>();
  let changed = false;
  const followed = Object.entries(sets).map(
    ([id, set]): readonly [string, VariationSet] => [
      id,
      {
        ...set,
        variations: set.variations.map((variation) => {
          const next = followedVariation(variation, root, follow);
          for (const name of next.unread) {
            unread.add(name);
          }
          changed ||= next.variation !== variation;
          return next.variation;
        }),
      },
    ]
  );
  return {
    sets: changed ? Object.fromEntries(followed) : sets,
    unread: [...unread],
  };
};
