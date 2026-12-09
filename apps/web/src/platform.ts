/**
 * What the editor asks of whatever it runs in. In a browser, nothing beyond the page: the server
 * is the page's own origin, a folder is a typed path and there is one project. The desktop app
 * (PLAN-desktop, ADR 0005) fills the rest in from its preload script, as
 * `window.ultrapaintPlatform`, before the editor loads; the editor imports nothing of Electron.
 */
import { defaultServerUrl } from "@ultrapaint/client-runtime/connection";
import type { ShellPlatform } from "@ultrapaint/contracts/shell-bridge";

/**
 * The shell's capabilities, each declared once in the shell bridge's table, which gives their
 * types here and the desktop app's preload and main process their channels and Schemas.
 */
export type {
  FolderMove,
  InstalledCommand,
  NewDesignStepId,
  PlatformAgent,
  PlatformProject,
  ShellFolders,
  ShellNotice,
  ShellPlatform,
  ShellStatus,
} from "@ultrapaint/contracts/shell-bridge";

/**
 * The agents on this machine, as a shell that runs them finds them (the desktop app). A change
 * to where an agent is, or to its key, starts the project's server again, and the editor comes
 * back where it was.
 */
export type AgentSetup = ShellPlatform["agents"];

/**
 * Where this machine's app keeps the person's folder and makes new projects (ADR 0004): read,
 * shown in the file manager, moved or changed. Moving the person's folder starts the project's
 * server again, and the editor comes back where it was.
 */
export type FolderSetup = ShellPlatform["folders"];

/** The shell's list of projects, which its start page opens. One project is open at a time. */
export type ShellProjects = ShellPlatform["projects"];

/** The shell's status, as it changes. */
export type ShellStatusSource = ShellPlatform["shellStatus"];

/**
 * What the editor runs on: the browser's server, and what a shell adds, each part absent in a
 * browser (no agents of this machine, no native folder picker, no projects but the server's
 * folder, no new designs, nothing the shell does for the project) and
 * where the shell does not show it (this machine's agents and notices for a project on another
 * one; the window's buttons where the system draws the frame).
 */
export interface Platform extends Partial<ShellPlatform> {
  /** The server's WebSocket: a backend that is not the origin the editor was served from. */
  readonly serverUrl: string;
}

let current: Platform | null = null;

/** What a shell's preload script set (the desktop app's `bridge.ts`): every part optional. */
const shellGiven = () =>
  (globalThis as { ultrapaintPlatform?: Partial<Platform> }).ultrapaintPlatform;

/**
 * The server's WebSocket as it stands: the one a shell names, the app's own editor's as it was
 * told (ADR 0005), or a page's own origin, whose server served it.
 */
const serverUrlOf = (shell: Partial<Platform> | undefined) => {
  const told = shell?.editorServer?.current();
  return shell?.serverUrl ?? (told ? socketOf(told) : defaultServerUrl());
};

/** The platform the editor runs on: the browser's, with whatever the shell gave over it. */
export const platform = (): Platform => {
  if (!current) {
    const shell = shellGiven();
    current = {
      ...shell,
      // Read each time: the app's own editor, under a project opening's splash, is told it later.
      get serverUrl() {
        return serverUrlOf(shell);
      },
    };
  }
  return current;
};

/**
 * Whether the page waits to be told its server: the app's own editor, loaded under a project
 * opening's splash before the project's server is up (ADR 0005), so the splash and the paint over
 * it stay on one page until the editor is ready. A page a server serves is that server's.
 */
export const waitsForServer = (): boolean => {
  // What the shell gave: the platform's own `serverUrl` always says one.
  const shell = shellGiven();
  const { location } = globalThis as { location?: { protocol: string } };
  return (
    shell?.serverUrl === undefined &&
    shell?.editorServer !== undefined &&
    shell.editorServer.current() === null &&
    location !== undefined &&
    !location.protocol.startsWith("http")
  );
};

/**
 * Gives the server's WebSocket once the page has one: at once, but on a page waiting to be told
 * it. Returns how to stop waiting.
 */
export const onServerTold = (give: (url: string) => void): (() => void) => {
  const told = shellGiven()?.editorServer;
  if (!(waitsForServer() && told)) {
    give(platform().serverUrl);
    return () => undefined;
  }
  const stop = told.subscribe((address) => {
    if (address !== null) {
      stop();
      give(socketOf(address));
    }
  });
  return stop;
};

/** The server's WebSocket once the page has one. */
export const serverUrlWhenTold = (): Promise<string> =>
  new Promise((resolve) => {
    onServerTold(resolve);
  });

/**
 * What the shell gave, without working out the server's address: for what asks only whether the
 * shell has a capability, which may run where the page has no address (a module's state).
 */
export const shellPlatform = (): Partial<ShellPlatform> =>
  current ??
  (globalThis as { ultrapaintPlatform?: Partial<ShellPlatform> })
    .ultrapaintPlatform ??
  {};

/** The WebSocket of a server at an http(s) address. */
const socketOf = (address: string) => {
  const url = new URL("/ws", address);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
};

/**
 * An address on the editor's server, for a request beside its WebSocket (`/api/…`): absolute,
 * since the app's own editor is not served by its server (ADR 0005).
 */
export const serverAddress = (path: string) => {
  const url = new URL(path, platform().serverUrl);
  url.protocol = url.protocol === "wss:" ? "https:" : "http:";
  return url.href;
};

/** For tests: the platform as a shell would set it, or the browser's again with `null`. */
export const setPlatform = (next: Platform | null) => {
  current = next;
};
