/**
 * The folders each system gives a program for what is the person's: its configuration and its
 * state. It imports nothing, so that the server's entry, which runs before any code is kept
 * compiled (`apps/server/src/entry.ts`), can ask it.
 */

/** What tells the per-user folders apart on each system. */
export interface Machine {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  readonly platform: string;
}

/**
 * The system's per-user configuration folder: `%APPDATA%` on Windows, `~/Library/Application
 * Support` on macOS, `$XDG_CONFIG_HOME` or `~/.config` elsewhere.
 */
export const configFolder = ({ env, home, platform }: Machine) => {
  if (platform === "win32") {
    return env.APPDATA || `${home}/AppData/Roaming`;
  }
  if (platform === "darwin") {
    return `${home}/Library/Application Support`;
  }
  return env.XDG_CONFIG_HOME || `${home}/.config`;
};

/**
 * The system's per-user state folder: `%LOCALAPPDATA%` on Windows, `~/Library/Application Support`
 * on macOS, `$XDG_STATE_HOME` or `~/.local/state` elsewhere. Not the caches, which a confined
 * agent writes (ADR 0002).
 */
export const systemStateFolder = ({ env, home, platform }: Machine) => {
  if (platform === "win32") {
    return env.LOCALAPPDATA || `${home}/AppData/Local`;
  }
  if (platform === "darwin") {
    return `${home}/Library/Application Support`;
  }
  return env.XDG_STATE_HOME || `${home}/.local/state`;
};
