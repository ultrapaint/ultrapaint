/**
 * The pages' pure parts: what `canvases.json` says, the URL a canvas opens on,
 * the page list a set of files makes. The pages
 * service and the snapshots both build on them; the service holds the files.
 */
import {
  type Canvas,
  type CanvasLayout,
  CanvasOrder,
  emptyCanvasLayout,
  type Page,
  type PageList,
} from "@ultrapaint/contracts/pages";
import { isPageFile } from "@ultrapaint/design-document/tree";
import {
  CANVAS_FILE,
  canvasIdOf,
  canvasIdsFrom,
  orderCanvases,
  pathInCanvas,
  ROOT_CANVAS,
} from "@ultrapaint/shared/canvas";
import { basename, humanise } from "@ultrapaint/shared/path";
import {
  basePathOf,
  matchRoute,
  normaliseRoute,
  pageNameOf,
  pageRouteOf,
  suffixOf,
} from "@ultrapaint/shared/route";
import { Schema } from "effect";
import { inEnglish } from "../hash.ts";
import { WORKING_COPIES_DIR } from "./working-copies.ts";

export const IGNORED_DIRS = new Set([
  "node_modules",
  ".ultrapaint",
  "dist",
  ".vite",
  // An agent's takes on a thing, never pages of the canvas (ADR 0021).
  WORKING_COPIES_DIR,
]);

/** Whether a directory of the designs holds no pages, canvases or components of its own. */
export const isIgnoredDir = (name: string) =>
  IGNORED_DIRS.has(name) || name.startsWith(".") || name.startsWith("_");

export const decodeOrder = Schema.decodeUnknownEffect(
  Schema.fromJsonString(CanvasOrder)
);

/** Routes keyed by page path, as entries a route can be matched against. */
const routeEntries = (routes: Readonly<Record<string, string>>) =>
  Object.entries(routes).map(([path, route]) => ({ path, route }));

/**
 * The URL a canvas's presentation opens on: the one its `canvas.json` names while a page serves
 * it, `/` while one does, or else the first URL a page serves. A canvas that serves none opens
 * on `/`, which is where it would open whatever it said.
 */
export const homeOf = (
  home: string | undefined,
  served: readonly string[]
): string => {
  const entries = served.map((route) => ({ route }));
  if (home !== undefined && matchRoute(entries, home)) {
    return normaliseRoute(home);
  }
  if (served.length === 0 || matchRoute(entries, "/")) {
    return "/";
  }
  return normaliseRoute([...served].sort(inEnglish)[0] ?? "/");
};

/**
 * Where a canvas opens once its routes change: where it did while a page still serves that
 * URL, the new URL of the page that served it, or else the first URL a page serves. Absent when
 * the canvas never said, or when no page serves a URL any more.
 */
export const followHome = (
  home: string | undefined,
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>
): string | undefined => {
  if (home === undefined || matchRoute(routeEntries(after), home)) {
    return home;
  }
  const holder = matchRoute(routeEntries(before), home)?.entry.path;
  const moved = holder === undefined ? undefined : after[holder];
  if (moved !== undefined) {
    return normaliseRoute(moved);
  }
  const [first] = Object.values(after).map(normaliseRoute).sort(inEnglish);
  return first;
};

/** The canvases a set of designs-relative files makes: one per `canvas.json`, or the root. */
export const canvasIdsIn = (files: readonly string[]): string[] => {
  const ids = canvasIdsFrom(
    files.filter((file) => basename(file) === CANVAS_FILE)
  );
  return ids.length === 0 ? [ROOT_CANVAS] : ids;
};

/**
 * A page from its canvas, its path inside it and the canvas's routes and states. A `@name` file
 * whose name the canvas lists among its states is its base page in that state (ADR 0017): it
 * serves no URL, a link reaches it by its file. Any other `@name` file is a page variant from
 * before ADR 0021: one whose page is there is no page, but a variation of it
 * (`isFoldedVariant`); one without is that page.
 */
export const pageOf = (
  canvas: string,
  pagePath: string,
  id: string,
  file: string,
  layout: Pick<CanvasLayout, "routes" | "states">
): Page => {
  const suffix = suffixOf(pagePath);
  const state =
    suffix !== null && (layout.states ?? []).includes(suffix) ? suffix : null;
  const route =
    state === null ? pageRouteOf(layout.routes, pagePath) : undefined;
  return {
    canvas,
    file,
    id,
    name: pageNameOf(pagePath),
    path: pagePath,
    ...(route !== undefined && { route }),
    ...(state !== null && { state }),
  };
};

/**
 * Whether a page file is a page variant from before ADR 0021 whose page is there: a `@name` file
 * whose name is no state of its canvas's, beside its base page's file. It is read as a variation
 * of that page, and folded into its variations once the settings are saved (`page-variants.ts`).
 * `files` are the files it is among, by the same kind of path.
 */
export const isFoldedVariant = (
  file: string,
  files: ReadonlySet<string>,
  layout: Pick<CanvasLayout, "states">
): boolean => {
  const suffix = suffixOf(file);
  return (
    suffix !== null &&
    !(layout.states ?? []).includes(suffix) &&
    files.has(basePathOf(file))
  );
};

/**
 * The canvases and pages a set of files makes, whether they are on disk or kept by a snapshot:
 * `files` are relative to the designs directory, `layouts` the canvases' `canvas.json`.
 */
export const pageListOf = (input: {
  readonly files: readonly string[];
  /** The repository-relative file of a designs-relative one. */
  readonly fileOf: (rel: string) => string;
  readonly layouts: Readonly<Record<string, CanvasLayout>>;
  readonly order: readonly string[];
  /** What the designs directory's own canvas is called when its canvas.json does not say. */
  readonly rootName: string;
}): PageList => {
  const ids = canvasIdsIn(input.files);
  const explicit = ids.length === 1 && ids[0] === ROOT_CANVAS ? [] : ids;
  const pages: Page[] = [];
  const files = new Set(input.files);
  for (const rel of input.files) {
    if (!isPageFile(basename(rel))) {
      continue;
    }
    const canvas = canvasIdOf(explicit, rel);
    // A page file that no canvas holds is not a page: it sits beside the canvases.
    if (
      canvas !== null &&
      !isFoldedVariant(rel, files, input.layouts[canvas] ?? {})
    ) {
      pages.push(
        pageOf(
          canvas,
          pathInCanvas(canvas, rel),
          rel,
          input.fileOf(rel),
          input.layouts[canvas] ?? {}
        )
      );
    }
  }
  const canvases = ids.map((id): Canvas => {
    const layout = input.layouts[id] ?? emptyCanvasLayout();
    const served = pages.flatMap((p) =>
      p.canvas === id && p.route !== undefined ? [p.route] : []
    );
    return {
      home: homeOf(layout.home, served),
      id,
      name: layout.name ?? (id === ROOT_CANVAS ? input.rootName : humanise(id)),
      ...((layout.states ?? []).length > 0 && {
        states: [...(layout.states ?? [])],
      }),
    };
  });
  return { canvases: orderCanvases(canvases, input.order), pages };
};
