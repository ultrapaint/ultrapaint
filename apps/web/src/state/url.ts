/**
 * The editor's own URL is where the router state lives:
 * `?canvas=marketing&route=/settings`, or `?page=marketing/draft.page.json` for a page that
 * serves no URL. A link copied before ADR 0021 may say a page variant (`&variant=bold`), read as
 * the page's variation to show and dropped once the editor is there.
 * A presentation can be reloaded, bookmarked and handed to someone else, and the browser's back
 * and forward buttons are the presentation's, because every navigation is a history entry.
 * The workspace rides along as `?mode=presentation`, so a reload comes back to the same one, and a
 * board view (ADR 0016) as `?view=system&item=color`, beside the canvas and the page it left.
 */
import { appLink } from "@ultrapaint/contracts/app-link";
import { normaliseRoute } from "@ultrapaint/shared/route";

interface UrlState {
  canvas: string | null;
  /** The page the editor is on when it serves no URL (its id); null otherwise. */
  page: string | null;
  /** Null while the editor is on a page that serves no URL. */
  route: string | null;
}

/** What a parameter means when it is absent, so it is left out rather than written. */
const defaults: Record<string, string> = { mode: "design", route: "/" };

/** Values older links carry for what is now the default: Vibe and Design are one workspace. */
const formerDefaults: Record<string, readonly string[]> = { mode: ["vibe"] };

/**
 * Whether a parameter holds what it means when absent. A link's parameters are anyone's to name,
 * `constructor` included: only the tables' own keys are read.
 */
const isDefault = (key: string, value: string) =>
  (Object.hasOwn(defaults, key) && defaults[key] === value) ||
  (Object.hasOwn(formerDefaults, key) &&
    formerDefaults[key]?.includes(value) === true);

/** A board view as the URL says it: which one, and the item it shows. */
export interface BoardUrl {
  item: string | null;
  view: string;
}

export type UrlRead = UrlState & {
  /** The board view open in the canvas's place; null on the page canvas. */
  board: BoardUrl | null;
  mode: string | null;
  /** A node to open on, selected and in view: a link copied from its menu. */
  node: string | null;
  settings: string | null;
  /** A page variant a link copied before ADR 0021 says: the page's variation to show. */
  variant: string | null;
};

export const readUrl = (): UrlRead => {
  const params = new URLSearchParams(window.location.search);
  const canvas = params.get("canvas");
  const route = params.get("route");
  const page = params.get("page");
  const variant = params.get("variant");
  const view = params.get("view");
  const item = params.get("item");
  const onPage = page !== null && page !== "";
  return {
    board: view ? { item: item || null, view } : null,
    canvas: canvas === "" ? null : canvas,
    mode: params.get("mode"),
    node: params.get("node"),
    page: onPage ? page : null,
    route: onPage ? null : normaliseRoute(route ?? "/"),
    // The section of the settings when they are open: `?settings=sources`; an older name still opens its section (`sectionNamed`).
    settings: params.get("settings"),
    variant: variant === "" ? null : variant,
  };
};

/**
 * How many entries of the browser's history, right behind the one it is at, the presentation can
 * go back through (ADR 0012): each entry it puts there says one more than the entry it was put
 * on. Kept in the entry, so a reload and the browser's own back and forward find it; an entry the
 * presentation did not put there says none.
 */
export const stepsBehind = (): number => {
  const state: unknown = window.history.state;
  return typeof state === "object" &&
    state !== null &&
    "steps" in state &&
    typeof state.steps === "number"
    ? state.steps
    : 0;
};

const entryListeners = new Set<() => void>();

/** Told when the browser's history is at another entry, or the one it is at was written. */
export const onEntryChange = (listener: () => void) => {
  entryListeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    entryListeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
};

/**
 * Applies `update` to the current query and writes it back without the parameters that are
 * empty or at their default: an editor on its home route reads as a bare URL. An entry pushed, or
 * written in place with another query, is `steps` from where the presentation can go back to; without
 * `steps` one pushed is none, and one written in place keeps its own.
 */
const writeQuery = (
  update: (params: URLSearchParams) => void,
  push: boolean,
  steps?: number
) => {
  const params = new URLSearchParams(window.location.search);
  update(params);
  for (const [key, value] of [...params]) {
    if (value === "" || isDefault(key, value)) {
      params.delete(key);
    }
  }
  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
  const moved = url !== `${window.location.pathname}${window.location.search}`;
  const state = steps ? { steps } : null;
  if (push && moved) {
    window.history.pushState(state, "", url);
  } else {
    const kept = steps === undefined || !moved;
    window.history.replaceState(kept ? window.history.state : state, "", url);
  }
  for (const listener of entryListeners) {
    listener();
  }
};

/** Drops the empty and default parameters an older or hand-written link still carries. */
export const tidyUrl = () => writeQuery(() => undefined, false);

/** Records whether the settings are open, and on which section; nothing to go back through. */
export const writeSettingsSection = (section: string | null) =>
  writeQuery((params) => params.set("settings", section ?? ""), false);

