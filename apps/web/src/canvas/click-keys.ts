/**
 * The keys a click on the canvas is held with (ADR 0190): S held adds the element to the chat or
 * takes it out (the chat key), on every platform; Alt everywhere, and ⌘ on a Mac or Ctrl
 * elsewhere, go straight to the innermost node (ADR 0114). A Mac's Ctrl-click is its menu. Whether
 * S is held is watched while a canvas is on screen: a click carries no letter key, and the element
 * under the pointer shows what a click does to it.
 */
import { useEffect } from "react";
import { create } from "zustand";
import { isMac, isTyping } from "../lib/keys.ts";

interface HeldKeys {
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/** Whether a click goes straight to the innermost node under it: Alt, or ⌘ on a Mac and Ctrl elsewhere. */
export const deep = (e: HeldKeys, mac = isMac) =>
  e.altKey || (mac ? e.metaKey : e.ctrlKey);

/** The chat key as a tooltip writes it: S, a letter no command takes. */
export const CHAT_KEY_LABEL = "S";

export const useChatKey = create<{ held: boolean }>(() => ({ held: false }));

/** Whether a click now adds what it is on to the chat, or takes it out: S held. */
export const addsToChat = () => useChatKey.getState().held;

const setHeld = (held: boolean) => {
  if (useChatKey.getState().held !== held) {
    useChatKey.setState({ held });
  }
};

/** The chat key, pressed alone: S with no ⌘, Ctrl or Alt, wherever the layout puts the letter. */
const isChatKey = (e: KeyboardEvent) =>
  e.code === "KeyS" && !(e.metaKey || e.ctrlKey || e.altKey);

/**
 * Whether the chat key is held, while a canvas is on screen: set as S is pressed, unless a field
 * or a text edited on the canvas takes the keys, and cleared as it is let go or the window loses
 * focus.
 */
export const useWatchChatKey = () => {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isChatKey(e) && !isTyping(e)) {
        setHeld(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "KeyS") {
        setHeld(false);
      }
    };
    // A key released while the window is in the background never reaches keyup.
    const blur = () => setHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      setHeld(false);
    };
  }, []);
};
