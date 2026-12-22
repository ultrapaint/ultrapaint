import type { View } from "./shell.ts";

/**
 * The desktop app's own copy of the editor (ADR 0005): served to the window under the app's
 * scheme, the same origin for every project, so its code is cached and its browser storage kept
 * from one open to the next. A project's server serves it data only, and allows this origin.
 */

/** The scheme the app serves its own pages under: the start page and the editor. */
export const APP_SCHEME = "ultrapaint";

/** Their origin, which every server the app starts allows (`--allowed-origin`). */
export const APP_ORIGIN = `${APP_SCHEME}://app`;

/** Where the app's editor is loaded from; it reaches its server at the bridge's `editorServer`. */
export const APP_EDITOR_URL = `${APP_ORIGIN}/`;

/** The app's own editor as `OpenProjects` shows it: where it loads, and the servers it talks to. */
export interface AppEditor {
  readonly url: string;
  /** The version of `ultrapaint` a server must run to be shown in it: the app's own. */
  readonly version: string;
}

/**
 * The origin of an address, its scheme, host and port: the app's own scheme included, which
 * `URL.origin` gives as "null". Null for what is no address.
 */
export const originOf = (address: string): string | null => {
  try {
    const url = new URL(address);
    return url.host === "" ? null : `${url.protocol}//${url.host}`;
  } catch {
    // Not an address at all: no origin.
    return null;
  }
};

/** The start page, which is no place in the editor though the same scheme serves it. */
export const START_PAGE = "welcome.html";

/**
 * Where in the editor an address is, its path, query and hash, whichever serves it; null for a
 * page that is not the editor.
 */
export const placeOf = (address: string): string | null => {
  if (!(address.startsWith("http") || address.startsWith(APP_EDITOR_URL))) {
    return null;
  }
  const { hash, pathname, search } = new URL(address);
  return pathname === `/${START_PAGE}` ? null : `${pathname}${search}${hash}`;
};

/** The editor at `url`, at `place` in it (`placeOf`); as it is when that is nowhere. */
export const atPlace = (url: string, place: string | null | undefined) => {
  if (!place) {
    return url;
  }
  const next = new URL(url);
  const at = new URL(place, "http://editor");
  next.pathname = at.pathname;
  next.search = at.search;
  next.hash = at.hash;
  return next.href;
};

/**
 * Whether an address is on the origin the app gave a view: the app's own pages, or the one
 * server its project's editor is at. Any other, a service of this machine on another port
 * included, is not the view's to show, nor to call the bridge from.
 */
export const onOrigin = (address: string, assigned: string | undefined) =>
  assigned !== undefined && originOf(address) === assigned;

/**
 * How a project view shows what its project's open asks of it (ADR 0005): a page to load, and
 * whether that page waits to be told its server; or none, the page it has going on.
 */
export type NextPage =
  | { readonly _tag: "Load"; readonly url: string; readonly waits: boolean }
  | { readonly _tag: "Stay" };

/**
 * The page for a project view to show `view`. An opening shows on the app's own editor, which
 * reads the opening and is told its server once there is one, so the splash, and the paint over
 * it, stay on one page from the click until the editor is ready; a page already waiting goes on
 * showing it. Without an editor of its own (Ultrapaint Dev), the opening shows on the start page.
 * The editor loads, but on a page waiting for its server: that page is it.
 */
export const nextPage = (
  view: View,
  options: {
    /** The app's own editor; none where each project's server serves its own. */
    readonly ownEditor: string | undefined;
    /** Whether the view's page is the app's editor waiting to be told its server. */
    readonly waiting: boolean;
    /** The start page. */
    readonly welcome: string;
  }
): NextPage => {
  if (view._tag === "Opening") {
    if (options.ownEditor === undefined) {
      return { _tag: "Load", url: options.welcome, waits: false };
    }
    return options.waiting
      ? { _tag: "Stay" }
      : { _tag: "Load", url: options.ownEditor, waits: true };
  }
  return options.waiting &&
    view.server !== undefined &&
    view.url === options.ownEditor
    ? { _tag: "Stay" }
    : { _tag: "Load", url: view.url, waits: false };
};
