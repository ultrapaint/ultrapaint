/**
 * The keys a click on the canvas is held with (ADR 0184): ⌘ on a Mac and Ctrl elsewhere add the
 * element to the chat or take it out (the chat key); Alt everywhere, and Ctrl on a Mac, go
 * straight to the innermost node (ADR 0114). Whether the chat key is held is watched while a
 * canvas is on screen, so the element under the pointer can show what a click does to it.
 */
import { useEffect } from "react";
import { create } from "zustand";
import { isMac, isTyping } from "../lib/keys.ts";

interface HeldKeys {
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/** Whether a click goes straight to the innermost node under it: Alt, or Ctrl on a Mac. */
export const deep = (e: HeldKeys, mac = isMac) =>
  e.altKey || (mac && e.ctrlKey);

/** Whether a click adds what it is on to the chat, or takes it out: ⌘ on a Mac, Ctrl elsewhere. */
export const addsToChat = (e: Omit<HeldKeys, "altKey">, mac = isMac) =>
  mac ? e.metaKey : e.ctrlKey;

/** The chat key as the platform writes it, for a tooltip: `⌘`, or `Ctrl`. */
export const chatKeyLabel = (mac = isMac) => (mac ? "⌘" : "Ctrl");

export const useChatKey = create<{ held: boolean }>(() => ({ held: false }));

const setHeld = (held: boolean) => {
  if (useChatKey.getState().held !== held) {
    useChatKey.setState({ held });
  }
};

/**
 * Whether the chat key is held, while a canvas is on screen: set as it is pressed, unless a field
 * or a text edited on the canvas takes the keys, and cleared as it is let go or the window loses
 * focus. Every key pressed or let go says whether it is still down.
 */
export const useWatchChatKey = () => {
  useEffect(() => {
    const down = (e: KeyboardEvent) => setHeld(!isTyping(e) && addsToChat(e));
    const up = (e: KeyboardEvent) => setHeld(!isTyping(e) && addsToChat(e));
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
