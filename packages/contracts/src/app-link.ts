/**
 * The app link (ADR 0005): the address a browser hands a project over to the desktop app with,
 * `ultrapaint://app/?canvas=…&route=…&project=…&machine=…&host=…`. It is an editor link under the
 * app's scheme that says besides which machine the project is on, as the person's browser and its
 * server know it. The browser's editor writes it (`appLink`) and the app reads it (`readAppLink`),
 * where it is anyone's: any page can open one, so nothing in it is more than a name to look for.
 */
import { queryOf } from "@ultrapaint/shared/node-ref";

/** The scheme the app serves its own pages under, and the system opens it for. */
export const APP_SCHEME = "ultrapaint";

/** The origin of the app's own pages, which every server it starts allows (`--allowed-origin`). */
export const APP_ORIGIN = `${APP_SCHEME}://app`;

/** The address of the app's own editor. */
const APP_ADDRESS = `${APP_ORIGIN}/`;

/** What of an editor's address says where in the project it is; the rest is not the link's. */
const PLACE_PARAMS = [
  "canvas",
  "route",
  "page",
  "variant",
  "mode",
  "view",
  "item",
  "node",
] as const;

/** What an app link says. */
export interface AppLink {
  /** The address the browser reached the machine at; absent when it is the browser's own. */
  readonly host?: string | undefined;
  /** The name of the machine the project's server runs on; absent from a link copied in the app. */
  readonly machine?: string | undefined;
  /** Where in the editor it leads: the path and query of its address there. */
  readonly place: string;
  /** The project's folder on its machine, absolute. */
  readonly project: string;
}

type Param = readonly [name: string, value: string];

/** The parameters of `from` that say a place, in the order the editor writes them. */
const placeOf = (from: ReadonlyMap<string, string>) =>
  PLACE_PARAMS.flatMap((name): Param[] => {
    const value = from.get(name);
    return value ? [[name, value]] : [];
  });

const write = (params: readonly Param[]) =>
  params
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&");

/** The link that opens `project` in the app where the editor at `search` is. */
export const appLink = (from: {
  readonly host?: string | undefined;
  readonly machine?: string | undefined;
  readonly project: string;
  /** The query of the editor's address. */
  readonly search: string;
}): string => {
  const place = placeOf(queryOf(from.search.replace("?", "")) ?? new Map());
  const params: Param[] = [...place, ["project", from.project]];
  if (from.machine) {
    params.push(["machine", from.machine]);
  }
  if (from.host) {
    params.push(["host", from.host]);
  }
  return `${APP_ADDRESS}?${write(params)}`;
};

/** An absolute path on any machine the app reaches: none is a Windows one. */
const isAbsolute = (folder: string) => folder.startsWith("/");

/** Spaces and control characters, which no host's name has. */
const NOT_IN_A_HOST_RE = /[\s\p{Cc}]/u;

/** The host `params` names, left out when it is no name: `ssh` would read a leading `-` as a flag. */
const hostIn = (params: ReadonlyMap<string, string>, name: string) => {
  const host = params.get(name);
  return host && !host.startsWith("-") && !NOT_IN_A_HOST_RE.test(host)
    ? host
    : undefined;
};

/** What an app link says; undefined for an address that is none, or names no project. */
export const readAppLink = (address: string): AppLink | undefined => {
  if (!address.startsWith(APP_ADDRESS)) {
    return;
  }
  const query = address.slice(APP_ADDRESS.length).split("#", 1)[0] ?? "";
  if (query !== "" && !query.startsWith("?")) {
    // A page of the app's own, which is no place in an editor.
    return;
  }
  const params = queryOf(query.replace("?", ""));
  const project = params?.get("project");
  if (!(params && project && isAbsolute(project))) {
    return;
  }
  const machine = hostIn(params, "machine");
  const host = hostIn(params, "host");
  const place = write(placeOf(params));
  return {
    ...(host ? { host } : {}),
    ...(machine ? { machine } : {}),
    place: place ? `/?${place}` : "/",
    project,
  };
};
