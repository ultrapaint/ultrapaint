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
  linesOf,
  PRESSED,
  shownInside,
  shownNodes,
  shownWords,
  tagOf,
} from "./markup.ts";

/** What a drawn box is at most, in pixels: a taller one is a picture. */
export const MAX_HEIGHT = 48;
/** What a line of words is at least as tall, in pixels. */
const LINE = ROOT_PX;
/** Of what is above a box, as much as is counted: with more there, how far down it is stays unsaid. */
const COUNTED_ABOVE = 8;

/** What a page draws for a control: one box, or one and the mark placed over it. */
export interface Drawing {
  /** The box that says which control it is: the wider of two. */
  readonly base: Element;
  readonly mark?: Element;
}

/** The elements of a drawing. */
export const partsOf = ({ base, mark }: Drawing): readonly Element[] =>
  mark ? [base, mark] : [base];

/** The controls a page hides, or those and what hides each. */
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

/** The nodes on one side of an element that `counts`, the nearest first. */
function* everyFrom(
  element: Element,
  way: Sibling,
  counts: (node: ChildNode) => boolean
): Generator<ChildNode> {
  let node = firstFrom(element[way], way, counts);
  while (node) {
    yield node;
    node = firstFrom(node[way], way, counts);
  }
}

/** Whether two boxes are all their element shows. It looks no further than the first that is another. */
const areAlone = (
  one: Element,
  other: Element,
  hidden: Hidden,
  drawn: Drawn
): boolean =>
  firstFrom(
    one.parentElement?.firstChild ?? null,
    "nextSibling",
    (node) => node !== one && node !== other && !isNothing(node, hidden, drawn)
  ) === null;

/**
 * Along which axis the place of a box in the flow is known however much is before it: down the
 * side of what stacks its items, or along the top of a row. Null where neither is.
 */
const axisOf = (
  base: Element,
  around: Element,
  before: ChildNode | null,
  drawn: Drawn
): Axis | null => {
  const direction = drawn.direction(around);
  if (direction) {
    return direction === "row" ? "y" : "x";
  }
  if (drawn.apart(around)) {
    return null;
  }
  const isOnOwnLine =
    !drawn.flows(base) ||
    (before !== null &&
      (!drawn.flows(before) || (isElement(before) && tagOf(before) === "br")));
  return isOnOwnLine ? "x" : null;
};

/**
 * How tall an item is, in pixels, one line of words with nothing around it 0; null where no style
 * tells it, as for a picture or more lines.
 */
const heightOf = (item: ChildNode, drawn: Drawn): number | null => {
  if (!isElement(item)) {
    return 0;
  }
  const own = drawn.height(item);
  if (own !== undefined) {
    return own;
  }
  if (
    linesOf(shownNodes(item, drawn), drawn.apart(item), drawn).length > 1 ||
    drawn.margin(item).y !== 0
  ) {
    return null;
  }
  const heights = shownInside(item, drawn).map((inner) => {
    const isPicture = isSvg(inner) || inner.matches(HELD);
    return drawn.padding(inner).y === 0
      ? (drawn.height(inner) ?? (isPicture ? null : 0))
      : null;
  });
  return heights.includes(null) ? null : Math.max(...heights.map(Number));
};

/** Whether something is so along an axis; null where the style does not say enough to tell. */
type Told = boolean | null;

/**
 * How far below the top of a row that centres its items a box in it is, in pixels: the row is as
 * tall as it says, or as its tallest item. Null where neither is known.
 */
const topInMiddle = (
  row: Element,
  { height }: { readonly height: number },
  others: readonly ChildNode[],
  drawn: Drawn
): number | null => {
  const said = drawn.height(row);
  const top = drawn.padding(row).y;
  if (typeof said === "number") {
    return (said - height) / 2;
  }
  if (said === null || top === null) {
    return null;
  }
  const heights = others.map((node) => heightOf(node, drawn));
  return heights.includes(null)
    ? null
    : top + (Math.max(height, ...heights.map(Number)) - height) / 2;
};

