/**
 * A canvas's saved animations (ADR 0012): each a start page and the presses that follow, played
 * across the pages the presses lead to. They live in the canvas's layout (`canvas.json`), written
 * whole through `canvas.setAnimations`, one undo step each; the editor shows a write at once and
 * follows the layout the server pushes after it, an undo's as any.
 *
 * A saved animation names its start page by its path in the canvas, as a link names a page; a run
 * reads pages by id, so `runLinksOf` turns one into the other and says where each link leads.
 */
import type {
  Page,
  SavedAnimation,
  SavedPress,
} from "@ultrapaint/contracts/pages";
import type { RunLinks } from "@ultrapaint/design-document/animation-run";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import { pageOfLink } from "@ultrapaint/shared/link";
import { useMemo } from "react";
import { api } from "./connection.ts";
import { pagesOfCanvas, useEditor } from "./editor.ts";
import { reportError, useProject } from "./project.ts";
import { ensureEditable } from "./setup.ts";

const NONE: readonly SavedAnimation[] = [];

/** The saved animations of the canvas open. */
export const useSavedAnimations = (): readonly SavedAnimation[] =>
  useEditor((s) => s.layout.animations ?? NONE);

/**
 * What a run of the canvas `pages` (all of one canvas) reads besides its trees: each saved
 * animation with its start as a page id, and the page of the canvas each link leads to.
 */
export const runLinksOf = (
  pages: readonly Page[],
  animations: readonly SavedAnimation[]
): RunLinks => ({
  pageOfLink: (_page, link) => pageOfLink(pages, link)?.id ?? null,
  saved: (id) => {
    const saved = animations.find((a) => a.id === id);
    const start = saved && pages.find((p) => p.path === saved.start);
    return saved && start ? { presses: saved.presses, start: start.id } : null;
  },
});

/** The pages of the canvas open. */
export const useCanvasPages = (): readonly Page[] => {
  const canvas = useEditor((s) => s.canvas);
  const pages = useProject((s) => s.pages);
  return useMemo(
    () => (canvas === null ? [] : pages.filter((p) => p.canvas === canvas)),
    [pages, canvas]
  );
};

/** `runLinksOf` the canvas open, the same while its pages and saved animations are. */
export const useRunLinks = (): RunLinks => {
  const pages = useCanvasPages();
  const animations = useSavedAnimations();
  return useMemo(() => runLinksOf(pages, animations), [pages, animations]);
};

/** `useRunLinks` read once, outside a component. */
export const runLinksNow = (): RunLinks => {
  const { canvas, layout } = useEditor.getState();
  return runLinksOf(pagesOfCanvas(canvas), layout.animations ?? NONE);
};

/**
 * Writes the canvas's saved animations as `animations`, one undo step named `label`: shown at
 * once, saved on the server. False when nothing is written (a snapshot is open, no canvas).
 */
const write = (
  label: string,
  change: (now: readonly SavedAnimation[]) => readonly SavedAnimation[]
): boolean => {
  const { canvas, layout } = useEditor.getState();
  if (canvas === null || !ensureEditable()) {
    return false;
  }
  const animations = change(layout.animations ?? NONE);
  useEditor.setState({
    layout: {
      ...layout,
      animations: animations.length > 0 ? animations : undefined,
    },
  });
  api()
    .request("canvas.setAnimations", { animations, canvas, label })
    .catch(reportError);
  return true;
};

/** One saved animation changed by `change`, the others as they are. */
const writeOne = (
  id: string,
  label: string,
  change: (animation: SavedAnimation) => SavedAnimation
) => write(label, (now) => now.map((a) => (a.id === id ? change(a) : a)));

/** A name for a new animation that starts on `page`, none of the canvas's: "Cart animation 2". */
export const newAnimationName = (
  page: Page,
  animations: readonly SavedAnimation[]
) => {
  const base = `${page.name} animation`;
  const taken = new Set(animations.map((a) => a.name));
  let name = base;
  for (let n = 2; taken.has(name); n += 1) {
    name = `${base} ${n}`;
  }
  return name;
};

/** A new saved animation that starts on `page`, with no presses yet; its id, or null. */
export const createSavedAnimation = (page: Page): string | null => {
  let id: string | null = null;
  const written = write("New animation", (now) => {
    id = makeIdGenerator(now.map((a) => a.id))("a");
    return [
      ...now,
      {
        id,
        name: newAnimationName(page, now),
        presses: [],
        start: page.path,
      },
    ];
  });
  return written ? id : null;
};

export const renameSavedAnimation = (id: string, name: string) =>
  writeOne(id, "Rename animation", (a) => ({ ...a, name }));

export const deleteSavedAnimation = (id: string) =>
  write("Delete animation", (now) => now.filter((a) => a.id !== id));

/** A press of `node` `after` ms after the part before, written without `after` when it is 0. */
const pressOf = (node: string, after: number): SavedPress =>
  after > 0 ? { after, node } : { node };

/** A press of the element `node` after the animation's last, `after` ms after the part before. */
export const addSavedPress = (id: string, node: string, after = 0) =>
  writeOne(id, "Add press", (a) => ({
    ...a,
    presses: [...a.presses, pressOf(node, after)],
  }));

/** Takes the press at `index` out; a press after it whose element is not where it now is plays nothing. */
export const removeSavedPress = (id: string, index: number) =>
  writeOne(id, "Remove press", (a) => ({
    ...a,
    presses: a.presses.filter((_, i) => i !== index),
  }));

/** How long after the part before it the press at `index` happens, in ms. */
export const setSavedPressAfter = (id: string, index: number, after: number) =>
  writeOne(id, "Change press time", (a) => ({
    ...a,
    presses: a.presses.map((p, i) =>
      i === index ? pressOf(p.node, after) : p
    ),
  }));
