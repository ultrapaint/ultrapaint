/**
 * A control drawn as two boxes, one placed over the other (ADR 0010): a thumb over its track, a dot
 * over its ring, a mark over its box. The two are one drawing where the place of the one says it is
 * over the other, or, where no style says its place, where they are all their element shows. Pure,
 * and reads the DOM it is given.
 */
import { ROOT_PX } from "@ultrapaint/contracts/token-value";
import {
  collapsed,
  type Drawn,
  HELD,
  isElement,
  isSvg,
  PRESSED,
  shownInside,
  shownWords,
  tagOf,
} from "./markup.ts";

/** What a drawn box is at most, in pixels: a taller one is a picture. */
export const MAX_HEIGHT = 48;

/** What a page draws for a control: one box, or one and the mark placed over it. */
export interface Drawing {
  /** The box that says which control it is: the wider of two. */
  readonly base: Element;
  readonly mark?: Element;
}

/** The elements of a drawing. */
export const partsOf = ({ base, mark }: Drawing): readonly Element[] =>
  mark ? [base, mark] : [base];

/** The controls a page hides, and what hides each. */
export type Hidden = Pick<ReadonlySet<Element>, "has">;

type Axis = "x" | "y";
type Sibling = "nextSibling" | "previousSibling";

/** Whether a node takes no part in what is drawn: space, a comment, what is hidden. */
const isNothing = (node: ChildNode, hidden: Hidden, drawn: Drawn): boolean =>
  isElement(node)
    ? hidden.has(node) || !drawn.shown(node)
    : node.nodeType !== node.TEXT_NODE || collapsed(node.textContent) === "";

/** The first of a node and those on one side of it that `counts`. */
const firstFrom = (
  start: ChildNode | null,
  way: Sibling,
  counts: (node: ChildNode) => boolean
): ChildNode | null => {
  let node = start;
  while (node && !counts(node)) {
    node = node[way];
  }
  return node;
};

/** Whether an element is a box with nothing drawn in it: no other box and no picture. */
const isBare = (element: Element, hidden: Hidden, drawn: Drawn): boolean =>
  shownInside(element, drawn).every(
    (inner) =>
      hidden.has(inner) ||
      !(isSvg(inner) || (inner !== element && drawn.painted(inner)))
  );

/**
 * Along which axis the place of a box in the flow is known however much is before it: down the
 * side of what stacks its items, or along the top of a row. Null where neither is.
 */
const axisOf = (
  base: Element,
  around: Element,
  isBefore: (node: ChildNode) => boolean,
  drawn: Drawn
): Axis | null => {
  const direction = drawn.direction(around);
  if (direction) {
    return direction === "row" ? "y" : "x";
  }
  if (drawn.apart(around)) {
    return null;
  }
  const before = firstFrom(base.previousSibling, "previousSibling", isBefore);
  const isOnOwnLine =
    !drawn.flows(base) ||
    (before !== null &&
      (!drawn.flows(before) || (isElement(before) && tagOf(before) === "br")));
  return isOnOwnLine ? "x" : null;
};

/** Whether the centre of what is placed is over a box beside it; null where its place is not said. */
const isCentredOver = (
  placed: Element,
  base: Element,
  hidden: Hidden,
  drawn: Drawn
): boolean | null => {
  const around = base.parentElement;
  const size = drawn.size(placed);
  const room = drawn.size(base);
  if (!(around && size && room)) {
    return null;
  }
  const isInFlow = (node: ChildNode) =>
    node !== placed &&
    !isNothing(node, hidden, drawn) &&
    !(isElement(node) && drawn.placed(node));
  const isFirst =
    firstFrom(around.firstChild, "nextSibling", isInFlow) === base;
  const known = axisOf(base, around, isInFlow, drawn);
  const begins = drawn.begins(around);
  const [at, own, other, inset] = [
    drawn.placedAt(placed),
    drawn.margin(placed),
    drawn.margin(base),
    drawn.padding(around),
  ];
  /** Whether it is over the box along an axis, from where that one starts. */
  const isOverFrom = (start: number, axis: Axis): boolean | null => {
    const [before, moved] = [own[axis], other[axis]];
    if (before === null || moved === null) {
      return null;
    }
    const length = axis === "x" ? "width" : "height";
    const centre = start + before - moved + size[length] / 2;
    return centre > 0 && centre < room[length];
  };
  /** The same for one that stands where the flow would have it. */
  const isOverInFlow = (axis: Axis): boolean | null => {
    if (drawn.direction(around) && known === axis) {
      // Both are in the middle, or both at the start.
      return begins[axis] ? isOverFrom(0, axis) : true;
    }
    // Else at the first item of a flex, or at the box that comes next, where that one is the first
    // too. A grid has it at its own edge.
    const isAtBox =
      drawn.direction(around) !== null ||
      (!drawn.apart(around) &&
        firstFrom(
          placed.nextSibling,
          "nextSibling",
          (node) => !isNothing(node, hidden, drawn)
        ) === base);
    return isFirst && isAtBox && begins[axis] ? isOverFrom(0, axis) : null;
  };
  /** The same for one placed from the edges of what is around both. */
  const isOverPlaced = (place: number, axis: Axis): boolean | null => {
    const padding = inset[axis];
    if (!drawn.anchors(around) || padding === null) {
      return null;
    }
    // A row in the middle is as tall as its tallest item, which is most often the box.
    const isInRow = axis === "y" && known === "y";
    if (isInRow || (begins[axis] && (isFirst || known === axis))) {
      return isOverFrom(place - padding, axis);
    }
    // What is above a box is a line tall at least; how much more, no style says.
    const isBelow = axis === "y" && known === "x" && !isFirst;
    return isBelow && place - padding >= ROOT_PX ? true : null;
  };
  const isOverAlong = (axis: Axis): boolean | null => {
    const place = at[axis];
    if (place === null) {
      return null;
    }
    if (drawn.placed(base)) {
      const start = drawn.placedAt(base)[axis];
      return typeof place === "number" && typeof start === "number"
        ? isOverFrom(place - start, axis)
        : null;
    }
    return place === undefined ? isOverInFlow(axis) : isOverPlaced(place, axis);
  };
  const along = [isOverAlong("x"), isOverAlong("y")];
  if (along.includes(false)) {
    return false;
  }
  return along.includes(null) ? null : true;
};

