/**
 * Where a node leads when it is pressed in the presentation. A link is one string, so a document
 * stays plain JSON and an agent writes it by hand:
 *
 * | link                        | leads to                                                 |
 * |-----------------------------|----------------------------------------------------------|
 * | `pricing.page.json`         | that page of the canvas, whatever URL it serves, or none |
 * | `/pricing`, `/invoices/42`  | the page serving that URL, with its parameters           |
 * | `back`                      | the previous step of the click-through                   |
 * | `https://example.com`       | another site, opened beside the presentation                |
 *
 * A page named by its file is the link the editor writes: it outlives a change of URL, and it
 * reaches a page that has none. A URL is still the way to pass parameters.
 */
import { matchRoute, normaliseRoute, pathOfAddress } from "./route.ts";

export const BACK_LINK = "back";

const EXTERNAL_RE = /^(?:https?:|mailto:|tel:)/i;
const PAGE_FILE_RE = /\.page\.json$/;

type LinkTarget =
  | { readonly kind: "back" }
  | { readonly kind: "external"; readonly url: string }
  | { readonly kind: "page"; readonly path: string }
  | { readonly kind: "url"; readonly route: string };

/** What a link names, or null for a string that is none of the forms. */
export const linkTargetOf = (link: string): LinkTarget | null => {
  const trimmed = link.trim();
  if (trimmed === BACK_LINK) {
    return { kind: "back" };
  }
  if (EXTERNAL_RE.test(trimmed)) {
    return { kind: "external", url: trimmed };
  }
  if (trimmed.startsWith("/")) {
    // A query and a place are the page's to read: the page is found by the path before them.
    const path = pathOfAddress(trimmed) ?? trimmed;
    return { kind: "url", route: normaliseRoute(path) };
  }
  if (PAGE_FILE_RE.test(trimmed)) {
    return { kind: "page", path: trimmed };
  }
  return null;
};

interface LinkablePage {
  readonly path: string;
  readonly route?: string | undefined;
}

/**
 * The base page a link leads to among a canvas's pages, or null when it leads to no page: back,
 * another site, or a page that is not there (a broken link).
 */
export const pageOfLink = <T extends LinkablePage>(
  pages: readonly T[],
  link: string
): T | null => {
  const target = linkTargetOf(link);
  if (target?.kind === "page") {
    return pages.find((p) => p.path === target.path) ?? null;
  }
  if (target?.kind === "url") {
    return matchRoute(pages, target.route)?.entry ?? null;
  }
  return null;
};

/** A link that should lead to a page of the canvas and leads to none. */
export const isBrokenLink = (
  pages: readonly LinkablePage[],
  link: string
): boolean => {
  const target = linkTargetOf(link);
  if (target === null) {
    return true;
  }
  return (
    (target.kind === "page" || target.kind === "url") &&
    pageOfLink(pages, link) === null
  );
};

interface LinkedNode {
  readonly children?: readonly LinkedNode[] | undefined;
  readonly id: string;
  readonly link?: string | undefined;
  /** A text's runs, some of whose words may link (ADR 0009). */
  readonly runs?: readonly { readonly link?: string | undefined }[] | undefined;
}

/**
 * Every link of a tree, in document order, each with the node it is on: a text whose words link
 * is named once for each of its runs' links.
 */
export const linksIn = (
  root: LinkedNode | null | undefined
): { readonly link: string; readonly nodeId: string }[] => {
  const found: { link: string; nodeId: string }[] = [];
  const walk = (node: LinkedNode) => {
    if (node.link) {
      found.push({ link: node.link, nodeId: node.id });
    }
    for (const run of node.runs ?? []) {
      if (run.link) {
        found.push({ link: run.link, nodeId: node.id });
      }
    }
    for (const child of node.children ?? []) {
      walk(child);
    }
  };
  if (root) {
    walk(root);
  }
  return found;
};

/** Every node of a tree that leads somewhere, once each, in document order. */
export const linkedNodeIds = (
  root: LinkedNode | null | undefined
): string[] => [...new Set(linksIn(root).map((link) => link.nodeId))];