/** Whether what is placed beside a box is over it: where it is placed, or as all there is with it. */
const isOver = (
  placed: Element,
  base: Element,
  hidden: Hidden,
  drawn: Drawn
): boolean => {
  const around = base.parentElement;
  const size = drawn.size(placed);
  const room = drawn.size(base);
  if (!(around && size && room)) {
    return false;
  }
  // Only what is near is looked at: a page may hold a thousand controls in one element.
  const isAlone = areAlone(placed, base, hidden, drawn);
  const isInFlow = (node: ChildNode) =>
    node !== placed &&
    !isNothing(node, hidden, drawn) &&
    !(isElement(node) && drawn.placed(node));
  const inFlow = (way: Sibling) => everyFrom(base, way, isInFlow);
  // A placed base is where it says, whatever is before it.
  const before = drawn.placed(base)
    ? null
    : firstFrom(base.previousSibling, "previousSibling", isInFlow);
  const known = axisOf(base, around, before, drawn);
  const begins = drawn.begins(around);
  const at = drawn.placedAt(placed);

  /** Where the base starts, from the edge of what is around it; null where no style tells. */
  const startOf = (axis: Axis): number | null => {
    if (drawn.placed(base)) {
      const place = drawn.placedAt(base)[axis];
      return typeof place === "number" ? place : null;
    }
    if (!drawn.anchors(around)) {
      return null;
    }
    if (axis === "y" && known === "y" && begins.y === "middle") {
      const others = [...inFlow("previousSibling"), ...inFlow("nextSibling")];
      return topInMiddle(around, room, others, drawn);
    }
    return begins[axis] === "start" && (before === null || known === axis)
      ? drawn.padding(around)[axis]
      : null;
  };
  /** Whether the centre is over the base, so far from where that one starts. */
  const isOverFrom = (from: number, axis: Axis): Told => {
    const own = drawn.margin(placed)[axis];
    const moved = drawn.margin(base)[axis];
    if (own === null || moved === null) {
      return null;
    }
    const length = axis === "x" ? "width" : "height";
    const centre = from + own - moved + size[length] / 2;
    return centre > 0 && centre < room[length];
  };
  const isBeforeBase = () =>
    firstFrom(
      base.previousSibling,
      "previousSibling",
      (node) => node === placed || isInFlow(node)
    ) === placed;
  /** The same where no style says the place: it stands where the flow would have it. */
  const isOverInFlow = (axis: Axis): Told => {
    if (drawn.direction(around) && known === axis) {
      return begins[axis] === "start" ? isOverFrom(0, axis) : true;
    }
    if (begins[axis] !== "start") {
      return null;
    }
    // At the first item of a flex, or at the first box where it comes right before that one, and
    // at the left again after one on a line of its own. A grid has it at its own edge.
    const isFirst =
      before === null &&
      (drawn.apart(around) ? drawn.direction(around) !== null : isBeforeBase());
    const isAfterBlock =
      axis === "x" &&
      !(drawn.apart(around) || drawn.flows(base) || isBeforeBase());
    return isFirst || isAfterBlock ? isOverFrom(0, axis) : null;
  };
  /**
   * The same down what stacks its items, with more above the base: each is as tall as it says, else
   * a line at least and a control at most, and has the room of one more around it.
   */
  const isOverBelow = (top: number): Told => {
    if (!(known === "x" && begins.y === "start" && drawn.anchors(around))) {
      return null;
    }
    let least = 0;
    let most = room.height;
    let count = 0;
    for (const node of inFlow("previousSibling")) {
      if (count === COUNTED_ABOVE) {
        most = Number.POSITIVE_INFINITY;
        break;
      }
      count += 1;
      const said = isElement(node) ? drawn.height(node) : undefined;
      least += said ?? LINE;
      most += (said ?? 0) + MAX_HEIGHT;
    }
    return count > 0 && top >= least && top < most ? true : null;
  };
  const isOverAlong = (axis: Axis): Told => {
    const place = at[axis];
    const isPlaced = drawn.placed(base);
    if (place === null || (!isPlaced && drawn.moved(base))) {
      return null;
    }
    if (place === undefined) {
      return isPlaced ? null : isOverInFlow(axis);
    }
    if (place === "middle") {
      return !isPlaced && known === axis && begins[axis] === "middle"
        ? true
        : null;
    }
    const start = startOf(axis);
    if (start !== null) {
      return isOverFrom(place - start, axis);
    }
    return axis === "y" && !isPlaced ? isOverBelow(place) : null;
  };

  if (at.x === undefined && at.y === undefined) {
    return isAlone;
  }
  const across = isOverAlong("x");
  // Down is told only where it decides: that may read all that is beside the two.
  const down =
    across === false || (across === null && !isAlone)
      ? false
      : isOverAlong("y");
  return (
    across !== false && down !== false && (isAlone || (across && down) === true)
  );
};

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

/**
 * Boxes in the order of their markup as the drawings of so many controls: two as one where the one
 * is placed over the other, but where there is a box for each control, each has its own.
 */
export const drawingsFrom = (
  boxes: readonly Element[],
  controls: number,
  hidden: Hidden,
  drawn: Drawn
): Drawing[] => {
  if (boxes.length <= controls) {
    return boxes.map((base) => ({ base }));
  }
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
  drawing: Drawing,
  hidden: Hidden,
  drawn: Drawn
): boolean => {
  const { base } = drawing;
  const isMore = (other: ChildNode | null) =>
    other !== null &&
    isElement(other) &&
    drawn.painted(other) &&
    isNarrower(other, base, drawn) &&
    (shownWords(other, drawn) !== "" ||
      other.matches(MORE_THAN_MARK) ||
      other.querySelector(MORE_THAN_MARK) !== null ||
      shownInside(other, drawn).some(drawn.pictured)) &&
    isOver(other, base, hidden, drawn);
  return partsOf(drawing).some((part) =>
    (["previousSibling", "nextSibling"] as const).some((way) =>
      isMore(
        firstFrom(part[way], way, (node) => !isNothing(node, hidden, drawn))
      )
    )
  );
};
