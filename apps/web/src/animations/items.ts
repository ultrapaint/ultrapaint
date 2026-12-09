/**
 * What the Animations place lists (ADR 0012): each animation of a canvas, an item with a Stage
 * and a timeline. For now each page that moves, as its entrance. Its timing is the animation's run
 * (design-document's `animation-run`). On the page canvas the place plays the page the selection
 * is in, or the page the editor is on.
 */
import type { Animation } from "@ultrapaint/contracts/animation";
import type { DocumentState } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import type { Track } from "@ultrapaint/design-document/animation";
import {
  type AnimationRef,
  animationKey,
  entranceOf,
  type Run,
  runOf,
} from "@ultrapaint/design-document/animation-run";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf } from "../state/frame-ref.ts";

/** An animation of the canvas, as the place lists it. */
export interface AnimationItem {
  readonly animation: AnimationRef;
  /** What the URL and the Stage name it by (`animationKey`). */
  readonly key: string;
  /** The page it plays on. */
  readonly page: Page;
  readonly run: Run;
  /** Its tracks, in the order they start. */
  readonly tracks: readonly Track[];
}

/** The animations of `canvas`, in the canvas's order: each page that moves, as its entrance. */
export const animationItemsOf = (
  pages: readonly Page[],
  docs: Readonly<Record<string, DocumentState>>,
  canvas: string | null
): AnimationItem[] =>
  pages.flatMap((page) => {
    if (page.canvas !== canvas) {
      return [];
    }
    const animation = entranceOf(page.id);
    const run = runOf(animation, (id) => docs[id]?.root);
    return run
      ? [
          {
            animation,
            key: animationKey(animation),
            page,
            run,
            tracks: run.segments.flatMap((s) => s.tracks),
          },
        ]
      : [];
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
