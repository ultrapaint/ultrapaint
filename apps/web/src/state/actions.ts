/**
 * Whether the tools' row is the Actions bar now (⌘K, the Actions button), what its field holds
 * as it opens, and the commands the person ran from it last, which it lists first. The recent ones are the person's, kept in the
 * browser as the theme is.
 */
import { create } from "zustand";

const KEY = "ultrapaint:recent-actions";

/** How many recent commands the bar lists before anything is typed. */
export const RECENT_LIMIT = 4;

const saved = (): readonly string[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    // Something else wrote the key: the bar starts with no recent commands.
    return [];
  }
};

interface ActionsStore {
  open: boolean;
  /** Command ids, the last one run first. */
  recent: readonly string[];
  /** What the field holds as the bar opens: an ask given back, else nothing. */
  text: string;
}

export const useActions = create<ActionsStore>(() => ({
  open: false,
  recent: saved(),
  text: "",
}));

/** ⌘K, the Actions button and the title bar's search. */
export const openActions = () => useActions.setState({ open: true, text: "" });

/**
 * Opens the bar holding `text`: an ask no chat could be started for, given back for the person to
 * send again.
 */
export const reopenActions = (text: string) =>
  useActions.setState({ open: true, text });

export const closeActions = () => useActions.setState({ open: false });

/** Puts a command run from the bar first among the recent ones. */
export const rememberAction = (id: string) => {
  const recent = [
    id,
    ...useActions.getState().recent.filter((r) => r !== id),
  ].slice(0, RECENT_LIMIT * 2);
  try {
    localStorage.setItem(KEY, JSON.stringify(recent));
  } catch {
    // Storage refused (a private window): they are remembered until the editor reloads.
  }
  useActions.setState({ recent });
};
