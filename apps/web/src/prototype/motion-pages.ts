/**
 * Which pages of a canvas move (ADR 0012): the Prototype place lists them, each with its tracks,
 * and plays one of them, the page the selection is in or the page the editor is on.
 */
import type { Animation } from "@ultrapaint/contracts/animation";
import type { DocumentState } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import { type Track, tracksOf } from "@ultrapaint/design-document/animation";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf } from "../state/frame-ref.ts";

/** A page that moves, and its tracks in the order they start. */
export interface MotionPage {
  readonly page: Page;
  readonly tracks: readonly Track[];
}

/** The pages of `canvas` that move, in the canvas's order. */
export const motionPagesOf = (
  pages: readonly Page[],
  docs: Readonly<Record<string, DocumentState>>,
  canvas: string | null
): MotionPage[] =>
  pages.flatMap((page) => {
    const root = page.canvas === canvas ? docs[page.id]?.root : null;
    const tracks = root ? tracksOf(root) : [];
    return tracks.length > 0 ? [{ page, tracks }] : [];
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

/** What an animation moves, in a few words: "Fade, move". */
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
 * The frame the place plays: the page the selection is in, or the page the editor is on.
 */
export const usePrototypeFrame = (): string | null => {
  const docs = useDocuments((d) => d.docs);
  return useEditor((s) => {
    const picked = s.selection?.frame;
    if (picked && drawnRootOf(docs, s.canvas, picked)?.type === "page") {
      return picked;
    }
    return s.activePage;
  });
};
