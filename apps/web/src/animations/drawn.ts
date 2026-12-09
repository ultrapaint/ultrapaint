/**
 * What the Animations place's players read off a frame and write on it (ADR 0012): the elements a
 * frame draws, the colours and lengths they are drawn with, and the inline styles a player writes
 * on them, each put back as it was once the player stops.
 */

import type { Rgba } from "@ultrapaint/design-document/animation-pose";
import { elementsOf } from "@ultrapaint/preview-core/dom";

/** The shadow root a frame draws its page in. */
export const frameRoot = (frameId: string): ShadowRoot | null =>
  document.querySelector<HTMLElement>(
    `[data-ed-frame-host="${CSS.escape(frameId)}"]`
  )?.shadowRoot ?? null;

/** The element a node is drawn as in a frame, the first when it is drawn as several. */
export const elementOf = (root: ParentNode, id: string): HTMLElement | null => {
  const [first] = elementsOf(id, root);
  return first instanceof HTMLElement ? first : null;
};

let paint: CanvasRenderingContext2D | null | undefined;

/** A CSS colour as its sRGB channels, read off one painted pixel: any notation the page uses. */
export const channelsOf = (color: string): Rgba | undefined => {
  if (paint === undefined) {
    paint =
      document
        .createElement("canvas")
        .getContext("2d", { willReadFrequently: true }) ?? null;
  }
  if (!(paint && color) || color === "transparent") {
    return color === "transparent" ? [0, 0, 0, 0] : undefined;
  }
  paint.clearRect(0, 0, 1, 1);
  paint.fillStyle = "#000";
  paint.fillStyle = color;
  paint.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = paint.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
};

/** A CSS length in pixels, a percentage of `basis`. */
export const lengthOf = (length: string, basis: number) =>
  length.endsWith("%")
    ? (Number.parseFloat(length) / 100) * basis
    : Number.parseFloat(length) || 0;

/** One inline property the player writes: what it was before, and what the player last wrote. */
interface Written {
  last: string;
  original: string;
}

/**
 * An element's inline styles and words as the player writes them, each put back as it was unless
 * the canvas wrote it since (an edit while the page played), which then stays.
 */
export const keeper = (el: HTMLElement) => {
  const styles = new Map<string, Written>();
  const words = new Map<Text, Written>();
  /** What the draw under way wrote. */
  const touched = new Set<string | Text>();
  const putBackStyle = (property: string, w: Written) => {
    if (el.style.getPropertyValue(property) === w.last) {
      if (w.original === "") {
        el.style.removeProperty(property);
      } else {
        el.style.setProperty(property, w.original);
      }
    }
  };
  const putBackWords = (node: Text, w: Written) => {
    if (node.data === w.last) {
      node.data = w.original;
    }
  };
  return {
    restore: () => {
      for (const [property, w] of styles) {
        putBackStyle(property, w);
      }
      for (const [node, w] of words) {
        putBackWords(node, w);
      }
    },
    /** Puts back what an earlier draw wrote and the one just made did not. */
    settle: () => {
      for (const [property, w] of styles) {
        if (!touched.has(property)) {
          putBackStyle(property, w);
          styles.delete(property);
        }
      }
      for (const [node, w] of words) {
        if (!touched.has(node)) {
          putBackWords(node, w);
          words.delete(node);
        }
      }
      touched.clear();
    },
    style: (property: string, value: string) => {
      touched.add(property);
      const now = el.style.getPropertyValue(property);
      const kept = styles.get(property);
      if (!kept) {
        styles.set(property, { last: now, original: now });
      } else if (now !== kept.last) {
        kept.original = now;
      }
      el.style.setProperty(property, value);
      const w = styles.get(property);
      if (w) {
        w.last = el.style.getPropertyValue(property);
      }
    },
    text: (node: Text, value: string) => {
      touched.add(node);
      const kept = words.get(node);
      if (!kept) {
        words.set(node, { last: node.data, original: node.data });
      } else if (node.data !== kept.last) {
        kept.original = node.data;
      }
      node.data = value;
      const w = words.get(node);
      if (w) {
        w.last = node.data;
      }
    },
  };
};

/** An element's inline styles and words as a player writes them. */
export type Keeper = ReturnType<typeof keeper>;
