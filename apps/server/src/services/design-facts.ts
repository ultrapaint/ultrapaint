/**
 * What an agent building a page is told of its design besides the tree: the widths and themes it
 * is drawn in, where its elements lead, and where a note is pinned. The Implement task and the
 * page's brief say them alike (ADR 0017).
 */
import { frameThemeOf } from "@ultrapaint/contracts/canvas-layout";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { type FrameLayout, presetSize } from "@ultrapaint/contracts/pages";
import { linksOfNode } from "@ultrapaint/design-document/text-runs";
import { nodeLabel, walk } from "@ultrapaint/design-document/tree";
import type { Note } from "./implementation.ts";

/**
 * The widths a page is drawn at: its frame's, then its views'. A page the canvas has no frame
 * for yet is drawn at the desktop size, as its picture is.
 */
export const widthsOf = (frame: FrameLayout | undefined) =>
  frame
    ? [frame.width, ...(frame.views ?? []).map((v) => v.width)]
    : [presetSize.desktop.width];

/**
 * The themes a page and its views are drawn in (ADR 0011), each once, the page's first: a frame
 * that names none is in the design system's default, the first of `themes`.
 */
export const themesDrawnOf = (
  frame: FrameLayout | undefined,
  canvas: string | undefined,
  themes: readonly string[]
): string[] => [
  ...new Set(
    [null, ...(frame?.views ?? []).map((v) => v.id)].flatMap((view) => {
      const drawnIn = frameThemeOf(frame, view, canvas, themes);
      // A canvas's theme the design system lacks is drawn in its default too.
      const theme =
        drawnIn !== undefined && themes.includes(drawnIn) ? drawnIn : themes[0];
      return theme === undefined ? [] : [theme];
    })
  ),
];

/** The nodes of a page that lead somewhere in the presentation, and where. */
export const linksOf = (root: DesignNode | null | undefined) =>
  root
    ? [...walk(root)].flatMap((node) =>
        linksOfNode(node).map(
          (link) => `${nodeLabel(node)} (${node.id}) → ${link}`
        )
      )
    : [];

/** Where a note or a comment is pinned, as a task's list starts its line: `on Hello (heading): `. */
export const pinnedOn = (n: Note) => {
  if (!n.element) {
    return n.nodeId ? `on ${n.nodeId}: ` : "";
  }
  return n.nodeId ? `on ${n.element} (${n.nodeId}): ` : `on ${n.element}: `;
};
