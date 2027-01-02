/**
 * What an instance detached inside an app component takes of the files that place that component
 * (ADR 0015): what was detached, and which texts may hold an instance override of it. Pure;
 * `DocumentService` reads and writes the files, in the detach's step.
 */
import type { PartsMoved } from "@ultrapaint/contracts/component-parts";
import {
  appComponentsIn,
  type ComponentFile,
  componentOfDoc,
} from "@ultrapaint/contracts/components";
import type { DocumentEdit } from "@ultrapaint/contracts/document";
import {
  type AppFileOf,
  LAYER_SEPARATOR,
} from "@ultrapaint/design-document/instance-layers";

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
