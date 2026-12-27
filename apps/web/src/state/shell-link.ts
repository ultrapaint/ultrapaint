/**
 * What an app link asks of a page of the desktop app (`Platform.link`, ADR 0005): a project's
 * editor open already, to go to the link's place; the tab strip, to show Open over SSH filled with
 * the folder of a machine the app has no project on. Each says it did (`taken`), so that a reload
 * does not do it again. Nothing is asked in a browser, nor by an app from before the links.
 */
import type { LinkedRemote } from "@ultrapaint/contracts/shell-bridge";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { platform } from "../platform.ts";
import { useEditor } from "./editor.ts";
import { openAddress } from "./url.ts";

const NONE = {
  current: () => null,
  subscribe: () => () => undefined,
};

const taken = () => {
  platform()
    .link?.taken()
    // The shell gone meanwhile asks nothing more.
    .catch(() => undefined);
};

/** Takes the editor where an app link leads, once a canvas is open to go from. */
export const useLinkedPlace = () => {
  const source = platform().link?.place ?? NONE;
  const place = useSyncExternalStore(source.subscribe, source.current);
  const started = useEditor((s) => s.canvas !== null);
  useEffect(() => {
    if (place !== null && started) {
      openAddress(place);
      taken();
    }
  }, [place, started]);
};

/** Tells `show` of the folder an app link asked for on another machine. */
export const useLinkedRemote = (show: (remote: LinkedRemote) => void) => {
  const source = platform().link?.remote ?? NONE;
  // As text, which React compares by value: each read across the bridge is a fresh copy.
  const text = useSyncExternalStore(source.subscribe, () =>
    JSON.stringify(source.current())
  );
  const remote = useMemo(() => JSON.parse(text) as LinkedRemote | null, [text]);
  useEffect(() => {
    if (remote) {
      show(remote);
      taken();
    }
  }, [remote, show]);
};