/** Whether what is placed beside a box is over it: where it is placed, or as all there is with it. */
const isOver = (
  placed: Element,
  base: Element,
  hidden: Hidden,
  drawn: Drawn
): boolean =>
  isCentredOver(placed, base, hidden, drawn) ??
  firstFrom(
    base.parentElement?.firstChild ?? null,
    "nextSibling",
    (node) =>
      node !== base && node !== placed && !isNothing(node, hidden, drawn)
  ) === null;

/** Whether an element is a box out of the flow, narrower than another and no taller than a control. */
const isNarrower = (placed: Element, base: Element, drawn: Drawn): boolean => {
  const size = drawn.size(placed);
  return (
    size !== null &&
    drawn.placed(placed) &&
    size.height <= MAX_HEIGHT &&
    size.width < (drawn.size(base)?.width ?? 0)
  );
};

/** Whether a picture is placed right beside an element, on one side of it: a third piece. */
const hasPictureBeside = (
  element: Element,
  way: Sibling,
  drawn: Drawn
): boolean => {
  const other = firstFrom(
    element[way],
    way,
    (node) =>
      (isElement(node) && (node.matches(HELD) || drawn.shown(node))) ||
      collapsed(node.textContent) !== ""
  );
  return (
    other !== null &&
    isElement(other) &&
    // What a page hides a field with is none of its look, so its style is not read.
    !other.matches(HELD) &&
    drawn.placed(other) &&
    shownWords(other, drawn) === "" &&
    shownInside(other, drawn).some(isSvg)
  );
};

/** Two boxes, one after the other in the markup, as one drawing; null where they are not. */
const pairOf = (
  one: Element,
  other: Element,
  hidden: Hidden,
  drawn: Drawn
): Drawing | null => {
  const isNext =
    firstFrom(
      one.nextSibling,
      "nextSibling",
      (node) => !isNothing(node, hidden, drawn)
    ) === other;
  if (
    !(isNext && [one, other].every((box) => isBare(box, hidden, drawn))) ||
    hasPictureBeside(one, "previousSibling", drawn) ||
    hasPictureBeside(other, "nextSibling", drawn)
  ) {
    return null;
  }
  const [base, mark] = isNarrower(one, other, drawn)
    ? [other, one]
    : [one, other];
  return isNarrower(mark, base, drawn) &&
    !mark.querySelector(HELD) &&
    isOver(mark, base, hidden, drawn)
    ? { base, mark }
    : null;
};

/** Boxes in the order of their markup as drawings: two as one where the one is placed over the other. */
export const drawingsFrom = (
  boxes: readonly Element[],
  hidden: Hidden,
  drawn: Drawn
): Drawing[] => {
  const drawings: Drawing[] = [];
  let at = 0;
  for (let box = boxes[at]; box; box = boxes[at]) {
    const next = boxes[at + 1];
    const pair = next ? pairOf(box, next, hidden, drawn) : null;
    drawings.push(pair ?? { base: box });
    at += pair ? 2 : 1;
  }
  return drawings;
};

/** What is more than a mark: a field, an image, what is pressed. */
const MORE_THAN_MARK = `${HELD}, ${PRESSED}`;

/**
 * Whether a box is placed over the base of a drawing that holds more than a mark does: words, a
 * field, a link or an image, which no control would say.
 */
export const isCovered = (
  { base }: Drawing,
  hidden: Hidden,
  drawn: Drawn
): boolean =>
  (["previousSibling", "nextSibling"] as const).some((way) => {
    const other = firstFrom(
      base[way],
      way,
      (node) => !isNothing(node, hidden, drawn)
    );
    return (
      other !== null &&
      isElement(other) &&
      drawn.painted(other) &&
      isNarrower(other, base, drawn) &&
      (shownWords(other, drawn) !== "" ||
        other.matches(MORE_THAN_MARK) ||
        other.querySelector(MORE_THAN_MARK) !== null ||
        shownInside(other, drawn).some(drawn.pictured)) &&
      isOver(other, base, hidden, drawn)
    );
  });
