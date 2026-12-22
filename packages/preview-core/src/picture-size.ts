/**
 * The size a frame's picture comes out at (ADR 0010), and where an element's crop is cut from it.
 *
 * snapdom draws a picture no larger than a browser's canvas holds: a side of at most 32,767
 * pixels (16,384 in Safari), and 16,384 × 16,384 in all. A picture asked larger is drawn smaller,
 * by the factor that brings it inside every limit, and an element's crop is cut at the scale it
 * was drawn at, not the one asked.
 */

/** A size in CSS pixels, or in a picture's pixels. */
export interface Size {
  readonly height: number;
  readonly width: number;
}

/** A box in a frame's CSS pixels. */
export interface Box extends Size {
  readonly x: number;
  readonly y: number;
}

/** How large a canvas a browser draws: its longest side, and its pixels in all. */
export interface CanvasLimits {
  readonly area: number;
  readonly side: number;
}

/** Chrome's, and the desktop app's, which is Chrome; Firefox's too. */
export const CANVAS_LIMITS: CanvasLimits = {
  area: 16_384 * 16_384,
  side: 32_767,
};

/**
 * The scale a picture of `whole` asked at `scale` is drawn at: `scale` itself, or less when the
 * picture would not fit in a canvas, as snapdom draws it.
 */
export const drawnScale = (
  whole: Size,
  scale: number,
  limits: CanvasLimits = CANVAS_LIMITS
) => {
  const width = whole.width * scale;
  const height = whole.height * scale;
  const over = Math.max(
    width / limits.side,
    height / limits.side,
    Math.sqrt((width * height) / limits.area)
  );
  return over > 1 ? scale / over : scale;
};

/**
 * Image pixels to a CSS pixel in `drawn`, the picture of an element `origin` wide asked at
 * `scale`: `scale` itself, or what a picture drawn smaller than asked tells by its width.
 */
export const ratioOf = (
  origin: Pick<Size, "width">,
  drawn: Pick<Size, "width">,
  scale: number
): number =>
  drawn.width < Math.floor(origin.width * scale) - 1
    ? drawn.width / origin.width
    : scale;

/**
 * Where `node` is cut from `drawn`, the picture of the element at `origin` asked at `scale`, in
 * the picture's pixels: at the scale it was drawn at (`ratioOf`), and inside the picture. Null when nothing of `node` is in it.
 */
export const cropOf = (
  node: Box,
  origin: Box,
  drawn: Size,
  scale: number
): Box | null => {
  const ratio = ratioOf(origin, drawn, scale);
  const x = Math.max(0, Math.floor((node.x - origin.x) * ratio));
  const y = Math.max(0, Math.floor((node.y - origin.y) * ratio));
  const width = Math.min(drawn.width - x, Math.ceil(node.width * ratio));
  const height = Math.min(drawn.height - y, Math.ceil(node.height * ratio));
  return width > 0 && height > 0 ? { height, width, x, y } : null;
};
