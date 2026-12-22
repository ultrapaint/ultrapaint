/**
 * A link made on the canvas (ADR 0012): from an element of a page to the page it leads to when it is
 * pressed in the presentation. It is dragged from the element's link handle onto a page's frame, or
 * made by the keyboard from the handle, the arrows going from page to page. Both write what the
 * Presentation tab's "Goes to" writes.
 *
 * Which page an arrow goes to is ui-sdk's to say. Its whole connect is not used: it joins elements
 * of the document, near their middles, and a page here is dropped on anywhere and may be off the
 * screen, where it has no element.
 */
import { nearestInDirection } from "@ui-sdk/core";
import type { Box } from "@ultrapaint/contracts/canvas-layout";
import { create } from "zustand";
import { linkNode, linkToPage } from "../lib/links.ts";
import { pageById } from "../lib/page-actions.ts";
import { canvasPoint, viewportSize, zoomToBoxes } from "../state/camera.ts";
import { type Selection, useEditor } from "../state/editor.ts";
import { frameRefOf, pageOfRef } from "../state/frame-ref.ts";
import { allFrames } from "../state/surface.ts";
import { type Press, takesElementPress } from "./frame-gesture.ts";
import { ARROWS } from "./frame-keys.ts";
import { followPointer } from "./pointer-gesture.ts";
import { nameOf, say } from "./say-box.ts";

/** The link being made. */
export interface LinkDraft {
  /** Where the pointer has its loose end, on the canvas; null while the keyboard makes it. */
  readonly at: { readonly x: number; readonly y: number } | null;
  /** The selection's colour, a component's its own. */
  readonly color: string;
  /** The element it is of. */
  readonly from: Selection;
  /** The page's frame it would lead to. */
  readonly to: string | null;
}

export const useLinking = create<{ draft: LinkDraft | null }>(() => ({
  draft: null,
}));

const draftNow = () => useLinking.getState().draft;
const setDraft = (draft: LinkDraft | null) => useLinking.setState({ draft });

/** Where the element the link is from is drawn on the canvas. */
export const linkedBox = ({ frame, nodeId }: Selection): Box | null => {
  const at = allFrames()[frame];
  const rect = useEditor.getState().rects[frame]?.[nodeId];
  return at && rect ? { ...rect, x: at.x + rect.x, y: at.y + rect.y } : null;
};

/** The frames a link of this element can be led to: every page's and view's but its own page's. */
const targets = (from: Selection) => {
  const own = pageOfRef(frameRefOf(from.frame));
  return Object.entries(allFrames()).flatMap(([id, box]) => {
    const page = pageOfRef(frameRefOf(id));
    return page === null || page === own ? [] : [{ box, id, page }];
  });
};

/** Writes the link, and says so. */
const link = async (from: Selection, frame: string) => {
  const page = pageOfRef(frameRefOf(frame));
  const led = page === null ? undefined : pageById(page);
  const name = nameOf(from.frame, from.nodeId);
  if (led && (await linkNode(from, linkToPage(led)))) {
    say(`${name} goes to ${nameOf(frame)}.`);
  }
};

/** Ends the link being made, and writes it when it leads to a page. */
const commit = () => {
  const draft = draftNow();
  setDraft(null);
  if (draft?.to) {
    link(draft.from, draft.to);
  }
};

/** Begins a link of an element by a press on its link handle. */
export const beginLink = (e: Press, from: Selection, color: string) => {
  if (!takesElementPress(e)) {
    return;
  }
  cancelLink();
  followPointer(e, {
    cancel: () => setDraft(null),
    move: (ev) => {
      const at = canvasPoint(ev.clientX, ev.clientY);
      // The last drawn is the one on top.
      const over = targets(from).findLast(
        ({ box }) =>
          at.x >= box.x &&
          at.x <= box.x + box.width &&
          at.y >= box.y &&
          at.y <= box.y + box.height
      );
      setDraft({ at, color, from, to: over?.id ?? null });
    },
    up: commit,
  });
};

/** Begins a link of an element by the keyboard, from its link handle. */
export const startLink = (from: Selection, color: string) => {
  setDraft({ at: null, color, from, to: null });
  say(
    `Linking ${nameOf(from.frame, from.nodeId)}. The arrow keys choose a page, Enter links, Escape cancels.`
  );
};

/** Gives up a link being made by the keyboard: by Escape, or its handle lost the focus or is gone. */
export const cancelLink = () => {
  const draft = draftNow();
  if (draft && !draft.at) {
    setDraft(null);
    say(`${nameOf(draft.from.frame, draft.from.nodeId)} not linked.`);
  }
};

const rectOf = ({ height, width, x, y }: Box) =>
  new DOMRect(x, y, width, height);

/** Goes to the nearest page the arrow's way, from the page chosen or, before one is, the element. */
const choose = ({ color, from, to }: LinkDraft, key: string) => {
  const way = ARROWS[key];
  const start = linkedBox(from);
  const now = to === null ? start : allFrames()[to];
  if (!(way && start && now)) {
    return;
  }
  const others = targets(from).filter(({ id }) => id !== to);
  const next = nearestInDirection(
    rectOf(now),
    others.map((other) => ({ key: other.id, rect: rectOf(other.box) })),
    [way.x, way.y]
  );
  const box = next === undefined ? undefined : allFrames()[next];
  if (next !== undefined && box) {
    setDraft({ at: null, color, from, to: next });
    say(`To ${nameOf(next)}.`);
    showTarget(start, box);
  }
};

/** Brings the page chosen into view with the element, unless its middle is seen, no panel over it. */
const showTarget = (start: Box, box: Box) => {
  const { view } = useEditor.getState();
  const seen = viewportSize();
  const x = (box.x + box.width / 2) * view.zoom + view.x;
  const y = (box.y + box.height / 2) * view.zoom + view.y;
  if (x < seen.x || x > seen.x + seen.width || y < 0 || y > seen.height) {
    zoomToBoxes([start, box]);
  }
};

/**
 * A key pressed on the link handle while a link is made from it by the keyboard: an arrow chooses a
 * page, Enter links to it, Escape cancels. Whether it was the link's.
 */
export const linkKey = (e: Pick<KeyboardEvent, "key" | "repeat">): boolean => {
  const draft = draftNow();
  if (!draft || draft.at) {
    return false;
  }
  if (e.key in ARROWS) {
    choose(draft, e.key);
    return true;
  }
  if (e.key === "Enter") {
    // Held from the press that began it, or before a page is chosen, it waits for one.
    if (draft.to && !e.repeat) {
      commit();
    }
    return true;
  }
  if (e.key === "Escape") {
    cancelLink();
    return true;
  }
  return false;
};
