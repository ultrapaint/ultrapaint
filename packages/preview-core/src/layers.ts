/**
 * The layers a picture shows (ADR 0008): the box of every drawn node, in the picture's own pixels
 * and as far as it is seen there, from the back of the page to its front. Read off the frame just
 * after its picture was taken, so a point of the picture says what is drawn there with no editor
 * open and nothing drawn again.
 *
 * A layer is what the frame draws a node's mark on, as pointing at it reads: a popup drawn over
 * the page is its instance's too, inside the frame, and cut off where the frame cuts it off.
 */

import type {
  LayerBox,
  PictureLayers,
} from "@ultrapaint/contracts/screenshots";
import { isPopupChrome } from "./dom.ts";
import type { Box } from "./picture-size.ts";
import { NODE_ATTRIBUTE } from "./preview.ts";

/** A rectangle on the screen by its edges. */
interface Edges {
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

/** How the picture was taken of the element it is of. */
interface Taken {
  /** The part of it the picture is, in its pixels: all of it, or a node's crop. */
  readonly crop: Box;
  /** Image pixels to a CSS pixel. */
  readonly ratio: number;
  /** Screen pixels to a CSS pixel: the canvas's zoom. */
  readonly zoom: number;
}

/**
 * Where an element is painted: at each stacking context around it, its level there, whether it is
 * painted with the positioned elements, over the rest of its level, and its place in the document.
 */
type PaintKey = readonly (readonly [
  level: number,
  positioned: number,
  place: number,
])[];

/** What an element is drawn in, as its ancestors leave it. */
interface Around {
  /** What cuts off an absolutely positioned element: its containing block's clip. */
  readonly absoluteClip: Edges;
  readonly clip: Edges;
  /** The stacking context around it. */
  readonly context: PaintKey;
  readonly fixedClip: Edges;
  /** Whether it is laid out by a flex or a grid container, where any item takes a `z-index`. */
  readonly inFlexOrGrid: boolean;
  /** What an element that is not positioned is painted in: the nearest positioned one, or `context`. */
  readonly layer: PaintKey;
  /** Nodes drawn with no box of their own (`display: contents`): what they hold is theirs. */
  readonly owed: readonly string[];
}

const overlap = (a: Edges, b: Edges): Edges => ({
  bottom: Math.min(a.bottom, b.bottom),
  left: Math.max(a.left, b.left),
  right: Math.min(a.right, b.right),
  top: Math.max(a.top, b.top),
});

const isSet = (value: string | undefined, none = "none") =>
  value !== undefined && value !== "" && value !== none;

const CONTAINS_PAINT = /\b(?:content|paint|strict)\b/;
const CONTAINS_LAYOUT = /\b(?:content|layout|paint|strict)\b/;
const FLEX_OR_GRID = /flex|grid/;
const WILL_HOLD_FIXED = /transform|filter|perspective/;
const WILL_FADE = /opacity/;

/** Whether fixed and absolute elements inside it are placed and cut off by it. */
const holdsFixed = (style: CSSStyleDeclaration) =>
  isSet(style.transform) ||
  isSet(style.translate) ||
  isSet(style.scale) ||
  isSet(style.rotate) ||
  isSet(style.perspective) ||
  isSet(style.filter) ||
  isSet(style.backdropFilter) ||
  CONTAINS_LAYOUT.test(style.contain) ||
  WILL_HOLD_FIXED.test(style.willChange);

const isPositioned = (style: CSSStyleDeclaration) =>
  isSet(style.position, "static");

/** Whether what is inside it is painted together, nothing outside it coming in between. */
const isContext = (style: CSSStyleDeclaration, takesLevel: boolean) =>
  style.position === "fixed" ||
  style.position === "sticky" ||
  (takesLevel && isSet(style.zIndex, "auto")) ||
  (style.opacity !== "" && Number(style.opacity) < 1) ||
  holdsFixed(style) ||
  isSet(style.clipPath) ||
  isSet(style.maskImage) ||
  isSet(style.mixBlendMode, "normal") ||
  style.isolation === "isolate" ||
  WILL_FADE.test(style.willChange);

/** What an element cuts off of what is inside it: past its padding box, on the axes it clips. */
const clipOf = (
  el: Element,
  style: CSSStyleDeclaration,
  rect: Edges,
  zoom: number,
  clip: Edges
): Edges => {
  const all = CONTAINS_PAINT.test(style.contain);
  const x = all || isSet(style.overflowX, "visible");
  const y = all || isSet(style.overflowY, "visible");
  if (!(x || y)) {
    return clip;
  }
  const inset = (width: string) => (Number.parseFloat(width) || 0) * zoom;
  // An inline box clips nothing, whatever it says.
  if (style.display === "inline" && !(el instanceof SVGElement)) {
    return clip;
  }
  return overlap(clip, {
    bottom: y
      ? rect.bottom - inset(style.borderBottomWidth)
      : Number.POSITIVE_INFINITY,
    left: x
      ? rect.left + inset(style.borderLeftWidth)
      : Number.NEGATIVE_INFINITY,
    right: x
      ? rect.right - inset(style.borderRightWidth)
      : Number.POSITIVE_INFINITY,
    top: y ? rect.top + inset(style.borderTopWidth) : Number.NEGATIVE_INFINITY,
  });
};

/** Where an element is painted, the `place`th of the document, and what that makes it. */
const paintedIn = (
  style: CSSStyleDeclaration,
  around: Around,
  place: number
) => {
  const positioned = isPositioned(style);
  const takesLevel = positioned || around.inFlexOrGrid;
  const context = isContext(style, takesLevel);
  const level = takesLevel ? Number.parseInt(style.zIndex, 10) || 0 : 0;
  const key: PaintKey =
    positioned || context
      ? [...around.context, [level, 1, place]]
      : [...around.layer, [0, 0, place]];
  return { context, key, positioned };
};

/** What is inside an element that cuts it off at `clip`. */
const insideOf = (
  style: CSSStyleDeclaration,
  around: Around,
  { context, key, positioned }: ReturnType<typeof paintedIn>,
  clip: Edges
): Around => {
  const fixed = holdsFixed(style);
  return {
    absoluteClip: positioned || fixed ? clip : around.absoluteClip,
    clip,
    context: context ? key : around.context,
    fixedClip: fixed ? clip : around.fixedClip,
    inFlexOrGrid: FLEX_OR_GRID.test(style.display),
    layer: positioned || context ? key : around.layer,
    owed: [],
  };
};

/** The one painted first, first: level by level, an element before what is inside it. */
const byPaint = (a: PaintKey, b: PaintKey): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const [levelA, positionedA, placeA] = a[i] ?? [0, 0, 0];
    const [levelB, positionedB, placeB] = b[i] ?? [0, 0, 0];
    const order =
      levelA - levelB || positionedA - positionedB || placeA - placeB;
    if (order !== 0) {
      return order;
    }
  }
  return a.length - b.length;
};

