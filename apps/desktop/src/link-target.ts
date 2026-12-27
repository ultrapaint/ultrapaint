/**
 * What an app link leads to in this app (ADR 0005): a project of the list, a folder of this
 * machine to ask about, or a folder on another machine to connect to. Any page a browser shows can
 * open such a link, so only a project the person added already opens without a word.
 */
import type { AppLink } from "@ultrapaint/contracts/app-link";
import type { Project, SshProject } from "./projects.ts";

export type LinkTarget =
  /** A project of the list. */
  | { readonly _tag: "Project"; readonly project: Project }
  /** A folder of this machine the list does not have: opened once the person says so. */
  | { readonly _tag: "Folder"; readonly folder: string }
  /** A folder on a machine no project of the list names: the person connects to it. */
  | { readonly _tag: "Connect"; readonly host: string; readonly path: string };

const HOME_FOLDER_RE = /^(?:\/home\/[^/]+|\/Users\/[^/]+|\/root)(?=\/|$)/;
const ADDRESS_RE = /^[\d.]+$|:/;

/** Whether a remote project's folder, `~/…` as the person may have typed it, is `folder`. */
const sameRemoteFolder = (typed: string, folder: string) =>
  typed === folder ||
  (typed.startsWith("~") && folder.replace(HOME_FOLDER_RE, "~") === typed);

/** A machine's name as it is compared: without its user, its domain and its case. */
const nameOf = (host: string) => {
  const name = host.slice(host.lastIndexOf("@") + 1).toLowerCase();
  // An address has no domain to leave out.
  return ADDRESS_RE.test(name) ? name : (name.split(".")[0] ?? name);
};

const sameMachine = (a: string | undefined, b: string | undefined) =>
  a !== undefined && b !== undefined && nameOf(a) === nameOf(b);

/** The remote project a link names: by its machine, or the only one with its folder. */
const remoteOf = (link: AppLink, projects: readonly Project[]) => {
  const there = projects.filter(
    (p): p is SshProject =>
      p.kind === "ssh" && sameRemoteFolder(p.path, link.project)
  );
  // An alias of the SSH configuration names a machine as only the person knows it.
  return (
    there.find(
      (p) => sameMachine(p.host, link.host) || sameMachine(p.host, link.machine)
    ) ?? (there.length === 1 ? there[0] : undefined)
  );
};

export const linkTarget = (
  link: AppLink,
  here: {
    /** Whether the link's folder is one on this machine. */
    readonly folderHere: boolean;
    /** This machine's name. */
    readonly machine: string;
    readonly projects: readonly Project[];
  }
): LinkTarget => {
  const folder = link.project;
  const local = here.projects.find(
    (p) => p.kind === "local" && p.path === folder
  );
  let ours: LinkTarget | undefined;
  if (local) {
    ours = { _tag: "Project", project: local };
  } else if (here.folderHere) {
    ours = { _tag: "Folder", folder };
  }
  // Without a machine it was copied in an app, and without a host its browser is on the machine.
  const isHere =
    link.machine === undefined
      ? link.host === undefined
      : sameMachine(link.machine, here.machine);
  if (isHere && ours) {
    return ours;
  }
  const remote = remoteOf(link, here.projects);
  if (remote) {
    return { _tag: "Project", project: remote };
  }
  // The browser is on the project's machine: this one, named otherwise since (a Mac's name
  // follows its network), or another reached through a tunnel, when it has no such folder.
  if (link.host === undefined && ours) {
    return ours;
  }
  return {
    _tag: "Connect",
    host: link.host ?? link.machine ?? "",
    path: folder,
  };
};
