/**
 * The page going out of sight in the desktop app (ADR 0005), which lets the page of a project
 * nobody looks at go after a while: the views are kept with the project, and the app is told
 * whether the page holds something unsent, then again when that changes while it is hidden (a
 * message sent as the person left, an agent's question withdrawn). Nothing in a browser, which
 * keeps its page.
 */
import { platform } from "../platform.ts";
import { storeViews } from "../state/kept-views.ts";
import { followUnsent, holdsUnsent } from "../state/unsent.ts";

/** Follows the page going out of sight for the rest of the editor's life. */
export const followOutOfSight = () => {
  const tellApp = platform().projects?.holdsUnsent;
  if (!tellApp) {
    return () => undefined;
  }
  /** What the app was last told since the page went out of sight; null while it is seen. */
  let told: boolean | null = null;
  const tell = () => {
    const held = holdsUnsent();
    if (!document.hidden || held === told) {
      return;
    }
    told = held;
    // Not told, the app keeps the page: only memory is lost.
    tellApp(held).catch(() => undefined);
  };
  const seenOrNot = () => {
    if (document.hidden) {
      storeViews();
    } else {
      told = null;
    }
    tell();
  };
  document.addEventListener("visibilitychange", seenOrNot);
  const stopUnsent = followUnsent(tell);
  tell();
  return () => {
    document.removeEventListener("visibilitychange", seenOrNot);
    stopUnsent();
  };
};