/** To a tenth: finer than a pixel, and short to write. */
const rounded = (n: number) => Math.round(n * 10) / 10;

/**
 * The layers drawn in `target`, the element a picture was taken of, by where the picture shows
 * them. One that draws no box in it is left out: hidden, empty, or cut off by what is around it.
 */
export const layersIn = (
  target: Element,
  { crop, ratio, zoom }: Taken
): PictureLayers => {
  const whole = target.getBoundingClientRect();
  const inPicture = (rect: Edges): Edges => ({
    bottom: ((rect.bottom - whole.top) / zoom) * ratio - crop.y,
    left: ((rect.left - whole.left) / zoom) * ratio - crop.x,
    right: ((rect.right - whole.left) / zoom) * ratio - crop.x,
    top: ((rect.top - whole.top) / zoom) * ratio - crop.y,
  });
  const picture: Edges = {
    bottom: crop.height,
    left: 0,
    right: crop.width,
    top: 0,
  };
  const found: { readonly key: PaintKey; readonly layer: LayerBox }[] = [];
  let place = 0;

  /** The layers `ids`, drawn as one element, when any of it is in the picture. */
  const keep = (
    ids: readonly string[],
    rect: DOMRect,
    clip: Edges,
    key: PaintKey
  ) => {
    const seen = overlap(inPicture(overlap(rect, clip)), picture);
    const width = rounded(seen.right - seen.left);
    const height = rounded(seen.bottom - seen.top);
    if (width <= 0 || height <= 0) {
      return;
    }
    for (const id of ids) {
      found.push({
        key,
        layer: {
          box: { height, width, x: rounded(seen.left), y: rounded(seen.top) },
          id,
          size: {
            height: rounded(rect.height / zoom),
            width: rounded(rect.width / zoom),
          },
        },
      });
    }
  };

  const walk = (el: Element, around: Around) => {
    const style = getComputedStyle(el);
    if (style.display === "none" || style.opacity === "0") {
      return;
    }
    place += 1;
    const own = el.getAttribute(NODE_ATTRIBUTE);
    const ids = own === null ? around.owed : [...around.owed, own];
    if (style.display === "contents") {
      for (const child of el.children) {
        walk(child, { ...around, owed: ids });
      }
      return;
    }
    const painted = paintedIn(style, around, place);
    const { key } = painted;
    const outer =
      { absolute: around.absoluteClip, fixed: around.fixedClip }[
        style.position
      ] ?? around.clip;
    const rect = el.getBoundingClientRect();
    if (ids.length > 0 && style.visibility !== "hidden" && !isPopupChrome(el)) {
      keep(ids, rect, outer, key);
    }
    // Nothing inside a drawing is a layer of its own.
    if (el instanceof SVGElement) {
      return;
    }
    const inside = insideOf(
      style,
      around,
      painted,
      clipOf(el, style, rect, zoom, outer)
    );
    for (const child of el.children) {
      walk(child, inside);
    }
  };

  walk(target, {
    absoluteClip: whole,
    clip: whole,
    context: [],
    fixedClip: whole,
    inFlexOrGrid: false,
    layer: [],
    owed: [],
  });
  return {
    height: crop.height,
    layers: found
      .sort((a, b) => byPaint(a.key, b.key))
      .map(({ layer }) => layer),
    width: crop.width,
  };
};
