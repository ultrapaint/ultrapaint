/**
 * What the Animations place lists (ADR 0012): each animation of a canvas, an item with a Stage
 * and a timeline: its saved animations, each a start page and the presses that follow, then each
 * page's entrance, each press on it that moves something, and its exit. Its timing is the
 * animation's run (design-document's `animation-run`). On the page canvas the place plays the
 * page the selection is in, or the page the editor is on.
 */
import type { Animation } from "@ultrapaint/contracts/animation";
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";
import type { Page, SavedAnimation } from "@ultrapaint/contracts/pages";
import type { Track } from "@ultrapaint/design-document/animation";
import {
  type AnimationRef,
  animationKey,
  animationsOfPage,
  pageSegmentsOf,
  pathOf,
  type Run,
  type RunLinks,
  runOf,
  savedOf,
} from "@ultrapaint/design-document/animation-run";
import { findNode, nodeLabel } from "@ultrapaint/design-document/tree";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf } from "../state/frame-ref.ts";

/** An animation of the canvas, as the place lists it. */
export interface AnimationItem {
  readonly animation: AnimationRef;
  /** What the URL and the Stage name it by (`animationKey`). */
  readonly key: string;
  /** What it is on its page: "Entrance", "Press Buy", "Exit". */
  readonly label: string;
  /** The page it plays on. */
  readonly page: Page;
  readonly run: Run;
  /** Its tracks, in the order they start. */
  readonly tracks: readonly Track[];
}

/**
 * What an animation is on its page, `root`: its entrance, a press of an element said by its name,
 * or its exit.
 */
export const animationLabel = (
  animation: AnimationRef,
  root: DesignNode | null | undefined
): string => {
  switch (animation.kind) {
    case "entrance":
      return "Entrance";
    case "exit":
      return "Exit";
    case "saved":
      return "Animation";
    default: {
      const pressed = root ? findNode(root, animation.node) : undefined;
      return `Press ${pressed ? nodeLabel(pressed) : "a removed element"}`;
    }
  }
};

/**
 * The animations of `canvas`, in the canvas's order: each page's entrance, its presses and its
 * exit, each that moves something.
 */
export const animationItemsOf = (
  pages: readonly Page[],
  docs: Readonly<Record<string, DocumentState>>,
  canvas: string | null
): AnimationItem[] =>
  pages.flatMap((page) => {
    const root = docs[page.id]?.root;
    if (page.canvas !== canvas || !root) {
      return [];
    }
    return animationsOfPage(page.id, root).flatMap((animation) => {
      const run = runOf(animation, (id) => docs[id]?.root);
      return run
        ? [
            {
              animation,
              key: animationKey(animation),
              label: animationLabel(animation, root),
              page,
              run,
              tracks: pageSegmentsOf(run).flatMap((s) => s.tracks),
            },
          ]
        : [];
    });
  });

/** A press of a saved animation, as the place lists it. */
export interface SavedPressItem {
  /** Its place in the saved animation's presses. */
  readonly index: number;
  /** "Press Buy". */
  readonly label: string;
  readonly node: string;
  /** The page it is pressed on; null for a press the animation no longer reaches. */
  readonly page: Page | null;
}

/** A saved animation, as the place lists it. */
export interface SavedItem {
  readonly animation: SavedAnimation;
  /** What the URL and the Stage name it by (`animationKey`). */
  readonly key: string;
  /**
   * The page its last press leaves it on, where the next press is added; null when a press leads
   * out of the canvas's pages (back, another site) or its start is gone.
   */
  readonly last: Page | null;
  readonly presses: readonly SavedPressItem[];
  /** The page it starts on; null when it is gone. */
  readonly start: Page | null;
}

/**
 * The saved animations of the canvas whose pages are `pages`, each press on the page the presses
 * before it led to, read as `docs` holds the pages.
 */
export const savedItemsOf = (
  animations: readonly SavedAnimation[],
  pages: readonly Page[],
  docs: Readonly<Record<string, DocumentState>>,
  links: RunLinks
): SavedItem[] =>
  animations.map((animation) => {
    const pageOf = (id: string | null) =>
      pages.find((p) => p.id === id) ?? null;
    const rootOf = (id: string) => docs[id]?.root;
    const path = links.saved(animation.id);
    const start = pageOf(path?.start ?? null);
    const steps = path ? pathOf(path, rootOf, links) : [];
    let last: Page | null = start;
    for (const step of steps) {
      const root = rootOf(step.page);
      const leads = root ? findNode(root, step.node)?.link : undefined;
      if (step.to !== null) {
        last = pageOf(step.to);
      } else if (leads) {
        // Back, or another site: the animation ends there.
        last = null;
      }
    }
    return {
      animation,
      key: animationKey(savedOf(animation.id)),
      last,
      presses: animation.presses.map((press, index) => {
        const step = steps[index];
        // One not reached is named from whichever page has its element.
        const root = step
          ? rootOf(step.page)
          : pages
              .map((p) => rootOf(p.id))
              .find((r) => r && findNode(r, press.node));
        return {
          index,
          label: animationLabel(
            { kind: "press", node: press.node, page: step?.page ?? "" },
            root
          ),
          node: press.node,
          page: step ? pageOf(step.page) : null,
        };
      }),
      start,
    };
  });

/** The word each moved field is said with, in the order they are said. */
const MOTION_WORDS: readonly (readonly [string, readonly string[]])[] = [
  ["fade", ["opacity"]],
  ["move", ["x", "y", "at"]],
  ["scale", ["scale", "scaleX", "scaleY"]],
  ["rotate", ["rotate", "rotateX", "rotateY"]],
  ["resize", ["width", "height"]],
  ["round", ["radius"]],
  ["colour", ["fill", "color", "borderColor"]],
  ["count", ["count"]],
  ["retype", ["text"]],
];

/** What a track moves, in a few words: "Fade, move". */
export const whatMoves = (animation: Animation): string => {
  const fields = new Set<string>();
  for (const pose of [animation.from, animation.to, ...(animation.via ?? [])]) {
    for (const key of Object.keys(pose ?? {})) {
      fields.add(key);
    }
  }
  const words = MOTION_WORDS.filter(([, moved]) =>
    moved.some((f) => fields.has(f))
  ).map(([word]) => word);
  const said = words.length > 0 ? words.join(", ") : "nothing yet";
  return said.charAt(0).toUpperCase() + said.slice(1);
};

/** The page a frame draws, its own frame's or a view's; null for a board or a node's frame. */
export const pageOfFrame = (frame: string | null): string | null => {
  if (frame === null) {
    return null;
  }
  const ref = frameRefOf(frame);
  return ref.kind === "page" || ref.kind === "view" ? ref.page : null;
};

/**
 * The frame the place plays on the page canvas: the page the selection is in, or the page the
 * editor is on.
 */
export const useAnimationsFrame = (): string | null => {
  const docs = useDocuments((d) => d.docs);
  return useEditor((s) => {
    const picked = s.selection?.frame;
    if (picked && drawnRootOf(docs, s.canvas, picked)?.type === "page") {
      return picked;
    }
    return s.activePage;
  });
};