/** The node a link opened on is selected now; the link is not the editor's state. */
export const clearNodeParam = () =>
  writeQuery((params) => params.delete("node"), false);

/** The folder of the project's configuration, which the links name; none while nothing is saved. */
let linkProject: string | undefined;

/**
 * Where the links say the project is (ADR 0003): the folder its configuration file is in, which
 * an agent outside the editor reaches the project's server by, wherever it works.
 */
export const setLinkProject = (configPath: string | undefined) => {
  linkProject = configPath?.slice(
    0,
    Math.max(configPath.lastIndexOf("/"), configPath.lastIndexOf("\\"), 1)
  );
};

/**
 * A link to a page or a node of it, as the editor's own URL: its canvas, its page's route (`/`
 * written too, so a node of the home page is not one beside the pages) or the page itself when it
 * has none (neither for a node on the canvas beside the pages), and the node, which the editor selects and brings
 * into view. A board view open is no part of it: the link leads to the page.
 * Agents take it as they take a node reference (`parseEditorLink`), inside the editor or outside;
 * the project's folder, when it is saved, lets one outside the editor reach it from anywhere.
 */
export const linkToNode = (target: {
  nodeId?: string;
  page?: string | null;
  route: string | null;
  canvas: string;
}): string => {
  const url = new URL(window.location.href);
  const params = new URLSearchParams();
  const mode = url.searchParams.get("mode");
  if (target.canvas) {
    params.set("canvas", target.canvas);
  }
  if (target.route) {
    params.set("route", target.route);
  } else if (!target.route && target.page) {
    params.set("page", target.page);
  }
  if (mode) {
    params.set("mode", mode);
  }
  if (target.nodeId) {
    params.set("node", target.nodeId);
  }
  // Last, as the longest: the editor itself has no use for it.
  if (linkProject) {
    params.set("project", linkProject);
  }
  return `${url.origin}${url.pathname}?${params.toString()}`;
};

/** The names a browser reaches its own machine by. */
const OWN_MACHINE = ["localhost", "127.0.0.1", "[::1]"];

/**
 * The app link that opens this project in the desktop app (ADR 0005), at `link`'s place, an
 * editor link, or where the editor is; null while the project is saved nowhere the app would find
 * it. `machine` is the name of the server's machine, and the link says too how the browser
 * reached it when it is another one.
 */
export const linkToApp = (from: {
  link?: string | undefined;
  machine: string | undefined;
}): string | null => {
  if (!linkProject) {
    return null;
  }
  const { hostname, search } = window.location;
  return appLink({
    host: OWN_MACHINE.includes(hostname) ? undefined : hostname,
    machine: from.machine,
    project: linkProject,
    search: from.link === undefined ? search : new URL(from.link).search,
  });
};

/**
 * Records the board view open and its item, or that none is (ADR 0016). Opening one from the
 * page is a navigation (`push`), which back walks; going from item to item replaces it.
 */
export const writeBoard = (
  board: { item: string; view: string } | null,
  push: boolean
) =>
  writeQuery((params) => {
    params.set("view", board?.view ?? "");
    params.set("item", board?.item ?? "");
  }, push);

/** Records the workspace; switching it is not a navigation, so back does not undo it. */
export const writeMode = (mode: string) =>
  writeQuery((params) => params.set("mode", mode), false);

/** The steps behind the entry a navigation writes (`writeQuery`); undefined to keep the entry's. */
const stepsOf = (push: boolean, presenting: boolean): number | undefined => {
  if (!presenting) {
    return 0;
  }
  return push ? stepsBehind() + 1 : undefined;
};

/**
 * `push` for a navigation the user made (a link, a route in the panel), `replace` for state
 * the editor is only catching up with, so back does not walk through it. The board view open in
 * the canvas's place, or none, is written with it: one entry for a navigation that leaves one.
 * One made in the presentation (`presenting`) is a step its Back walks; elsewhere, going to another
 * place starts its steps over, the place being the first the next Play shows.
 */
export const writeUrl = (
  state: UrlState,
  push: boolean,
  board: { item: string; view: string } | null,
  presenting: boolean
) =>
  writeQuery(
    (params) => {
      params.set("canvas", state.canvas ?? "");
      params.set("route", state.route ?? "");
      params.set("page", state.route === null ? (state.page ?? "") : "");
      // Read once, as the editor got there: not a place it stays at.
      params.delete("variant");
      params.set("view", board?.view ?? "");
      params.set("item", board?.item ?? "");
    },
    push,
    stepsOf(push, presenting)
  );

/**
 * Goes to an editor's address given from outside, its path and query, as the browser's forward
 * would: an entry of the history, which back leaves.
 */
export const openAddress = (address: string) => {
  window.history.pushState(null, "", address);
  window.dispatchEvent(new PopStateEvent("popstate"));
};

export const onUrlChange = (listener: (state: UrlRead) => void) => {
  const handle = () => listener(readUrl());
  window.addEventListener("popstate", handle);
  return () => window.removeEventListener("popstate", handle);
};
