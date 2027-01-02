/**
 * A running build checked against its design (ADR 0017): the elements each shows (`record.ts`),
 * paired without ids, then compared on what a person sees. Pure: the records come from wherever
 * they were read.
 *
 * The texts nobody sees on either page are taken out first (`seen.ts`): neither side owes them to
 * the other.
 *
 * Pairing goes from what is surest to what is least: a text written once on both sides; a text
 * written several times, by its place beside the nearest once-written text of its box; a control
 * by its role and label, an image by its file or alt text, unless it and others stand in each
 * other's places; a box by the texts it holds, deepest first, or by the element of its one text
 * when the build draws the two as one (a button holding its label, its words measured where they
 * sit; a field and the box around it, on either side); a field with no words by where they would
 * go; a box with no text by its place within its parent's pair, and its size; then by its size and
 * its pictures (`glyph.ts`), one still lost that stands at another's place, those of a row or a
 * column each a place further on from one the build adds, or in each other's, or one that moved
 * far, where it can be only one; and last, a part of a component in another size, by its place, its
 * shape and what it is, where nothing else may be meant. An icon that finds nothing may be one the
 * build draws in the styles of its button: that is read as an element, and the pages paired again
 * (`styled-pictures.ts`).
 *
 * A group that draws nothing may be left out: the build has no element for it, and draws what it
 * holds in the box around it, or draws the box it is around alone. It is then where what it holds
 * is, on both sides: its padding counts as the box's, and the looks and the size of the element are
 * the box's alone.
 *
 * Comparing reads what shows. A box's looks (fill, border, corners) are read together with the
 * wrappers drawn at its place, so a build that draws a border on another element of the same box
 * matches. A ring, a line a shadow or an outline draws all around an edge, is read as the border it
 * looks like, where it is one. A line that the cells of a grid share is read alike whichever boxes
 * have it as their borders, or where a filled box shows between the cells on it, and around them
 * (`lattice.ts`). A photo and the box that only frames it are one framed photo, whichever of the
 * two draws the line, and the photo's size and place are its own, without it. A fill or a line the
 * cells of a row draw together is read as the row's (`cells.ts`), where the other side's row draws
 * its own. Of a soft shadow only whether it is seen around a box is read (`soft-shadows.ts`), for its
 * values are the application's own scale. An icon's colour is read as it is seen, whether a mask or a drawing gives it. Space is
 * measured between boxes, never read from CSS: the insets between a box and what it holds, and the
 * gaps between its children. The design's layout says which sides are free space the layout hands
 * out, so a text that is wider in another face is not a spacing mistake.
 *
 * What the design shows and the build has no element for is listed on the layer that shows it, a
 * part of a component on its instance. One that is found is held to the design's looks and size
 * there too, where both are read whole; to its looks only where nothing says the build shows the
 * component in another state. Nothing is said of a part the build may draw another way: as a control
 * the browser draws, one drawing for several, a line as a shadow on one side, or in a way that is
 * read nowhere.
 * What the build draws and the design has not, a box or a picture that stands for
 * nothing of the design's, is listed on the layer around it, by the same rule the other way round.
 *
 * A difference that follows from another, a gap that grew around an element taken out or a line
 * between rows that changed places, is a knock-on, listed under the mistake that caused it.
 */

import {
  type Bounds,
  borderedBy,
  boundsOf,
  cellsOf,
  insideOf,
  linesAround,
  SIDE_NAMES,
  SIDES_AROUND,
  type SideAround,
} from "./cells.ts";
import {
  channels,
  fadedTo,
  isOpaque,
  isSameLine,
  lineColourOf,
  lineWidthOf,
  sameBorder,
  sameColour,
  seenOver,
} from "./colours.ts";
import { type Edges, edgesOf, toldBySide } from "./edges.ts";
import {
  isOtherPicture,
  isPicture,
  isSamePicture,
  isToldByName,
  PICTURES,
} from "./glyph.ts";
import { pairImages } from "./image-pairs.ts";
import {
  cornerCell,
  isMet,
  type Lattice,
  latticeOf,
  oppositeOf,
  outFrom,
  outwards,
  sideOf,
} from "./lattice.ts";
import { linesIn, numbersIn, onOneLine } from "./lines.ts";
import type { BoxShadow, LineAround, RecordedElement } from "./record.ts";
import { seenRecordsOf } from "./seen.ts";
import {
  isSharp,
  offsetOf,
  reachOf,
  type SeenShadow,
  seenShadowOf,
  shadowColourOf,
} from "./soft-shadows.ts";
import { type ReadElement, withStyledPictures } from "./styled-pictures.ts";

/** What the check reads of a design's layer: its name, and how it sizes and lays out. */
export interface DesignLayer {
  readonly align?: string;
  readonly crossAlign?: string;
  /** A page's direction, `row` or `column`. */
  readonly direction?: string;
  readonly height?: number | string;
  readonly name: string;
  /** The node's type: `page`, `row`, `column`, `text`, `instance`… */
  readonly type: string;
  readonly width?: number | string;
}

/** The design's layers by id, as the page's document has them. */
export type DesignLayers = Readonly<Record<string, DesignLayer>>;

/** A box in CSS pixels from the page's top left corner. */
export interface CheckBox {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export type DifferenceKind =
  | "missing"
  | "extra"
  | "text"
  | "look"
  | "size"
  | "inset"
  | "gap"
  | "order";

/** The children an order lists, `moved`, of all the design has there. */
interface Stretch {
  readonly children: number;
  readonly moved: number;
}

/** One way the build is not the design. */
export interface Difference {
  /** Others alike (the same change on other layers), by their layers' ids. */
  readonly alike: readonly string[];
  readonly build: string;
  readonly buildBox?: CheckBox;
  readonly design: string;
  readonly designBox?: CheckBox;
  readonly kind: DifferenceKind;
  /** The differences that follow from this one. */
  readonly knockOns: readonly Difference[];
  /** The design's layer it is on: for what the build adds, the one the build shows it in. */
  readonly layer?: { readonly id: string; readonly name: string };
  /**
   * Of the looks or the size of a part its component draws, which is no layer: the part, by what it
   * is, its size and its place in the layer, `a box in it, 16×16 at 18, 2`.
   */
  readonly part?: string;
  /** For an order that lists only the stretch that moved: how many children it lists, of how many. */
  readonly stretch?: Stretch;
  /** The text it is about, for a text's difference. */
  readonly text?: string;
  /**
   * What differs: `radius`, `fill`, `inset left`, `weight`…, or `picture` where it shows another
   * layer's. Of what is missing, `element` for the layer itself, else what of it is: `its picture`,
   * `a box in it`. Of what the build adds, `text`, `a box in it`, `a picture in it` or
   * `its picture`.
   */
  readonly what: string;
}

/** The check's answer: the differences, and how much of the design was found in the build. */
export interface BuildCheck {
  readonly differences: readonly Difference[];
  /** Layers of the design the check looked for. */
  readonly layers: number;
  /** Layers of the design found in the build. */
  readonly paired: number;
}

/** How far two lengths may be apart and still be one, in CSS pixels. */
const NEAR = 1.5;
/** The width up to which a line is a hairline: that of a panel, or one hidden where it hangs out. */
const HAIRLINE = 1.5;
/** How far apart a browser may draw two edges that are one, in CSS pixels. */
const ROUNDED = 0.75;
/**
 * How far from the edge of an application's bar or sidebar its page may start, in px, how far from
 * the other side of the window it may end, how far from the window's edge the bar may be, and how
 * thick a rim the application may show around its page.
 */
const BESIDE = 16;
/** The share of its size two boxes that are one may differ by. */
const ALIKE = 0.3;
/** The share of its size a part of the design may be off by and still be it, near its place. */
const RESIZED = 0.6;
/** How far from its place, in px, a box is still at it, and how far one may have moved. */
const AT_PLACE = 4;
const MOVED = 48;
/** What another look costs a pair, as if it were that many px away. */
const OTHER_LOOK = 30;

/** The share of the page's width and height from which a part covers the page. */
const WHOLE_PAGE = 0.98;

/** The text of a field that shows no words on either side, which tells its boxes as words do. */
const BLANK = "\u0000";

/** What few records say, so that it is read off these and not off the nodes made of them. */
type Unshaped =
  | "cuts"
  | "level"
  | "halo"
  | "pinned"
  | "placed"
  | "seenCorners"
  | "shadow"
  | "shaped";

interface Node extends Omit<ReadElement, Unshaped> {
  /** Of the frame a photo draws itself, read as a box around it: the photo, where it is drawn. */
  readonly drawnAt?: number;
  /** How much of the ring around it its box counts, as a box does its border. */
  grown?: number;
  readonly i: number;
  readonly kids: number[];
  text: string;
}

/** The looks of one whose ring is its border: that line is then no other one at its edge. */
const ringedAs = (n: RecordedElement): Pick<Node, "border" | "edged"> => {
  const colour = lineColourOf(n.ring?.line);
  const others = n.edged?.filter((line) => line !== colour) ?? [];
  return {
    border: n.ring?.line,
    edged: others.length > 0 ? others : undefined,
  };
};

/** Whether the ring or the fill of `n` lies behind its picture, which may be clear in parts. */
const isRingBehind = (n: RecordedElement) =>
  n.behind?.includes("ring") === true;
const isFilledBehind = (n: RecordedElement) =>
  n.behind?.includes("fill") === true;

/** Takes a ring for no border after all: `n` then has a line at its edge, as any other is. */
const unring = (n: Node) =>
  Object.assign(n, {
    border: undefined,
    edged: [...(n.edged ?? []), lineColourOf(n.ring?.line) ?? ""],
    ring: undefined,
  });

/**
 * A ring that a gap sets off from its box, and the colour seen in that: `isOnGap` where the gap is
 * itself drawn as a ring.
 */
interface SetOff extends LineAround {
  readonly gap: string | undefined;
  readonly isOnGap: boolean;
}

/** What one side draws at a place, the outermost first. */
interface Drawn {
  readonly side: Side;
  readonly stack: readonly Node[];
}

/** A border as it is written, and its colour as it is seen. */
interface SeenLine {
  readonly border: string | undefined;
  readonly line: string | undefined;
}

/** The border of `n`, or the ring read as one, and the colour beside it. */
interface DrawnLine extends SeenLine {
  readonly beside: string | undefined;
  readonly n: Node;
}

/** Whether two borders are one line, as they are written or as they are seen. */
const sameLine = (a: SeenLine, b: SeenLine) =>
  sameBorder(a.border, b.border) ||
  (Math.abs(lineWidthOf(a.border) - lineWidthOf(b.border)) <= 0.5 &&
    sameColour(a.line, b.line));

const isImage = (e: RecordedElement) => ["img", "svg"].includes(e.tag);

const isInPadding = (e: RecordedElement) =>
  e.drawn !== undefined &&
  (e.drawn.width !== e.width || e.drawn.height !== e.height);

/** Whether an image is seen by its whole box: it has a frame, or an earlier version recorded it. */
const isSeenWhole = (e: RecordedElement) =>
  !isInPadding(e) && (e.unsized || !e.drawn);

/** What the two sides show of a page. */
interface Sides {
  readonly build: readonly ReadElement[];
  readonly design: readonly RecordedElement[];
}

const isOfOneSize = (a: Size, b: Size) => isOfSize(a, b, NEAR);

/** An image inside its padding, where the `other` that stands for it is as large and seen whole. */
const isBesideFramed = (e: RecordedElement, other: RecordedElement) =>
  isInPadding(e) && isSeenWhole(other) && isOfOneSize(e, other);

/** Whether an image of one side may have lost the frame that shows it, or have one too many. */
const mayLoseFrame = ({ build, design }: Sides) => {
  const mayBeside = (
    some: readonly RecordedElement[],
    others: readonly RecordedElement[]
  ) => {
    const frames = sizesOf(others.filter(isSeenWhole));
    return sizesOf(some.filter(isInPadding)).some((size) =>
      frames.some((frame) => isOfOneSize(size, frame))
    );
  };
  return mayBeside(design, build) || mayBeside(build, design);
};

/** The two sides with the images in `whole` by their whole box, not as they are drawn. */
const wholeIn = (sides: Sides, whole: ReadonlySet<RecordedElement>): Sides => {
  const seen = (side: readonly RecordedElement[]) =>
    side.map((e) =>
      whole.has(e) ? { ...e, drawn: undefined, unsized: true as const } : e
    );
  return { build: seen(sides.build), design: seen(sides.design) };
};

/**
 * The images inside their padding that are read by their whole box: the one that stands for each on
 * the other side, by `pairs`, is as large and seen whole. It has lost the frame that shows it, or
 * has one too many, or an earlier version recorded the other, which says nothing of its padding.
 */
const besideFramed = (
  pairs: readonly (readonly [RecordedElement, RecordedElement])[]
): ReadonlySet<RecordedElement> =>
  new Set(
    pairs.flatMap(([d, b]) => {
      if (isBesideFramed(d, b)) {
        return [d];
      }
      return isBesideFramed(b, d) ? [b] : [];
    })
  );

/**
 * The elements of a page, an image's as large and where it is `drawn`, not with the padding around
 * it. They are without what is `Unshaped`: those of one shape are read faster.
 */
const nodesOf = (records: readonly ReadElement[]): Node[] => {
  const nodes = records.map(
    (
      {
        cuts,
        drawn,
        level,
        halo,
        pinned,
        placed,
        seenCorners,
        shadow,
        shaped,
        ...r
      },
      i
    ): Node => ({
      ...r,
      ...drawn,
      ...(r.ring && ringedAs(r)),
      i,
      kids: [],
    })
  );
  for (const n of nodes) {
    if (n.parent >= 0 && n.parent < nodes.length) {
      nodes[n.parent]?.kids.push(n.i);
    }
  }
  return nodes;
};

const overlap = (a: CheckBox, b: CheckBox) => {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const inter = Math.max(0, w) * Math.max(0, h);
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
};

/** Whether two boxes are one place: nearly the same edges. */
const sameBox = (a: CheckBox, b: CheckBox) =>
  overlap(a, b) >= 0.97 ||
  (Math.abs(a.x - b.x) <= 1 &&
    Math.abs(a.y - b.y) <= 1 &&
    Math.abs(a.width - b.width) <= 2 &&
    Math.abs(a.height - b.height) <= 2);

/** Whether each edge of the one box is within `off` of the other's. */
const isAtEdges = (a: CheckBox, b: CheckBox, off: number) =>
  Math.abs(a.x - b.x) <= off &&
  Math.abs(a.y - b.y) <= off &&
  Math.abs(a.x + a.width - b.x - b.width) <= off &&
  Math.abs(a.y + a.height - b.y - b.height) <= off;

/** `box` with each of its edges `by` further out. */
const outBy = ({ height, width, x, y }: CheckBox, by: number): CheckBox => ({
  height: height + 2 * by,
  width: width + 2 * by,
  x: x - by,
  y: y - by,
});

/** The box `a`, no longer than `b`. */
const cutTo = (a: CheckBox, b: CheckBox): CheckBox => ({
  ...boxOf(a),
  height: Math.min(a.height, b.height),
});

/** Whether an element of the build is about as wide as the design's page. */
const isPageWide = (page: CheckBox, b: CheckBox) =>
  Math.abs(b.width - page.width) <= page.width * ALIKE;

/** Whether the design's page has a fill and `b` none, which shows what it lies on instead. */
const isShownThrough = (page: Node, b: Node) =>
  page.fill !== undefined && b.fill === undefined;

/** How wide the ring outside the box of `n` is, but for what the box counts of it. */
const ringAround = ({ grown = 0, ring }: Node) =>
  ring?.side === "outside" ? lineWidthOf(ring.line) - grown : 0;

/** The box of `n` out to the ring around it, as far as the border of `other` is wide. */
const outTo = (n: Node, other: Pick<Node, "border">): CheckBox => {
  const by = Math.min(ringAround(n), lineWidthOf(other.border));
  return {
    height: n.height + 2 * by,
    width: n.width + 2 * by,
    x: n.x - by,
    y: n.y - by,
  };
};

type Size = Pick<CheckBox, "height" | "width">;

/** Whether two sizes are one, either way within `off`. */
const isOfSize = (a: Size, b: Size, off: number) =>
  Math.abs(a.width - b.width) <= off && Math.abs(a.height - b.height) <= off;

/** The sizes there are, each once. */
const sizesOf = (all: readonly Size[]) => [
  ...new Map(all.map((e) => [`${e.width} ${e.height}`, e])).values(),
];

/** Whether two boxes have a part in common. */
const meets = (a: CheckBox, b: CheckBox) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5;

const boxOf = (n: CheckBox): CheckBox => ({
  height: n.height,
  width: n.width,
  x: n.x,
  y: n.y,
});

/** Each element's texts: itself when it shows words, and every text it holds. */
const textsOf = (nodes: readonly Node[]) => {
  const texts: Set<number>[] = nodes.map(() => new Set());
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const n = nodes[i] as Node;
    const own = texts[i] as Set<number>;
    if (n.text !== "") {
      own.add(i);
    }
    if (n.parent >= 0) {
      for (const t of own) {
        texts[n.parent]?.add(t);
      }
    }
  }
  return texts;
};

const sameSet = (a: ReadonlySet<number>, b: ReadonlySet<number>) =>
  a.size === b.size && [...a].every((x) => b.has(x));

/**
 * Whether it is a field, whose words are its value or its placeholder, or a closed select's, which
 * are its chosen option. One that says nowhere where its words go shows none: a list of options, or
 * a closed select an earlier version recorded.
 */
const isField = (n: Node) =>
  n.tag === "input" ||
  n.tag === "textarea" ||
  (n.tag === "select" && n.words !== undefined);

/** Whether the words of the field `n` are on one line, placed by its middle, not by its top. */
const isOneLineField = (n: Node) => isField(n) && n.tag !== "textarea";

/** Whether it draws a box: one with corners alone shows none. */
const draws = (n: Pick<Node, "border" | "fill">) =>
  n.fill !== undefined || n.border !== undefined;

/** Whether something of it is seen besides words: its box, or the picture it is. */
const isSeen = (n: Node) => draws(n) || isPicture(n);

/**
 * Whether it is a box or a picture seen whole, with no words: not a shape that styles draw beside what
 * their element shows, which is a line or a fill over that where it is not the design's.
 */
const mayBeExtraBox = (n: Node, isShadowed: (n: Node) => boolean) =>
  (isSeen(n) || isShadowed(n)) &&
  !(n.clipped || n.shapeBeside) &&
  n.text === "" &&
  Math.min(n.width, n.height) >= 1 &&
  Math.max(n.width, n.height) > 1;

/** What is seen besides words in an element of `nodes`: itself, and all it holds. */
const seenIn = (nodes: readonly Node[]) => {
  const known = new Map<number, readonly Node[]>();
  const seenOf = (n: Node): readonly Node[] => {
    const seen = known.get(n.i) ?? [
      ...(isSeen(n) ? [n] : []),
      ...n.kids.flatMap((k) => seenOf(nodes[k] as Node)),
    ];
    known.set(n.i, seen);
    return seen;
  };
  return seenOf;
};

/** How far down from the top of `words`, those of `n`, its box ends, which may cut them short. */
const roomFor = (n: Node, words: CheckBox) => n.y + n.height - words.y;

/**
 * How many lines of the words of a text are seen, with those of the links and the like in it, where
 * its record says how high one is.
 */
const lineCountOf = (n: Node, nodes: readonly Node[]) => {
  if (n.words?.line === undefined || isField(n)) {
    return;
  }
  const { height, line, y } = n.words;
  const ends = n.kids
    .map((k) => nodes[k] as Node)
    .filter((k) => k.text !== "")
    .map((k) => k.y + k.height - y);
  return Math.round(
    Math.min(Math.max(height, ...ends), roomFor(n, n.words)) / line
  );
};

/** What `of` says of each node, asked once. */
const oncePerNode = <A>(of: (n: Node) => A) => {
  const known = new Map<number, A>();
  return (n: Node): A => {
    if (!known.has(n.i)) {
      known.set(n.i, of(n));
    }
    return known.get(n.i) as A;
  };
};

/** The sides a row and a column end at, as `SIDE_NAMES` has them. */
const END_SIDES = { 1: "right", 2: "bottom" } as const;
type End = keyof typeof END_SIDES;

/**
 * What the layout does with the boxes of `nodes`, read from `records`: what gives them their heights,
 * and where it leaves no room at their end. A box is **evened** where the
 * layout sets how high it is and leaves room in it, under what it holds or in what grows there, as
 * the shorter cards of a row are.
 */
const layoutIn = (
  nodes: readonly Node[],
  records: readonly RecordedElement[]
) => {
  /** Whether the layout of what is around `n` keeps no room for it. */
  const isPlaced = (n: Node) => records[drawnFrom(n)]?.placed === true;
  /** What the layout of `n` keeps room for. */
  const laidIn = oncePerNode((n) =>
    n.kids.map((k) => nodes[k] as Node).filter((k) => !isPlaced(k))
  );
  const lowestIn = (n: Node) => {
    const kids = laidIn(n);
    const end = Math.max(...kids.map((k) => k.y + k.height));
    return kids.filter((k) => k.y + k.height >= end - 1);
  };
  /** How much of the space under what is lowest in `n` the layout leaves: its own, or its kids'. */
  const roomUnder = oncePerNode((n): number => {
    if (!n.spare) {
      const kids = n.spare === undefined ? [] : lowestIn(n);
      return kids.length > 0 ? Math.min(...kids.map(roomUnder)) : 0;
    }
    return n.spare;
  });
  /** How much of the `space` under what `n` holds that is: none in a box it is measured to. */
  const roomIn = (n: Node, space: number): number => {
    if (n.spare !== 0) {
      return n.spare ?? 0;
    }
    const end = n.y + n.height - space;
    const rooms = lowestIn(n).map((k) => {
      const inside = k.y + k.height - end;
      return inside > 1 ? roomIn(k, inside) : 0;
    });
    return rooms.length > 0 ? Math.min(...rooms) : 0;
  };
  const isEvened = oncePerNode(
    (n): boolean =>
      roomUnder(n) > 0 ||
      (n.spare !== undefined && n.flow === "column" && laidIn(n).some(isEvened))
  );
  const unevenedIn = oncePerNode((n) => laidIn(n).filter((k) => !isEvened(k)));
  /** Whether `k`, which is not evened, may be what makes `n` beside it in `around` as high. */
  const isSetBy = (around: Node, n: Node, k: Node) =>
    (around.flow === "grid" ||
      (k.y < n.y + n.height && n.y < k.y + k.height)) &&
    (k.spare !== undefined || k.height >= n.height - 1);
  /** The box whose own height an evened one follows: none where it follows one beside it. */
  const giverOf = (n: Node): Node | undefined => {
    const around = nodes[n.parent];
    if (!around || unevenedIn(around).some((k) => isSetBy(around, n, k))) {
      return;
    }
    return around.spare === undefined ? around : giverOf(around);
  };
  /** Whether the height of `n` may be another's: the layout says it, or all beside it is as high. */
  const mayFollow = (n: Node) => {
    const around = nodes[n.parent];
    const beside = around
      ? laidIn(around).filter((k) => k !== n && Math.abs(k.y - n.y) <= 1)
      : [];
    return (
      n.spare !== undefined ||
      (beside.length > 0 &&
        beside.every((k) => Math.abs(k.height - n.height) <= 1))
    );
  };
  /** What ends furthest at the end `side` of `n`, but for empty boxes that draw nothing. */
  const lastIn = (n: Node, side: End) => {
    const endOf = (k: Node) => (side === 1 ? k.x + k.width : k.y + k.height);
    const kids = laidIn(n).filter(
      (k) => k.kids.length > 0 || k.text !== "" || isSeen(k)
    );
    const end = Math.max(...kids.map(endOf));
    return kids.filter((k) => endOf(k) >= end - 1);
  };
  /** Whether what `n` holds reaches its end `side`. */
  const isReached = (n: Node, side: End) =>
    n.reached === "both" || n.reached === END_SIDES[side];
  /**
   * Whether nothing but space is between `kids` and the end `side` of `n`, none of it left there by
   * the layout.
   */
  const endsWith = (n: Node, side: End, kids: ReadonlySet<number>): boolean =>
    isReached(n, side) && isLastIn(n, side, kids);
  /** Whether `kids` are what ends furthest at the end `side` of `n`, or in what does. */
  const isLastIn = (n: Node, side: End, kids: ReadonlySet<number>): boolean => {
    const last = lastIn(n, side);
    // Under its last line a text may have room of its own.
    const isLast = (k: Node) =>
      kids.has(k.i) &&
      (side === 1 || k.text === "" || isSeen(k) || isReached(k, side));
    return last.length > 0
      ? last.some((k) => isLast(k) || endsWith(k, side, kids))
      : kids.has(n.i);
  };
  return { endsWith, giverOf, isLastIn, isPlaced, mayFollow, roomIn };
};

/** Whether `n` is drawn over `box`: its middle is inside it. */
const isOver = (n: CheckBox, box: CheckBox) => {
  const x = n.x + n.width / 2;
  const y = n.y + n.height / 2;
  return (
    x >= box.x &&
    x <= box.x + box.width &&
    y >= box.y &&
    y <= box.y + box.height
  );
};

/** The controls a browser draws, mark, thumb and all, where a page's styles leave them to it. */
const CONTROLS = new Set(["input", "meter", "progress", "select"]);

/** Whether it is a control the browser draws, which is a picture of all its parts. */
const isControl = (n: Node) =>
  n.picture === true && n.words === undefined && CONTROLS.has(n.tag);

/** Whether it shows a picture that may be lost while its box is kept: no control, and no mask. */
const losesPicture = (n: Node) => isPicture(n) && !(n.cutOut || isControl(n));

/** Whether it is a drawing or a control, which may show several parts of a design as one. */
const isDrawing = (n: Node) =>
  n.tag === "svg" ||
  n.cutOut === true ||
  isControl(n) ||
  n.src?.endsWith(".svg") === true;

/** Whether it is a photo: a picture that is no drawing and no control. */
const isPhoto = (n: Node) => isPicture(n) && !isDrawing(n);

/**
 * Whether it surely shows a photo. A `<canvas>` may draw all the parts of a design, and what styles
 * draw before or after an element (`unread`, `edged`) is recorded as its picture too.
 */
const showsPhoto = (n: Node) =>
  isPhoto(n) &&
  n.tag !== "canvas" &&
  (PICTURES.has(n.tag) || (n.unread === undefined && n.edged === undefined));

/** Whether it is a box, if one its styles draw a mark in, which is recorded as its picture. */
const isBox = (n: Node) =>
  !isPicture(n) || (n.unread !== undefined && draws(n));

/** Whether all it shows is a border, a fill or both that its styles draw before or after it. */
const isBoxBeside = (n: Node) =>
  n.picture === true &&
  (n.border !== undefined || n.fill !== undefined) &&
  n.styled === undefined &&
  n.unread?.some(({ by }) => by !== undefined) === true;

/**
 * Whether `n`, such a box, stands for the picture that `other` is. An icon cut out of its fill is a
 * picture beside a fill, and no line of an element.
 */
const isOfPicture = (n: Node, other: Node) =>
  isPicture(other) &&
  !isBoxBeside(other) &&
  (!draws(other) || (other.cutOut === true && n.border === undefined));

/** The border around `n`, on each side too, in the colour it has as faded as `n` is. */
const withFadedLine = (n: Node): Node => {
  const faded = (line: string) =>
    line && `${lineWidthOf(line)} ${fadedTo(lineColourOf(line), n.opacity)}`;
  return {
    ...n,
    border: n.border && faded(n.border),
    lines: n.lines?.map(faded),
    opacity: undefined,
  };
};

/**
 * `n` and `other` with the fill of `n` read as the line that `other` draws on one side and nowhere
 * else, where `n` is no thicker than a line itself and runs along that side: a divider shows the same
 * as a border and as a fill. The line is at least a pixel thick, as a border is drawn, and each is
 * in the colour it is seen in where one is more faded than the other.
 */
const asDividers = (n: Node, other: Node): [Node, Node] | undefined => {
  const width = Math.min(n.width, n.height);
  if (
    width > LINE ||
    !n.fill?.startsWith("#") ||
    n.border !== undefined ||
    other.fill !== undefined ||
    other.border === undefined
  ) {
    return;
  }
  const sides = linesAround(other).map((line) => line !== "");
  const isAlong = sides.some(
    (isLined, at) => isLined && width === (at % 2 === 0 ? n.height : n.width)
  );
  if (!isAlong || sides.filter(Boolean).length !== 1) {
    return;
  }
  const border = `${Math.max(1, width)} ${n.fill}`;
  const lined: Node = {
    ...n,
    border,
    fill: undefined,
    lines: sides.map((isLined) => (isLined ? border : "")),
  };
  return n.opacity === other.opacity
    ? [lined, other]
    : [withFadedLine(lined), withFadedLine(other)];
};

/** How much of what it is in a box takes that fills it but for a padding. */
const MOST = 0.75;

/** The width up to which a box is a line, which another element's edge may draw, in px. */
const LINE = 4;

/** A colour nothing is seen through. */
const OPAQUE = /^#[\da-f]{6}$/i;
/** Whether `n` covers all of `box`, so nothing behind it is seen: its corners are no rounder. */
const isCovering = (n: Node, box: Node) =>
  (isPhoto(n) || OPAQUE.test(n.fill ?? "")) &&
  n.cutOut !== true &&
  n.radius <= box.radius &&
  n.x <= box.x + 0.5 &&
  n.y <= box.y + 0.5 &&
  n.x + n.width >= box.x + box.width - 0.5 &&
  n.y + n.height >= box.y + box.height - 0.5;

/** Whether `line`, no wider than `LINE`, is drawn where the border of `n` has an edge. */
const isOnEdge = (line: CheckBox, n: CheckBox) => {
  const across = (
    [from, size]: readonly [number, number],
    [start, length]: readonly [number, number]
  ) =>
    [start, start + length].some(
      (edge) => from <= edge + LINE && from + size >= edge - LINE
    );
  const along = (
    [from, size]: readonly [number, number],
    [start, length]: readonly [number, number]
  ) =>
    Math.min(from + size, start + length) - Math.max(from, start) >= size / 2;
  const [x, y] = [
    [line.x, line.width],
    [line.y, line.height],
  ] as const;
  const [nx, ny] = [
    [n.x, n.width],
    [n.y, n.height],
  ] as const;
  return line.width <= LINE
    ? across(x, nx) && along(y, ny)
    : across(y, ny) && along(x, nx);
};

type Length = "height" | "width";

/** Whether `a` and `b` are edge to edge on the way of `len`: beside each other for the width. */
const isNextTo = (a: CheckBox, b: CheckBox, len: Length) => {
  const across = Math.max(a.x - b.x - b.width, b.x - a.x - a.width);
  const down = Math.max(a.y - b.y - b.height, b.y - a.y - a.height);
  const [gap, beside] = len === "width" ? [across, down] : [down, across];
  return Math.abs(gap) <= NEAR && beside < 0;
};

/** Whether a side of `a` runs along the same side of `b`, or the one across from it. */
const isAlongside = (a: CheckBox, b: CheckBox) =>
  [
    { ...a, height: 0 },
    { ...a, height: 0, y: a.y + a.height },
    { ...a, width: 0 },
    { ...a, width: 0, x: a.x + a.width },
  ].some((side) => isOnEdge(side, b));

const LETTER = /[\p{L}\p{N}]/u;
const ICON_FACE = /icon|symbol/;
/** Whether a text is a sign alone, a `×` or an icon font's: it may be the picture of a design. */
const isSign = (n: Node) =>
  n.text !== BLANK && (!LETTER.test(n.text) || ICON_FACE.test(n.fontFamily));

/** Whether `n`, which is no picture, fills `around` up to its border, however wide that is. */
const fillsInside = (around: Node, n: Node) =>
  around.border !== undefined &&
  !isPicture(n) &&
  sameBox(boxAt(insideOf(around)), n);

/** Whether it is an image or another photo that holds nothing, which a frame may be drawn around. */
const isFramable = (n: Node) =>
  (n.tag === "img" || showsPhoto(n)) && n.text === "" && n.kids.length === 0;

/** How wide the line of `n` is in its box on each side: 0 where it is a ring outside it. */
const linesInside = (n: Node): readonly number[] =>
  linesAround(n).map((line) =>
    n.ring?.side === "outside" ? (n.grown ?? 0) : lineWidthOf(line || undefined)
  );

/** The same, where it is widest. */
const lineInside = (n: Node) => Math.max(...linesInside(n));

/** The box inside the line of `n`, or its own where that is a ring outside it. */
const placeInside = (n: Node): CheckBox => {
  const [top = 0, right = 0, bottom = 0, left = 0] = linesInside(n);
  return {
    height: n.height - top - bottom,
    width: n.width - left - right,
    x: n.x + left,
    y: n.y + top,
  };
};

/** Whether two boxes have the very same edges, but for what a browser rounds. */
const isEdgeToEdge = (a: CheckBox, b: CheckBox) =>
  isOfSize(a, b, ROUNDED) &&
  Math.abs(a.x - b.x) <= ROUNDED &&
  Math.abs(a.y - b.y) <= ROUNDED;

/** Whether the line of `frame`, which is the frame of the photo `n`, is over the photo's edge. */
const isOverEdge = (frame: Node, n: Node) =>
  !isEdgeToEdge(placeInside(frame), n);

/** An element without the line it draws. */
const NO_LINE = {
  border: undefined,
  edged: undefined,
  lines: undefined,
  ring: undefined,
} satisfies Partial<Node>;

/** Whether two elements have a line on the same sides. */
const isLinedAlike = (a: Node, b: Node) => {
  const [mine, theirs] = [linesAround(a), linesAround(b)];
  return mine.every((line, at) => (line === "") === (theirs[at] === ""));
};

/** Whether it is words alone, with no box drawn around them. */
const isBareText = (n: Node) => n.text !== "" && !draws(n);

/** Whether nothing of `n` itself is seen: it only wraps what it holds, if anything. */
const isBareWrapper = (n: Node) => n.text === "" && !draws(n) && !isPicture(n);

/** Whether it is a box of one fill, with no line of its own at its edge. */
const isPlainBox = (n: Node) =>
  n.fill !== undefined &&
  n.border === undefined &&
  n.unread === undefined &&
  !isPicture(n);

/** Whether nothing of `n` is seen: it holds nothing, and draws nothing itself. */
const showsNothing = (n: Node) => n.kids.length === 0 && isBareWrapper(n);

/**
 * The element whose line is the frame of the photo `n`: a box that holds it alone, in whatever
 * wraps it, and whose line leaves exactly the photo inside, or is around a box of the size `held`;
 * or one laid over it, the only other thing beside it, whose line is around the photo or along its
 * edge.
 */
const frameOf = (
  nodes: readonly Node[],
  n: Node,
  held?: CheckBox
): Node | undefined => {
  let inner = n;
  let at = nodes[n.parent];
  while (at && at.text === "") {
    const [beside, ...more] = at.kids
      .filter((k) => k !== inner.i)
      .map((k) => nodes[k] as Node)
      .filter((k) => !showsNothing(k));
    if (more.length > 0) {
      return;
    }
    if (beside) {
      const isOverlay =
        beside.i > n.i &&
        beside.border !== undefined &&
        beside.fill === undefined &&
        beside.text === "" &&
        beside.kids.length === 0 &&
        !isPicture(beside);
      return isOverlay &&
        [placeInside(beside), beside].some((box) => isEdgeToEdge(box, n))
        ? beside
        : undefined;
    }
    if (at.border !== undefined) {
      const isAround =
        isEdgeToEdge(placeInside(at), n) ||
        (held !== undefined && isOfSize(at, held, NEAR));
      return !isPicture(at) && isAround ? at : undefined;
    }
    inner = at;
    at = nodes[at.parent];
  }
};

/** How far `inner` is from the box around it, `outer`, on each side from the top around. */
const roomIn = (outer: CheckBox, inner: CheckBox) =>
  insetsOf(outer, span([inner]));

/** The corners of `n` no further than `far` px from those of `around`, either way. */
const cornersMeeting = (around: CheckBox, n: CheckBox, far: number) => {
  const [top = 0, right = 0, bottom = 0, left = 0] = roomIn(around, n).map(
    Math.abs
  );
  return [
    Math.max(top, left),
    Math.max(top, right),
    Math.max(bottom, right),
    Math.max(bottom, left),
  ].map((space) => space <= far);
};

/** The radius `radius` of a corner of `n`, 999 being as round as its shorter side lets it be. */
const pxOf = (radius: number, n: CheckBox) =>
  radius === 999 ? Math.min(n.width, n.height) / 2 : radius;

/** How round the corner `at` of `n` is, from the top left one around. */
const radiusAt = (
  n: CheckBox & Pick<RecordedElement, "corners" | "radius">,
  at: number
) => pxOf(n.corners?.[at] ?? n.radius, n);

/** Whether a radius is one from the least to the most of a range. */
const isWithin = (radius: number, [least, most]: readonly [number, number]) =>
  radius >= least - 0.5 && radius <= most + 0.5;

/** A corner of the photo `n` of `side`, `seen` as its record has it, null for unknown, and as `px`. */
interface CornerSeen {
  readonly n: Node;
  readonly px: number;
  /** The photo's own radius there, outside its line. */
  readonly radius: number;
  readonly seen: number | null;
  readonly side: Side;
}

/** Whether the corners of `inner` follow those of `outer`, which it is `width` px inside of. */
const isConcentric = (outer: Node, inner: Node, width: number) =>
  [0, 1, 2, 3].every((at) => {
    const [around, own] = [outer, inner].map(
      (n) => n.corners?.[at] ?? n.radius
    );
    const inside = around === 999 ? 999 : Math.max(0, (around ?? 0) - width);
    return Math.abs((own ?? 0) - inside) <= NEAR;
  });

/** A filled box of which only a rim is seen around the filled box in it. */
interface Rim {
  readonly inner: Node;
  readonly outer: Node;
  readonly width: number;
}

/** A rim as the border it looks like. */
const borderOf = ({ outer, width }: Rim) =>
  `${Math.round(width * 10) / 10} ${outer.fill}`;

/** Whether `box` is as large as the rim one way, and the other way at least as its inside. */
const isOfRim = ({ inner, outer }: Rim, box: Node) => {
  const isBetween = (side: "height" | "width") =>
    box[side] >= inner[side] - NEAR && box[side] <= outer[side] + NEAR;
  return (
    isBetween("height") &&
    isBetween("width") &&
    (Math.abs(box.height - outer.height) <= NEAR ||
      Math.abs(box.width - outer.width) <= NEAR)
  );
};

/**
 * Whether the colour of `outer` is seen over what is under it as it would be over the fill of
 * `inner`, which a border is drawn on.
 */
const isSeenAsBorder = (nodes: readonly Node[], outer: Node, inner: Node) => {
  if (OPAQUE.test(outer.fill ?? "")) {
    return true;
  }
  // What styles draw behind an element is no node: what is under the element is under it.
  const under = colourAt(drawnUnder(nodes, outer.i < 0 ? inner : outer), outer);
  return (
    under !== undefined &&
    sameColour(
      seenOver(outer.fill, under),
      seenOver(outer.fill, inner.fill ?? "")
    )
  );
};

/**
 * The rim seen of `outer` around `inner`: as wide on every side of it, with corners that follow its
 * own, and nothing else drawn beside the inner.
 */
const rimBetween = (
  nodes: readonly Node[],
  outer: Node,
  inner: Node
): Rim | undefined => {
  // A ring around it is another line, as the one of a focus is.
  const isPlain =
    isPlainBox(inner) &&
    inner.edged === undefined &&
    OPAQUE.test(inner.fill ?? "") &&
    isPlainBox(
      outer.ring?.side === "outside" ? { ...outer, border: undefined } : outer
    );
  if (!isPlain || outer.text !== "" || outer.opacity !== inner.opacity) {
    return;
  }
  const room = roomIn(outer, inner);
  const width = room.reduce((sum, side) => sum + side, 0) / 4;
  if (
    width < 0.5 ||
    room.some((side) => Math.abs(side - width) > Math.min(0.5, width / 2)) ||
    sameColour(outer.fill, inner.fill) ||
    !isConcentric(outer, inner, width)
  ) {
    return;
  }
  // What lies partly over the inner is laid on both, as the dot at an avatar's edge is.
  const isBeside = (n: Node) =>
    roomIn(inner, n).some(
      (side, at) => side >= (at % 2 === 0 ? inner.height : inner.width) - 0.5
    );
  const breaksRim = (k: number): boolean => {
    const n = nodes[k] as Node;
    return (
      n !== inner && ((isSeen(n) && isBeside(n)) || n.kids.some(breaksRim))
    );
  };
  return outer.kids.some(breaksRim) || !isSeenAsBorder(nodes, outer, inner)
    ? undefined
    : { inner, outer, width };
};

/**
 * Whether a box with a line looks like one box with the box `inner` in it: that one has its fill, or
 * fills it where it has none.
 */
const isFilledBy = (lined: Node, inner: Node) =>
  lined.border !== undefined &&
  (lined.fill === undefined
    ? isEdgeToEdge(placeInside(lined), inner)
    : sameColour(lined.fill, inner.fill));

/** Whether the inner box of a rim, laid over the outer, hides what the outer holds before it. */
const isLaidOverMore = (nodes: readonly Node[], { inner, outer }: Rim) =>
  nodes
    .slice(outer.i + 1, inner.i)
    .some((n) => (n.text !== "" || isSeen(n)) && overlap(n, inner) > 0);

/**
 * The rim seen around `inner`: of the box that holds it, in whatever wraps it, or of an empty one
 * just before it.
 */
const rimAround = (nodes: readonly Node[], inner: Node): Rim | undefined => {
  if (!isPlainBox(inner)) {
    return;
  }
  for (let at = inner; at.parent >= 0; at = nodes[at.parent] as Node) {
    // Right before it in the list is its parent, or the last of what the one before it holds.
    const justBefore = nodes[at.i - 1] as Node;
    const around = nodes[at.parent] as Node;
    if (
      justBefore.parent === at.parent &&
      justBefore.kids.length === 0 &&
      draws(justBefore) &&
      isOver(inner, justBefore)
    ) {
      return rimBetween(nodes, justBefore, inner);
    }
    if (!isBareWrapper(around)) {
      return rimBetween(nodes, around, inner);
    }
  }
};

/**
 * The rim one element draws alone: its styles draw the one of its two boxes that is no element, over
 * its fill or behind it.
 */
const rimWithin = (nodes: readonly Node[], n: Node): Rim | undefined => {
  const [at, ...others] = n.unread ?? [];
  if (!at?.fill || others.length > 0 || PICTURES.has(n.tag) || n.cutOut) {
    return;
  }
  const own = { ...n, picture: undefined, unread: undefined };
  const drawn: Node = {
    ...own,
    ...at,
    border: undefined,
    edged: undefined,
    i: -1,
    kids: [],
    radius: Math.max(...(at.corners ?? [0])),
    ring: undefined,
    text: "",
  };
  const isInside = at.width < n.width;
  const rim = isInside
    ? rimBetween(nodes, { ...own, text: "" }, drawn)
    : rimBetween(nodes, drawn, own);
  return rim && { ...rim, [isInside ? "outer" : "inner"]: n };
};

/** The filled box of a lattice, with the cells on it. */
interface Filled {
  readonly box: Node;
  readonly cells: readonly Node[];
  /** The cells with a border of their own, as that around a chosen day is. */
  readonly chosen: ReadonlySet<Node>;
  readonly lattice: Lattice;
  /** What each cell covers beside the line, which the border of a `chosen` one may lie over. */
  readonly places: readonly Bounds[];
  /** What wraps some of the cells in the colour of the line, which is seen between them too. */
  readonly wrappers: readonly Node[];
}

/** The cells on a filled box, and what wraps some of them in its colour. */
interface OnBox {
  readonly cells: readonly Node[];
  /** What else is on it, which its fill shows through or beside. */
  readonly clear: readonly Node[];
  /** What has a fill and a border, as the cell of a chosen day may: one of `clear`, or of `cells`. */
  readonly lined: readonly Node[];
  readonly wrappers: readonly Node[];
}

/** How round one side is at a corner of a lattice: its box, and the cell that is there. */
interface Corner {
  readonly box: number;
  readonly cell: Node | undefined;
  /** Whether neither the cell itself nor what cuts it is round. */
  readonly isSquare: boolean;
  readonly round: number;
  readonly seen: number;
}

/** What the other side draws in the place of a lattice, with borders. */
interface Bordered {
  /** The nearest that holds all its cells. */
  readonly all: Node;
  /** The lines around the cells on each side: the lattice's, and this side's. */
  readonly around: readonly (readonly [string, string])[];
  /** What stands for each of the lattice's cells. */
  readonly cells: readonly (Node | undefined)[];
  /** Those of them with a line of their own. */
  readonly chosen: ReadonlySet<Node>;
  readonly drawers: ReadonlySet<Node>;
  /** The box around the cells, where one is as large as the lattice's. */
  readonly grid: Node | undefined;
  /** The box that has the lattice's line around: its own, or one with a border right around it. */
  readonly holder: Node;
  /** Where some are `chosen`, what is between the cells and what holds them all, as their rows. */
  readonly holders: ReadonlySet<Node>;
  /** The line between the cells. */
  readonly line: string;
}

/** The cells of a lattice as one side has them, with the lines between them and around them. */
interface Latticed {
  readonly around: readonly string[];
  /** What is around all the cells, the innermost first. */
  readonly boxes: readonly Node[];
  /** In the order of the lattice's. */
  readonly cells: readonly (Node | undefined)[];
  readonly lattice: Lattice;
  readonly line: string;
  readonly nodes: readonly Node[];
  /** The line on each open side of the lattice's. */
  readonly open?: readonly string[];
  /** What each cell covers beside the line, where that is not all that is inside its border. */
  readonly places?: readonly (Bounds | undefined)[];
}

/** The boxes around the cells of a grid, the innermost first. */
interface BoxesAround {
  /** What is at their edges, and has no line. */
  readonly beyond: readonly Node[];
  readonly boxes: readonly Node[];
  /** On which sides the innermost has room between its cells and its own edge. */
  readonly hasRoom: readonly boolean[];
}

/** A lattice drawn by borders, whichever boxes have them: the cells, and what holds them. */
interface Lined extends Latticed, BoxesAround {
  /** The cells with a line of their own, as that around a chosen day is. */
  readonly chosen: ReadonlySet<Node>;
  /** What draws the lines, but for the cells and the boxes around them. */
  readonly drawers: ReadonlySet<Node>;
  /** On which sides the line runs along all of the grid, beside a place left empty too. */
  readonly isWhole: readonly boolean[];
  readonly open: readonly string[];
}

/** How round a box is seen at its corners. */
interface CornersSeen {
  readonly corners: readonly number[];
  readonly radius: number;
}

/** The cells of a lattice with what is around them, which may be round at its corners. */
interface Rounded extends Pick<Latticed, "boxes" | "cells" | "lattice"> {}

/** A line as it is written, `1 #d4d4d8`, or `""` where there is none. */
const lineAs = (width: number, colour: string | undefined) =>
  width > 0 && colour ? `${Math.round(width * 10) / 10} ${colour}` : "";

/** How wide the widest line is that either side has in a lattice or around it. */
const widestOf = (sides: readonly Pick<Latticed, "around" | "line">[]) =>
  Math.max(
    ...sides.flatMap(({ around, line }) => [line, ...around]).map(lineWidthOf)
  );

/** How far `a` and `b` lie over each other, the way they do so least. */
const sharedBy = (a: CheckBox, b: CheckBox) =>
  Math.min(
    a.x + a.width - b.x,
    b.x + b.width - a.x,
    a.y + a.height - b.y,
    b.y + b.height - a.y
  );

/**
 * What `n` is to the filled `box` it is on: a cell, more of its line, what wraps some, or neither, as
 * one that is `lined`: filled, with a border.
 */
const kindOn = (box: Node, n: Node) => {
  if (n.opacity !== box.opacity) {
    return "clear";
  }
  if (isPlainBox(n) && n.text === "" && sameColour(n.fill, box.fill)) {
    return "line";
  }
  if (isBareWrapper(n)) {
    return "wrapper";
  }
  if (!OPAQUE.test(n.fill ?? "")) {
    return "clear";
  }
  return n.border === undefined || n.ring ? "cell" : "lined";
};

/** The cells on the filled `box`, in whatever wraps them, and what wraps them in its own colour. */
const cellsOn = (nodes: readonly Node[], box: Node): OnBox => {
  const cells: Node[] = [];
  const clear: Node[] = [];
  const lined: Node[] = [];
  const wrappers: Node[] = [];
  /** What is in the colour of the line and holds no cell. */
  const fillers: Node[] = [];
  /** Whether a cell is on `k`, or is it. */
  const holdsCell = (k: Node, kind: ReturnType<typeof kindOn>): boolean => {
    if (kind === "cell") {
      cells.push(k);
      return true;
    }
    const before = cells.length;
    if (kind === "line" || kind === "wrapper") {
      walk(k);
    }
    return cells.length > before;
  };
  const walk = (n: Node) => {
    for (const kid of n.kids) {
      const k = nodes[kid] as Node;
      const kind = kindOn(box, k);
      const isHolder = holdsCell(k, kind);
      if (!isHolder) {
        clear.push(k);
      }
      if (kind === "line") {
        (isHolder ? wrappers : fillers).push(k);
      } else if (kind === "lined") {
        lined.push(k);
      }
    }
  };
  walk(box);
  // One that is laid over a cell is seen there, and is no more of the line.
  const isOverCell = (n: Node) =>
    [...cells, ...lined].some(
      (cell) => drawnFrom(cell) < drawnFrom(n) && sharedBy(cell, n) > ROUNDED
    );
  wrappers.push(...fillers.filter((n) => !isOverCell(n)));
  return { cells, clear, lined, wrappers };
};

/** Whether so few of `all` cells are `some` that these stand out among them, as chosen days do. */
const standOut = (some: number, all: number) => some * 2 <= all;

/**
 * What is on a box with its `lined` boxes as cells of it, where they stand out among those that have
 * no border. Where most have one they are boxes that stand apart, as cards are.
 */
const withChosen = ({ cells, clear, lined, wrappers }: OnBox) => {
  if (
    lined.length === 0 ||
    !standOut(lined.length, cells.length + lined.length)
  ) {
    return;
  }
  const own = new Set(lined);
  return {
    cells: [...cells, ...lined].sort((a, b) => a.i - b.i),
    clear: clear.filter((n) => !own.has(n)),
    lined,
    wrappers,
  };
};

/** The cells of a filled box that have a border of their own, or a ring in its place. */
const markedOf = ({ cells, chosen }: Pick<Filled, "cells" | "chosen">) =>
  new Set(cells.filter((cell) => chosen.has(cell) || cell.ring));

/** The box of `n` as it is without what it counts of a ring around it. */
const withoutRing = (n: Node): CheckBox => {
  const by = n.grown ?? 0;
  return {
    height: n.height - 2 * by,
    width: n.width - 2 * by,
    x: n.x + by,
    y: n.y + by,
  };
};

/** What a cell covers beside its line: a ring takes no room in it, or beside it. */
const placeBeside = (cell: Node) =>
  boundsOf(cell.ring ? withoutRing(cell) : placeInside(cell));

/**
 * The cells of a box without what is laid over them, as a badge on a grid of plans or an event on
 * the days of a calendar is: each that comes after another and covers a part of it.
 */
const withoutLaidOver = (box: Node, cells: readonly Node[]) => {
  const [from, to] =
    box.width > box.height
      ? (["left", "right"] as const)
      : (["top", "bottom"] as const);
  const all = cells
    .map((cell, i) => ({ cell, i, ...boundsOf(withoutRing(cell)) }))
    .sort((a, b) => a[from] - b[from]);
  const over = new Set<Node>();
  let open: typeof all = [];
  for (const one of all) {
    open = open.filter((o) => o[to] - one[from] > LINE);
    for (const o of open) {
      if (
        Math.min(o.right, one.right) - Math.max(o.left, one.left) > LINE &&
        Math.min(o.bottom, one.bottom) - Math.max(o.top, one.top) > LINE
      ) {
        over.add(o.i > one.i ? o.cell : one.cell);
      }
    }
    open.push(one);
  }
  return over.size > 0 ? cells.filter((cell) => !over.has(cell)) : cells;
};

/**
 * What each of `cells` covers of its lattice's filled box beside the line: all of one but its ring,
 * and of a `chosen` one as much as the others in its row and its column do, as its border may lie
 * inside the cell, over the line around it, or over some of both.
 */
const placesOnFill = (
  cells: readonly Node[],
  chosen: ReadonlySet<Node>
): readonly Bounds[] => {
  const places = cells.map((cell) => boundsOf(withoutRing(cell)));
  if (chosen.size === 0) {
    return places;
  }
  const plain = places.filter((_, i) => !chosen.has(cells[i] as Node));
  const edges = SIDES_AROUND.map((at) => [
    ...new Set(plain.map((place) => sideOf(place, at))),
  ]);
  return cells.map((cell, i) => {
    const own = places[i] as Bounds;
    if (!chosen.has(cell)) {
      return own;
    }
    const widths = linesAround(cell).map(lineWidthOf);
    const over = SIDES_AROUND.map((at) =>
      edges[at]
        ?.map((edge) => -outFrom(own, at, edge))
        .find((by) => by >= -NEAR && by <= LINE)
    );
    // Beside none in its row or its column, a side is as the others are.
    const any = over.find((by) => by !== undefined) ?? 0;
    const [top = 0, right = 0, bottom = 0, left = 0] = over.map((by, at) =>
      widths[at] ? (by ?? any) : 0
    );
    return {
      bottom: own.bottom - bottom,
      left: own.left + left,
      right: own.right - right,
      top: own.top + top,
    };
  });
};

/** Whether the corners of `cell` are square, but where it is at two sides of its box. */
const isSquareInside = (cell: Node, sides: readonly boolean[]) =>
  SIDES_AROUND.every(
    (at) => (sides[at] && sides[(at + 3) % 4]) || radiusAt(cell, at) <= 0.5
  );

/** Whether `box` shows one fill of its own, which cells may leave a line of. */
const mayBeLattice = (box: Node) =>
  box.kids.length > 0 &&
  box.fill !== undefined &&
  box.fill !== "gradient" &&
  box.text === "" &&
  box.unread === undefined &&
  !isPicture(box);

/**
 * The lattice of `box`: its cells cover it but for an even line in its colour. What it shows at
 * `lacking`, where the other side has a cell that it has none for, is not held against it.
 */
const latticeOn = (
  nodes: readonly Node[],
  box: Node,
  { cells, lined, wrappers }: Omit<OnBox, "clear">,
  lacking: readonly Bounds[] = []
): Filled | undefined => {
  const on = new Set(cells);
  const chosen = new Set(lined.filter((n) => on.has(n)));
  const first = cells.find((cell) => !chosen.has(cell));
  if (!(first && isSeenAsBorder(nodes, box, first))) {
    return;
  }
  const places = placesOnFill(cells, chosen);
  const lattice = latticeOf(insideOf(box), places, LINE, { lacking });
  if (!lattice) {
    return;
  }
  const atSides = lattice.atSide.map((at) => new Set(at));
  // Those that stand out may be round, as a chosen day is.
  const marked = markedOf({ cells, chosen });
  const mayBeRound = standOut(marked.size, cells.length);
  const isSquare = cells.every(
    (cell, i) =>
      (mayBeRound && marked.has(cell)) ||
      isSquareInside(
        cell,
        atSides.map((at) => at.has(i))
      )
  );
  // One that reaches further over the line than that and its own border are is larger than its place.
  const isInPlace = cells.every(
    (cell, i) =>
      !chosen.has(cell) ||
      SIDES_AROUND.every((at) => {
        const by = outFrom(places[i] as Bounds, at, sideOf(boundsOf(cell), at));
        const most = Math.max(
          lattice.width,
          lineWidthOf(linesAround(cell)[at])
        );
        return by <= most + ROUNDED;
      })
  );
  return isSquare && isInPlace
    ? { box, cells, chosen, lattice, places, wrappers }
    : undefined;
};

/**
 * What draws a border in the cell `cell` at its edges, inside it or over the line around it, as the
 * button that fills it or a box laid over it does.
 */
const linedWithin = (nodes: readonly Node[], cell: Node): readonly Node[] =>
  cell.kids.flatMap((k) => {
    const n = nodes[k] as Node;
    const isLined =
      n.border !== undefined &&
      SIDES_AROUND.every(
        (at) =>
          Math.abs(outFrom(boundsOf(cell), at, sideOf(boundsOf(n), at))) <=
          LINE + ROUNDED
      );
    return isLined ? [n, ...linedWithin(nodes, n)] : linedWithin(nodes, n);
  });

/** Whether what is in the cell `cell` has a border at its edges on each side that `other` has one. */
const isLinedWithin = (nodes: readonly Node[], cell: Node, other: Node) => {
  const within = linedWithin(nodes, cell);
  return linesAround(other).every(
    (line, at) => line === "" || within.some((n) => linesAround(n)[at])
  );
};

/** Those of `cells` with lines of which none is the line `main` of their grid. */
const chosenAmong = (
  cells: readonly Node[],
  main: string | undefined
): ReadonlySet<Node> =>
  new Set(
    cells.filter((cell) => {
      const lines = linesAround(cell).filter(Boolean);
      return (
        main !== undefined &&
        lines.length > 0 &&
        !lines.some((one) => isSameLine(one, main))
      );
    })
  );

/** What a box with square corners has. */
const SQUARE = { corners: undefined, radius: 0 };

/** How round `box` is, to give to another. */
const cornersOf = ({ corners, radius }: Node) => ({ corners, radius });

/**
 * Leaves out how round `a` and `b` are where that is alike and one of them draws nothing: round
 * corners are told of such a box as well, which cuts what is in it at them.
 */
const squareAlike = (a: Node, b: Node) => {
  const isAlike = SIDES_AROUND.every(
    (at) => Math.abs(radiusAt(a, at) - radiusAt(b, at)) <= 0.5
  );
  if (isAlike && !(draws(a) && draws(b))) {
    Object.assign(a, SQUARE);
    Object.assign(b, SQUARE);
  }
};

/** How round a box is seen that is `radiusOf` a corner at each. */
const cornersBy = (radiusOf: (at: SideAround) => number): CornersSeen => {
  const corners = SIDES_AROUND.map(radiusOf);
  return { corners, radius: Math.max(...corners) };
};

/**
 * The corners of `box`, whose cells draw its line: those of the cells at them, or as it cuts them. One
 * that is `chosen` is as round as it is by itself, and the box there as that `beside` it is.
 */
const cornersOfCells = (
  lattice: Lattice,
  { cells, chosen }: Pick<Bordered, "cells" | "chosen">,
  box: Node,
  beside: Node
) =>
  cornersBy((at) => {
    const cell = cells[cornerCell(lattice, at) ?? -1];
    const ofCell = cell && chosen.has(cell) ? beside : cell;
    return Math.max(
      ofCell ? radiusAt(ofCell, at) : 0,
      box.rounds ? radiusAt(box, at) : 0
    );
  });

/** The line the filled box of a lattice shows on its side `at`, with its own border; none if two. */
const lineOfFill = ({ box, lattice }: Filled, at: SideAround) => {
  const own = linesAround(box)[at] ?? "";
  const room = lattice.around[at] ?? 0;
  if (room > 0 && own && !sameColour(lineColourOf(own), box.fill)) {
    return;
  }
  return room > 0 ? lineAs(room + lineWidthOf(own), box.fill) : own;
};

/** The nearest that holds both `a` and `b`. */
const holderOfBoth = (nodes: readonly Node[], a: Node, b: Node) => {
  let [one, two]: (Node | undefined)[] = [a, b];
  while (one && two && one !== two) {
    if (one.depth >= two.depth) {
      one = nodes[one.parent];
    } else {
      two = nodes[two.parent];
    }
  }
  return one;
};

/** What holds all of `cells`; undefined where nothing does. */
const holderOfAll = (nodes: readonly Node[], cells: readonly Node[]) =>
  cells.reduce<Node | undefined>(
    (both, cell) => both && holderOfBoth(nodes, both, cell),
    cells[0]
  );

/** The lines that lie one on the other from the inside of `n` out on one side, and who draws them. */
interface LinesOut {
  readonly by: readonly Node[];
  readonly colours: readonly string[];
  readonly width: number;
}

/** The lines on the side `at` of `n` and of what holds it with its own at the same edge, in `until`. */
const linesOut = (
  nodes: readonly Node[],
  n: Node,
  at: SideAround,
  until: Node | undefined
): LinesOut => {
  const by: Node[] = [];
  const colours: string[] = [];
  let width = 0;
  let edge: number | undefined;
  for (let k: Node | undefined = n; k && k !== until; k = nodes[k.parent]) {
    const line = linesAround(k)[at] ?? "";
    const own = lineWidthOf(line);
    const inside = sideOf(boundsOf(placeInside(k)), at);
    const over = edge === undefined ? 0 : (edge - inside) * outwards(at);
    if (over < -NEAR || over > own + NEAR) {
      break;
    }
    if (line) {
      by.push(k);
      colours.push(lineColourOf(line) ?? "");
      // A line that reaches over that of what holds it, as a clipped cell's does, is one with it.
      // What is left of that counts from where two borders are of another width.
      const more = own - (over > ROUNDED ? Math.min(own, width, over) : 0);
      width += more > 0.5 ? more : 0;
    }
    edge = sideOf(boundsOf(k), at);
  }
  return { by, colours, width };
};

/** A line that is seen, or `""` where none is, and who draws it. */
interface LineSeen {
  readonly by: readonly Node[];
  readonly line: string;
}

/** Whether lines that lie one on the other are of one colour. */
const isOneColour = (colours: readonly string[]) =>
  colours.every((colour) => sameColour(colour, colours[0]));

/** The line on the side `at` of `n` and beyond it, in `until`; undefined where it has two colours. */
const lineBeyond = (
  nodes: readonly Node[],
  n: Node,
  at: SideAround,
  until: Node | undefined
): LineSeen | undefined => {
  const { by, colours, width } = linesOut(nodes, n, at, until);
  return isOneColour(colours)
    ? { by, line: lineAs(width, colours[0]) }
    : undefined;
};

/**
 * The line between `a` and `b`, on the side `at` of `a`, which the borders of both draw one beside
 * the other or one over the other; undefined where they leave more between them, or two colours.
 */
const lineBetween = (
  nodes: readonly Node[],
  a: Node,
  b: Node,
  at: SideAround
): LineSeen | undefined => {
  const both = holderOfBoth(nodes, a, b);
  const [mine, theirs] = [
    linesOut(nodes, a, at, both),
    linesOut(nodes, b, oppositeOf(at), both),
  ];
  const colours = [...mine.colours, ...theirs.colours];
  const [over, beside] = [
    Math.max(mine.width, theirs.width),
    mine.width + theirs.width,
  ];
  const apart = outFrom(
    boundsOf(placeInside(a)),
    at,
    sideOf(boundsOf(placeInside(b)), oppositeOf(at))
  );
  return isOneColour(colours) &&
    apart <= beside + ROUNDED &&
    apart >= over - ROUNDED
    ? {
        by: [...mine.by, ...theirs.by],
        line: lineAs(apart > over + ROUNDED ? beside : over, colours[0]),
      }
    : undefined;
};

/**
 * The lines between `cells`, which stand for those of the lattice; undefined where there is none in
 * the place of one of its own, or one where it has none.
 */
const seamsSeen = (
  { seams }: Lattice,
  cells: readonly (Node | undefined)[],
  nodes: readonly Node[]
) => {
  const all: LineSeen[] = [];
  for (const { at, first, isLined, second } of seams) {
    const [a, b] = [cells[first], cells[second]];
    if (!(a && b)) {
      continue;
    }
    const seen = lineBetween(nodes, a, b, at);
    if (!seen || isLined !== (seen.line !== "")) {
      return;
    }
    if (isLined) {
      all.push(seen);
    }
  }
  return all;
};

/** Those of `cells` that draw the `line` between them towards none: towards one that is missing. */
const besideNone = (
  { atSide, seams }: Lattice,
  cells: readonly (Node | undefined)[],
  line: string | undefined
) =>
  cells.filter((cell, i): cell is Node =>
    SIDES_AROUND.some(
      (at) =>
        cell !== undefined &&
        isSameLine(linesAround(cell)[at] ?? "", line ?? "") &&
        Boolean(line) &&
        !atSide[at]?.includes(i) &&
        !seams.some(
          (seam) =>
            (seam.at === at && seam.first === i && cells[seam.second]) ||
            (oppositeOf(seam.at) === at &&
              seam.second === i &&
              cells[seam.first])
        )
    )
  );

/** The one line in all of `places`; undefined where they differ. */
const oneLineOf = (places: readonly LineSeen[]) => {
  const line = places[0]?.line ?? "";
  return places.every((o) => isSameLine(o.line, line)) ? line : undefined;
};

/** Whether a border is drawn on a side of `n`: a ring around it is none. */
const hasBorder = (n: Node) => n.border !== undefined && !n.ring;

/** The parts of a table, whose lines are read by themselves. */
const OF_TABLE = new Set(["table", "tbody", "tfoot", "thead", "tr"]);

/** All that `bounds` reach over. */
const boundsAround = (bounds: readonly Bounds[]): Bounds => ({
  bottom: Math.max(...bounds.map((o) => o.bottom)),
  left: Math.min(...bounds.map((o) => o.left)),
  right: Math.max(...bounds.map((o) => o.right)),
  top: Math.min(...bounds.map((o) => o.top)),
});

/** Stands for the line around a lattice on a side where only cells with one of their own are. */
const HIDDEN = "?";

/** Whether a place has one line all through it, or none: `undefined` stands for several. */
const isLineKnown = (line: string | undefined): line is string =>
  line !== undefined;

/** What may be the cells of the grid `box`: those that its rows hold, or what it holds itself. */
const cellsToTry = (nodes: readonly Node[], box: Node) => {
  const kidsOf = (n: Node) => n.kids.map((k) => nodes[k] as Node);
  // A row is as high as the cells in it: one with room in it is a cell that holds something, or a
  // column with fewer cells than the one beside it, each of them drawn, that `mayEnd` above its end.
  const isRow = (n: Node, mayEnd: boolean) => {
    if (n.text !== "" || n.kids.length === 0 || isPicture(n) || n.fill) {
      return false;
    }
    const inside = boundsOf(placeInside(n));
    const held = boundsAround(kidsOf(n).map(boundsOf));
    return (
      Math.abs(held.top - inside.top) <= NEAR &&
      (Math.abs(held.bottom - inside.bottom) <= NEAR ||
        (mayEnd && held.bottom < inside.bottom && kidsOf(n).every(draws)))
    );
  };
  const kids = kidsOf(box);
  const [whole = [], ended = []] = [false, true].map((mayEnd) =>
    kids.filter((n) => isRow(n, mayEnd))
  );
  const inRows = [whole, ended.length > whole.length ? ended : []]
    .filter(
      (rows) =>
        kids.length > 1 &&
        rows.some((n) => hasBorder(n) || kidsOf(n).some(hasBorder))
    )
    .map((rows) => kids.flatMap((k) => (rows.includes(k) ? kidsOf(k) : [k])));
  return [...inRows, kids]
    .flatMap((cells) => {
      const seen = cells.filter((n) => !showsNothing(n));
      return seen.length < cells.length ? [cells, seen] : [cells];
    })
    .map((cells) => withoutLaidOver(box, cells))
    .filter(
      (cells) =>
        cells.length > 1 && !cells.some((n) => isField(n) || isPicture(n))
    );
};

/** The one of `cells` that is all there is in `n`, as in a row with one cell, or that holds it alone. */
const cellAt = (nodes: readonly Node[], n: Node, cells: readonly Node[]) => {
  let inside: Node | undefined = n;
  while (inside && !cells.includes(inside)) {
    inside =
      inside.kids.length === 1 ? nodes[inside.kids[0] as number] : undefined;
  }
  let around: Node | undefined = n;
  while (around && !cells.includes(around)) {
    around = nodes[around.parent];
    if (around?.kids.length !== 1) {
      return inside;
    }
  }
  return inside ?? around;
};

/** The box `n` and those that hold it alone, as a row does with one cell. */
const withLoneRows = (nodes: readonly Node[], n: Node) => {
  const boxes = [n];
  for (let up = nodes[n.parent]; up?.kids.length === 1; ) {
    boxes.push(up);
    up = nodes[up.parent];
  }
  return boxes;
};

/** The lines on the sides of `n` and of the boxes that hold it alone. */
const linesAlone = (nodes: readonly Node[], n: Node) => {
  const boxes = withLoneRows(nodes, n);
  return SIDES_AROUND.map(
    (at) => boxes.map((o) => linesAround(o)[at]).find(Boolean) ?? ""
  );
};

/**
 * The boxes right around `cells`, which `all` holds, out to the last that has a line: each has the
 * one before it at its edges, all the way around.
 */
const boxesAround = (
  nodes: readonly Node[],
  all: Node,
  cells: readonly Node[]
): BoxesAround => {
  const held = boundsAround(cells.map(boundsOf));
  const inside = boundsOf(placeInside(all));
  const boxes = [all];
  for (let n = nodes[all.parent]; n; n = nodes[n.parent]) {
    const own = boundsOf(placeInside(n));
    const edges = boundsOf(boxes.at(-1) as Node);
    if (
      SIDES_AROUND.some(
        (at) => Math.abs(sideOf(own, at) - sideOf(edges, at)) > NEAR
      )
    ) {
      break;
    }
    boxes.push(n);
  }
  const last = boxes.findLastIndex((n) => n.border !== undefined);
  const count = Math.max(1, last + 1);
  return {
    beyond: boxes.slice(count),
    boxes: boxes.slice(0, count),
    hasRoom: SIDES_AROUND.map(
      (at) => outFrom(held, at, sideOf(inside, at)) > NEAR
    ),
  };
};

/** How the boxes of a grid have a line. */
interface LineHad {
  /** Whether what is around the cells has it. */
  readonly isAround: boolean;
  /** Whether a box has it on some of its sides alone, as a cell with a neighbour does. */
  readonly isInPart: boolean;
  /** How many boxes have it. */
  readonly times: number;
}

/** What may draw the line of a grid of cells, and each line that it has. */
interface Drawers extends BoxesAround {
  /** What is between the cells and the box around them, as their rows. */
  readonly holders: ReadonlySet<Node>;
  readonly lines: ReadonlyMap<string, LineHad>;
}

/** What may draw the line of the grid `cells`, which `all` holds. */
const drawersOf = (
  nodes: readonly Node[],
  all: Node,
  cells: readonly Node[]
): Drawers => {
  const holders = new Set<Node>();
  for (const cell of cells) {
    for (let n = nodes[cell.parent]; n && n !== all; n = nodes[n.parent]) {
      holders.add(n);
    }
  }
  const around = boxesAround(nodes, all, cells);
  const lines = new Map<string, LineHad>();
  const add = (own: readonly string[], isAround: boolean) => {
    for (const line of new Set(own.filter(Boolean))) {
      const had = lines.get(line);
      lines.set(line, {
        isAround: isAround || had?.isAround === true,
        isInPart:
          (!isAround && own.some((one) => one !== line)) ||
          had?.isInPart === true,
        times: (had?.times ?? 0) + 1,
      });
    }
  };
  for (const n of around.boxes) {
    add(
      linesAround(n).filter((_, at) => !around.hasRoom[at]),
      true
    );
  }
  for (const n of [...holders, ...cells]) {
    add(linesAround(n), false);
  }
  return { ...around, holders, lines };
};

/**
 * The line that most boxes of a grid have. Of two that as many have it is the one that is on some
 * sides of a cell alone, else the one that more have in `other`, the lines on the other side, or that
 * is around the cells: a cell with a line of its own, as one that is chosen, has it all around.
 */
const mainLineOf = (
  { lines }: Pick<Drawers, "lines">,
  other: Pick<Drawers, "lines">
) => {
  const ranks = [...lines].map(([line, had]) => {
    const theirs = other.lines.get(line);
    const rank = [
      had.times,
      Number(had.isInPart),
      theirs?.times ?? 0,
      Number(had.isAround || theirs?.isAround === true),
    ];
    return { line, rank };
  });
  ranks.sort((a, b) => {
    const at = a.rank.findIndex((n, i) => n !== b.rank[i]);
    return (b.rank[at] ?? 0) - (a.rank[at] ?? 0);
  });
  return ranks[0]?.line;
};

/**
 * Whether a box that holds one of `cells` has a line on some of its sides that is another than the
 * grid's, which may be beside one with a line of its own: no line between two cells is read there.
 */
const isHeldByOther = (
  cells: readonly Node[],
  own: Drawers,
  other: Drawers
) => {
  const main = mainLineOf(own, other);
  return (
    chosenAmong(cells, main).size > 0 &&
    [...own.holders].some((n) => {
      const lines = linesAround(n);
      return (
        lines.includes("") &&
        lines.some((line) => line && !isSameLine(line, main ?? ""))
      );
    })
  );
};

/**
 * What may draw a grid's line, but for the line that most of them have where that is only the one
 * cells have of their own on the other side too, as where two rows of three are chosen. `pairs` are
 * the other side's cells, each with its own of this one. Nothing where what is around the
 * cells has that line too, on the sides that the cells' own is on: the two are not told apart. All
 * of it where another cell has no line left and no row has one: that cell lost its own.
 */
const withoutLineOfChosen = (
  pairs: readonly (readonly [Node, Node])[],
  own: Drawers,
  other: Drawers
): Drawers | undefined => {
  const main = mainLineOf(own, other) ?? "";
  const chosen = chosenAmong(
    pairs.map(([theirs]) => theirs),
    mainLineOf(other, own)
  );
  const hasMain = (n: Node) =>
    linesAround(n).some((line) => line && isSameLine(line, main));
  const withMain = pairs.filter(([, mine]) => hasMain(mine));
  const around = [...own.holders, ...own.boxes];
  const isAround = around.some(hasMain);
  const isRowsLined = [...own.holders].some((n) => n.border);
  const isOfChosen = ([theirs, mine]: readonly [Node, Node]) => {
    const lines = linesAround(mine);
    return isAround
      ? chosen.has(theirs) &&
          linesAround(theirs).every((line, at) => !line === !lines[at])
      : hasMain(theirs) && (isRowsLined || chosen.has(theirs));
  };
  const isLost =
    !isRowsLined &&
    pairs.some(
      ([theirs, mine]) => theirs.border && !(mine.border || hasMain(theirs))
    );
  if (withMain.length === 0 || !withMain.every(isOfChosen)) {
    return own;
  }
  if (isAround) {
    return;
  }
  if (isLost) {
    return own;
  }
  return {
    ...own,
    lines: new Map([...own.lines].filter(([line]) => !isSameLine(line, main))),
  };
};

/** The lattice with what is at the edges of its boxes, and has no line, counted as one of them. */
const withBeyond = (grid: Lined): Lined => ({
  ...grid,
  beyond: [],
  boxes: [...grid.boxes, ...grid.beyond],
});

/** Whether the line around two grids runs all along the same sides, of those that both have one on. */
const isWholeAlike = (drawn: Lined, built: Lined) =>
  SIDES_AROUND.every(
    (at) =>
      !(drawn.around[at] && built.around[at]) ||
      drawn.isWhole[at] === built.isWhole[at]
  );

/** Whether a box around the cells of a lattice has a line further out than they are. */
const isLinedFurtherOut = ({ boxes, hasRoom }: BoxesAround) =>
  boxes.some((n) => linesAround(n).some((line, at) => line && hasRoom[at]));

/**
 * What each of `cells` covers inside the line `main` of its lattice: all of a `chosen` one but that,
 * whose own line lies on it, where none of the `holders`, the boxes that hold the cells, has it.
 */
const placesInLine = (
  cells: readonly Node[],
  chosen: ReadonlySet<Node>,
  main: string,
  holders: ReadonlySet<Node> = new Set()
) => {
  const plain = cells.filter((cell) => !chosen.has(cell));
  const held = boundsAround(cells.map(boundsOf));
  const isLined = (n: Node) => linesAround(n).some(Boolean);
  const isAnyLined = plain.some(isLined) || [...holders].some(isLined);
  // A cell with a line of its own has the grid's where those at the same edge have it, or any has;
  // where no other has a line, as beside the last of two, its own is all that is between them.
  const isLinedAt = (cell: Node, at: SideAround) => {
    const edge = sideOf(boundsOf(cell), at);
    if (!isAnyLined) {
      return Math.abs(sideOf(held, at) - edge) > ROUNDED;
    }
    const beside = plain.filter(
      (n) => Math.abs(sideOf(boundsOf(n), at) - edge) <= ROUNDED
    );
    return (beside.length > 0 ? beside : plain).some((n) => linesAround(n)[at]);
  };
  return cells.map((cell) => {
    if (!chosen.has(cell)) {
      return boundsOf(placeInside(cell));
    }
    return cell.ring
      ? boundsOf(withoutRing(cell))
      : insideOf({
          ...cell,
          lines: linesAround(cell).map((own, at) =>
            own && isLinedAt(cell, at as SideAround) ? main : ""
          ),
        });
  });
};

/**
 * The lattice that `cells`, which `all` holds, are with the lines between and around them, whichever
 * boxes have these as borders: `own` is what may draw them, and `other` the same on the other side.
 * None where a line is not the same all through it, or where cells leave more between them, are round
 * inside it or each have a border beside the next one's.
 */
const linedGrid = (
  nodes: readonly Node[],
  all: Node,
  cells: readonly Node[],
  own: Drawers,
  other: Drawers
): Lined | undefined => {
  const { beyond, boxes, hasRoom, holders } = own;
  const main = mainLineOf(own, other);
  if (!main) {
    return;
  }
  const chosen = chosenAmong(cells, main);
  // A row's line is beside its cells here: `isHeldByOther` leaves out the grids where it is another.
  const insides = placesInLine(cells, chosen, main);
  const lattice = latticeOf(boundsAround(insides), insides, LINE, {
    mayEnd: true,
  });
  if (!lattice) {
    return;
  }
  const isPlain = (i: number) => !chosen.has(cells[i] as Node);
  const ends = lattice.atSide.map(
    (atSide, at) =>
      new Set([
        ...atSide,
        ...lattice.open.flatMap((o) => (o.at === at ? o.cell : [])),
      ])
  );
  const seams = seamsSeen(
    {
      ...lattice,
      seams: lattice.seams.filter(
        ({ first, second }) => isPlain(first) && isPlain(second)
      ),
    },
    cells,
    nodes
  );
  // Where each line between two cells is beside a chosen one, it is that of the others.
  const line = seams && (seams.length > 0 ? oneLineOf(seams) : main);
  if (
    !line ||
    seams.some(
      (seam) =>
        lineWidthOf(seam.line) >
        Math.max(...seam.by.map((n) => lineWidthOf(n.border))) + 0.5
    ) ||
    !cells.every((cell, i) =>
      isSquareInside(
        cell,
        ends.map((at) => at.has(i))
      )
    )
  ) {
    return;
  }
  const drawers = new Set(seams.flatMap(({ by }) => by));
  if (seams.length === 0) {
    for (const n of holders) {
      if (n.border !== undefined) {
        drawers.add(n);
      }
    }
  }
  const until = nodes[boxes.at(-1)?.parent ?? -1];
  const around = lattice.atSide.map((atSide, at) => {
    const plain = atSide.filter(isPlain).map((i) => cells[i] as Node);
    const end = hasRoom[at] ? all : until;
    const seen = plain.flatMap(
      (cell) => lineBeyond(nodes, cell, at as SideAround, end) ?? []
    );
    const read = new Set(seen.flatMap(({ by }) => by));
    for (const n of read) {
      drawers.add(n);
    }
    if (plain.length === 0) {
      return lineBeyond(nodes, all, at as SideAround, end)?.line || HIDDEN;
    }
    // One further in than the edges of the cells is not among the lines read from them.
    const isUnread =
      !hasRoom[at] && boxes.some((n) => linesAround(n)[at] && !read.has(n));
    return isUnread || seen.length < plain.length ? undefined : oneLineOf(seen);
  });
  const open = lattice.open.map(({ at, cell }) => {
    const seen = lineBeyond(nodes, cells[cell] as Node, at, all);
    for (const n of seen?.by ?? []) {
      drawers.add(n);
    }
    return seen?.line;
  });
  if (!(around.every(isLineKnown) && open.every(isLineKnown))) {
    return;
  }
  const box = boundsAround(insides);
  return {
    around,
    beyond,
    boxes,
    cells,
    chosen,
    drawers: new Set(
      [...drawers].filter((n) => !(cells.includes(n) || boxes.includes(n)))
    ),
    hasRoom,
    isWhole: SIDES_AROUND.map(
      (at) =>
        boxes.some((n) => linesAround(n)[at]) ||
        isMet(
          box,
          at,
          (lattice.atSide[at] ?? []).map((i) => insides[i] as Bounds),
          LINE
        )
    ),
    lattice,
    line,
    nodes,
    open,
  };
};

/** Where `n` comes in the order its side is drawn in. */
const drawnFrom = (n: Node) => n.drawnAt ?? n.i;

/**
 * What of `around`, all that is around `n` from the nearest out, may cut it. What is placed is cut
 * only by what it is placed in, and by what holds that; what is `pinned` by nothing around it.
 */
const holdingOf = (
  n: Node,
  around: readonly Node[],
  records: readonly RecordedElement[]
) => {
  const recordOf = (one: Node) => records[drawnFrom(one)];
  let isOut = recordOf(n)?.placed === true;
  let isLoose = recordOf(n)?.pinned === true;
  return around.filter((one) => {
    const r = recordOf(one);
    if (isLoose || (isOut && (r?.level === undefined || r.passes))) {
      return false;
    }
    isOut = r?.placed === true;
    isLoose = r?.pinned === true;
    return true;
  });
};

/** What is drawn under `n` in `nodes`, before it. */
const drawnUnder = (nodes: readonly Node[], n: Node) =>
  nodes.slice(0, drawnFrom(n));

/**
 * The elements drawn at `n`'s place showing the same texts: `n`, the wrappers around it, and the
 * one element inside it at that place, outermost first.
 */
const stackOf = (
  nodes: readonly Node[],
  texts: readonly ReadonlySet<number>[],
  n: Node
): Node[] => {
  const up: Node[] = [];
  let at = n;
  for (;;) {
    const parent = nodes[at.parent];
    if (
      !(
        parent &&
        sameBox(parent, n) &&
        sameSet(texts[parent.i] as Set<number>, texts[n.i] as Set<number>)
      )
    ) {
      break;
    }
    up.push(parent);
    at = parent;
  }
  const down: Node[] = [];
  at = n;
  for (;;) {
    const only = at.kids.length === 1 ? nodes[at.kids[0] as number] : undefined;
    if (
      only?.text !== "" ||
      !sameBox(only, n) ||
      !sameSet(texts[only.i] as Set<number>, texts[n.i] as Set<number>)
    ) {
      break;
    }
    down.push(only);
    at = only;
  }
  return [...up.reverse(), n, ...down];
};

/**
 * The colour seen at the middle of `box`, of what `nodes` draw one over the other on a white page;
 * undefined where it is a picture's.
 */
const colourAt = (nodes: readonly Node[], box: CheckBox) => {
  let seen: string | undefined = "#ffffff";
  for (const o of nodes.filter((n) => isOver(box, n))) {
    if (isPicture(o)) {
      seen = undefined;
    } else if (o.fill !== undefined) {
      seen = seenOver(o.fill, seen ?? "");
    }
  }
  return seen;
};

/** How high each band is that `acrossOf` sorts a page into. */
const BAND = 64;

/**
 * Finds what of `nodes` is drawn at the height of the middle of a box, in their order: all that can
 * be over that, or cover the box, without the whole page being read for each.
 */
const acrossOf = (nodes: readonly Node[]) => {
  const bands = new Map<number, Node[]>();
  for (const n of nodes) {
    const last = Math.floor((n.y + n.height) / BAND);
    for (let k = Math.floor(n.y / BAND); k <= last; k += 1) {
      const band = bands.get(k);
      if (band) {
        band.push(n);
      } else {
        bands.set(k, [n]);
      }
    }
  }
  return (box: CheckBox): readonly Node[] =>
    bands.get(Math.floor((box.y + box.height / 2) / BAND)) ?? [];
};

/** How far inside `outer`, out to the ring around it, the line of `n` starts, where farthest. */
const depthIn = (outer: Node, n: Node) => {
  const [a, b] = [outer, n].map((o) => {
    const by = ringAround(o);
    return [o.x - by, o.y - by, o.x + o.width + by, o.y + o.height + by];
  }) as [number[], number[]];
  return Math.max(...a.map((edge, k) => Math.abs((b[k] ?? 0) - edge)));
};

/**
 * The colours `lines` show, outermost first, and how wide each is: lines of one colour that touch
 * are one, a line over another counts once, and one with a gap before it is by itself.
 */
const bandsOf = (lines: readonly DrawnLine[]) => {
  const bands: { end: number; line: string | undefined; width: number }[] = [];
  for (const { border, line, n } of lines) {
    const own = lineWidthOf(border);
    const start = depthIn(lines[0]?.n ?? n, n);
    const last = bands.at(-1);
    const over = last ? Math.round(last.end - start) : 0;
    if (last && over >= 0 && sameColour(last.line, line)) {
      last.width += Math.max(0, own - over);
      last.end = Math.max(last.end, start + own);
    } else {
      bands.push({ end: start + own, line, width: own });
    }
  }
  return bands;
};

/** Whether two rows of lines, one inside the other, show the same colours as wide. */
const isDrawnAlike = (
  mine: readonly DrawnLine[],
  theirs: readonly DrawnLine[]
) => {
  const [a, b] = [bandsOf(mine), bandsOf(theirs)];
  return (
    a.length === b.length &&
    a.every(({ line, width }, k) => {
      const other = b[k];
      return sameColour(line, other?.line) && width === other?.width;
    })
  );
};

/** Whether `fill` drawn over the colour `under` leaves that colour seen. */
const isFilledAs = (fill: string | undefined, under: string | undefined) =>
  under !== undefined && sameColour(seenOver(fill, under), under);

/** What a stack shows: the fill on top, the outermost border, and the corners of what is drawn. */
const lookOf = (stack: readonly Node[]) => {
  const fill = [...stack].reverse().find((n) => n.fill !== undefined)?.fill;
  const border = stack.find((n) => n.border !== undefined)?.border;
  const drawn = stack.filter(draws);
  const radius = Math.max(0, ...drawn.map((n) => n.radius));
  return { border, fill, radius };
};

/** What a stack's boxes show: the fill a mask cuts to an icon's shape is no box's. */
const boxLookOf = (stack: readonly Node[]) =>
  lookOf(stack.map((n) => (n.cutOut ? { ...n, fill: undefined } : n)));

/**
 * The one colour `pictures` are seen in, or `gradient`, or `none` when they paint nothing;
 * undefined when there is no picture, one is not read or they are in several.
 */
const inkOf = (pictures: readonly Node[]) => {
  const [first, ...others] = pictures.map((n) => (n.cutOut ? n.fill : n.ink));
  return others.every((ink) => sameColour(ink, first)) ? first : undefined;
};

/** A face named by its first word, so `Inter Variable` is `Inter`. */
const faceOf = (family: string) =>
  family.replace(/[^a-z0-9 ]/g, "").split(" ")[0] ?? "";

const round = (n: number) => String(Math.round(n));

const sizeOf = (n: CheckBox) => `${round(n.width)}×${round(n.height)}`;

/** What a line says `n` is in the box `around` it, and its size and its place there. */
const describedIn = (n: Node, around: CheckBox) => ({
  place: `${sizeOf(n)} at ${round(n.x - around.x)}, ${round(n.y - around.y)}`,
  what: `a ${isPicture(n) ? "picture" : "box"} in it`,
});

/** Whether one key comes before another, field by field. */
const before = (a: readonly number[], b: readonly number[]) => {
  for (let k = 0; k < a.length; k += 1) {
    if ((a[k] as number) !== (b[k] as number)) {
      return (a[k] as number) < (b[k] as number);
    }
  }
  return false;
};

/** The edges of what `boxes` cover. */
const span = (boxes: readonly CheckBox[]) => ({
  bottom: Math.max(...boxes.map((n) => n.y + n.height)),
  left: Math.min(...boxes.map((n) => n.x)),
  right: Math.max(...boxes.map((n) => n.x + n.width)),
  top: Math.min(...boxes.map((n) => n.y)),
});
type Span = ReturnType<typeof span>;

/** The box whose edges are those of `u`. */
const boxAt = (u: Span): CheckBox => ({
  height: u.bottom - u.top,
  width: u.right - u.left,
  x: u.left,
  y: u.top,
});

/** The space `n` leaves around what covers `u`, by side as `SIDE_NAMES` has them. */
const insetsOf = (n: CheckBox, u: Span) => [
  u.top - n.y,
  n.x + n.width - u.right,
  n.y + n.height - u.bottom,
  u.left - n.x,
];

/** Whether the space around their words differs in two fields: it is padding one of them has. */
const isPaddedOtherwise = (d: Node, b: Node) => {
  const [mine, theirs] = [d, b].map((n) => {
    const [top, right, bottom, left] = insetsOf(n, span([n.words ?? n])) as [
      number,
      number,
      number,
      number,
    ];
    return [left, right, n.tag === "textarea" ? top : (top - bottom) / 2];
  }) as [number[], number[]];
  return mine.some((space, at) => Math.abs(space - (theirs[at] ?? 0)) > NEAR);
};

/** What comes before the first of `nodes` that is `stop`. */
const upTo = (nodes: readonly Node[], stop: (n: Node) => boolean) => {
  const at = nodes.findIndex(stop);
  return at < 0 ? nodes : nodes.slice(0, at);
};

/** Where `b` would be, drawn around `theirs` as the design draws `d` around `mine`. */
const placeAround = (d: Node, b: Node, mine: Span, theirs: Span): Node => ({
  ...b,
  height: d.height + theirs.bottom - theirs.top - (mine.bottom - mine.top),
  width: d.width + theirs.right - theirs.left - (mine.right - mine.left),
  x: d.x + theirs.left - mine.left,
  y: d.y + theirs.top - mine.top,
});

/** A way across the page: where a box starts and how long it is there, and the side it starts at. */
const HORIZONTAL = { len: "width", pos: "x", start: 3 } as const;
const VERTICAL = { len: "height", pos: "y", start: 0 } as const;
type Way = typeof HORIZONTAL | typeof VERTICAL;

/** A box in the design and where the build has it. */
interface Places {
  readonly mine: CheckBox;
  readonly theirs: CheckBox;
}

/** What of a box is held to its place along a way: its start (0), its middle or its end (1). */
const START = 0;
const MIDDLE = 0.5;
const END = 1;
const ANYWHERE = [START, MIDDLE, END];
/** What of a text its words are held by, by the side they are set at. */
const POINTS = { center: MIDDLE, right: END } as const;

/** How far along `way` the build has `thing` from its place in `box`, by the nearest of `points`. */
const movedIn = (
  box: Places,
  thing: Places,
  { len, pos }: Way,
  points: readonly number[]
) => {
  const at = (n: CheckBox, of: CheckBox, point: number) =>
    n[pos] - of[pos] + point * (n[len] - of[len]);
  return points
    .map(
      (point) =>
        at(thing.theirs, box.theirs, point) - at(thing.mine, box.mine, point)
    )
    .reduce((least, off) => (Math.abs(off) < Math.abs(least) ? off : least));
};

/** How far a thing is from its place, by `offs` from the boxes around it: 0 where one has it there. */
const offAmong = (offs: readonly number[]) =>
  offs.some((off) => Math.abs(off) <= NEAR) ? 0 : (offs[0] as number);

/** The space between two things in a row where a text is one of them (`besideWords`). */
interface Beside {
  /** The design's space with what the build adds to the one that says what is wrong. */
  readonly build: number;
  readonly design: number;
  readonly isInPlace: boolean;
  readonly isLeftOver: boolean;
  /** Whether the elements themselves are as far apart as in the design. */
  readonly isOwnAlike: boolean;
}

/** A thing `k` that is `off` further along a way than its place, held there by its end or not. */
interface Moved {
  readonly isAtEnd: boolean;
  readonly k: number;
  readonly off: number;
}

/** What a child of a group is held by along a way: its boxes, and how far each point has gone. */
interface Shift {
  readonly boxes: readonly Places[];
  /** How far its start has gone from that of the group, and its end from the group's. */
  readonly ends: readonly [number, number];
  /** Whether it is at its place in a box around a group whose own box is seen nowhere. */
  readonly isAtOuter: boolean;
  /** Whether only the start of the group says where it is, as the build has it of another size. */
  readonly isFromStart: boolean;
  readonly k: number;
  /** How far the build has it from its place in the group, by each of its points. */
  readonly offs: readonly number[];
}

/** The children of a group along a way: how far all of them moved, and which moved by themselves. */
interface Placing {
  readonly by: number;
  /** Whether each is at its place and as large as in the design, in a group that is so too. */
  readonly isAsDrawn: boolean;
  readonly moved: ReadonlySet<number>;
}

/** What a move or another size changes. */
const geometric = new Set<DifferenceKind>(["size", "inset", "gap"]);

/** The way a layer lays out what it holds, if it does. */
const directionOf = (layer: DesignLayer | undefined) => {
  if (layer?.type === "page") {
    return layer.direction === "row" ? "row" : "column";
  }
  return layer?.type === "row" || layer?.type === "column"
    ? layer.type
    : undefined;
};

/**
 * The sides of a stack whose space is free, handed out by its alignment rather than set: a row
 * aligned to its start has its free space at its right.
 */
const freeSides = (layer: DesignLayer | undefined): Set<number> => {
  const direction = directionOf(layer);
  if (!(layer && direction)) {
    return new Set();
  }
  const row = direction === "row";
  // Each axis' start and end side: a row's main axis is left to right.
  const main = row ? { end: 1, start: 3 } : { end: 2, start: 0 };
  const cross = row ? { end: 2, start: 0 } : { end: 1, start: 3 };
  const free = new Set<number>();
  const align = layer.align ?? "start";
  if (align === "start" || align === "center" || align === "around") {
    free.add(main.end);
  }
  if (align === "end" || align === "center" || align === "around") {
    free.add(main.start);
  }
  const crossAlign = layer.crossAlign ?? "stretch";
  if (
    crossAlign === "start" ||
    crossAlign === "baseline" ||
    crossAlign === "center"
  ) {
    free.add(cross.end);
  }
  if (crossAlign === "end" || crossAlign === "center") {
    free.add(cross.start);
  }
  return free;
};

/** One of the two, the design or the build, and what each of its elements is in the other. */
interface Side {
  readonly matched: ReadonlyMap<number, number>;
  readonly nodes: readonly Node[];
  readonly texts: readonly ReadonlySet<number>[];
}

/** A row of one of the two, and what draws its box there: the row itself is the last. */
interface DrawnRow {
  readonly side: Side;
  readonly stack: readonly Node[];
}

interface Found {
  /** The design element it is on, or that the build shows an extra text, box or picture in. */
  readonly at: number;
  readonly build: string;
  readonly buildAt?: number;
  /** Set for a knock-on: the difference it follows from. */
  cause?: Found;
  readonly design: string;
  readonly kind: DifferenceKind;
  /** Of an inset, the room under it in the build that the layout leaves, which it does not count. */
  readonly left?: number;
  /** Of a gap, how much more each space is in the build, and the end side it is towards. */
  readonly moves?: readonly { readonly more: number; readonly side: End }[];
  /** Of the space beside one thing in the box, that has moved by itself: its design element. */
  readonly of?: number;
  /** Of the place of a layer in the group that places it: the group's design element. */
  readonly ofGroup?: number;
  /** Of the looks or the size of a part of a component: the part, as a line names it. */
  readonly part?: string;
  /** Of an inset, its side: 0 the top, then clockwise. */
  readonly side?: number;
  /** Of a gap, where the build leaves each space that is not the design's. */
  readonly spaces?: readonly CheckBox[];
  readonly stretch?: Stretch;
  /** Of a border, how much wider it is in the build on each side, where it differs there. */
  readonly takes?: readonly number[];
  readonly text?: string;
  readonly what: string;
}

/** The space inside a box on one side, on each side, and the room the layout leaves in the build's. */
interface Spaces {
  readonly built: number;
  readonly drawn: number;
  readonly left: number;
}

/**
 * What a box lays out in both, by the lines it is on, each from its start: one line but where a row
 * breaks. `isFromRight` where the design writes each line of a row from its right. `around` is what
 * is on none of them, as the build has the others in it.
 */
interface Laid {
  readonly around: ReadonlySet<number>;
  readonly build: readonly (readonly number[])[];
  readonly design: readonly (readonly number[])[];
  readonly isFromRight: boolean;
}

/** What is laid out in the design's order and the build's, each line read one way: 1 from its left. */
interface Reading {
  readonly built: readonly number[];
  readonly drawn: readonly number[];
  readonly way: number;
}

/** Children the build shows in another order: the difference saying so, and them in each order. */
interface Reordered {
  readonly buildOrder: readonly number[];
  readonly designOrder: readonly number[];
  readonly difference: Found;
}

/** What the elements drawn at one place show on each side, and their borders' difference if any. */
interface Looks {
  border?: Found;
  readonly built: readonly Node[];
  readonly mine: ReturnType<typeof lookOf>;
  readonly stack: readonly Node[];
  readonly theirs: ReturnType<typeof lookOf>;
}

/** What two stacks show, as it is compared: `corners` where theirs are to be held to each other. */
interface HeldLooks extends Pick<Looks, "mine" | "theirs"> {
  readonly corners: boolean;
  /** Their icons' colours, under the word a difference between them is listed by. */
  readonly ink?: {
    readonly build: string;
    readonly design: string;
    readonly what: "colour" | "fill";
  };
}

/** A check, and which element of the build stands for one of the design, by their places. */
interface PairedCheck extends BuildCheck {
  readonly pair: ReadonlyMap<number, number>;
}

/** An element with something around its `box`, which is `off` further out where a gap sets it off. */
interface Shadowed {
  readonly box: CheckBox;
  readonly n: Node;
  readonly off: number;
  readonly shadow: BoxShadow;
}

/** An element with a ring beside a border, its own or that of a box at its place, or off its box. */
interface Ringed extends Shadowed {
  readonly colour: string;
  /** The ring as a line names it, `2 #2563eb`. */
  readonly line: string;
  /** How wide the line seen there is: the ring, with a border in its colour. */
  readonly total: number;
}

/** How much taller than a field the box that frames it may be, and how tall a toggle is. */
const FRAME = 32;
/** How far from what is behind it, on each channel, a line is where it is hardly seen. */
const FAINT = 32;
const WHITE = "#ffffff";
/** Whether a colour is hardly seen beside the one `behind` it. */
const isHardlySeen = (seen: string | undefined, behind: string | undefined) =>
  seen !== undefined &&
  behind !== undefined &&
  channels(seen).every(
    (v, k) => Math.abs(v - (channels(behind)[k] ?? 0)) < FAINT
  );
/** What is a field whatever its tag: one that shows its value, and one that is on or off. */
const FIELDS = new Set(["combobox", "searchbox", "spinbutton", "textbox"]);
const TOGGLES = new Set(["checkbox", "radio", "switch"]);
/** What is pressed, by its tag or its role, but for a tab, and how tall one that is no card may be. */
const PRESSED = new Set(["a", "button", "link", "menuitem", "summary"]);
const PRESSED_TALL = 56;
/** How far from a box, in px, the one drawn around it for its ring may be. */
const SET_OFF = 8;

/** Finds which of `all` have each edge within `off` of a box's, without reading them all for each. */
const atEdgesOf = <T extends CheckBox>(all: readonly T[]) => {
  const bands = new Map<number, T[]>();
  for (const one of all) {
    const at = Math.floor(one.y / BAND);
    bands.set(at, [...(bands.get(at) ?? []), one]);
  }
  return (box: CheckBox, off: number): readonly T[] => {
    const first = Math.floor((box.y - off) / BAND);
    const last = Math.floor((box.y + off) / BAND);
    return Array.from({ length: last - first + 1 }, (_, k) =>
      (bands.get(first + k) ?? []).filter((o) => isAtEdges(o, box, off))
    ).flat();
  };
};

/** The box around all of `held`. */
const boxOfAll = (held: readonly { readonly box: CheckBox }[]) =>
  boxAt(span(held.map(({ box }) => box)));

/**
 * `all` in runs, down for `y` and across for `x`: of boxes as large the other way, at one place
 * there, each that touches the one before it is in a run with it.
 */
const runsOf = <T extends { readonly box: CheckBox }>(
  all: readonly T[],
  axis: "x" | "y"
): readonly (readonly T[])[] => {
  const [size, across, wide] =
    axis === "y"
      ? (["height", "x", "width"] as const)
      : (["width", "y", "height"] as const);
  const lanes = new Map<string, T[]>();
  for (const one of all) {
    const key = `${Math.round(one.box[across])} ${Math.round(one.box[wide])}`;
    const lane = lanes.get(key);
    if (lane) {
      lane.push(one);
    } else {
      lanes.set(key, [one]);
    }
  }
  return [...lanes.values()].flatMap((lane) => {
    const runs: T[][] = [];
    for (const one of lane.sort((a, b) => a.box[axis] - b.box[axis])) {
      const last = runs.at(-1)?.at(-1)?.box;
      if (last && Math.abs(one.box[axis] - last[axis] - last[size]) <= NEAR) {
        runs.at(-1)?.push(one);
      } else {
        runs.push([one]);
      }
    }
    return runs;
  });
};

/**
 * Those of `all` that touch in a column, in a row, or in rows that touch: the most come last, which
 * is what one that is in several is taken to be in.
 */
const togetherIn = (
  all: readonly Shadowed[]
): readonly (readonly Shadowed[])[] => {
  const rows = runsOf(all, "x");
  const grids = runsOf(
    rows.map((held) => ({ box: boxOfAll(held), held })),
    "y"
  ).map((run) => run.flatMap(({ held }) => held));
  return [...runsOf(all, "y"), ...rows, ...grids]
    .filter(({ length }) => length > 1)
    .sort((a, b) => a.length - b.length);
};

/**
 * The level of what is painted in the order of the page: under what is placed at 0 or at none, over
 * what is placed below 0.
 */
const IN_ORDER = -0.5;
/** How high what has the `levels` is painted, from its own to that of the outermost around it. */
const levelIn = (levels: readonly RecordedElement["level"][]) => {
  if (levels.includes("top")) {
    return Number.POSITIVE_INFINITY;
  }
  return (
    levels.findLast((level) => typeof level === "number") ??
    (levels.includes("auto") ? 0 : IN_ORDER)
  );
};

/** The strips 1 px wide just outside `box`, one on each side, as `SIDES_AROUND` has them. */
const stripsBeside = ({ box, n }: Shadowed): readonly Node[] => {
  const { bottom, left, right, top } = boundsOf(box);
  const flat = { ...n, height: 1, radius: 0, width: box.width, x: left };
  const high = { ...n, height: box.height, radius: 0, width: 1, y: top };
  return [
    { ...flat, y: top - 1 },
    { ...high, x: right },
    { ...flat, y: bottom },
    { ...high, x: left - 1 },
  ];
};

/** What is `left` to be seen of the box of `n` by what cuts it, and how round its corners are. */
interface Left {
  readonly corners: readonly number[];
  readonly left: CheckBox;
  readonly n: Node;
}

/** The two sides of a box that meet at each of its corners, from the top left one around. */
const CORNER_SIDES = [
  ["top", "left"],
  ["top", "right"],
  ["bottom", "right"],
  ["bottom", "left"],
] as const;
/** The corners of a box at its start and at its end, on the side of it that `strip` lies along. */
const cornersAlong = (left: CheckBox, strip: CheckBox, isFlat: boolean) => {
  if (isFlat) {
    const isAbove = strip.y < left.y + left.height / 2;
    return isAbove ? ([0, 1] as const) : ([3, 2] as const);
  }
  const isBefore = strip.x < left.x + left.width / 2;
  return isBefore ? ([0, 3] as const) : ([1, 2] as const);
};

/** Whether those of `over` cover the whole of `strip`, one alone or several side by side. */
const areCovering = (over: readonly Left[], strip: Node) => {
  const isFlat = strip.width > strip.height;
  const [axis, size, beside, deep] = isFlat
    ? (["x", "width", "y", "height"] as const)
    : (["y", "height", "x", "width"] as const);
  const end = strip[axis] + strip[size];
  const middle = strip[beside] + strip[deep] / 2;
  const parts = over.map(({ corners, left, n }) => {
    const deepIn = Math.min(
      middle - left[beside],
      left[beside] + left[deep] - middle
    );
    // How much of the strip's end a round corner leaves bare.
    const [first, last] = cornersAlong(left, strip, isFlat).map((at) => {
      const curve = corners[at] ?? 0;
      const rest = Math.min(Math.max(curve - deepIn, 0), curve);
      return curve - Math.sqrt(curve ** 2 - rest ** 2);
    }) as [number, number];
    return {
      drawn: { ...n, ...left, corners: undefined, radius: 0 },
      from: Math.max(left[axis] + first, strip[axis]),
      to: Math.min(left[axis] + left[size] - last, end),
    };
  });
  let covered = strip[axis];
  for (const { drawn, from, to } of parts.sort((a, b) => a.from - b.from)) {
    if (
      from <= covered + NEAR &&
      to > covered &&
      isCovering(drawn, { ...strip, [axis]: from, [size]: to - from })
    ) {
      covered = to;
    }
  }
  return covered >= end - NEAR;
};

/** The two sides compared as `compared` reads what is `inSight` of them. */
const checkSides = (
  inSight: ReturnType<typeof seenRecordsOf>,
  compared: Sides,
  layers: DesignLayers
): PairedCheck => {
  const D = nodesOf(compared.design);
  const B = nodesOf(compared.build);
  const dTexts = textsOf(D);
  const bTexts = textsOf(B);
  /** Design element → build element. */
  const pair = new Map<number, number>();
  /** Build elements paired, to a design element. */
  const taken = new Map<number, number>();
  const inDesign: Side = { matched: pair, nodes: D, texts: dTexts };
  const inBuild: Side = { matched: taken, nodes: B, texts: bTexts };
  const found: Found[] = [];
  const take = (d: number, b: number) => {
    pair.set(d, b);
    taken.set(b, d);
  };

  const ancestors = (nodes: readonly Node[], n: Node) => {
    const out: number[] = [];
    for (let at = n.parent; at >= 0; at = nodes[at]?.parent ?? -1) {
      out.push(at);
    }
    return out;
  };

  // Texts written once on both sides.
  const byText = (nodes: readonly Node[]) => {
    const map = new Map<string, Node[]>();
    for (const n of nodes) {
      if (n.text !== "") {
        map.set(n.text, [...(map.get(n.text) ?? []), n]);
      }
    }
    return map;
  };
  const dByText = byText(D);
  const bByText = byText(B);
  const pairOnce = () => {
    for (const [text, ds] of dByText) {
      const bs = bByText.get(text) ?? [];
      if (ds.length === 1 && bs.length === 1) {
        take((ds[0] as Node).i, (bs[0] as Node).i);
      }
    }
  };
  pairOnce();
  const anchors = [...pair].map(
    ([d, b]) => [D[d] as Node, B[b] as Node] as const
  );

  // Texts written more than once, by their place beside the nearest anchor of their box.
  const anchorOf = (d: Node) => {
    if (anchors.length === 0) {
      return;
    }
    const mine = ancestors(D, d);
    let best: (typeof anchors)[number] | undefined;
    let bestKey = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
    for (const a of anchors) {
      const theirs = new Set(ancestors(D, a[0]));
      const shared = mine.findIndex((k) => theirs.has(k));
      const key = [
        shared < 0 ? mine.length : shared,
        Math.abs(a[0].x - d.x) + Math.abs(a[0].y - d.y),
      ];
      if (
        (key[0] as number) < (bestKey[0] as number) ||
        (key[0] === bestKey[0] && (key[1] as number) < (bestKey[1] as number))
      ) {
        best = a;
        bestKey = key;
      }
    }
    return best;
  };
  /** The build's texts `d` may be, each with how far it sits from where `d` would. */
  const candidatesOf = (d: Node): [number, number, number][] => {
    const a = anchorOf(d);
    return (bByText.get(d.text) ?? [])
      .filter((b) => !taken.has(b.i))
      .map((b) => [
        a
          ? Math.abs(b.x - a[1].x - (d.x - a[0].x)) +
            Math.abs(b.y - a[1].y - (d.y - a[0].y))
          : Math.abs(b.x - d.x) + Math.abs(b.y - d.y),
        d.i,
        b.i,
      ]);
  };
  const pairRepeated = () => {
    const candidates = D.filter((d) => d.text !== "" && !pair.has(d.i)).flatMap(
      candidatesOf
    );
    candidates.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
    for (const [, d, b] of candidates) {
      if (!(pair.has(d) || taken.has(b))) {
        take(d, b);
      }
    }
  };
  pairRepeated();

  /** Where `d` starts along one axis, moved as its nearest paired text moved: by the edge it follows. */
  const along = (
    d: readonly [number, number],
    p: readonly [number, number],
    b: readonly [number, number]
  ) =>
    d[0] >= p[0] + p[1] ? d[0] - p[0] - p[1] + b[0] + b[1] : d[0] - p[0] + b[0];
  /** Where a text's words sit: a button holding its label, or a field, has its padding around them. */
  const wordsOf = (n: Node): CheckBox => (n.words ? n.words : n);
  /** Whether the words of `n` are set at the right, where they are held. */
  const isAtRight = (n: Node) => n.words?.side === "right";
  const isCentred = (n: Node) => n.words?.side === "center";
  /** The paired text nearest `d`, on each side. */
  const nearestTo = (d: Node, from = inDesign, to = inBuild) => {
    let near: [Node, Node] | undefined;
    let nearest = Number.POSITIVE_INFINITY;
    for (const [di, bi] of from.matched) {
      const p = from.nodes[di] as Node;
      const distance = Math.abs(p.x - d.x) + Math.abs(p.y - d.y);
      if (p.text !== "" && distance < nearest) {
        near = [p, to.nodes[bi] as Node];
        nearest = distance;
      }
    }
    return near;
  };
  /** Where the other side would draw `d`'s words, by the paired text nearest it. */
  const expectedAt = (d: Node, from = inDesign, to = inBuild): CheckBox => {
    const near = nearestTo(d, from, to);
    const own = wordsOf(d);
    if (!near) {
      return own;
    }
    const [p, b] = near.map(wordsOf) as [CheckBox, CheckBox];
    return {
      ...own,
      x: along([own.x, own.width], [p.x, p.width], [b.x, b.width]),
      y: along([own.y, own.height], [p.y, p.height], [b.y, b.height]),
    };
  };
  /** Whether a build's text sits where `d` would: its line, and its start, middle or end. */
  const sitsAt = (at: CheckBox, n: Node) => {
    const b = wordsOf(n);
    return (
      Math.abs(b.y - at.y) <= 6 &&
      (Math.abs(b.x - at.x) <= 40 ||
        Math.abs(b.x + b.width / 2 - (at.x + at.width / 2)) <= 40 ||
        Math.abs(b.x + b.width - (at.x + at.width)) <= 40)
    );
  };
  // Controls by their role and label, images by their file or alt text.
  const keyOf = (n: Node) => {
    if (n.src !== undefined || n.alt !== undefined || n.tag === "img") {
      if (n.alt) {
        return `img alt ${n.alt}`;
      }
      return n.src ? `img ${n.src}` : undefined;
    }
    return n.label === undefined ? undefined : `${n.role ?? n.tag} ${n.label}`;
  };
  const keyed = (nodes: readonly Node[]) => {
    const map = new Map<string, Node[]>();
    for (const n of nodes) {
      const key = keyOf(n);
      if (key !== undefined) {
        map.set(key, [...(map.get(key) ?? []), n]);
      }
    }
    return map;
  };
  /** Whether the build's `b` is as large as the design's picture `d`, and `at` its place there. */
  const isInPlaceOf = (b: Node, d: Node, at: CheckBox) =>
    Math.abs(b.width - d.width) <= NEAR &&
    Math.abs(b.height - d.height) <= NEAR &&
    Math.abs(b.x + b.width / 2 - at.x - at.width / 2) <= d.width / 2 &&
    Math.abs(b.y + b.height / 2 - at.y - at.height / 2) <= d.height / 2;
  /** The free picture of the build at the place of each lost one of the design, and the reverse. */
  const picturesAtPlaces = () => {
    const shown = new Map<number, Node>();
    const placeOf = new Map<number, Node>();
    const free = B.filter((b) => isPicture(b) && !taken.has(b.i));
    for (const d of D.filter((n) => isPicture(n) && !pair.has(n.i))) {
      const at = expectedAt(d);
      const b = free.find((n) => isInPlaceOf(n, d, at));
      if (b) {
        shown.set(d.i, b);
        placeOf.set(b.i, d);
      }
    }
    return { placeOf, shown };
  };
  /**
   * The design's pictures of `named`, each with the build's one of its name, that stand in each
   * other's places all round: each has a picture at its place, and its own, where it is there, is
   * at the place of another of them. Which is which is then told by place: another picture may
   * have the name now, and two cards each other's photo. Only where the pictures themselves say
   * so: a photo found by its alt text at an address that names no file has nothing else to go by.
   * And where another picture has come among them, only while the rest keep their order: they are
   * found by their names, for it to be told.
   */
  const inOthersPlaces = (named: readonly (readonly [Node, Node])[]) => {
    const out = new Set<number>();
    const away = named.filter(([d, b]) => !isInPlaceOf(b, d, expectedAt(d)));
    if (away.length === 0) {
      return out;
    }
    const { placeOf, shown } = picturesAtPlaces();
    const ownOf = new Map(named.map(([d, b]) => [d.i, b]));
    const ownerOf = new Map(named.map(([d, b]) => [b.i, d]));
    /** Whether the picture of `d` is seen to be at another's place, and another's at its own. */
    const isTraded = (d: Node, at: Node) => {
      const own = ownOf.get(d.i);
      return (
        !own ||
        (placeOf.has(own.i) &&
          isSamePicture(own.glyph, d.glyph) &&
          isOtherPicture(at.glyph, d.glyph))
      );
    };
    /** Whether no order is lost: all of them traded, or the ones there by name keep theirs. */
    const isToldByPlace = (all: readonly Node[]) =>
      all.every((d) => ownOf.has(d.i)) ||
      all
        .toSorted((d, e) => d.i - e.i)
        .flatMap((d) => ownOf.get(d.i)?.i ?? [])
        .every((b, at, owns) => at === 0 || b > (owns[at - 1] as number));
    /** The one whose place the picture of `d` is at. */
    const whereOwnIs = (d: Node) => placeOf.get(ownOf.get(d.i)?.i ?? -1);
    const allRound = (first: Node) => {
      const all = new Set([first]);
      for (const d of all) {
        const at = shown.get(d.i);
        if (!(at && isTraded(d, at))) {
          return [];
        }
        for (const next of [ownerOf.get(at.i), whereOwnIs(d)]) {
          if (next) {
            all.add(next);
          }
        }
      }
      return isToldByPlace([...all]) ? [...all] : [];
    };
    for (const [d] of away) {
      for (const one of out.has(d.i) ? [] : allRound(d)) {
        out.add(one.i);
      }
    }
    return out;
  };
  /** The words beside each image of `side`, the nearest with no other image, and whose each is. */
  const wordsBesideImages = (side: Side) => {
    const imagesIn = new Map<number, Node[]>();
    for (const n of side.nodes.filter((one) => one.src !== undefined)) {
      for (const k of ancestors(side.nodes, n)) {
        const held = imagesIn.get(k) ?? [];
        held.push(n);
        imagesIn.set(k, held);
      }
    }
    const wordsOfImage = new Map<Node, ReadonlySet<number>>();
    for (const [k, [n, ...others]] of imagesIn) {
      const words = side.texts[k] as ReadonlySet<number>;
      const nearest = n && (wordsOfImage.get(n) ?? words);
      if (n && nearest && others.length === 0 && words.size > 0) {
        wordsOfImage.set(n, nearest.size < words.size ? nearest : words);
      }
    }
    const imageOf = new Map(
      [...wordsOfImage].flatMap(([n, words]) =>
        [...words].map((t) => [t, n] as const)
      )
    );
    return { imageOf, wordsOfImage };
  };
  /**
   * The design's images of `named`, each with the build's one of its file, that stand beside other
   * words now, where those are another image's or its own words have another image beside them. A
   * list's photos may be numbered another way, and its last row be gone: the words of a row say
   * which it is, and the photo there is its own.
   */
  const besideOtherWords = (named: readonly (readonly [Node, Node])[]) => {
    const drawn = wordsBesideImages(inDesign);
    const built = wordsBesideImages(inBuild);
    const isOther = ([d, b]: readonly [Node, Node]) => {
      const its = built.wordsOfImage.get(b);
      if (d.alt || !its) {
        return false;
      }
      const owners = [...its].flatMap(
        (t) => drawn.imageOf.get(taken.get(t) ?? -1) ?? []
      );
      const own = [...(drawn.wordsOfImage.get(d) ?? [])];
      const isTaken = own.some((t) => built.imageOf.has(pair.get(t) ?? -1));
      return !owners.includes(d) && (owners.length > 0 || isTaken);
    };
    return new Set(named.filter(isOther).map(([d]) => d.i));
  };
  const pairKeyed = () => {
    const bKeyed = keyed(B);
    const once = [...keyed(D)].flatMap(([key, [d, ...ds]]) => {
      const [b, ...bs] = bKeyed.get(key) ?? [];
      return d && b && ds.length + bs.length === 0 ? [[d, b] as const] : [];
    });
    const free = once.filter(([d, b]) => !(pair.has(d.i) || taken.has(b.i)));
    const pictures = free.filter(([d]) => isPicture(d));
    const turned = inOthersPlaces(pictures);
    const others = besideOtherWords(pictures);
    for (const [d, b] of free) {
      if (!(turned.has(d.i) || others.has(d.i))) {
        take(d.i, b.i);
      }
    }
  };
  pairKeyed();

  // Texts left over: changed when a text of the build is where the design's was, else missing.
  const lostTexts = D.filter((d) => d.text !== "" && !pair.has(d.i));
  const strayTexts = B.filter((b) => b.text !== "" && !taken.has(b.i));
  const settleTexts = () => {
    for (const d of lostTexts) {
      const at = expectedAt(d);
      const near = strayTexts.find((b) => !taken.has(b.i) && sitsAt(at, b));
      if (near) {
        take(d.i, near.i);
        found.push({
          at: d.i,
          build: near.text,
          buildAt: near.i,
          design: d.text,
          kind: "text",
          text: d.text,
          what: "text",
        });
      } else {
        found.push({
          at: d.i,
          build: "",
          design: d.text,
          kind: "missing",
          text: d.text,
          what: "text",
        });
      }
    }
  };
  settleTexts();

  // Fields that show no words, by where theirs would go: the nearest first, none further than a
  // box may have moved, unless they are on the same line inside that place, with more space around.
  const isBlank = (n: Node) =>
    n.text === "" && isField(n) && n.words !== undefined;
  /** Where the words of `d` would be: by the text nearest it, and on its line, on its other side. */
  const expectedAround = (d: Node): CheckBox[] => {
    const at = expectedAt(d);
    const near = nearestTo(d);
    if (!near) {
      return [at];
    }
    const own = wordsOf(d);
    const [p, b] = near.map(wordsOf) as [CheckBox, CheckBox];
    const after = own.x - (p.x + p.width);
    const ahead = p.x - (own.x + own.width);
    if (!onOneLine(own, p) || Math.max(after, ahead) < 0) {
      return [at];
    }
    const x = after >= 0 ? b.x - after - own.width : b.x + b.width + ahead;
    return [at, { ...at, x }];
  };
  const pairBlanks = () => {
    const blanks = B.filter((b) => isBlank(b) && !taken.has(b.i));
    const options = D.filter((d) => isBlank(d) && !pair.has(d.i)).flatMap(
      (d) => {
        const places = expectedAround(d);
        return blanks.flatMap((b): [number, number, number][] => {
          const words = wordsOf(b);
          const distances = places.map((at) => {
            const start = words.x - at.x;
            const end = start + words.width - at.width;
            const across = [start, (start + end) / 2, end].map(Math.abs);
            return Math.min(...across) + Math.abs(words.y - at.y);
          });
          const nearest = Math.min(...distances);
          const isInside = places.some(
            (at) => onOneLine(words, at) && overlap(words, at) > 0
          );
          return nearest <= MOVED || isInside ? [[nearest, d.i, b.i]] : [];
        });
      }
    );
    options.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
    for (const [, d, b] of options) {
      if (!(pair.has(d) || taken.has(b))) {
        take(d, b);
      }
    }
  };
  pairBlanks();
  /** From here on what holds two such fields that are one is told by them, as by a text. */
  const markBlanks = () => {
    const mark = (nodes: readonly Node[], texts: Set<number>[], n: Node) => {
      n.text = BLANK;
      for (const k of [n.i, ...ancestors(nodes, n)]) {
        texts[k]?.add(n.i);
      }
    };
    for (const [di, bi] of pair) {
      const d = D[di] as Node;
      const b = B[bi] as Node;
      if (isBlank(d) && isBlank(b)) {
        mark(D, dTexts, d);
        mark(B, bTexts, b);
      }
    }
  };
  markBlanks();

  // Boxes holding texts, by the texts they hold, deepest first.
  const seenOf = seenIn(D);
  const layered = (d: Node) => d.id !== undefined && d.text === "";
  const holding = D.filter(
    (d) => layered(d) && (dTexts[d.i]?.size ?? 0) > 0
  ).sort((a, b) => b.depth - a.depth || a.i - b.i);
  const apart = (a: CheckBox, b: CheckBox) =>
    Math.abs(a.width - b.width) + Math.abs(a.height - b.height);
  /** Whether `b` has the size of the box `d`, but for words a little wider. */
  const isSizedAs = (d: CheckBox, b: CheckBox) =>
    apart(d, b) <= Math.max(4, (d.width + d.height) * 0.1);
  /** The elements around `n`, nearest first, but the page's outermost. */
  const wrappersOf = (nodes: readonly Node[], n: Node) =>
    ancestors(nodes, n)
      .map((k) => nodes[k] as Node)
      .filter((w) => w.parent >= 0);
  /** Whether the build's `first`, holding `d`'s one text, is `d` itself as well. */
  const drawsBox = (d: Node, want: number[], first: Node) => {
    // A build may draw a box and its one text as one element, a button holding its label: that
    // element is the box when it has the box's size rather than the text's, wherever it moved.
    const itsText = D[taken.get(first.i) ?? -1];
    return (
      want.length === 1 &&
      first.words !== undefined &&
      !isField(first) &&
      itsText !== undefined &&
      isSizedAs(d, first) &&
      apart(d, first) + 4 < apart(itsText, first)
    );
  };
  /**
   * Whether the build's box `b` is rather another's of the design's than that of `d`: of one seen
   * around `d` alone, it is nearer to, unless `b` is drawn as `d` is and not as that one.
   */
  const isBoxOfAnother = (d: Node, b: Node) => {
    const isLike = (n: Node) =>
      sameBorder(n.border, b.border) && sameColour(n.fill, b.fill);
    return wrappersOf(D, d).some(
      (o) =>
        draws(o) &&
        sameSet(dTexts[o.i] as Set<number>, dTexts[d.i] as Set<number>) &&
        apart(outTo(o, b), outTo(b, o)) < apart(outTo(d, b), outTo(b, d)) &&
        (isLike(o) || !isLike(d))
    );
  };
  /** The build's elements around its text `first` that hold no other text of the design's. */
  const aroundAlone = (first: Node) =>
    upTo(
      ancestors(B, first).map((k) => B[k] as Node),
      (n) =>
        [...(bTexts[n.i] as Set<number>)].some(
          (t) => t !== first.i && taken.has(t)
        )
    );
  /**
   * Whether the build's `first`, holding the text that fills the box `d`, is `d` itself as well: it
   * is as large, and what the build has around that text alone is drawn no more than it is, or is
   * another's box.
   */
  const fillsBox = (d: Node, want: number[], first: Node) => {
    const itsText = D[taken.get(first.i) ?? -1];
    if (
      want.length !== 1 ||
      !itsText ||
      isField(first) ||
      !sameBox(d, itsText) ||
      !draws(lookOf(stackOf(D, dTexts, d))) ||
      !isSizedAs(d, first)
    ) {
      return false;
    }
    return !aroundAlone(first).some((n) =>
      draws(n) ? !isBoxOfAnother(d, n) : !draws(first) && isSizedAs(d, n)
    );
  };
  /** Whether the size of the build's `first`, holding `d`'s one text, says that it is `d` as well. */
  const isBoxBySize = (d: Node, want: number[], first: Node) =>
    drawsBox(d, want, first) || fillsBox(d, want, first);
  /** Whether the build's `first` keeps more space than its text around its words and `besides`. */
  const isPaddedAround = (
    itsText: Node,
    first: Node,
    besides: readonly Node[]
  ) => {
    const own = insetsOf(itsText, span([wordsOf(itsText)]));
    return insetsOf(first, span([wordsOf(first), ...besides])).some(
      (space, side) => space > (own[side] as number) + NEAR
    );
  };
  /**
   * Whether `d` draws nothing and a box that is seen is around it and no other text, so that an
   * element with that text may be the one around it.
   */
  const isInOneAlone = (d: Node) =>
    !draws(lookOf(stackOf(D, dTexts, d))) &&
    wrappersOf(D, d).some(
      (o) => draws(o) && dTexts[o.i]?.size === dTexts[d.i]?.size
    );
  /**
   * Whether the build's `first`, holding `d`'s one text and `besides`, as an icon, is `d` as well
   * where its looks do not say so. It is no text's own element, so it is, where nothing that is
   * seen is around that text alone and it is as large as what is, or padded and no worse in size:
   * not where it may be the box that is seen around a `d` that draws nothing.
   */
  const isBoxOfMore = (d: Node, first: Node, besides: readonly Node[]) => {
    const itsText = D[taken.get(first.i) as number] as Node;
    const others = aroundAlone(first).filter((n) => !isBoxOfAnother(d, n));
    return (
      !(others.some(draws) || isInOneAlone(d)) &&
      (others.every((n) => sameBox(n, first)) ||
        (isPaddedAround(itsText, first, besides) &&
          (isSizedAs(d, first) || !others.some((n) => isSizedAs(d, n)))))
    );
  };
  /**
   * Whether the build's `first`, holding `d`'s one text, is `d` as well where its size does not say
   * so, as with another padding or another word. It is, where it shares its border, its fill or,
   * drawn in other colours, its corners, and no other box around that text alone does, or is as
   * large as `d` and has part of its look; or where nothing that is seen is around that text alone,
   * and it is drawn or padded, or holds something seen besides the word, as an icon. It is not
   * where it or `d` holds other texts too, where the text itself has that look in the design, or
   * where a layer between the two may be what the build drew.
   */
  const isBoxByLook = (d: Node, want: number[], first: Node) => {
    const itsText = D[taken.get(first.i) ?? -1];
    const holdsOthers = [...(bTexts[first.i] as Set<number>)].some(
      (t) => t !== first.i && taken.has(t)
    );
    if (want.length !== 1 || !itsText || holdsOthers) {
      return false;
    }
    const boxes = new Set(stackOf(D, dTexts, d));
    const inside = upTo(
      ancestors(D, itsText).map((k) => D[k] as Node),
      (n) => boxes.has(n)
    );
    const known = new Set([itsText, ...inside, ...boxes]);
    if (
      inside.some(
        (n) =>
          (pair.get(n.i) === first.i && !isBoxOfAnother(n, first)) ||
          (n.id === undefined && draws(n))
      ) ||
      seenOf(d).some((n) => n.text !== "" && !known.has(n))
    ) {
      return false;
    }
    const look = lookOf([...boxes]);
    type Look = Pick<Node, "border" | "fill" | "radius">;
    // Corners tell only boxes that draw a border and a fill alike, whatever the colours: a mark
    // on the text may have the corners of the box around it.
    const isAsRound = (n: Node, of: Look) =>
      (n.border === undefined) === (of.border === undefined) &&
      (n.fill === undefined) === (of.fill === undefined) &&
      of.radius > 0 &&
      Math.abs(of.radius - n.radius) <= 0.5;
    const isDrawnAs = (n: Node, of: Look) =>
      (of.border !== undefined && sameBorder(of.border, n.border)) ||
      (of.fill !== undefined && sameColour(of.fill, n.fill)) ||
      isAsRound(n, of);
    if (isDrawnAs(first, itsText)) {
      return false;
    }
    const around = aroundAlone(first);
    if (isDrawnAs(first, look)) {
      // Drawn as `d` only in part, it gives way to a box of its size: a fill may be on the text.
      const isWholly =
        sameBorder(look.border, first.border) &&
        sameColour(look.fill, first.fill);
      return !around.some(
        (n) =>
          (isDrawnAs(n, look) || (!isWholly && draws(n) && isSizedAs(d, n))) &&
          !isBoxOfAnother(d, n)
      );
    }
    const besides = [...within(first.i)]
      .map((k) => B[k] as Node)
      .filter((n) => n !== first && n.text === "" && isSeen(n));
    if (besides.length > 0) {
      return isBoxOfMore(d, first, besides);
    }
    return (
      draws(look) &&
      (draws(first) || isPaddedAround(itsText, first, [])) &&
      around.every((n) => !draws(n) && sameBox(n, first))
    );
  };
  /**
   * The design's fields held to the build's together with their box: the design's innermost element
   * at that box's place, or the field where it is its own box, and the element of the build that is
   * the box's edge. The looks of the one, field and all, are held to the other's.
   */
  const joined = new Map<number, { readonly box: Node; readonly edge: Node }>();
  /** The build's edges that stand for a box and its field where one side draws them as one. */
  const edges = new Set<number>();
  /** The design's fields whose space is measured to their words: the box around them is seen. */
  const worded = new Set<number>();
  /** The build's fields and edges a text of the design may be laid over. */
  const underTexts = new Set<Node>();
  /** What the design holds such a field in, inside its box, drawing nothing. */
  const between = new Set<number>();
  /**
   * What has no element of its own in the build, by its place in the list, each with the box around
   * it: what the build draws as one with such a field, and a group it leaves out (`leftOut`).
   */
  const inJoined = new Map<number, Node>();
  /** The design's layers around such a field alone, its label: their looks are the field's. */
  const labels = new Set<number>();
  /** The design's layers at the place of such a box, each with the field in it. */
  const fieldBoxes = new Map<number, number>();
  /**
   * The design's elements around a field's text `d` that hold no text the build draws outside
   * its `field`. One the build lacks is not outside: it is listed as missing.
   */
  const aroundText = (d: Node, field: Node) =>
    wrappersOf(D, d).filter((n) =>
      [...(dTexts[n.i] as Set<number>)].every((t) => {
        const b = B[pair.get(t) ?? -1];
        return b === undefined || isOver(b, field);
      })
    );
  /** Whether `n` shows no box of its own in `box`: it draws none, or one that is the box's. */
  const isBareIn = (n: Node, box: Node) =>
    sameBox(n, box) ||
    (n.border === undefined &&
      (n.fill === undefined || sameColour(n.fill, box.fill)));
  /**
   * The edge the build draws apart from its field for the design's `box`, which is around the
   * field or the field itself: an element around the build's field (`own`, with what is at its
   * place) that holds no text of the design's but those in the box or over it, and is no other
   * box of the design's around it. It is the nearest that draws one where the field does not.
   * Where both do or neither does, it is one that fits the design's box better than the field.
   * One drawn away from the box's place, in another look, gives way to what is at that place and
   * lost its own: an element around the field, or the field itself, which then has no edge.
   */
  const edgeOf = (d: Node, box: Node, b: Node, own: readonly Node[]) => {
    const words = span([wordsOf(d)]);
    const bWords = span([wordsOf(b)]);
    const field = own[0] as Node;
    const look = lookOf(own);
    const shownBy = (n: Node) => lookOf(stackOf(B, bTexts, n));
    // How far an element of the build leaves other space than the design's `n` over, under and
    // before the field's words, whatever its width.
    const offsOf = (n: Node, built: Node) => {
      const mine = insetsOf(n, words);
      const theirs = insetsOf(built, bWords);
      return [0, 2, 3].map((at) =>
        Math.abs((mine[at] as number) - (theirs[at] as number))
      );
    };
    // How far it is from it, in pixels: that, and a wrong fill or border as 8.
    const misfit = (n: Node, built: Node, shown: ReturnType<typeof lookOf>) => {
      const wanted = lookOf(stackOf(D, dTexts, n));
      return offsOf(n, built).reduce(
        (sum, off) => sum + off,
        (sameBorder(wanted.border, shown.border) ? 0 : 8) +
          (sameColour(wanted.fill, shown.fill) ? 0 : 8)
      );
    };
    // The one of which only a rim is seen around the box is its line, and no box of its own.
    const rim = box === d ? undefined : rimAround(D, box)?.outer;
    const others = wrappersOf(D, box).filter((n) => n !== rim && draws(n));
    const options = wrappersOf(B, field).filter((n) => {
      const shown = shownBy(n);
      const asBox = misfit(box, n, shown);
      const nearer =
        draws(shown) === draws(look)
          ? asBox < misfit(box, field, look)
          : draws(shown);
      return (
        nearer &&
        [...(bTexts[n.i] as Set<number>)].every((t) => {
          const mine = D[taken.get(t) ?? -1];
          return (
            mine === undefined ||
            dTexts[box.i]?.has(mine.i) ||
            isOver(mine, box)
          );
        }) &&
        !others.some((o) => misfit(o, n, shown) < asBox)
      );
    });
    const isAtPlace = (n: Node) =>
      offsOf(box, n).every((off) => off <= AT_PLACE);
    const isAlike = (n: Node) => {
      const wanted = lookOf(stackOf(D, dTexts, box));
      const shown = shownBy(n);
      return (
        sameBorder(wanted.border, shown.border) &&
        sameColour(wanted.fill, shown.fill) &&
        Math.abs(wanted.radius - shown.radius) <= 0.5
      );
    };
    const drawn = options.find((n) => draws(shownBy(n)));
    if (!drawn || isAtPlace(drawn) || isAlike(drawn)) {
      return drawn ?? options[0];
    }
    // A box of another look further out is another box, where what is at the place has lost its own.
    return !draws(look) && isAtPlace(field)
      ? undefined
      : (options.find((n) => !draws(shownBy(n)) && isAtPlace(n)) ?? drawn);
  };
  /** Holds the field `d` to its words in the box around it, whose layers are `boxes`. */
  const measureToWords = (
    d: Node,
    bare: readonly Node[],
    boxes: readonly Node[]
  ) => {
    worded.add(d.i);
    for (const n of bare) {
      between.add(n.i);
    }
    for (const n of boxes.filter(layered)) {
      fieldBoxes.set(n.i, d.i);
    }
  };
  /** What is around `d` inside `box` drawing nothing, and what is at the place of `box`. */
  const layersOf = (d: Node, box: Node, around: readonly Node[]) => {
    const bare = box === d ? [] : upTo(around, draws);
    // What else is drawn at the box's place is the box too: a label around the field.
    const boxes = upTo(around.slice(bare.length), (n) => !sameBox(n, box));
    return { bare, boxes };
  };
  /** Pairs the layers of `boxes` with the build's `edge`, or what they are the box of, `d`. */
  const standFor = (boxes: readonly Node[], edge: Node, d: Node) => {
    for (const n of boxes.filter(layered)) {
      pair.set(n.i, edge.i);
    }
    if (!taken.has(edge.i)) {
      taken.set(edge.i, (boxes.find(layered) ?? d).i);
    }
  };
  /** The layers of `bare` around the field `d` that hold nothing else, neither words nor drawn. */
  const labelsOf = (d: Node, bare: readonly Node[]) =>
    bare.filter(
      (n) =>
        layered(n) &&
        dTexts[n.i]?.size === 1 &&
        seenOf(n).every((s) => s === d || ancestors(D, s).includes(d.i))
    );
  /**
   * The design's box around its field `d` where the build draws that box too: each pairs with its
   * own, whatever other box is around it, and the padding may be on the box on one side and on the
   * field on the other.
   */
  const keepsBox = (d: Node, b: Node, own: readonly Node[]) => {
    const around = wrappersOf(D, d);
    const box = around.find(draws);
    const edge = box && isBareIn(d, box) && edgeOf(d, box, b, own);
    if (!(box && edge)) {
      return;
    }
    const { bare, boxes } = layersOf(d, box, around);
    const holdsAll = [...(dTexts[box.i] as Set<number>)].every((t) => {
      const built = pair.get(t);
      return built === undefined || bTexts[edge.i]?.has(built);
    });
    if (holdsAll) {
      standFor(boxes, edge, box);
    }
    const isMeasured = isBareIn(b, edge) && isPaddedOtherwise(d, b);
    for (const n of labelsOf(d, bare)) {
      if (isMeasured || sameBox(n, d)) {
        pair.set(n.i, b.i);
      }
      if (isMeasured) {
        labels.add(n.i);
      }
    }
    if (isMeasured) {
      joined.set(d.i, { box, edge });
      measureToWords(d, bare, boxes);
      underTexts.add(b);
    }
    return box;
  };
  /** Holds the design's `box`, around its field `d` or that field itself, to the build's `edge`. */
  const joinTo = (
    d: Node,
    box: Node,
    { bare, boxes }: ReturnType<typeof layersOf>,
    edge: Node
  ) => {
    const isLayer = box !== d || boxes.some(layered);
    joined.set(d.i, { box: (isLayer ? boxes[0] : d) ?? d, edge });
    edges.add(edge.i);
    underTexts.add(edge);
    if (isLayer) {
      measureToWords(d, bare, boxes);
    }
    for (const n of bare) {
      inJoined.set(n.i, box);
    }
    for (const n of bare.filter(layered)) {
      pair.set(n.i, edge.i);
    }
    standFor(boxes, edge, d);
  };
  const isPage = (k: number) => layers[D[k]?.id ?? ""]?.type === "page";
  /** The page's own layer. */
  const pageLayer = D.find((d) => isPage(d.i));
  /** The element `n` of `nodes` and all it holds. */
  const within = (n: number, nodes: readonly Node[] = B) => {
    const out = new Set<number>();
    const stack = [n];
    while (stack.length > 0) {
      const k = stack.pop() as number;
      out.add(k);
      stack.push(...(nodes[k]?.kids ?? []));
    }
    return out;
  };
  /**
   * Whether all that is seen of `n` is its border and its fill, its own or those of a box that styles
   * draw before or after it: it holds nothing that shows, and has no ring and no shadow.
   */
  const showsBoxAlone = (n: Node) => {
    const [nodes, records] =
      D[n.i] === n ? [D, compared.design] : [B, compared.build];
    const { halo, shadow } = records[drawnFrom(n)] ?? {};
    return (
      (!isPicture(n) || isBoxBeside(n)) &&
      n.edged === undefined &&
      halo?.line === undefined &&
      (halo?.around ?? []).length === 0 &&
      (shadow?.cast ?? []).length === 0 &&
      [...within(n.i, nodes)].every(
        (k) => k === n.i || isBareWrapper(nodes[k] as Node)
      )
    );
  };
  /**
   * `d` and `b` as they are, or as the one line both show where a fill draws it on one side and a
   * border on the other, and the line is all that either shows.
   */
  const asSameLine = (d: Node, b: Node): readonly [Node, Node] => {
    const lines = asDividers(d, b) ?? asDividers(b, d)?.toReversed();
    return lines && showsBoxAlone(d) && showsBoxAlone(b)
      ? (lines as [Node, Node])
      : [d, b];
  };
  /** The closest element of the build that holds every text it shares with the design. */
  const holdingShared = (): Node | undefined => {
    const shared = [...taken.keys()].filter((b) => B[b]?.text !== "");
    const first = B[shared[0] ?? -1];
    return (
      first &&
      [first.i, ...ancestors(B, first)]
        .map((k) => B[k] as Node)
        .find((b) => shared.every((t) => bTexts[b.i]?.has(t)))
    );
  };
  /** Whether the build lays `n` over the page by its own style. */
  const isPlaced = (n: Node) => inSight.build[drawnFrom(n)]?.placed === true;
  /** Whether the build lays `k` over the page, or `k` is an empty holder of texts it lays there. */
  const isLaidOver = (k: Node) => {
    if (isPlaced(k) || Math.min(k.width, k.height) > NEAR) {
      return isPlaced(k);
    }
    const isIn = (t: Node) => [t, ...ancestors(B, t).map((n) => B[n] as Node)];
    return [...(bTexts[k.i] ?? [])].every((t) =>
      upTo(isIn(B[t] as Node), (n) => n === k).some(isPlaced)
    );
  };
  /** Where the words that both have are: how far in from the sides of `page`, and in the build. */
  const sharedWords = (page: Node) => {
    const words = [...pair].filter(([d]) => D[d]?.text !== "");
    return {
      wordsDrawn: insetsOf(page, span(words.map(([d]) => D[d] as Node))),
      wordsIn: span(words.map(([, b]) => B[b] as Node)),
    };
  };
  /**
   * Whether one of `holders`, which hold the design's texts in `around`, makes room for `over`,
   * which is laid over the page: as it does for the fixed bar or sidebar of an application. Either
   * the holder starts beyond it and has pushed the words in from that side, being as far from its
   * own words as the design's page is, or next to a bar as wide as the page or a sidebar taller than
   * wide; or the outermost holder fills the rest of `around` beside such a bar or sidebar.
   */
  const makesRoom = (holders: readonly Node[], around: Node, over: Node) => {
    const page = pageLayer as Node;
    const { wordsDrawn, wordsIn } = sharedWords(page);
    const wordsBuilt = insetsOf(around, wordsIn);
    const laid = [...within(over.i)].map((n) => B[n] as Node);
    const all = span(laid.some(isPlaced) ? laid.filter(isPlaced) : laid);
    const box = boxAt(all);
    const overAt = insetsOf(around, all);
    const outermost = holders.at(-1);
    return [0, 1, 2, 3].some((side) => {
      const isBeside = side % 2 === 1;
      const deep = isBeside ? box.width : box.height;
      const drawn = wordsDrawn[side] as number;
      const isPushed = (wordsBuilt[side] as number) - drawn >= deep / 2;
      const isLong = isBeside ? box.height > deep : isPageWide(page, box);
      return holders.some((holder) => {
        const at = insetsOf(around, span([holder]));
        const gap = (at[side] as number) - (overAt[side] as number) - deep;
        const isNext = gap <= BESIDE;
        const isAsDrawn =
          Math.abs((insetsOf(holder, wordsIn)[side] as number) - drawn) <= NEAR;
        const isFilling =
          holder === outermost &&
          isLong &&
          (at[(side + 2) % 4] as number) <= BESIDE;
        return (
          gap >= -NEAR &&
          ((isPushed && (isAsDrawn || (isNext && isLong))) ||
            (isNext && isFilling))
        );
      });
    });
  };
  /** How far the words both sides have are from their place on the page, on `sides` of `n`. */
  const wordsOff = (n: Node, sides: readonly number[]) => {
    const { wordsDrawn, wordsIn } = sharedWords(pageLayer as Node);
    const at = insetsOf(n, wordsIn);
    return sides.reduce(
      (off, side) =>
        off + Math.abs((at[side] as number) - (wordsDrawn[side] as number)),
      0
    );
  };
  /**
   * Whether `holder` itself shows the fill of the design's page, and what is `around` it is another
   * page: in another colour, or wider with the words no closer to their place across it.
   */
  const isPaintedAsPage = (holder: Node, around: Node) => {
    const page = pageLayer as Node;
    const across = [1, 3];
    return (
      isPageWide(page, holder) &&
      holder.fill !== undefined &&
      sameColour(page.fill, holder.fill) &&
      (!sameColour(holder.fill, around.fill) ||
        (around.width - holder.width > NEAR &&
          wordsOff(holder, across) <= wordsOff(around, across) + NEAR))
    );
  };
  /** Leaves the texts of `over` out of what `around` and the elements around it hold. */
  const leaveTextsOut = (over: readonly Node[], around: Node) => {
    const texts = over.flatMap((k) => [...(bTexts[k.i] as Set<number>)]);
    for (const n of [around.i, ...ancestors(B, around)]) {
      for (const t of texts) {
        bTexts[n]?.delete(t);
      }
    }
  };
  /** What the build lays over the design's page, which moves nothing on it. */
  const overPage = new Set<number>();
  /**
   * Leaves the texts the build lays over the design's page out of the elements around both, where
   * these are about as wide as the page, so that they are read as on the page alone. What the
   * layout has room for, as the bar or the sidebar of an application, stays theirs, and so does all
   * of it where the page inside is painted as the design's: the application around a page is not
   * the page.
   */
  const leaveOutLaidOver = () => {
    const closest = pageLayer && holdingShared();
    if (!(pageLayer && closest)) {
      return;
    }
    const holders = [closest];
    const overIn = (around: Node) =>
      around.kids
        .map((k) => B[k] as Node)
        .filter((k) => !holders.includes(k) && (bTexts[k.i]?.size ?? 0) > 0)
        .filter((k) => isLaidOver(k) && !makesRoom(holders, around, k));
    for (const n of ancestors(B, closest)) {
      const around = B[n] as Node;
      const over = isPageWide(pageLayer, around) ? overIn(around) : [];
      for (const k of over.flatMap(({ i }) => [...within(i)])) {
        overPage.add(k);
      }
      if (!holders.some((h) => isPaintedAsPage(h, around))) {
        leaveTextsOut(over, around);
      }
      holders.push(around);
    }
  };
  leaveOutLaidOver();
  /**
   * A field and the box around it may be one element on either side. The design's box is the
   * nearest one drawn around its field, or the field's own when it draws another look than that
   * one. Where the box is around its field, the build's field stands for it, with the wrappers at
   * its place, unless the build draws a box of its own there. Where the box is the field's own and
   * the build's field draws no border, the box the build draws around it stands for it, if any. A
   * field that is its own box on both sides, in no layer at its place, is held to the build's as
   * that box is: what lies over it is no part of it.
   */
  const joinField = (d: Node, b: Node) => {
    const stack = stackOf(B, bTexts, b);
    // A border on a wrapper the field fills is the field's edge.
    const own = stack.slice(Math.max(0, stack.findIndex(draws)));
    const field = own[0] as Node;
    const kept = keepsBox(d, b, own);
    const around = aroundText(d, b);
    if (kept && around.includes(kept)) {
      return;
    }
    const nearest = around.find(draws);
    if (nearest && isBareIn(d, nearest)) {
      if (!edgeOf(d, nearest, b, own)) {
        joinTo(d, nearest, layersOf(d, nearest, around), field);
      }
      return;
    }
    const edge = edgeOf(d, d, b, own);
    // A text laid over the field in the design may be beside the build's, in its edge.
    const layersAt = layersOf(d, d, edge ? aroundText(d, edge) : around);
    const isLayer = layersAt.boxes.some(layered);
    const isOwn = draws(lookOf(stackOf(D, dTexts, d)));
    if (edge && isOwn && lookOf(own).border === undefined) {
      joinTo(d, d, layersAt, edge);
    } else if (!edge && isLayer) {
      joinTo(d, d, layersAt, field);
    } else if (!edge && isOwn && isField(d)) {
      joined.set(d.i, { box: d, edge: field });
    }
  };
  const joinFields = () => {
    for (const [di, bi] of [...pair]) {
      const d = D[di] as Node;
      const b = B[bi] as Node;
      // A recording made by an earlier version does not say where a field's words are.
      if (d.text !== "" && isField(b) && d.words && b.words) {
        joinField(d, b);
      }
    }
  };
  joinFields();
  /**
   * How far `b` is from the place of `d`, then from its size as `drawn`. Either page may be the
   * longer one, and of two boxes at the page's place, the page is the one that shows its fill.
   */
  const offPlace = (d: Node, b: Node, drawn: CheckBox, seen: CheckBox) => {
    const isPageLayer = d === pageLayer;
    return [
      1 -
        (isPageLayer
          ? overlap(cutTo(d, b), cutTo(b, d))
          : overlap(outTo(d, b), seen)),
      isPageLayer && isShownThrough(d, b) ? 1 : 0,
      1 - overlap(drawn, seen),
      apart(drawn, seen),
    ];
  };
  const seenInBuild = seenIn(B);
  /** The fill seen behind `n` of the build: that of the nearest element around it with one. */
  const fillBehind = (n: Node) =>
    ancestors(B, n)
      .map((k) => B[k]?.fill)
      .find((fill) => fill !== undefined);
  /** Whether `k` is as long as `n` on `side` of it, or a sidebar held to the window beside it. */
  const isAsLong = (k: Node, side: number, n: Node) =>
    side % 2 === 1
      ? k.height >= n.height * (1 - ALIKE) || k.height > 2 * k.width
      : k.width >= n.width * (1 - ALIKE);
  /**
   * What `n` has on `side` beyond the words that both sides have, which start `room` in from there,
   * and that holds none of them.
   */
  const partsBeyond = (
    n: Node,
    side: number,
    room: number,
    isDrawn: boolean
  ) => {
    const [nodes, texts] = isDrawn ? [D, dTexts] : [B, bTexts];
    const isShared = (t: number) => (isDrawn ? pair : taken).has(t);
    const length = side % 2 === 1 ? n.width : n.height;
    return [...within(n.i, nodes)]
      .map((k) => nodes[k] as Node)
      .filter((k) => {
        const far = insetsOf(n, span([k]))[(side + 2) % 4] as number;
        return (
          k !== n &&
          k.text === "" &&
          length - far <= room + NEAR &&
          ![...(texts[k.i] ?? [])].some(isShared)
        );
      });
  };
  /** Whether two elements are as large, either way within the share `off` of the larger. */
  const isAboutAsLarge = (a: Node, b: Node, off: number) =>
    Math.abs(a.width - b.width) <= off * Math.max(a.width, b.width) &&
    Math.abs(a.height - b.height) <= off * Math.max(a.height, b.height);
  /** Whether insets are within `off` of others, on one side across and on one side down. */
  const isPlacedAs = (
    a: readonly number[],
    b: readonly number[],
    off: number
  ) => {
    const isNear = (side: number) =>
      Math.abs((a[side] as number) - (b[side] as number)) <= off;
    return (isNear(0) || isNear(2)) && (isNear(1) || isNear(3));
  };
  /** Each of `nodes`, with its insets in `n`. */
  const placedIn = (n: Node, nodes: readonly Node[]) =>
    nodes.map((k) => ({ at: insetsOf(n, span([k])), n: k }));
  /** Whether two elements show the same: the fill, the border's colour and an icon's. */
  const isLookingAs = (a: Node, b: Node) =>
    sameColour(a.fill, b.fill) &&
    sameColour(a.ink, b.ink) &&
    sameBorder(a.border, b.border);
  /**
   * What the design's page shows beside its words on each side, and what `inside` of the build
   * does: `drawn` is each such part and the boxes around it that hold no word either.
   */
  const partsBeside = (inside: Node) => {
    const page = pageLayer as Node;
    const { wordsDrawn, wordsIn } = sharedWords(page);
    const wordsBuilt = insetsOf(inside, wordsIn);
    return [0, 1, 2, 3].map((side) => {
      const drawn = partsBeyond(page, side, wordsDrawn[side] as number, true);
      const built = partsBeyond(
        inside,
        side,
        wordsBuilt[side] as number,
        false
      ).filter(isSeen);
      return { built, drawn, seen: drawn.filter(isSeen) };
    });
  };
  /** Of the parts of the design's page, those that `inside` has fewer of their size of. */
  const partsLacked = (sides: ReturnType<typeof partsBeside>) =>
    sides.flatMap(({ built, drawn, seen }) => {
      const lacked = seen.filter(
        (k) =>
          seen.filter((other) => isAboutAsLarge(other, k, ALIKE)).length >
          built.filter((n) => isAboutAsLarge(n, k, ALIKE)).length
      );
      return drawn.filter((k) => {
        const held = within(k.i, D);
        return lacked.some((n) => held.has(n.i));
      });
    });
  /**
   * Whether `around` has a part of the design's page that `inside` lacks: what is outside `inside`
   * is then the design's own. Of a part `inside` has none of its size of, that is one in its place
   * or near it, and of its size or not far from it. Another of its size inside may be something the
   * build adds: it is not the part where one outside is just as drawn, and the one inside is
   * neither in that place, nor near it with the same look.
   */
  const isDesigns = (around: Node, inside: Node) => {
    const page = pageLayer as Node;
    const sides = partsBeside(inside);
    const held = within(inside.i);
    const outside = placedIn(
      around,
      [...within(around.i)]
        .map((i) => B[i] as Node)
        .filter((n) => !held.has(n.i) && bTexts[n.i]?.size === 0)
    );
    const lacked = placedIn(page, partsLacked(sides));
    if (
      outside.some(({ at, n }) =>
        lacked.some(
          (k) => isAboutAsLarge(n, k.n, RESIZED) && isPlacedAs(at, k.at, MOVED)
        )
      )
    ) {
      return true;
    }
    return sides.some(({ built, seen }) => {
      const shown = placedIn(inside, built);
      return placedIn(page, seen).some(
        (k) =>
          outside.some(
            ({ at, n }) =>
              Math.abs(n.width - k.n.width) <= NEAR &&
              Math.abs(n.height - k.n.height) <= NEAR &&
              isPlacedAs(at, k.at, NEAR) &&
              isLookingAs(n, k.n)
          ) &&
          !shown.some(
            ({ at, n }) =>
              isAboutAsLarge(n, k.n, ALIKE) &&
              (isPlacedAs(at, k.at, NEAR) ||
                (isPlacedAs(at, k.at, MOVED) && isLookingAs(n, k.n)))
          )
      );
    });
  };
  /**
   * How far `n` is from what is beside it on `side`: the application's bar that is as long as it,
   * with or without words, or else the window's edge.
   */
  const rimOf = (n: Node, side: number) => {
    const toWindow = (k: Node) => insetsOf(B[0] as Node, span([k]));
    const at = toWindow(n)[side] as number;
    const ends = ancestors(B, n)
      .flatMap((i) => (B[i] as Node).kids)
      .map((k) => B[k] as Node)
      .filter((k) => isAsLong(k, side, n))
      .map(
        (k) =>
          (toWindow(k)[side] as number) + (side % 2 === 1 ? k.width : k.height)
      )
      .filter((end) => end <= at + NEAR);
    return at - Math.max(0, ...ends);
  };
  /**
   * Whether `around` is the frame an application draws around its page, which is in `inside`, the
   * element of `around` that holds the design's texts. In the frame, outside the page and at the
   * window's edge, is a bar or a sidebar without words that is not the design's own; or, around a
   * page painted as the design's on paper of another colour, a rim no thicker than `BESIDE`, from
   * the window's edge or from the bar beside it.
   *
   * Such a painted page may be beside any of it. Another needs a bar as long as the page, which
   * holds something shorter than that: an empty box, or a picture as long, is what the build adds.
   * Above the page or on its left, where a bar moves the page, the words are also no closer to their
   * place from the frame than from `inside`, or the design leaves no room for the bar, or the
   * painted page fills the rest of the window beside it.
   */
  const isFrame = (around: Node, inside: Node, holders: readonly Node[]) => {
    const page = pageLayer as Node;
    if (!isPageWide(page, inside)) {
      return false;
    }
    const paper = around.fill ?? fillBehind(around);
    const shown = holders.findLast(
      (n) => n.fill !== undefined && isPageWide(page, n)
    )?.fill;
    const isApart = shown !== undefined && !sameColour(shown, paper);
    const isPainted = isApart && sameColour(shown, page.fill);
    const { wordsDrawn } = sharedWords(page);
    // A page starts at its top left, and ends with its window or with what it holds.
    const start = [0, 3];
    const isInPlace = wordsOff(inside, start) <= wordsOff(around, start) + NEAR;
    const at = insetsOf(around, span([inside]));
    const toWindow = insetsOf(B[0] as Node, span([around]));
    const holdsMark = (k: Node, isBeside: boolean) =>
      seenInBuild(k).some((n) =>
        isBeside
          ? n.height < inside.height * (1 - ALIKE)
          : n.width < inside.width * (1 - ALIKE)
      );
    const isBar = (k: Node, side: number) => {
      const isBeside = side % 2 === 1;
      const deep = isBeside ? k.width : k.height;
      const from = insetsOf(around, span([k]));
      const isOutside =
        deep > NEAR &&
        (from[side] as number) + deep <= (at[side] as number) + NEAR;
      const isLong = isAsLong(k, side, inside);
      const isFilling =
        isPainted && isLong && (at[(side + 2) % 4] as number) <= BESIDE;
      // Where a page ends, what is empty may be the rest of the window: a bar is lower than it.
      const isEdged = isApart && (side !== 2 || deep < inside.height);
      return (
        isOutside &&
        (from[side] as number) + (toWindow[side] as number) <= BESIDE &&
        (isPainted || isLong) &&
        (isEdged || holdsMark(k, isBeside)) &&
        (side === 1 ||
          side === 2 ||
          isFilling ||
          isInPlace ||
          (wordsDrawn[side] as number) < deep - NEAR)
      );
    };
    const others = around.kids
      .map((k) => B[k] as Node)
      .filter((k) => k !== inside && bTexts[k.i]?.size === 0);
    const isRimmed =
      isPainted &&
      isInPlace &&
      [0, 1, 3].some((side) => (at[side] as number) > NEAR) &&
      [0, 1, 3].every((side) => rimOf(inside, side) <= BESIDE);
    return (
      (isRimmed ||
        [0, 1, 2, 3].some((side) => others.some((k) => isBar(k, side)))) &&
      !isDesigns(around, inside)
    );
  };
  /**
   * Of `chain`, from a text of `d` out, what is inside the application's frame, if any: `texts` are
   * the build's of `d`, and only what holds all the page's is around the page.
   */
  const inFrame = (
    d: Node,
    chain: readonly Node[],
    texts: readonly number[]
  ) => {
    if (dTexts[d.i]?.size !== dTexts[pageLayer?.i ?? -1]?.size) {
      return chain;
    }
    const from = chain.findIndex((n) =>
      texts.every((t) => bTexts[n.i]?.has(t))
    );
    const frame = chain.findIndex(
      (around, i) =>
        i > from &&
        from >= 0 &&
        isFrame(around, chain[i - 1] as Node, chain.slice(from, i))
    );
    return frame < 0 ? chain : chain.slice(0, frame);
  };
  /** The build's box that holds what `d` holds, the closest in texts, place and depth. */
  const holderOf = (d: Node): Node | undefined => {
    const want = [...(dTexts[d.i] as Set<number>)]
      .map((t) => pair.get(t))
      .filter((b): b is number => b !== undefined);
    const first = B[want[0] ?? -1];
    if (!first) {
      return;
    }
    const itself = isBoxBySize(d, want, first);
    // The others are told apart by size and place, which say nothing of a box known by its look.
    if (!itself && isBoxByLook(d, want, first)) {
      return first;
    }
    const around = [first.i, ...ancestors(B, first)].map((k) => B[k] as Node);
    const chain = inFrame(d, around, want);
    // A page may be held to the window's height by an element shorter than what it holds, unless
    // the page itself is painted inside that element.
    const isHeldBy = (b: Node) => {
      if (d !== pageLayer) {
        return false;
      }
      const inside = chain.slice(0, chain.indexOf(b));
      const end = Math.max(
        ...[...inside, ...want.map((w) => B[w] as Node)].map(
          (n) => n.y + n.height
        )
      );
      return (
        b.y + b.height < end - NEAR &&
        !inside.some((n) => isPaintedAsPage(n, b))
      );
    };
    const options = chain.filter(
      (b) =>
        (b.text === "" || (b === first && itself)) &&
        want.every((w) => bTexts[b.i]?.has(w))
    );
    let best: Node | undefined;
    let bestKey: number[] = [];
    for (const b of options) {
      // Its texts, then its place; a build whose text wraps otherwise moves the box off its
      // place, and its size tells it from the text's own wrappers. A box that is seen, as large
      // as the design's, is that box wherever it moved in what is around it, and no other's.
      const drawn = isHeldBy(b) ? cutTo(d, b) : outTo(d, b);
      const seen = outTo(b, d);
      const key = [
        (bTexts[b.i]?.size ?? 0) - want.length,
        draws(d) && draws(b) && isSizedAs(drawn, seen) && !isBoxOfAnother(d, b)
          ? 0
          : 1,
        ...offPlace(d, b, drawn, seen),
        -b.depth,
      ];
      if (!best || before(key, bestKey)) {
        best = b;
        bestKey = key;
      }
    }
    return best;
  };
  /** The field drawn as one with the box around `d`, when `d` does not hold it. */
  const fieldBeside = (d: Node): Node | undefined => {
    const box = ancestors(D, d).find((k) => fieldBoxes.has(k));
    const field = D[fieldBoxes.get(box ?? -1) ?? -1];
    return field && !dTexts[d.i]?.has(field.i) ? field : undefined;
  };
  /** The same field, when `d` draws nothing itself. */
  const fieldBesideGroup = (d: Node) =>
    isSeen(d) ? undefined : fieldBeside(d);
  /** Whether `b`, the closest the build has to a group `d` beside a field, holds that field too. */
  const isPartOfEdge = (d: Node, b: Node) => {
    const field = fieldBesideGroup(d);
    return field !== undefined && bTexts[b.i]?.has(pair.get(field.i) as number);
  };
  /** Gives the page `b`, which draws no fill, the one seen behind it where that is the design's. */
  const showPaper = (b: Node) => {
    const behind = b.fill === undefined ? fillBehind(b) : undefined;
    if (behind !== undefined && sameColour(pageLayer?.fill, behind)) {
      Object.assign(b, { fill: behind });
    }
  };
  const pairHolding = () => {
    for (const d of holding) {
      const best = pair.has(d.i) ? undefined : holderOf(d);
      if (best && !isPartOfEdge(d, best)) {
        if (d === pageLayer) {
          showPaper(best);
        }
        pair.set(d.i, best.i);
        if (!taken.has(best.i)) {
          taken.set(best.i, d.i);
        }
      }
    }
  };
  pairHolding();
  /**
   * The design's groups the build leaves out: they draw nothing, and the build draws what they hold
   * straight in the box around them, or draws the box they are around alone. Each is where what it
   * holds is, on both sides, and is no element of the build: it has no looks and no size there.
   */
  const leftOut = new Set<number>();
  /** Whether nothing is drawn at the place of the layer `d`. */
  const isBare = (d: Node) => !stackOf(D, dTexts, d).some(isSeen);
  const isOfField = (k: number) =>
    [inJoined, fieldBoxes, labels].some((of) => of.has(k));
  /**
   * The nearest layer around `d` that the build has an element for, unless one that is seen and
   * that it has none for is nearer.
   */
  const boxAround = (d: Node): Node | undefined => {
    const box = ancestors(D, d)
      .map((k) => D[k] as Node)
      .find(
        (n) => layered(n) && !leftOut.has(n.i) && (pair.has(n.i) || isSeen(n))
      );
    return box && pair.has(box.i) ? box : undefined;
  };
  const leaveOut = (d: Node, box: Node) => {
    leftOut.add(d.i);
    inJoined.set(d.i, box);
    pair.set(d.i, pair.get(box.i) as number);
  };
  /**
   * Whether the build's element for the group `d` is another layer's: that of `box`, around it at
   * another place, or that of a box, or of a group nearer its size, that it is around itself.
   */
  const isAnothers = (d: Node, box: Node) => {
    const b = pair.get(d.i) as number;
    const theirs = B[pair.get(box.i) as number] as Node;
    return (
      (!sameBox(d, box) && [theirs.i, ...ancestors(B, theirs)].includes(b)) ||
      holding.some(
        (n) =>
          pair.get(n.i) === b &&
          ancestors(D, n).includes(d.i) &&
          !sameBox(n, d) &&
          !(isBare(n) && apart(d, B[b] as Node) <= apart(n, B[b] as Node))
      )
    );
  };
  /** Leaves out the groups that hold texts, the outermost first, and gives their boxes back. */
  const leaveOutHolding = () => {
    for (const d of [...holding].reverse()) {
      const box = pair.has(d.i) ? boxAround(d) : undefined;
      if (box && !isOfField(d.i) && isBare(d) && isAnothers(d, box)) {
        leaveOut(d, box);
      }
    }
    for (const [b, d] of [...taken]) {
      if (leftOut.has(d)) {
        taken.delete(b);
      }
    }
    for (const d of holding) {
      const b = pair.get(d.i);
      if (b !== undefined && !leftOut.has(d.i) && !taken.has(b)) {
        taken.set(b, d.i);
      }
    }
  };
  leaveOutHolding();

  /**
   * Texts the build draws as one element with their box, but a field measured to its words
   * (`worded`): their words are where they sit.
   */
  const drawnWithBox = new Set<number>();
  const markDrawnWithBox = () => {
    for (const d of holding) {
      const b = B[pair.get(d.i) ?? -1];
      const t = b && b.text !== "" ? taken.get(b.i) : undefined;
      if (t !== undefined && t !== d.i && !worded.has(t)) {
        drawnWithBox.add(t);
      }
    }
  };
  markDrawnWithBox();
  /**
   * A page none of whose texts is in the build is the build itself: its outermost element, or the
   * one inside it that alone holds the rest and is most alike in its box, about as wide. Words the
   * build lays over that one do not hold a page that shows none.
   * What fills the page in the design is what the page holds, never the page.
   */
  const pairPage = () => {
    const page = D.find((d) => d.id !== undefined);
    let [best] = B;
    if (page?.text !== "" || pair.has(page.i)) {
      return;
    }
    const isAsLarge = (d: Node) => overlap(page, d) >= 1 - ALIKE;
    const isFilled =
      !isSeen(page) && D.some((d) => d !== page && isSeen(d) && isAsLarge(d));
    const isWordless = dTexts[page.i]?.size === 0;
    const onlyIn = (at: Node) => {
      const bare = isWordless
        ? at.kids.filter(
            (k) => bTexts[k]?.size === 0 || !isLaidOver(B[k] as Node)
          )
        : [];
      const [only, ...others] = bare.length > 0 ? bare : at.kids;
      return others.length === 0 ? B[only ?? -1] : undefined;
    };
    for (let at = best; at; ) {
      if (
        best &&
        isPageWide(page, at) &&
        overlap(page, at) > overlap(page, best) &&
        !(best.fill !== undefined && isShownThrough(page, at))
      ) {
        best = at;
      }
      const inside = onlyIn(at);
      // What is seen there is what fills the page in the design, or else the application's paper.
      if (!inside || inside.kids.length === 0 || (isFilled && isSeen(inside))) {
        break;
      }
      at = inside;
    }
    if (best) {
      take(page.i, best.i);
    }
  };
  pairPage();

  // Boxes with no text, by their place within their parent's pair and their size.
  const textless = D.filter(
    (d) => layered(d) && (dTexts[d.i]?.size ?? 0) === 0 && !pair.has(d.i)
  );
  /** What is around `d` and in the build, the nearest first. */
  const holdersOf = (d: Node) => ancestors(D, d).filter((k) => pair.has(k));
  /**
   * Where the build may draw what a box of the design's holds, `PB` being that box's pair: within
   * it. What the edge standing for a field's box holds may be laid over it from anywhere in the page, or
   * be beside it, in the outermost element around it that draws nothing and holds no other text.
   */
  const heldBy = (PB: Node) => {
    if (!edges.has(PB.i)) {
      return { near: within(PB.i), over: new Set<number>() };
    }
    const bare = upTo(
      wrappersOf(B, PB),
      (n) => draws(n) || (bTexts[n.i]?.size ?? 0) > 1
    );
    return {
      near: within((bare.at(-1) ?? PB).i),
      over: new Set(B.filter((b) => isOver(b, PB)).map((b) => b.i)),
    };
  };
  /**
   * What the place of something in the layer `above` is told from, on each side: the box it is
   * in, or, for a group the build leaves out, where that would be around the texts it holds.
   */
  const placedBy = (above: number): [Node | undefined, Node | undefined] => {
    const b = B[pair.get(above) ?? -1];
    const texts = [...(dTexts[above] ?? [])].filter((t) => pair.has(t));
    if (!(b && leftOut.has(above) && texts.length > 0)) {
      return [inJoined.get(above) ?? D[above], b];
    }
    const d = D[above] as Node;
    const mine = span(texts.map((t) => wordsOf(D[t] as Node)));
    const theirs = span(
      texts.map((t) => wordsOf(B[pair.get(t) as number] as Node))
    );
    return [d, placeAround(d, b, mine, theirs)];
  };
  /** Whether the two are about as large, with or without the rings around them. */
  const isSized = (b: Node, d: Node) => {
    const ringed = 2 * (ringAround(b) - ringAround(d));
    return [0, ringed].some(
      (more) =>
        Math.abs(b.width + more - d.width) <= Math.max(3, d.width * ALIKE) &&
        Math.abs(b.height + more - d.height) <= Math.max(3, d.height * ALIKE)
    );
  };
  /** Whether `b` is a control the browser draws, whose box the design's `d` is only the mark in. */
  const isWholeOf = (b: Node, d: Node) =>
    isControl(b) &&
    ancestors(D, d).some((k) => {
      const n = D[k] as Node;
      return isSeen(n) && !pair.has(k) && isSized(b, n);
    });
  /** Whether `n` of `side` holds no text and stands for nothing yet. */
  const isSpare = (side: Side, n: Node) =>
    n.text === "" &&
    !side.matched.has(n.i) &&
    (side.texts[n.i]?.size ?? 0) === 0;
  /** Whether the build's `b` may stand for the textless `d`, by what each shows and holds. */
  const isFree = (b: Node, d: Node) => {
    if (!isSpare(inBuild, b) || isWholeOf(b, d)) {
      return false;
    }
    const held = seenOf(d).filter((n) => n !== d);
    const builds = seenInBuild(b).filter((n) => n !== b);
    const bare = !isSeen(d) || (draws(d) && !isSeen(b));
    if (bare && held.some((n) => pair.has(n.i))) {
      // A button that draws nothing, or lost its fill, is around its icon in the build too.
      const theirs = new Set(held.map((n) => pair.get(n.i)));
      return builds.some((n) => theirs.has(n.i));
    }
    if (isSeen(b)) {
      // A button whose icon is lost is no other icon. Where its icon is no layer, a component's
      // instance is one element with it.
      return isSeen(d) || builds.length > 0 || !held.some(layered);
    }
    if (builds.length === 0) {
      // An empty element is a box that lost its fill, or a button left without its icon. It is no
      // picture, and a part that is no layer is listed as lost, not as one in other looks.
      return isSeen(d)
        ? draws(d) && layered(d)
        : held.length === 0 || held.some(layered);
    }
    // One that draws nothing is no icon while it holds one, and is no other's button.
    return held.length > 0 && builds.some((n) => !taken.has(n.i));
  };
  /**
   * Whether the two may be one icon: a mask is filled with its colour, and a drawing has no fill. A
   * box in another colour than the drawing's is no mask, but what an icon is lost from.
   */
  const isSameIcon = (b: Node, d: Node) =>
    seenOf(d).length === 1 &&
    seenInBuild(b).length === 1 &&
    [
      [b, d],
      [d, b],
    ].some(
      ([n, other]) =>
        n?.fill === undefined &&
        PICTURES.has(n?.tag ?? "") &&
        (other?.cutOut === true ||
          other?.fill === undefined ||
          sameColour(other.fill, n?.ink))
    );
  /** Whether one is in a ring and the other has no line: what is around that one may draw it. */
  const isLinedAround = (b: Node, d: Node) =>
    [
      [b, d],
      [d, b],
    ].some(([n, o]) => n && ringAround(n) > 0 && o?.border === undefined) &&
    isOfSize(b, d, 0.5);
  /** What other looks cost a pair, by its fill, its border and whether it is seen. */
  const looksCost = (b: Node, d: Node) => {
    const [mine, theirs] = asSameLine(d, b);
    return (
      (sameColour(theirs.fill, mine.fill) || isSameIcon(b, d)
        ? 0
        : OTHER_LOOK) +
      (sameBorder(theirs.border, mine.border) || isLinedAround(b, d)
        ? 0
        : OTHER_LOOK) +
      (isSeen(d) && !isSeen(b) ? OTHER_LOOK : 0)
    );
  };
  /** What it costs the box `d` to be the build's photo `b`, while the photo that fills `d` has no pair. */
  const photoCost = (b: Node, d: Node) =>
    isPhoto(b) &&
    !isPicture(d) &&
    seenOf(d).some(
      (n) =>
        isPhoto(n) &&
        !pair.has(n.i) &&
        Math.abs(n.width - d.width) <= NEAR &&
        Math.abs(n.height - d.height) <= NEAR
    )
      ? OTHER_LOOK
      : 0;
  /** Whether the two are of one size and one look: one of them may be the other, moved. */
  const isTwin = (b: Node, d: Node) =>
    isPicture(b) === isPicture(d) &&
    (isPicture(d) || looksCost(b, d) === 0) &&
    Math.abs(b.width - d.width) <= NEAR &&
    Math.abs(b.height - d.height) <= NEAR;
  /**
   * Of the design's icons and icon buttons that their pictures told in a row, where their places
   * told another, and of all that each holds: that one, and the build's one it is, from which the
   * places of what it holds are told.
   */
  const itemsKnown = new Map<number, readonly [Node, Node]>();
  /** That item and the build's, where `above`, a holder of `d`, is what holds the item. */
  const itemAround = (d: Node, above: number) => {
    const item = itemsKnown.get(d.i);
    return item === itemsKnown.get(above) ? undefined : item;
  };
  /** What the build has of the ones it adds to such a row, which the design draws nowhere there. */
  const addedToRow = new Set<number>();
  /** What the build has of the others of such a row, each with the design's one it surely is of. */
  const knownInRow = new Map<number, Node>();
  /**
   * What stands for nothing yet where the build may draw what the box that is paired with `PB`
   * holds, and whether each may be laid over that from anywhere.
   */
  const spareIn = (PB: Node) => {
    const { near, over } = heldBy(PB);
    return [...new Set([...over, ...near])].flatMap((k) => {
      const b = B[k] as Node;
      return isSpare(inBuild, b) ? [{ b, isOverIt: over.has(k) }] : [];
    });
  };
  /**
   * The build's free textless boxes `d` may be, with a cost: at most `moved` px from its place
   * within the pair of its nearest holder, or over that place within the pair of the holder
   * `further` out. One sought at its very place has its looks too. `spare` tells what is free in
   * that pair.
   */
  const textlessOptionsOf = (
    d: Node,
    further: number,
    moved: number,
    spare: typeof spareIn
  ): [number, number, number][] => {
    const above = holdersOf(d)[further] ?? -1;
    const [P, PB] = itemAround(d, above) ?? placedBy(above);
    if (!(P && PB)) {
      return [];
    }
    const cx = d.x + d.width / 2 - P.x;
    const cy = d.y + d.height / 2 - P.y;
    const options: [number, number, number][] = [];
    for (const { b, isOverIt } of spare(PB)) {
      const dx = Math.abs(b.x + b.width / 2 - PB.x - cx);
      const dy = Math.abs(b.y + b.height / 2 - PB.y - cy);
      const distance = dx + dy;
      const placed =
        further === 0 || moved === AT_PLACE
          ? distance <= moved || (moved > AT_PLACE && isOverIt)
          : dx <= d.width / 2 && dy <= d.height / 2;
      // Most are elsewhere, and looks take the longest to compare: they come last.
      if (placed && isFree(b, d) && isSized(b, d)) {
        const looks = looksCost(b, d) + photoCost(b, d);
        options.push([distance + looks, d.i, b.i]);
      }
    }
    // At its place, one in another look waits for the search of what moved, after all that match.
    return moved > AT_PLACE
      ? options
      : options.filter(([cost]) => cost < OTHER_LOOK);
  };
  const pairByPlace = (
    boxes: readonly Node[],
    further: number,
    moved: number
  ) => {
    // Nothing is paired until all the options are known, so what is free in a box is listed once.
    const spareBy = new Map<Node, ReturnType<typeof spareIn>>();
    const spare = (PB: Node) => {
      const known = spareBy.get(PB) ?? spareIn(PB);
      spareBy.set(PB, known);
      return known;
    };
    const options = boxes.flatMap((d) =>
      textlessOptionsOf(d, further, moved, spare)
    );
    options.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
    for (const [, d, b] of options) {
      if (!pair.has(d) && isFree(B[b] as Node, D[d] as Node)) {
        take(d, b);
      }
    }
  };
  /**
   * What is seen and holds no text: an icon that is no layer too, which a component's instance
   * draws and a lost one beside it would take.
   */
  const seenBoxes = D.filter(
    (d) =>
      isSeen(d) &&
      d.text === "" &&
      (dTexts[d.i]?.size ?? 0) === 0 &&
      !pair.has(d.i)
  );
  const seenAt = new Set(seenBoxes.map((d) => d.i));
  const inTurn = (boxes: readonly Node[], turnOf: (d: Node) => number) => {
    const turns = new Map<number, Node[]>();
    for (const d of boxes) {
      turns.set(turnOf(d), [...(turns.get(turnOf(d)) ?? []), d]);
    }
    return [...turns].sort(([a], [b]) => a - b).map(([, turn]) => turn);
  };
  const turnsOfSeen = inTurn(
    seenBoxes,
    (d) => ancestors(D, d).filter((k) => seenAt.has(k)).length
  );
  const turnsOfHolders = inTurn(
    textless.filter((d) => !isSeen(d)),
    (d) => d.depth
  );
  /**
   * What is seen first, the outermost before what is in it, then what draws nothing and only holds
   * some of it, then what is seen again, now that its holder may be known.
   */
  const turns = [...turnsOfSeen, ...turnsOfHolders, ...turnsOfSeen];
  /** Pairs by place, turn by turn, what `isAsked` of what has no pair yet. */
  const pairInTurn = (
    further: number,
    moved: number,
    isAsked: (d: Node) => boolean = () => true
  ) => {
    for (const turn of turns) {
      pairByPlace(
        turn.filter((d) => !pair.has(d.i) && isAsked(d)),
        further,
        moved
      );
    }
  };
  /** All of it at its place before any that moved, so that a lost one takes no neighbour's. */
  const pairTextless = () => {
    const deepest = Math.max(0, ...D.map((d) => d.depth));
    for (let further = 0; further <= deepest; further += 1) {
      pairInTurn(further, AT_PLACE);
    }
    pairInTurn(0, MOVED);
    // A build with fewer elements around a box may draw it outside the pair of its holder.
    for (let further = 1; further <= deepest; further += 1) {
      pairInTurn(further, MOVED);
    }
  };
  pairTextless();
  const picturesIn = (n: Node, side: Side) =>
    (side === inBuild ? seenInBuild(n) : seenOf(n)).filter(isPicture);
  /** Whether the build's `b` shows the pictures the design's `d` does, one for one. */
  const hasPicturesOf = (b: Node, d: Node) => {
    const theirs = picturesIn(b, inBuild);
    const mine = picturesIn(d, inDesign);
    return (
      mine.length === theirs.length &&
      mine.every((n, at) => isSamePicture(theirs[at]?.glyph, n.glyph))
    );
  };
  const isSizeOf = (b: Node, d: Node) =>
    Math.abs(b.width - d.width) <= NEAR &&
    Math.abs(b.height - d.height) <= NEAR;
  /**
   * Whether the build's `b` is like the textless `d` wherever it is: of its size, of no other name,
   * and with the same pictures, which tell it in any looks. One with no picture is told by its
   * looks.
   */
  const isLike = (b: Node, d: Node) =>
    isSizeOf(b, d) &&
    isPicture(b) === isPicture(d) &&
    (["alt", "label"] as const).every(
      (key) => !(b[key] && d[key]) || b[key] === d[key]
    ) &&
    hasPicturesOf(b, d) &&
    (picturesIn(d, inDesign).length > 0 || looksCost(b, d) === 0);
  /** Whether the free `b` may be the lost `d`, wherever it is: like it, and showing something. */
  const mayBe = (b: Node, d: Node) => {
    const theirs = picturesIn(b, inBuild);
    return (
      isLike(b, d) &&
      isFree(b, d) &&
      seenInBuild(b).length > 0 &&
      picturesIn(d, inDesign).every((n, at) => {
        const own = (theirs[at] as Node).i;
        return pair.has(n.i) ? pair.get(n.i) === own : !taken.has(own);
      })
    );
  };
  const isNested = ({ nodes }: Side, a: Node, b: Node) =>
    ancestors(nodes, a).includes(b.i) || ancestors(nodes, b).includes(a.i);
  /** The paired element that holds `n` on its side, with nothing between them seen: -1 for none. */
  const pairedAround = (n: Node, { matched, nodes }: Side) => {
    const holder = ancestors(nodes, n).find(
      (k) => matched.has(k) || isSeen(nodes[k] as Node)
    );
    return holder !== undefined && matched.has(holder) ? holder : -1;
  };
  /** What of the design is paired by its place: it is seen, or holds what is, with no text in it. */
  const byPlace = [...new Set([...seenBoxes, ...textless])];
  const placed = new Set(byPlace.map((d) => d.i));
  /**
   * Whether the places in `holder` leave it open that `b` is `d`: `d` may have taken the place of
   * one like it, which then moved to `b`; or a stranger of its size stands in another's place, and
   * that one is lost as well.
   */
  const isUnsure = (d: Node, b: Node, holder: number) => {
    const [P, PB] = placedBy(holder);
    const isAtPlaceOf = (other: Node) =>
      P !== undefined &&
      PB !== undefined &&
      Math.abs(other.x - PB.x - (d.x - P.x)) +
        Math.abs(other.y - PB.y - (d.y - P.y)) <=
        MOVED;
    return byPlace.some((e) => {
      const other = B[pair.get(e.i) ?? -1];
      return (
        other !== undefined &&
        pairedAround(e, inDesign) === holder &&
        ((isSizeOf(other, d) && !hasPicturesOf(other, e)) ||
          (isLike(b, e) &&
            isLike(other, d) &&
            isAtPlaceOf(other) &&
            looksCost(b, e) + looksCost(other, d) <=
              looksCost(b, d) + looksCost(other, e)))
      );
    });
  };
  /** Pairs each of `asked` by its place, first with what is at it and then with what is near. */
  const pairWithin = (asked: { readonly has: (d: number) => boolean }) => {
    pairInTurn(0, AT_PLACE, (n) => asked.has(n.i));
    pairInTurn(0, MOVED, (n) => asked.has(n.i));
  };
  /** Pairs `d` with `b`, and what `d` holds with what is at its place in `b`. */
  const pairWhole = (d: Node, b: Node) => {
    take(d.i, b.i);
    pairWithin(within(d.i, D));
  };
  /**
   * The one of `among` that `d` may be, as `isFit` says: of some around each other, the one seen as
   * `d` is.
   */
  const onlyOneFor = (
    d: Node,
    among: readonly Node[],
    isFit: (b: Node, d: Node) => boolean
  ) => {
    let one: Node | undefined;
    for (const b of among) {
      if (!isFit(b, d)) {
        continue;
      }
      if (one && !isNested(inBuild, one, b)) {
        return;
      }
      if (!one || (isSeen(one) !== isSeen(d) && isSeen(b) === isSeen(d))) {
        one = b;
      }
    }
    return one;
  };
  /** What of the design `b` stands for by its place alone, showing other pictures than it. */
  const mistakenFor = (b: Node) => {
    const e = D[taken.get(b.i) ?? -1];
    return e && placed.has(e.i) && pair.get(e.i) === b.i && !hasPicturesOf(b, e)
      ? e
      : undefined;
  };
  /** Takes back what `d` and all it holds are paired with in `b`. */
  const release = (d: Node, b: Node) => {
    const theirs = within(b.i);
    for (const n of within(d.i, D)) {
      const own = pair.get(n);
      if (own !== undefined && theirs.has(own)) {
        pair.delete(n);
        taken.delete(own);
      }
    }
  };
  /** What the build has in `PB`, with nothing between them that is paired or seen. */
  const directlyIn = (PB: number) =>
    [...within(PB)]
      .map((k) => B[k] as Node)
      .filter((b) => pairedAround(b, inBuild) === PB);
  /** What the lost `d` is in `PB`, where it stands for another there and can be only `d`. */
  const mistakenIn = (PB: number, d: Node, lost: readonly Node[]) => {
    const b = onlyOneFor(
      d,
      directlyIn(PB),
      (it) =>
        isLike(it, d) &&
        isSeen(it) === isSeen(d) &&
        (isSpare(inBuild, it) || mistakenFor(it) !== undefined)
    );
    const isOthers = (e: Node) =>
      e !== d &&
      !pair.has(e.i) &&
      !isNested(inDesign, d, e) &&
      b !== undefined &&
      isLike(b, e);
    return lost.some(isOthers) ? undefined : b;
  };
  /**
   * Gives each lost layer its own pictures back where they stand for another by their place: of a
   * row's icon buttons the one left out is lost, and none that took its place. The one they stood
   * for is lost then, and asked in turn.
   */
  const pairByPictures = () => {
    const lost = byPlace.filter((d) => !pair.has(d.i) && layered(d));
    for (const d of lost) {
      const PB = pair.get(pairedAround(d, inDesign));
      if (
        PB === undefined ||
        pair.has(d.i) ||
        picturesIn(d, inDesign).length === 0
      ) {
        continue;
      }
      const b = mistakenIn(PB, d, lost);
      const other = b && mistakenFor(b);
      if (b && other) {
        release(other, b);
        pairWhole(d, b);
        lost.push(other);
      }
    }
  };
  pairByPictures();
  /** The layers nearest under `d`, paired or not, through elements that are no layer. */
  const layerKids = (d: Node): number[] => {
    const out: number[] = [];
    const walk = (k: number) => {
      if (pair.has(k) || D[k]?.id !== undefined) {
        out.push(k);
      } else {
        for (const g of D[k]?.kids ?? []) {
          walk(g);
        }
      }
    };
    for (const k of d.kids) {
      walk(k);
    }
    return out;
  };
  /** Whether `d` lays out what it holds in a row. */
  const isRow = (d: Node) =>
    (directionOf(layers[d.id ?? ""]) ?? d.flow) === "row";
  /**
   * What `d` stands for beside others: itself, or the outermost of the wrappers around it alone that
   * the build has no element for.
   */
  const outermostWrapperOf = (d: Node): Node => {
    const outer = D[d.parent];
    return outer && outer.kids.length === 1 && !pair.has(outer.i)
      ? outermostWrapperOf(outer)
      : d;
  };
  /** What `d` is around alone, through every wrapper the build has no element for; else `d`. */
  const unwrapped = (d: Node): Node => {
    const [only, ...others] = d.kids;
    return only === undefined || others.length > 0 || pair.has(d.i)
      ? d
      : unwrapped(D[only] as Node);
  };
  /** Whether each thing `d` lays out has a place of its own along its row or its column. */
  const isOneByOne = (d: Node) => {
    const pos = isRow(d) ? "x" : "y";
    const places = layerKids(d)
      .map((k) => (D[k] as Node)[pos])
      .sort((p, q) => p - q);
    return places.every((at, n) => n === 0 || at - (places[n - 1] ?? 0) >= 2);
  };
  /** How round the corners of `n` are seen: no more than half of it. */
  const roundnessOf = (n: Node) =>
    Math.min(n.radius, n.width / 2, n.height / 2);
  /** What all that is seen of `b` but which pictures it shows costs it as `d`. */
  const lookCostBesidePictures = (b: Node, d: Node) => {
    const theirs = picturesIn(b, inBuild);
    const others = picturesIn(d, inDesign).filter((n, at) => {
      const [own, its] = [n, theirs[at]].map((one) => one?.ink ?? one?.fill);
      return its !== undefined && !sameColour(its, own);
    });
    return (
      looksCost(b, d) +
      (Math.abs(roundnessOf(b) - roundnessOf(d)) <= NEAR ? 0 : OTHER_LOOK) +
      ((b.opacity ?? 1) === (d.opacity ?? 1) ? 0 : OTHER_LOOK) +
      others.length * OTHER_LOOK
    );
  };
  /**
   * The ones of `all`, which stand in one line, that hold each other's pictures all round, from `d`
   * on: each with the one of the build that is like it and no other of them, at the place of the
   * next. None where that leads to none, to more than one or to one of the others again, nor where
   * the looks stayed at their places. Each it comes by joins `walked`: from any of them on, it is
   * the same round, or none, and so it is for one that leads to them.
   */
  const roundFrom = (d: Node, all: readonly Node[], walked: Set<Node>) => {
    const pairOf = (e: Node) => B[pair.get(e.i) as number] as Node;
    const turned: { readonly b: Node; readonly d: Node }[] = [];
    let at = d;
    do {
      const own = at;
      walked.add(own);
      const [next, ...others] = all.filter((e) => isLike(pairOf(e), own));
      if (
        next === undefined ||
        others.length > 0 ||
        (next !== d && walked.has(next)) ||
        all.some((e) => e !== own && isLike(pairOf(next), e))
      ) {
        return [];
      }
      turned.push({ b: pairOf(next), d: own });
      at = next;
    } while (at !== d);
    const costOf = (of: (one: (typeof turned)[number]) => Node) =>
      turned.reduce(
        (sum, one) => sum + lookCostBesidePictures(of(one), one.d),
        0
      );
    // Where the looks are at their places, only the pictures are not.
    return costOf((one) => one.b) <= costOf((one) => pairOf(one.d))
      ? turned
      : [];
  };
  /**
   * Pairs by their pictures those of a row or a column that stand in each other's places, two or
   * more all round, so that their order tells of it.
   */
  const pairTurnedRound = () => {
    const lines = new Map<number, readonly Node[]>();
    const walked = new Set<Node>();
    /** What of the line `d` has a pair and shows pictures, where each has a place of its own. */
    const pairedIn = (d: Node) =>
      (isOneByOne(d) ? layerKids(d) : [])
        .map((k) => unwrapped(D[k] as Node))
        .filter(
          (n) =>
            placed.has(n.i) &&
            layered(n) &&
            pair.has(n.i) &&
            picturesIn(n, inDesign).length > 0
        );
    for (const first of byPlace) {
      const b = B[pair.get(first.i) ?? -1];
      const line = D[outermostWrapperOf(first).parent];
      if (!(b && line) || walked.has(first) || hasPicturesOf(b, first)) {
        continue;
      }
      const inLine = lines.get(line.i) ?? pairedIn(line);
      lines.set(line.i, inLine);
      const turned = inLine.includes(first)
        ? roundFrom(first, inLine, walked)
        : [];
      for (const { d } of turned) {
        release(d, B[pair.get(d.i) as number] as Node);
      }
      for (const one of turned) {
        pairWhole(one.d, one.b);
      }
    }
  };
  /**
   * Gives a picture of a paired box the one its pair shows for it, where each of the two had the
   * other's by its place alone: a button found by its fill had its icon in the one now there.
   */
  const keepPicturesInTheirBoxes = () => {
    for (const d of byPlace) {
      const b = B[pair.get(d.i) ?? -1];
      if (!b || b === B[pair.get(d.parent) ?? -1] || !hasPicturesOf(b, d)) {
        continue;
      }
      const theirs = picturesIn(b, inBuild);
      for (const [at, n] of picturesIn(d, inDesign).entries()) {
        const own = theirs[at] as Node;
        const had = B[pair.get(n.i) ?? -1];
        const other = D[taken.get(own.i) ?? -1];
        if (
          had &&
          other &&
          !theirs.includes(had) &&
          isSamePicture(had.glyph, other.glyph)
        ) {
          take(n.i, own.i);
          take(other.i, had.i);
        }
      }
    }
  };
  keepPicturesInTheirBoxes();
  /** What `line` holds side by side that shows pictures and no text: its icons and icon buttons. */
  const itemsOf = (line: Node, side: Side) =>
    line.kids
      .map((k) => side.nodes[k] as Node)
      .filter(
        (n) => side.texts[n.i]?.size === 0 && picturesIn(n, side).length > 0
      );
  /** Whether `b` shows the pictures of `d`, of which nothing is told to be elsewhere. */
  const isItemOf = (b: Node, d: Node) =>
    hasPicturesOf(b, d) &&
    [...within(d.i, D)].every((n) => placed.has(n) || !pair.has(n));
  /** What the looks and the size of the item `b` cost it as `d`, by the outermost seen of each. */
  const itemCost = (b: Node, d: Node) => {
    const [built] = seenInBuild(b);
    const [drawn] = seenOf(d);
    return built && drawn
      ? lookCostBesidePictures(built, drawn) +
          (isSizeOf(built, drawn) ? 0 : OTHER_LOOK)
      : OTHER_LOOK;
  };
  /** Whether nothing of `n`, one of `side`, has a pair yet. */
  const isUnpaired = (n: Node, side: Side) =>
    [...within(n.i, side.nodes)].every((k) => !side.matched.has(k));
  /**
   * Whether the item `b` of the build is one the design has elsewhere than among `drawn`: told in
   * another row, told by more than its place, or at the place of one with its pictures.
   */
  const isItemElsewhere = (b: Node, drawn: readonly Node[]) => {
    const isAmong = (n: Node) => drawn.some((d) => within(d.i, D).has(n.i));
    return [...within(b.i)].some((n) => {
      const known = knownInRow.get(n);
      const own = D[taken.get(n) ?? -1];
      if (known || !own) {
        return known !== undefined && !isAmong(known);
      }
      return (
        !placed.has(own.i) ||
        (isSamePicture((B[n] as Node).glyph, own.glyph) && !isAmong(own))
      );
    });
  };
  /**
   * Whether the design draws the item `at` of `built` and one beside it as one, as large as both:
   * not where the one beside it is of the design's size by itself.
   */
  const isPartOfOne = (
    built: readonly Node[],
    drawn: readonly Node[],
    at: number
  ) =>
    [at - 1, at].some((d) => {
      const one = drawn[d];
      const beside = built[d === at ? at + 1 : at - 1];
      if (!(one && beside) || isSizeOf(beside, one)) {
        return false;
      }
      const both = span([built[at] as Node, beside]);
      return (
        one.width >= (both.right - both.left) * MOST &&
        one.height >= (both.bottom - both.top) * MOST
      );
    });
  /**
   * The places in `built` the added one may have: without it, each of the others shows the pictures
   * of the one of `drawn` at its turn.
   */
  const placesOfAdded = (built: readonly Node[], drawn: readonly Node[]) => {
    const isAt = (b: number, d: number) =>
      isItemOf(built[b] as Node, drawn[d] as Node);
    let last = 0;
    while (last < drawn.length && isAt(last, last)) {
      last += 1;
    }
    let first = drawn.length;
    while (built[first] && first > 0 && isAt(first, first - 1)) {
      first -= 1;
    }
    return { first, last };
  };
  /**
   * Which of `built`, one more than `drawn`, is the added one, where the others are surely the
   * design's. Of some with the same pictures, it is the one without which the others differ least
   * in their looks and sizes; and of some as good, the one that stands for nothing, or the last.
   */
  const addedAmong = (built: readonly Node[], drawn: readonly Node[]) => {
    const { first, last } = placesOfAdded(built, drawn);
    const costAt = (b: number, d: number) =>
      itemCost(built[b] as Node, drawn[d] as Node);
    let cost = 0;
    const costs = built.slice(first, last + 1).map((own, n) => {
      const at = first + n;
      // With the added one a place further on, the one before it is the design's.
      cost += n > 0 ? costAt(at - 1, at - 1) - costAt(at, at - 1) : 0;
      return { at, cost, isTaken: !isUnpaired(own, inBuild) };
    });
    const [best] = costs
      .filter(({ at }) => !isPartOfOne(built, drawn, at))
      .sort(
        (a, b) =>
          a.cost - b.cost ||
          Number(a.isTaken) - Number(b.isTaken) ||
          b.at - a.at
      );
    return best?.at;
  };
  /**
   * The row or the column the build's `b` stands in: the nearest around it that holds more, past
   * what wraps `b` alone, as a list's own element for each of its buttons.
   */
  const lineAround = (b: Node): Node | undefined => {
    const outer = B[b.parent];
    return outer && outer.kids.length === 1 ? lineAround(outer) : outer;
  };
  /** What lays out what the build's `b` holds: `b`, or the row that is all there is in it. */
  const innerLineOf = (b: Node): Node => {
    const [only, ...others] = b.kids;
    return only === undefined || others.length > 0
      ? b
      : innerLineOf(B[only] as Node);
  };
  /** Whether `line` is as large as the only one of `drawn`: what stands for it may be that one's. */
  const isRoundOne = (line: Node, drawn: readonly Node[]) =>
    drawn.length === 1 && isSizeOf(drawn[0] as Node, line);
  /**
   * What in the build may lay out the items `drawn` of the design's `line`: its pair, and what holds
   * the ones they stand for, the one that holds the most of them first.
   */
  const linesFor = (line: Node, drawn: readonly Node[]) => {
    const own = B[pair.get(line.i) ?? -1];
    const counts = new Map<Node, number>();
    if (own && !isRoundOne(line, drawn)) {
      counts.set(innerLineOf(own), drawn.length);
    }
    for (const d of drawn) {
      const n = [...within(d.i, D)].find((k) => pair.has(k));
      const b = B[pair.get(n ?? -1) ?? -1];
      const around = b && lineAround(b);
      if (around) {
        counts.set(around, (counts.get(around) ?? 0) + 1);
      }
    }
    return [...counts].sort(([, a], [, b]) => b - a).map(([around]) => around);
  };
  /**
   * Whether the build's `b` is the group `d` but for what the added one takes in it: each way it is
   * of its size, or has the space of `d` around what it holds. One that draws nothing and fills its
   * box on one side only is left out, as where nothing is added: its width says nothing seen.
   */
  const isGroupGrown = (d: Node, b: Node) => {
    const spaceIn = (n: Node, all: Node[]) => {
      const held = span(n.kids.map((k) => all[k] as Node));
      return {
        across: n.width - (held.right - held.left),
        down: n.height - (held.bottom - held.top),
      };
    };
    const [mine, theirs] = [spaceIn(d, D), spaceIn(b, B)];
    const isNear = (one: number, other: number) =>
      Math.abs(one - other) <= NEAR;
    return (
      draws(d) ||
      ((isNear(b.width, d.width) || isNear(theirs.across, mine.across)) &&
        (isNear(b.height, d.height) || isNear(theirs.down, mine.down)))
    );
  };
  /**
   * Gives the design's `line` the build's row `b`, that the added one made larger. By its size a
   * holder of `line` stood for `b`, and gets what is around `b`. One as large as its only item has
   * no pair of its own: what differs in it would be told of the item.
   */
  const pairLine = (line: Node, drawn: readonly Node[], b: Node) => {
    if (!isSpare(inDesign, line)) {
      return;
    }
    const holder = D[taken.get(b.i) ?? -1];
    const outer = B[b.parent];
    if (
      holder &&
      outer &&
      placed.has(holder.i) &&
      within(holder.i, D).has(line.i) &&
      isSpare(inBuild, outer)
    ) {
      taken.delete(b.i);
      take(holder.i, outer.i);
    }
    if (
      isSpare(inBuild, b) &&
      !isRoundOne(line, drawn) &&
      isGroupGrown(line, b)
    ) {
      take(line.i, b.i);
    }
  };
  /**
   * Pairs the groups around the design's `line` that have no pair with those around the build's row
   * `b`, that the added one made larger, where they hold the same pictures but for that one.
   */
  const pairHolders = (line: Node, b: Node) => {
    const around = ancestors(B, b).map((k) => B[k] as Node);
    for (const k of ancestors(D, line)) {
      const d = D[k] as Node;
      const drawn = picturesIn(d, inDesign);
      if (!isSpare(inDesign, d) || d.kids.length < 2) {
        continue;
      }
      const own = around.find((n) => {
        const built = isSpare(inBuild, n)
          ? picturesIn(n, inBuild).filter((one) => !addedToRow.has(one.i))
          : [];
        return (
          n.kids.length > 1 &&
          built.length === drawn.length &&
          isGroupGrown(d, n) &&
          built.every((one, at) => isSamePicture(one.glyph, drawn[at]?.glyph))
        );
      });
      if (own) {
        take(d.i, own.i);
      }
    }
  };
  /**
   * Pairs by their pictures the icons and the icon buttons of a row or a column to which the build
   * adds one, wherever it stands among them, and the row itself: by their places, each stood for
   * the one beside it, and the last was left over, or stood for one of the row beside, which is
   * asked then. Only where each of the others is surely the design's, in its order.
   */
  const pairBesideAdded = () => {
    const settledRows = new Set<Node>();
    const grownRows = new Map<Node, Node>();
    const released = new Set<number>();
    const takeBack = (d: number | undefined) => {
      if (d !== undefined) {
        taken.delete(pair.get(d) as number);
        pair.delete(d);
        released.add(d);
      }
    };
    /** Gives the design's item `d` the build's `b`, and takes back what either had by its place. */
    const settle = (d: Node, b: Node) => {
      const mine = within(d.i, D);
      const theirs = within(b.i);
      const wrong = [
        ...[...mine].filter(
          (n) => pair.has(n) && !theirs.has(pair.get(n) ?? -1)
        ),
        ...[...theirs]
          .flatMap((n) => taken.get(n) ?? [])
          .filter((n) => !mine.has(n)),
      ];
      for (const n of theirs) {
        knownInRow.set(n, d);
      }
      if (wrong.length === 0 && !isUnpaired(d, inDesign)) {
        return;
      }
      for (const n of wrong) {
        takeBack(n);
      }
      // One value for all of the item: what tells whether a holder is in the same one.
      const item = [d, b] as const;
      for (const n of mine) {
        itemsKnown.set(n, item);
      }
    };
    /** Pairs the items `drawn` of `line` with `its`, those of its row `around` in the build. */
    const settleRow = (
      line: Node,
      drawn: readonly Node[],
      around: Node,
      its: readonly Node[]
    ) => {
      settledRows.add(around);
      pairLine(line, drawn, around);
      for (const [at, d] of drawn.entries()) {
        settle(d, its[at] as Node);
      }
    };
    /** Pairs those of a row with one more in the build. */
    const settleWithAdded = (line: Node, drawn: readonly Node[]) => {
      for (const around of linesFor(line, drawn)) {
        const built = itemsOf(around, inBuild);
        const at =
          built.length === drawn.length + 1 &&
          !settledRows.has(around) &&
          !built.some((b) => isItemElsewhere(b, drawn))
            ? addedAmong(built, drawn)
            : undefined;
        const its = built.toSpliced(at ?? 0, 1);
        // One alone has none beside it that tells whose row it is: it has its size too.
        if (
          at !== undefined &&
          (its.length > 1 || isSizeOf(its[0] as Node, drawn[0] as Node))
        ) {
          for (const n of within((built[at] as Node).i)) {
            addedToRow.add(n);
            takeBack(taken.get(n));
          }
          grownRows.set(line, around);
          settleRow(line, drawn, around, its);
          return;
        }
      }
    };
    /** Whether the `built` of a row are the items `drawn` as the design has them, each its own. */
    const areItems = (built: readonly Node[], drawn: readonly Node[]) =>
      built.length === drawn.length &&
      placesOfAdded(built, drawn).last === drawn.length &&
      !built.some((b) => isItemElsewhere(b, drawn)) &&
      (built.length > 1 || isSizeOf(built[0] as Node, drawn[0] as Node));
    type Row = readonly [Node, readonly Node[]];
    let builtRows: readonly Row[] | undefined;
    const rowsWithin = new Map<number, readonly Row[]>();
    /** The build's row of the items `drawn` where nothing of the design's `line` tells which it is. */
    const onlyRowOf = (line: Node, drawn: readonly Node[]) => {
      builtRows ??= B.toReversed()
        .map((b) => [b, itemsOf(b, inBuild)] as const)
        .filter(([, built]) => built.length > 0);
      const holder = pair.get(pairedAround(line, inDesign)) ?? -1;
      let there = rowsWithin.get(holder);
      if (!there) {
        const held = B[holder] ? within(holder) : new Set<number>();
        there = builtRows.filter(([b]) => held.has(b.i));
        rowsWithin.set(holder, there);
      }
      const [only, ...others] = there
        .filter(([b, built]) => !settledRows.has(b) && areItems(built, drawn))
        .map(([b]) => b);
      // The innermost: what is around a row that shows nothing else holds the same as an item.
      return only && others.every((b) => within(b.i).has(only.i))
        ? only
        : undefined;
    };
    /** Pairs those of a row with as many in the build, one of which stood for the added one. */
    const settleAsMany = (line: Node, drawn: readonly Node[]) => {
      const around =
        linesFor(line, drawn).find(
          (b) => !settledRows.has(b) && areItems(itemsOf(b, inBuild), drawn)
        ) ?? onlyRowOf(line, drawn);
      if (around) {
        settleRow(line, drawn, around, itemsOf(around, inBuild));
      }
    };
    // The innermost first: a row of one icon is no icon of what is around the row.
    const rows = D.toReversed()
      .filter((line) => line.kids.length > 0)
      .map((line) => [line, itemsOf(line, inDesign)] as const)
      .filter(([, drawn]) => drawn.length > 0);
    for (const [line, drawn] of rows) {
      if (!drawn.every((d) => isUnpaired(d, inDesign))) {
        settleWithAdded(line, drawn);
      }
    }
    /** Whether a picture of the item `d` is left with none, or with one that is not it. */
    const isAstray = (d: Node) =>
      picturesIn(d, inDesign).some(
        (n) =>
          !(
            itemsKnown.has(n.i) ||
            isSamePicture(B[pair.get(n.i) ?? -1]?.glyph, n.glyph)
          )
      );
    // The outermost first: a row tells the buttons in it, each around its icon, and not the reverse.
    for (const [line, drawn] of addedToRow.size > 0 ? rows.toReversed() : []) {
      if (drawn.some(isAstray)) {
        settleAsMany(line, drawn);
      }
    }
    if (itemsKnown.size > 0) {
      pairWithin(itemsKnown);
    }
    for (const [line, around] of grownRows) {
      pairHolders(line, around);
    }
    if ([...released].some((n) => !pair.has(n))) {
      pairByPictures();
    }
  };
  pairBesideAdded();
  pairTurnedRound();
  /**
   * What the build draws with no text beside its `PB`: in what is around that and no other text, and
   * straight before and after a box of one text, up to the next text there.
   */
  const drawnBeside = (PB: number) => {
    const own = (bTexts[PB] as Set<number>).size;
    const isTextless = (n: Node) => bTexts[n.i]?.size === 0;
    const drawnIn = (n: Node) =>
      [...within(n.i)]
        .map((k) => B[k] as Node)
        .filter((b) => isSeen(b) && isTextless(b));
    const around = upTo(
      ancestors(B, B[PB] as Node).map((k) => B[k] as Node),
      (n) => (bTexts[n.i] as Set<number>).size > own
    ).at(-1);
    const out = around ?? (B[PB] as Node);
    const row = (own === 1 && B[out.parent]?.kids) || [];
    const at = row.indexOf(out.i);
    const nextTo = (kids: readonly number[]) =>
      upTo(
        kids.map((k) => B[k] as Node),
        (n) => !isTextless(n)
      ).flatMap(drawnIn);
    const inside = within(PB);
    return {
      after: nextTo(row.slice(at + 1)),
      around:
        own === 0 || around === undefined
          ? []
          : drawnIn(around).filter((b) => !inside.has(b.i)),
      before: nextTo(row.slice(0, Math.max(at, 0)).reverse()),
    };
  };
  /**
   * Pairs what of `asked`, lost in `holder` with the others of `lost`, is there by itself: the
   * build's one there that it may be, where no other lost one may be that one, nor one like it
   * whose place it may have taken. One that is seen and is not in the box is looked for beside it.
   */
  const pairMovedIn = (
    holder: number,
    asked: readonly Node[],
    lost: readonly Node[]
  ) => {
    const PB = pair.get(holder) as number;
    const free = directlyIn(PB).filter((b) => isSpare(inBuild, b));
    const isBeforeText = (d: Node) =>
      [...(dTexts[holder] as Set<number>)].every((t) => d.i < t);
    let beside: ReturnType<typeof drawnBeside> | undefined;
    for (const d of asked) {
      let b = onlyOneFor(d, free, mayBe);
      if (b === undefined && isSeen(d)) {
        beside ??= drawnBeside(PB);
        const ownSide = isBeforeText(d) ? beside.before : beside.after;
        b = onlyOneFor(d, [...beside.around, ...ownSide], mayBe);
      }
      if (
        b &&
        !lost.some(
          (e) => e !== d && !isNested(inDesign, d, e) && mayBe(b, e)
        ) &&
        !isUnsure(d, b, holder)
      ) {
        pairWhole(d, b);
      }
    }
  };
  /**
   * What has no pair by its place, however far it moved in what holds it, but for a part of a
   * component.
   */
  const pairMoved = () => {
    for (const turn of turns) {
      const lost = new Map<number, Node[]>();
      for (const d of byPlace.filter((n) => !pair.has(n.i))) {
        const holder = pairedAround(d, inDesign);
        const all = lost.get(holder);
        if (all) {
          all.push(d);
        } else if (holder >= 0) {
          lost.set(holder, [d]);
        }
      }
      for (const [holder, all] of lost) {
        const asked = all.filter((d) => layered(d) && turn.includes(d));
        if (asked.length > 0) {
          pairMovedIn(holder, asked, all);
        }
      }
    }
  };
  pairMoved();
  /**
   * The design's layers beside a field in its box that draw nothing and that the build has no
   * element for, though it draws what they hold: a row under a text area, whose button the build
   * lays over the field. They are part of the build's edge, as what holds the field is.
   */
  const partsOfEdge = new Set<number>();
  const pairPartsOfEdge = () => {
    for (const d of D) {
      const field = layered(d) ? fieldBesideGroup(d) : undefined;
      const one = field && joined.get(field.i);
      const isDrawn =
        [...(dTexts[d.i] as Set<number>)].some((t) => pair.has(t)) ||
        seenOf(d).some((n) => pair.has(n.i));
      if (one && isDrawn && !pair.has(d.i)) {
        pair.set(d.i, one.edge.i);
        inJoined.set(d.i, one.box);
        partsOfEdge.add(d.i);
      }
    }
  };
  pairPartsOfEdge();
  /** Boxes around the cells of a lattice that are no layer, paired for their line alone. */
  const linePairs = new Set<number>();
  /** The paired elements nearest under `d`, through elements that are no layer. */
  const pairedKids = (d: Node): number[] => {
    const out: number[] = [];
    const walk = (k: number) => {
      if (pair.has(k) && !linePairs.has(k)) {
        out.push(k);
      } else if (D[k]?.id === undefined) {
        for (const g of D[k]?.kids ?? []) {
          walk(g);
        }
      }
    };
    for (const k of d.kids) {
      walk(k);
    }
    return out;
  };
  /**
   * Leaves out the groups with no text and no element in the build, which draws what they hold. One
   * with something at its own place that the build does not draw is missing that.
   */
  const leaveOutTextless = () => {
    const isLost = (n: Node) => isSeen(n) && !pair.has(n.i);
    for (const d of [...textless].sort((a, b) => b.depth - a.depth)) {
      const box = pair.has(d.i) ? undefined : boxAround(d);
      if (
        box &&
        !(isOfField(box.i) || stackOf(D, dTexts, d).some(isLost)) &&
        pairedKids(d).length > 0
      ) {
        leaveOut(d, box);
      }
    }
  };
  leaveOutTextless();
  /** The box the other side draws around the first of the words in a rim, as large as the rim. */
  const boxAtWords = ({ inner, outer }: Rim, side: Side) => {
    const other = side === inDesign ? B : D;
    const [first] = side.texts[inner.i] ?? [];
    const words = other[side.matched.get(first ?? -1) ?? -1];
    return (
      words &&
      [words, ...ancestors(other, words).map((k) => other[k] as Node)].find(
        (n) => draws(n) && isOfSize(n, outer, NEAR)
      )
    );
  };
  /** What the other side has for the outer box of a rim and for its inner one. */
  const heldTo = ({ inner, outer }: Rim, side: Side) => {
    const other = side === inDesign ? B : D;
    const [around, own] = [outer, inner].map((n) =>
      side === inDesign && leftOut.has(n.i)
        ? undefined
        : other[side.matched.get(n.i) ?? -1]
    );
    // A field of the design's that draws nothing is in its box.
    const isInBox = own && side === inBuild && !draws(own);
    return [around, isInBox ? (joined.get(own.i)?.box ?? own) : own];
  };
  /** The box of the other side where a rim is, if it is one, and not two that differ in their fill. */
  const oneBoxAt = (rim: Rim, side: Side) => {
    const [outer, inner] = heldTo(rim, side);
    const [box, ...more] = new Set([outer, inner].filter((n) => n && draws(n)));
    if (!box) {
      return boxAtWords(rim, side);
    }
    return more.length === 0 || (inner && isFilledBy(box, inner))
      ? box
      : undefined;
  };
  /** Whether both pages say what is around a box without touching it: one read earlier does not. */
  const isAroundRead = [compared.design, compared.build].every((records) =>
    records.some((r) => r.halo?.around)
  );
  /** Whether the other side has the rim as a ring that a gap sets off from its `box`. */
  const isSetOffFrom = (rim: Rim, side: Side, box: Node) => {
    const records = side === inDesign ? compared.build : compared.design;
    return (
      isAroundRead &&
      records[box.i]?.halo?.around?.some(({ line }) =>
        sameBorder(line, `${rim.width} ${rim.outer.fill}`)
      ) === true
    );
  };
  /**
   * The box of the other side that a rim is held to: the one box that stands for the two that draw
   * it, with a line of its own all around, or as large with the fill inside the rim and no line. None
   * where the other side draws it as two boxes as well.
   */
  const boxOfRim = (rim: Rim, side: Side, drawnAsTwo: ReadonlySet<Node>) => {
    const box = oneBoxAt(rim, side);
    if (
      !(box && draws(box)) ||
      isPicture(box) ||
      drawnAsTwo.has(box) ||
      isSetOffFrom(rim, side, box)
    ) {
      return;
    }
    const isLined =
      box.lines === undefined &&
      linesAround(box).every(Boolean) &&
      rim.width <= Math.max(LINE, lineWidthOf(box.border) + 0.5);
    const isPlain =
      box.border === undefined &&
      rim.width <= LINE &&
      // What styles draw around an element is lost where the build has the element alone.
      (rim.outer.i < 0 || isOfRim(rim, box)) &&
      sameColour(box.fill, rim.inner.fill);
    return isLined || isPlain ? box : undefined;
  };
  /**
   * The design's inner boxes of rims that the build draws as one box, where they hold texts: their
   * looks and their size are told on the outer.
   */
  const inRims = new Set<number>();
  /** The inner box of each rim of the build's that is read as one box, with its outer. */
  const outerOf = new Map<number, number>();
  /**
   * Holds the field `d` to its box as `joinField` does, where that is the rim `outer` around it on
   * the one side and `box` on the other.
   */
  const joinFieldRim = (d: Node, side: Side, outer: Node, box: Node) => {
    const b = B[pair.get(d.i) ?? -1];
    if (!(b && isField(b))) {
      return;
    }
    const [mine, theirs] = side === inDesign ? [outer, box] : [box, outer];
    joinTo(d, mine, layersOf(d, mine, wrappersOf(D, d)), theirs);
  };
  /** The elements whose styles draw a rim around them, read as their border. */
  const rimmed = new Set<Node>();
  /** Reads as one box what an element and its styles draw, the rim of it being its border. */
  const readAsBox = (rim: Rim, side: Side) => {
    const { inner, outer } = rim;
    const isInside = side.nodes[outer.i] === outer;
    if (outer.ring) {
      unring(outer);
    }
    if (!isInside) {
      rimmed.add(inner);
    }
    const border = borderOf(rim);
    Object.assign(isInside ? outer : inner, {
      border,
      fill: inner.fill,
      picture: undefined,
      unread: undefined,
      ...(!isInside && { ring: { line: border, side: "outside" } }),
    });
  };
  /**
   * Has the outer box of a rim stand for both, and for `box` too where the inner `stood` for it. In
   * the design, an inner layer that holds no texts is then left out, as a group is that the build
   * has no element for.
   */
  const giveToOuter = (rim: Rim, side: Side, box: Node, stood: boolean) => {
    const { inner, outer } = rim;
    if (side === inBuild) {
      if (stood && inner.text === "") {
        taken.delete(inner.i);
        taken.set(outer.i, box.i);
        outerOf.set(inner.i, outer.i);
      }
      return;
    }
    if (stood) {
      leftOut.delete(outer.i);
      inJoined.delete(outer.i);
      take(outer.i, box.i);
    }
    if (dTexts[inner.i]?.size === 0) {
      pair.delete(inner.i);
      if (layered(inner)) {
        leaveOut(inner, outer);
      }
    } else if (pair.get(inner.i) === box.i && layered(outer)) {
      inRims.add(inner.i);
    }
  };
  /**
   * Reads the two boxes of a rim as the one they look like: the outer has the fill of the inner,
   * with the rim as its border, and stands for `box` of the other side.
   */
  const joinRim = (rim: Rim, side: Side, box: Node) => {
    if (loneOf(rim, side)) {
      readAsBox(rim, side);
      return;
    }
    const { inner, outer } = rim;
    if (outer.ring) {
      unring(outer);
    }
    const border = borderOf(rim);
    const [others, texts] = side === inDesign ? [B, bTexts] : [D, dTexts];
    const other = others[side.matched.get(inner.i) ?? -1];
    if (other && other !== box && draws(other)) {
      // The box holds one that fills it, which this one is held to.
      Object.assign(outer, { border, fill: box.fill && inner.fill });
      return;
    }
    Object.assign(outer, { border, fill: inner.fill });
    Object.assign(inner, { fill: undefined });
    if (inner.text !== "" && other) {
      joinFieldRim(side === inDesign ? inner : other, side, outer, box);
    }
    const stood = other && stackOf(others, texts, box).includes(other);
    giveToOuter(rim, side, box, stood === true);
  };
  /** The one element that draws both boxes of a rim, its styles drawing one of them. */
  const loneOf = ({ inner, outer }: Rim, { nodes }: Side) => {
    if (nodes[outer.i] !== outer) {
      return inner;
    }
    return nodes[inner.i] === inner ? undefined : outer;
  };
  /** The rims that each box is in, as the inner or the outer one. */
  const byBoxOf = (rims: readonly Rim[]) =>
    new Map(
      rims.flatMap((rim) => [
        [rim.inner, rim],
        [rim.outer, rim],
      ])
    );
  /**
   * The rims of a side but for those one element draws alone where the other side draws two for it:
   * that element is read as the one box it is, which the two are then held to.
   */
  const rimsLeft = (
    rims: readonly Rim[],
    side: Side,
    others: readonly Rim[],
    otherSide: Side
  ) => {
    const byTwo = byBoxOf(others.filter((rim) => !loneOf(rim, otherSide)));
    return rims.filter((rim) => {
      const lone = loneOf(rim, side);
      const other =
        lone &&
        byTwo.get(otherSide.nodes[side.matched.get(lone.i) ?? -1] as Node);
      if (!other || rim.width > Math.max(LINE, other.width + 0.5)) {
        return true;
      }
      readAsBox(rim, side);
      return false;
    });
  };
  const isEmptyBox = (n: Node) =>
    n.kids.length === 0 && n.text === "" && !isField(n);
  const isNarrow = ({ width }: Rim) => width > 0.5 && width <= LINE;
  /**
   * The marks of a side that a box with a line around it holds, as the dot of a chosen radio: what is
   * seen of the box around one is room and no second line.
   */
  const dotsIn = (rims: readonly Rim[]) => {
    const narrow = rims.filter(isNarrow);
    const lined = new Set(narrow.map(({ inner }) => inner));
    return narrow
      .filter(
        ({ inner, outer, width }) =>
          lined.has(outer) &&
          isEmptyBox(inner) &&
          width >= Math.max(inner.width, inner.height) / 5
      )
      .map(({ inner }) => inner);
  };
  /**
   * The rims of a side that are a line around one box: as wide as one that is compared, no wider
   * than a line, not around one of the `dots`, and not one of three in a row.
   */
  const lineRimsOf = (rims: readonly Rim[], dots: ReadonlySet<Node>) => {
    const lines = rims.filter((rim) => isNarrow(rim) && !dots.has(rim.inner));
    const outers = new Set(lines.map(({ outer }) => outer));
    const inners = new Set(lines.map(({ inner }) => inner));
    return lines.filter(
      ({ inner, outer }) => !(outers.has(inner) || inners.has(outer))
    );
  };
  /** Whether a rim is all there is at its place: nothing is in its inner box, or over that. */
  const isBareRim = ({ inner, outer }: Rim, { nodes }: Side) => {
    let n: Node | undefined = outer;
    while (n && n !== inner && n.text === "" && n.kids.length === 1) {
      n = nodes[n.kids[0] as number];
    }
    return (
      n !== undefined && isEmptyBox(inner) && (n === inner || isEmptyBox(n))
    );
  };
  /**
   * Whether no line is seen between two boxes: the outer draws nothing, has the fill of the inner, or
   * is covered by it.
   */
  const isUnlined = (outer: Node, inner: Node, width: number) => {
    const isHidden = width < 0.5 && isConcentric(outer, inner, 0);
    return (
      [outer, inner].every(
        (n) => n.ring === undefined && n.edged === undefined && !isPicture(n)
      ) &&
      (!draws(outer) || isPlainBox(outer)) &&
      isPlainBox(inner) &&
      OPAQUE.test(inner.fill ?? "") &&
      (outer.fill === undefined ||
        isHidden ||
        sameColour(outer.fill, inner.fill))
    );
  };
  /**
   * The two boxes of the other side that a rim is held to where no line is seen between them: the
   * outer draws nothing, has the fill of the inner or is hidden by it. None is in one of the `lines`
   * that side has.
   */
  const unlinedFor = (
    rim: Rim,
    side: Side,
    lines: readonly Rim[]
  ): Rim | undefined => {
    const [held, own] = heldTo(rim, side);
    // An inner box laid under words that are not in it may be held to no box.
    const box = own ?? (isBareRim(rim, side) ? undefined : held);
    const { nodes } = side === inDesign ? inBuild : inDesign;
    // Nor is one laid in a box that draws nothing, or all over it, where the two are held to that.
    const inner =
      (box === held &&
        box?.kids
          .map((k) => nodes[k] as Node)
          .find((n) => draws(n) && (!draws(box) || sameBox(n, box)))) ||
      box;
    // One that draws nothing, or is at the place of the inner, may have no pair of its own.
    const outer =
      held === undefined || held === inner ? nodes[inner?.parent ?? -1] : held;
    // One element that draws both boxes is held to the one box of the other side.
    if (!(outer && inner) || (loneOf(rim, side) && !draws(outer))) {
      return;
    }
    const room = roomIn(outer, inner);
    const width = Math.max(...room);
    return Math.min(...room) > -0.5 &&
      width <= LINE + 0.5 &&
      isUnlined(outer, inner, width) &&
      !lines.some((line) => line.outer === inner || line.inner === inner)
      ? { inner, outer, width: 0 }
      : undefined;
  };
  /**
   * Whether the outer box `d` of a rim is laid at the place of what the design has for `b`, which
   * it is then told with: a layer that draws nothing itself.
   */
  const isLaidIn = (d: Node, b: Node) => {
    const holder = D[taken.get(b.i) ?? -1];
    return (
      holder !== undefined &&
      sameBox(holder, d) &&
      ancestors(D, d).includes(holder.i)
    );
  };
  /**
   * Whether the outer box of one rim is paired with the inner box of the other, or an inner box with
   * one that draws nothing, which is laid over the fill of the other, or a box with the field in it.
   */
  const isCrossed = (design: Rim, build: Rim) => {
    const forInner = pair.get(design.inner.i);
    const ofInner = taken.get(build.inner.i);
    const isNothing = (n?: Node) =>
      n !== undefined && !isSeen(n) && !isField(n) && n.text === "";
    const held = B[forInner ?? pair.get(design.outer.i) ?? -1];
    return (
      // An inner box and an outer one are paired.
      forInner === build.outer.i ||
      pair.get(design.outer.i) === build.inner.i ||
      ofInner === design.outer.i ||
      // The build's inner box has no pair: what is over it has, or the field in it.
      (ofInner === undefined &&
        held !== undefined &&
        (isNothing(held) || isField(held))) ||
      // Nor has the design's, whose own is taken or stands for what draws nothing.
      (forInner === undefined &&
        (ofInner === design.inner.i || isNothing(D[ofInner ?? -1])))
    );
  };
  /** Whether the two boxes of a rim are at one place with the same words, and compared as one. */
  const isOneStack = (rim: Rim, side: Side) =>
    loneOf(rim, side) !== undefined ||
    stackOf(side.nodes, side.texts, rim.inner).includes(rim.outer);
  /** Whether both sides draw a mark with no words in it, whose two boxes are compared one by one. */
  const isMark = (design: Rim, build: Rim) => {
    const boxes = [design.outer, design.inner];
    return (
      isBareRim(design, inDesign) &&
      isBareRim(build, inBuild) &&
      !(loneOf(design, inDesign) || loneOf(build, inBuild)) &&
      !isCrossed(design, build) &&
      !(
        boxes.some(layered) &&
        (isOneStack(design, inDesign) || isOneStack(build, inBuild))
      )
    );
  };
  /** Has the field `n`, clear over the inner box of a rim, draw the fill that is seen behind it. */
  const fillField = (n: Node | undefined, { inner }: Rim) => {
    if (n && n !== inner && isField(n) && !isSeen(n) && sameBox(n, inner)) {
      Object.assign(n, cornersOf(inner), { fill: inner.fill });
      Object.assign(inner, { fill: undefined });
    }
  };
  /** What a box of the design's and its own of the build's hold that is paired, the nearest to them. */
  const heldInBoth = (d: Node): (readonly [Node, Node])[] =>
    d.kids.flatMap((k) => {
      const [kid, b] = [D[k] as Node, B[pair.get(k) ?? -1]];
      return b ? [[kid, b] as const] : heldInBoth(kid);
    });
  /**
   * Whether another line alone moved the inner box of the build's rim along one way: what it holds is
   * as far in on both sides, or, where it holds nothing, the outer is as large on both sides and it is
   * not. A field, whose words are read with its box, is moved by a line that made the outer larger too.
   */
  const isMovedByLine = (
    design: Rim,
    build: Rim,
    [at, size]: readonly ["x", "width"] | readonly ["y", "height"]
  ) => {
    const isAlike = (d: number, b: number) =>
      Math.abs(d - b) < Math.abs(design.width - build.width) / 2;
    const held =
      design.inner.text === ""
        ? heldInBoth(design.inner)
        : [[wordsOf(design.inner), wordsOf(build.inner)] as const];
    if (held.length > 0) {
      return held.every(([d, b]) =>
        isAlike(d[at] - design.outer[at], b[at] - build.outer[at])
      );
    }
    const isInnerAlike = isAlike(design.inner[size], build.inner[size]);
    return isAlike(design.outer[size], build.outer[size])
      ? !isInnerAlike
      : isInnerAlike && isField(build.inner);
  };
  /**
   * Has the inner box of the build's rim as far inside its outer one as the design's is, along each
   * way in which another line alone moved it: the line is told by itself.
   */
  const placeInner = (design: Rim, build: Rim) => {
    for (const way of [
      ["x", "width"],
      ["y", "height"],
    ] as const) {
      const [at, size] = way;
      if (isMovedByLine(design, build, way)) {
        Object.assign(build.inner, {
          [at]: build.outer[at] + design.inner[at] - design.outer[at],
          [size]: build.outer[size] + design.inner[size] - design.outer[size],
        });
      }
    }
  };
  /** What is around `n` at its own place, the nearest first. */
  const holdersAt = (nodes: readonly Node[], n: Node) =>
    ancestors(nodes, n)
      .map((k) => nodes[k] as Node)
      .filter((k) => sameBox(k, n));
  /** Has the field that stood for the box `d` it is in be one in that again, which `b` is paired with. */
  const unjoinField = (d: Node, b: Node) => {
    for (const t of dTexts[d.i] ?? []) {
      const held = joined.get(t);
      if (held?.box === d && held.edge !== b) {
        joined.delete(t);
        edges.delete(held.edge.i);
      }
    }
  };
  /** Has no layer that is as large as the outer box `d`, around it, be paired with a box inside `b`. */
  const pairAround = (d: Node, b: Node) => {
    const around = holdersAt(B, b).at(-1) ?? b;
    for (const k of holdersAt(D, d)) {
      const other = B[pair.get(k.i) ?? -1];
      if (other && ancestors(B, other).includes(b.i)) {
        pair.set(k.i, around.i);
      }
    }
  };
  /** Whether the words of the design's inner box are held to an element the build has deeper in its own. */
  const isDeeperIn = (design: Rim, build: Rim) => {
    const forInner = B[pair.get(design.inner.i) ?? -1];
    return (
      forInner !== undefined &&
      design.inner.text !== "" &&
      forInner.text === design.inner.text &&
      ancestors(B, forInner).includes(build.inner.i)
    );
  };
  /** Pairs the outer boxes of two rims, and the inner ones where one of them stood for an outer or for none. */
  const pairBoth = (design: Rim, build: Rim) => {
    const [d, b] = [design.outer.i, build.outer.i];
    const [dIn, bIn] = [design.inner.i, build.inner.i];
    const crossed = isCrossed(design, build);
    if (pair.get(d) !== b && !isLaidIn(design.outer, build.outer)) {
      leftOut.delete(d);
      inJoined.delete(d);
      take(d, b);
    }
    pairAround(design.outer, build.outer);
    const ofInner = D[taken.get(bIn) ?? -1];
    const forInner = B[pair.get(dIn) ?? -1];
    const isAsInner = forInner !== undefined && sameBox(forInner, build.inner);
    const hasPair = (ofInner !== undefined && layered(ofInner)) || isAsInner;
    // A field stays held to the field that is over the inner box, which has its fill.
    const isFieldOver =
      isAsInner && isField(design.inner) && isField(forInner as Node);
    // Nor do its words, which the build may have deeper in that, lose the element they are in.
    const isOfWords = isDeeperIn(design, build);
    if (
      crossed
        ? forInner !== build.inner && !isFieldOver
        : !(hasPair || isOfWords)
    ) {
      take(dIn, bIn);
      unjoinField(design.inner, build.inner);
    }
    // Each side has a box for the line now, so that the words are no longer one with theirs.
    drawnWithBox.delete(dIn);
  };
  /** Pairs the boxes of a rim of the design's with the one box of the build, not with the field in it. */
  const pairHolder = ({ inner, outer }: Rim, b: Node) => {
    const field = [outer, inner]
      .map((n) => B[pair.get(n.i) ?? -1])
      .find((n) => n && isField(n) && n.parent === b.i);
    if (!field) {
      return;
    }
    const isInnerLayer = pair.get(inner.i) === field.i;
    take(outer.i, b.i);
    if (isInnerLayer) {
      take(inner.i, b.i);
      pair.set(outer.i, b.i);
    }
    pairAround(outer, b);
    unjoinField(inner, b);
  };
  /**
   * Gives the outer box of a rim the corners it is seen with, where it draws nothing itself: those the
   * other side's outer box has, where no more than that line makes them other than the inner's, and
   * the inner's own where more does.
   */
  const cornerAs = ({ inner, outer }: Rim, other: Rim) => {
    if (!draws(outer)) {
      const isAround =
        Math.abs(radiusAt(other.outer, 0) - radiusAt(inner, 0)) <=
        other.width + 0.5;
      Object.assign(outer, cornersOf(isAround ? other.outer : inner));
    }
  };
  /** Reads as borders the lines of two boxes where one element draws both of them on a side. */
  const readLone = (design: Rim, build: Rim) => {
    const ofBuild = loneOf(build, inBuild);
    if (ofBuild) {
      pairHolder(design, ofBuild);
    }
    // The two boxes of the one are then the one box of the other.
    joinRim(design, inDesign, ofBuild ?? build.outer);
    joinRim(build, inBuild, loneOf(design, inDesign) ?? design.outer);
  };
  /** Reads as borders, or as none, the lines that both sides have between two boxes. */
  const readBoth = (design: Rim, build: Rim) => {
    const isWider = Math.abs(design.width - build.width) > 0.5;
    if (isWider) {
      placeInner(design, build);
    }
    const isOne = isOneStack(design, inDesign);
    // Where the two are one stack on one side alone, the outer of each stands for both. One with no
    // line draws nothing else its corners are seen by. The build's fill, so that another is told on
    // the inner alone.
    const standsForBoth =
      isOne !== isOneStack(build, inBuild) ||
      design.width === 0 ||
      build.width === 0;
    const fill = standsForBoth ? build.inner.fill : undefined;
    for (const [rim, other] of [
      [design, build],
      [build, design],
    ] as const) {
      cornerAs(rim, other);
      Object.assign(rim.outer, {
        border: rim.width === 0 ? undefined : borderOf(rim),
        fill,
      });
    }
    if (isWider) {
      // As round as the line leaves it, which is told by itself, as other corners of the outer are.
      const around = isOne ? design.outer : build.outer;
      Object.assign(design.inner, cornersOf(around));
      Object.assign(build.inner, cornersOf(build.outer));
    }
    pairBoth(design, build);
    fillField(B[pair.get(design.inner.i) ?? -1], build);
    fillField(D[taken.get(build.inner.i) ?? -1], design);
  };
  /** Whether both sides draw one line in one way, so that nothing of it is told. */
  const isSameRim = (design: Rim, build: Rim) =>
    sameBorder(borderOf(design), borderOf(build)) &&
    !isCrossed(design, build) &&
    !isDeeperIn(design, build) &&
    isOneStack(design, inDesign) === isOneStack(build, inBuild);
  /** Whether a line is told as a border: not one laid in a layer and lost, told as its fill. */
  const isReadable = (design: Rim, build: Rim) =>
    !(
      (build.width === 0 && isLaidIn(design.outer, build.outer)) ||
      isMark(design, build)
    );
  /** Reads the line of two rims as a border, where one element draws one of them or where none does. */
  const readLine = (design: Rim, build: Rim) => {
    const isLone = loneOf(design, inDesign) ?? loneOf(build, inBuild);
    (isLone ? readLone : readBoth)(design, build);
  };
  /** The lines of the two sides, of which a dot of one is a dot on both: its box may have lost its line. */
  const linesOfBoth = (mine: readonly Rim[], theirs: readonly Rim[]) => {
    const [drawn, built] = [dotsIn(mine), dotsIn(theirs)];
    const ofBuilt = built.flatMap((n) => D[taken.get(n.i) ?? -1] ?? []);
    const ofDrawn = drawn.flatMap((n) => B[pair.get(n.i) ?? -1] ?? []);
    return [
      lineRimsOf(mine, new Set([...drawn, ...ofBuilt])),
      lineRimsOf(theirs, new Set([...built, ...ofDrawn])),
    ] as const;
  };
  /** The line of the build's that is held to the design's `rim`, by the boxes it is in. */
  const rimFor = (rim: Rim, byBox: ReadonlyMap<Node, Rim>) => {
    const [outer, inner] = heldTo(rim, inDesign);
    return (
      byBox.get(inner as Node) ??
      byBox.get(outer as Node) ??
      byBox.get(boxAtWords(rim, inDesign) as Node) ??
      // A box around a field may be held to the field alone.
      byBox.get((inner && isField(inner) && B[inner.parent]) as Node)
    );
  };
  /**
   * Reads as borders the rims around a box that both sides draw as two, where the line between these
   * is in another colour or width, or one side has none. The inner boxes keep their fill and their
   * pairs, so what differs in them is told on them. Gives the rims it read.
   */
  const joinBothRims = (mine: readonly Rim[], theirs: readonly Rim[]) => {
    const [drawnLines, builtLines] = linesOfBoth(mine, theirs);
    const read = new Set<Rim>();
    const join = (design: Rim, build: Rim) => {
      readLine(design, build);
      read.add(design).add(build);
    };
    const byBox = byBoxOf(builtLines);
    const alike = new Set<Rim>();
    for (const rim of drawnLines) {
      const drawn = rimFor(rim, byBox);
      if (drawn && isSameRim(rim, drawn)) {
        alike.add(drawn);
        continue;
      }
      const other = drawn ?? unlinedFor(rim, inDesign, builtLines);
      if (other && !read.has(other) && isReadable(rim, other)) {
        join(rim, other);
      }
    }
    // The lines that only the build has: none of these is lost, as `isReadable` also asks of one.
    const isLeft = (rim: Rim) => !(read.has(rim) || alike.has(rim));
    for (const rim of builtLines.filter(isLeft)) {
      const other = unlinedFor(rim, inBuild, drawnLines);
      if (other && !isMark(other, rim)) {
        join(other, rim);
      }
    }
    return read;
  };
  /** Reads as borders the `rims` of a side where the other side, which has `others`, has one box. */
  const joinRims = (
    rims: readonly Rim[],
    side: Side,
    others: readonly Rim[]
  ) => {
    const drawnAsTwo = new Set(
      others.flatMap(({ inner, outer }) => [inner, outer])
    );
    for (const rim of rims) {
      // The outermost come first: what is inside one that is joined has no fill for another.
      const box = rim.outer.fill && boxOfRim(rim, side, drawnAsTwo);
      if (box) {
        if (side === inDesign) {
          pairHolder(rim, box);
        }
        joinRim(rim, side, box);
      }
    }
  };
  /**
   * Reads as a border the rim that one side draws as a filled box around another, where the other
   * side has one box there, or two with another line between them.
   */
  const readRims = () => {
    const [mine, theirs] = [
      [D, inSight.design] as const,
      [B, inSight.build] as const,
    ].map(([nodes, records]) =>
      nodes
        .flatMap((n) => rimWithin(nodes, n) ?? rimAround(nodes, n) ?? [])
        .filter(
          (rim) => !(records[rim.inner.i]?.placed && isLaidOverMore(nodes, rim))
        )
    ) as [Rim[], Rim[]];
    const left = rimsLeft(mine, inDesign, theirs, inBuild);
    const right = rimsLeft(theirs, inBuild, mine, inDesign);
    const read = joinBothRims(left, right);
    const isLeft = (rim: Rim) => !read.has(rim);
    joinRims(left.filter(isLeft), inDesign, right);
    joinRims(right.filter(isLeft), inBuild, left);
    // What else the design has at an inner box of the build's is in the outer one as well.
    for (const [d, b] of outerOf.size > 0 ? pair : []) {
      pair.set(d, outerOf.get(b) ?? b);
    }
  };
  readRims();
  /** The side that `side` is held to. */
  const otherThan = (side: Side) => (side === inDesign ? inBuild : inDesign);
  /** What `side` was read from. */
  const recordsOf = ({ nodes }: Side) =>
    nodes === D ? compared.design : compared.build;
  /** What `side` and the other have, the design's first. */
  const designFirst = <T>(side: Side, [own, theirs]: readonly [T, T]) =>
    side === inDesign ? ([own, theirs] as const) : ([theirs, own] as const);
  /** What the other side has for the cell `cell` of a lattice. */
  const cellFor = (cell: Node, side: Side, width: number) => {
    const other = otherThan(side).nodes;
    const [first] = side.texts[cell.i] ?? [];
    const own = other[side.matched.get(cell.i) ?? -1];
    const words = other[side.matched.get(first ?? -1) ?? -1];
    const from = [own, words].flatMap((n) =>
      n ? [n, ...ancestors(other, n).map((k) => other[k] as Node)] : []
    );
    const drawn = from.filter(draws);
    const asLargeIn = (nodes: readonly Node[], line: number) =>
      nodes.find((n) => isOfSize(n, cell, 2 * line + NEAR));
    return (
      asLargeIn(drawn, width) ??
      asLargeIn(drawn, LINE) ??
      asLargeIn(from, width) ??
      own
    );
  };
  /**
   * The line that the other side draws, by borders, where a lattice shows its own: between its
   * `cells`, each in the place of that of the lattice it stands for, and around them. None where a
   * place has no line, or another than the rest. Where no two cells have a line between them, as
   * beside the one that is chosen of two, it is the line `most` of them have.
   */
  const bordersFor = (
    { lattice }: Filled,
    cells: readonly (Node | undefined)[],
    nodes: readonly Node[],
    until: Node | undefined,
    most?: string
  ) => {
    const seams = seamsSeen(lattice, cells, nodes);
    if (!seams) {
      return;
    }
    const line = seams.length > 0 ? oneLineOf(seams) : (most ?? "");
    const drawers = new Set(besideNone(lattice, cells, line));
    for (const n of seams.flatMap(({ by }) => by)) {
      drawers.add(n);
    }
    const around = SIDES_AROUND.map((at) => {
      const known = (lattice.atSide[at] ?? []).flatMap((i) => cells[i] ?? []);
      const seen = known.flatMap(
        (cell) => lineBeyond(nodes, cell, at, until) ?? []
      );
      for (const n of seen.flatMap(({ by }) => by)) {
        drawers.add(n);
      }
      return {
        isKnown: known.length > 0,
        line: seen.length < known.length ? undefined : oneLineOf(seen),
      };
    });
    if (!line || around.some((at) => at.line === undefined)) {
      return;
    }
    // All the lines of what draws one of them are then the lattice's.
    const colours = [line, ...around.map((at) => at.line)]
      .filter(Boolean)
      .map(lineColourOf);
    const isAllOfIt = [...drawers].every((n) =>
      linesAround(n).every(
        (own) =>
          !own ||
          colours.some((colour) => sameColour(colour, lineColourOf(own)))
      )
    );
    return isAllOfIt
      ? {
          around: around.map((at) => (at.isKnown ? at.line : undefined)),
          drawers,
          line,
        }
      : undefined;
  };
  /**
   * The borders that the other side has for a lattice, and which of its `cells` have a line of their
   * own: none where all of them have the lattice's.
   */
  const bordersAndChosen = (
    filled: Filled,
    cells: readonly (Node | undefined)[],
    nodes: readonly Node[],
    { all, until }: { readonly all: Node; readonly until: Node | undefined }
  ) => {
    const alike = bordersFor(filled, cells, nodes, until);
    if (alike) {
      return { ...alike, chosen: new Set<Node>(), holders: new Set<Node>() };
    }
    if (!standOut(markedOf(filled).size, filled.cells.length)) {
      return;
    }
    const known = cells.filter((cell) => cell !== undefined);
    const own = drawersOf(nodes, all, known);
    const { box, lattice } = filled;
    const had = { isAround: false, isInPart: false, times: 1 };
    // Of two that as many have it is the lattice's, else that of a cell which has none of its own there.
    const main = mainLineOf(own, {
      lines: new Map([
        ...cells.flatMap((cell, i) =>
          cell && !filled.chosen.has(filled.cells[i] as Node)
            ? linesAround(cell).map((line) => [line, had] as const)
            : []
        ),
        [
          lineAs(lattice.width, box.fill),
          { ...had, isAround: true, times: known.length },
        ],
      ]),
    });
    const chosen = chosenAmong(known, main);
    // A line that is around the cells alone is none between them, but where the chosen one is beside
    // every other, as one of two is: its own is drawn in the place of theirs.
    const isBetween = [...own.holders, ...known].some((n) =>
      linesAround(n).some((line) => line && isSameLine(line, main ?? ""))
    );
    const isBesideAll = lattice.seams.every((seam) =>
      [seam.first, seam.second].some((i) => chosen.has(cells[i] as Node))
    );
    if (
      !(main && (isBetween || isBesideAll)) ||
      chosen.size === 0 ||
      !standOut(chosen.size, known.length)
    ) {
      return;
    }
    const plain = cells.map((cell) =>
      cell && chosen.has(cell) ? undefined : cell
    );
    const borders = bordersFor(filled, plain, nodes, until, main);
    if (!borders) {
      return;
    }
    // What holds a row may have the line beside one that is chosen, as a box with a line above it.
    const beside = lattice.seams.flatMap(({ at, first, second }) => {
      const [a, b] = [cells[first], cells[second]];
      return a && b && (chosen.has(a) || chosen.has(b))
        ? [
            ...linesOut(nodes, a, at, all).by,
            ...linesOut(nodes, b, oppositeOf(at), all).by,
          ]
        : [];
    });
    const lined = beside.filter(
      (n) =>
        own.holders.has(n) &&
        linesAround(n).every((line) => !line || isSameLine(line, borders.line))
    );
    return {
      ...borders,
      chosen,
      drawers: new Set([...borders.drawers, ...lined]),
      holders: own.holders,
    };
  };
  /** How far the line of each cell is its own on each side: half of one it shares with another. */
  const sharesOf = ({ around, cells, lattice, line, open }: Latticed) => {
    const shares = cells.map(() =>
      SIDES_AROUND.map(() => lineWidthOf(line) / 2)
    );
    for (const { at, first, isLined, second } of lattice.seams) {
      if (!isLined) {
        (shares[first] as number[])[at] = 0;
        (shares[second] as number[])[oppositeOf(at)] = 0;
      }
    }
    for (const at of SIDES_AROUND) {
      for (const i of lattice.atSide[at] ?? []) {
        (shares[i] as number[])[at] = lineWidthOf(around[at]);
      }
    }
    for (const [k, { at, cell }] of lattice.open.entries()) {
      (shares[cell] as number[])[at] = lineWidthOf(open?.[k]);
    }
    return shares;
  };
  /**
   * Where the line around each of `cells` has its middle, or its outer edge where nothing is beyond
   * it, on each side of the cell; and the same of what holds the cells, up to the last of `boxes`,
   * those around them all. A cell ends inside the line around them on a side that is `unlike`: the
   * other side has another there.
   */
  const middlesOf = (laid: Latticed, unlike: readonly boolean[]) => {
    const { boxes, cells, lattice, nodes, places } = laid;
    const { atSide } = lattice;
    const shares = sharesOf(laid);
    const last = boxes.at(-1);
    const middles = new Map<Node, number[]>();
    for (const [i, cell] of cells.entries()) {
      if (!cell) {
        continue;
      }
      const inside = places?.[i] ?? placeBeside(cell);
      const outer = SIDES_AROUND.map(
        (at) => sideOf(inside, at) + outwards(at) * (shares[i]?.[at] ?? 0)
      );
      const inner = SIDES_AROUND.map((at) =>
        unlike[at] && atSide[at]?.includes(i)
          ? sideOf(inside, at)
          : (outer[at] as number)
      );
      middles.set(cell, inner);
      for (let n = nodes[cell.parent]; last && n; n = nodes[n.parent]) {
        const most = middles.get(n);
        const own = boxes.includes(n) ? outer : inner;
        middles.set(
          n,
          SIDES_AROUND.map((at) => {
            const edge = own[at] as number;
            return outwards(at) > 0
              ? Math.max(edge, most?.[at] ?? edge)
              : Math.min(edge, most?.[at] ?? edge);
          })
        );
        if (n === last) {
          break;
        }
      }
    }
    return middles;
  };
  /**
   * Has the build's cells, and what holds them, end where the design's do in the line between them:
   * at its middle, inside it or beyond it. One that ends further from it than the line is `wide` has
   * room of its own there, and keeps it.
   */
  const fitTo = (
    drawn: ReadonlyMap<Node, readonly number[]>,
    built: ReadonlyMap<Node, readonly number[]>,
    pairs: Iterable<readonly [Node | undefined, Node | undefined]>,
    wide: number
  ) => {
    for (const [d, b] of pairs) {
      const [mine, theirs] = [drawn.get(d as Node), built.get(b as Node)];
      if (!(d && b && mine && theirs)) {
        continue;
      }
      const [top, right, bottom, left] = SIDES_AROUND.map((at) => {
        const own = sideOf(boundsOf(b), at);
        const off = sideOf(boundsOf(d), at) - (mine[at] as number);
        const isNear = [off, own - (theirs[at] as number)].every(
          (by) => Math.abs(by) <= wide + ROUNDED
        );
        return isNear ? (theirs[at] as number) + off : own;
      }) as [number, number, number, number];
      Object.assign(b, {
        height: bottom - top,
        width: right - left,
        x: left,
        y: top,
      });
    }
  };
  /**
   * Where the other side has cells beside those of `cells` that this side has nothing for, not even
   * one that is `clear`. A cell in boxes of one colour in one another is on each of them: what stands
   * for it is kept in `standing`.
   */
  const lackingBeside = (
    { cells, clear }: OnBox,
    side: Side,
    standing: Map<Node, Node | undefined>
  ): readonly Bounds[] => {
    const other = otherThan(side);
    const known = cells.flatMap((cell) => {
      if (!standing.has(cell)) {
        standing.set(cell, cellFor(cell, side, LINE));
      }
      const n = standing.get(cell);
      return n ? [[cell, n] as const] : [];
    });
    const [first] = known;
    if (!first) {
      return [];
    }
    const theirs = new Set(known.map(([, n]) => n));
    const [x, y] = [first[0].x - first[1].x, first[0].y - first[1].y];
    return [...new Set([...theirs].map((n) => n.parent))]
      .flatMap((k) => other.nodes[k]?.kids ?? [])
      .map((k) => other.nodes[k] as Node)
      .filter((n) => !theirs.has(n))
      .map((n) => ({ ...boxOf(n), x: n.x + x, y: n.y + y }))
      .filter((place) => !clear.some((n) => meets(n, place)))
      .map(boundsOf);
  };
  /**
   * What of the other side is the box around `cells`: what stands for `box`, of whatever size, or
   * one about as large; or none is.
   */
  const gridFor = (box: Node, cells: readonly Node[], side: Side) => {
    const { nodes } = otherThan(side);
    const own = nodes[side.matched.get(box.i) ?? -1];
    const all = holderOfAll(nodes, cells);
    if (!all || cells.includes(all)) {
      return;
    }
    const around = [
      all,
      ...ancestors(nodes, all).map((k) => nodes[k] as Node),
    ].filter(
      (n) => n.text === "" && (n === own || isOfSize(n, box, 2 * LINE + NEAR))
    );
    return {
      all,
      grid: around.find((n) => n === own) ?? around.find(draws) ?? around.at(0),
    };
  };
  /**
   * What holds the cells of a lattice whose line has another width in the build, with how far that
   * may have moved a cell in it.
   */
  const shiftedIn = new Map<number, number>();
  /**
   * How much wider and higher the line alone makes the build's cells of a lattice, and what holds
   * them, where its cells are as large as the design's: a height that is set has a border in it.
   * Less than nothing where it makes them smaller.
   */
  const takenByLine = new Map<number, readonly [number, number]>();
  /**
   * Keeps how much the line alone makes the build's cells larger, each with the size it had, and
   * what `holders` have of them.
   */
  const noteTaken = (
    cells: readonly (Size & { readonly b: Node; readonly d: Node })[],
    holders: readonly Node[]
  ) => {
    const larger = cells.map(({ b, d, ...was }) => {
      const by = (axis: "height" | "width") =>
        Math.abs(was[axis] - d[axis]) <= NEAR ? b[axis] - d[axis] : 0;
      takenByLine.set(d.i, [by("width"), by("height")]);
      return { d, height: by("height"), width: by("width") };
    });
    for (const n of holders) {
      // As often as its cells go in it, in rows or in columns.
      const all = (axis: "height" | "width") =>
        larger
          .map((o) => o[axis] * Math.round(n[axis] / o.d[axis]))
          .reduce((most, by) => (Math.abs(by) > Math.abs(most) ? by : most), 0);
      takenByLine.set(n.i, [all("width"), all("height")]);
    }
  };
  /**
   * Has the build's cells of a lattice, each with its own of the design's in `pairs`, and what holds
   * them, end where the design's do.
   */
  const fitLattice = (
    [design, build]: readonly [Latticed, Latticed],
    pairs: readonly (readonly [Node, Node])[]
  ) => {
    const around = design.around.map(
      (line, at) => [line, build.around[at] ?? ""] as const
    );
    const unlike = around.map((lines) => !isSameLine(...lines));
    const drawn = middlesOf(design, unlike);
    const built = middlesOf(build, unlike);
    const isCell = new Set([...design.cells, ...build.cells]);
    const apartIn = (a: string, b: string) =>
      Math.abs(lineWidthOf(a) - lineWidthOf(b));
    const most =
      apartIn(design.line, build.line) * (design.cells.length + 1) +
      Math.max(...around.map((lines) => apartIn(...lines)));
    const holders = [...drawn.keys()].filter((n) => !isCell.has(n));
    if (most > 0) {
      for (const n of holders) {
        shiftedIn.set(n.i, most);
      }
    }
    const sized = pairs.map(([d, b]) => ({
      b,
      d,
      height: b.height,
      width: b.width,
    }));
    fitTo(
      drawn,
      built,
      [...pairs, ...holders.map((n) => [n, B[pair.get(n.i) ?? -1]] as const)],
      widestOf([design, build])
    );
    noteTaken(sized, holders);
  };
  /**
   * Gives the cells of the other side, where they have no fill, that of the lattice's where it is
   * what is seen behind them: on a lattice a cell has to have one.
   */
  const fillCells = (filled: Filled, side: Side, { all, cells }: Bordered) => {
    const { nodes } = otherThan(side);
    let under: string | undefined;
    for (const [i, cell] of cells.entries()) {
      const fill = filled.cells[i]?.fill;
      if (!cell || cell.fill !== undefined) {
        continue;
      }
      under ??= all.fill ?? colourAt(drawnUnder(nodes, all), all);
      if (isFilledAs(fill, under)) {
        Object.assign(cell, { fill });
      }
    }
  };
  /**
   * Has the corners of the build's cells at those of the box be the design's, where they are as round
   * on both sides, by themselves or by the box, or where how round the boxes are `isTold` of them. A
   * line is at most `wide`.
   */
  const roundCells = (
    sides: readonly [Rounded, Rounded],
    isTold: boolean,
    wide: number
  ) => {
    for (const at of SIDES_AROUND) {
      const [d, b] = sides.map(({ boxes, cells, lattice }) => {
        const cell = cells[cornerCell(lattice, at) ?? -1];
        const box = Math.max(0, ...boxes.map((n) => radiusAt(n, at)));
        const ofCell = cell ? radiusAt(cell, at) : 0;
        return {
          box,
          cell,
          isSquare: ofCell <= 0.5 && !boxes.some((n) => n.rounds),
          round: ofCell,
          seen: Math.max(box, ofCell),
        };
      }) as [Corner, Corner];
      const isOfBox = isTold && Math.abs(d.box - b.box) > 0.5;
      const isAlike =
        Math.abs(d.seen - b.seen) <= wide + 0.5 &&
        !(d.isSquare && b.round > 0.5) &&
        !(b.isSquare && d.round > 0.5);
      if (d.cell && b.cell && (isOfBox || isAlike)) {
        const { cell } = b;
        const all = SIDES_AROUND.map((k) =>
          k === at ? d.round : radiusAt(cell, k)
        );
        Object.assign(cell, { corners: all, radius: Math.max(...all) });
      }
    }
  };
  /**
   * The box right around the filled one of a lattice that shows no line around its cells, and draws
   * it as a border: one that stands for nothing, or for the box around the cells on the other side.
   */
  const linedAround = ({ box, lattice }: Filled, side: Side) => {
    if (
      box.border !== undefined ||
      lattice.around.some((width) => (width ?? 0) > 0)
    ) {
      return;
    }
    const own = side.matched.get(box.i);
    return ancestors(side.nodes, box)
      .map((k) => side.nodes[k] as Node)
      .find((n) => {
        const inside = boundsOf(placeInside(n));
        return (
          n.border !== undefined &&
          (own === undefined || side.matched.get(n.i) === undefined) &&
          SIDES_AROUND.every(
            (at) =>
              Math.abs(sideOf(inside, at) - sideOf(boundsOf(box), at)) <= NEAR
          )
        );
      });
  };
  /** The line around the cells of a lattice on each side, as its box or its `holder` draws it. */
  const linesAroundOf = (filled: Filled, holder: Node) =>
    SIDES_AROUND.map((at) =>
      holder === filled.box
        ? lineOfFill(filled, at)
        : (linesAround(holder)[at] ?? "")
    );
  /** What the other side has for a lattice, whose line is that of its borders. */
  const borderedFor = (filled: Filled, side: Side): Bordered | undefined => {
    const { box, lattice } = filled;
    const { nodes } = otherThan(side);
    const cells = filled.cells.map((cell) =>
      cellFor(cell, side, lattice.width)
    );
    const known = cells.filter((cell) => cell !== undefined);
    const held =
      new Set(known).size === known.length
        ? gridFor(box, known, side)
        : undefined;
    const last =
      held?.grid && boxesAround(nodes, held.grid, known).boxes.at(-1);
    const borders =
      held &&
      bordersAndChosen(filled, cells, nodes, {
        all: held.all,
        until: last ? nodes[last.parent] : held.all,
      });
    const holder = (held && linedAround(filled, side)) ?? box;
    const mine = linesAroundOf(filled, holder);
    if (
      !borders ||
      mine.includes(undefined) ||
      (held.grid?.border !== undefined && !borders.drawers.has(held.grid))
    ) {
      return;
    }
    // A side where no cell of one is known has the line the other has.
    const around = SIDES_AROUND.map((at) => {
      const [own, theirs] = [mine[at] ?? "", borders.around[at]];
      return [
        holder === box && lattice.around[at] === undefined
          ? (theirs ?? "")
          : own,
        theirs ?? own,
      ] as const;
    });
    return {
      ...held,
      around,
      cells,
      chosen: borders.chosen,
      drawers: borders.drawers,
      holder,
      holders: borders.holders,
      line: borders.line,
    };
  };
  /**
   * Whether the box `d` around the cells of a lattice may stand for `b`, that around them in the
   * build: neither has another, or `d` one that draws nothing in `b`.
   */
  const isFreeFor = (d: Node, b: Node) => {
    const [own, theirs] = [B[pair.get(d.i) ?? -1], taken.get(b.i)];
    return (
      theirs === undefined &&
      (own === undefined || (!draws(own) && ancestors(B, own).includes(b.i)))
    );
  };
  /** Pairs `d` with `b`, and no more with what it had. */
  const takeAnew = (d: Node, b: Node) => {
    taken.delete(pair.get(d.i) ?? -1);
    take(d.i, b.i);
  };
  /** Pairs `d` and `b` as the boxes around the cells of a lattice, where neither has another. */
  const pairBoxes = (d: Node, b: Node) => {
    if (isFreeFor(d, b)) {
      if (d.id === undefined && !pair.has(d.i)) {
        linePairs.add(d.i);
      }
      takeAnew(d, b);
    }
    return pair.get(d.i) === b.i;
  };
  /**
   * Which of the boxes with a lattice's cells in them stands for `grid`, that around them on the
   * other side; they are paired where neither has another.
   */
  const outerOfLattice = (
    { box }: Filled,
    side: Side,
    { grid, holder }: Pick<Bordered, "grid" | "holder">
  ) => {
    const outer =
      [box, holder].find(
        (n) => grid !== undefined && side.matched.get(n.i) === grid.i
      ) ?? holder;
    const [d, b] = designFirst(side, [outer, grid]);
    return { isPaired: Boolean(d && b && pairBoxes(d, b)), outer };
  };
  /** The cells of a lattice whose ring is their own, and not its line. */
  const ringedCells = new Set<Node>();
  /**
   * Takes the rings off the cells of a lattice, as that around a selected day is, and gives those
   * that the other side's cell lacks: one beside the line of its borders is only an edge there.
   */
  const takeRings = (
    cells: readonly Node[],
    others: readonly (Node | undefined)[]
  ) =>
    cells.flatMap((cell, i) => {
      const { border, ring } = cell;
      if (!ring) {
        return [];
      }
      Object.assign(cell, withoutRing(cell), { grown: undefined });
      unring(cell);
      ringedCells.add(cell);
      const isAlike = others[i]?.edged?.some((colour) =>
        sameColour(colour, lineColourOf(ring.line))
      );
      return isAlike ? [] : [[cell, border] as const];
    });
  /**
   * Has the cells of both sides, and what holds them, end where the design's do and be as round at
   * the corners, where `side` draws its lattice as the filled box `filled`. `corners` are those that
   * the box around the cells of the other side has by them.
   */
  const fitBordered = (
    filled: Filled,
    side: Side,
    bordered: Bordered,
    corners: Partial<Pick<Node, "corners" | "radius">>
  ) => {
    const { box, cells, lattice, places } = filled;
    const { around, chosen, grid, holder } = bordered;
    const known = bordered.cells.filter((cell) => cell !== undefined);
    const inLine = new Map(
      chosen.size > 0
        ? placesInLine(known, chosen, bordered.line, bordered.holders).map(
            (place, i) => [known[i], place]
          )
        : []
    );
    const own: Latticed = {
      around: around.map(([mine]) => mine),
      boxes: [...new Set([box, holder])],
      cells,
      lattice,
      line: lineAs(lattice.width, box.fill),
      nodes: side.nodes,
      places,
    };
    const theirs: Latticed = {
      around: around.map(([, line]) => line),
      boxes: grid ? [grid] : [],
      cells: bordered.cells,
      lattice,
      line: bordered.line,
      nodes: otherThan(side).nodes,
      places: bordered.cells.map((cell) => inLine.get(cell)),
    };
    fitLattice(
      designFirst(side, [own, theirs]),
      cells.flatMap((cell, i) => {
        const [d, b] = designFirst(side, [cell, bordered.cells[i]]);
        return d && b ? [[d, b] as const] : [];
      })
    );
    roundCells(
      designFirst<Rounded>(side, [
        own,
        { ...theirs, boxes: grid ? [{ ...grid, ...corners }] : [] },
      ]),
      grid !== undefined && side.matched.has(box.i),
      widestOf([own, theirs])
    );
  };
  /**
   * Has the line of the cell `own` be its own, and that of its `other`, which has none, be the `line`
   * of the grid that one is in: none beside a ring, which is in a cell and not in the place of its line.
   */
  const lineAlone = (own: Node, other: Node, line: string) => {
    if (!own.ring) {
      Object.assign(other, borderedBy(SIDES_AROUND.map(() => line)));
      return;
    }
    const [ringed] = takeRings([own], [other]);
    Object.assign(other, { border: undefined, lines: undefined });
    if (ringed) {
      Object.assign(own, { border: ringed[1] });
    }
  };
  /** The design's cells whose borders are all told by themselves: they are no line of a grid. */
  const ownLined = new Set<Node>();
  /**
   * Has the border that `own`, a cell of one side, has and its `other` has not be told of beside the
   * `line` that this one shares: where what is drawn in the other has it, the two are alike.
   */
  const tellBorder = (own: Node, other: Node, line: string) => {
    const colour = lineColourOf(own.border);
    if (other.edged?.some((edge) => sameColour(edge, colour))) {
      Object.assign(own, NO_LINE, { edged: other.edged });
    } else {
      lineAlone(own, other, line);
    }
  };
  /**
   * Has the border of `other`, that its `cell` on the filled box of `side` has not, be told of beside
   * the `line` of that box: not where what the cell holds has one on each side that the other's is on.
   */
  const tellLost = (
    { nodes }: Side,
    [cell, other]: readonly [Node, Node],
    line: string
  ) => {
    if (isLinedWithin(nodes, cell, other)) {
      return;
    }
    // The part of the border that it has is told of with the rest.
    for (const n of linedWithin(nodes, cell)) {
      if (sameBorder(n.border, other.border)) {
        Object.assign(n, NO_LINE);
      }
    }
    tellBorder(other, cell, line);
  };
  /**
   * Has the cells with a border of their own be left out of the grid's line, and one that only one
   * side has be told of by it, beside the line that the other side's cell shares, which is `mine` in
   * the filled box. One on the filled box that has a ring, or holds what has a border on each side
   * that the other's is on, is held to the other's by that.
   */
  const keepChosen = (
    filled: Filled,
    side: Side,
    mine: string,
    { cells, chosen, line }: Bordered
  ) => {
    for (const [i, cell] of filled.cells.entries()) {
      const other = cells[i];
      const isMine = filled.chosen.has(cell);
      const isTheirs = other !== undefined && chosen.has(other);
      if (!(other && (isMine || isTheirs))) {
        continue;
      }
      ownLined.add(designFirst(side, [cell, other])[0]);
      if (isMine && !isTheirs) {
        tellBorder(cell, other, line);
      } else if (isTheirs && !(isMine || cell.border)) {
        tellLost(side, [cell, other], mine);
      }
    }
  };
  /** Has a lattice's line, `own`, be the border of its box `outer`, and that of the cells of `grid`. */
  const lineGrids = (
    outer: Node,
    grid: Node,
    own: string,
    { around, line }: Bordered
  ) => {
    const linesOf = (which: 0 | 1) =>
      borderedBy(
        around.map((lines) =>
          isSameLine(own, line) ? lines[which] : ([own, line][which] ?? "")
        )
      );
    Object.assign(outer, linesOf(0));
    Object.assign(grid, linesOf(1));
  };
  /**
   * Reads the filled box of a lattice and its cells as those of the other side are drawn, whose line
   * is their border: it is then that of the box on both, where one that is another is told once.
   */
  const joinLattice = (filled: Filled, side: Side) => {
    const { box, lattice, wrappers } = filled;
    const bordered = borderedFor(filled, side);
    if (!bordered) {
      return;
    }
    const { around, drawers, grid, holder } = bordered;
    const own = lineAs(lattice.width, box.fill);
    const isBetweenAlike = isSameLine(own, bordered.line);
    const { isPaired, outer } = outerOfLattice(filled, side, bordered);
    const isAlike =
      isBetweenAlike && around.every((lines) => isSameLine(...lines));
    if (!(isPaired || isAlike)) {
      return;
    }
    const ringed = takeRings(filled.cells, bordered.cells);
    const corners =
      grid && !draws(grid)
        ? cornersOfCells(lattice, bordered, grid, holder)
        : {};
    fitBordered(filled, side, bordered, corners);
    for (const n of [box, holder, ...drawers]) {
      Object.assign(n, NO_LINE);
    }
    for (const n of [box, ...wrappers]) {
      Object.assign(n, { fill: undefined });
    }
    fillCells(filled, side, bordered);
    Object.assign(outer, { fill: grid?.fill }, cornersOf(holder));
    if (isPaired && grid) {
      lineGrids(outer, grid, own, bordered);
      Object.assign(grid, corners);
      squareAlike(outer, grid);
    }
    for (const [cell, border] of ringed) {
      Object.assign(cell, { border });
    }
    keepChosen(filled, side, own, bordered);
  };
  /**
   * Has the build's cells with a border of their own reach as far over the line around them as the
   * design's do, where both have one: it is drawn inside a cell on one side, and over the line on the other.
   */
  const placeChosen = (drawn: Filled, built: Filled) => {
    for (const [i, d] of drawn.cells.entries()) {
      const k = built.cells.findIndex((cell) => cell.i === pair.get(d.i));
      const b = built.cells[k];
      const [mine, theirs] = [drawn.places[i], built.places[k]];
      if (
        !(b && mine && theirs && drawn.chosen.has(d) && built.chosen.has(b))
      ) {
        continue;
      }
      const [top, right, bottom, left] = SIDES_AROUND.map(
        (at) => sideOf(theirs, at) + sideOf(boundsOf(d), at) - sideOf(mine, at)
      ) as [number, number, number, number];
      Object.assign(b, boxAt({ bottom, left, right, top }));
    }
  };
  /**
   * Where the build's cells are, of a lattice whose line is told by itself as wider or thinner: how
   * far in them what they hold is, whatever place the design's line leaves them.
   */
  const cellsAsBuilt = new Map<Node, CheckBox>();
  /** Where the build's box `b` is around what it holds: a cell of such a lattice in its own place. */
  const asBuilt = (b: Node): CheckBox => cellsAsBuilt.get(b) ?? b;
  /** The rows filled in the line's colour whose line is told as that of the grid they are in. */
  const toldWithGrid = new Set<Node>();
  /**
   * Reads the line of a lattice as the border of its box on both sides, where each draws it as that
   * filled box and it is wider on one: it is then told once, and not as the places of the cells.
   */
  const joinWidths = (
    drawn: Filled,
    built: Filled,
    isAroundAsWide: boolean
  ) => {
    const pairs = drawn.cells.flatMap((d) => {
      const b = built.cells.find((cell) => cell.i === pair.get(d.i));
      return b ? [[d, b] as const] : [];
    });
    const isWhole = [drawn, built].every(
      ({ box, cells }) =>
        box.border === undefined && cells.length === pairs.length
    );
    if (!isWhole) {
      return;
    }
    const laidOf = (filled: Filled, { nodes }: Side): Latticed => ({
      around: linesAroundOf(filled, filled.box).map((line) => line ?? ""),
      boxes: [filled.box],
      cells: filled.cells,
      lattice: filled.lattice,
      line: lineAs(filled.lattice.width, filled.box.fill),
      nodes,
      places: filled.places,
    });
    const sides = [laidOf(drawn, inDesign), laidOf(built, inBuild)] as const;
    for (const [, b] of pairs) {
      cellsAsBuilt.set(b, boxOf(b));
    }
    fitLattice(sides, pairs);
    for (const { around, boxes, line } of sides) {
      // Where the line around is alike, the one between tells of the width, and a border is one line.
      const lines = isAroundAsWide ? around.map(() => line) : around;
      Object.assign(boxes[0] as Node, borderedBy(lines), { fill: undefined });
    }
    for (const row of [...drawn.wrappers, ...built.wrappers]) {
      Object.assign(row, { fill: undefined });
      toldWithGrid.add(row);
    }
  };
  /**
   * Has the line of a lattice that each side draws as a filled box be the border of the cells' box on
   * both: where one shows it around them as that box's padding and the other has a border there, and,
   * where the two draw it alike, where it is wider on one (`joinWidths`).
   */
  const joinFilled = (drawn: Filled, built: Filled) => {
    placeChosen(drawn, built);
    const sides = [
      { filled: drawn, side: inDesign },
      { filled: built, side: inBuild },
    ].map(({ filled, side }) => {
      const holder = linedAround(filled, side) ?? filled.box;
      return {
        ...filled,
        around: linesAroundOf(filled, holder),
        hasPadding: filled.lattice.around.some((width) => (width ?? 0) > 0),
        holder,
        line: lineAs(filled.lattice.width, filled.box.fill),
        outer: [filled.box, holder].find((n) => side.matched.has(n.i)),
      };
    });
    const [d, b] = sides as [(typeof sides)[0], (typeof sides)[0]];
    const isAsWide = (one: string | undefined, other: string | undefined) =>
      one !== undefined &&
      other !== undefined &&
      Math.abs(lineWidthOf(one) - lineWidthOf(other)) <= ROUNDED;
    if (!(d.outer && b.outer) || pair.get(d.outer.i) !== b.outer.i) {
      return;
    }
    const isAroundAsWide = d.around.every((line, at) =>
      isAsWide(line, b.around[at])
    );
    const isAllAsWide = isAroundAsWide && isAsWide(d.line, b.line);
    if (d.hasPadding === b.hasPadding) {
      if (!isAllAsWide) {
        joinWidths(drawn, built, isAroundAsWide);
      }
      return;
    }
    if (!isAllAsWide) {
      return;
    }
    const isBetweenAlike = isSameLine(d.line, b.line);
    for (const { around, box, holder, line, outer } of sides) {
      const corners = cornersOf(holder);
      for (const n of [box, holder]) {
        Object.assign(n, NO_LINE, { fill: undefined });
      }
      Object.assign(
        outer as Node,
        corners,
        borderedBy(around.map((own) => (isBetweenAlike ? (own ?? "") : line)))
      );
    }
  };
  /** The lattices of a side: each box that is one, with its cells. */
  const latticesOf = (side: Side) => {
    const standing = new Map<Node, Node | undefined>();
    const latticeWith = (box: Node, all: OnBox) => {
      if (all.cells.length < 2) {
        return;
      }
      const whole = latticeOn(side.nodes, box, all);
      if (whole) {
        return whole;
      }
      const cells = withoutLaidOver(box, all.cells);
      const on = { ...all, cells };
      return (
        (cells.length < all.cells.length
          ? latticeOn(side.nodes, box, on)
          : undefined) ??
        latticeOn(side.nodes, box, on, lackingBeside(on, side, standing))
      );
    };
    return side.nodes.flatMap((box) => {
      const all = mayBeLattice(box) ? cellsOn(side.nodes, box) : undefined;
      const chosen = all && withChosen(all);
      return (
        (all && latticeWith(box, all)) ??
        (chosen && latticeWith(box, chosen)) ??
        []
      );
    });
  };
  /** The box of the design's around the cells of a grid that tells of its line, and the build's. */
  const boxesOfLine = (sides: readonly [Lined, Lined]) => {
    const [mine, theirs] = sides.map(({ boxes }) =>
      [...boxes].sort(
        (a, b) =>
          Number(b.id !== undefined) - Number(a.id !== undefined) ||
          Number(b.border !== undefined) - Number(a.border !== undefined)
      )
    ) as [Node[], Node[]];
    const all = mine.flatMap((d) => theirs.map((b) => [d, b] as const));
    return (
      all.find(([d, b]) => pair.get(d.i) === b.i) ??
      all.find(([d, b]) => pairBoxes(d, b))
    );
  };
  /**
   * Whether something else has the `line` that a grid lacks on its side `at`, as the header over a
   * list may.
   */
  const isLinedBeside = (
    { boxes, cells, drawers, nodes }: Lined,
    at: SideAround,
    line: string
  ) => {
    const box = boundsAround(
      cells.map((cell) => boundsOf(placeInside(cell as Node)))
    );
    const ends = ([1, 2] as const).find((k) => k % 2 !== at % 2) as SideAround;
    const edge = sideOf(box, at);
    const far = lineWidthOf(line) + NEAR;
    return nodes.some((n) => {
      if (n.border === undefined || boxes.includes(n) || drawers.has(n)) {
        return false;
      }
      const own = boundsOf(n);
      return (
        outFrom(box, ends, sideOf(own, ends)) >= -NEAR &&
        outFrom(box, oppositeOf(ends), sideOf(own, oppositeOf(ends))) >=
          -NEAR &&
        [at, oppositeOf(at)].some(
          (k) =>
            Math.abs(sideOf(own, k) - edge) <= far &&
            isSameLine(linesAround(n)[k] ?? "", line)
        ) &&
        !cells.includes(n)
      );
    });
  };
  /** How round the box around the cells of a grid is seen: as those at its corners where none is. */
  const cornersSeen = ({ boxes, cells, lattice }: Lined) => {
    const drawn = boxes.filter((n) => draws(n) || n.rounds);
    return cornersBy((at) => {
      const cell = cells[cornerCell(lattice, at) ?? -1];
      return drawn.length > 0
        ? Math.max(...drawn.map((n) => radiusAt(n, at)))
        : ((cell && radiusAt(cell, at)) ?? 0);
    });
  };
  /** The line on each open side of the cell `n` of a grid; undefined on its other sides. */
  const openOf = ({ cells, lattice, open }: Lined, n: Node) =>
    SIDES_AROUND.map(
      (at) =>
        open[lattice.open.findIndex((o) => o.at === at && cells[o.cell] === n)]
    );
  /** Whether each of `pairs` has something beside it on the same sides in both grids. */
  const isOpenAlike = (
    drawn: Lined,
    built: Lined,
    pairs: readonly (readonly [Node, Node])[]
  ) =>
    pairs.every(([d, b]) => {
      const theirs = openOf(built, b);
      return openOf(drawn, d).every(
        (line, at) => isLineKnown(line) === isLineKnown(theirs[at])
      );
    });
  /** The seams of a grid where both cells are of `pairs`, each as its pair. */
  const pairedSeams = (
    { cells, lattice }: Lined,
    pairs: readonly (readonly [Node, Node])[]
  ) => {
    const pairOf = new Map(
      pairs.flatMap((both) => both.map((n) => [n, both] as const))
    );
    return lattice.seams.flatMap((seam) => {
      const first = pairOf.get(cells[seam.first] as Node);
      const second = pairOf.get(cells[seam.second] as Node);
      return first && second ? [{ ...seam, first, second }] : [];
    });
  };
  /**
   * The lines between two cells that only one of the grids has, each with the cell to tell of it on:
   * the first where the build lacks it, else the second.
   */
  const seamsApart = (
    drawn: Lined,
    built: Lined,
    pairs: readonly (readonly [Node, Node])[]
  ) => {
    const plain = pairs.filter(
      ([d, b]) => !(drawn.chosen.has(d) || built.chosen.has(b))
    );
    const theirs = new Map(
      pairedSeams(built, plain).map(({ first, isLined, second }) => [
        `${first[0].i} ${second[0].i}`,
        isLined,
      ])
    );
    return pairedSeams(drawn, plain).flatMap(
      ({ at, first, isLined, second }) => {
        const isTheirs = theirs.get(`${first[0].i} ${second[0].i}`) ?? isLined;
        if (isTheirs === isLined) {
          return [];
        }
        return [
          {
            at: isLined ? at : oppositeOf(at),
            both: isLined ? first : second,
            isLined,
          },
        ];
      }
    );
  };
  /** Has a line between two cells that only one of the grids has be told of on one of them. */
  const lineSeams = (
    drawn: Lined,
    built: Lined,
    pairs: readonly (readonly [Node, Node])[]
  ) => {
    const none = SIDES_AROUND.map(() => "");
    const told = new Map<readonly [Node, Node], [string[], string[]]>();
    for (const { at, both, isLined } of seamsApart(drawn, built, pairs)) {
      const lines = told.get(both) ?? [none, none];
      const k = isLined ? 0 : 1;
      lines[k] = lines[k].with(at, (isLined ? drawn : built).line);
      told.set(both, lines);
    }
    for (const [[d, b], [mine, its]] of told) {
      Object.assign(d, borderedBy(mine));
      Object.assign(b, borderedBy(its));
    }
  };
  /**
   * Has the grid's line that the rows of the cells `d` and `b` both have on the same sides be told of
   * by the grid alone, where only one row is read as drawn at its cell's place: a wider line has the
   * other end too far from its own. `lines` are those of the two grids.
   */
  const leaveLineOfRows = (
    [d, b]: readonly [Node, Node],
    lines: readonly [string, string]
  ) => {
    for (const rows of withRowsOfBoth(d, b).slice(1)) {
      const [mine, theirs] = rows;
      const isOfGrid = rows.every((n, k) =>
        linesAround(n).every(
          (line) => !line || isSameLine(line, lines[k] ?? "")
        )
      );
      if (
        isOfGrid &&
        isLinedAlike(mine, theirs) &&
        sameBox(mine, d) !== sameBox(theirs, b)
      ) {
        Object.assign(mine, NO_LINE);
        Object.assign(theirs, NO_LINE);
      }
    }
  };
  /**
   * Has the cell `b` be lined as `d` is, but for a line of its own that either has, and one at the end
   * of a last row with fewer cells that only one of them has, where `isAll` of the cells are there.
   */
  const lineCell = (
    [d, b]: readonly [Node, Node],
    [drawn, built]: readonly [Lined, Lined],
    isAll: boolean
  ) => {
    const [isMine, isTheirs] = [drawn.chosen.has(d), built.chosen.has(b)];
    if (isMine === isTheirs) {
      leaveLineOfRows([d, b], [drawn.line, built.line]);
    }
    if (!(isMine || isTheirs)) {
      Object.assign(b, { border: d.border, lines: d.lines, ring: d.ring });
      const [mine, theirs] = [openOf(drawn, d), openOf(built, b)];
      const isApart = SIDES_AROUND.map(
        (at) =>
          isLineKnown(mine[at]) &&
          isLineKnown(theirs[at]) &&
          !isSameLine(mine[at], theirs[at])
      );
      if (
        isAll &&
        isApart.includes(true) &&
        isSameLine(drawn.line, built.line)
      ) {
        const only = (lines: readonly (string | undefined)[]) =>
          borderedBy(lines.map((line, at) => (isApart[at] && line) || ""));
        Object.assign(d, only(mine));
        Object.assign(b, only(theirs));
      }
      return;
    }
    if (isMine && isTheirs) {
      return;
    }
    const [own, other] = isMine ? [d, b] : [b, d];
    lineAlone(own, other, (isMine ? built : drawn).line);
  };
  /**
   * The grid `one` with the line that its box has further out than its cells read as that around
   * them, where `other` has one at its cells there: only the room beside it is then another.
   */
  const withLineMoved = (one: Lined, other: Lined): Lined => {
    const around = one.around.map((line, at) => {
      if (line === HIDDEN) {
        const theirs = other.around[at] ?? "";
        if (theirs === HIDDEN) {
          return "";
        }
        return isSameLine(theirs, other.line) ? one.line : theirs;
      }
      const [beyond, ...more] = one.boxes.flatMap(
        (n) => linesAround(n)[at] || []
      );
      return one.hasRoom[at] &&
        !other.hasRoom[at] &&
        other.around[at] &&
        line === "" &&
        beyond &&
        more.length === 0
        ? beyond
        : line;
    });
    return {
      ...one,
      around,
      hasRoom: one.hasRoom.map(
        (has, at) => has && around[at] === one.around[at]
      ),
    };
  };
  /**
   * Has the grid's line be told of by `own`, the one of its boxes for that, where it is given: `lines`
   * on it, and none on its other boxes. A line that is further out than the cells stays as it is.
   */
  const lineBoxes = (
    { boxes, drawers, hasRoom }: Lined,
    own: Node | undefined,
    lines: readonly string[],
    corners: CornersSeen
  ) => {
    for (const n of drawers) {
      Object.assign(n, NO_LINE);
    }
    for (const n of boxes) {
      const kept = linesAround(n).map(
        (line, at) => (hasRoom[at] && line) || ""
      );
      Object.assign(
        n,
        borderedBy(
          kept.map((line, at) => line || (n === own && lines[at]) || "")
        )
      );
      if (n === own) {
        Object.assign(n, corners);
      } else if (!draws(n)) {
        Object.assign(n, SQUARE);
      }
    }
  };
  /** Has each cell of `d` and `b` tell of the line of its own grid, but for one with its own. */
  const lineOwn = (d: Node, b: Node, drawn: Lined, built: Lined) => {
    if (!(drawn.chosen.has(d) || built.chosen.has(b))) {
      Object.assign(d, borderedBy(SIDES_AROUND.map(() => drawn.line)));
      Object.assign(b, borderedBy(SIDES_AROUND.map(() => built.line)));
    }
  };
  /** Pairs the cells of a grid with those of the build's that stand for them, where these are free. */
  const pairCells = (pairs: readonly (readonly [Node, Node])[]) => {
    for (const [d, b] of pairs) {
      if (pair.get(d.i) !== b.i && !taken.has(b.i)) {
        takeAnew(d, b);
      }
    }
  };
  /** The sides on which two grids have another line around them, that nothing beside them has. */
  const otherAround = (drawn: Lined, built: Lined) =>
    SIDES_AROUND.map((at) => {
      const [mine = "", theirs = ""] = [drawn.around[at], built.around[at]];
      return !(
        isSameLine(mine, theirs) ||
        (mine === "" && isLinedBeside(drawn, at, theirs)) ||
        (theirs === "" && isLinedBeside(built, at, mine))
      );
    });
  /**
   * Whether the line around the cells of each grid is the one between them, but for the sides where
   * only one of the grids has it: else the two are told of apart.
   */
  const isOneLined = (
    drawn: Lined,
    built: Lined,
    isOther: readonly boolean[]
  ) =>
    SIDES_AROUND.every((at) => {
      const [mine = "", theirs = ""] = [drawn.around[at], built.around[at]];
      return mine === "" || theirs === ""
        ? !isOther[at]
        : isSameLine(mine, drawn.line) && isSameLine(theirs, built.line);
    });
  /** The lines a grid's box tells of: those around it that are `isOther`, or its own on each side. */
  const linesTold = (
    { around, line }: Lined,
    isOther: readonly boolean[] | undefined
  ) => around.map((seen, at) => (isOther ? (isOther[at] && seen) || "" : line));
  /** Has the cells at the corners of two grids be as round, where `boxes` tell of what is not. */
  const roundLined = (
    sides: readonly [Lined, Lined],
    corners: readonly CornersSeen[],
    boxes: readonly Node[] | undefined
  ) => {
    const isBetweenAlike = isSameLine(sides[0].line, sides[1].line);
    const hasLine = sides.some(({ around, line }) =>
      isBetweenAlike ? around.some(Boolean) : line
    );
    const roundedAt = (k: 0 | 1): Rounded => ({
      ...sides[k],
      boxes: [
        {
          ...(sides[k].boxes[0] as Node),
          ...corners[k],
          rounds: sides[k].boxes.some((n) => n.rounds) || undefined,
        },
      ],
    });
    roundCells(
      [roundedAt(0), roundedAt(1)],
      boxes !== undefined &&
        (hasLine || boxes.some((n) => n.fill !== undefined)),
      widestOf(sides)
    );
  };
  /**
   * Reads two grids whose lines other boxes have as drawn alike, and has a line that is another be
   * told of once: by `boxes`, one of each grid, and by its cells where that around them is apart.
   * `isAll` where each cell has one that stands for it, and `isOther` on the sides where the line
   * around them is another.
   */
  const tellLined = (
    sides: readonly [Lined, Lined],
    pairs: readonly (readonly [Node, Node])[],
    {
      boxes,
      isAll,
      isOther,
    }: {
      readonly boxes: readonly Node[] | undefined;
      readonly isAll: boolean;
      readonly isOther: readonly boolean[];
    }
  ) => {
    const [drawn, built] = sides;
    const isBetweenAlike = isSameLine(drawn.line, built.line);
    const isOfCells =
      !isBetweenAlike &&
      (!isOneLined(drawn, built, isOther) || sides.some(isLinedFurtherOut));
    const corners = sides.map(cornersSeen);
    pairCells(pairs);
    fitLattice(sides, pairs);
    roundLined(sides, corners, boxes);
    for (const [d, b] of pairs) {
      lineCell([d, b], sides, isAll);
      if (isOfCells) {
        lineOwn(d, b, drawn, built);
      }
    }
    lineSeams(drawn, built, pairs);
    const around = isBetweenAlike || isOfCells ? isOther : undefined;
    for (const [k, side] of sides.entries()) {
      const lines =
        isOther.includes(true) || !isBetweenAlike
          ? linesTold(side, around)
          : drawn.around;
      lineBoxes(side, boxes?.[k], lines, corners[k] as CornersSeen);
    }
  };
  /**
   * Reads the grid of the build's as the design's is drawn, where other boxes have the lines between
   * and around its cells as their borders: a line that is another is told of once, for the grid.
   */
  const joinLined = (
    design: Lined,
    build: Lined,
    pairs: readonly (readonly [Node, Node])[]
  ) => {
    // One with fewer cells may end sooner, and is told of by those that are missing.
    const isAll = [design, build].every((o) => o.cells.length === pairs.length);
    // One that ends beside something in one grid alone is of another size, and its line as long.
    if (isAll && !isOpenAlike(design, build, pairs)) {
      return;
    }
    const near = [
      withLineMoved(design, build),
      withLineMoved(build, design),
    ] as const;
    // Where no two of the boxes with a line stand for each other, one that has none may tell of it.
    const sides = boxesOfLine(near)
      ? near
      : (near.map(withBeyond) as [Lined, Lined]);
    const [drawn, built] = sides;
    const isOther = otherAround(drawn, built);
    const isAlike =
      isSameLine(drawn.line, built.line) && !isOther.includes(true);
    if (isAll && !isWholeAlike(drawn, built)) {
      return;
    }
    const boxes = boxesOfLine(sides);
    if (boxes || isAlike) {
      tellLined(sides, pairs, { boxes, isAll, isOther });
    }
  };
  /** Whether the same boxes around the cells of a grid have the same sides lined in the build. */
  const isBoxedAlike = (drawn: BoxesAround, built: BoxesAround) => {
    const [mine, theirs] = [drawn, built].map(({ boxes }) =>
      boxes.filter((n) => n.border !== undefined)
    ) as [Node[], Node[]];
    return (
      mine.length === theirs.length &&
      mine.every((d, k) => {
        const b = theirs[k] as Node;
        return pair.get(d.i) === b.i && isLinedAlike(d, b);
      })
    );
  };
  /** `d` with `b`, then each row that these are alone in with the other's; none where one is in fewer. */
  const withRowsOfBoth = (d: Node, b: Node) => {
    const [mine, theirs] = [withLoneRows(D, d), withLoneRows(B, b)];
    return mine.length === theirs.length
      ? mine.map((n, k) => [n, theirs[k] as Node] as const)
      : [];
  };
  /** Whether two rows have the same lines, in colour and width too. */
  const hasSameLines = (one: Node, other: Node) => {
    const lines = linesAround(other);
    return linesAround(one).every((line, at) =>
      isSameLine(line, lines[at] ?? "")
    );
  };
  /**
   * Whether `d`, or the cell that it holds alone, stands for `b`, with a line on the same sides, and
   * the rows that the two are alone in have the same lines.
   */
  const isHeldAlike = (d: Node, b: Node) => {
    let own: Node | undefined = d;
    while (own && pair.get(own.i) !== b.i) {
      own = own.kids.length === 1 ? D[own.kids[0] as number] : undefined;
    }
    const rows = own ? withRowsOfBoth(own, b) : [];
    return (
      rows.length > 0 &&
      rows.every(([one, other], k) =>
        k === 0 ? isLinedAlike(one, other) : hasSameLines(one, other)
      )
    );
  };
  /** Whether the rows that `d` and `b` are alone in have a line on the same sides, and it is another. */
  const isRowOther = (d: Node, b: Node) => {
    const rows = withRowsOfBoth(d, b).slice(1);
    return (
      rows.every(([one, other]) => isLinedAlike(one, other)) &&
      !rows.every(([one, other]) => hasSameLines(one, other))
    );
  };
  /**
   * Whether what the build has for the cell `d` has a line on the same sides, by itself or with the
   * rows it is alone in: by itself, only where such rows do not have it in another colour or width.
   */
  const isCellAlike = (d: Node, b: Node) =>
    (isLinedAlike(d, b) && !isRowOther(d, b)) ||
    isLinedAlike(d, { ...b, ...borderedBy(linesAlone(B, b)) });
  /**
   * Whether each cell of a grid has its lines on the same sides in the build. One may have them by
   * what it holds, as the chosen row does, where the rows that the others are alone in have theirs
   * in the same colour and width too.
   */
  const isEachAlike = (pairs: readonly (readonly [Node, Node])[]) =>
    pairs.every((one) => isCellAlike(...one)) ||
    pairs.every(
      ([d, b]) => isHeldAlike(d, b) || (isCellAlike(d, b) && hasSameLines(d, b))
    );
  /** Whether the element `b`, or the words in it, stand for something of the design's outside `box`. */
  const isOfOthers = (b: Node, box: Node) => {
    const [first] = bTexts[b.i] ?? [];
    const d = D[taken.get(b.i) ?? taken.get(first ?? -1) ?? -1];
    return d !== undefined && holderOfBoth(D, box, d) !== box;
  };
  /** The cell `cell` of the build's for `d`, or what fills it where that has the border of `d`. */
  const linedFor = (d: Node, cell: Node) =>
    (d.border !== undefined &&
      cell.border === undefined &&
      linedWithin(B, cell).find(
        (n) =>
          sameBorder(d.border, n.border) && withLoneRows(B, n).includes(cell)
      )) ||
    cell;
  /**
   * What draws the lines of the grid of `cells`, and of the build's of `lined`, without the line of
   * the chosen cells: none where that is not to be told from the grid's, or where a box that holds
   * a cell has another line.
   */
  const drawersOfBoth = (
    pairs: readonly (readonly [Node, Node])[],
    [cells, lined]: readonly [readonly Node[], readonly Node[]],
    [mine, theirs]: readonly [Drawers, Drawers]
  ) => {
    const drawn = withoutLineOfChosen(
      pairs.map(([d, b]) => [b, d] as const),
      mine,
      theirs
    );
    const built = withoutLineOfChosen(pairs, theirs, mine);
    return drawn &&
      built &&
      !isHeldByOther(lined, built, drawn) &&
      !isHeldByOther(cells, drawn, built)
      ? ([drawn, built] as const)
      : undefined;
  };
  /**
   * The grid that the build has for that of `cells`, with what stands for each of them in it. One that
   * holds cells of others too, as where `box` is a part of the design's grid, is not its own.
   */
  const gridBuiltFor = (box: Node, cells: readonly Node[]) => {
    const pairs = cells.flatMap((d) => {
      const b = cellFor(d, inDesign, LINE);
      return b ? [[d, b] as const] : [];
    });
    const theirs = new Set(pairs.map(([, b]) => b));
    if (pairs.length < 2 || theirs.size < pairs.length) {
      return;
    }
    const all = holderOfAll(B, [...theirs]);
    const mine = drawersOf(D, box, cells);
    if (
      !all ||
      theirs.has(all) ||
      (isEachAlike(pairs) &&
        isBoxedAlike(mine, boxesAround(B, all, [...theirs])))
    ) {
      return;
    }
    for (const own of cellsToTry(B, all)) {
      const inOwn = pairs.flatMap(([d, b]) => {
        const cell = cellAt(B, b, own);
        // A column with room under its one cell is not that cell.
        return cell && isOfSize(cell, b, 2 * LINE + NEAR)
          ? [[d, cell] as const]
          : [];
      });
      const its = new Set(inOwn.map(([, b]) => b));
      if (
        inOwn.length < pairs.length ||
        own.some((b) => !its.has(b) && isOfOthers(b, box))
      ) {
        continue;
      }
      const built = inOwn.map(([d, b]) => [d, linedFor(d, b)] as const);
      const lined = own.map((cell) => {
        const at = inOwn.findIndex(([, b]) => b === cell);
        return built[at]?.[1] ?? cell;
      });
      const drawers = drawersOfBoth(
        built,
        [cells, lined],
        [mine, drawersOf(B, all, lined)]
      );
      if (!drawers) {
        return;
      }
      const grid = linedGrid(B, all, lined, drawers[1], drawers[0]);
      if (grid) {
        return { drawers, grid, pairs: built };
      }
    }
  };
  /** Reads the lattices that both sides draw by borders, where other boxes have them in the build. */
  const readLined = () => {
    for (const box of D) {
      const isGrid =
        box.kids.length > 0 &&
        box.text === "" &&
        !OF_TABLE.has(box.tag) &&
        !isPicture(box);
      for (const cells of isGrid ? cellsToTry(D, box) : []) {
        if (cells.some((cell) => ownLined.has(cell))) {
          break;
        }
        const built = gridBuiltFor(box, cells);
        const drawn = built && linedGrid(D, box, cells, ...built.drawers);
        if (drawn) {
          joinLined(drawn, built.grid, built.pairs);
          break;
        }
      }
    }
  };
  /**
   * Reads the lattices of the two sides as drawn alike: a filled box that shows as the line between
   * the cells on it, where the other side draws that line by borders, or that around them; and
   * borders, where other boxes have them on the other side. Else each box is held to its own.
   */
  const readLattices = () => {
    const built = new Set(latticesOf(inBuild));
    for (const one of latticesOf(inDesign)) {
      if (toldWithGrid.has(one.box)) {
        continue;
      }
      const cell = B[pair.get(one.cells[0]?.i ?? -1) ?? -1];
      const other = [...built].find((o) => cell && o.cells.includes(cell));
      if (other) {
        built.delete(other);
        joinFilled(one, other);
      } else {
        joinLattice(one, inDesign);
      }
    }
    for (const one of built) {
      if (!toldWithGrid.has(one.box)) {
        joinLattice(one, inBuild);
      }
    }
    readLined();
  };
  /** The lines of each box before those of a grid's cells are read as one. */
  const linesBefore = new Map(
    [...D, ...B].map((n) => [n, linesAround(n)] as const)
  );
  readLattices();
  /** The boxes whose lines are their place's in a grid, as they are read, and not their own. */
  const linedAnew = new Set(
    [...linesBefore].flatMap(([n, own]) =>
      linesAround(n).every((line, at) => isSameLine(line, own[at] ?? ""))
        ? []
        : [n]
    )
  );
  /** The design's elements that draw a photo's frame: a box around it, or the photo itself. */
  const framing = new Set<number>();
  /** The design's photos that a box frames, each with that box. */
  const frameAround = new Map<number, Node>();
  /**
   * Reads the frame the build's photo `b` draws itself as a box around it, as the box `d` frames
   * the photo `n` in the design: over its edge, or around it.
   */
  const splitFrame = (d: Node, n: Node, b: Node) => {
    const frame: Node = {
      ...boxOf(b),
      border: b.border,
      color: b.color,
      corners: b.corners,
      depth: b.depth,
      drawnAt: b.i,
      edged: b.edged,
      fill: d.fill === undefined ? undefined : b.fill,
      flow: b.flow,
      fontFamily: b.fontFamily,
      fontSize: b.fontSize,
      fontWeight: b.fontWeight,
      i: B.length,
      kids: [b.i],
      lines: b.lines,
      opacity: b.opacity,
      parent: b.parent,
      // Who writes a border on an image rarely counts it to its corners.
      radius: Math.abs(b.radius - d.radius) <= NEAR ? d.radius : b.radius,
      ring: b.ring,
      tag: "div",
      text: "",
    };
    const around = B[b.parent];
    around?.kids.splice(around.kids.indexOf(b.i), 1, frame.i);
    B.push(frame);
    bTexts.push(new Set());
    Object.assign(b, {
      ...(isOverEdge(d, n) ? boxOf(b) : placeInside(b)),
      ...NO_LINE,
      corners: undefined,
      fill: d.fill === undefined ? b.fill : undefined,
      parent: frame.i,
      radius: Math.max(0, b.radius - lineInside(b)),
    });
    return frame;
  };
  /**
   * Reads the line of the build's `frame` around the photo `b` as the photo's own, and the fill
   * behind it where the design's photo has one.
   */
  const foldFrame = (frame: Node, b: Node, isFilled: boolean) => {
    const { border, corners, edged, lines, radius, ring } = frame;
    const inside = isEdgeToEdge(frame, b) ? frame : placeInside(frame);
    Object.assign(b, {
      behind: [...(b.behind ?? []), ...(frame.behind ?? [])],
      border,
      corners,
      edged: edged ?? b.edged,
      fill: isFilled ? (b.fill ?? frame.fill) : b.fill,
      height: b.height + frame.height - inside.height,
      lines,
      radius,
      ring,
      width: b.width + frame.width - inside.width,
      x: b.x + frame.x - inside.x,
      y: b.y + frame.y - inside.y,
    });
    Object.assign(frame, {
      ...NO_LINE,
      fill: isFilled ? undefined : frame.fill,
    });
  };
  /**
   * Takes the ring of the build's photo `b` for no frame where it lies behind its picture, which may
   * be clear in parts, and none of the design's `drawn` there has one behind its own.
   */
  const unframeBehind = (b: Node, ...drawn: readonly Node[]) => {
    if (isRingBehind(b) && !drawn.some(isRingBehind)) {
      Object.assign(b, {
        behind: b.behind?.filter((what) => what !== "ring"),
        border: undefined,
        ring: undefined,
      });
    }
  };
  /** Holds the box `d`, which frames `n` in the design, to the build's `frame` of the photo `b`. */
  const takeFrame = (d: Node, n: Node, b: Node, frame: Node) => {
    if (isOverEdge(d, n) !== isOverEdge(frame, b)) {
      Object.assign(b, isOverEdge(d, n) ? boxOf(frame) : placeInside(frame));
    }
    if (!(pair.has(d.i) || taken.has(frame.i))) {
      take(d.i, frame.i);
    }
  };
  /**
   * Reads the build's frame for the box `d`, which frames the photo `n` in the design, and tells
   * whether it is one: a line on other sides is not.
   */
  const readFrameOfBox = (d: Node, n: Node) => {
    const own = B[pair.get(d.i) ?? -1];
    const b = B[pair.get(n.i) ?? -1] ?? own;
    if (!(b && isFramable(b))) {
      return true;
    }
    unframeBehind(b, d, n);
    if (b.border === undefined) {
      const frame = frameOf(B, b);
      const isAlike = !frame || isLinedAlike(d, frame);
      if (frame && isAlike) {
        takeFrame(d, n, b, frame);
      }
      return isAlike;
    }
    // Of two frames, the one like the design's is its frame.
    const isLikelier =
      own?.border === undefined ||
      (sameBorder(d.border, b.border) && !sameBorder(d.border, own.border));
    const isAlike = isLinedAlike(d, b);
    if (isAlike && (own === b || isLikelier)) {
      taken.delete(own?.i ?? -1);
      take(d.i, splitFrame(d, n, b).i);
      take(n.i, b.i);
    }
    return isAlike;
  };
  /** The same for the design's photo `d`, which draws its frame itself. */
  const readFrameOfPhoto = (d: Node) => {
    const b = B[pair.get(d.i) ?? -1];
    if (!(b && isFramable(b))) {
      return true;
    }
    unframeBehind(b, d);
    if (b.border === undefined) {
      const frame = frameOf(B, b, d);
      const of = D[taken.get(frame?.i ?? -1) ?? -1];
      if (frame && isLinedAlike(d, frame) && !(of && draws(of))) {
        foldFrame(frame, b, d.fill !== undefined);
      }
    }
    return b.border === undefined || isLinedAlike(d, b);
  };
  /**
   * Reads a photo and the frame around it as one thing, whichever of the two draws the line: the
   * build's as the design has it.
   */
  const readFrames = () => {
    for (const d of D.filter(isFramable)) {
      const frame = frameOf(D, d);
      if (d.border !== undefined) {
        if (readFrameOfPhoto(d)) {
          framing.add(d.i);
        }
      } else if (frame && readFrameOfBox(frame, d)) {
        framing.add(frame.i);
        frameAround.set(d.i, frame);
      }
    }
  };
  readFrames();
  /** Reads a divider that one side fills as the line the other side draws for it. */
  const readDividers = () => {
    for (const [at, by] of pair) {
      const [d, b] = [D[at] as Node, B[by] as Node];
      const [mine, theirs] = asSameLine(d, b);
      Object.assign(d, mine);
      Object.assign(b, theirs);
    }
  };
  readDividers();
  /**
   * Reads what shows only a box that styles draw before or after it as an element with that border and
   * fill, but where a picture stands for it on the other side: then it is a picture too.
   */
  const readBoxesBeside = () => {
    for (const [at, by] of pair) {
      const two = [D[at] as Node, B[by] as Node] as const;
      for (const [n, other] of [two, [two[1], two[0]] as const]) {
        if (!isBoxBeside(n)) {
          continue;
        }
        Object.assign(
          n,
          isOfPicture(n, other)
            ? {
                border: undefined,
                corners: undefined,
                edged:
                  n.border === undefined
                    ? undefined
                    : [lineColourOf(n.border) ?? ""],
                fill: undefined,
                lines: undefined,
                radius: 0,
              }
            : {
                picture: undefined,
                unread: undefined,
              }
        );
      }
    }
  };
  readBoxesBeside();
  /** The nearest layer at or around `d`, else `d` itself. */
  const layerOf = (d: Node): number => {
    for (let at = d.i; at >= 0; at = D[at]?.parent ?? -1) {
      if (D[at]?.id !== undefined) {
        return at;
      }
    }
    return d.i;
  };
  const under = (k: number, of: number) => {
    for (let at = k; at >= 0; at = D[at]?.parent ?? -1) {
      if (at === of) {
        return true;
      }
    }
    return false;
  };
  /**
   * What the side `to` draws where the side `from` has an element that stands for nothing there:
   * what the build draws for a part of the design's, or the design for what the build adds.
   */
  const drawnOn = (to: Side, from: Side) => {
    /**
     * Where `to` may draw `n`, which it has no element for: as far as in `from` from either end of
     * what holds it, or from both, and by the text nearest it.
     */
    const placesOf = (n: Node): CheckBox[] => {
      const above =
        ancestors(from.nodes, n).find((k) => from.matched.has(k)) ?? -1;
      const [P, PB] =
        from === inDesign
          ? placedBy(above)
          : [from.nodes[above], to.nodes[from.matched.get(above) ?? -1]];
      if (!(P && PB)) {
        return [expectedAt(n, from, to)];
      }
      const { height, width } = n;
      const [wider, higher] = [PB.width - P.width, PB.height - P.height];
      const x = PB.x + n.x - P.x;
      const y = PB.y + n.y - P.y;
      return [
        { height, width, x, y },
        { height, width, x: x + wider, y },
        { height, width, x, y: y + higher },
        { height, width, x: x + wider, y: y + higher },
        {
          height: Math.max(0, height + higher),
          width: Math.max(0, width + wider),
          x,
          y,
        },
        expectedAt(n, from, to),
      ];
    };
    /** Whether `o`, of `to`, stands for an element of `from` of which `test` holds too. */
    const standsForOne = (o: Node, test: (n: Node) => boolean) => {
      const mine = from.nodes[to.matched.get(o.i) ?? -1];
      return mine !== undefined && test(mine);
    };
    /** Where `from` has what is read nowhere: where `to` draws the like there, it adds nothing. */
    const knownUnread = from.nodes.flatMap((n) =>
      (n.unread ?? []).flatMap((at) => placesOf({ ...n, ...at }))
    );
    /** Where `to` draws what is read nowhere, and neither its own element nor `from` does. */
    const unread = to.nodes.flatMap((o) => {
      const mine = from.nodes[to.matched.get(o.i) ?? -1]?.unread ?? [];
      const places = o.unread ?? [];
      return mine.length >= places.length
        ? []
        : places
            .filter((at) => !knownUnread.some((known) => sameBox(known, at)))
            .map((at) => ({ at, o }));
    });
    /** Whether something read nowhere is drawn at `place`, or over it by one that `isOwn`. */
    const isUnreadAt = (place: CheckBox, isOwn: (o: Node) => boolean) =>
      unread.some(
        ({ at, o }) =>
          isOver(place, at) && (overlap(place, at) > 0.25 || isOwn(o))
      );
    /** Whether something read nowhere is drawn in the box `place`, however small. */
    const isUnreadIn = (place: CheckBox) =>
      unread.some(({ at }) => isOver(at, place));
    /** Whether a sign is written at `place` that `from` has no text for. */
    const isSignAt = (place: CheckBox) =>
      to.nodes.some(
        (o) =>
          o.text !== "" &&
          !to.matched.has(o.i) &&
          isSign(o) &&
          isOver(wordsOf(o), place)
      );
    /** Whether `n` is under what covers it, or a fill with no edge in the colour seen without it. */
    const isUnseen = (
      n: Node,
      places: readonly CheckBox[],
      showing: readonly Node[] = to.nodes
    ) => {
      if (
        from.nodes.some((o) => drawnFrom(o) > drawnFrom(n) && isCovering(o, n))
      ) {
        return true;
      }
      if (n.border !== undefined || isPicture(n)) {
        return false;
      }
      return (
        isFilledAs(n.fill, colourAt(drawnUnder(from.nodes, n), n)) ||
        places.some((place) => isFilledAs(n.fill, colourAt(showing, place)))
      );
    };
    /** Whether the box `n` at `place` draws the ring `around` the box `o`, or the gap in that. */
    const isRingAt = (n: Node, place: CheckBox, o: Node, around: SetOff) => {
      const off = evenlyOff(place, o);
      const width = lineWidthOf(around.line);
      if (off < 1 || off > width + Math.max(around.off, SET_OFF) + NEAR) {
        return false;
      }
      const colour = lineColourOf(around.line);
      if (n.border !== undefined) {
        return n.fill === undefined && sameBorder(n.border, around.line);
      }
      return (
        sameColour(n.fill, around.gap) ||
        (sameColour(n.fill, colour) &&
          Math.abs(filledRimOf(n, from) - width) <= 0.5)
      );
    };
    /** Whether `o`, of `to`, shows the box `n` at `place` too, as what it stands for does not. */
    const isBoxAt = (n: Node, place: CheckBox, o: Node) => {
      const showsIt = (e: Node) =>
        (n.fill === undefined || sameColour(e.fill, n.fill)) &&
        (n.border === undefined || sameBorder(e.border, n.border));
      const line = n.fill ?? lineColourOf(n.border);
      /** Whether an edge of `e` is a line in its colour: its border, or a shadow or an outline. */
      const isEdged = (e: Node) =>
        [lineColourOf(e.border), ...(e.edged ?? [])].some(
          (edge) => edge !== undefined && sameColour(edge, line)
        );
      if (sameBox(o, place)) {
        return (
          (showsIt(o) && !standsForOne(o, showsIt)) ||
          (n.fill === undefined && isEdged(o) && !standsForOne(o, isEdged))
        );
      }
      // A fill may be what the border of one around it leaves of its own.
      const isFill = (e: Node) =>
        n.fill !== undefined &&
        n.border === undefined &&
        sameColour(e.fill, n.fill);
      if (o.border !== undefined && isFill(o) && !standsForOne(o, isFill)) {
        const { bottom, left, right, top } = insideOf(o);
        const [height, width] = [bottom - top, right - left];
        return sameBox({ height, width, x: left, y: top }, place);
      }
      const around = setOffs.get(o);
      if (around && isRingAt(n, place, o, around)) {
        return !standsForOne(
          o,
          (its) => setOffs.get(its)?.line === around.line
        );
      }
      // A line may be drawn by the edge of what it is along.
      return (
        Math.min(n.width, n.height) <= LINE &&
        isEdged(o) &&
        !standsForOne(o, isEdged) &&
        isOnEdge(place, o)
      );
    };
    /**
     * Whether the drawing `o`, of `to`, is as large as `n`, and about as large as `n` and the
     * picture it stands for are together: one drawing may be both, and one no larger than its own
     * is that alone.
     */
    const isDrawingOf = (o: Node, n: Node) => {
      const own = from.nodes[to.matched.get(o.i) ?? -1];
      const both = own && isPicture(own) ? own : n;
      const width =
        Math.max(n.x + n.width, both.x + both.width) - Math.min(n.x, both.x);
      const height =
        Math.max(n.y + n.height, both.y + both.height) - Math.min(n.y, both.y);
      return (
        isDrawing(o) &&
        o.width >= Math.max(n.width, width * (1 - ALIKE)) - NEAR &&
        o.height >= Math.max(n.height, height * (1 - ALIKE)) - NEAR
      );
    };
    /**
     * Whether a picture at `place` may be `n`: one that is no other of `from`'s, those `known`
     * being, or a drawing or a control large enough to be `n` too.
     */
    const isPictureAt = (
      n: Node,
      place: CheckBox,
      known: ReadonlySet<number>
    ) =>
      to.nodes.some(
        (o) =>
          isPicture(o) &&
          isOver(place, o) &&
          (isDrawingOf(o, n) || !(known.has(o.i) || standsForOne(o, isPicture)))
      );
    /** Whether something is drawn about at `place` that holds no text and stands for nothing. */
    const isSpareAt = (n: Node, place: CheckBox) =>
      to.nodes.some((o) => {
        const isInside =
          isOver(o, place) &&
          o.width <= place.width + NEAR &&
          o.height <= place.height + NEAR;
        return (
          draws(o) &&
          isSpare(to, o) &&
          (isInside || (!isPicture(n) && overlap(o, place) > 0.25))
        );
      });
    return {
      isBoxAt,
      isPictureAt,
      isSignAt,
      isSpareAt,
      isUnreadAt,
      isUnreadIn,
      isUnseen,
      placesOf,
    };
  };
  const drawnByBuild = drawnOn(inBuild, inDesign);
  /** Whether all the build has in `b` that is known is of the design's `layer`. */
  const isOfLayer = (b: Node, layer: number) =>
    pair.get(layer) === b.i ||
    [...within(b.i)].every((k) => {
      const mine = taken.get(k);
      return mine === undefined || under(mine, layer);
    });
  /** What the design shows, holds no text and the build has no element for. */
  const lostSeen = seenBoxes.filter((d) => !pair.has(d.i));
  /** Whether the build draws something at `place`, for `d` of the design, that is read nowhere. */
  const isUnreadFor = (d: Node, place: CheckBox) =>
    drawnByBuild.isUnreadAt(place, (b) => isOfLayer(b, layerOf(d)));
  const claimed = new Set<number>();
  /**
   * Whether `d` moved further than a pair is sought: what holds it has one of its size and looks
   * that stands for nothing, each for one of the design's.
   */
  const takesMoved = (d: Node) => {
    const [above = -1] = holdersOf(d);
    const spare = [...within(pair.get(above) ?? -1)]
      .flatMap((k) => B[k] ?? [])
      .find((b) => isFree(b, d) && !claimed.has(b.i) && isTwin(b, d));
    if (spare) {
      claimed.add(spare.i);
    }
    return spare !== undefined;
  };
  /**
   * Whether `d` is seen in the build by what is no element of its own there: with a picture or a
   * layer at its very place, by the looks of another element, as a sign or as what is read nowhere;
   * or is not seen in the design itself. `showing` is the build without what may be its own element.
   */
  const isShownByAnother = (
    d: Node,
    places: readonly CheckBox[],
    showing: readonly Node[] = B
  ) => {
    const { isBoxAt, isSignAt, isUnseen } = drawnByBuild;
    // Of two pictures at one place, a star over the empty one, what is seen is read once.
    const isStacked = isPicture(d)
      ? D.some(
          (n) =>
            isPicture(n) &&
            sameBox(n, d) &&
            (pair.has(n.i) || (n.i < d.i && layerOf(n) === layerOf(d)))
        )
      : stackOf(D, dTexts, d).some((n) => layered(n) && pair.has(n.i));
    return (
      isStacked ||
      isUnseen(d, places, showing) ||
      places.some(
        (place) =>
          isUnreadFor(d, place) ||
          isSignAt(place) ||
          (!isPicture(d) && showing.some((b) => isBoxAt(d, place, b)))
      )
    );
  };
  /**
   * Whether the build may draw `d`, a part of a component it has no element for, in another way:
   * where that cannot be told from a part that is lost, nothing is said. A box is read together
   * with what is drawn at its place. A picture the build has there that is no other of the
   * design's may be all of its parts, and so may a drawing or a control as large as `d`, whatever
   * it stands for.
   */
  const isDrawnOtherwise = (d: Node, stoodFor: ReadonlySet<number>) => {
    const { isPictureAt, isSpareAt, placesOf } = drawnByBuild;
    const places = placesOf(d);
    return (
      isShownByAnother(d, places) ||
      places.some(
        (place) => isPictureAt(d, place, stoodFor) || isSpareAt(d, place)
      ) ||
      takesMoved(d)
    );
  };
  /** The build's box that shows what the paired `d` does: around its own words, all that is. */
  const shownIn = (d: Node): Node => {
    const b = B[pair.get(d.i) as number] as Node;
    const edge = joined.get(d.i)?.edge ?? b;
    return d.text === ""
      ? edge
      : (upTo(
          wrappersOf(B, edge),
          (n) => (bTexts[n.i]?.size ?? 0) > (bTexts[edge.i]?.size ?? 0)
        ).at(-1) ?? edge);
  };
  /** The build's pictures that may be the one `d` shows, in `box` or around it. */
  const picturesFor = (d: Node, box: Node) =>
    B.filter((b) => {
      if (!(isPicture(b) && (isOver(b, box) || isOver(box, b)))) {
        return false;
      }
      const mine = taken.get(b.i);
      return (
        mine === undefined ||
        mine === d.i ||
        (!isPicture(D[mine] as Node) && overlap(b, box) >= 0.5)
      );
    });
  /**
   * Where the build has the box of `d`, which shows a picture: what stands for it, or, for a part
   * that holds texts the build has, what is around them there. Undefined where it has none.
   */
  const boxFor = (d: Node): Node | undefined => {
    if (pair.has(d.i)) {
      return shownIn(d);
    }
    const holds = [...(dTexts[d.i] as Set<number>)].some((t) => pair.has(t));
    return holds
      ? { ...d, ...expectedAt(d), edged: [], fill: undefined }
      : undefined;
  };
  /**
   * What shows a picture in the design where the build shows none, nor holds or is laid over one
   * that is no other of the design's; and the build's pictures that do stand for one. A picture
   * may be drawn there in a way that is read nowhere, or by a box or a sign; and a drawing by the
   * looks of its own box, which are compared: then nothing is said.
   */
  const findPictures = () => {
    const lost = new Set<number>();
    const stoodFor = new Set<number>();
    for (const d of D.filter(losesPicture)) {
      const box = boxFor(d);
      if (!box) {
        continue;
      }
      const pictures = picturesFor(d, box);
      for (const b of pictures) {
        stoodFor.add(b.i);
      }
      const isDrawn =
        pictures.length > 0 ||
        (isDrawing(d) && draws(box) && !draws(d)) ||
        isUnreadFor(d, box) ||
        drawnByBuild.isSignAt(box) ||
        drawnByBuild.isSpareAt(d, box);
      if (!isDrawn) {
        lost.add(d.i);
      }
    }
    return { lost, stoodFor };
  };
  /** Whether `n` is as large as the page, as a dialog's backdrop is. */
  const isPageSized = (n: Node) =>
    n.width >= (D[0] as Node).width * WHOLE_PAGE &&
    n.height >= (D[0] as Node).height * WHOLE_PAGE;
  /**
   * Whether `d` is a part to tell of on `layer`: not one on the page itself, nor a box as large
   * as the page, for a dialog's backdrop is drawn outside its instance.
   */
  const isPartOf = (d: Node, layer: number) =>
    layer !== d.i && !isPage(layer) && (isPicture(d) || !isPageSized(d));
  /** Whether a line lists `n`: itself, or its texts where nothing of it is in the build. */
  const isListed = (n: Node, gone: ReadonlySet<number>) => {
    const texts = [...(dTexts[n.i] as Set<number>)];
    return (
      gone.has(n.i) ||
      (texts.length > 0 &&
        !pair.has(n.i) &&
        texts.every((t) => !pair.has(t)) &&
        seenOf(n).every((s) => !pair.has(s.i)))
    );
  };
  /**
   * The build's elements that hold the texts of `d`, all of them and no others, the nearest to its
   * place and size first.
   */
  const aroundTextsOf = (d: Node): Node[] => {
    const texts = [...(dTexts[d.i] as Set<number>)];
    const [first] = texts.flatMap((t) => B[pair.get(t) ?? -1] ?? []);
    if (!(first && texts.every((t) => pair.has(t)))) {
      return [];
    }
    const theirs = new Set(texts.map((t) => pair.get(t) as number));
    return [first.i, ...ancestors(B, first)]
      .map((k) => B[k] as Node)
      .filter((b) => sameSet(bTexts[b.i] as Set<number>, theirs))
      .sort((a, b) => apart(d, a) - apart(d, b));
  };
  /**
   * The elements around the build's bare text `b` where the design's draws its own edge: up to one
   * drawn as large around that text alone, a button with the padding on it, not on its words.
   */
  const paddedIn = (b: Node, stack: readonly Node[]): Node[] => {
    const d = stack.at(-1);
    if (
      !(d && d.text !== "" && draws(d)) ||
      stackOf(B, bTexts, b).some(draws)
    ) {
      return [];
    }
    const around = upTo(
      wrappersOf(B, b),
      (n) => taken.has(n.i) || (bTexts[n.i] as Set<number>).size > 1
    );
    const edge = around.findIndex((n) => draws(n) && isSizedAs(d, n));
    return around.slice(0, edge + 1).reverse();
  };
  /**
   * What the build draws for `stack` at the place of `b` and in the wrappers around it that are its
   * edge, without a box that is the build's for one of the design's that is not in `stack`: that box
   * is held to its own.
   */
  const builtAt = (b: Node, stack: readonly Node[]) => {
    const built = [
      ...new Set([...paddedIn(b, stack), ...stackOf(B, bTexts, b)]),
    ];
    const last = built.slice(0, built.indexOf(b)).findLastIndex((n) => {
      const d = D[taken.get(n.i) ?? -1];
      return d !== undefined && !stack.includes(d);
    });
    return built.slice(last + 1);
  };
  /**
   * What the design draws at the place of `d`, without a box around it that the build has apart
   * from `b`, its element for `d`: a layer whose own element is around `b` at another place, and
   * holds no other text of the design's. What that box draws is held to its own element.
   */
  const drawnFor = (d: Node, b: Node) => {
    const stack = stackOf(D, dTexts, d);
    const inner = stack.indexOf(d);
    if (inner === 0) {
      return stack;
    }
    const built = stackOf(B, bTexts, b);
    const last = stack.slice(0, inner).findLastIndex((n) => {
      const its = B[pair.get(n.i) ?? -1];
      return (
        its !== undefined &&
        !built.includes(its) &&
        ancestors(B, b).includes(its.i) &&
        [...(bTexts[its.i] as Set<number>)].every(
          (t) => !taken.has(t) || dTexts[d.i]?.has(taken.get(t) as number)
        )
      );
    });
    return stack.slice(last + 1);
  };
  /**
   * What the line `css` is, drawn around `n` where `inner` and `outer` are behind it: a `gap` in the
   * colour behind it, a `line` of its own, or a `faint` one, near the colour behind it. Over a
   * picture, whose colours are not known, a gap has that of the box, of the page or white. One may
   * cover the line of a lattice, with what is beside that behind the rest of it.
   */
  const lineSeenAs = (
    css: string | undefined,
    { inner, n, outer }: { inner?: string; n: Node; outer?: string },
    page: string
  ) => {
    const colour = fadedTo(css, n.opacity);
    if (sameColour(colour, outer)) {
      return "gap";
    }
    if (!inner?.startsWith("#")) {
      const isPlain = [n.fill, page, WHITE].some((o) => sameColour(colour, o));
      return isPlain ? "gap" : "line";
    }
    const seen = seenOver(colour, inner);
    if (sameColour(seen, inner)) {
      return "gap";
    }
    return isHardlySeen(seen, inner) ? "faint" : "line";
  };
  /** The next line around each element beyond the one that is compared, which is then its gap. */
  const beyondOf = new Map<Node, LineAround>();
  /**
   * The ring of each element that a gap sets off from it. A gap is drawn by an outline's offset, or
   * as a ring in the colour behind it, or near that. What is seen there by itself is a ring of its
   * own, and is the one compared: but for one read as the border of its box, which may have another
   * around it.
   */
  const setOffIn = (
    nodes: readonly Node[],
    records: readonly ReadElement[]
  ) => {
    const ringed = isAroundRead
      ? records.flatMap(({ halo, ring }, i) =>
          halo?.around?.length && !(halo.line && halo.side === "inside")
            ? [{ around: halo.around, halo, n: nodes[i] as Node, ring }]
            : []
        )
      : [];
    const across = acrossOf(ringed.length > 0 ? nodes : []);
    const page = nodes[0]?.fill ?? WHITE;
    /** What is seen behind the line `off` its box that is around `n`. */
    const behindAt = (n: Node, off: number) => {
      const strip = { ...boxOf(n), height: 1, y: n.y - off - 1 };
      return colourAt(
        across(strip).filter((o) => drawnFrom(o) < drawnFrom(n)),
        strip
      );
    };
    const lineAt = (n: Node, { line, off }: LineAround) => {
      const outer = behindAt(n, off + lineWidthOf(line) - 1);
      const behind = { inner: behindAt(n, off), n, outer };
      const seen = lineSeenAs(lineColourOf(line), behind, page);
      return { line, off, seen };
    };
    /** The ring of `n` as a gap sets it off, where that is the one compared, with `next` touching it. */
    const ownOf = (
      { around, halo, n }: (typeof ringed)[number],
      next: string | undefined
    ) => {
      const reach = lineWidthOf(next);
      const lines = [...(next ? [{ line: next, off: 0 }] : []), ...around].map(
        (line) => lineAt(n, line)
      );
      const first =
        lines.find(({ seen }) => seen === "line") ??
        lines.find(({ seen }) => seen === "faint");
      const beyond = lines.find(
        ({ off, seen }) => seen === "line" && off > (first?.off ?? 0)
      );
      if (beyond) {
        beyondOf.set(n, beyond);
      }
      const isBorder = first?.off === 0 && !halo.line;
      const own = isBorder
        ? lines.find(({ off, seen }) => seen === "line" && off > reach + 0.25)
        : first;
      if (!own || own.off === 0) {
        return;
      }
      const isOnGap = !isBorder && reach > 0 && own.off <= reach + 0.25;
      const gap = isOnGap ? lineColourOf(next) : behindAt(n, 0);
      return { gap, isOnGap, line: own.line, off: own.off };
    };
    return ringed.flatMap((one): [Node, SetOff][] => {
      const { halo, ring } = one;
      const touching = ring?.side === "outside" ? ring.line : undefined;
      const own = ownOf(one, halo.line ?? touching);
      return own ? [[one.n, own]] : [];
    });
  };
  const setOffs = new Map([
    ...setOffIn(D, compared.design),
    ...setOffIn(B, compared.build),
  ]);
  /** How far `outer` reaches from `box`, where that is as far on each side. */
  const evenlyOff = (outer: CheckBox, box: CheckBox) => {
    const by = [
      box.x - outer.x,
      box.y - outer.y,
      outer.x + outer.width - box.x - box.width,
      outer.y + outer.height - box.y - box.height,
    ];
    const least = Math.min(...by);
    return Math.max(...by) - least <= NEAR ? least : 0;
  };
  /** The elements of each side by their edges, which few pages have a ring to look for with. */
  const byEdges = new Map<Side, ReturnType<typeof atEdgesOf<Node>>>();
  const placedOn = (side: Side) => {
    const at = byEdges.get(side) ?? atEdgesOf(side.nodes);
    byEdges.set(side, at);
    return at;
  };
  /**
   * How wide the fill of `n` is seen around what covers the rest of it, with the lines around that:
   * as wide as can be where nothing within reach covers it.
   */
  const filledRimOf = (n: Node, side: Side) => {
    const isOther = (colour: string | undefined) =>
      colour !== undefined && !sameColour(colour, n.fill);
    const rims = placedOn(side)(n, 2 * SET_OFF).flatMap((o) => {
      const off = evenlyOff(n, o);
      const isOn = drawnFrom(o) > drawnFrom(n) && off > 0;
      if (!(isOn && (isPicture(o) || isOther(o.fill)))) {
        return [];
      }
      const { halo, ring } = recordsOf(side)[o.i] ?? {};
      const lines = [
        ...[ring, halo].map((at) => ({
          line: at?.side === "outside" ? at.line : undefined,
          off: 0,
        })),
        ...(halo?.around ?? []),
      ].filter(({ line }) => isOther(lineColourOf(line)));
      return [
        off - Math.max(0, ...lines.map((at) => at.off + lineWidthOf(at.line))),
      ];
    });
    return Math.min(...rims);
  };
  /**
   * Whether `theirs` draws the ring `one` around `host` by another box, as far from it as a gap sets
   * one off: by its border, its ring, its fill around what it holds, or what is before or after an
   * element. A line both pages have there is another. Where `isApart`, one that touches `host` is
   * none: that is its border.
   */
  const isDrawnAround = (
    one: { readonly line: string; readonly n: Node; readonly off: number },
    host: Node,
    theirs: Side,
    isApart = false
  ) => {
    const width = lineWidthOf(one.line);
    const colour = lineColourOf(one.line);
    const isOne = (line: string | undefined) => sameBorder(line, one.line);
    const mine = otherThan(theirs);
    const [records, others] = [recordsOf(theirs), recordsOf(mine)];
    const ringsOf = (n: Node, r: ReadElement | undefined) => [
      r?.ring?.line,
      r?.halo?.line,
      setOffs.get(n)?.line,
      beyondOf.get(n)?.line,
    ];
    // How wide a line at its edge is, is known but of that before or after it.
    const isRingOf = (n: Node, r: ReadElement | undefined) => {
      const known = [r?.border, ...ringsOf(n, r)];
      return known.some((line) => sameColour(lineColourOf(line), colour))
        ? known.some(isOne)
        : r?.edged?.some((edge) => sameColour(edge, colour)) === true;
    };
    const reach = width + Math.max(one.off, SET_OFF) + NEAR;
    return placedOn(theirs)(host, reach).some((n) => {
      const off = evenlyOff(n, host);
      const isFilled =
        sameColour(n.fill, colour) &&
        Math.abs(filledRimOf(n, theirs) - width) <= 0.5;
      const r = records[n.i];
      if (off < 1 || !(isFilled || isRingOf(n, r))) {
        return false;
      }
      if (isApart && off < width + 1 && !ringsOf(n, r).some(isOne)) {
        return false;
      }
      const its = mine.nodes[theirs.matched.get(n.i) ?? -1];
      if (isApart && its) {
        return false;
      }
      return !(
        its &&
        its !== one.n &&
        (isRingOf(its, others[its.i]) ||
          (isFilled && sameColour(its.fill, n.fill)))
      );
    });
  };
  /** The lines drawn at a place on one side, the outermost first, over what `underOf` finds under each. */
  const drawnLinesOf = (
    { side: { nodes }, stack }: Drawn,
    underOf = drawnUnder
  ): DrawnLine[] =>
    stack
      .filter((n) => n.border !== undefined)
      .map((n) => {
        const isOutside = n.ring?.side === "outside";
        const below = underOf(nodes, n);
        const beside = colourAt(isOutside ? below : [...below, n], n);
        const line = seenOver(lineColourOf(n.border), beside ?? "");
        return { beside, border: n.border, line, n };
      });
  /** Whether a line is in the colour beside it, as the gap in a row of pictures is. */
  const isUnseenLine = ({ beside, line }: DrawnLine) =>
    line !== undefined && sameColour(line, beside);
  /** What stands for `n` on the other side. */
  const partnerOf = (n: Node) =>
    D[n.i] === n ? B[pair.get(n.i) ?? -1] : D[taken.get(n.i) ?? -1];
  /**
   * The lines of one place side by side, in the order they are drawn. Where one side has more, each
   * is with the one most like it, then nearest to its box, then that of the element that stands for
   * its own, and what is left is by itself.
   */
  const lineUp = (
    mine: readonly DrawnLine[],
    theirs: readonly DrawnLine[]
  ): (readonly [DrawnLine | undefined, DrawnLine | undefined])[] => {
    if (mine.length === theirs.length) {
      return mine.map((m, k) => [m, theirs[k]] as const);
    }
    const options = mine
      .flatMap((m) => theirs.map((t) => [m, t] as const))
      .map(([m, t]) => {
        const [a, b] = [outTo(m.n, t.n), outTo(t.n, m.n)];
        const off = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        const isOwn = partnerOf(t.n) === m.n;
        const key = [
          sameLine(m, t) ? 0 : 1,
          Math.round(off + apart(a, b)),
          isOwn ? 0 : 1,
        ];
        return { key, m, t };
      })
      .sort((a, b) =>
        before(a.key, b.key) ? -1 : Number(before(b.key, a.key))
      );
    const beside = new Map<DrawnLine, DrawnLine>();
    for (const { m, t } of options) {
      if (!(beside.has(m) || beside.has(t))) {
        beside.set(m, t).set(t, m);
      }
    }
    return [
      ...mine.map((m) => [m, beside.get(m)] as const),
      ...theirs.flatMap((t) =>
        beside.has(t) ? [] : [[undefined, t] as const]
      ),
    ];
  };
  /**
   * Counts the ring outside the box of `mine` to that box, as far as the line of `theirs` is wide:
   * that it is wider is said of the border, once. Its corners are as round as it is seen, or as the
   * other's where they are about that, for who writes a ring rarely says both. A box as large as
   * the one that stands for it, which has a line too, stays as it is in the line of another.
   */
  const growByRing = (mine: DrawnLine, theirs: DrawnLine) => {
    const { n } = mine;
    const other = theirs.n;
    const partner = partnerOf(n);
    if (
      n.ring?.side !== "outside" ||
      other.ring?.side === "outside" ||
      (partner?.border !== undefined &&
        partner !== other &&
        isOfSize(partner, n, 0.5))
    ) {
      return;
    }
    const by = Math.min(lineWidthOf(mine.border), lineWidthOf(theirs.border));
    const rounded = (radius: number) => {
      const seen = radius === 0 || radius === 999 ? radius : radius + by;
      return Math.abs(seen - other.radius) <= NEAR ? other.radius : seen;
    };
    Object.assign(n, {
      corners: n.corners?.map(rounded),
      grown: by,
      height: n.height + 2 * by,
      radius: rounded(n.radius),
      width: n.width + 2 * by,
      x: n.x - by,
      y: n.y - by,
    });
  };
  /**
   * Takes each ring for the line of the other side it is seen as, and gives those of both. Two
   * rings that are alike are no borders where a border is drawn there too, or in the colour beside
   * them: there is nothing to say of them, and what else is drawn there is compared.
   */
  const joinLines = (
    mine: readonly DrawnLine[],
    theirs: readonly DrawnLine[]
  ) => {
    const alike = new Set<Node>();
    const isBordered = [...mine, ...theirs].some(({ n }) => !n.ring);
    const isOneLine = (m: DrawnLine, o: DrawnLine) =>
      !(alike.has(m.n) || alike.has(o.n)) &&
      Boolean(m.n.ring || o.n.ring) &&
      sameLine(m, o);
    // The one beside it comes before one that is only like it.
    const beside = lineUp(mine, theirs);
    const both = mine.flatMap((m) => theirs.map((t) => [m, t] as const));
    for (const [m, t] of [...beside, ...both]) {
      if (!(m && t && isOneLine(m, t))) {
        continue;
      }
      alike.add(m.n).add(t.n);
      if (m.n.ring && t.n.ring && (isBordered || isUnseenLine(m))) {
        // Boxes that are one size out to their rings are that size, wherever each draws its own.
        if (isOfSize(outTo(m.n, t.n), outTo(t.n, m.n), 0.5)) {
          growByRing(m, t);
          growByRing(t, m);
        }
        unring(m.n);
        unring(t.n);
        continue;
      }
      const [ring, line] = m.n.ring ? [m, t] : [t, m];
      Object.assign(ring.n, { border: line.border });
      growByRing(m, t);
      growByRing(t, m);
    }
    return alike;
  };
  /**
   * Whether the ring `mine`, which no line at its place on the other side is like, is no border at
   * all: it is in the colour beside it, or is the gap that sets another off; it lies around a box that
   * has its border, as a field's focus does, with no line on the other side for it; or the other side,
   * without a border there, draws an edge that is read as none, draws the line around the box it
   * leaves for it, or draws nothing where this one is as faint as the edge of a shadow.
   */
  const isNoBorder = (
    mine: DrawnLine,
    own: readonly DrawnLine[],
    theirs: readonly DrawnLine[],
    { side: { nodes }, stack }: Drawn
  ) => {
    const isBeside = lineUp(own, theirs).some(([m, t]) => m === mine && t);
    if (
      isUnseenLine(mine) ||
      setOffs.get(mine.n)?.isOnGap ||
      (!isBeside && own.some(({ n }) => n !== mine.n && n.border !== undefined))
    ) {
      return true;
    }
    const isAround = (k: number) => {
      const o = nodes[k] as Node;
      return (
        sameBorder(o.border, mine.border) &&
        isOfSize(boxAt(insideOf(o)), mine.n, 0.5)
      );
    };
    return (
      theirs.length === 0 &&
      (!(isOpaque(lineColourOf(mine.border)) || rimmed.has(mine.n)) ||
        stack.some((o) => o.edged !== undefined) ||
        ancestors(nodes, stack[0] as Node).some(isAround))
    );
  };
  /**
   * Holds the rings at one place to what the other side draws there: one like a line of the other
   * side is that line, one that is no border is an edge, and any other is the border its box has,
   * which is compared with the other side's.
   */
  const holdRings = (design: Drawn, build: Drawn) => {
    const mine = drawnLinesOf(design);
    const theirs = drawnLinesOf(build);
    const alike = joinLines(mine, theirs);
    const leftOf = (
      own: readonly DrawnLine[],
      others: readonly DrawnLine[],
      other: Drawn
    ) => {
      for (const line of own) {
        const { n } = line;
        if (n.ring && !alike.has(n) && isNoBorder(line, own, others, other)) {
          unring(n);
        }
      }
      return own.filter(({ n }) => n.border !== undefined && !alike.has(n));
    };
    const left = leftOf(mine, theirs, build);
    for (const [m, t] of lineUp(left, leftOf(theirs, mine, design))) {
      if (m && t) {
        growByRing(m, t);
        growByRing(t, m);
      }
    }
  };
  /** What draws the box of `d` on either side, where the build has it. */
  const drawnAt = (d: Node): { build: Drawn; design: Drawn }[] => {
    const b =
      B[pair.get(d.i) ?? -1] ??
      (draws(d) ? aroundTextsOf(d).find(draws) : undefined);
    if (!b) {
      return [];
    }
    const stack = drawnFor(d, b);
    const built = builtAt(b, stack);
    return [
      {
        build: { side: inBuild, stack: built },
        design: { side: inDesign, stack },
      },
    ];
  };
  /**
   * Holds what lies behind the pictures of one place to what the other side draws there. A fill or
   * a ring one side's picture hides is there where the other side has the same, behind a picture
   * that may not hide it or without one: what differs is then the picture. It is not where the other
   * side lays its own over the picture. One of the build's behind a picture that may be clear in
   * parts is not taken to show, unless the design has one there to hold it to.
   */
  const settleBehind = () => {
    const isSettled = (n: Node) => !(n.covered || n.behind?.length);
    if (D.every(isSettled) && B.every(isSettled)) {
      return;
    }
    const places = D.flatMap(drawnAt)
      .map(({ build, design }) => ({ built: build.stack, drawn: design.stack }))
      .filter(({ built, drawn }) =>
        [...drawn, ...built].some((n) => !isSettled(n))
      );
    const isFilled = (n: Node) => n.fill !== undefined;
    const kept = (isKept: (place: (typeof places)[number]) => boolean) =>
      new Set(
        places.flatMap((place) => (isKept(place) ? [...place.built] : []))
      );
    const rings = kept(({ drawn }) => drawn.some(isRingBehind));
    const fills = kept(
      ({ built, drawn }) =>
        drawn.some(isFilledBehind) ||
        (drawn.some(isFilled) && built.filter(isFilled).every(isFilledBehind))
    );
    for (const n of B) {
      if (isRingBehind(n) && !rings.has(n)) {
        Object.assign(n, { border: undefined, ring: undefined });
      }
      if (isFilledBehind(n) && !fills.has(n)) {
        Object.assign(n, { fill: undefined });
      }
    }
    const photos = new Map(
      [D, B].map((side) => [side, side.filter(showsPhoto)])
    );
    // Whether `o`, one of `side`, is drawn over a photo at its place, as what comes after it is.
    const isLaidOverPhoto = (o: Node, side: Node[]) =>
      !!photos
        .get(side)
        ?.some(
          (p) =>
            p.i < o.i &&
            Math.abs(p.x - o.x) <= LINE &&
            Math.abs(p.y - o.y) <= LINE &&
            isOfSize(p, o, LINE)
        );
    const showAsIn = (
      mine: readonly Node[],
      theirs: readonly Node[],
      others: Node[]
    ) => {
      for (const n of mine) {
        const { fill, ring } = n.covered ?? {};
        // One as large but for a line around it: the card around both is drawn elsewhere.
        const near = theirs.filter((o) => isOfSize(n, o, LINE));
        const isAlikeIn = (o: Node) =>
          sameColour(o.fill, fill) && !isLaidOverPhoto(o, others);
        if (fill && near.some(isAlikeIn)) {
          Object.assign(n, { fill });
        }
        const isRingedAs = (o: Node) =>
          o.ring?.side === ring?.side &&
          o.ring?.line === ring?.line &&
          !isLaidOverPhoto(o, others);
        if (ring && near.some(isRingedAs)) {
          Object.assign(n, { ring }, ringedAs({ ...n, ring }));
        }
      }
    };
    for (const { built, drawn } of places) {
      showAsIn(drawn, built, B);
      showAsIn(built, drawn, D);
    }
  };
  /**
   * Reads as a border each ring the other side has the box of, where it is one: at a place both
   * sides draw a line first, as the same ring may lie at another too, and of boxes that fill one
   * another the innermost, whose place has the lines of them all. What no place read before has is
   * then read by itself, where both sides draw a line in it. Any other is an edge.
   */
  const readRings = () => {
    if (![D, B].some((nodes) => nodes.some((n) => n.ring))) {
      return;
    }
    const isLined = ({ stack }: Drawn) =>
      stack.some((n) => n.border !== undefined);
    const places = D.flatMap(drawnAt)
      .filter(({ build, design }) =>
        [...design.stack, ...build.stack].some((n) => n.ring)
      )
      .reverse();
    const isFaced = ({ build, design }: (typeof places)[number]) =>
      isLined(design) && isLined(build);
    const held = new Set<Node>();
    const leftIn = (drawn: Drawn): Drawn => ({
      ...drawn,
      stack: drawn.stack.filter((n) => !held.has(n)),
    });
    const hold = ({ build, design }: (typeof places)[number]) => {
      const all = [...design.stack, ...build.stack];
      const isRead = all.some((n) => n.ring && held.has(n));
      const left = { build: leftIn(build), design: leftIn(design) };
      if (isRead && !isFaced(left)) {
        return;
      }
      for (const n of all) {
        held.add(n);
      }
      holdRings(isRead ? left.design : design, isRead ? left.build : build);
    };
    for (const place of [
      ...places.filter(isFaced),
      ...places.filter((at) => !isFaced(at)),
    ]) {
      hold(place);
    }
    for (const n of [...D, ...B]) {
      if (n.ring && !held.has(n)) {
        unring(n);
      }
    }
  };
  /**
   * The rings that touch a box, where the other side sets that of its own off or draws it by a box
   * around it: no borders either. One that the other side has on the box itself is its border.
   */
  const facingGap = new Set<Node>();
  const takeTouching = () => {
    const isOff = (n: Node, host: Node, line: string, side: Side) =>
      !sameBorder(host.border, line) &&
      isDrawnAround({ line, n, off: 0 }, host, otherThan(side), true);
    const drawnOff = [inDesign, inBuild].flatMap((side) =>
      side.nodes.filter((n) => {
        const line = n.ring?.side === "outside" ? n.ring.line : undefined;
        // A hairline is the edge of a panel, which the other may have around its box too.
        const host = lineWidthOf(line) > HAIRLINE ? partnerOf(n) : undefined;
        return host && line && isOff(n, host, line, side);
      })
    );
    const setOffThere = [...setOffs].flatMap(([n, { isOnGap }]) => {
      const its = partnerOf(n);
      const isTouching =
        its?.ring?.side === "outside" &&
        !setOffs.has(its) &&
        !sameBorder(n.border, its.ring.line);
      return isTouching && (isOnGap || n.ring === undefined) ? [its] : [];
    });
    for (const n of [...drawnOff, ...setOffThere]) {
      unring(n);
      facingGap.add(n);
    }
  };
  settleBehind();
  if (isAroundRead) {
    takeTouching();
  }
  readRings();

  /**
   * Gives the row of `mine` the fill and the lines its cells draw together, and takes them from the
   * cells, where the row of `other` has them itself: both are then read on the row, once. A cell the
   * other side fills or lines itself keeps its own, to be held to that.
   */
  const giveToRow = (mine: DrawnRow, other: DrawnRow) => {
    const { side, stack } = mine;
    const row = stack.at(-1) as Node;
    const whole = other.stack.at(-1) as Node;
    const look = lookOf(stack);
    const isUnfilled =
      look.fill === undefined &&
      lookOf(other.stack).fill?.startsWith("#") === true;
    const bordered =
      look.border === undefined
        ? other.stack.find((n) => n.border !== undefined)
        : undefined;
    if (
      !(isUnfilled || bordered) ||
      [...stack, ...other.stack].some(isPicture)
    ) {
      return;
    }
    const cells = cellsOf(
      side.nodes,
      row,
      (n) => n.clipped !== true && !isPicture(n)
    );
    /**
     * What the other side draws in its row, each with where it is on this one: where its pair is,
     * or where it is in its row, for a cell that holds its words itself and is paired with them.
     */
    const drawnThere = [...within(whole.i, other.side.nodes)]
      .map((k) => other.side.nodes[k] as Node)
      .filter((n) => n !== whole && draws(n))
      .map((n) => ({
        at: [
          side.nodes[other.side.matched.get(n.i) ?? -1] ?? n,
          { ...boxOf(n), x: n.x - whole.x + row.x, y: n.y - whole.y + row.y },
        ],
        n,
      }));
    /** Whether the other side has something `isSuch` where `cell` is. */
    const isDrawnThere = (cell: Node, isSuch: (n: Node) => boolean) =>
      drawnThere.some(
        ({ at, n }) => isSuch(n) && at.some((box) => sameBox(box, cell))
      );
    /** Whether the cells, with corners of `radius`, leave the row the corners it is seen to have. */
    const isRoundAs = (radius: number) => {
      const own = lookOf(stack);
      const most = Math.min(row.width, row.height) / 2;
      const width = Number.parseFloat(own.border ?? "0");
      return (
        !stack.some(draws) ||
        stack.some((n) => n.rounds) ||
        Math.abs(Math.min(own.radius, most) - Math.min(radius, most)) <=
          width + NEAR
      );
    };
    // The corners of a row that draws nothing are those its cells are seen to have.
    const roundTo = (radius: number) =>
      stack.some(draws)
        ? {}
        : {
            corners: undefined,
            radius: stack.find((n) => n.rounds)?.radius ?? radius,
          };
    const giveFill = () => {
      const isSeenThrough = (n: Node) =>
        n.fill?.startsWith("#") === true && !isOpaque(n.fill);
      const fill = cells.fill((cell) =>
        isDrawnThere(cell, (n) => n.fill !== undefined && !isSeenThrough(n))
      );
      // One seen through over the row's fill is another colour than it alone.
      const isDrawnOver = fill?.cells.some((cell) =>
        isDrawnThere(cell, isSeenThrough)
      );
      if (fill && !isDrawnOver && isRoundAs(fill.radius)) {
        Object.assign(row, { fill: fill.look, ...roundTo(fill.radius) });
        for (const cell of fill.cells) {
          Object.assign(cell, { fill: undefined });
        }
      }
    };
    const giveLines = (wanted: readonly string[]) => {
      const sides = SIDES_AROUND.filter((at) => wanted[at]);
      const lines = sides.flatMap((at) => {
        const line = cells.line(at, (cell) =>
          isDrawnThere(cell, (n) => linesAround(n)[at] !== "")
        );
        return line ? [{ ...line, at }] : [];
      });
      const radius = Math.max(0, ...lines.map((line) => line.radius));
      if (lines.length < sides.length || !isRoundAs(radius)) {
        return;
      }
      const lookAt = (at: number) =>
        lines.find((line) => line.at === at)?.look ?? "";
      Object.assign(row, {
        ...roundTo(radius),
        ...borderedBy(SIDES_AROUND.map(lookAt)),
      });
      for (const line of lines) {
        for (const cell of line.cells) {
          Object.assign(cell, borderedBy(linesAround(cell).with(line.at, "")));
        }
      }
    };
    if (isUnfilled) {
      giveFill();
    }
    if (bordered) {
      giveLines(linesAround(bordered));
    }
  };
  /**
   * What the build has for the box `d`: its pair, or for a component's own box around several texts,
   * which may have none, the element there that holds the same ones.
   */
  const boxOfBuild = (d: Node): Node | undefined => {
    const b = B[pair.get(d.i) ?? -1];
    if (b || d.id !== undefined || (dTexts[d.i]?.size ?? 0) < 2) {
      return b;
    }
    const [nearest] = aroundTextsOf(d);
    return nearest && !taken.has(nearest.i) ? nearest : undefined;
  };
  /** Reads what cells draw together as their row's, on either side, the outermost row first. */
  const giveToRows = () => {
    for (const d of D) {
      const b = d.text === "" ? boxOfBuild(d) : undefined;
      if (b?.text === "") {
        const drawn = { side: inDesign, stack: stackOf(D, dTexts, d) };
        const built = { side: inBuild, stack: builtAt(b, drawn.stack) };
        giveToRow(drawn, built);
        giveToRow(built, drawn);
      }
    }
  };
  giveToRows();

  const [acrossD, acrossB] = [acrossOf(D), acrossOf(B)];
  /** What of `drawnUnder` may be seen at the middle of `n`, now that no box is read as another size. */
  const seenUnder = (nodes: readonly Node[], n: Node) =>
    (nodes === D ? acrossD : acrossB)(n).filter((o) => o.i < drawnFrom(n));
  /** The lines of a place (`drawnLinesOf`), without the whole page being read for each. */
  const linesAt = (drawn: Drawn) => drawnLinesOf(drawn, seenUnder);

  /** Pictures lost from what the build has, each with the difference saying so. */
  const lostPictures = new Map<number, Found>();
  /**
   * What the build lacks that holds no text, where something of it is seen. A layer that draws
   * itself, and one that only holds what is drawn when none of that is found either, for a build
   * may show the same without it. A part of a component, which is no layer, on the layer that
   * shows it, but on the page: a dialog's backdrop is drawn outside its instance. And the picture
   * of what the build has. Each is listed once, on the outermost, for all that is lost with it.
   */
  const reportLostBoxes = () => {
    const { lost, stoodFor } = findPictures();
    const listed = new Set<number>();
    const gone = new Set<number>();
    const report = (d: Node, what: string, design: string) => {
      const f: Found = { at: d.i, build: "", design, kind: "missing", what };
      found.push(f);
      return f;
    };
    /** Says on `layer` that its part `d` is missing: what it is, its size and its place there. */
    const reportIn = (d: Node, layer: Node) => {
      const { place, what } = describedIn(d, layer);
      return report(d, what, place);
    };
    /** Whether `d` is a fill that a photo laid on it hides, and the build hides behind that photo. */
    const isBuiltBehindPhoto = (d: Node) => {
      const isHidden = (n: Node | undefined) =>
        sameColour(n?.covered?.fill, d.fill);
      return (
        d.fill !== undefined &&
        d.border === undefined &&
        D.some((p) => {
          const photo = B[pair.get(p.i) ?? -1];
          return (
            photo !== undefined &&
            p.i > d.i &&
            showsPhoto(p) &&
            isCovering(p, d) &&
            [photo.i, ...ancestors(B, photo)].some(
              (i) => isHidden(B[i]) && isOfSize(photo, B[i] as Node, LINE)
            )
          );
        })
      );
    };
    const reportLayer = (d: Node) => {
      const seen = seenOf(d);
      const whole = seen.every((n) => !pair.has(n.i));
      if (seen.length === 0 || (whole && isBuiltBehindPhoto(d))) {
        return;
      }
      if (whole) {
        listed.add(d.i);
      }
      if (whole || isSeen(d)) {
        gone.add(d.i);
        report(d, "element", sizeOf(d));
      }
    };
    const reportPart = (d: Node) => {
      const layer = layerOf(d);
      if (!isPartOf(d, layer)) {
        return;
      }
      const isTold = ancestors(D, d).some((k) => isListed(D[k] as Node, gone));
      // What its row was given of it is compared there.
      if (isTold || !isSeen(d) || isDrawnOtherwise(d, stoodFor)) {
        return;
      }
      if (seenOf(d).every((n) => !pair.has(n.i))) {
        listed.add(d.i);
      }
      reportIn(d, D[layer] as Node);
    };
    const reportPicture = (d: Node) => {
      const layer = layerOf(d);
      if (layer === d.i) {
        lostPictures.set(d.i, report(d, "its picture", sizeOf(d)));
      } else if (isPartOf(d, layer)) {
        lostPictures.set(d.i, reportIn(d, D[layer] as Node));
      }
    };
    const parts = new Set(lostSeen);
    const boxes = new Set(textless);
    for (const d of D) {
      const isTold =
        pair.has(d.i) || ancestors(D, d).some((k) => listed.has(k));
      if (lost.has(d.i)) {
        reportPicture(d);
      } else if (!isTold && boxes.has(d)) {
        reportLayer(d);
      } else if (!isTold && parts.has(d)) {
        reportPart(d);
      }
    }
  };
  reportLostBoxes();

  // Texts the build shows that the design does not, in the design's box that holds them.
  const reportExtraTexts = () => {
    for (const b of B) {
      if (b.text === "" || taken.has(b.i)) {
        continue;
      }
      const holder = ancestors(B, b).find((k) => taken.has(k));
      found.push({
        at: holder === undefined ? -1 : (taken.get(holder) as number),
        build: b.text,
        buildAt: b.i,
        design: "",
        kind: "extra",
        text: b.text,
        what: "text",
      });
    }
  };
  reportExtraTexts();

  /** The build's elements whose looks were read together with those of one the design has. */
  const readTogether = new Set<number>();

  // What shows: a text's colour and face, and each stack's looks, once.
  const looked = new Map<number, Looks>();
  const sameFace = (what: string, mine: string, theirs: string) => {
    if (what === "colour") {
      return sameColour(mine, theirs);
    }
    if (what === "face") {
      return faceOf(mine) === faceOf(theirs);
    }
    if (what === "size") {
      return Math.abs(Number(mine) - Number(theirs)) <= 0.5;
    }
    return mine === theirs;
  };
  /** A text's colour and face. */
  const compareFaces = (d: Node, b: Node) => {
    if (d.text === BLANK) {
      return;
    }
    const faces: [string, string, string][] = [
      ["colour", d.color, b.color],
      ["size", String(d.fontSize), String(b.fontSize)],
      ["weight", String(d.fontWeight), String(b.fontWeight)],
      ["face", d.fontFamily, b.fontFamily],
    ];
    for (const [what, mine, theirs] of faces) {
      if (!sameFace(what, mine, theirs)) {
        found.push({
          at: d.i,
          build: theirs,
          buildAt: b.i,
          design: mine,
          kind: "look",
          text: d.text,
          what,
        });
      }
    }
  };
  /**
   * Whether the layer drawn at `at` is filled alike, `outer` being the outermost box the build
   * draws for it. A layer with no fill may be built with the colour already behind it, and a page
   * with none leaves its background to the application, which may paint its own.
   */
  const sameFill = (
    at: number,
    outer: Node,
    mine: string | undefined,
    theirs: string | undefined
  ) =>
    sameColour(mine, theirs) ||
    (mine === undefined &&
      (isFilledAs(theirs, colourAt(drawnUnder(B, outer), outer)) ||
        layers[D[at]?.id ?? ""]?.type === "page"));
  /** The corners the photo of `stack` is seen with, where all are known. */
  const seenCornersIn = (
    stack: readonly Node[],
    records: readonly RecordedElement[]
  ) => {
    const corners = records[stack.find(isPhoto)?.i ?? -1]?.seenCorners;
    return corners?.includes(null) === false ? corners : undefined;
  };
  /**
   * Whether the corners seen on `stack`, which draws a box, are those of its photo, and not of a line
   * around it or of the room a padding leaves.
   */
  const isPhotoSeenRound = (stack: readonly Node[]) => {
    const photo = stack.find(isPhoto);
    const corners = seenCornersIn(stack, inSight.design);
    return (
      photo !== undefined &&
      corners !== undefined &&
      boxLookOf(stack).border === undefined &&
      corners.every(
        (seen, at) => radiusAt(photo, at) - pxOf(seen ?? 0, photo) <= 0.5
      )
    );
  };
  /**
   * How round `around` cuts the corner `at` of `n`, which may be larger than it: 0 where the corner
   * is clear of its own, undefined where it only cuts into it.
   */
  const cutAt = (around: Node, n: Node, at: number) => {
    const radius = Math.max(0, radiusAt(around, at) - lineInside(around));
    const [top = 0, right = 0, bottom = 0, left = 0] = roomIn(
      placeInside(around),
      n
    );
    const across = at === 0 || at === 3 ? left : right;
    const down = at < 2 ? top : bottom;
    if (Math.max(across, down) <= NEAR) {
      return radius;
    }
    const isClear =
      Math.max(across, down) >= radius ||
      Math.hypot(radius - across, radius - down) <= radius;
    return isClear ? 0 : undefined;
  };
  /**
   * How round what `stack` draws around its `photo` is at each corner: by itself, by the photo or by
   * what cuts it. Undefined where that is not known.
   */
  const cornersCut = (
    { nodes }: Side,
    records: readonly RecordedElement[],
    stack: readonly Node[],
    photo: Node | undefined
  ) => {
    const around = photo ? ancestors(nodes, photo) : [];
    const cutting = photo
      ? holdingOf(
          photo,
          around.map((k) => nodes[k] as Node),
          records
        ).filter((n) => n.rounds)
      : [];
    const isShaped = photo && records[photo.i]?.shaped;
    const roundest = pxOf(999, stack.at(-1) as Node) - 0.5;
    return [0, 1, 2, 3].map((at) => {
      const cuts = photo ? cutting.map((n) => cutAt(n, photo, at)) : [];
      const own = stack
        .filter((n) => n === photo || draws(n))
        .map((n) => radiusAt(n, at));
      const radius = Math.max(0, ...own, ...cuts.map((cut) => cut ?? 0));
      const seen = radius > 0 && radius >= roundest ? 999 : radius;
      return isShaped || cuts.includes(undefined) ? undefined : seen;
    });
  };
  /**
   * The boxes two stacks draw behind their pictures. With none drawn a photo has corners too, those
   * it is cut to: they are compared by themselves where they are known as they are seen, and here
   * where they are not, by the corner that is furthest off.
   */
  const heldBoxes = (
    stack: readonly Node[],
    built: readonly Node[]
  ): HeldLooks => {
    const mine = boxLookOf(stack);
    const theirs = boxLookOf(built);
    if (draws(mine) && draws(theirs)) {
      return { corners: true, mine, theirs };
    }
    /** The photo of a stack, or the one it holds that is as large or larger. */
    const photoIn = (nodes: readonly Node[], seenOn: typeof seenOf) => {
      const inner = nodes.at(-1) as Node;
      return (
        nodes.find(isPhoto) ??
        seenOn(inner).find((n) => isPhoto(n) && isCovering(n, inner))
      );
    };
    const photo = photoIn(stack, seenOf);
    const builtPhoto = photoIn(built, seenInBuild);
    const isBoxHidden =
      builtPhoto !== undefined &&
      stack.some((n) => n.covered?.fill !== undefined);
    const isElsewhere =
      isPhotoSeenRound(stack) && seenCornersIn(built, inSight.build);
    const theirCorners = cornersCut(inBuild, inSight.build, built, builtPhoto);
    const [furthest] = cornersCut(inDesign, inSight.design, stack, photo)
      .map((radius, at) => {
        const other = theirCorners[at] ?? radius ?? 0;
        return { other, radius: radius ?? other };
      })
      .sort(
        (x, y) => Math.abs(y.radius - y.other) - Math.abs(x.radius - x.other)
      );
    return {
      corners: (draws(mine) || isBoxHidden) && !isElsewhere,
      mine: { ...mine, radius: furthest?.radius ?? 0 },
      theirs: { ...theirs, radius: furthest?.other ?? 0 },
    };
  };
  /**
   * What two stacks show, to be held one to the other. An icon's colour is the one it is seen in,
   * whether a mask cuts it out of a fill or a drawing is painted in it, and is held to the other
   * icon's; what lies behind the one is then held to what lies behind the other. Where either side
   * has no picture there, a mask's fill is held to the other's as a box's is.
   */
  const heldLooks = (
    stack: readonly Node[],
    built: readonly Node[]
  ): HeldLooks => {
    const mine = lookOf(stack);
    const theirs = lookOf(built);
    const drawn = stack.filter(isPicture);
    const builtDrawn = built.some(isPicture)
      ? built.filter(isPicture)
      : seenInBuild(built.at(-1) as Node).filter(isPicture);
    const holds =
      drawn.length > 0 || seenOf(stack.at(-1) as Node).some(isPicture);
    if (!holds || builtDrawn.length === 0) {
      return { corners: draws(mine), mine, theirs };
    }
    const boxes = heldBoxes(stack, built);
    const design = inkOf(drawn);
    const build = inkOf(builtDrawn);
    if (design === undefined || build === undefined) {
      return boxes;
    }
    // Two masks each cut a fill, whose corners are seen too.
    if ([...drawn, ...builtDrawn].every((n) => n.cutOut)) {
      return {
        corners: true,
        ink: { build, design, what: "fill" },
        mine: { ...boxes.mine, radius: mine.radius },
        theirs: { ...boxes.theirs, radius: theirs.radius },
      };
    }
    // A drawing has a colour and no fill: that word would be for a square behind it.
    return design === "gradient" || build === "gradient"
      ? boxes
      : { ...boxes, ink: { build, design, what: "colour" } };
  };
  /** How a line names the part `d` of a component, and what it is listed with. */
  const partOf = (d: Node, b: Node) => {
    const { place, what } = describedIn(d, D[layerOf(d)] as Node);
    return { at: d.i, buildAt: b.i, part: `${what}, ${place}` };
  };
  /** Whether one of the two is seen nowhere: what is around it clips it away. */
  const isCutAway = (d: Node, b: Node) =>
    d.clipped === true || b.clipped === true;
  /**
   * How a line names the words `on` where a component draws them in a box of their own, which are
   * one part of several, and whether they are such a part that is cut away.
   */
  const boxedWordsOf = (on: Node, b: Node, stack: readonly Node[]) => {
    const isPart =
      on.text !== "" &&
      on.id === undefined &&
      stack.length > 0 &&
      isPartOf(on, layerOf(on));
    return {
      isUnseen: isPart && isCutAway(on, b),
      part: isPart ? partOf(on, b) : undefined,
    };
  };
  /**
   * The layer a look of `stack` is told on: that of the design's element `m` that draws it, or of
   * the one the build's `t` stands for, where the build has it; else `at`.
   */
  const drawerIn = (
    stack: readonly Node[],
    at: number,
    [m, t]: readonly (Node | undefined)[]
  ) => {
    const n = m ?? D[taken.get(t?.i ?? -1) ?? -1];
    if (!(n && stack.includes(n))) {
      return at;
    }
    const by = n.text === "" ? layerOf(n) : n.i;
    return pair.has(by) && stack.includes(D[by] as Node) ? by : at;
  };
  /** What of `nodes` draws the fill seen, the innermost. */
  const filledIn = (nodes: readonly Node[]) =>
    nodes.findLast((n) => n.fill !== undefined);
  /** What of `nodes` draws the roundest corners, the outermost. */
  const roundedIn = (nodes: readonly Node[]) =>
    nodes
      .filter(draws)
      .reduce<Node | undefined>(
        (most, n) => (most && most.radius >= n.radius ? most : n),
        undefined
      );
  let sidesDrawn: { readonly build: Edges; readonly design: Edges } | undefined;
  /** What each side draws along the edges of its boxes, read once a border differs on a side. */
  const drawnEdges = () => {
    sidesDrawn ??= {
      build: edgesOf(compared.build),
      design: edgesOf(compared.design),
    };
    return sidesDrawn;
  };
  /**
   * Whether what is around `n` cuts away its line on the side `at`: the line lies just outside a box
   * that `n` is in, by its own width, which is how a line is hidden. Which boxes cut is not recorded
   * but for the round ones (`rounds`), so in another only a thin line is taken for hidden, or one of
   * a border that `n` has on a side within that box as well: a wider one on its own hangs beside its
   * column, as an accent does, and so does one that is placed. A box further out is seen there.
   */
  const isSideCut = (nodes: readonly Node[], n: Node, at: SideAround) => {
    const lines = linesInside(n);
    const width = lines[at] ?? 0;
    const box = boundsOf(n);
    const own = linesAround(n);
    const isJustOut = (around: Node, side: SideAround) => {
      const out = outFrom(boundsOf(around), side, sideOf(box, side));
      const wide = lines[side] ?? 0;
      return out >= Math.max(wide, 0.5) - 0.25 && out <= wide + ROUNDED;
    };
    const records = nodes === D ? compared.design : compared.build;
    const isOffFlow = records[drawnFrom(n)]?.placed === true;
    return ancestors(nodes, n).some((k) => {
      const around = nodes[k] as Node;
      return (
        isOver(n, around) &&
        isJustOut(around, at) &&
        (around.rounds === true ||
          (!isOffFlow &&
            (width <= HAIRLINE ||
              SIDES_AROUND.some(
                (side) =>
                  own[side] &&
                  isSameLine(own[side] ?? "", own[at] ?? "") &&
                  !isJustOut(around, side)
              ))))
      );
    });
  };
  /** The lines of `drawn` that are seen: none in the colour beside it or behind its box, or cut away. */
  const seenSidesOf = (nodes: readonly Node[], drawn?: DrawnLine) => {
    if (!drawn) {
      return ["", "", "", ""];
    }
    const { beside, n } = drawn;
    const behind = colourAt(seenUnder(nodes, n), n);
    return linesAround(n).map((line, k) => {
      const seen = seenOver(lineColourOf(line), beside ?? "");
      return line === "" ||
        sameColour(seen, beside) ||
        sameColour(seen, behind) ||
        isSideCut(nodes, n, k as SideAround)
        ? ""
        : line;
    });
  };
  /**
   * The sides on which two boxes are apart: a side that is not seen is none, and one whose line the
   * other page draws there in another way is alike. What only may draw it there counts where the
   * page that has the line has nothing like it. A shadow draws a line on a side or two, or on the
   * sides a border leaves. Where the widest lines of the two are alike (`isWidestAlike`), so counts
   * what is drawn over the whole box and does not say its colour. A side is alike too where one page
   * has both lines, one over the other: either of them there, and elsewhere the one drawn last.
   */
  const sidesApart = (
    lines: readonly (readonly string[])[],
    [d, b]: readonly [Node, Node],
    isWidestAlike: boolean
  ) => {
    const { build, design } = drawnEdges();
    const apartOf = (sides: readonly SideAround[], withShadows: boolean) =>
      sides.filter((at) => {
        const [mine = "", theirs = ""] = lines.map((of) => of[at] ?? "");
        if (isSameLine(mine, theirs)) {
          return false;
        }
        /** The line `line` of `of`, in the colour it has as faded as `of` is. */
        const drawnBy = (of: Node, line: string, drawn: Edges) => ({
          by: of.i,
          colour: fadedTo(lineColourOf(line), of.opacity) ?? "",
          drawn,
          line,
          n: boundsOf(of),
        });
        const own = drawnBy(d, mine, design);
        const other = drawnBy(b, theirs, build);
        /** Whether the line of `one` is drawn on the page of `two` as well, as wide. */
        const isDrawnBy = (one: typeof own, two: typeof own) => {
          const width = lineWidthOf(one.line);
          const { colour } = one;
          const [here, there] = [one, two].map(({ drawn, n }) =>
            drawn.widthAt(n, at, colour)
          ) as [number, number];
          const [isHere, isThere] = [one, two].map(({ drawn, n }) =>
            drawn.mayBeAt(n, at, colour, {
              withPlaces: isWidestAlike,
              withShadows,
            })
          );
          return (
            width === 0 ||
            there >= Math.max(width, here) - 0.5 ||
            (isThere && !isHere)
          );
        };
        const isMineDrawn = isDrawnBy(own, other);
        const isTheirsDrawn = isDrawnBy(other, own);
        /** Whether the line of `one` is on the other page where that one's own `two` is. */
        const liesOver = (one: typeof own, two: typeof own) =>
          two.drawn.isAcross(two.n, at, {
            colour: one.colour,
            width: lineWidthOf(two.line),
            ...(!isWidestAlike && { after: two.by }),
          });
        const isOneOver =
          mine !== "" &&
          theirs !== "" &&
          !sameColour(lineColourOf(mine), lineColourOf(theirs)) &&
          ((isMineDrawn && liesOver(own, other)) ||
            (isTheirsDrawn && liesOver(other, own)));
        return !((isMineDrawn && isTheirsDrawn) || isOneOver);
      });
    const differing = apartOf(SIDES_AROUND, false);
    const isShadowed =
      differing.length <= 2 || lines.every((of) => of.some(Boolean));
    return isShadowed ? apartOf(differing, true) : differing;
  };
  /**
   * Whether the border `line` all around a box is nowhere on the other side, where what is drawn in
   * its place is the line of the box right around it, which is another there: that is told of too.
   */
  const isLostInLine = (line?: DrawnLine, other?: DrawnLine) => {
    if (!line || other || !linesAround(line.n).every(Boolean)) {
      return false;
    }
    const { n } = line;
    const nodes = D[n.i] === n ? D : B;
    const around =
      nodes[ancestors(nodes, n).find((k) => nodes[k]?.border) ?? -1];
    const partner = around && partnerOf(around);
    if (!(around && partner && isOfSize(around, n, 2 * AT_PLACE))) {
      return false;
    }
    const both =
      nodes === D ? ([around, partner] as const) : ([partner, around] as const);
    return (
      sidesApart(
        both.map((of) => linesAround(of)),
        both,
        sameBorder(both[0].border, both[1].border)
      ).length > 0
    );
  };
  /** Whether the lines of two boxes are as wide on each side, or are seen to be others there. */
  const isWidthTold = (d: Node, b: Node) => {
    const [mine = [], theirs = []] = [d, b].map(linesInside);
    const isAsWide = (at: SideAround) =>
      Math.abs((mine[at] ?? 0) - (theirs[at] ?? 0)) <= 0.5;
    if (SIDES_AROUND.every(isAsWide)) {
      return true;
    }
    const [m = [], t = []] = [
      { n: d, side: inDesign },
      { n: b, side: inBuild },
    ].map(({ n, side }) =>
      seenSidesOf(side.nodes, linesAt({ side, stack: [n] })[0])
    );
    return SIDES_AROUND.every(
      (at) => isAsWide(at) || !isSameLine(m[at] ?? "", t[at] ?? "")
    );
  };
  /** Whether the lines of a box are its place's in a grid, and not its own. */
  const isLinedAnew = (line?: DrawnLine) =>
    line !== undefined && linedAnew.has(line.n);
  /** Whether two borders are one on each side, or both none. */
  const isSameOnEach = (m?: DrawnLine, t?: DrawnLine) => {
    if (!(m && t)) {
      return m === t;
    }
    const theirs = linesAround(t.n);
    return linesAround(m.n).every((line, at) =>
      isSameLine(line, theirs[at] ?? "")
    );
  };
  /**
   * How much more room the build's line takes in its box than the design's, on each side: a ring
   * outside a box takes none.
   */
  const takesOf = (m?: DrawnLine, t?: DrawnLine) => {
    const [mine, theirs] = [m, t].map((line) =>
      line ? linesInside(line.n) : []
    );
    return SIDES_AROUND.map((at) => (theirs?.[at] ?? 0) - (mine?.[at] ?? 0));
  };
  /** What a line says of two borders as they are, whichever sides they are on. */
  const wholeBorders = (m?: DrawnLine, t?: DrawnLine) => ({
    build: t?.border ?? "none",
    design: m?.border ?? "none",
    takes: takesOf(m, t),
  });
  /**
   * What a line says of two borders side by side (`toldBySide`), or nothing where they are alike. A
   * border around a whole box that the other page's box has nowhere is told of as it is, whoever
   * draws a side of it there.
   */
  const bordersApart = (
    [m, t]: readonly [DrawnLine | undefined, DrawnLine | undefined],
    [d, b]: readonly [Node, Node]
  ) => {
    if (isLinedAnew(m) || isLinedAnew(t)) {
      return sameBorder(m?.border, t?.border)
        ? undefined
        : { ...wholeBorders(m, t), takes: [] };
    }
    if (isSameOnEach(m, t)) {
      return;
    }
    const lines = [seenSidesOf(D, m), seenSidesOf(B, t)] as const;
    const sides = sidesApart(
      lines,
      [m?.n ?? d, t?.n ?? b],
      sameBorder(m?.border, t?.border)
    );
    if (sides.length === 0) {
      return isLostInLine(m, t) || isLostInLine(t, m)
        ? wholeBorders(m, t)
        : undefined;
    }
    return {
      ...toldBySide(lines, sides),
      takes: takesOf(m, t).map((by, at) =>
        sides.includes(at as SideAround) ? by : 0
      ),
    };
  };
  /**
   * The lines that differ between a stack of the design's and one of the build's, as a line tells
   * them: the outermost of each, or, where one side draws several, all of them as they line up. Two
   * borders are held one to the other side by side. Where the two show the same colours as wide,
   * whatever boxes draw them, only those that line up as one differ, by a side of theirs. A field's
   * own is compared apart.
   */
  const linesApart = (
    stack: readonly Node[],
    built: readonly Node[],
    ofField: boolean
  ) => {
    const mine = linesAt({ side: inDesign, stack });
    const theirs = linesAt({ side: inBuild, stack: built });
    const isOne = ofField || Math.max(mine.length, theirs.length) < 2;
    const [m, t] = [mine, theirs].map((lines) =>
      lines.filter((line) => !isUnseenLine(line))
    ) as [DrawnLine[], DrawnLine[]];
    const isAlike = !isOne && isDrawnAlike(m, t);
    const beside = isOne ? [[mine[0], theirs[0]] as const] : lineUp(m, t);
    /** How wide the line seen at a border is, with a ring beside it in its colour. */
    const widthWith = (line: DrawnLine, records: readonly ReadElement[]) => {
      const halo = records[drawnFrom(line.n)]?.halo;
      const isLonger =
        halo?.unsure !== true &&
        sameColour(lineColourOf(halo?.line), lineColourOf(line.border));
      return (
        lineWidthOf(line.border) + (isLonger ? lineWidthOf(halo?.line) : 0)
      );
    };
    /**
     * Whether one side draws as one border what is a border and a ring in its colour on the other, all
     * around both. Not where the borders are more than a pixel apart, which moves what the box holds.
     */
    const isOneWithRing = (a?: DrawnLine, b?: DrawnLine) => {
      const off = Math.abs(lineWidthOf(a?.border) - lineWidthOf(b?.border));
      return (
        a !== undefined &&
        b !== undefined &&
        off > 0.5 &&
        off <= 1 &&
        sameColour(a.line, b.line) &&
        [a, b].every(({ n }) => linesAround(n).every(Boolean)) &&
        Math.abs(
          widthWith(a, compared.design) - widthWith(b, compared.build)
        ) <= 0.5
      );
    };
    /** Whether one of several lines goes all around, and the other side has fewer of them. */
    const isOneFewer = (line?: DrawnLine, other?: DrawnLine) =>
      !(isOne || other) && linesAround((line as DrawnLine).n).every(Boolean);
    const toldOf = (a?: DrawnLine, b?: DrawnLine) => {
      if (
        (isAlike && !sameBorder(a?.border, b?.border)) ||
        isOneWithRing(a, b)
      ) {
        return;
      }
      return !isAlike && (isOneFewer(a, b) || isOneFewer(b, a))
        ? wholeBorders(a, b)
        : bordersApart([a, b], [stack[0] as Node, built[0] as Node]);
    };
    return beside.flatMap(([a, b]) => {
      const told = toldOf(a, b);
      return told ? [{ ...told, drawn: [a?.n, b?.n] as const }] : [];
    });
  };
  const readAsOne = (built: readonly Node[]) => {
    for (const n of built) {
      readTogether.add(n.i);
    }
  };
  const keepLooks = (stack: readonly Node[], looks: Looks) => {
    for (const n of stack) {
      looked.set(n.i, looks);
    }
  };
  /**
   * Tells what differs between a stack and the build's for it: on the layer of `stack` that draws
   * it, else on `at`, as the part of a component it is there.
   */
  const tellerOf =
    (
      stack: readonly Node[],
      at: number,
      b: Node,
      part?: ReturnType<typeof partOf>
    ) =>
    (
      what: string,
      design = "none",
      build = "none",
      drawn: readonly (Node | undefined)[] = [],
      takes?: readonly number[]
    ): Found => {
      const by = drawerIn(stack, at, drawn);
      const f: Found = {
        at: by,
        buildAt: b.i,
        ...(by === at ? part : undefined),
        build,
        design,
        kind: "look",
        ...(takes && { takes }),
        what,
      };
      found.push(f);
      return f;
    };
  const compareFill = (
    differs: ReturnType<typeof tellerOf>,
    at: number,
    stack: readonly Node[],
    built: readonly Node[],
    { mine, theirs }: Looks
  ) => {
    if (!sameFill(at, built[0] as Node, mine.fill, theirs.fill)) {
      differs("fill", mine.fill, theirs.fill, [stack, built].map(filledIn));
    }
  };
  /**
   * Whether the corners of a photo's frame differ by its line alone, which is told by itself: they
   * are as round inside it, or the build has no line there to be round.
   */
  const isRoundInside = ({ mine, theirs }: Looks) => {
    const [a, b] = [mine, theirs].map(
      ({ border, radius }) => radius - lineWidthOf(border)
    ) as [number, number];
    return theirs.border === undefined || Math.abs(a - b) <= 0.5;
  };
  /** The lines of a stack against the build's and, where it draws a box, its `corners`. */
  const compareEdges = (
    differs: ReturnType<typeof tellerOf>,
    stack: readonly Node[],
    built: readonly Node[],
    looks: Looks,
    corners: boolean,
    ofField = false
  ) => {
    for (const line of linesApart(stack, built, ofField)) {
      const { build, design, drawn, takes } = line;
      looks.border = differs("border", design, build, drawn, takes);
    }
    const [mine, theirs] = [looks.mine.radius, looks.theirs.radius];
    if (
      corners &&
      Math.abs(mine - theirs) > 0.5 &&
      !(stack.some((n) => framing.has(n.i)) && isRoundInside(looks))
    ) {
      const drawn = [stack, built].map(roundedIn);
      differs("radius", round(mine), round(theirs), drawn);
    }
  };
  /**
   * What the boxes of `whole` that no stack compared before had draw, against those of the build's
   * that none had: of boxes that fill one another, each a line smaller than the one around it, the
   * outermost is at the place of the next and not at that of the innermost. A fill that another
   * covers is not compared, nor the corners of a box that is not drawn.
   */
  const compareLeft = (
    on: Node,
    b: Node,
    whole: readonly Node[],
    built: readonly Node[]
  ) => {
    const stack = whole.filter((n) => !looked.has(n.i));
    if (stack.length === 0 || built.length === 0) {
      return;
    }
    const at = layerOf(on);
    const looks: Looks = {
      built,
      mine: lookOf(stack),
      stack,
      theirs: lookOf(built),
    };
    keepLooks(stack, looks);
    const differs = tellerOf(stack, at, b);
    if (filledIn(whole) === filledIn(stack)) {
      compareFill(differs, at, stack, built, looks);
    }
    const corners = draws(looks.mine) && draws(looks.theirs);
    compareEdges(differs, stack, built, looks, corners);
  };
  /** The looks of a stack of the design's against the build's, once, each on what draws it. */
  const compareStack = (
    on: Node,
    b: Node,
    // A photo's frame that the build lacks is told as missing, not by its line too.
    stack = drawnFor(on, b).filter(
      (n) => n === on || pair.has(n.i) || !framing.has(n.i)
    ),
    built = builtAt(b, stack),
    ofField = false
  ) => {
    const unread = built.filter((n) => !readTogether.has(n.i));
    readAsOne(built);
    if (stack.some((n) => looked.has(n.i))) {
      if (!ofField) {
        compareLeft(on, b, stack, unread);
      }
      return;
    }
    const { corners, ink, mine, theirs } = heldLooks(stack, built);
    const at = on.text === "" ? layerOf(on) : on.i;
    const { isUnseen, part } = boxedWordsOf(on, b, stack);
    const looks: Looks = { built, mine, stack, theirs };
    keepLooks(stack, looks);
    if (isUnseen) {
      return;
    }
    // A field and its box are one: what either draws is told on the box.
    const differs = tellerOf(ofField ? [] : stack, at, b, part);
    compareFill(differs, at, stack, built, looks);
    if (ink && !sameColour(ink.design, ink.build)) {
      differs(ink.what, ink.design, ink.build);
    }
    compareEdges(differs, stack, built, looks, corners, ofField);
  };
  /**
   * All that is drawn at the place of a field's box, outermost first: a wrapper there shows
   * through the field whether or not it holds a text laid over it too.
   */
  const boxStackOf = (stack: readonly Node[], around: readonly Node[]) => {
    const outer = stack[0] as Node;
    return [...upTo(around, (n) => !sameBox(n, outer))].reverse().concat(stack);
  };
  /**
   * The looks of a field's box and the field in it against the build's, on the box: `box` in the
   * design and `edge` in the build, whose field `b` is seen in it.
   */
  const compareJoined = (d: Node, box: Node, edge: Node, b: Node) => {
    // The field's own look is the box's when it is at its place: a stack starts from the text.
    const mine = stackOf(D, dTexts, sameBox(d, box) ? d : box);
    const seen = stackOf(B, bTexts, edge);
    const theirs = seen.includes(b) ? seen : [...seen, b];
    const stack = boxStackOf(
      mine,
      upTo(
        wrappersOf(D, mine[0] as Node),
        (n) => layered(n) && !fieldBoxes.has(n.i)
      )
    );
    const built = boxStackOf(
      theirs,
      // What stands for another layer of the design's is compared there.
      upTo(wrappersOf(B, theirs[0] as Node), (n) => taken.has(n.i))
    );
    compareStack(box, edge, stack, built, true);
    // A border inside the box's own is seen beside it: the field's, where the two are one.
    const [outer, inner] = stack.flatMap((n) => n.border ?? []);
    const [bOuter, bInner] = built.flatMap((n) => n.border ?? []);
    const moved = sameBorder(outer, bInner) || sameBorder(inner, bOuter);
    const same = sameBorder(outer, bOuter);
    if ((same || !moved) && !sameBorder(inner, bInner)) {
      found.push({
        at: layerOf(d),
        build: bInner ?? "none",
        buildAt: b.i,
        design: inner ?? "none",
        kind: "look",
        what: "border",
      });
    }
  };
  const compareLooks = () => {
    for (const [di, bi] of pair) {
      const d = D[di] as Node;
      const b = B[bi] as Node;
      if (d.text !== "") {
        compareFaces(d, b);
      }
      // A text drawn with its box has its box's looks compared on the box, unless it fills that box
      // and is drawn too: the two are then read together, and each told of its own.
      const isDrawnOn =
        draws(d) &&
        stackOf(D, dTexts, d).some((n) => n !== d && pair.get(n.i) === bi);
      const stacked =
        d.text === "" ? d.id !== undefined : isDrawnOn || !drawnWithBox.has(di);
      const one = joined.get(di);
      const held =
        inJoined.has(di) ||
        inRims.has(di) ||
        labels.has(di) ||
        joined.has(fieldBoxes.get(di) ?? -1);
      if (one) {
        compareJoined(d, one.box, one.edge, b);
      } else if (stacked && !held) {
        compareStack(d, b);
      }
    }
  };
  compareLooks();
  /** Puts a fill that only the other `side` of the layer `at` has under its picture, `cause`. */
  const linkFill = (at: number, side: "build" | "design", cause: Found) => {
    for (const f of found) {
      if (f.at === at && f.what === "fill" && f[side] === "none") {
        f.cause = cause;
      }
    }
  };
  /** A fill the build has in the place of a picture it lost is the same mistake. */
  const linkFills = () => {
    for (const [at, picture] of lostPictures) {
      const layer = layerOf(D[at] as Node);
      if (sameBox(D[at] as Node, D[layer] as Node)) {
        linkFill(layer, "design", picture);
      }
    }
  };
  linkFills();

  /** The design's pictures that are a layer, or as large as the one they are in. */
  const layerPictures = D.filter(
    (n) => isPicture(n) && n.glyph && sameBox(n, D[layerOf(n)] as Node)
  );
  /** The ones of them under each element. */
  const layerPicturesIn = new Map<number, Node[]>();
  for (const n of layerPictures) {
    for (const k of ancestors(D, n)) {
      const held = layerPicturesIn.get(k) ?? [];
      held.push(n);
      layerPicturesIn.set(k, held);
    }
  }
  /** The one picture the build shows for the picture `n` of the design. */
  const pictureFor = (n: Node) => {
    const b = B[pair.get(n.i) ?? -1];
    const [one, ...others] = b ? picturesIn(b, inBuild) : [];
    return others.length === 0 ? one : undefined;
  };
  /**
   * The other picture of the design that the build shows for `n`, `b`: the one nearest around `n`.
   * Undefined where there are two of either there, for which is which is never guessed.
   */
  const otherShownFor = (n: Node, b: Node) => {
    for (const k of ancestors(D, n)) {
      const beside = (layerPicturesIn.get(k) ?? []).filter((e) => e !== n);
      const [one, ...more] = beside.filter((e) =>
        isSamePicture(b.glyph, e.glyph)
      );
      if (one) {
        const isAlone = !beside.some((e) => isSamePicture(n.glyph, e.glyph));
        return isAlone && more.length === 0 ? one : undefined;
      }
    }
  };
  /** The same for each picture the build shows another for, worked out once: a round is walked often. */
  const shownFor = new Map(
    layerPictures.flatMap((n) => {
      const b = pictureFor(n);
      const other =
        b && isOtherPicture(b.glyph, n.glyph) ? otherShownFor(n, b) : undefined;
      return other ? [[n, other] as const] : [];
    })
  );
  /** How many pictures of the build show each file. */
  const timesShown = new Map<string | undefined, number>();
  for (const { glyph } of B.filter(isPicture)) {
    timesShown.set(glyph?.file, (timesShown.get(glyph?.file) ?? 0) + 1);
  }
  /**
   * Whose picture the build shows in the place of that of `n`, where it surely is not its own, and
   * the other is there too, with its own or likewise with another's. Where their files' names are
   * all that tells the two apart, one photo may be in both: only those that changed places, all
   * round, each there once, are told of, and none that has the alt text the design gives it alone.
   */
  const shownInsteadOf = (n: Node): Node | undefined => {
    const seen = new Set<Node>();
    let at: Node | undefined = n;
    let first: Node | undefined;
    while (at && !seen.has(at)) {
      seen.add(at);
      const b = pictureFor(at);
      if (first && b && isSamePicture(b.glyph, at.glyph)) {
        break;
      }
      at = shownFor.get(at);
      first ??= at;
    }
    const b = pictureFor(n);
    const isByName = isToldByName(b?.glyph, n.glyph);
    const isNamedAlike =
      b?.alt === n.alt && D.filter((e) => e.alt === n.alt).length === 1;
    const isTwice = [...seen].some(
      (e) => (timesShown.get(pictureFor(e)?.glyph?.file) ?? 0) > 1
    );
    return at && !(isByName && (at !== n || isNamedAlike || isTwice))
      ? first
      : undefined;
  };
  /** Lists each layer that shows another's picture. */
  const comparePictures = () => {
    for (const n of layerPictures) {
      const other = shownInsteadOf(n);
      const id = other && D[layerOf(other)]?.id;
      if (id !== undefined) {
        found.push({
          at: layerOf(n),
          build: `that of ${layerText({ id, name: layers[id]?.name ?? id })}`,
          design: "its own",
          kind: "look",
          what: "picture",
        });
      }
    }
  };
  comparePictures();

  /** Whether the middles of two boxes are no further apart than `far`, either way. */
  const isAtMiddle = (a: CheckBox, b: CheckBox, far: number) =>
    Math.abs(a.x + a.width / 2 - b.x - b.width / 2) <= far &&
    Math.abs(a.y + a.height / 2 - b.y - b.height / 2) <= far;
  /** Whether `o` is at the middle of `n` and as large, or as much larger or smaller as a rim is. */
  const isRimOf = (o: CheckBox, n: CheckBox) =>
    isAtMiddle(o, n, NEAR) && isOfSize(o, n, 2 * LINE);
  /** A part a component draws, which no layer says, with what the build has for it. */
  interface PartPair {
    readonly b: Node;
    /** What the build draws it with, outermost first. */
    readonly built: Node[];
    readonly d: Node;
    /** What the design draws it with, outermost first. */
    readonly stack: Node[];
  }
  /**
   * What `side` draws a part `n` with, outermost first: each element that is as large at its
   * place, wherever it is in the page.
   */
  const drawnAs = (side: Side, n: Node) =>
    side.nodes.filter(
      (o) =>
        o === n ||
        (o.text === "" &&
          o.clipped !== true &&
          isAtMiddle(o, n, NEAR) &&
          isOfSize(o, n, NEAR))
    );
  /** Whether the build has the part `d` as `b` where the design's is, from any end of its box. */
  const isAtOwnPlace = (d: Node, b: CheckBox) => {
    const larger = Math.max(
      Math.abs(d.width - b.width),
      Math.abs(d.height - b.height)
    );
    return drawnByBuild
      .placesOf(d)
      .some((place) => isAtMiddle(place, b, AT_PLACE + larger / 2));
  };
  /** Whether something drawn after `n` that is none of `group` hides it. */
  const isHidden = (nodes: readonly Node[], n: Node, group: readonly Node[]) =>
    nodes.some(
      (o) =>
        drawnFrom(o) > drawnFrom(n) && !group.includes(o) && isCovering(o, n)
    );
  /** What is seen over `n` that is none of `group`: the mark in a checkbox, a switch's thumb. */
  const heldOver = (nodes: readonly Node[], n: Node, group: readonly Node[]) =>
    nodes.filter(
      (o) =>
        drawnFrom(o) > drawnFrom(n) &&
        !group.includes(o) &&
        (isSeen(o) || o.text !== "") &&
        isOver(o, n) &&
        o.width <= n.width + NEAR &&
        o.height <= n.height + NEAR
    );
  /**
   * Whether the two may show one control in two states, checked and not, whose looks are then no
   * mistake: what the design has over the part is lost or elsewhere, or the build has more there.
   */
  const isOtherState = ({ b, built, d, stack }: PartPair) => {
    const held = heldOver(D, d, stack);
    const isLost = (n: Node) =>
      found.some((f) => f.kind === "missing" && f.at === n.i);
    // The build may have it as an element, or drawn by the styles of the part.
    const isElsewhere = (n: Node) => {
      const mine = B[pair.get(n.i) ?? -1];
      const places = mine ? [mine] : built.flatMap((o) => o.unread ?? []);
      return (
        places.length > 0 && !places.some((place) => isAtOwnPlace(n, place))
      );
    };
    if (held.some((n) => isLost(n) || isElsewhere(n))) {
      return true;
    }
    const isUnread =
      built.some((n) => n.unread) && !stack.some((n) => n.unread);
    const isMore = heldOver(B, b, built).some((n) => !taken.has(n.i));
    return (isMore || isUnread) && held.every((n) => pair.has(n.i));
  };
  /**
   * What is seen of `colour`, which `n` draws, over the colour `beneath`: that, where it has none.
   * What is faded as one with what is around it lets through what is behind them all. Undefined
   * where a photo is seen through it.
   */
  const seenFrom = (
    nodes: readonly Node[],
    n: Node,
    colour?: string,
    beneath?: string
  ) => {
    if (colour === undefined) {
      return beneath;
    }
    const faded = ancestors(nodes, n)
      .map((k) => nodes[k] as Node)
      .findLast((o) => o.opacity !== undefined);
    const behind = faded ? colourAt(drawnUnder(nodes, faded), faded) : beneath;
    const drawn = fadedTo(colour, n.opacity);
    if (behind !== undefined) {
      return seenOver(drawn, behind);
    }
    return isOpaque(drawn) ? drawn : undefined;
  };
  /** What a part shows, drawn with `stack` over what is behind it. */
  const shownBy = (nodes: readonly Node[], stack: readonly Node[]) => {
    const [outer] = stack as [Node, ...Node[]];
    const behind = colourAt(drawnUnder(nodes, outer), outer);
    const boxes = stack.filter((n) => !n.cutOut);
    const seen = boxes.reduce(
      (beneath, n) => seenFrom(nodes, n, n.fill, beneath),
      behind
    );
    const { border, fill, radius } = lookOf(boxes);
    const edge = boxes.find((n) => n.border !== undefined);
    const line = edge && seenFrom(nodes, edge, lineColourOf(border), seen);
    // A border in the colour of the fill inside it is seen as more of that fill.
    const isLined = edge !== undefined && !sameColour(line, seen);
    const isDrawn = isLined || !sameColour(seen, behind);
    return { border, fill, isDrawn, isLined, line, radius, seen };
  };
  type Shown = ReturnType<typeof shownBy>;
  /**
   * Whether `side` may draw the edge of `n` without a border: a shadow or an
   * outline, a line laid on it, what is read nowhere, or a fill inside another that is its rim.
   */
  const isEdgedOtherwise = (side: Side, n: Node) => {
    const around = side.nodes.filter((o) => isRimOf(o, n));
    const filled = around.filter((o) => o.fill !== undefined && !isPicture(o));
    return (
      around.some((o) => o.edged || o.unread) ||
      side.nodes.some(
        (o) => draws(o) && Math.min(o.width, o.height) <= LINE && isOnEdge(o, n)
      ) ||
      filled.some((o) =>
        filled.some(
          (inner) =>
            !(isOfSize(o, inner, 0.5) || sameColour(o.fill, inner.fill))
        )
      )
    );
  };
  /**
   * Whether what `side` has beside `n`, edge to edge, draws the `border` between them, which the
   * other side does not give it.
   */
  const isEdgedByNext = (side: Side, n: Node, border?: string) => {
    const other = side === inBuild ? D : B;
    return side.nodes.some(
      (o) =>
        (isNextTo(o, n, "width") || isNextTo(o, n, "height")) &&
        sameBorder(o.border, border) &&
        !sameBorder(other[side.matched.get(o.i) ?? -1]?.border, border)
    );
  };
  /** Whether something as round gives `n` its corners: at its place, or with `n` in one of its own. */
  const isRoundedOtherwise = (side: Side, n: Node, radius: number) =>
    side.nodes.some((o) => {
      if (o.radius === 0 || o === n || Math.abs(o.radius - radius) > NEAR) {
        return false;
      }
      return (
        isRimOf(o, n) ||
        (isOver(n, o) && cornersMeeting(o, n, NEAR).includes(true))
      );
    });
  /** Whether `a` and `b` are as large as each other and side by side, or one over the other. */
  const isInLine = (a: Node, b: Node) =>
    isOfSize(a, b, NEAR) &&
    (Math.abs(a.x - b.x) <= NEAR || Math.abs(a.y - b.y) <= NEAR);
  /**
   * Whether the build gives the part the looks the design has on another one alike in line with it:
   * which of the steps, the stars or the items of a menu are on is a state the page shows.
   */
  const isAsAnother = ({ b, built, d }: PartPair) => {
    const theirs = shownBy(B, built);
    return D.some((n) => {
      if (
        n === d ||
        n.tag !== d.tag ||
        n.text !== "" ||
        isPicture(n) !== isPicture(d) ||
        layerOf(n) !== layerOf(d) ||
        !isInLine(n, d)
      ) {
        return false;
      }
      if (isPicture(d)) {
        return sameColour(inkOf([n]), inkOf([b]));
      }
      const mine = shownBy(D, drawnAs(inDesign, n));
      return (
        sameColour(mine.seen, theirs.seen) &&
        sameLine(mine, theirs) &&
        Math.abs(mine.radius - theirs.radius) <= 0.5
      );
    });
  };
  /** The line that says the words beside the part `d` are others: a dot has the colour they mean. */
  const otherWordsBy = (d: Node) => {
    const beside = ancestors(D, d)
      .map((k) => dTexts[k] as Set<number>)
      .find((texts) => texts.size > 0);
    return found.find((f) => f.kind === "text" && beside?.has(f.at));
  };
  /** Whether a border is seen on a side, and nothing else may draw it where it is not one. */
  const isLineRead = ({ b, d }: PartPair, mine: Shown, theirs: Shown) => {
    const isMineEdged = isEdgedOtherwise(inDesign, d);
    const isTheirsEdged = isEdgedOtherwise(inBuild, b);
    if (mine.isLined && theirs.isLined) {
      return isMineEdged === isTheirsEdged;
    }
    return mine.isLined
      ? !(isTheirsEdged || isEdgedByNext(inBuild, b, mine.border))
      : theirs.isLined &&
          !(isMineEdged || isEdgedByNext(inDesign, d, theirs.border));
  };
  /**
   * The borders of a component's part and of the build's for it, where they are apart: side by side
   * where each has one box with a line, else by the outermost.
   */
  const partBordersApart = (
    { b, built, d, stack }: PartPair,
    mine: Shown,
    theirs: Shown
  ) => {
    const [own, others] = [
      linesAt({ side: inDesign, stack }),
      linesAt({ side: inBuild, stack: built }),
    ];
    // One line in two colours that are seen as one, as a clear black over white, is one line.
    const isSeenAlike =
      sameLine(mine, theirs) && !sameBorder(mine.border, theirs.border);
    if (
      !isSeenAlike &&
      mine.isLined &&
      theirs.isLined &&
      own.length === 1 &&
      others.length === 1
    ) {
      return bordersApart([own[0], others[0]], [d, b]);
    }
    return sameLine(mine, theirs)
      ? undefined
      : { build: theirs.border, design: mine.border };
  };
  /** Lists what the box `d` of a component shows that the build's `b` does not. */
  const comparePartBox = (part: PartPair) => {
    const { b, built, d, stack } = part;
    const differs = (
      what: string,
      design = "none",
      build = "none",
      cause?: Found
    ) => {
      const line = { ...partOf(d, b), build, design, what };
      found.push({ ...line, kind: "look", ...(cause && { cause }) });
    };
    const mine = shownBy(D, stack);
    const theirs = shownBy(B, built);
    // What a photo is seen through may look as anything does.
    const isRead = [mine, theirs].every(
      ({ fill, seen }) => fill === undefined || seen !== undefined
    );
    if (
      isRead &&
      !(
        sameColour(mine.fill, theirs.fill) || sameColour(mine.seen, theirs.seen)
      )
    ) {
      differs("fill", mine.fill, theirs.fill, otherWordsBy(d));
    }
    if (isLineRead(part, mine, theirs)) {
      const told = partBordersApart(part, mine, theirs);
      if (told) {
        differs("border", told.design, told.build);
      }
    }
    const isSharper = mine.radius < theirs.radius;
    if (
      mine.isDrawn &&
      theirs.isDrawn &&
      Math.abs(mine.radius - theirs.radius) > 0.5 &&
      !(isSharper
        ? isRoundedOtherwise(inDesign, d, theirs.radius)
        : isRoundedOtherwise(inBuild, b, mine.radius))
    ) {
      differs("radius", round(mine.radius), round(theirs.radius));
    }
  };
  /** Lists the colour of the icon `d` of a component where the build's `b` is in another. */
  const comparePartIcon = (d: Node, b: Node) => {
    const [design, build] = [inkOf([d]), inkOf([b])];
    const sides = [
      { ink: design, n: d, nodes: D },
      { ink: build, n: b, nodes: B },
    ];
    const isStacked = sides.some(({ n, nodes }) =>
      nodes.some((o) => o !== n && isPicture(o) && sameBox(o, n))
    );
    if (
      isStacked ||
      design === undefined ||
      build === undefined ||
      [design, build].includes("gradient") ||
      design === "none"
    ) {
      return;
    }
    const seen = sides.map(({ ink, n, nodes }) =>
      seenFrom(nodes, n, ink, colourAt(drawnUnder(nodes, n), n))
    );
    const isSame = seen[0] !== undefined && sameColour(seen[0], seen[1]);
    // An icon in the colour of its words changes with them, which a line says.
    const isAsWords = found.some(
      (f) =>
        f.text !== undefined &&
        f.what === "colour" &&
        under(f.at, layerOf(d)) &&
        sameColour(f.design, design) &&
        sameColour(f.build, build)
    );
    if (!(sameColour(design, build) || isSame || isAsWords)) {
      const what = d.cutOut && b.cutOut ? "fill" : "colour";
      const cause = otherWordsBy(d);
      const line = { ...partOf(d, b), build, design, what };
      found.push({ ...line, kind: "look", ...(cause && { cause }) });
    }
  };
  /**
   * The looks of the parts components draw, each on its instance: what a page's layers do not say
   * is said nowhere else. Each is held to what the build has at its place, and only where that is
   * read whole.
   */
  const comparePart = (part: PartPair) => {
    const { b, built, d, stack } = part;
    if (isHidden(B, b, built) || isAsAnother(part)) {
      return;
    }
    if (!(isBox(d) && isBox(b))) {
      if (isDrawing(d) && isDrawing(b)) {
        comparePartIcon(d, b);
      }
      return;
    }
    const isPictured =
      [...stack, ...built].some((n) => isPhoto(n) && !isBox(n)) ||
      stack.some((n) => isPicture(n) && !pair.has(n.i)) ||
      built.some((n) => isPicture(n) && !taken.has(n.i));
    const isDrawnOver = [...stack, ...built].some((n) =>
      n.unread?.some((at) => overlap(at, n) >= 1 - ALIKE)
    );
    if (!(isPictured || isDrawnOver || isOtherState(part))) {
      comparePartBox(part);
    }
  };
  /** Whether `d` is drawn by a component around words, which no line about what is missing says. */
  const isWordedPart = (d: Node) =>
    d.id === undefined &&
    d.text === "" &&
    draws(d) &&
    (dTexts[d.i]?.size ?? 0) > 0 &&
    !(pair.has(d.i) || joined.has(d.i) || isOfField(d.i)) &&
    isPartOf(d, layerOf(d));
  /**
   * The box the build draws around the words that the part `d` holds, all of them and no others:
   * the one nearest its size that is no other of the design's. Where none is drawn, the part lost
   * its looks, unless they say which of several alike is chosen.
   */
  const aroundWordsOf = (d: Node): Node | undefined => {
    const around = aroundTextsOf(d);
    const isOfAnother = (b: Node) => {
      const mine = D[taken.get(b.i) ?? -1];
      return (
        (mine !== undefined && draws(mine)) ||
        // One nearer the size of another part around the same words stands for that.
        D.some(
          (n) =>
            n !== d &&
            isWordedPart(n) &&
            sameSet(dTexts[n.i] as Set<number>, dTexts[d.i] as Set<number>) &&
            apart(n, b) < apart(d, b)
        )
      );
    };
    const drawn = around.find((b) => draws(b) && !isOfAnother(b));
    if (drawn) {
      return drawn;
    }
    // The one of others alike that is drawn is the one chosen or pointed at, which is a state.
    const isChosen = D.some(
      (n) =>
        n !== d &&
        n.parent === d.parent &&
        n.tag === d.tag &&
        !draws(n) &&
        isOfSize(n, { ...d, width: n.width }, NEAR)
    );
    return isChosen ? undefined : around[0];
  };
  /** What the build has for the part `d` of a component: around its words, the box drawn there. */
  const builtFor = (d: Node): Node | undefined => {
    if (isWordedPart(d)) {
      return aroundWordsOf(d);
    }
    const isPart =
      d.id === undefined && d.text === "" && isPartOf(d, layerOf(d));
    return isPart ? B[pair.get(d.i) ?? -1] : undefined;
  };
  /** The parts of the components that both have, each once, whatever number of elements draw it. */
  const partsOfBoth = (): PartPair[] => {
    const read = new Set<number>();
    return D.flatMap((d) => {
      const b = read.has(d.i) ? undefined : builtFor(d);
      if (!b) {
        return [];
      }
      const stack = isPicture(d) ? [d] : drawnAs(inDesign, d);
      const built = isPicture(b) ? [b] : drawnAs(inBuild, b);
      for (const n of stack.filter((o) => !isPicture(o))) {
        read.add(n.i);
      }
      const isLayers = stack.some((n) => looked.has(n.i) && draws(n));
      return isLayers || isCutAway(d, b) || !isAtOwnPlace(d, b)
        ? []
        : [{ b, built, d, stack }];
    });
  };
  /** The parts of the design paired in quite another size. */
  const ofAnotherSize = new Set<number>();
  /**
   * The parts the build draws at their place in another size than a pair is sought in: the thumb of
   * a switch half as large. The last pairs there are, once all that has one is known, and only
   * where nothing else may be meant.
   */
  const pairResized = () => {
    const missing = new Set(
      found.filter((f) => f.kind === "missing").map((f) => f.at)
    );
    const isMissing = (d: Node) =>
      [d.i, ...ancestors(D, d)].some((k) => missing.has(k));
    /** Whether a side or the middle of the two is at one place, across and down. */
    const isAligned = (b: CheckBox, place: CheckBox) =>
      (
        [
          [b.x - place.x, b.width - place.width],
          [b.y - place.y, b.height - place.height],
        ] as const
      ).every(([start, more]) =>
        [start, start + more / 2, start + more].some(
          (off) => Math.abs(off) <= NEAR
        )
      );
    /** Whether the two are as long for their width, which a bar at another value is not. */
    const isShapedAs = (b: Node, d: Node) => {
      const [mine, theirs] = [d.width / d.height, b.width / b.height];
      return Math.max(mine / theirs, theirs / mine) <= 1 + ALIKE;
    };
    /** What of the build draws `b`: a picture alone, a box with what is as large around it. */
    const drawing = new Map<Node, Set<Node>>();
    const drawnWith = (b: Node) => {
      const known = drawing.get(b);
      const all = known ?? new Set(drawnAs(inBuild, b));
      if (!known) {
        drawing.set(b, all);
      }
      return all;
    };
    /** Whether the build's `b` stands for nothing yet. */
    const isUnclaimed = (b: Node) =>
      isSeen(b) &&
      isSpare(inBuild, b) &&
      (isPicture(b) || ![...drawnWith(b)].some((o) => taken.has(o.i)));
    /** Whether the two are one kind of thing: a box, or the same picture turned the same way. */
    const isOfKind = (b: Node, d: Node) =>
      isPicture(b) === isPicture(d) &&
      isPhoto(b) === isPhoto(d) &&
      (isPicture(d) ? isSamePicture(b.glyph, d.glyph) : hasPicturesOf(b, d));
    /** Whether all the design has of what the build's `b` holds is on its `d`. */
    const holdsOnlyOf = (b: Node, d: Node) =>
      [...within(b.i)].every((k) => {
        const mine = D[taken.get(k) ?? -1];
        return !mine || under(mine.i, d.i) || isOver(mine, d);
      });
    const places = new Map<Node, CheckBox[]>();
    /** Whether the build's `b` may be `d` in another size, which nothing else there shows. */
    const isResized = (b: Node, d: Node) => {
      const all = places.get(d) ?? drawnByBuild.placesOf(d);
      places.set(d, all);
      const at = all.filter((place) => isAligned(b, place));
      return (
        at.length > 0 &&
        isShapedAs(b, d) &&
        isOfKind(b, d) &&
        holdsOnlyOf(b, d) &&
        !isShownByAnother(
          d,
          at,
          B.filter((o) => !drawnWith(b).has(o))
        )
      );
    };
    /** Whether one is as large as the other inside a border the other has not. */
    const isInsideBorder = (b: Node, d: Node) => {
      const more = 2 * (lineWidthOf(b.border) - lineWidthOf(d.border));
      const inside = { height: b.height - more, width: b.width - more };
      return more !== 0 && isOfSize(inside, d, NEAR);
    };
    /** Whether another part in line with `d` has the size of `b`: which one is larger is a state. */
    const isSizedAsAnother = (b: Node, d: Node) =>
      D.some(
        (n) =>
          n.tag === d.tag &&
          isSeen(n) &&
          !meets(n, d) &&
          isPicture(n) === isPicture(d) &&
          isOfSize(n, b, NEAR) &&
          isOfSize(D[layerOf(n)] as Node, D[layerOf(d)] as Node, NEAR) &&
          (Math.abs(n.x + n.width / 2 - d.x - d.width / 2) <= NEAR ||
            Math.abs(n.y + n.height / 2 - d.y - d.height / 2) <= NEAR)
      );
    /** Whether the pair the two are in looks alike: one checked and one not hold other marks. */
    const isInOneState = (holder: number, PB: number) => {
      const [stack, built] = [
        drawnAs(inDesign, D[holder] as Node),
        drawnAs(inBuild, B[PB] as Node),
      ];
      if (![...stack, ...built].some(draws)) {
        return true;
      }
      const [mine, theirs] = [shownBy(D, stack), shownBy(B, built)];
      return sameColour(mine.seen, theirs.seen) && sameLine(mine, theirs);
    };
    /** Pairs what of `lost`, all directly in `holder`, the build's `PB` has in another size. */
    const pairResizedIn = (lost: readonly Node[], holder: number) => {
      const asked = lost.filter(
        (d) => !(d.unsized || isMissing(d)) && isPartOf(d, layerOf(d))
      );
      const PB = pair.get(holder) as number;
      if (asked.length === 0 || !isInOneState(holder, PB)) {
        return;
      }
      const spare = directlyIn(PB).filter(isUnclaimed);
      for (const d of asked) {
        const left = spare.filter(isUnclaimed);
        const [b, ...others] = left.filter((n) => isResized(n, d));
        if (
          b &&
          others.length === 0 &&
          !(b.unsized || isInsideBorder(b, d)) &&
          // One as large elsewhere is the part, which moved.
          !left.some((n) => isTwin(n, d)) &&
          !isSizedAsAnother(b, d) &&
          // Of two parts it may be, it is told to be neither.
          !lost.some((e) => !sameBox(e, d) && isResized(b, e))
        ) {
          take(d.i, b.i);
          ofAnotherSize.add(d.i);
        }
      }
    };
    // What a part holds is lost in what is around that until the part has its pair.
    let holders = new Set(pair.keys());
    while (holders.size > 0) {
      const lostIn = new Map<number, Node[]>();
      for (const d of lostSeen.filter((n) => !pair.has(n.i))) {
        const holder = pairedAround(d, inDesign);
        const all = lostIn.get(holder);
        if (all) {
          all.push(d);
        } else if (holders.has(holder)) {
          lostIn.set(holder, [d]);
        }
      }
      const known = new Set(pair.keys());
      for (const [holder, lost] of lostIn) {
        pairResizedIn(lost, holder);
      }
      holders = new Set([...pair.keys()].filter((k) => !known.has(k)));
    }
  };
  pairResized();
  const parts = partsOfBoth();
  /**
   * The words a component draws in a box of their own, a button's or a badge's, with the box the
   * build draws them in: its looks are compared as a text's are, its size as a part's is.
   */
  const boxedWords = D.flatMap((d): PartPair[] => {
    const isBoxed =
      d.text !== "" &&
      d.id === undefined &&
      draws(d) &&
      !isOfField(d.i) &&
      isPartOf(d, layerOf(d));
    const b = isBoxed ? B[pair.get(d.i) ?? -1] : undefined;
    const drawn = (b ? [b.i, ...ancestors(B, b)] : [])
      .map((k) => B[k] as Node)
      .filter((o) => draws(o) && bTexts[o.i]?.size === 1)
      .sort((o, other) => apart(d, o) - apart(d, other));
    const [box] = drawn;
    // Whether a field and what is around it are one box is said where its looks are compared.
    const isJoined = d.words !== undefined && (box !== b || drawn.length > 1);
    return box && !isJoined && !isCutAway(d, box) && isAtOwnPlace(d, box)
      ? [
          {
            b: box,
            built: drawnAs(inBuild, box),
            d,
            stack: drawnAs(inDesign, d),
          },
        ]
      : [];
  });
  for (const part of parts) {
    comparePart(part);
  }

  /** The one photo the build shows for the photo `d`, whose corners are known. */
  const photoFor = (d: Node) => {
    const own = B[pair.get(d.i) ?? -1];
    const [b, ...others] = own ? picturesIn(own, inBuild) : [];
    return b && others.length === 0 && isPhoto(b) ? b : undefined;
  };
  /**
   * The closest element of the build that holds every text it shares with the design or, on a page
   * without words, every layer it does. Found once, when first asked for.
   */
  let holdingPage: { readonly n: Node | undefined } | undefined;
  const pageInBuild = () => {
    if (!holdingPage) {
      const shared = [...taken].flatMap(([b, d]) => (isPage(d) ? [] : [b]));
      const first = B[shared[0] ?? -1];
      const holdingLayers = () =>
        first &&
        [first.i, ...ancestors(B, first)].find((k) => {
          const held = within(k);
          return shared.every((b) => held.has(b));
        });
      holdingPage = { n: holdingShared() ?? B[holdingLayers() ?? -1] };
    }
    return holdingPage.n;
  };
  /**
   * Whether `n` is a box around the whole page: the page's own, or one an application shows the page
   * in, whose corners are no layer's.
   */
  const isAroundPage = ({ nodes }: Side, n: Node) => {
    if (nodes === D) {
      return isPage(n.i);
    }
    const layer = taken.get(n.i);
    const inside = pageInBuild();
    return (
      (layer === undefined || isPage(layer)) &&
      inside !== undefined &&
      (n === inside || ancestors(B, inside).includes(n.i))
    );
  };
  /**
   * The radii a corner of the photo `n` may be read with, from the least to the most, as one of
   * `radius` that is seen with `seen`. A line there is as round outside as it is inside but for its
   * width, and so is the padding of the photo's own box; a photo a little sharper than either is
   * inside is over it.
   */
  const rangesOf = (
    { nodes }: Side,
    n: Node,
    at: number,
    { radius, seen }: { readonly radius: number; readonly seen: number }
  ) => {
    const OVER_EDGE = 2;
    const over = (width: number) => Math.min(width, OVER_EDGE);
    const lined = [n, ...ancestors(nodes, n).map((k) => nodes[k] as Node)];
    const ranges = lined.flatMap((around) => {
      const width = lineInside(around);
      const isThere =
        width > 0 &&
        (around === n || cornersMeeting(around, n, width + NEAR)[at]);
      if (!isThere) {
        return [];
      }
      const outside = radiusAt(around, at);
      const least = outside - width - over(width);
      return [[Math.max(0, least), outside] as const];
    });
    return [
      [
        seen - over(Math.max(0, radius - seen)),
        Math.max(seen, radius),
      ] as const,
      ...ranges.filter(([least, most]) => isWithin(seen, [least, most])),
    ];
  };
  /** Whether a corner of the photo `n` that `radius` px are cut from is under what is drawn over it. */
  const isCornerHidden = (
    { nodes }: Side,
    n: Node,
    at: number,
    radius: number
  ) => {
    const cut = radius * (1 - Math.SQRT1_2);
    const tip = {
      ...n,
      height: cut,
      radius: Number.POSITIVE_INFINITY,
      width: cut,
      x: at === 0 || at === 3 ? n.x : n.x + n.width - cut,
      y: at < 2 ? n.y : n.y + n.height - cut,
    };
    return isHidden(nodes, tip, []);
  };
  /**
   * Whether one of the lines `told` of corners is of those the photo `d` is seen with, `b` in the
   * build: its own, its frame's, or those of a box at its place or one that cuts it.
   */
  const isCornerTold = (told: readonly Found[], d: Node, b: Node) => {
    const mine = new Set([d.i, ...ancestors(D, d)]);
    const theirs = new Set([b.i, ...ancestors(B, b)]);
    const cuts = (around: Node, n: Node, radius: number) =>
      around.rounds === true &&
      cornersMeeting(
        around,
        n,
        Math.min(radius, around.width / 2, around.height / 2) +
          lineInside(around)
      ).includes(true);
    return told.some(({ at, build, buildAt = -1, design }) => {
      const [drawn, built] = [D[at], B[buildAt]];
      return (
        (drawn !== undefined &&
          (drawn === frameAround.get(d.i) ||
            (mine.has(at) &&
              (sameBox(drawn, d) || cuts(drawn, d, Number(design)))))) ||
        (built !== undefined &&
          theirs.has(buildAt) &&
          cuts(built, b, Number(build)))
      );
    });
  };
  /**
   * How much further off than right a corner of the photo `d` is seen in the build, as `b`: 0 where
   * it is as round, or as round as a line there is on either of its edges. A photo of another size
   * is as round as it can be with the radius that makes the other so.
   */
  const cornerApart = (d: Node, b: Node, at: number) => {
    const [mine, theirs] = (
      [
        [inDesign, d, inSight.design[d.i]],
        [inBuild, b, inSight.build[b.i]],
      ] as const
    ).map(([side, n, record]) => {
      const seen = record?.seenCorners?.[at] ?? null;
      const px = pxOf(seen ?? 0, n);
      const radius = pxOf(record?.corners?.[at] ?? record?.radius ?? 0, n);
      return { n, px, radius, seen, side };
    }) as [CornerSeen, CornerSeen];
    const isAnotherSize = !isOfSize(d, b, NEAR);
    const isRoundAs = (one: CornerSeen, other: CornerSeen) =>
      one.seen === 999 && (other.seen === 999 || other.px >= one.px);
    if (
      mine.seen === null ||
      theirs.seen === null ||
      Math.abs(mine.px - theirs.px) <= 0.5 ||
      (mine.seen === 999 && theirs.seen === 999) ||
      (isAnotherSize && (isRoundAs(mine, theirs) || isRoundAs(theirs, mine)))
    ) {
      return 0;
    }
    const isRight = (one: CornerSeen, other: CornerSeen) =>
      rangesOf(one.side, one.n, at, { radius: one.radius, seen: one.px }).some(
        (range) => isWithin(other.px, range)
      );
    // The corners of the application's box around the page are not the photo's.
    const isOfPage = ({ n, px, radius, side }: CornerSeen) =>
      px - radius > 0.5 &&
      ancestors(side.nodes, n).some((k) => {
        const around = side.nodes[k] as Node;
        return (
          around.rounds === true &&
          cornersMeeting(around, n, lineInside(around) + NEAR)[at] === true &&
          isAroundPage(side, around)
        );
      });
    const isLeft =
      isRight(mine, theirs) ||
      isRight(theirs, mine) ||
      [mine, theirs].some(isOfPage);
    return isLeft ? 0 : Math.abs(mine.px - theirs.px);
  };
  /** Whether `n` of `side` has a line or a padding, which have corners of their own. */
  const isEdged = (side: Side, n: Node) => {
    const records = side === inDesign ? inSight.design : inSight.build;
    const record = records[n.i] as ReadElement;
    const { border, corners, drawn = record, radius, ring } = record;
    const isCutInside = record.seenCorners?.some(
      (seen, at) =>
        seen !== null && pxOf(corners?.[at] ?? radius, n) - pxOf(seen, n) > 0.5
    );
    return (
      Boolean(border ?? ring) ||
      isCutInside === true ||
      !isOfSize(record, drawn, 0.5)
    );
  };
  /**
   * Lists each photo seen with other corners than the design's, whichever element rounds them, once:
   * by the corner that is furthest off. What is told of its fill's own corners is taken out, as the
   * fill is cut with it; those of a filled box behind it are not its own.
   */
  const comparePhotoCorners = () => {
    const photos = D.filter(isPhoto).flatMap((d) => {
      const mine = inSight.design[d.i]?.seenCorners;
      const b = mine && photoFor(d);
      const theirs = b && inSight.build[b.i]?.seenCorners;
      return mine && theirs && !isCutAway(d, b) ? [{ b, d, mine, theirs }] : [];
    });
    const filled = new Map(
      photos
        .filter(({ b, d }) => !(isEdged(inDesign, d) || isEdged(inBuild, b)))
        .map(({ b, d }) => [d.i, b])
    );
    const told: Found[] = [];
    for (const f of found.filter(({ what }) => what === "radius")) {
      const b = filled.get(f.at);
      if (b && f.buildAt === b.i && f.build === round(b.radius)) {
        found.splice(found.indexOf(f), 1);
      } else {
        told.push(f);
      }
    }
    for (const { b, d, mine, theirs } of photos) {
      const isSeenAt = (corner: number) => {
        const cut = Math.max(
          pxOf(mine[corner] as number, d),
          pxOf(theirs[corner] as number, b)
        );
        return !(
          isCornerHidden(inDesign, d, corner, cut) ||
          isCornerHidden(inBuild, b, corner, cut)
        );
      };
      const furthest = [0, 1, 2, 3]
        .map((at) => ({ at, off: cornerApart(d, b, at) }))
        .filter(({ off }) => off > 0)
        .sort((x, y) => y.off - x.off)
        .find((corner) => isSeenAt(corner.at));
      if (!furthest || isCornerTold(told, d, b)) {
        continue;
      }
      const layer = layerOf(d);
      const on = sameBox(d, D[layer] as Node)
        ? { at: layer, buildAt: b.i }
        : partOf(d, b);
      const design = round(mine[furthest.at] as number);
      const build = round(theirs[furthest.at] as number);
      found.push({ ...on, build, design, kind: "look", what: "radius" });
    }
  };
  comparePhotoCorners();

  /** What the design draws where the build has an element of its own. */
  const drawnInDesign = drawnOn(inDesign, inBuild);
  /**
   * The boxes of `mine` with a soft shadow or a ring around them, held to those of `theirs`, where
   * `drawn` says how that may draw what `mine` has. `lostAt` compares only whether there is one: any
   * around the same box, or around one as large at its place, stands for it, whatever its values.
   * Boxes that touch in rows and columns are as large together as the one around them. `shadowedIn`
   * gives those of one side.
   */
  const shadowsOf = <T extends Shadowed>(
    mine: Side,
    theirs: Side,
    drawn: ReturnType<typeof drawnOn>,
    shadowedIn: (side: Side) => readonly T[]
  ) => {
    const own = shadowedIn(mine);
    const others = own.length > 0 ? shadowedIn(theirs) : [];
    const ownOf = new Map(own.map((one) => [one.n.i, one] as const));
    const otherOf = new Map(others.map((one) => [one.n.i, one] as const));
    const [acrossMine, acrossTheirs] = [mine, theirs].map(({ nodes }) =>
      acrossOf(own.length > 0 ? nodes : [])
    ) as [ReturnType<typeof acrossOf>, ReturnType<typeof acrossOf>];
    const places = new Map<Node, readonly CheckBox[]>();
    /** Where `theirs` may draw `n`. */
    const placesOf = (n: Node) => {
      const at = places.get(n) ?? drawn.placesOf(n);
      places.set(n, at);
      return at;
    };
    const shown = new Map<Shadowed, SeenShadow | undefined>();
    const uncovered = new Map<Shadowed, SeenShadow | undefined>();
    /** The record of the element `k` of a side is drawn from, as a photo's frame is from the photo's. */
    const recordAt = (side: Side, k: number) =>
      recordsOf(side)[drawnFrom(side.nodes[k] as Node)] as RecordedElement;
    /** `o` and `n` with all that is around each, the innermost first, and what is around `both`. */
    const chainsOf = (side: Side, o: Node, n: Node) => {
      const chains = [o, n].map((one) => [
        one.i,
        ...ancestors(side.nodes, one),
      ]) as [number[], number[]];
      const shared = new Set(chains[1]);
      return { both: chains[0].find((k) => shared.has(k)), chains };
    };
    /**
     * Whether `o` is painted over `n`: by the levels of the two, or as it comes after `n` in the
     * page where these are the same. What is around `n` is taken to be under it, and `n` under what
     * it holds, but for what is placed below 0 in an `n` that has no level for it to be in.
     */
    const isPaintedOver = (side: Side, o: Node, n: Node) => {
      const { both, chains } = chainsOf(side, o, n);
      if (both === o.i) {
        return false;
      }
      const its = recordAt(side, n.i).level;
      if (both === n.i && (its === "top" || typeof its === "number")) {
        return true;
      }
      const [above, below] = chains.map((chain) =>
        levelIn(
          chain
            .slice(0, both === undefined ? undefined : chain.indexOf(both))
            .map((k) => recordAt(side, k).level)
        )
      ) as [number, number];
      return above === below ? drawnFrom(o) > drawnFrom(n) : above > below;
    };
    /**
     * What cuts `o` beside `n`: of what holds only `o` of the two, or is `n`. What holds both cuts
     * them alike, and may be scrolled.
     */
    const cuttersBeside = (side: Side, o: Node, n: Node) => {
      const { both, chains } = chainsOf(side, o, n);
      if (both === o.i) {
        return [];
      }
      const end = both === undefined ? undefined : chains[0].indexOf(both);
      const last = both === n.i ? (end ?? 0) + 1 : end;
      const around = chains[0].slice(1, last).map((k) => side.nodes[k] as Node);
      return holdingOf(o, around, recordsOf(side))
        .map((by) => recordAt(side, by.i))
        .filter((r) => r.cuts);
    };
    /**
     * What is left of the box of `o` beside `n`: undefined where nothing is. Where what cuts `n`
     * does not hold `o`, only what lies in that is over `n` or under it: the rest of `o` is beside
     * what `n` is scrolled in.
     */
    const leftOf = (side: Side, o: Node, n: Node): Left | undefined => {
      if (o.clipped) {
        return;
      }
      const cut = [o, ...cuttersBeside(side, o, n)];
      const isAround = chainsOf(side, o, n).both === o.i;
      const all = [...cut, ...(isAround ? [] : cuttersBeside(side, n, o))].map(
        (by) => boundsOf(by)
      );
      const left = boxAt({
        bottom: Math.min(...all.map(({ bottom }) => bottom)),
        left: Math.max(...all.map((by) => by.left)),
        right: Math.min(...all.map(({ right }) => right)),
        top: Math.max(...all.map(({ top }) => top)),
      });
      if (left.width <= 0 || left.height <= 0) {
        return;
      }
      // The corner of what cuts it, where that is the one of what is left.
      const corners = CORNER_SIDES.map((sides, at) =>
        Math.max(
          0,
          ...cut
            .filter((by) =>
              sides.every(
                (edge) =>
                  Math.abs(boundsOf(by)[edge] - boundsOf(left)[edge]) <= NEAR
              )
            )
            .map((by) => radiusAt(by, at))
        )
      );
      return { corners, left, n: o };
    };
    /** Whether `o`, or what holds it beside `n`, is over `n` only for the moment. */
    const isPinnedOver = (side: Side, o: Node, n: Node) => {
      const { both, chains } = chainsOf(side, o, n);
      const end = both === undefined ? undefined : chains[0].indexOf(both);
      return chains[0].slice(0, end).some((k) => recordAt(side, k).pinned);
    };
    /** The colour on each side of `one`, of what is painted under it there and is not as large. */
    const behindIn = (across: typeof acrossMine, one: Shadowed) => {
      const side = across === acrossMine ? mine : theirs;
      const strips = stripsBeside(one);
      return (edge: SideAround) => {
        const strip = strips[edge] as Node;
        const beneath = across(strip).filter((o) => {
          const left =
            (isPicture(o) || o.fill !== undefined) &&
            isOver(strip, o) &&
            !isOfSize(o, one.box, NEAR) &&
            !isPaintedOver(side, o, one.n) &&
            leftOf(side, o, one.n);
          return left && isOver(strip, left.left);
        });
        const painted = beneath
          .sort((a, b) => (isPaintedOver(side, a, b) ? 1 : -1))
          .map((o) => ({ ...o, fill: fadedTo(o.fill, o.opacity) }));
        return colourAt(painted, strip);
      };
    };
    /** What is seen of the shadows of `one`, through what lets a `share` of them through. */
    const seenThrough = (
      across: typeof acrossMine,
      one: Shadowed,
      share: number
    ) =>
      seenShadowOf(
        one.shadow,
        behindIn(across, one),
        (one.n.opacity ?? 1) * share
      );
    const shownOf = (across: typeof acrossMine, one: Shadowed) => {
      if (!shown.has(one)) {
        shown.set(one, seenThrough(across, one, 1));
      }
      return shown.get(one);
    };
    /**
     * Whether what is painted over `one` covers its shadow on every side it is `seen` on: but for
     * what is pinned there, unless this is `now`.
     */
    const isCovered = (
      across: typeof acrossMine,
      one: Shadowed,
      seen: SeenShadow,
      now = false
    ) => {
      const side = across === acrossMine ? mine : theirs;
      const strips = stripsBeside(one);
      /** Whether nothing of it is seen through `o`, which may be fainter than what is around both. */
      const isHidingAll = (o: Node) => {
        if (o.opacity === undefined) {
          return true;
        }
        const { both } = chainsOf(side, o, one.n);
        const share = 1 - o.opacity / (side.nodes[both ?? -1]?.opacity ?? 1);
        return share <= 0 || seenThrough(across, one, share) === undefined;
      };
      return seen.sides.every((edge) => {
        const strip = strips[edge] as Node;
        const over = new Map<Node, Left>();
        const { bottom, top } = boundsOf(strip);
        const first = Math.floor(top / BAND) * BAND;
        for (let y = first; y < bottom; y += BAND) {
          for (const o of across({ ...strip, height: 1, y })) {
            const left =
              (isPhoto(o) || o.fill !== undefined) &&
              sharedBy(o, strip) > 0 &&
              !over.has(o) &&
              isPaintedOver(side, o, one.n) &&
              (now || !isPinnedOver(side, o, one.n)) &&
              leftOf(side, o, one.n);
            if (left && sharedBy(left.left, strip) > 0 && isHidingAll(o)) {
              over.set(o, left);
            }
          }
        }
        return areCovering([...over.values()], strip);
      });
    };
    /** The elements of `theirs` that hold the texts of `n`, and no others: the innermost first. */
    const aroundTexts = (n: Node): Node[] => {
      const texts = [...(mine.texts[n.i] as Set<number>)].map((t) =>
        mine.matched.get(t)
      );
      const first = theirs.nodes[texts[0] ?? -1];
      const wanted = new Set(texts.filter((t) => t !== undefined));
      return first && wanted.size === texts.length
        ? [first.i, ...ancestors(theirs.nodes, first)]
            .map((k) => theirs.nodes[k] as Node)
            .filter((o) => sameSet(theirs.texts[o.i] as Set<number>, wanted))
        : [];
    };
    /** What `theirs` has for the `box` of `n`, which a shadow of it would be around. */
    const hostOf = (n: Node, box: CheckBox): Node | undefined => {
      const its = theirs.nodes[mine.matched.get(n.i) ?? -1];
      // One that holds its words itself is paired with them, and stands for the box around them.
      if (its && (its.text === "" || draws(its) || isSizedAs(box, its))) {
        return its;
      }
      const around = aroundTexts(n)
        .filter((o) => isSizedAs(box, o))
        .sort((a, b) => apart(box, a) - apart(box, b));
      return (
        around[0] ??
        its ??
        theirs.nodes.findLast(
          (o) =>
            isSeen(o) &&
            placesOf(n).some((place) => isAtEdges(o, place, AT_PLACE))
        )
      );
    };
    /** Whether `other` is the shadow of another box of `mine`, which it is at the place of. */
    const isOfAnother = (other: Shadowed, one: Shadowed) => {
      const its = ownOf.get(theirs.matched.get(other.n.i) ?? -1);
      return (
        its !== undefined &&
        its !== one &&
        !isAtEdges(its.box, one.box, AT_PLACE)
      );
    };
    /** What is seen of the shadows of `one`, where what is painted over them does not cover them. */
    const uncoveredOf = (across: typeof acrossMine, one: Shadowed) => {
      if (!uncovered.has(one)) {
        const seen = shownOf(across, one);
        uncovered.set(
          one,
          seen && !isCovered(across, one, seen) ? seen : undefined
        );
      }
      return uncovered.get(one);
    };
    const ownTogether = new Map(
      togetherIn(own).flatMap((held) => held.map((one) => [one, held] as const))
    );
    /** The shadows of `theirs`, one by one and, of boxes that touch, as one around them all. */
    const othersAt = [
      ...others,
      ...togetherIn(others).map(
        (held): Shadowed => ({
          ...(held[0] as Shadowed),
          box: boxOfAll(held),
        })
      ),
    ];
    const groups = new Map<readonly Shadowed[], CheckBox>();
    /** The box in `theirs` around those it has for the boxes that `one` touches, and for its own. */
    const togetherAt = (one: Shadowed) => {
      const held = ownTogether.get(one);
      if (!held) {
        return;
      }
      const at =
        groups.get(held) ??
        boxAt(span(held.flatMap((each) => hostOf(each.n, each.box) ?? [])));
      groups.set(held, at);
      return at;
    };
    /** Whether a filter around `host` draws what is not read, which may be a shadow of all it holds. */
    const isInUnread = (host: Node) =>
      ancestors(theirs.nodes, host).some(
        (k) => otherOf.get(k)?.shadow.unsure === "held"
      );
    const isSeenAt = (other: Shadowed) =>
      other.shadow.unsure || uncoveredOf(acrossTheirs, other) !== undefined;
    /** Whether `theirs` has a shadow at `place`: one not known is as much as `unsureBy` away. */
    const isAt = (place: CheckBox, unsureBy = AT_PLACE) =>
      othersAt.some(
        (other) =>
          isAtEdges(
            other.box,
            place,
            other.shadow.unsure ? unsureBy : AT_PLACE
          ) && isSeenAt(other)
      );
    /** Whether `theirs` has a shadow where it may draw `n`, around that or boxes that touch there. */
    const isAtPlaceOf = (n: Node) => placesOf(n).some((place) => isAt(place));
    /** Whether `theirs` has a shadow around `host`, its box for `one`, or may have. */
    const isThere = (one: Shadowed, host: Node) => {
      const itsOwn = otherOf.get(host.i);
      if (others.length === 0 || (itsOwn && isSeenAt(itsOwn))) {
        return itsOwn !== undefined;
      }
      const isAsLarge = ({ box }: Shadowed) =>
        isSizedAs(box, host) || isSizedAs(box, one.box);
      const around = new Set(aroundTexts(one.n));
      const group = togetherAt(one);
      // Its box on the other side with the line around it, which a framed photo is read without.
      const framed = {
        height: host.height + one.box.height - one.n.height,
        width: host.width + one.box.width - one.n.width,
        x: host.x + one.box.x - one.n.x,
        y: host.y + one.box.y - one.n.y,
      };
      return (
        isAt(host, MOVED) ||
        isAt(framed, MOVED) ||
        others.some(
          (other) =>
            around.has(other.n) &&
            isAsLarge(other) &&
            !isOfAnother(other, one) &&
            isSeenAt(other)
        ) ||
        (group !== undefined && isAt(group)) ||
        isAtPlaceOf(one.n) ||
        isInUnread(host)
      );
    };
    /**
     * Whether `theirs` draws the shadow `css` at `host` as a line, where the box `n` has none: a
     * shadow no further out than one, or one with no blur in its colour; or as a box laid under it.
     */
    const isLineThere = (css: string, { n }: Shadowed, host: Node) => {
      const line = lookOf(stackOf(theirs.nodes, theirs.texts, host)).border;
      const isLined =
        line !== undefined &&
        lookOf(stackOf(mine.nodes, mine.texts, n)).border === undefined;
      const colour = shadowColourOf(css);
      if (!isSharp(css)) {
        return isLined && reachOf(css) <= LINE;
      }
      const { x, y } = offsetOf(css);
      const at = { ...boxOf(host), x: host.x + x, y: host.y + y };
      return (
        (isLined && sameColour(lineColourOf(line), colour)) ||
        acrossTheirs(at).some(
          (o) => sameColour(o.fill, colour) && isAtEdges(o, at, AT_PLACE)
        )
      );
    };
    /**
     * Whether what is pinned over `one`, `seen` where it is not, covers it now, and the one at
     * `host` is covered too: a dialog lies over the page in the design as it does in the build.
     */
    const isCoveredAsThere = (one: Shadowed, seen: SeenShadow, host: Node) => {
      const its = otherOf.get(host.i);
      return (
        its !== undefined &&
        shownOf(acrossTheirs, its) !== undefined &&
        isCovered(acrossMine, one, seen, true)
      );
    };
    /**
     * The shadow of `one`, as it is written, where it is seen and `theirs` has a box for it, its
     * `host`, and none there.
     */
    const lostAt = (one: Shadowed) => {
      const host = one.shadow.unsure ? undefined : hostOf(one.n, one.box);
      const seen =
        host && !isThere(one, host) ? uncoveredOf(acrossMine, one) : undefined;
      return host &&
        seen &&
        !isLineThere(seen.css, one, host) &&
        !isCoveredAsThere(one, seen, host)
        ? { css: seen.css, host }
        : undefined;
    };
    /** The shadow seen around `n`, as it is written. */
    const shadowOf = (n: Node): string | undefined => {
      const one = ownOf.get(n.i);
      return one && !one.shadow.unsure
        ? uncoveredOf(acrossMine, one)?.css
        : undefined;
    };
    /** Whether a shadow is seen around the box at `place`. */
    const isShadowedAt = (place: CheckBox) =>
      own.some(
        (one) =>
          isAtEdges(one.box, place, AT_PLACE) && shadowOf(one.n) !== undefined
      );
    /** What `one` is where `host` has it. */
    const movedTo = (host: Node, one: Shadowed) => ({
      ...one,
      box: outBy(host, one.off),
      n: host,
    });
    /** The colour `css` of `one` as it is seen above it: on `host`, where that is given. */
    const seenColourOf = (css: string, one: Shadowed, host?: Node) => {
      const at = host ? movedTo(host, one) : one;
      const behind = behindIn(host ? acrossTheirs : acrossMine, at)(0);
      return seenOver(fadedTo(css, at.n.opacity ?? 1), behind ?? "");
    };
    /** Whether the shadow of `one` would be seen around `host`. */
    const isSeenOn = (one: Shadowed, host: Node) =>
      seenThrough(acrossTheirs, movedTo(host, one), 1) !== undefined;
    return {
      hostOf,
      isAtPlaceOf,
      isSeenOn,
      isShadowedAt,
      lostAt,
      own,
      ownOf,
      placesOf,
      seenColourOf,
      shadowOf,
    };
  };
  /** Whether both pages say `what` of their shadows or rings: one read before these were does not. */
  const areRead = (what: "halo" | "shadow") =>
    [inDesign, inBuild].every((side) => recordsOf(side).some((r) => r[what]));
  const isShadowRead = areRead("shadow");
  const softIn = (side: Side): readonly Shadowed[] =>
    isShadowRead
      ? recordsOf(side).flatMap((r, i) =>
          r.shadow && (r.shadow.unsure || r.shadow.cast.length > 0)
            ? [
                {
                  box: boxOf(r),
                  n: side.nodes[i] as Node,
                  off: 0,
                  shadow: r.shadow,
                },
              ]
            : []
        )
      : [];
  const shadowsLost = shadowsOf(inDesign, inBuild, drawnByBuild, softIn);
  const shadowsAdded = shadowsOf(inBuild, inDesign, drawnInDesign, softIn);
  /** The design's texts and pictures that both have, in `n` of `side` or `n` itself. */
  const contentOf = (side: Side, n: Node) =>
    new Set(
      [...within(n.i, side.nodes)].flatMap((k) => {
        const o = side.nodes[k] as Node;
        const other = side.matched.get(k);
        return other === undefined || (o.text === "" && !isPicture(o))
          ? []
          : [side === inBuild ? other : k];
      })
    );
  /**
   * The design's pictures the build has no element for, by the build's picture that may be each:
   * the nearest to its place and size that is over it, or that it is over.
   */
  const matchPictures = () => {
    const free = D.filter((d) => isPicture(d) && !pair.has(d.i));
    const options = B.filter(
      (b) => isPicture(b) && !(taken.has(b.i) || addedToRow.has(b.i))
    ).flatMap((b) => {
      const places = drawnInDesign.placesOf(b);
      return free
        .filter((d) => places.some((p) => isOver(p, d) || isOver(d, p)))
        .map((d) => ({
          alike: Math.max(...places.map((p) => overlap(p, d))),
          b: b.i,
          d: d.i,
        }));
    });
    const byBuild = new Map<number, number>();
    const drawn = new Set<number>();
    for (const { b, d } of options.sort((x, y) => y.alike - x.alike)) {
      if (!(byBuild.has(b) || drawn.has(d))) {
        byBuild.set(b, d);
        drawn.add(d);
      }
    }
    return { byBuild, drawn };
  };
  /**
   * The boxes and the pictures the build draws and the design has not, on the layer around each:
   * the outermost alone, for all it holds that stands for nothing either. And the photo it shows on
   * what the design has without one, on the layer that is or that is of. What lies outside the
   * page is not of it. As with what is missing, nothing is said where the design may draw the same
   * in another way: what it draws and its pair does not show is what the build draws in a box of
   * its own, each for one of the build's.
   */
  const reportExtraBoxes = () => {
    const pictures = matchPictures();
    const page = D[0] as Node;
    const isBarePage = isPage(0) && page.fill === undefined;
    const lost = new Set(
      D.filter(
        (d) => isSeen(d) && d.text === "" && !pair.has(d.i) && !looked.has(d.i)
      )
    );
    // A text the build lacks is told already, whatever the build draws there.
    const untold = D.filter((d) => d.text !== "" && !pair.has(d.i));
    const listed = new Set<number>();
    // What the design draws and the build lacks, each taken for one of the build's.
    const used = new Set<number>();
    /**
     * Whether it is where a dialog's backdrop or the application's own background is, or beside the
     * page, which may scroll sideways to it. Under it, the build's page may be longer.
     */
    const isOffPage = (b: Node) =>
      isPageSized(b) ||
      (isBarePage &&
        !isPicture(b) &&
        b.border === undefined &&
        overlap(b, page) >= 1 - ALIKE) ||
      b.x + b.width <= 0 ||
      b.x >= page.width;
    /** Whether a line tells of `n`: itself, or its texts where the design has nothing of it. */
    const isToldOf = (n: Node) =>
      listed.has(n.i) ||
      ((bTexts[n.i]?.size ?? 0) > 0 &&
        [...within(n.i)].every((k) => !taken.has(k)));
    /**
     * Whether the design has the picture `b` as another, or as part of one. A photo over another
     * that is no layer's is what is seen of the two.
     */
    const isKnownPicture = (b: Node) =>
      pictures.byBuild.has(b.i) ||
      knownInRow.has(b.i) ||
      (b.ink === "none" && !draws(b)) ||
      drawnUnder(B, b).some(
        (o) =>
          isPicture(o) && sameBox(o, b) && (taken.has(o.i) || !isCovering(b, o))
      );
    /** Whether the design has something else at a place of `b`, which holds nothing of it. */
    const isDrawnInDesign = (b: Node, places: readonly CheckBox[]) =>
      places.some(
        (place) =>
          drawnInDesign.isPictureAt(b, place, pictures.drawn) ||
          untold.some((d) => isOver(wordsOf(d), place))
      );
    /**
     * Takes what the design has lost at a place of `b`, or, where `b` may have moved, one of its
     * size and looks elsewhere.
     */
    const takesLost = (
      b: Node,
      places: readonly CheckBox[],
      mayBeMoved: boolean
    ) => {
      const isFreeAt = (n: Node) =>
        !used.has(n.i) &&
        isPicture(n) === isPicture(b) &&
        places.some((place) => overlap(n, place) > 0.25);
      const isMoved = (n: Node) =>
        !used.has(n.i) &&
        (lost.has(n) ||
          (lostPictures.has(n.i) && isDrawing(n) === isDrawing(b))) &&
        isTwin(b, n);
      const d =
        [...lost].find(isFreeAt) ?? (mayBeMoved ? D.find(isMoved) : undefined);
      if (d) {
        used.add(d.i);
      }
      return d !== undefined;
    };
    /**
     * Whether the design has a line in the colour of the border of `b` that a side of `b` lies on,
     * lost there: cells may draw the line of a row between them.
     */
    const isFramed = (b: Node, places: readonly CheckBox[]) => {
      const line = lineColourOf(b.border);
      const isLine = (n: Node) =>
        [
          lineColourOf(n.border),
          ...(n.edged ?? []),
          Math.min(n.width, n.height) <= LINE ? n.fill : undefined,
        ].some((edge) => edge !== undefined && sameColour(edge, line));
      return D.some((d) => {
        const mine = B[pair.get(d.i) ?? -1];
        return (
          isLine(d) &&
          !(mine && stackOf(B, bTexts, mine).some(isLine)) &&
          places.some((place) => isAlongside(place, d))
        );
      });
    };
    /** The fill of `b`, where it is another colour than what is behind it. */
    const seenFillOf = (b: Node, places: readonly CheckBox[]) =>
      b.fill === undefined ||
      drawnInDesign.isUnseen({ ...b, border: undefined }, places)
        ? undefined
        : b.fill;
    /** Whether `b` has a soft shadow, and the design none there, nor a box that is told to lack it. */
    const isShadowedAlone = (b: Node) => {
      const one = shadowsAdded.ownOf.get(b.i);
      return (
        one !== undefined &&
        shadowsAdded.shadowOf(b) !== undefined &&
        shadowsAdded.hostOf(b, one.box) === undefined &&
        !shadowsAdded.isAtPlaceOf(b)
      );
    };
    /** Whether the design has `b` in another way or another place, which it then takes. */
    const takesKnown = (b: Node, places: readonly CheckBox[]) => {
      const holdsNone = contentOf(inBuild, b).size === 0;
      /** Whether `d` is of the layer the design draws at `place`, and no page. */
      const isOwn = (d: Node, place: CheckBox) => {
        const top = D.findLast((n) => isOver(place, n)) ?? d;
        return !isPage(layerOf(d)) && layerOf(top) === layerOf(d);
      };
      const isShadowed = isShadowedAlone(b);
      return (
        (!isShadowed && drawnInDesign.isUnseen(b, places)) ||
        places.some((place) =>
          drawnInDesign.isUnreadAt(place, (d) => isOwn(d, place))
        ) ||
        (isPicture(b)
          ? isKnownPicture(b)
          : D.some((d) =>
              places.some((place) => drawnInDesign.isBoxAt(b, place, d))
            )) ||
        (holdsNone && isDrawnInDesign(b, places)) ||
        // One a row is told to have too many is not one lost elsewhere that moved here.
        takesLost(b, places, holdsNone && !addedToRow.has(b.i)) ||
        (!(isPicture(b) || isShadowed) &&
          seenFillOf(b, places) === undefined &&
          (b.border === undefined || isFramed(b, places)))
      );
    };
    /** What the design has for the build's `k`: its pair, or that of what fills it. */
    const standsFor = (k: number) =>
      taken.get(k) ??
      [...within(k)]
        .filter((n) => sameBox(B[n] as Node, B[k] as Node))
        .flatMap((n) => taken.get(n) ?? [])[0];
    /** Whether `b` is drawn over the window, beside the page, and holds nothing of the design. */
    const isBesidePage = (b: Node, holder: number) => {
      const layer = layerOf(D[standsFor(holder) as number] as Node);
      return (
        !taken.has(holder) &&
        (isPage(layer) || D[layer]?.id === undefined) &&
        contentOf(inBuild, b).size === 0
      );
    };
    /** The design's element `b` is listed on: the box its nearest holder stands for. */
    const layerAround = (holder: number) => {
      const d = D[standsFor(holder) as number] as Node;
      const box = drawnWithBox.has(d.i)
        ? ancestors(D, d).find((k) => pair.get(k) === holder)
        : undefined;
      return layerOf(D[box ?? d.i] as Node);
    };
    const report = (b: Node, holder: number, places: readonly CheckBox[]) => {
      const at = layerAround(holder);
      const box = B[pair.get(at) ?? holder] as Node;
      const fill = seenFillOf(b, places);
      const shadow = shadowsAdded.shadowOf(b);
      const { place, what } = describedIn(b, box);
      const looks = isPicture(b)
        ? []
        : [
            ...(fill === undefined ? [] : [`fill ${fill}`]),
            ...(b.border === undefined ? [] : [`border ${b.border}`]),
            ...(shadow === undefined ? [] : [`shadow ${shadow}`]),
          ];
      listed.add(b.i);
      found.push({
        at,
        build: [place, ...looks].join(", "),
        buildAt: b.i,
        design: "",
        kind: "extra",
        what,
      });
    };
    /** The build's pictures told of on what the design has without one. */
    const told: Node[] = [];
    /**
     * Whether the design may show in another way the photo `b`, on what it has without one: as its
     * own picture, as one that is no other's or read nowhere, or as boxes and signs, all in one.
     */
    const isKnownPhoto = (b: Node, places: readonly CheckBox[]) => {
      const isIn = (n: CheckBox) => places.some((place) => isOver(n, place));
      const isPictureOf = (d: Node) => {
        const mine = B[pair.get(d.i) ?? -1];
        return (
          mine === b ||
          (!(mine && isPicture(mine)) &&
            places.some((place) => isOver(place, d)))
        );
      };
      return (
        D.some((d) => isPicture(d) && isPictureOf(d)) ||
        places.some(drawnInDesign.isUnreadIn) ||
        [...lost].some(isIn) ||
        untold.some((d) => isIn(wordsOf(d)))
      );
    };
    /** Says that the layer `own` is of shows the photo `b`, or that a part of it does. */
    const reportPhoto = (b: Node, own: number) => {
      const at = layerAround(own);
      const box = B[pair.get(at) ?? own] as Node;
      // The border it lost may be drawn by the picture.
      if (
        found.some(
          (f) => f.at === at && f.what === "border" && f.build === "none"
        )
      ) {
        return;
      }
      const isWhole = sameBox(b, box);
      const { place, what } = describedIn(b, box);
      const picture: Found = {
        at,
        build: isWhole ? sizeOf(b) : place,
        buildAt: b.i,
        design: "",
        kind: "extra",
        what: isWhole ? "its picture" : what,
      };
      told.push(b);
      found.push(picture);
      // A fill it is drawn in the place of is the same mistake.
      if (isWhole) {
        linkFill(at, "build", picture);
      }
    };
    /**
     * Whether `b`, which stands for something of the design's or was read together with it, shows a
     * photo the design has not there.
     */
    const isPhotoAdded = (b: Node) => {
      if (
        !showsPhoto(b) ||
        b.clipped === true ||
        isOffPage(b) ||
        told.some((o) => sameBox(o, b))
      ) {
        return false;
      }
      const places = drawnInDesign.placesOf(b);
      return !(
        isKnownPhoto(b, places) ||
        drawnInDesign.isUnseen(b, places) ||
        takesLost(b, places, true)
      );
    };
    const reportPhotoOf = (b: Node, holder: number | undefined) => {
      const own = standsFor(b.i) === undefined ? holder : b.i;
      if (own !== undefined && isPhotoAdded(b)) {
        reportPhoto(b, own);
      }
    };
    for (const b of B) {
      const around = ancestors(B, b);
      const holder = around.find((k) => standsFor(k) !== undefined);
      const isKept = taken.has(b.i) || readTogether.has(b.i);
      if (isKept) {
        reportPhotoOf(b, holder);
      }
      const isOne =
        !(isKept || isOffPage(b)) && mayBeExtraBox(b, isShadowedAlone);
      if (!isOne || holder === undefined || isBesidePage(b, holder)) {
        continue;
      }
      const isTold = [b.i, ...around.slice(0, around.indexOf(holder))].some(
        (k) => isToldOf(B[k] as Node)
      );
      // Where one is added to a row, the design has another of the row, or nothing.
      const places = addedToRow.has(b.i) ? [] : drawnInDesign.placesOf(b);
      if (!(isTold || takesKnown(b, places))) {
        report(b, holder, places);
      }
    }
  };
  reportExtraBoxes();

  /**
   * The layer drawn as the box of `d`: itself, else the first in it, as a shadow or a ring may be
   * on a wrapper, else the nearest around it.
   */
  const layerAt = (d: Node) => {
    const stack = stackOf(D, dTexts, d);
    const at = stack.indexOf(d);
    const isLayer = (n: Node) => n.id !== undefined;
    return (
      stack.slice(at).find(isLayer) ?? stack.slice(0, at).findLast(isLayer)
    )?.i;
  };
  /** How a line names the design's box `d`, which the build has as `b`. */
  const namedOn = (d: Node, b: Node) => {
    const layer = layerAt(d) ?? layerOf(d);
    const box = D[layer] as Node;
    if (box.id === undefined || isPage(layer)) {
      return;
    }
    if (layer === d.i || sameBox(box, d)) {
      return { at: layer, buildAt: b.i };
    }
    return isPartOf(d, layer) ? partOf(d, b) : undefined;
  };
  /** As large, side by side; or as high in one box, around as many words, as tabs are. */
  const isAlikeBeside = (n: Node, d: Node) =>
    isInLine(n, d) ||
    (n.parent === d.parent &&
      Math.abs(n.height - d.height) <= NEAR &&
      (dTexts[d.i]?.size ?? 0) > 0 &&
      dTexts[n.i]?.size === dTexts[d.i]?.size);
  /**
   * Tells `what` the two sides do not both draw around the design's box `d` and the build's `b`, once
   * for each layer or part, by `lost` and `added`, which hold all that the design and the build have.
   */
  const aroundTellerOf = (
    what: "ring" | "shadow",
    lost: ReturnType<typeof shadowsOf>,
    added: ReturnType<typeof shadowsOf>
  ) => {
    /**
     * Whether the build has it the other way round on another part alike beside `d`: which of them
     * has one, as the tab that is open, is a state.
     */
    const isOneState = (d: Node) => {
      const isShadowed = lost.shadowOf(d) !== undefined;
      return (
        layerAt(d) === undefined &&
        D.some((n) => {
          const isOther =
            n !== d &&
            n.tag === d.tag &&
            n.id === undefined &&
            layerOf(n) === layerOf(d) &&
            isAlikeBeside(n, d) &&
            (lost.shadowOf(n) !== undefined) !== isShadowed;
          const b = isOther ? lost.hostOf(n, boxOf(n)) : undefined;
          return b !== undefined && added.isShadowedAt(b) === isShadowed;
        })
      );
    };
    const told = new Set<string>();
    return (d: Node, b: Node, looks: Pick<Found, "build" | "design">) => {
      const on = namedOn(d, b);
      const key = `${on?.at} ${on && "part" in on ? on.part : ""}`;
      if (on && !told.has(key) && !isCutAway(d, b) && !isOneState(d)) {
        told.add(key);
        found.push({ ...on, ...looks, kind: "look", what });
      }
    };
  };
  /** What is told of whole: in what is missing, and in what is added or as large as the page. */
  const toldWhole = (() => {
    const toldAs = (kind: Found["kind"], of: "at" | "buildAt") =>
      new Set(found.filter((f) => f.kind === kind).map((f) => f[of]));
    const missing = toldAs("missing", "at");
    const added = toldAs("extra", "buildAt");
    const isIn = (
      nodes: readonly Node[],
      n: Node,
      those: ReadonlySet<number | undefined>
    ) => those.has(n.i) || ancestors(nodes, n).some((k) => those.has(k));
    return {
      isAdded: (b: Node) => isPageSized(b) || isIn(B, b, added),
      isMissing: (d: Node) => isIn(D, d, missing),
    };
  })();

  /**
   * The soft shadows that one side alone draws, each once, on the design's box that has it or that
   * the build gives it.
   */
  const compareShadows = () => {
    const tell = aroundTellerOf("shadow", shadowsLost, shadowsAdded);
    for (const one of shadowsLost.own) {
      const at = toldWhole.isMissing(one.n)
        ? undefined
        : shadowsLost.lostAt(one);
      if (at) {
        tell(one.n, at.host, { build: "none", design: at.css });
      }
    }
    for (const one of shadowsAdded.own) {
      const at = toldWhole.isAdded(one.n)
        ? undefined
        : shadowsAdded.lostAt(one);
      if (at) {
        tell(at.host, one.n, { build: at.css, design: "none" });
      }
    }
  };
  compareShadows();

  /**
   * The rings beside a border, or that a gap sets off from their box, as the one around the card that
   * is chosen: one that the other side lacks, or has in another colour or width, is told once, by
   * both. Nothing is said of a field's, nor of that of the box that frames one: it says where the
   * focus is.
   */
  const compareRings = () => {
    type Rings = ReturnType<typeof shadowsOf<Ringed>>;
    if (!areRead("halo")) {
      return;
    }
    const isDrawn = (r: ReadElement) =>
      (r.halo?.around ?? []).length > 0 ||
      Boolean(
        r.border ??
          r.ring ??
          r.halo?.line ??
          r.halo?.unsure ??
          r.edged ??
          r.fill ??
          r.unread
      );
    const drawnIn = (side: Side) =>
      atEdgesOf(
        recordsOf(side).flatMap((r, i) =>
          isDrawn(r) ? [{ ...boxOf(r), n: side.nodes[i] as Node, r }] : []
        )
      );
    const atDesign = drawnIn(inDesign);
    const atBuild = drawnIn(inBuild);
    const edgesOn = (side: Side) => (side === inDesign ? atDesign : atBuild);
    /**
     * The ring of `n`, as `r` has it: set off from its box, or beside a border, its own or that of a
     * box at its place.
     */
    const ringBeside = (side: Side, n: Node, r: ReadElement) => {
      const { halo, ring } = r;
      const setOff = setOffs.get(n);
      if (setOff) {
        return { ...setOff, side: "outside", unsure: halo?.unsure === true };
      }
      if (halo?.line) {
        const { line, side: at } = halo;
        // One with another around it was not read while the other page does not say of those.
        const isUnknown = !isAroundRead && (halo.around ?? []).length > 0;
        const unsure = halo.unsure ?? isUnknown;
        return { line, off: 0, side: at, unsure };
      }
      const isBeside =
        ring &&
        (ringedCells.has(n) ||
          facingGap.has(n) ||
          edgesOn(side)(r, lineWidthOf(ring.line) + NEAR).some(
            (o) => o.r !== r && o.r.border !== undefined
          ));
      return isBeside
        ? { ...ring, off: 0, unsure: r.behind?.includes("ring") === true }
        : undefined;
    };
    const ringedAt = (side: Side, n: Node, r: ReadElement): Ringed[] => {
      const ring = ringBeside(side, n, r);
      const colour = lineColourOf(ring?.line);
      if (!(ring && colour)) {
        return [];
      }
      const own = lineWidthOf(r.border);
      const width = lineWidthOf(ring.line);
      const { off } = ring;
      const isOneLine = off === 0 && sameColour(lineColourOf(r.border), colour);
      return [
        {
          box: outBy(r, ring.side === "inside" ? -width - own : off),
          colour,
          line: ring.line,
          n,
          off,
          shadow: {
            cast: [{ css: `0 0 0 ${width}px ${colour}`, seen: [1, 1, 1, 1] }],
            ...(ring.unsure && { unsure: "own" as const }),
          },
          total: width + (isOneLine ? own : 0),
        },
      ];
    };
    const ringedIn = (side: Side): readonly Ringed[] =>
      recordsOf(side).flatMap((r, i) =>
        ringedAt(side, side.nodes[i] as Node, r)
      );
    const lost = shadowsOf(inDesign, inBuild, drawnByBuild, ringedIn);
    const added = shadowsOf(inBuild, inDesign, drawnInDesign, ringedIn);
    if (lost.own.length + added.own.length === 0) {
      return;
    }
    const tell = aroundTellerOf("ring", lost, added);
    const bordersTold = new Set(
      found.filter((f) => f.what === "border").map((f) => f.at)
    );
    const isValued = (n: Node) => isField(n) || FIELDS.has(n.role ?? "");
    const fields = new Map(
      [inDesign, inBuild].map((side) => [side, side.nodes.filter(isValued)])
    );
    const isWordless = (side: Side, n: Node) => side.texts[n.i]?.size === 0;
    const isToggle = (n: Node) => TOGGLES.has(n.role ?? "");
    /**
     * Whether `n` is a field, the box that frames one, or a part of one, as the place of a digit. One
     * with the words of a toggle in it is what is chosen by that.
     */
    const isForField = (side: Side, n: Node) =>
      isValued(n) ||
      (isToggle(n) && isWordless(side, n) && n.height <= FRAME) ||
      (fields.get(side) ?? []).some((field) => {
        const isShown = field.words !== undefined || field.tag !== "input";
        const taller = n.height - field.height;
        if (!isShown || Math.abs(taller) > FRAME) {
          return false;
        }
        return (
          (isOver(n, field) && Math.abs(taller) <= AT_PLACE) ||
          (isOver(field, n) &&
            ancestors(side.nodes, field).includes(n.i) &&
            (!isToggle(field) || isWordless(side, n)))
        );
      });
    /** Whether `n` is a control, on which a ring that a gap sets off says where the focus is. */
    const isPressed = (n: Node) =>
      n.role === "tab" ||
      (n.height <= PRESSED_TALL && PRESSED.has(n.role ?? n.tag));
    const isOnPressed = (one: Ringed, host: Node, there?: Ringed) =>
      one.off > 0 && there?.off !== 0 && (isPressed(one.n) || isPressed(host));
    /** Whether `d` is as small as a toggle, and is a part of a component that says no role. */
    const isToggleSized = (d: Node) =>
      d.height <= FRAME && dTexts[d.i]?.size === 0 && layerAt(d) === undefined;
    /** Whether `theirs` draws the line beyond `one` around `host` by another box. */
    const isBeyondDrawn = ({ n }: Ringed, host: Node, theirs: Side) => {
      const line = beyondOf.get(n);
      return line !== undefined && isDrawnAround({ ...line, n }, host, theirs);
    };
    /**
     * What `theirs` has at `host`, its box for `one`: `alike` where it draws that ring, or a line that
     * looks like it, or may, else the ring that it has there, where it has one.
     */
    const thereOf = (
      one: Ringed,
      host: Node,
      theirs: Side,
      held: Rings,
      others: Rings
    ) => {
      const width = lineWidthOf(one.line);
      const places = [
        boxOf(host),
        ...(isOfSize(host, one.n, NEAR) ? [] : held.placesOf(one.n)),
      ];
      const near = [
        ...new Set(places.flatMap((at) => edgesOn(theirs)(at, width + NEAR))),
      ];
      const rings = near.flatMap(({ n }) => others.ownOf.get(n.i) ?? []);
      const seen = () => held.seenColourOf(one.colour, one);
      const isOfColour = (colour: string | undefined, at: Node) =>
        colour !== undefined &&
        (sameColour(colour, one.colour) ||
          sameColour(held.seenColourOf(colour, one, at), seen()));
      const isAlike =
        rings.some(
          (o) =>
            isOfColour(o.colour, o.n) &&
            Math.min(
              Math.abs(lineWidthOf(o.line) - width),
              Math.abs(o.total - one.total)
            ) <= 0.5
        ) ||
        near.some(({ n, r }) => {
          const its = others.ownOf.get(n.i);
          const isRing = (colour: string) =>
            [r.halo?.line ?? r.ring?.line, its?.line].some((of) =>
              sameColour(colour, lineColourOf(of))
            );
          const line = r.border ?? (its ? undefined : r.ring?.line);
          const isBorder =
            isOfColour(lineColourOf(line), n) &&
            (lineWidthOf(line) >= one.total - 0.5 ||
              (rings.length === 0 && bordersTold.size > 0 && isToldAt(one, n)));
          const isLarger = [r.width - host.width, r.height - host.height].every(
            (more) => Math.abs(more - 2 * width) <= NEAR
          );
          return (
            isBorder ||
            r.edged?.some((edge) => !isRing(edge) && isOfColour(edge, n)) ||
            r.unread?.some(
              (place) =>
                isAtEdges(place, host, width + NEAR) &&
                place.width > host.width &&
                isOfColour(place.fill, n)
            ) ||
            (isLarger && isOfColour(r.fill, n))
          );
        });
      // One in a gap that is seen is that gap, where the other side has the line beyond it.
      const isBeyond =
        rings.some(
          (o) =>
            sameBorder(beyondOf.get(one.n)?.line, o.line) ||
            sameBorder(beyondOf.get(o.n)?.line, one.line)
        ) || isBeyondDrawn(one, host, theirs);
      // One read as a border, as that of a row whose cells have its lines, is told of as that.
      const isToldAsBorder = near.some(
        ({ n, r }) => r.ring && !others.ownOf.has(n.i) && isToldAt(one, n)
      );
      return isAlike ||
        isBeyond ||
        isToldAsBorder ||
        isDrawnAround(one, host, theirs) ||
        near.some(({ r }) => r.halo?.unsure) ||
        rings.some((o) => o.shadow.unsure)
        ? ("alike" as const)
        : rings.find((o) => others.shadowOf(o.n) !== undefined);
    };
    /**
     * Whether `box` is around `b` as the ring of `one` is: by its gap, and that or its own border; or
     * as far off as a gap may be, by its fill in the ring's colour.
     */
    const isAround = (box: Node, b: Node, one: Ringed) => {
      const width = Math.max(lineWidthOf(one.line), lineWidthOf(box.border));
      if (isAtEdges(box, b, width + one.off + NEAR)) {
        return true;
      }
      const rim = sameColour(box.fill, one.colour)
        ? filledRimOf(box, inBuild)
        : Number.POSITIVE_INFINITY;
      return Number.isFinite(rim) && isAtEdges(box, b, rim + SET_OFF + NEAR);
    };
    /**
     * Whether a line says already that the ring of `one` is not the same between `d` and `b`: as a
     * border, as a cell's or that of a wrapper is, or as a box around it that the build adds in its
     * place.
     */
    const isToldOf = (one: Ringed, d?: Node, b?: Node) =>
      found.some(
        (f) =>
          (f.what === "border" &&
            (f.at === d?.i || (d !== undefined && f.at === layerAt(d))) &&
            [f.design, f.build].includes(one.line)) ||
          (f.kind === "extra" &&
            b !== undefined &&
            f.buildAt !== undefined &&
            f.buildAt !== b.i &&
            isAround(B[f.buildAt] as Node, b, one))
      );
    /**
     * Puts `one` into the line that tells of a cell's border at `d` with the ring `there` and `none`,
     * as the ring of a cell that has its lines another way is read: the line then says both. Whether
     * there was such a line.
     */
    const tellBoth = (one: Ringed, there: Ringed, d?: Node) => {
      const at = found.findIndex(
        (f) =>
          f.what === "border" &&
          f.at === d?.i &&
          [f.design, f.build].includes("none") &&
          [f.design, f.build].includes(there.line)
      );
      const told = found[at];
      if (!told) {
        return false;
      }
      const side = told.design === "none" ? "design" : "build";
      found[at] = { ...told, [side]: one.line };
      return true;
    };
    /** Whether a border is told of on the box of `one`, or on that of `n`, which has the other's. */
    const isToldAt = (one: Ringed, n: Node) => {
      const d = D[one.n.i] === one.n ? one.n : n;
      const at = layerAt(d) ?? layerOf(d);
      return bordersTold.has(at);
    };
    /** Whether `one` is a see-through hairline that is hardly seen over what is behind it. */
    const isFaint = (one: Ringed, held: Rings) => {
      const seen = held.seenColourOf(one.colour, one);
      const behind = held.seenColourOf("#00000000", one);
      return (
        lineWidthOf(one.line) <= 1 &&
        (channels(one.colour)[3] ?? 255) * (one.n.opacity ?? 1) < 255 &&
        isHardlySeen(seen, behind)
      );
    };
    const compare = (mine: Side, held: Rings, others: Rings) => {
      const theirs = otherThan(mine);
      const isComparedOn = (one: Ringed, host: Node) => {
        const { n } = one;
        const other = mine.nodes[theirs.matched.get(host.i) ?? -1];
        const [d, b] = designFirst(mine, [n, host]);
        return !(
          host.clipped ||
          isForField(theirs, host) ||
          isPage(d.i) ||
          isToggleSized(d) ||
          isPageSized(b) ||
          // What has moved to its place is the box of another, but for one paired with its words.
          (other &&
            other !== n &&
            !sameBox(other, n) &&
            !(
              isBareText(other) && ancestors(mine.nodes, other).includes(n.i)
            )) ||
          isToldOf(one, d, b) ||
          held.shadowOf(n) === undefined ||
          !held.isSeenOn(one, host) ||
          isFaint(one, held)
        );
      };
      /** The box `theirs` has for `one`, where that is a ring seen there and one that is compared. */
      const comparedAt = (one: Ringed) => {
        const { n } = one;
        const isWhole =
          mine === inDesign ? toldWhole.isMissing(n) : toldWhole.isAdded(n);
        if (isWhole || one.shadow.unsure || n.clipped || isForField(mine, n)) {
          return;
        }
        const host = held.hostOf(n, one.off > 0 ? boxOf(n) : one.box);
        return host && isComparedOn(one, host) ? host : undefined;
      };
      /** Whether the element held to that of `one` has the same ring, as most of a right build do. */
      const isSame = (one: Ringed) => {
        const other = others.ownOf.get(mine.matched.get(one.n.i) ?? -1);
        return other?.line === one.line;
      };
      for (const one of held.own) {
        const host = isSame(one) ? undefined : comparedAt(one);
        const there = host && thereOf(one, host, theirs, held, others);
        if (!host || there === "alike" || isOnPressed(one, host, there)) {
          continue;
        }
        const [d, b] = designFirst(mine, [one.n, host]);
        if (there && tellBoth(one, there, d)) {
          continue;
        }
        const [design, build] = designFirst(mine, [
          one.line,
          there?.line ?? "none",
        ]);
        tell(d, b, { build, design });
      }
    };
    compare(inDesign, lost, added);
    compare(inBuild, added, lost);
  };
  compareRings();

  /**
   * The design's texts the build lays over a field, or over the edge around it. What holds one there
   * may be as tall as the field and padded from its edge: such a text is found by its words.
   */
  const laidOver = new Set<number>();
  const markLaidOver = () => {
    for (const [di, bi] of pair) {
      const b = B[bi] as Node;
      if (
        D[di]?.text !== "" &&
        !isField(b) &&
        [...underTexts].some((f) => isOver(b, f))
      ) {
        laidOver.add(di);
      }
    }
  };
  markLaidOver();
  /**
   * Where the words of the design's field `d` are. A text it draws for a field reaches from where
   * its words start to its own end, which is at the left of words set at the right.
   */
  const lineOf = (d: Node): Node => {
    if (!d.words) {
      return d;
    }
    const { width, x } = d.words;
    if (isField(d)) {
      return { ...d, ...d.words };
    }
    return isAtRight(d)
      ? { ...d, width: x + width - d.x }
      : { ...d, width: d.x + d.width - x, x };
  };
  /**
   * Where the design draws an element: a field measured to its words, them, and a group the build
   * leaves out, what it holds.
   */
  const designPlaceOf = (di: number): Node => {
    const d = D[di] as Node;
    if (leftOut.has(di)) {
      return { ...d, ...boxAt(span(pairedKids(d).map(designPlaceOf))) };
    }
    return worded.has(di) ? lineOf(d) : d;
  };
  /**
   * Where the words of `b` are seen, as `d` draws them: each line around its own middle, as high as
   * the design's, so that another line height with the words in the same place is the same place.
   * As they are recorded where either record does not say how high a line is: an editor left open
   * through an update still sends such ones.
   */
  const seenWordsOf = (d: Node, b: Node): CheckBox => {
    const { height, width, x, y } = wordsOf(b);
    const mine = d.words?.line;
    const theirs = b.words?.line;
    if (mine === undefined || theirs === undefined) {
      return { height, width, x, y };
    }
    return {
      height: height + mine - theirs,
      width,
      x,
      y: y + (theirs - mine) / 2,
    };
  };
  /**
   * Where the words of `d` are in the build's field `b`: an input's or a select's line is held by
   * its middle however tall, and where the design draws a text its words are as wide as the
   * design's, but as they are seen where the build alone sets them at the right. A text area's lines start where the first is seen, and end as far from
   * the foot of its box as the design's: the field's own end shows nowhere, and may run under what
   * is laid over it.
   */
  const builtLineOf = (d: Node, b: Node): Node => {
    const mine = lineOf(d);
    const isWide = isField(mine) || (isAtRight(b) && !isAtRight(d));
    const width = isWide ? wordsOf(b).width : mine.width;
    const fromLeft = (line: CheckBox) =>
      isAtRight(b) ? line.x + line.width - width : line.x;
    if (isOneLineField(b)) {
      const { height, y } = wordsOf(b);
      const middle = y + height / 2;
      return {
        ...b,
        height: mine.height,
        width,
        x: fromLeft(wordsOf(b)),
        y: middle - mine.height / 2,
      };
    }
    const words = seenWordsOf(d, b);
    const { box, edge } = joined.get(d.i) ?? { box: mine, edge: words };
    const below = box.y + box.height - (mine.y + mine.height);
    const foot = edge.y + edge.height - below;
    const height = Math.max(0, foot - words.y);
    return { ...b, ...words, height, width, x: fromLeft(words) };
  };
  /** Whether what the design draws at `kids` is all on one line. */
  const onLine = (kids: readonly number[]) =>
    kids.every((k) =>
      kids.every((o) => onOneLine(designPlaceOf(k), designPlaceOf(o)))
    );
  /** The field in `kids`, or what holds it, where they are all on one line with it. */
  const fieldAmong = (kids: readonly number[]): number | undefined =>
    onLine(kids)
      ? (kids.find((k) => worded.has(k)) ?? kids.find((k) => between.has(k)))
      : undefined;
  /**
   * Where what holds the field in such a box would be: around what it holds, as in the design, and
   * as high as the field where all it holds is on the field's line. What the build has no element
   * for is as far from the sides of the box as in the design.
   */
  const heldPlaceOf = (d: Node, b: Node): Node => {
    const kids = pairedKids(d);
    const field = fieldAmong(kids);
    const mine = span(kids.map(designPlaceOf));
    const theirs = span(kids.map(placeOf));
    const around = placeAround(d, b, mine, theirs);
    if (field !== undefined) {
      const { height, y } = placeAround(
        d,
        b,
        span([designPlaceOf(field)]),
        span([placeOf(field)])
      );
      return { ...around, height, y };
    }
    const box = partsOfEdge.has(d.i) ? inJoined.get(d.i) : undefined;
    return box
      ? {
          ...around,
          width: d.width + b.width - box.width,
          x: d.x + b.x - box.x,
        }
      : around;
  };
  /**
   * The box in the build whose edge is that of the text `d`, which draws one itself: `b`, or a
   * wrapper at its place that is no other layer's.
   */
  const edgeAround = (d: Node, b: Node): Node =>
    builtAt(b, drawnFor(d, b)).find(draws) ?? b;
  /**
   * The box the words of a text `d` sit in. A build may hold a line's words in an inline element of
   * their own inside it, whose box ends where the words do. For a text that draws its own edge, as a
   * button does, it is the box that has that edge.
   */
  const lineBoxOf = (d: Node, b: Node): Node => {
    if (draws(d)) {
      return edgeAround(d, b);
    }
    const designAbove = new Set(
      ancestors(D, d).filter((k) => sameBox(D[k] as Node, d))
    );
    let at = b;
    for (;;) {
      const p = B[at.parent];
      const holder = p ? taken.get(p.i) : undefined;
      if (
        p?.kids.length !== 1 ||
        p.fill !== undefined ||
        p.border !== undefined ||
        !sameSet(bTexts[p.i] as Set<number>, bTexts[b.i] as Set<number>) ||
        (holder !== undefined && !designAbove.has(holder))
      ) {
        return at;
      }
      at = p;
    }
  };
  /**
   * Where the text `d` would be, drawn around the words the build shows in `b`: `b` itself where
   * both draw what is around them.
   */
  const seenAround = (d: Node, b: Node): Node =>
    draws(d) && draws(b)
      ? b
      : placeAround(d, b, span([wordsOf(d)]), span([seenWordsOf(d, b)]));
  /**
   * Where the build draws the text `d` it holds in `b`. Where neither side draws a box for the text,
   * its top and height are its words', whatever wraps them, but for words that wait outside the box
   * they are moved into. Its left is its words' too, where the design's text begins at its own left
   * edge: the padding before them in the build may be a wrapper's.
   */
  const ownPlaceOf = (d: Node, b: Node): Node => {
    const lines = lineBoxOf(d, b);
    if (draws(d) || draws(lines) || !isOver(seenWordsOf(d, b), lines)) {
      return lines;
    }
    const { height, y } = seenAround(d, b);
    const isAtStart =
      !(isCentred(d) || isAtRight(d) || isCentred(b) || isAtRight(b)) &&
      wordsOf(d).x - d.x <= NEAR;
    const x = isAtStart ? seenWordsOf(d, b).x : lines.x;
    return { ...lines, height, width: lines.x + lines.width - x, x, y };
  };
  /** Whether what `k` shows is one line of words, or lines each in an element of its own. */
  const isOnOneLine = (k: number): boolean => {
    const n = D[k] as Node;
    const b = B[pair.get(k) as number] as Node;
    return n.text === ""
      ? pairedKids(n).every(isOnOneLine)
      : isField(b) ||
          [n, b].every((of) => wordsOf(of).height <= of.fontSize * 1.8 + NEAR);
  };
  /**
   * Whether the build's element of the text `di` is more than the text, which is where its words
   * are: it is the box too, or holds a picture that the design draws beside the text.
   */
  const isAtItsWords = (di: number) => {
    const { kids } = D[di] as Node;
    return (
      drawnWithBox.has(di) ||
      (kids.length === 0 &&
        [...within(pair.get(di) as number)].some(
          (k) => taken.has(k) && taken.get(k) !== di && isPicture(B[k] as Node)
        ))
    );
  };
  /**
   * Where the words of the text `d` are in `b`, which is more than the text. How far the room of
   * words that break into lines reaches is seen nowhere: it is as far as the design's.
   */
  const wordsPlaceOf = (d: Node, b: Node): Node => {
    const theirs = wordsOf(b);
    if (isOnOneLine(d.i)) {
      return { ...b, ...theirs };
    }
    const ours = wordsOf(d);
    return {
      ...b,
      ...theirs,
      width: theirs.width + d.width - ours.width,
      x: theirs.x - (ours.x - d.x),
    };
  };
  /**
   * Where the build draws a design element: its pair, or for a text, the box its words sit in, or
   * the edge of a field that is its own box, or what a group it leaves out holds.
   */
  const placeOf = (di: number): Node => {
    const d = D[di] as Node;
    const b = B[pair.get(di) as number] as Node;
    if (leftOut.has(di)) {
      return { ...b, ...boxAt(span(pairedKids(d).map(placeOf))) };
    }
    if (worded.has(di)) {
      return builtLineOf(d, b);
    }
    if (d.text === "" || d.text === BLANK) {
      return between.has(di) || partsOfEdge.has(di)
        ? heldPlaceOf(d, b)
        : (joined.get(di)?.edge ?? b);
    }
    if (joined.has(di)) {
      return joined.get(di)?.edge as Node;
    }
    if (laidOver.has(di)) {
      return seenAround(d, b);
    }
    if (b.words && isAtItsWords(di)) {
      return wordsPlaceOf(d, b);
    }
    return ownPlaceOf(d, b);
  };

  // Sizes the design fixes.
  const grew = new Map<number, boolean>();
  /** The build's element a layer's size is held to: what a field's box holds has its own. */
  const sizedAs = (di: number) =>
    between.has(di) && !inJoined.has(di) && !labels.has(di)
      ? (B[pair.get(di) as number] as Node)
      : placeOf(di);
  /** The build's element whose size the line `f` tells: a part of a layer's drawing has no pair. */
  const sizeToldBy = (f: Found) =>
    f.part === undefined || pair.has(f.at)
      ? sizedAs(f.at)
      : (B[f.buildAt ?? -1] as Node);
  /** Whether a text is a field its words do not size: its own box, or one that shows none. */
  const isOwnBox = (d: Node) =>
    !worded.has(d.i) && (joined.has(d.i) || d.text === BLANK);
  /**
   * Whether a photo or its frame is as large as the design's but for the line of the frame, which is
   * told by itself: it is so inside that line, or out to it. A side of the line that is as wide as
   * the design's, or is told of, says so; one that nobody sees is told of by nothing but the size.
   */
  const isSizedInFrame = (d: Node, b: Node) => {
    const around = frameAround.get(d.i);
    if (!(around || framing.has(d.i))) {
      return false;
    }
    const outer = around ? (B[pair.get(around.i) ?? -1] ?? b) : b;
    const isFilled = outer === b || isOfSize(placeInside(outer), b, NEAR);
    return (
      isWidthTold(around ?? d, outer) &&
      (isOfSize(placeInside(d), placeInside(b), NEAR) ||
        (isFilled && isOfSize(around ?? d, outer, NEAR)))
    );
  };
  /** Lists the size the build's `b` has for the design's `d`, once. */
  const listSize = (d: Node, b: Node) => {
    if (!found.some((f) => f.at === d.i && f.kind === "size")) {
      found.push({
        at: d.i,
        build: sizeOf(b),
        buildAt: b.i,
        design: sizeOf(d),
        kind: "size",
        what: "size",
      });
    }
  };
  const compareSizes = () => {
    for (const [di] of pair) {
      const d = designPlaceOf(di);
      const b = sizedAs(di);
      // A field measured to its words is as large as its box, which is what grew.
      grew.set(
        di,
        !worded.has(di) &&
          (Math.abs(d.width - b.width) > NEAR ||
            Math.abs(d.height - b.height) > NEAR)
      );
      const isSizedByWords = d.text !== "" && !isOwnBox(d);
      if (
        d.id === undefined ||
        isSizedByWords ||
        inJoined.has(di) ||
        inRims.has(di)
      ) {
        continue;
      }
      const layer = layers[d.id];
      const leaf = d.kids.length === 0;
      const fixedW =
        typeof layer?.width === "number" || (leaf && layer?.width !== "fill");
      // The space over and under a field is measured from its line, so its box says how high it is.
      const fixedH =
        typeof layer?.height === "number" ||
        (leaf && layer?.height !== "fill") ||
        fieldBoxes.has(di);
      if (
        ((fixedW && Math.abs(d.width - b.width) > NEAR) ||
          (fixedH && Math.abs(d.height - b.height) > NEAR)) &&
        !isSizedInFrame(d, b)
      ) {
        listSize(d, b);
      }
    }
  };
  compareSizes();

  /**
   * Whether the size of the layer `d` along an axis is that of what it holds and its padding: it
   * hugs that, or has no size of its own and no layer around it that stretches it.
   */
  const isHugging = (d: Node, len: "width" | "height"): boolean => {
    const size = layers[d.id ?? ""]?.[len];
    if (size !== undefined) {
      return size === "hug";
    }
    const outer = D[d.parent];
    const around = layers[outer?.id ?? ""];
    const direction = directionOf(around);
    if (!(outer && direction)) {
      return false;
    }
    const isAcross = (direction === "row") === (len === "height");
    const isStretched =
      isAcross && (around?.crossAlign ?? "stretch") === "stretch";
    // One stretched alone in a layer is as large as that has room for.
    return !isStretched || (outer.kids.length === 1 && isHugging(outer, len));
  };
  /** How much larger the build's `b` is than the design's `d`. */
  const growthOf = (d: CheckBox, b: CheckBox, len: Length) => b[len] - d[len];
  const isScaled = (d: CheckBox, b: CheckBox, len: Length, times: number) =>
    Math.abs(d[len] * times - b[len]) <= NEAR;
  /** Whether the words in the layer of `d` say how much larger it is, by their size or their face. */
  const isSizedByWordsIn = ({ b, d }: PartPair, len: Length) => {
    const texts = [...(dTexts[layerOf(d)] ?? [])].flatMap((t) => {
      const [mine, theirs] = [D[t], B[pair.get(t) ?? -1]];
      return mine && theirs ? [[mine, theirs] as const] : [];
    });
    const grown = texts.map(([mine, theirs]) =>
      Math.abs(growthOf(wordsOf(mine), wordsOf(theirs), len))
    );
    const most = grown.reduce((sum, by) => sum + by, 0);
    return (
      (most > 0.5 && Math.abs(growthOf(d, b, len)) <= most + NEAR) ||
      texts.some(
        ([mine, theirs]) =>
          !sameFace("size", String(mine.fontSize), String(theirs.fontSize)) &&
          isScaled(d, b, len, theirs.fontSize / mine.fontSize)
      )
    );
  };
  /** Whether `d` fills its holder from side to side, and as far along it as a value says. */
  const isBarIn = ({ b, d }: PartPair, len: Length) => {
    const across = len === "width" ? "height" : "width";
    const holder = ancestors(D, d)
      .map((k) => D[k] as Node)
      .find(isSeen);
    return (
      holder !== undefined &&
      (dTexts[d.i]?.size ?? 0) === 0 &&
      Math.abs(growthOf(d, b, across)) <= NEAR &&
      Math.abs(growthOf(d, holder, across)) <= NEAR &&
      Math.max(d[len], b[len]) >= d[across]
    );
  };
  /** Whether another element of `side` is there, as large as `n`, that may be what shows it. */
  const isShownAsLarge = (side: Side, at: Node, n: Node) =>
    side.nodes.some(
      (o) =>
        (draws(o) || o.edged || o.unread) &&
        !side.matched.has(o.i) &&
        isAtMiddle(o, at, AT_PLACE) &&
        isOfSize(o, n, NEAR)
    );
  /** Whether what is recorded of the part is as large as what is seen of it, on both sides. */
  const isSizeRead = ({ b, built, d, stack }: PartPair) => {
    if (isControl(d) || isControl(b) || isPicture(d) !== isPicture(b)) {
      return false;
    }
    if (isPicture(d)) {
      // One of another shape is another picture, and a photo may be cut to what is around it.
      const box = D[layerOf(d)] as Node;
      const isCut =
        isPhoto(d) && insetsOf(box, span([d])).some((o) => o < NEAR);
      const [wide, high] = [b.width / d.width, b.height / d.height];
      return (
        !(
          isCut ||
          isOfSize(d, { ...b, height: d.height }, NEAR) ||
          isOfSize(d, { ...b, width: d.width }, NEAR)
        ) &&
        d.cutOut === b.cutOut &&
        isPhoto(d) === isPhoto(b) &&
        Math.abs(wide / high - 1) <= 0.1
      );
    }
    return !(
      [...stack, ...built].some((n) => n.edged || n.unread) ||
      !(shownBy(D, stack).isDrawn && shownBy(B, built).isDrawn) ||
      isShownAsLarge(inBuild, b, d) ||
      isShownAsLarge(inDesign, d, b)
    );
  };
  /**
   * Whether something alike goes on where the part `n`, drawn with `stack`, ends on the way of
   * `len`, so where that is cannot be seen: the filled cells of a row, whatever share each has.
   */
  const isCarriedOn = (
    { nodes }: Side,
    n: Node,
    stack: readonly Node[],
    len: Length
  ) => {
    const shown = shownBy(nodes, stack);
    return nodes.some(
      (o) =>
        draws(o) &&
        !stack.includes(o) &&
        isNextTo(o, n, len) &&
        (o.border === undefined
          ? sameColour(shownBy(nodes, [o]).seen, shown.seen)
          : sameBorder(o.border, shown.border))
    );
  };
  /** How long `n` is with the lines that what is around it draws along its two ends. */
  const lengthWithLines = (nodes: readonly Node[], n: Node, len: Length) => {
    const ends = len === "width" ? [1, 3] : [0, 2];
    const lines = ends.map((side) =>
      Math.max(
        0,
        ...nodes
          .filter((o) => o !== n && o.border !== undefined && isOver(n, o))
          .map((o) => {
            const wide = Number.parseFloat(o.border ?? "0");
            const space = insetsOf(o, span([n]))[side] as number;
            return Math.abs(space - wide) <= 0.5 ? wide : 0;
          })
      )
    );
    return lines.reduce((sum, wide) => sum + wide, n[len]);
  };
  /** Whether the part is seen to be another length: where it ends shows, and is not its line's. */
  const isLengthSeen = ({ b, built, d, stack }: PartPair, len: Length) =>
    isPicture(d) ||
    !(
      isCarriedOn(inDesign, d, stack, len) ||
      isCarriedOn(inBuild, b, built, len) ||
      Math.abs(lengthWithLines(D, d, len) - lengthWithLines(B, b, len)) <= NEAR
    );
  /** The parts whose size is another one, each with the line that says so where there is one. */
  const resized = new Map<number, Found | undefined>();
  /** Whether what is lost or added in the layer of `d`, or of another size, leaves it other room. */
  const isRoomLeft = ({ b, d }: PartPair, len: Length) => {
    const layer = layerOf(d);
    return (
      found.some(
        (f) =>
          (f.kind === "missing" || f.kind === "extra") &&
          under(f.at, layer) &&
          !under(f.at, d.i)
      ) ||
      [...parts, ...boxedWords].some(
        (o) =>
          layerOf(o.d) === layer &&
          o.d[len] < d[len] &&
          Math.abs(growthOf(o.d, o.b, len) + growthOf(d, b, len)) <= NEAR
      )
    );
  };
  /**
   * Whether what is around a part, `n` in the design, grew by as much as it did, or as many times, or
   * by as much as gives one of several this share.
   */
  const isGrownWith = ({ b, d }: PartPair, n: Node, len: Length) => {
    const m =
      parts.find((o) => o.d === n)?.b ?? (B[pair.get(n.i) ?? -1] as Node);
    const around = m === undefined ? 0 : growthOf(n, m, len);
    const own = growthOf(d, b, len);
    // One of several that share the room has more of what is added than of the room: the gaps stay.
    const share = around * Math.min(1, (d[len] / n[len]) * 1.5);
    return (
      Math.abs(around) > NEAR &&
      (Math.abs(around - own) <= NEAR ||
        isScaled(d, b, len, m[len] / n[len]) ||
        (around > 0 === own > 0 && Math.abs(own) <= Math.abs(share) + NEAR))
    );
  };
  /**
   * What says already that a part is larger or smaller along `len`: the line about what it is in,
   * or nothing for what follows from a size no line is about. Undefined where nothing does.
   */
  const sizedWith = (
    part: PartPair,
    len: Length
  ): { readonly line?: Found } | undefined => {
    const { b, d } = part;
    if (
      Math.abs(growthOf(d, b, len)) <= NEAR ||
      !isLengthSeen(part, len) ||
      isSizedByWordsIn(part, len) ||
      isBarIn(part, len) ||
      isRoomLeft(part, len)
    ) {
      return {};
    }
    const layer = layerOf(d);
    const around = ancestors(D, d);
    for (const k of around.slice(0, around.indexOf(layer) + 1)) {
      const n = D[k] as Node;
      const line =
        resized.get(k) ?? found.find((f) => f.at === k && f.kind === "size");
      const isItsOwn = k === layer ? !isHugging(n, len) : resized.has(k);
      if ((line || isItsOwn) && isGrownWith(part, n, len)) {
        return line ? { line } : {};
      }
    }
  };
  /** Lists the parts of components that are larger or smaller, but for what says so already. */
  const comparePartSizes = () => {
    for (const part of [...parts, ...boxedWords]) {
      const { b, d } = part;
      const isSame = isOfSize(d, b, NEAR);
      if (isSame || !isSizeRead(part) || isHidden(B, b, part.built)) {
        continue;
      }
      const causes = [sizedWith(part, "width"), sizedWith(part, "height")];
      const cause = causes.find((c) => c?.line)?.line;
      if (causes.every((c) => c !== undefined) && !cause) {
        resized.set(d.i, undefined);
        continue;
      }
      const line: Found = {
        ...partOf(d, b),
        build: sizeOf(b),
        design: sizeOf(d),
        kind: "size",
        what: "size",
        ...(causes.every((c) => c !== undefined) && { cause }),
      };
      found.push(line);
      resized.set(d.i, line);
    }
  };
  comparePartSizes();
  const [ofDesign, ofBuild] = [
    layoutIn(D, inSight.design),
    layoutIn(B, inSight.build),
  ];
  /**
   * The free sides of a group the build leaves out, `dIn` the space around what it holds: one
   * that is as large as what it holds, but for its padding, hands out no space.
   */
  const freeOfGroup = (d: Node, dIn: readonly number[]) => {
    const free = freeSides(layers[d.id ?? ""]);
    const handsOut = (side: number) => {
      const opposite = (side + 2) % 4;
      const space = dIn[side] as number;
      return (
        space > NEAR &&
        !isHugging(d, side % 2 === 0 ? "height" : "width") &&
        (free.has(opposite) || space > (dIn[opposite] as number) + NEAR)
      );
    };
    return new Set([...free].filter(handsOut));
  };
  /** The build's elements of `kids`, with those of what the groups it leaves out hold. */
  const builtOf = (kids: readonly number[]): number[] =>
    kids.flatMap((k) =>
      leftOut.has(k)
        ? builtOf(pairedKids(D[k] as Node))
        : [pair.get(k) as number]
    );
  /**
   * The free sides of a stack around `kids`: what it holds from its start leaves its end free, but
   * where it is as large as they are in both the design and the build. So it is in the build alone
   * where the design's is as high as what is beside it and the build's has more space than that.
   */
  const freeOfStack = (d: Node, kids: readonly number[]) => {
    const free = freeSides(layers[d.id ?? ""]);
    const b = B[pair.get(d.i) as number] as Node;
    const held = new Set(kids);
    const isOutgrown = () =>
      Boolean(d.spare) &&
      ofDesign.isLastIn(d, 2, held) &&
      (insetsOf(asBuilt(b), span(kids.map(placeOf)))[2] as number) >
        (insetsOf(d, span(kids.map(designPlaceOf)))[2] as number) + NEAR;
    const isHeldAt = (side: End) =>
      free.has(side) &&
      !free.has((side + 2) % 4) &&
      (ofDesign.endsWith(d, side, held) || (side === 2 && isOutgrown())) &&
      ofBuild.endsWith(b, side, new Set(builtOf(kids))) &&
      !(
        side === 2 &&
        ofBuild.isPlaced(B[pair.get(lastAmong(kids)) as number] as Node)
      );
    for (const side of ([1, 2] as const).filter(isHeldAt)) {
      free.delete(side);
    }
    return free;
  };
  /** Whether `height` is more than one line of the words of `n` takes. */
  const isOverOneLine = (n: Node, height = wordsOf(n).height) =>
    height > n.fontSize * 1.8;
  /** Whether as many lines of the text `d` are seen in the build. */
  const keepsLines = (d: Node) => {
    const count = lineCountOf(d, D);
    return (
      count !== undefined &&
      count === lineCountOf(B[pair.get(d.i) as number] as Node, B)
    );
  };
  /**
   * The sides whose space the layout leaves free. A text ends where its words end, which another
   * face moves: the side after it is free, and the side before it when it is not set at its
   * start. One higher than a line leaves its bottom free, but where it stands on several and as
   * many of them are seen in the build.
   */
  const freeOf = (d: Node, kids: number[], du: Span, dIn: number[]) => {
    const layer = layers[d.id ?? ""];
    const free = leftOut.has(d.i) ? freeOfGroup(d, dIn) : freeOfStack(d, kids);
    const inner = d.width - (dIn[1] ?? 0) - (dIn[3] ?? 0) - 1;
    // A text narrower than its line may be centred by its parent's alignment; a field's words start
    // where its own padding puts them.
    const stacked =
      layer?.type === "row" ||
      layer?.type === "column" ||
      layer?.type === "page";
    const isWorded = (n: Node) =>
      n.text !== "" && (n.text !== BLANK || worded.has(n.i));
    const touching = (side: number) =>
      kids.map(designPlaceOf).filter((n) => {
        const edge = [n.y, n.x + n.width, n.y + n.height, n.x][side] as number;
        const of = [du.top, du.right, du.bottom, du.left][side] as number;
        return isWorded(n) && Math.abs(edge - of) <= 1;
      });
    if (touching(1).length > 0) {
      free.add(1);
    }
    if (!stacked && touching(3).some((n) => n.width < inner && !isField(n))) {
      free.add(3);
    }
    // A text in a box of its own, as a button's, is as high as its padding makes it. What is in a
    // row is held across it too, on the side it moved from.
    const heightOf = (n: Node) =>
      (draws(n) && (sameBox(n, d) || d.flow !== "row") ? wordsOf(n) : n).height;
    const isWrapped = (n: Node) => isOverOneLine(n, heightOf(n));
    const wrapped = touching(2).filter(isWrapped);
    // One the layout makes higher than its words says where they end no more than one line does.
    const isHeld = wrapped.some(
      (n) => isOverOneLine(n) && keepsLines(n) && (draws(n) || !n.spare)
    );
    // One line in a higher box says nothing of that bottom beside a text that holds it.
    if (wrapped.length > 0 && !(isHeld && wrapped.every(keepsLines))) {
      free.add(2);
    }
    return new Set([...free, ...freeOfLeftOut(kids, du)]);
  };
  /**
   * The sides whose space the groups of `kids` the build leaves out say is free, where one holds
   * what is nearest that side of `du`, the span of them all.
   */
  const freeOfLeftOut = (kids: readonly number[], du: Span) =>
    kids
      .filter((k) => leftOut.has(k))
      .flatMap((k) => {
        const off = insetsOf(boxAt(du), span([designPlaceOf(k)]));
        return [...freeIn(k)].filter((side) => (off[side] as number) <= 1);
      });
  /** The sides of what the group `k`, which the build leaves out, holds whose space is free. */
  const freeIn = (k: number): Set<number> => {
    const d = D[k] as Node;
    const kids = pairedKids(d);
    const du = span(kids.map(designPlaceOf));
    return freeOf(d, kids, du, insetsOf(d, du));
  };
  /**
   * What says how high `kids`, drawn in such a box, sit in it: the field in them where they are all
   * on one line, else the first from the top, as the gaps hold the rest to it.
   */
  const lineAmong = (kids: readonly number[]): number | undefined => {
    const at = onLine(kids)
      ? fieldAmong(kids)
      : [...kids].sort((p, q) => designPlaceOf(p).y - designPlaceOf(q).y)[0];
    return at !== undefined && between.has(at)
      ? lineAmong(pairedKids(D[at] as Node))
      : at;
  };
  /** Lists the space inside `at`, on `side`, that the build's `buildAt` has another value of, as they read. */
  const listInset = (
    at: number,
    buildAt: number,
    side: number,
    [design, build]: readonly [number, number],
    more: Pick<Found, "left" | "of"> = {}
  ) => {
    if (round(design) === round(build)) {
      return;
    }
    found.push({
      at,
      build: round(build),
      buildAt,
      design: round(design),
      kind: "inset",
      side,
      ...more,
      what: `inset ${SIDE_NAMES[side]}`,
    });
  };
  /**
   * Lists the space beside `k`, which the build has `off` further along `way` in the box `at`, where
   * nothing listed on that box tells of the same move or of the same edge.
   */
  const listMoved = (
    { at, mine, theirs }: { at: number; mine: Node; theirs: Node },
    way: Way,
    { isAtEnd, k, off }: Moved
  ) => {
    if (Math.abs(off) <= NEAR) {
      return;
    }
    const end = (way.start + 2) % 4;
    const { mine: drawn, theirs: made } = isWordsOnly(D[k] as Node)
      ? seenPlacesOf(k)
      : placesOf(k);
    const spaces = insetsOf(mine, span([drawn]));
    const built = insetsOf(asBuilt(theirs), span([made]));
    const movedOn = (edge: number) =>
      (built[edge] as number) - (spaces[edge] as number);
    // Words set at the right are held there, but in a row that has the room left after them.
    const isHeldAtRight =
      way === HORIZONTAL &&
      isWordsOnly(D[k] as Node) &&
      isAtRight(D[k] as Node) &&
      (spaces[end] as number) < (spaces[way.start] as number) &&
      Math.abs(movedOn(end)) > NEAR;
    // One of another size may be off its middle with only its far side at another place.
    const side =
      isAtEnd || isHeldAtRight || Math.abs(movedOn(way.start)) <= NEAR
        ? end
        : way.start;
    // As far from that side as in the design, it has no other space there to tell.
    if (Math.abs(movedOn(side)) <= NEAR) {
      return;
    }
    const isLaidOut = directionOf(layers[D[at]?.id ?? ""]) !== undefined;
    const isTold = found.some((f) => {
      if (f.at !== at) {
        return false;
      }
      // Where the layout is not known, any space listed may be the same move.
      if (!isLaidOut && geometric.has(f.kind)) {
        return true;
      }
      const moved = Number(f.build) - Number(f.design);
      return (
        (f.side === way.start || f.side === end) &&
        Math.abs(moved - movedOn(f.side)) <= NEAR
      );
    });
    if (!isTold) {
      listInset(
        at,
        pair.get(k) as number,
        side,
        [spaces[side] as number, built[side] as number],
        { of: k }
      );
    }
  };
  /**
   * How high a field's words, or what sits on their line, are in a box: `mine` in the design's `d`
   * and `theirs` in the build's `b`.
   */
  const compareLine = (d: Node, b: Node, mine: Node, theirs: Node) => {
    const lineIn = (n: Node, box: Node) =>
      isOneLineField(theirs)
        ? n.y + n.height / 2 - (box.y + box.height / 2)
        : n.y - box.y;
    if (Math.abs(lineIn(mine, d) - lineIn(theirs, b)) > NEAR) {
      listInset(d.i, b.i, 0, [mine.y - d.y, theirs.y - b.y]);
    }
  };
  /**
   * The space over the words of a field that is its own box in the design, `d`, and on the side they
   * are set at, in the build's `edge` of its field `b`: an element around it, or the field itself.
   * Words centred in both are held by their middle, and what is told is the design's space at their
   * left and how far the middle is from its place.
   */
  const compareWords = (d: Node, b: Node, edge: Node) => {
    const mine = lineOf(d);
    const theirs = builtLineOf(d, b);
    const [spaces, built] = [
      insetsOf(d, span([mine])),
      insetsOf(edge, span([theirs])),
    ];
    const side = isAtRight(d) ? 1 : 3;
    const space = spaces[side] as number;
    const middleOf = (sides: readonly number[]) =>
      ((sides[3] as number) - (sides[1] as number)) / 2;
    const off =
      isCentred(d) && isCentred(b)
        ? middleOf(built) - middleOf(spaces)
        : (built[side] as number) - space;
    if (Math.abs(off) > NEAR) {
      listInset(d.i, edge.i, side, [space, space + off]);
    }
    compareLine(d, edge, mine, theirs);
  };
  /**
   * How high what sits beside the field `at` in `d` is in their box: from its foot where `d` aligns
   * it there, else from its top. What moved with the field's line is listed on that line, and what
   * moved together once.
   */
  const compareBeside = (d: Node, kids: readonly number[], at: number) => {
    const field = lineAmong([at]) as number;
    const one = joined.get(field);
    if (!one) {
      return;
    }
    const free = freeSides(layers[d.id ?? ""]);
    const isAtFoot = free.has(0) && !free.has(2);
    const box = {
      at: fieldBoxes.has(d.i) ? d.i : layerOf(one.box),
      mine: one.box,
      theirs: one.edge,
    };
    const offOf = (k: number) =>
      movedIn(box, { mine: designPlaceOf(k), theirs: placeOf(k) }, VERTICAL, [
        isAtFoot ? END : START,
      ]);
    const line = offOf(field);
    for (const k of kids.filter((kid) => kid !== at)) {
      const off = offOf(k);
      if (Math.abs(off - line) > NEAR) {
        listMoved(box, VERTICAL, { isAtEnd: isAtFoot, k, off });
      }
    }
  };
  /** Where the design and the build draw the element `di`. */
  const placesOf = (di: number): Places => ({
    mine: designPlaceOf(di),
    theirs: placeOf(di),
  });
  /** Where the box `di` is around what it holds: a cell of a grid in its own place in the build. */
  const boxPlacesOf = (di: number): Places => {
    const { mine, theirs } = placesOf(di);
    const b = B[pair.get(di) as number] as Node;
    return { mine, theirs: cellsAsBuilt.get(b) ?? theirs };
  };
  /** `d` and the boxes around it, up to the nearest one that is seen. */
  const seenAroundOf = (d: Node): readonly number[] => {
    const around = [d.i, ...holdersOf(d)].filter((k) => !leftOut.has(k));
    const seen = around.findIndex((k) => !isBare(D[k] as Node));
    return seen < 0 ? around : around.slice(0, seen + 1);
  };
  /** The place of all of `kids` together, a group that draws nothing being where what it holds is. */
  const drawnPlacesOf = (kids: readonly number[]): Places => {
    const places = kids.map((k) => {
      const d = D[k] as Node;
      const held = d.text === "" && !isOfField(k) ? pairedKids(d) : [];
      return held.length > 0 && isBare(d) ? drawnPlacesOf(held) : placesOf(k);
    });
    return {
      mine: boxAt(span(places.map((at) => at.mine))),
      theirs: boxAt(span(places.map((at) => at.theirs))),
    };
  };
  /**
   * Whether what is drawn of `kids` is as far from `side` of a box as in the design: of `d`, or of
   * one around it up to the box that is seen, for the padding of a group that draws nothing may
   * stand for that of the box around it. One that scrolls may end where `d` does, which is asked of
   * the end of a stack alone.
   */
  const isSpacedAlike = (d: Node, kids: readonly number[], side: number) => {
    const drawn = drawnPlacesOf(kids);
    const own = boxPlacesOf(d.i);
    const isAtEnd = freeSides(layers[d.id ?? ""]).has(side);
    const spaceIn = (box: CheckBox, inside: CheckBox) =>
      insetsOf(box, span([inside]))[side] as number;
    return seenAroundOf(d).some((k) => {
      const box = boxPlacesOf(k);
      const off =
        spaceIn(box.mine, drawn.mine) - spaceIn(box.theirs, drawn.theirs);
      // How far `d` runs out under the box, where that scrolls.
      const past =
        side === 2 && isAtEnd
          ? Math.min(0, spaceIn(box.mine, own.mine)) -
            Math.min(0, spaceIn(box.theirs, own.theirs))
          : 0;
      return Math.min(Math.abs(off), Math.abs(off - past)) <= NEAR;
    });
  };
  /**
   * Whether the words of the text `k` are centred, and as far as in the design from the middle of
   * the space that what is beside them in the row `d` leaves them.
   */
  const isStillCentred = (d: Node, k: number) => {
    const kids = pairedKids(d);
    const isInRow = kids.length < 2 || axisOf(d, kids)[0] === "x";
    if (!(isInRow && kids.includes(k) && isCentred(D[k] as Node))) {
      return false;
    }
    const laid = laidAlong(d, kids, "x");
    if (!isBrokenAlike(laid)) {
      return false;
    }
    const line = laid.design.find((of) => of.includes(k)) ?? [];
    const i = line.indexOf(k);
    const [ahead, behind] = [line[i - 1], line[i + 1]];
    const spaceIn = (side: keyof Places) => {
      const row = boxPlacesOf(d.i)[side];
      const x =
        ahead === undefined
          ? row.x
          : placesOf(ahead)[side].x + placesOf(ahead)[side].width;
      const end =
        behind === undefined ? row.x + row.width : placesOf(behind)[side].x;
      return { ...row, width: end - x, x };
    };
    const space = { mine: spaceIn("mine"), theirs: spaceIn("theirs") };
    const off = movedIn(space, seenPlacesOf(k), HORIZONTAL, [MIDDLE]);
    return Math.abs(off) <= NEAR;
  };
  /**
   * Whether the words of the text `k` are in their place in the box `d`: in the middle of what is
   * left them, for centred ones, on the side they are set at, the left for centred ones too, or, in
   * a box as wide as the design's, in their middle, or at their other end where they stand nearer
   * that side of the box and its layer does not set them at the left. Elsewhere that end says
   * nothing: words too far in may be narrower by as much, and in a box of another width a wrong
   * space leaves it.
   */
  const hasWordsInPlace = (d: Node, k: number) => {
    const n = D[k] as Node;
    const [set, other] = isAtRight(n) ? [END, START] : [START, END];
    const spaces = insetsOf(d, span([wordsOf(n)]));
    const isNearRight = (spaces[1] as number) < (spaces[3] as number);
    const held = heldAt(d, HORIZONTAL);
    const isHeldHere = !isAtRight(n) && held !== ANYWHERE && held[0] === START;
    const isNearOther = !isHeldHere && isNearRight !== isAtRight(n);
    if (isStillCentred(d, k)) {
      return true;
    }
    const mayBeCentred = isCentred(n) || held.includes(MIDDLE);
    return seenAroundOf(d).some((around) => {
      const box = boxPlacesOf(around);
      const isAsWide = Math.abs(box.theirs.width - box.mine.width) <= NEAR;
      const points = [
        set,
        ...(isAsWide && mayBeCentred ? [MIDDLE] : []),
        ...(isAsWide && isNearOther ? [other] : []),
      ];
      const off = movedIn(box, seenPlacesOf(k), HORIZONTAL, points);
      return Math.abs(off) <= NEAR;
    });
  };
  /**
   * Whether the space on `side` of the box `d` is beside a text of `kids` that says nothing of it:
   * its words are in their place, however wide the element around them is, or are set at the other
   * side of a box they do not fill.
   */
  const isHeldByWords = (d: Node, kids: readonly number[], side: number) => {
    if (side % 2 === 0) {
      return false;
    }
    const startsAt = (k: number) => {
      const { width, x } = designPlaceOf(k);
      return side === 1 ? -x - width : x;
    };
    const first = Math.min(...kids.map(startsAt));
    const hasRoomBefore = (n: Node) => {
      const spaces = insetsOf(d, span([wordsOf(n)]));
      return (spaces[3] as number) > (spaces[1] as number) + NEAR;
    };
    return kids
      .filter((k) => startsAt(k) - first <= 1)
      .every((k) => {
        const n = D[k] as Node;
        const isAtOther = side === 3 && isAtRight(n);
        return (
          isWordsOnly(n) &&
          (isAtOther ? hasRoomBefore(n) : hasWordsInPlace(d, k))
        );
      });
  };
  /**
   * Whether a photo is `more` px further in its frame on a side by the frame's line there, which is
   * told by itself.
   */
  const isLineOfFrame = (d: Node, b: Node, side: number, more: number) => {
    const [mine = 0, theirs = 0] = [d, b].map((n) => linesInside(n)[side]);
    return framing.has(d.i) && Math.abs(theirs - mine - more) <= NEAR;
  };
  /** Whether a box around evened ones is as high as the design's, or is as high as its page. */
  const isAsHighAsDrawn = (d: Node | undefined, b: Node | undefined) =>
    !(d && b) ||
    d.height >= (D[0] as Node).height - 1 ||
    b.height >= (B[0] as Node).height - 1 ||
    Math.abs(d.height - b.height) <= NEAR;
  /**
   * The space on `side` of what a box holds, `mine` in the design and `theirs` in the build, as it
   * is compared. Under it, where both boxes may follow a height, the room the layout leaves there
   * is taken off, but where that alone differs and what gives the height is of another than the
   * design's.
   */
  const spacesOf = (
    d: Node,
    b: Node,
    side: number,
    [mine, theirs]: readonly [number, number]
  ): Spaces => {
    const seen = { built: theirs, drawn: mine, left: 0 };
    if (
      side !== 2 ||
      Math.abs(mine - theirs) <= NEAR ||
      !(ofDesign.mayFollow(d) && ofBuild.mayFollow(b))
    ) {
      return seen;
    }
    const left = ofDesign.roomIn(d, mine);
    const leftOver = ofBuild.roomIn(b, theirs);
    const own = {
      built: theirs - leftOver,
      drawn: mine - left,
      left: leftOver,
    };
    if (Math.abs(own.built - own.drawn) > NEAR) {
      return own;
    }
    const mineBy = left > 0 ? ofDesign.giverOf(d) : undefined;
    const theirsBy = left > 0 ? undefined : ofBuild.giverOf(b);
    return isAsHighAsDrawn(
      mineBy ?? D[taken.get(theirsBy?.i ?? -1) ?? -1],
      theirsBy ?? B[pair.get(mineBy?.i ?? -1) ?? -1]
    )
      ? own
      : seen;
  };
  /** What ends lowest of `kids`, or in the groups of them that the build leaves out. */
  const lastAmong = (kids: readonly number[]): number => {
    const endOf = (k: number) => designPlaceOf(k).y + designPlaceOf(k).height;
    const last = kids.reduce((p, k) => (endOf(k) > endOf(p) ? k : p));
    const held = leftOut.has(last) ? pairedKids(D[last] as Node) : [];
    return held.length > 0 ? lastAmong(held) : last;
  };
  /**
   * Whether the space under the stack `d` differs by `more` for the lines of its last text, which
   * are higher or lower in the build: a line has half of that under its words.
   */
  const isOfLastLine = (d: Node, kids: readonly number[], more: number) => {
    const last = lastAmong(kids);
    const mine = D[last]?.words?.line;
    const its = B[pair.get(last) as number]?.words?.line;
    return (
      freeSides(layers[d.id ?? ""]).has(2) &&
      mine !== undefined &&
      its !== undefined &&
      Math.abs(its - mine) > 1 &&
      Math.abs(more - (its - mine) / 2) <= NEAR
    );
  };
  /**
   * The sides free of what `free` says, by the lines that are laid out: those written from the
   * right start there, so what is free at one side is free at the other. Where the build writes them
   * from the left it holds them at the other side, which their order tells of.
   */
  const freeByLines = (sides: Set<number>, d: Node, laid: Laid) => {
    if (!laid.isFromRight) {
      return sides;
    }
    // Whether such a row leaves room at its left is not known, so its end is free as the layout has it.
    const isEndFree = freeSides(layers[d.id ?? ""]).has(1);
    const free = new Set(isEndFree ? [...sides, 1] : sides);
    return isWrittenFrom(3, laid.build) && !isWrittenFrom(1, laid.build)
      ? new Set([...free, 1, 3])
      : new Set([...free].map((side) => (side % 2 === 1 ? 4 - side : side)));
  };
  /** The spaces at the ends of stacks that are not the design's, listed after every other space. */
  const stackEnds: { at: Node; list: () => void; more: number; side: End }[] =
    [];
  /**
   * Lists the space at the end of each stack, but where a line tells already of what moved there:
   * the space on that side, a gap towards it that differs by as much the other way, or the space at
   * its start that differs by as much: the other way what it holds moved, the same way one padding is
   * on both. In the box of a field any space at its start tells of it: the padding of the field is on
   * both.
   */
  const listStackEnds = () => {
    const moves = new Map<number, Found[]>();
    for (const f of found.filter(({ kind }) =>
      ["gap", "inset"].includes(kind)
    )) {
      const at = [f.at, ...holdersOf(D[f.at] as Node)].find(
        (k) => !leftOut.has(k)
      );
      moves.set(at ?? f.at, [...(moves.get(at ?? f.at) ?? []), f]);
    }
    for (const { at, list, more, side } of stackEnds) {
      const isTold = moves.get(at.i)?.some((f) => {
        if (f.kind === "gap") {
          return f.moves?.some(
            (m) => m.side === side && Math.abs(m.more + more) <= NEAR
          );
        }
        const moved = Number(f.build) - Number(f.design);
        const isAsMuch =
          pairedKids(at).some((k) => isField(D[k] as Node)) ||
          Math.abs(Math.abs(moved) - Math.abs(more)) <= NEAR;
        const isAtStart = f.side === (side + 2) % 4 && isAsMuch;
        return f.at === at.i && (f.side === side || isAtStart);
      });
      if (!isTold) {
        list();
      }
    }
  };
  /** Lists a space inside `d`, which waits for every other where it is at the end of a stack. */
  const listSpace = (
    d: Node,
    b: Node,
    side: number,
    { built, drawn, left }: Spaces,
    mayEnd: boolean
  ) => {
    const list = () => listInset(d.i, b.i, side, [drawn, built], { left });
    if (
      mayEnd &&
      (side === 1 || side === 2) &&
      freeSides(layers[d.id ?? ""]).has(side)
    ) {
      stackEnds.push({ at: d, list, more: built - drawn, side });
    } else {
      list();
    }
  };
  /** The space on `side` of what `d` holds, which its layout fixes. */
  const compareInset = (
    d: Node,
    b: Node,
    kids: number[],
    side: number,
    { built, drawn, left }: Spaces,
    laid: Laid
  ) => {
    const more = built - drawn;
    if (
      Math.abs(more) <= NEAR ||
      isLineOfFrame(d, b, side, more) ||
      isSpacedAlike(d, kids, side) ||
      isHeldByWords(d, kids, side) ||
      (side === 2 && isOfLastLine(d, kids, more))
    ) {
      return;
    }
    const mayEnd = side === 2 || (side === 1 && !laid.isFromRight);
    listSpace(d, b, side, { built, drawn, left }, mayEnd);
  };
  /** The space around `d`'s children, on the sides the layout fixes. */
  const compareInsets = (d: Node, b: Node, kids: number[], laid: Laid) => {
    const du = span(kids.map(designPlaceOf));
    const dIn = insetsOf(d, du);
    const bIn = insetsOf(asBuilt(b), span(kids.map(placeOf)));
    const free = freeByLines(freeOf(d, kids, du, dIn), d, laid);
    // A box that centres what it holds leaves the space over and under it free, but a field places
    // its words itself: an input in the middle of its padding, a textarea under it. Padding that
    // differs moves them off the design's line, which is one mistake over and under them.
    const beside = fieldAmong(kids);
    const line =
      fieldBoxes.has(d.i) &&
      (beside !== undefined || (free.has(0) && free.has(2)))
        ? lineAmong(kids)
        : undefined;
    if (line !== undefined) {
      compareLine(d, b, designPlaceOf(line), placeOf(line));
    }
    if (beside !== undefined) {
      compareBeside(d, kids, beside);
    }
    const sides =
      line === undefined && beside === undefined ? [0, 1, 2, 3] : [1, 3];
    for (const side of sides.filter((s) => !free.has(s))) {
      const at = [dIn[side] as number, bIn[side] as number] as const;
      compareInset(d, b, kids, side, spacesOf(d, b, side, at), laid);
    }
    compareStarts(d, b, laid, free);
  };
  /**
   * The space each line of the row `d` starts after, where the row breaks alike in both: the first
   * line that starts elsewhere tells of them all, unless the space around them all does. Lines that
   * all end at one place and start at others are held by their end.
   */
  const compareStarts = (
    d: Node,
    b: Node,
    laid: Laid,
    free: ReadonlySet<number>
  ) => {
    const [point] = heldAt(d, HORIZONTAL);
    const side = laid.isFromRight && point !== END ? 1 : 3;
    const isHeld = !free.has(side) && (laid.isFromRight || point === START);
    const isTold = found.some((f) => f.at === d.i && f.side === side);
    if (isUnbroken(laid) || !isBrokenAlike(laid) || !isHeld || isTold) {
      return;
    }
    const startsOf = (
      lines: Laid["build"],
      of: (k: number) => CheckBox,
      at: CheckBox,
      edge = side
    ) => lines.map((line) => insetsOf(at, span(line.map(of)))[edge] as number);
    const built = startsOf(laid.build, placeOf, asBuilt(b));
    const drawn = startsOf(laid.design, designPlaceOf, d);
    const isLevelAt = (spaces: readonly number[]) =>
      Math.max(...spaces) - Math.min(...spaces) <= NEAR;
    const ends = startsOf(laid.design, designPlaceOf, d, 4 - side);
    if (isLevelAt(ends) && !isLevelAt(drawn)) {
      return;
    }
    const n = drawn.findIndex(
      (start, i) => Math.abs((built[i] as number) - start) > NEAR
    );
    if (n >= 0) {
      listInset(d.i, b.i, side, [drawn[n] as number, built[n] as number]);
    }
  };
  /**
   * The space around the words of the text `k`, which fills the box `d`: over them, on the side they
   * are set at, and under them, but where they stand on several lines and the build's on more or
   * fewer, or their box cuts them short. A build may hold the text's padding on either of the two,
   * and add to it in the box alone.
   */
  const compareFilled = (d: Node, b: Node, k: number) => {
    const n = D[k] as Node;
    const words = wordsOf(n);
    const mine = insetsOf(d, span([words]));
    const its = seenWordsOf(n, B[pair.get(k) as number] as Node);
    const theirs = insetsOf(asBuilt(b), span([its]));
    const free = freeOfStack(d, [k]);
    // Words its box cuts short end out of it, wherever their last line is.
    const isEndHeld =
      !isOverOneLine(n) ||
      (keepsLines(n) && words.height <= roomFor(n, words) + NEAR);
    const side = isAtRight(n) ? 1 : 3;
    for (const s of [0, ...(isEndHeld ? [2] : []), side]) {
      const { built, drawn, left } = spacesOf(d, b, s, [
        mine[s] as number,
        theirs[s] as number,
      ]);
      if (
        !(free.has(s) || isHeldByWords(d, [k], s)) &&
        Math.abs(drawn - built) > NEAR &&
        !(s === 2 && isOfLastLine(d, [k], built - drawn))
      ) {
        listSpace(d, b, s, { built, drawn, left }, s === 2);
      }
    }
  };
  const shownNameOf = (k: number) => {
    const n = D[k] as Node;
    const text = n.text === BLANK ? "" : n.text;
    return text || layers[n.id ?? ""]?.name || n.id || n.tag;
  };
  /** Whether the build adds `b` to a row that breaks into lines: it may move where it breaks. */
  const breaksRow = (b: Node) => {
    if (!addedToRow.has(b.i)) {
      return false;
    }
    const beside = (lineAround(b)?.kids ?? []).filter(
      (k) => !within(k).has(b.i)
    );
    const isBeside = (k: number) => onOneLine(B[k] as Node, b);
    return beside.some(isBeside) && !beside.every(isBeside);
  };
  const reordered: Reordered[] = [];
  /** Whether each of `lines`, read from its left, is written from `side`, 1 the right, 3 the left. */
  const isWrittenFrom = (side: 1 | 3, lines: Laid["design"]) =>
    lines.every((line) =>
      line.every(
        (k, i) => i === 0 || k < (line[i - 1] as number) === (side === 1)
      )
    );
  /**
   * Those of `kids` whose element in the build has those of two others or more in it. A text whose
   * element holds more than its words is around none of what stands beside them, as an icon on each
   * side.
   */
  const heldAround = (kids: readonly number[]) => {
    const at = new Map(kids.map((k) => [pair.get(k) as number, k]));
    const held = new Map<number, number>();
    for (const k of kids) {
      for (const n of ancestors(B, placeOf(k))) {
        const around = at.get(n);
        if (
          around !== undefined &&
          !(isAtItsWords(around) && !isOver(placeOf(k), placeOf(around)))
        ) {
          held.set(around, (held.get(around) ?? 0) + 1);
        }
      }
    }
    return new Set([...held].filter(([, n]) => n > 1).map(([k]) => k));
  };
  /** The lines of `kids` in both, which `d` lays out along `pos`, with `lost` beside them. */
  const laidAlong = (
    d: Node,
    kids: readonly number[],
    pos: "x" | "y",
    lost: readonly number[] = []
  ): Laid => {
    if (pos === "y") {
      const ordered = inOrder(kids, "y");
      const built = [...ordered].sort((p, q) => placeOf(p).y - placeOf(q).y);
      return {
        around: new Set(),
        build: [built],
        design: [ordered],
        isFromRight: false,
      };
    }
    // What the build lacks is on the design's lines too, and says where the next one starts.
    const around = heldAround(kids);
    const kept = new Set(kids.filter((k) => !around.has(k)));
    const written = [...new Set([...kids, ...lost])].sort((p, q) => p - q);
    const drawn = linesIn(written, designPlaceOf);
    const design = drawn
      .map((line) => line.filter((k) => kept.has(k)))
      .filter((line) => line.length > 0);
    // Alone on its line, a thing does not say which side it is written from: the row's styles do.
    const isFromRight =
      drawn.length < written.length
        ? isWrittenFrom(1, drawn)
        : d.wraps?.fromRight === true;
    return {
      around,
      build: linesIn(design.flat(), placeOf),
      design,
      isFromRight,
    };
  };
  /** Whether the build breaks the lines of what is laid out where the design does. */
  const isBrokenAlike = ({ build, design }: Laid) =>
    build.length === design.length &&
    design.every((line, n) => {
      const built = new Set(build[n]);
      return built.size === line.length && line.every((k) => built.has(k));
    });
  /** Whether what is laid out is on one line in both. */
  const isUnbroken = ({ build, design }: Laid) =>
    build.length === 1 && design.length === 1;
  /**
   * The orders `laid` is read in, the design's and the build's: line by line, each from its left,
   * and before that from its right where the design writes a row that breaks from there.
   */
  const readingsOf = (laid: Laid): readonly Reading[] => {
    const { build, design } = laid;
    const fromLeft = { built: build.flat(), drawn: design.flat(), way: 1 };
    return laid.isFromRight && !isUnbroken(laid)
      ? [
          {
            built: build.flatMap((line) => line.toReversed()),
            drawn: design.flatMap((line) => line.toReversed()),
            way: -1,
          },
          fromLeft,
        ]
      : [fromLeft];
  };
  /** Each thing and the one after it on its line, where they are on one line in both. */
  const neighboursIn = ({ build, design }: Laid) => {
    const at = numbersIn(build);
    return design.flatMap((line) =>
      line
        .slice(1)
        .map((k, i) => [line[i] as number, k] as const)
        .filter(([p, k]) => at.get(p) === at.get(k))
    );
  };
  /** Whether the build has what is laid out along `pos` in the design's order, so read. */
  const isReadInOrder = (
    { build, design }: Laid,
    { drawn, way }: Reading,
    pos: "x" | "y"
  ) => {
    // Two at one place are in no order there.
    const isTied = design.some((line) =>
      line.some((k, i) => {
        const ahead = designPlaceOf(line[i - 1] ?? k)[pos];
        return i > 0 && Math.abs(designPlaceOf(k)[pos] - ahead) < 2;
      })
    );
    const at = numbersIn(build);
    return (
      isTied ||
      drawn.slice(1).every((k, i) => {
        const p = drawn[i] as number;
        const down = (at.get(k) as number) - (at.get(p) as number);
        return down === 0
          ? (placeOf(k)[pos] - placeOf(p)[pos]) * way >= -2
          : down > 0;
      })
    );
  };
  /** Lists what the build shows in another order in `d`, and says whether it does. */
  const compareOrder = (d: Node, b: Node, laid: Laid, pos: "x" | "y") => {
    const readings = readingsOf(laid);
    if (readings.some((reading) => isReadInOrder(laid, reading, pos))) {
      return false;
    }
    const { built: byBuild, drawn: ordered } = readings[0] as Reading;
    // Only the stretch that moved, each child by its name, with its id where names repeat.
    let from = 0;
    while (ordered[from] === byBuild[from]) {
      from += 1;
    }
    let to = ordered.length;
    while (ordered[to - 1] === byBuild[to - 1]) {
      to -= 1;
    }
    const moved = ordered.slice(from, to);
    const repeated = new Set(
      moved.map(shownNameOf).filter((name, n, all) => all.indexOf(name) !== n)
    );
    const named = (k: number) => {
      const name = shownNameOf(k);
      const id = D[k]?.id;
      return repeated.has(name) && id !== undefined ? `${name} (${id})` : name;
    };
    const children = layerKids(d).length;
    const difference: Found = {
      at: d.i,
      build: byBuild.slice(from, to).map(named).join(", "),
      buildAt: b.i,
      design: moved.map(named).join(", "),
      kind: "order",
      what: "order",
      ...(moved.length < children && {
        stretch: { children, moved: moved.length },
      }),
    };
    found.push(difference);
    reordered.push({ buildOrder: byBuild, designOrder: ordered, difference });
    return true;
  };
  /**
   * Whether what is in `d` is held to its place along the way it is laid out. What is beside a layer
   * the build lacks may be where that leaves it, and what a group the build leaves out holds is held
   * to the box around it.
   */
  const holdsAlong = (d: Node) =>
    !leftOut.has(d.i) &&
    (directionOf(layers[d.id ?? ""]) !== undefined || d.flow === "row") &&
    layerKids(d).every((k) => pair.has(k));
  /**
   * Whether what is drawn of `p` and of `k` after it is as far apart as in the design: the padding
   * of a group that draws nothing may stand for a part of the gap beside it.
   */
  const isGapDrawnAlike = (
    p: number,
    k: number,
    pos: "x" | "y",
    len: "height" | "width"
  ) => {
    const [first, next] = [drawnPlacesOf([p]), drawnPlacesOf([k])];
    const gapIn = (of: "mine" | "theirs") =>
      next[of][pos] - first[of][pos] - first[of][len];
    return Math.abs(gapIn("theirs") - gapIn("mine")) <= NEAR;
  };
  /** Whether the build leaves out the group `k`, which has free space on `side`. */
  const hasFreeSide = (k: number, side: number) =>
    leftOut.has(k) && freeIn(k).has(side);
  /**
   * The space the design has on both sides of what is seen of `k`: a padding, or what is around
   * centred words, not room left over after some.
   */
  const paddingOf = (k: number) => {
    const box = designPlaceOf(k);
    const { width, x } = seenPlacesOf(k).mine;
    return Math.max(0, Math.min(x - box.x, box.x + box.width - x - width));
  };
  /**
   * Whether `k`, or a group that draws nothing and has no padding, which its insets tell of, has the
   * words of a text at that end of it.
   */
  const hasWordsAt = (k: number, end: typeof START | typeof END): boolean => {
    const n = D[k] as Node;
    if (n.text !== "") {
      return isWordsOnly(n);
    }
    const kids = inOrder(pairedKids(n), "x");
    const at = kids.at(end === START ? 0 : -1);
    return (
      isBare(n) &&
      paddingOf(k) <= NEAR &&
      at !== undefined &&
      hasWordsAt(at, end)
    );
  };
  /** Whether `k` is a text whose words start where it does. */
  const isWordsFromStart = (k: number) => {
    const n = D[k] as Node;
    return isWordsOnly(n) && n.words?.side === undefined;
  };
  /** Whether the row `d` is said to set what it holds at its start, and has it there: at the left. */
  const isSetAtStart = (d: Node) => {
    const points = heldAt(d, HORIZONTAL);
    const [, right, , left] = insetsOf(
      d,
      span(pairedKids(d).map(designPlaceOf))
    );
    const isAtLeft = (left as number) <= (right as number) + NEAR;
    return points !== ANYWHERE && points[0] === START && isAtLeft;
  };
  /** Whether `k` shows words alone: a text, or a group that draws nothing around some. */
  const showsWords = (k: number): boolean => {
    const n = D[k] as Node;
    const kids = pairedKids(n);
    return n.text === ""
      ? isBare(n) && kids.length > 0 && kids.every(showsWords)
      : isWordsOnly(n);
  };
  /** The space in both between `p` and `k` after it in a row, from where `of` has them. */
  const spaceBetween = (p: number, k: number, of: (n: number) => Places) => {
    const [first, next] = [of(p), of(k)];
    const spaceIn = (side: keyof Places) =>
      next[side].x - first[side].x - first[side].width;
    return { build: spaceIn("theirs"), design: spaceIn("mine") };
  };
  /** How much wider the build has `n` than the design. */
  const widerBy = (n: number) => placeOf(n).width - designPlaceOf(n).width;
  /**
   * Whether the row `d` is as wide as what it holds: as its layer says, or, where that says nothing
   * of its width, as a build shows that has it wider or narrower.
   */
  const isRowHugging = (d: Node) => {
    const width = layers[d.id ?? ""]?.width;
    return width === undefined
      ? Math.abs(widerBy(d.i)) > NEAR
      : width === "hug";
  };
  /**
   * Whether the row `d` is as much wider than the design's as the gaps in it and the face of what it
   * holds: a box as wide as what it holds, with a wrong gap in it that moves what is after it.
   */
  const isWiderByGaps = (d: Node) => {
    const kids = pairedKids(d);
    const laid = laidAlong(d, kids, "x");
    if (!isUnbroken(laid)) {
      return false;
    }
    const change = neighboursIn(laid).reduce((sum, [p, k]) => {
      const { build, design } = spaceBetween(p, k, placesOf);
      return sum + build - design;
    }, 0);
    const grown = kids.reduce((sum, k) => sum + widerBy(k), 0);
    return (
      Math.abs(change) > NEAR &&
      (isRowHugging(d) || Math.abs(widerBy(d.i)) > NEAR) &&
      Math.abs(widerBy(d.i) - grown - change) <= NEAR &&
      kids.every((k) => Math.abs(widerBy(k)) <= NEAR + faceIn([k]))
    );
  };
  // Each pair in a row asks it of the row, once all that is in both is known.
  const widerByGaps = new Map<number, boolean>();
  const isAsWideAsItsGaps = (d: Node) => {
    const is = widerByGaps.get(d.i) ?? isWiderByGaps(d);
    widerByGaps.set(d.i, is);
    return is;
  };
  /**
   * Whether the text `k` has its words in the middle of an element wider than them in both, so that
   * where they are says where the element ends.
   */
  const isCentredInOwn = (k: number) => {
    const n = D[k] as Node;
    const [seen, own] = [seenPlacesOf(k), placesOf(k)];
    return (
      n.text !== "" &&
      isCentred(n) &&
      (["mine", "theirs"] as const).every((side) => {
        const [left, right] = [
          seen[side].x - own[side].x,
          own[side].x + own[side].width - seen[side].x - seen[side].width,
        ];
        return Math.min(left, right) > NEAR && Math.abs(left - right) <= NEAR;
      })
    );
  };
  /**
   * Whether the space between the elements of `p` and `k`, in the row `d`, says what is wrong, not
   * the one between their words: `own` and `words` are what the build adds to each, `pOff` and
   * `kOff` how far the two have moved.
   */
  const isElementsOwn = (
    d: Node,
    [p, k]: readonly [number, number],
    { own, words }: { readonly own: number; readonly words: number },
    [pOff, kOff]: readonly [number, number]
  ) => {
    if (Math.abs(own) <= NEAR) {
      return false;
    }
    if (isOpenField(D[p] as Node)) {
      // A field has the room for its words on both sides, and says how far from it the next thing
      // is, but for one that moved as a whole. One with an edge of its own shows where it ends, and
      // so does a row as wide as what it holds.
      const isSeenToEnd =
        worded.has(p) || draws(D[p] as Node) || isAsWideAsItsGaps(d);
      return isSeenToEnd && (pOff === 0 || Math.abs(own + pOff) > NEAR);
    }
    const kids = pairedKids(d);
    const isAsWide = [p, k].every((n) => Math.abs(widerBy(n)) <= NEAR);
    if (isAsWideAsItsGaps(d)) {
      return true;
    }
    if ([p, k].some((n) => isCentredInOwn(n) && !isStillCentred(d, n))) {
      return true;
    }
    // An element as wide as the design's, or as much wider than its words, has the wrong gap beside
    // it, where one of the two is in its place, or a wrong gap before `p` has moved both.
    const isAfterOther = kids.some(
      (o) => designPlaceOf(o).x < designPlaceOf(p).x
    );
    const isGap =
      (pOff === 0) !== (kOff === 0) ||
      (pOff !== 0 && kOff !== 0 && isAfterOther);
    return (
      !isRightField(D[k] as Node) &&
      (isAsWide || Math.abs(own - words) <= NEAR) &&
      isGap &&
      (!leavesOver(d) || showsWords(kOff === 0 ? k : p))
    );
  };
  /** Whether the layer `k` is said to fill what is left of its row. */
  const isFilling = (k: number) => layers[D[k]?.id ?? ""]?.width === "fill";
  const hasFilling = (d: Node) => pairedKids(d).some(isFilling);
  /**
   * Whether what the row `d` holds is as near the side the row leaves free as the other. What a row
   * centres is as near both sides whether it fills it or not.
   */
  const reachesAcross = (d: Node) => {
    const spaces = insetsOf(d, span(pairedKids(d).map(designPlaceOf)));
    const [atStart, atEnd] = [spaces[3] as number, spaces[1] as number];
    const [point] = heldAt(d, HORIZONTAL);
    return (
      (point === START && atEnd <= atStart + NEAR) ||
      (point === END && atStart <= atEnd + NEAR)
    );
  };
  /**
   * Whether what the row `d` holds takes up all of it, whatever the face: beside one that fills what
   * is left, or in a row as wide as what it holds. What only happens to reach across a row with a
   * width of its own does not, but a part a component draws has no layer to say which it is.
   */
  const isFullRow = (d: Node) => {
    const isUnknown = pairedKids(d).some((k) => !layers[D[k]?.id ?? ""]);
    return (
      hasFilling(d) || ((isRowHugging(d) || isUnknown) && reachesAcross(d))
    );
  };
  /**
   * Whether a text in the row `d` leaves space over in it: a row set at the end or in the middle
   * that is not full moves what it holds instead. One whose layout is not known is as one set at the
   * start.
   */
  const leavesOver = (d: Node) =>
    heldAt(d, HORIZONTAL)[0] === START || isFullRow(d);
  /**
   * Whether the space between `p` and `k` after it in the row `d` is what the words of one leave of
   * it: a field has room for more words there, and centred words stand in the middle of theirs.
   */
  const isRoomOfWords = (d: Node, p: number, k: number) =>
    isOpenField(D[p] as Node) ||
    isRightField(D[k] as Node) ||
    isStillCentred(d, p) ||
    isStillCentred(d, k);
  /**
   * Whether the words beside the space between a thing and `k` after it moved in their element, which is
   * as far from the other as in the design: those of the first where `k` is in its place, and centred
   * ones of `k`, which move with the end of an element that fills the row, as what is after it says.
   */
  const isMovedInOwn = (k: number, [pOff, kOff]: readonly [number, number]) =>
    (pOff !== 0 && kOff === 0) || (isFilling(k) && isCentredInOwn(k));
  /**
   * What the build's face explains of the space between the words of `p` and `k` after it in the row
   * `d`: wider words leave less beside them where both are in their place, or move what is before
   * them in a row set at its end. It explains none between two that are as wide as their words, in a
   * row that leaves no space over.
   */
  const faceBeside = (
    d: Node,
    [p, k]: readonly [number, number],
    of: {
      /** Whether either element is wider than its words, in the design or the build. */
      readonly hasRoom: boolean;
      readonly isAtPlace: boolean;
      readonly isOwnAlike: boolean;
    }
  ): number => {
    // The start of the words of `k` in a row set at its start is where what is before them leaves it:
    // no face moves it after an icon, nor after a text that is as wide as its words.
    if (
      isSetAtStart(d) &&
      isWordsFromStart(k) &&
      !(hasWordsAt(p, END) && of.hasRoom)
    ) {
      return 0;
    }
    const isFaces = of.isOwnAlike
      ? of.isAtPlace || !leavesOver(d)
      : of.isAtPlace && leavesOver(d) && (of.hasRoom || reachesAcross(d));
    return isFaces ? faceIn([p, k]) : 0;
  };
  /** Whether a text is at the space between `p` and `k` after it, which no group left out frees. */
  const isBesideText = (p: number, k: number) =>
    (hasWordsAt(p, END) || hasWordsAt(k, START)) &&
    !(hasFreeSide(p, 1) || hasFreeSide(k, 3));
  /**
   * The space between `p` and `k` after it in the row `d`, from words to words where a text is beside
   * it: how wide the element of a text is shows nowhere. `isLeftOver` where it is what a text leaves
   * of the row, which is no gap of the design's: its element is wider than its words, they moved in
   * it, they are centred and in their place, or it is a field with its words at one side, which has
   * room for more at the other. Undefined where no text is beside it, beside the free space of a
   * group the build leaves out, and where words that break into lines, which end where the words
   * happen to, have another space beside them.
   */
  const besideWords = (d: Node, p: number, k: number): Beside | undefined => {
    if (!isBesideText(p, k)) {
      return;
    }
    const fromWords = spaceBetween(p, k, seenPlacesOf);
    const own = spaceBetween(p, k, placesOf);
    const room = fromWords.design - own.design - paddingOf(p) - paddingOf(k);
    const change = fromWords.build - fromWords.design;
    if (Math.abs(change) > NEAR && !(isOnOneLine(p) && isOnOneLine(k))) {
      return;
    }
    const ownChange = own.build - own.design;
    const isOwnAlike = Math.abs(ownChange) <= NEAR;
    const [pOff, kOff] = [p, k].map((n) =>
      awayBy(d, [n], HORIZONTAL, ANYWHERE)
    ) as [number, number];
    const isOwn = isElementsOwn(d, [p, k], { own: ownChange, words: change }, [
      pOff,
      kOff,
    ]);
    const face = faceBeside(d, [p, k], {
      hasRoom: room > NEAR || Math.abs(ownChange - change) > NEAR,
      isAtPlace: pOff === 0 && kOff === 0,
      isOwnAlike,
    });
    // In a group the build leaves out, what is as far from the text's element as in the design is
    // where that leaves it.
    const isAlike = leftOut.has(d.i) && isOwnAlike;
    return {
      build: isOwn ? own.build : own.design + change,
      design: own.design,
      isInPlace: !isOwn && (isAlike || Math.abs(change) <= NEAR + face),
      isLeftOver:
        !isOwn &&
        leavesOver(d) &&
        ((isOwnAlike && isMovedInOwn(k, [pOff, kOff])) ||
          room > NEAR ||
          isRoomOfWords(d, p, k)),
      isOwnAlike,
    };
  };
  /**
   * How far down the build has a line of the row `d` from its place, as most of what is on it says:
   * one thing on it may have moved by itself.
   */
  const lineAwayBy = (d: Node, line: readonly number[]): number => {
    const offs = line.map((k) => awayBy(d, [k], VERTICAL, [START]));
    const alike = (off: number) =>
      offs.filter((o) => Math.abs(o - off) <= NEAR).length;
    return offs.reduce((most, off) => (alike(off) > alike(most) ? off : most));
  };
  /**
   * The space between the lines of the row `d`, where the build breaks them elsewhere and each side
   * has them all as far apart: a row that hands out its height, or has lost a thing, has none.
   */
  const spaceOfLines = (d: Node, laid: Laid, lost: readonly Node[]) => {
    const height = layers[d.id ?? ""]?.height;
    const isHandedOut = typeof height === "number" || height === "fill";
    if (isBrokenAlike(laid) || isHandedOut || lost.length > 0) {
      return [];
    }
    const spacesIn = (lines: Laid["build"], of: (k: number) => CheckBox) => {
      const boxes = lines.map((line) => boxAt(span(line.map(of))));
      return boxes.slice(1).map((next, i) => {
        const { height: high, y } = boxes[i] as CheckBox;
        return { height: next.y - y - high, y: y + high };
      });
    };
    const drawn = spacesIn(laid.design, designPlaceOf);
    const built = spacesIn(laid.build, placeOf);
    const [mine, theirs] = [drawn[0], built[0]];
    const isOneSpace = [drawn, built].every((spaces) =>
      spaces.every(
        (of) => Math.abs(of.height - (spaces[0]?.height ?? 0)) <= ROUNDED
      )
    );
    return mine && theirs && isOneSpace
      ? [
          {
            build: theirs.height,
            design: mine.height,
            space: { ...boxOf(placeOf(d.i)), ...theirs },
          },
        ]
      : [];
  };
  /**
   * The space seen in the row `d` between `p` and `k` after it, where it is on the open side of
   * words on several lines that the build holds in no element of their own: how far the room for
   * them reaches shows nowhere. It is no other gap than the design's, unless it is less, or more by
   * more than the longest word and its blank, which would be on that line. The same words in as much
   * room, for the two or in a row as wide with the other at its place, say what the gap is, but where
   * the build breaks them into fewer lines, or into more for a little less room.
   */
  const besideLines = (d: Node, p: number, k: number, design: number) => {
    const [first, last] = [p, k].map(
      (n) => B[pair.get(n) as number] as Node
    ) as [Node, Node];
    const isOnLines = (n: number) =>
      (D[n] as Node).text !== "" && isAtItsWords(n) && !isOnOneLine(n);
    const isBeforeOpen = isOnLines(p) && !isAtRight(first);
    const isAfterOpen = isOnLines(k) && (isCentred(last) || isAtRight(last));
    if (!(isBeforeOpen || isAfterOpen)) {
      return;
    }
    const [text, words] = isBeforeOpen
      ? [D[p] as Node, first]
      : [D[k] as Node, last];
    const row = B[pair.get(d.i) as number] as Node;
    const outer = (of: Node, one: Node) =>
      isBeforeOpen ? of.x + of.width - one.x - one.width : one.x - of.x;
    const other = isBeforeOpen ? k : p;
    const wider =
      boxAt(span([placeOf(p), placeOf(k)])).width -
      boxAt(span([designPlaceOf(p), designPlaceOf(k)])).width;
    const rowWider = row.width - d.width;
    const taller = wordsOf(words).height - wordsOf(text).height;
    /** Whether that much more room is as much: a tenth of a pixel less can take a line more. */
    const isAsMuch = (more: number) =>
      Math.abs(more) <= NEAR && (taller <= NEAR || Math.round(more * 10) >= 0);
    const isInSameRoom =
      words.text === text.text &&
      words.fontSize === text.fontSize &&
      taller >= -NEAR &&
      (isAsMuch(wider) ||
        (isAsMuch(rowWider) &&
          Math.abs(
            outer(row, placeOf(other)) - outer(d, designPlaceOf(other))
          ) <= NEAR));
    if (isInSameRoom) {
      return;
    }
    const from = isBeforeOpen ? wordsOf(first) : placeOf(p);
    const to = isAfterOpen ? wordsOf(last) : placeOf(k);
    const build = to.x - (from.x + from.width);
    const letters = Math.max(
      ...words.text.split(" ").map((word) => word.length)
    );
    // No word is wider than the widest line, nor a letter or a blank than the font's size.
    const longest = Math.min(wordsOf(words).width, letters * words.fontSize);
    return {
      build,
      isNoGap:
        build >= design - NEAR &&
        build <= design + longest + words.fontSize + NEAR,
    };
  };
  /** The space in the row `d` between `p` and `k` after it, where words are what is on a side of it. */
  const besideText = (
    d: Node,
    [p, k]: readonly [number, number],
    design: number
  ) => {
    const lines = besideLines(d, p, k, design);
    if (lines) {
      return lines;
    }
    const words = besideWords(d, p, k);
    return (
      words && {
        ...words,
        isNoGap:
          words.isInPlace ||
          (words.isLeftOver && (holdsAlong(d) || words.isOwnAlike)),
      }
    );
  };
  /**
   * The gaps along the axis between what stands on one line in both: from the end of a line to the
   * start of the next is none. Children that overlap along it are not spaced by a gap; a layer the
   * build lacks between two, a spacer that fills, hands out the space between them.
   */
  const compareGaps = (
    d: Node,
    b: Node,
    laid: Laid,
    [pos, len]: readonly ["x", "width"] | readonly ["y", "height"]
  ) => {
    const grownBy = (k: number) => placeOf(k)[len] - designPlaceOf(k)[len];
    const insetBy = found
      .filter(
        (f) =>
          f.at === d.i &&
          f.side !== undefined &&
          (f.side % 2 === 1) === (pos === "x")
      )
      .reduce((sum, f) => sum + Number(f.build) - Number(f.design), 0);
    // What is beside a group that is left out takes from the space left in the group too.
    const grownBeside = (g: Node): number => {
      const above = D[holdersOf(g)[0] ?? -1];
      if (!(above && leftOut.has(g.i))) {
        return 0;
      }
      const kids = pairedKids(above);
      return axisOf(above, kids)[0] === pos
        ? kids.reduce(
            (sum, k) => (k === g.i ? sum : sum + grownBy(k)),
            grownBeside(above)
          )
        : 0;
    };
    // All that takes from the space left in the box: what it holds, and an inset listed already.
    const filledBy = laid.design
      .flat()
      .reduce((sum, k) => sum + grownBy(k), insetBy + grownBeside(d));
    const lost = [
      ...layerKids(d).filter((k) => !pair.has(k)),
      ...laid.around,
    ].map((k) => D[k] as Node);
    const gaps = neighboursIn(laid).map(([p, k]) => {
      const dp = designPlaceOf(p);
      const dk = designPlaceOf(k);
      const bp = placeOf(p);
      const bk = placeOf(k);
      const spaced = lost.some(
        (l) => l[pos] >= dp[pos] + dp[len] - 1 && l[pos] + l[len] <= dk[pos] + 1
      );
      const design = dk[pos] - (dp[pos] + dp[len]);
      const build = bk[pos] - (bp[pos] + bp[len]);
      const words = pos === "x" ? besideText(d, [p, k], design) : undefined;
      // Beside words, it is from what is seen in the one before, which may end short of its box.
      const seen = Math.max(build, words?.build ?? build);
      return {
        build,
        design,
        ...words,
        isDrawnAlike: () =>
          words === undefined && isGapDrawnAlike(p, k, pos, len),
        isNoGap: words?.isNoGap === true,
        // The space a group left out hands out is what the rest leaves: it may be less by what the
        // two beside it have grown, or by all in the box, or by a part of that where it centres.
        slack:
          hasFreeSide(p, pos === "x" ? 1 : 2) ||
          hasFreeSide(k, pos === "x" ? 3 : 0)
            ? [0, grownBy(p), grownBy(k), grownBy(p) + grownBy(k), filledBy]
            : [0],
        space: { ...boxOf(b), [pos]: bk[pos] - seen, [len]: seen },
        spaced,
      };
    });
    const offGaps = gaps.filter(
      (g) =>
        !(g.spaced || g.isNoGap) &&
        g.design >= 0 &&
        (g.design - g.build < Math.min(...g.slack) - NEAR ||
          g.design - g.build > Math.max(...g.slack) + NEAR) &&
        !g.isDrawnAlike()
    );
    // Lines as far apart as the things on them, for one gap, are told of with those.
    const movedLines = spaceOfLines(d, laid, lost).filter(
      (g) => g.design >= 0 && Math.abs(g.design - g.build) > NEAR
    );
    const offLines = movedLines.filter(
      (g) =>
        !offGaps.some((o) =>
          [o.design - g.design, o.build - g.build].every(
            (change) => Math.abs(change) <= NEAR
          )
        )
    );
    const off = [...offGaps, ...offLines];
    const moveOf = (g: { build: number; design: number }, side: End) => ({
      more: g.build - g.design,
      side,
    });
    if (off.length > 0) {
      found.push({
        at: d.i,
        build: off.map((g) => round(g.build)).join(", "),
        buildAt: b.i,
        design: off.map((g) => round(g.design)).join(", "),
        kind: "gap",
        moves: [
          ...offGaps.map((g) => moveOf(g, pos === "x" ? 1 : 2)),
          ...movedLines.map((g) => moveOf(g, 2)),
        ],
        spaces: off.map((g) => g.space),
        what: "gap",
      });
    }
  };
  /** Whether a field measured to its words is among `kids`, and they all share its line. */
  const besideField = (kids: readonly number[]) =>
    kids.length > 1 && kids.some((k) => worded.has(k)) && onLine(kids);
  /**
   * What `d` spaces. A layer at the place of a field's box may hold the field in another there, a
   * component's instance, with an icon laid over it: the icon is beside the field's words.
   */
  const spacedKids = (d: Node): number[] => {
    const kids = pairedKids(d);
    if (!fieldBoxes.has(d.i)) {
      return kids;
    }
    const fields = kids.map((k) => fieldBoxes.get(k) ?? k);
    return besideField(fields) ? fields : kids;
  };
  /** Whether a layer around `d`, at the place of the same box, spaces the field in it. */
  const spacedAround = (d: Node) =>
    fieldBoxes.has(d.i) &&
    ancestors(D, d).some(
      (k) =>
        fieldBoxes.get(k) === fieldBoxes.get(d.i) &&
        besideField(spacedKids(D[k] as Node))
    );
  /** Whether the field in `kids`, one over the other, stands in its box where the design has it. */
  const isFieldInPlace = (kids: readonly number[]) => {
    const at = kids.find((k) => worded.has(k) || between.has(k));
    const field = at === undefined ? undefined : lineAmong([at]);
    const one = joined.get(field ?? -1);
    if (field === undefined || !one || onLine(kids)) {
      return false;
    }
    const mine = designPlaceOf(field).y - one.box.y;
    return Math.abs(placeOf(field).y - one.edge.y - mine) <= NEAR;
  };
  /** Lists the insets of `d` along `pos` under its gap, which they follow from. */
  const linkInsets = (d: Node, pos: "x" | "y") => {
    const cause = found.find((f) => f.at === d.i && f.kind === "gap");
    const sides = pos === "x" ? [1, 3] : [0, 2];
    for (const f of found) {
      if (
        cause &&
        f.at === d.i &&
        f.side !== undefined &&
        sides.includes(f.side)
      ) {
        f.cause = cause;
      }
    }
  };
  /**
   * What moved over or under a field that stands in its place, or in a layer beside a field that
   * is part of the build's edge (`partsOfEdge`), leaves another space on both its sides, which is
   * one mistake: the gap's.
   */
  const linkToGap = (d: Node, kids: readonly number[], pos: "x" | "y") => {
    if (partsOfEdge.has(d.i) || isFieldInPlace(kids)) {
      linkInsets(d, pos);
    }
  };
  /**
   * Lists an inset of `d` along its axis under its gap where the first or the last of `ordered`,
   * its children, has moved by itself: the space on its one side has what the other has lost.
   */
  const linkMovedEnd = (
    d: Node,
    ordered: readonly number[],
    [pos, len]: ReturnType<typeof axisOf>
  ) => {
    const cause = found.find((f) => f.at === d.i && f.kind === "gap");
    const gapOf = (p: number, k: number, of: (n: number) => CheckBox) =>
      of(k)[pos] - of(p)[pos] - of(p)[len];
    const grownGap = (n: number) => {
      const [p, k] = [ordered.at(n - 1) as number, ordered.at(n) as number];
      const words = pos === "x" ? besideWords(d, p, k) : undefined;
      if (words && !words.isLeftOver) {
        return words.build - words.design;
      }
      return gapOf(p, k, placeOf) - gapOf(p, k, designPlaceOf);
    };
    const { start } = pos === "x" ? HORIZONTAL : VERTICAL;
    for (const [side, grown] of [
      [start, grownGap(1)],
      [(start + 2) % 4, grownGap(-1)],
    ] as const) {
      const inset = found.find((f) => f.at === d.i && f.side === side);
      const change = Number(inset?.build) - Number(inset?.design);
      if (cause && inset && Math.abs(change + grown) <= NEAR) {
        inset.cause = cause;
      }
    }
  };
  /** The space a group left out in `d`, that holds its child `k` or is it, has on `side`. */
  const spaceOfGroup = (d: Node, k: number, side: number): number => {
    const group = [k, ...ancestors(D, D[k] as Node)]
      .filter((g) => leftOut.has(g) && g !== d.i && under(g, d.i))
      .at(-1);
    return group === undefined
      ? 0
      : (insetsOf(D[group] as Node, span([designPlaceOf(group)]))[
          side
        ] as number);
  };
  /**
   * Lists an inset of `d` along `pos` under the order of its children where it is what
   * the order makes of it: the space of a group left out went with what the group holds.
   */
  const linkToOrder = (d: Node, laid: Laid, pos: "x" | "y") => {
    const cause = found.find((f) => f.at === d.i && f.kind === "order");
    for (const [side, end] of pos === "x"
      ? ([
          [3, 0],
          [1, -1],
        ] as const)
      : ([
          [0, 0],
          [2, -1],
        ] as const)) {
      const inset = found.find((f) => f.at === d.i && f.side === side);
      const [was, is] = [laid.design, laid.build].map((of) =>
        spaceOfGroup(d, of.flat().at(end) as number, side)
      ) as [number, number];
      const change = Number(inset?.build) - Number(inset?.design);
      if (cause && inset && Math.abs(change - (is - was)) <= NEAR) {
        inset.cause = cause;
      }
    }
  };
  /** The axis `d` lays `kids` out along, and the size along it. */
  const axisOf = (d: Node, kids: readonly number[]) => {
    // Whatever lays them out, an icon over its field is beside the field's words.
    return isRow(d) || besideField(kids)
      ? (["x", "width"] as const)
      : (["y", "height"] as const);
  };
  const inOrder = (kids: readonly number[], pos: "x" | "y") =>
    [...kids].sort(
      (p, q) => designPlaceOf(p)[pos] - designPlaceOf(q)[pos] || p - q
    );
  /**
   * The children of `d`, where the build draws one of them between the children of a group it
   * leaves out: that group's children stand in its place, so that one order tells of them all.
   * Undefined where no such group is mixed with the rest, or where `d` places what it holds, which
   * is in no order then.
   */
  const mixedKids = (d: Node): number[] | undefined => {
    const kids = spacedKids(d);
    if (kids.length < 2 || placedInGroup(d).size > 0) {
      return;
    }
    const [pos, len] = axisOf(d, kids);
    const isMixed = (k: number) => {
      const of = placeOf(k);
      return kids.some((o) => {
        const { [pos]: start, [len]: size } = placeOf(o);
        const middle = start + size / 2;
        return o !== k && middle > of[pos] && middle < of[pos] + of[len];
      });
    };
    const opened = (k: number): number[] => {
      const own = pairedKids(D[k] as Node);
      return leftOut.has(k) &&
        own.length > 0 &&
        (own.length === 1 || axisOf(D[k] as Node, own)[0] === pos)
        ? own.flatMap(opened)
        : [k];
    };
    const mixed = kids.filter((k) => opened(k).length > 1 && isMixed(k));
    return mixed.length > 0
      ? kids.flatMap((k) => (mixed.includes(k) ? opened(k) : [k]))
      : undefined;
  };
  /** Whether a layer around the group `d` tells of the order of what `d` holds. */
  const isMixedAround = (d: Node): boolean => {
    const above = D[holdersOf(d)[0] ?? -1];
    return (
      above !== undefined &&
      (mixedKids(above)?.some((k) =>
        ancestors(D, D[k] as Node).includes(d.i)
      ) ||
        (leftOut.has(above.i) && isMixedAround(above)))
    );
  };
  /** How far what is in the box `d` at `kids` has moved from each of its sides. */
  const insetsMoved = (d: number, kids: readonly number[]) => {
    const box = boxPlacesOf(d);
    const mine = insetsOf(box.mine, span(kids.map(designPlaceOf)));
    const theirs = insetsOf(box.theirs, span(kids.map(placeOf)));
    return theirs.map((inset, side) => inset - (mine[side] as number));
  };
  /** What the groups left out in the box `d` are compared with: all of it, in the box. */
  const aroundIn = (d: Node) => {
    const kids = pairedKids(d);
    const [pos] = axisOf(d, kids);
    const order = inOrder(kids, pos);
    return {
      ends: [order[0], order.at(-1)] as const,
      free: freeIn(d.i),
      moved: insetsMoved(d.i, kids),
      pos,
    };
  };
  type Around = ReturnType<typeof aroundIn>;
  // Each group left out in a box asks it of the box, once no pair and no group left out changes.
  const arounds = new Map<number, Around>();
  const aroundOf = (d: Node) => {
    const around = arounds.get(d.i) ?? aroundIn(d);
    arounds.set(d.i, around);
    return around;
  };
  /**
   * Whether the group `d`, which the build leaves out, itself holds what is in it to a side of the
   * box around it, `ends` being the first and last in that: it is larger than what it holds and
   * hands out no space there. How the box places its children then says nothing of that side.
   */
  const isHeldByGroup = (
    d: Node,
    side: number,
    { ends, pos }: Pick<Around, "ends" | "pos">
  ) => {
    const [way, len] =
      side % 2 === 1 ? (["x", "width"] as const) : (["y", "height"] as const);
    const isOutermost = ends[side === 0 || side === 3 ? 0 : 1] === d.i;
    return (
      !(
        isHugging(d, len) ||
        freeSides(layers[d.id ?? ""]).has(side) ||
        freeIn(d.i).has(side)
      ) &&
      // Only a group that takes the room left reaches the end of what the box lays out.
      (way !== pos || (isOutermost && layers[d.id ?? ""]?.[len] === "fill"))
    );
  };
  /**
   * Lists what a group the build leaves out holds where it has moved by itself in the box around
   * it. What has moved with everything else in the box is listed on the box, unless the box leaves
   * that side free.
   */
  const compareOffset = (d: Node) => {
    const above = D[holdersOf(d)[0] ?? -1];
    if (!above || fieldBoxes.has(above.i)) {
      return;
    }
    const around = aroundOf(above);
    const boxFree = around.free;
    // A box as large as what it holds still places by its alignment what is less wide than another.
    const loose = new Set([
      ...boxFree,
      ...freeSides(layers[above.id ?? ""]),
      ...freeIn(d.i),
    ]);
    const [boxMine, boxTheirs] = [designPlaceOf(above.i), placeOf(above.i)];
    const own = insetsOf(d, span([designPlaceOf(d.i)]));
    const alone = insetsMoved(above.i, [d.i]);
    const across = around.pos === "x" ? "y" : "x";
    for (const [start, end, pos, len] of [
      [3, 1, "x", "width"],
      [0, 2, "y", "height"],
    ] as const) {
      const isAsLarge = Math.abs(boxMine[len] - boxTheirs[len]) <= NEAR;
      const isMoved = (side: number) => {
        // At its end only what is set there: the box may have grown with what is beside the group.
        const isSetThere =
          pos === across &&
          !loose.has(side) &&
          (side === start || loose.has(start));
        const off = alone[side] as number;
        const together = around.moved[side] as number;
        return (
          (isSetThere || (isAsLarge && isHeldByGroup(d, side, around))) &&
          Math.abs(off) > NEAR &&
          (boxFree.has(side) || Math.abs(off - together) > NEAR)
        );
      };
      const together = around.moved[start] as number;
      // What has moved with the rest at its start has moved at its end too, and is listed once.
      const isWithRest =
        !boxFree.has(start) &&
        Math.abs(together) > NEAR &&
        Math.abs((alone[start] as number) - together) <= NEAR;
      const moved = isWithRest ? undefined : [start, end].find(isMoved);
      if (moved !== undefined) {
        const space = own[moved] as number;
        listInset(d.i, pair.get(d.i) as number, moved, [
          space,
          space + (alone[moved] as number),
        ]);
      }
    }
  };
  /** Whether `n` is a text whose own edge shows nowhere: only its words say where it is. */
  const isWordsOnly = (n: Node) =>
    n.text !== "" && n.text !== BLANK && !draws(n);
  /**
   * Whether `n` is a field with the room after its words that they are typed into. One with its
   * words elsewhere says how wide they are.
   */
  const isOpenField = (n: Node) => isField(n) && n.words?.side === undefined;
  /**
   * Whether the build's `b` is such a field for the text `d`, wider than its words by more than a
   * face makes them. A little room is its own where the design's element has some and is nearer as
   * wide as it.
   */
  const hasRoomFor = (b: Node, d: Node) => {
    const [words, own] = [wordsOf(d).width, boxOf(d).width];
    const { width } = wordsOf(b);
    const isAsWide = width - words <= words / 10;
    const isAsDrawn =
      own > words + NEAR && Math.abs(width - own) < Math.abs(width - words);
    return isOpenField(b) && (isAsDrawn || !isAsWide);
  };
  /** Whether `n` is a field with that room before its words. */
  const isRightField = (n: Node) => isField(n) && isAtRight(n);
  /** Where the words of the text `d` are in the build's field `b`, which has them at `place`. */
  const fieldPlacesOf = (d: Node, b: Node, place: CheckBox): Places => {
    const mine = wordsOf(d);
    const built = b.words && !isOpenField(b) ? b.words : place;
    const { width } = hasRoomFor(b, d) || isOpenField(d) ? mine : built;
    return { mine, theirs: { ...boxOf(place), width, x: built.x } };
  };
  /**
   * Where `k` is seen: the words of a text and what a group that draws nothing holds, for how
   * large the element around them is shows nowhere.
   */
  const seenPlacesOf = (k: number): Places => {
    const d = D[k] as Node;
    const b = B[pair.get(k) as number] as Node;
    if (worded.has(k) && isWordsOnly(d) && d.words) {
      return fieldPlacesOf(d, b, placeOf(k));
    }
    if (worded.has(k) || joined.has(k)) {
      return placesOf(k);
    }
    if (isWordsOnly(d) && !draws(b)) {
      const [mine, theirs] = [wordsOf(d), seenWordsOf(d, b)];
      const width =
        hasRoomFor(b, d) || isOpenField(d) ? mine.width : theirs.width;
      return { mine, theirs: { ...theirs, width } };
    }
    const kids = d.text === "" ? pairedKids(d) : [];
    return kids.length > 0 && isBare(d) ? spanOf(kids) : placesOf(k);
  };
  /** The place of all of `kids` together, as they are seen. */
  const spanOf = (kids: readonly number[]): Places => {
    const places = kids.map(seenPlacesOf);
    return {
      mine: boxAt(span(places.map((p) => p.mine))),
      theirs: boxAt(span(places.map((p) => p.theirs))),
    };
  };
  /** Whether the layer `d` shares out the space left in it between the things it holds. */
  const sharesOut = (d: Node) => {
    const align = layers[d.id ?? ""]?.align;
    return align === "between" || align === "around";
  };
  /** How much wider or narrower the build's face makes the words in `kids`. */
  const faceIn = (kids: readonly number[]): number =>
    kids
      .map((k) => {
        const d = D[k] as Node;
        const b = B[pair.get(k) as number] as Node;
        if (d.text === "") {
          return faceIn(pairedKids(d));
        }
        return isOpenField(d) || hasRoomFor(b, d)
          ? 0
          : Math.abs(wordsOf(b).width - wordsOf(d).width);
      })
      .reduce((sum, off) => sum + off, 0);
  /**
   * What of the children of `d` its layout holds to a place along `way`: their middle where it
   * centres them, their end where it sets them there, else their start. Where the layout is not
   * known, whichever is at its place.
   */
  const heldAt = (d: Node, way: Way): readonly number[] => {
    const layer = layers[d.id ?? ""];
    if (!directionOf(layer)) {
      return ANYWHERE;
    }
    const free = freeSides(layer);
    if (!free.has(way.start)) {
      return [START];
    }
    return [free.has((way.start + 2) % 4) ? MIDDLE : END];
  };
  /**
   * How far along `way` the build has `kids` from their place in the box `d`: 0 where they are seen
   * at it, for a padding of one box may stand for that of another, and an element that draws
   * nothing may be larger than what it holds.
   */
  const awayBy = (
    d: Node,
    kids: readonly number[],
    way: Way,
    points = heldAt(d, way)
  ): number => {
    const all: Places = {
      mine: boxAt(span(kids.map(designPlaceOf))),
      theirs: boxAt(span(kids.map(placeOf))),
    };
    const seen = spanOf(kids);
    // How wide the element of a text is shows nowhere: its words alone say where it is.
    const isText = kids.every((k) => isWordsOnly(D[k] as Node));
    // Another face moves an end of what holds its words, or both, by a layout of its own, and the
    // build may draw a box of another width around the words of a text.
    const isLoose = way === HORIZONTAL && (isText || faceIn(kids) >= 1);
    const offs = [
      ...(isText ? [] : [movedIn(boxPlacesOf(d.i), all, way, points)]),
      ...seenAroundOf(d).map((k) =>
        movedIn(boxPlacesOf(k), seen, way, isLoose ? ANYWHERE : points)
      ),
    ];
    return offAmong(offs);
  };
  /**
   * How far along `way` the build has the end of `k`, which is as far as anything in the box `d`
   * reaches, from its place, but for what the width of its words explains.
   */
  const endAwayBy = (d: Node, k: number, way: Way) => {
    const off = awayBy(d, [k], way, [END]);
    const n = D[k] as Node;
    const wider =
      n.text === ""
        ? 0
        : wordsOf(B[pair.get(k) as number] as Node)[way.len] -
          wordsOf(n)[way.len];
    return off >= Math.min(0, wider) - NEAR && off <= Math.max(0, wider) + NEAR
      ? 0
      : off;
  };
  /**
   * Whether `kids`, laid out from the top down, are in more than one column, and whether the build
   * has the columns the design does.
   */
  const columnsOf = (kids: readonly number[]) => {
    const meet = (a: CheckBox, b: CheckBox, { len, pos }: Way) =>
      Math.min(a[pos] + a[len], b[pos] + b[len]) - Math.max(a[pos], b[pos]) >
      NEAR;
    const pairs = kids.flatMap((k) =>
      kids.filter((o) => o > k).map((o) => [k, o] as const)
    );
    const isWrapped = [designPlaceOf, placeOf].some((of) =>
      pairs.some(
        ([k, o]) =>
          meet(of(k), of(o), VERTICAL) && !meet(of(k), of(o), HORIZONTAL)
      )
    );
    const isAlike = pairs.every(
      ([k, o]) =>
        meet(designPlaceOf(k), designPlaceOf(o), HORIZONTAL) ===
        meet(placeOf(k), placeOf(o), HORIZONTAL)
    );
    return { isAlike: !isWrapped || isAlike, isWrapped };
  };
  /** Whether the build has the starts, the middles or the ends of `kids` along `way` on one line. */
  const isLevel = (kids: readonly number[], way: Way) =>
    ANYWHERE.some((point) => {
      const at = kids
        .map((k) => seenPlacesOf(k).theirs)
        .map((box) => box[way.pos] + point * box[way.len]);
      return Math.max(...at) - Math.min(...at) <= NEAR;
    });
  /**
   * What holds `k` to its place in the box `d` along `way`, across the way that is laid out: the
   * room it fills, or else the box's layout, whose stretching starts one that hugs what it holds.
   */
  const heldAcross = (d: Node, k: number, way: Way) => {
    const layer = layers[d.id ?? ""];
    const size = directionOf(layer) && layers[D[k]?.id ?? ""]?.[way.len];
    const isStretching = (layer?.crossAlign ?? "stretch") === "stretch";
    if (size === "fill" || (size === "hug" && isStretching)) {
      return { isEndHeld: size === "fill", points: [START] };
    }
    const isEndHeld =
      directionOf(layer) !== undefined &&
      !freeSides(layer).has((way.start + 2) % 4);
    return { isEndHeld, points: heldAt(d, way) };
  };
  /** What of `kids` has left its place in the box `d` along `way`, across the way it is laid out. */
  const movedAcross = (
    d: Node,
    kids: readonly number[],
    way: Way,
    isWrapped: boolean
  ): readonly Moved[] => {
    const endOf = (k: number) => {
      const at = designPlaceOf(k);
      return at[way.pos] + at[way.len];
    };
    const end = Math.max(...kids.map(endOf));
    return (
      kids
        // A part a component draws has no place of its own among the layers.
        .filter((k) => D[k]?.id !== undefined)
        .map((k) => {
          const { isEndHeld, points } = heldAcross(d, k, way);
          const off = awayBy(d, [k], way, isWrapped ? [START] : points);
          // What reaches as far as anything in the box is held there by its end too.
          return off === 0 && isEndHeld && end - endOf(k) <= 1
            ? { isAtEnd: true, k, off: endAwayBy(d, k, way) }
            : { isAtEnd: points[0] === END, k, off };
        })
        .filter(({ off }) => Math.abs(off) > NEAR)
    );
  };
  /**
   * Whether something in the row `d` moved with its line for what is listed already: the wrong space
   * over a line above it, or the same gap between its things.
   */
  const togetherOnLines = (d: Node, { design }: Laid) => {
    const offs = design.map((line, n) => (n === 0 ? 0 : lineAwayBy(d, line)));
    const steps = offs.map((off, n) => off - (offs[n - 1] ?? 0));
    const gap = found.find((f) => f.at === d.i && f.kind === "gap");
    const told = [
      0,
      Number(gap?.build.split(", ")[0]) - Number(gap?.design.split(", ")[0]),
    ];
    const isTold = steps.map((step, n) =>
      [...told, ...steps.slice(1, n)].some((o) => Math.abs(step - o) <= NEAR)
    );
    const at = numbersIn(design);
    return ({ k, off }: Moved) => {
      const n = at.get(k) ?? 0;
      return (
        n > 0 &&
        isTold[n] === true &&
        Math.abs(off - (offs[n] as number)) <= NEAR
      );
    };
  };
  /**
   * Holds each thing in the box `d` to its own place in it across the way `main` it is laid out,
   * whatever is beside it. A box that aligns them all otherwise is one difference.
   */
  const compareAcross = (d: Node, b: Node, laid: Laid, main: Way) => {
    const way = main === HORIZONTAL ? VERTICAL : HORIZONTAL;
    const kids = laid.design.flat();
    const { isAlike, isWrapped } =
      main === HORIZONTAL
        ? { isAlike: isBrokenAlike(laid), isWrapped: !isUnbroken(laid) }
        : columnsOf(kids);
    // A field drawn as one with its box says how high what is beside it sits.
    const isOnFieldLine = way === VERTICAL && fieldAmong(kids) !== undefined;
    if (isOnFieldLine || !isAlike) {
      return;
    }
    const isTogether = togetherOnLines(d, laid);
    const moved = movedAcross(d, kids, way, isWrapped).filter(
      (one) => !isTogether(one)
    );
    const isOne = moved.length > 1 && isLevel(kids, way);
    // Its own space tells of that too.
    const isTold =
      isOne &&
      found.some((f) => f.at === d.i && (f.side ?? -1) % 2 === way.start % 2);
    for (const one of isTold ? [] : moved.slice(0, isOne ? 1 : undefined)) {
      listMoved({ at: d.i, mine: d, theirs: b }, way, one);
    }
  };
  /**
   * Whether `k` of `kids`, in the box `d`, is further from its place along `way` than the build's
   * face explains: wider words move what is beside them by no more than they are wider.
   */
  const isAway = (d: Node, k: number, kids: readonly number[], way: Way) =>
    Math.abs(awayBy(d, [k], way, ANYWHERE)) >
    faceIn(kids.filter((o) => o !== k)) + NEAR;
  /**
   * Whether one mistake explains how the build has the gaps between `ordered` along `way`, which
   * their box sets apart: a wrong space or size anywhere changes every other gap by the same.
   */
  const isOneSpace = (ordered: readonly number[], way: Way) => {
    const changes = ordered.slice(1).map((k, i) => {
      const ahead = seenPlacesOf(ordered[i] as number);
      const next = seenPlacesOf(k);
      const gapOf = (a: CheckBox, b: CheckBox) =>
        b[way.pos] - (a[way.pos] + a[way.len]);
      return gapOf(ahead.theirs, next.theirs) - gapOf(ahead.mine, next.mine);
    });
    const [least, most] = [Math.min(...changes), Math.max(...changes)];
    return changes.every((c) => c - least <= NEAR || most - c <= NEAR);
  };
  /**
   * What of `ordered`, which the box `d` sets apart along `main`, has left its place: the last from
   * its end, for the rest is set apart up to it, else the first that has where one mistake moved
   * them all, else each, those that moved together as one.
   */
  const movedApart = (
    d: Node,
    ordered: readonly number[],
    main: Way
  ): readonly Moved[] => {
    const last = ordered.at(-1) as number;
    const off = awayBy(d, [last], main, [END]);
    // What it sets apart up to its ends has the last at its end, whatever the face. The words of a
    // field that fills the row say where it starts, not where it ends.
    const isStrict =
      layers[d.id ?? ""]?.align === "between" &&
      !(isFilling(last) && isOpenField(D[last] as Node));
    const isLastAway = isStrict ? off !== 0 : isAway(d, last, ordered, main);
    if (isLastAway) {
      return [{ isAtEnd: true, k: last, off }];
    }
    const offs = ordered.map((k) =>
      isAway(d, k, ordered, main) ? awayBy(d, [k], main, ANYWHERE) : 0
    );
    const moved = ordered.flatMap((k, i) => {
      const own = offs[i] as number;
      const isWithLast = Math.abs(own - (offs[i - 1] ?? 0)) <= NEAR;
      return own === 0 || isWithLast ? [] : [{ isAtEnd: false, k, off: own }];
    });
    return isOneSpace(ordered, main) ? moved.slice(0, 1) : moved;
  };
  /** Whether a gap between what `d` holds is listed. */
  const hasGapListed = (d: Node) =>
    found.some((f) => f.at === d.i && f.kind === "gap");
  /**
   * What of `ordered`, in `d` along `main`, from its start or filling it, has left its place beside
   * the words of a text: the words themselves, and what stands after the space a text leaves over in
   * a row. What has a gap between is held together, and has moved where all of it has, but not where
   * what is before it moved as far or its words are still in the middle of what is left them. A gap
   * or a space listed already tells of what moved with it: all after it in a row that is not full,
   * what is just before it, and centred words, which move with either end of their element.
   */
  const movedByWords = (
    d: Node,
    ordered: readonly number[],
    main: Way
  ): readonly Moved[] => {
    if (main !== HORIZONTAL) {
      return [];
    }
    const runs: number[][] = [];
    for (const [i, k] of ordered.entries()) {
      const isApart =
        i === 0 || besideWords(d, ordered[i - 1] as number, k)?.isLeftOver;
      if (isApart) {
        runs.push([k]);
      } else {
        runs.at(-1)?.push(k);
      }
    }
    // How far `thing` is from its place at `point` of the box, or of one around it.
    const offAt = (thing: Places, point: number) =>
      offAmong(
        seenAroundOf(d).map((around) =>
          movedIn(boxPlacesOf(around), thing, HORIZONTAL, [point])
        )
      );
    // Words first in a row that is set at its start are held to that start, those set at the right
    // or in the middle only where nothing fills the row.
    const isHeldByStart = (k: number) => {
      const n = D[k] as Node;
      const isFirst = k === ordered[0] && isSetAtStart(d) && isWordsOnly(n);
      return isFirst && (n.words?.side === undefined || isRowHugging(d));
    };
    // Where the words of `k` are set, which no face moves: in an element as wide as they are, that is
    // where it starts.
    const setAt = (k: number): Places => {
      const n = D[k] as Node;
      const hasRoom = boxOf(n).width - wordsOf(n).width > NEAR;
      const side = hasRoom ? n.words?.side : undefined;
      const from = side === undefined ? START : POINTS[side];
      const pointOf = (at: CheckBox) => ({
        ...at,
        width: 0,
        x: at.x + from * at.width,
      });
      const { mine, theirs } = seenPlacesOf(k);
      return { mine: pointOf(mine), theirs: pointOf(theirs) };
    };
    // Words last in the row, set at the right and nearer that side, are held there: narrower ones
    // that moved from it may still start where they did. Words that reach out of their box, in the
    // design or in a wider face, are held nowhere.
    const isHeldByRight = (k: number) => {
      const n = D[k] as Node;
      const words = span([wordsOf(n)]);
      const spaces = insetsOf(d, words);
      return (
        k === ordered.at(-1) &&
        isWordsOnly(n) &&
        isAtRight(n) &&
        words.right <= n.x + n.width + NEAR &&
        (spaces[1] as number) < (spaces[3] as number)
      );
    };
    const offOf = (k: number) => {
      if (isHeldByStart(k)) {
        return offAt(setAt(k), START);
      }
      const others = ordered.filter((o) => o !== k);
      const isHeld = !isSpaceTold && isHeldByRight(k);
      const offRight = isHeld ? offAt(seenPlacesOf(k), END) : 0;
      if (offRight < -NEAR - faceIn(others)) {
        return offRight;
      }
      return isAway(d, k, ordered, HORIZONTAL)
        ? awayBy(d, [k], HORIZONTAL, ANYWHERE)
        : 0;
    };
    const isFull = isFullRow(d);
    const isFromStart = heldAt(d, HORIZONTAL)[0] === START;
    const isGapTold = hasGapListed(d);
    const isTold = !isFull && isGapTold;
    const isSpaceTold =
      isGapTold || found.some((f) => f.at === d.i && (f.side ?? 0) % 2 === 1);
    const isAtEnd = (i: number) => i > 0 && i === runs.length - 1;
    const offsOf = runs.map((run, i) => {
      // What stands at the end, past the space a text leaves over, is held there by its end, but for
      // words: wider ones beside it reach back into that space, and hide no move of it.
      const isHeldByEnd =
        isFull && isAtEnd(i) && !hasWordsAt(run.at(-1) as number, END);
      return run.map((k) =>
        isHeldByEnd ? offAt(seenPlacesOf(k), END) : offOf(k)
      );
    });
    return runs.flatMap((run, i) => {
      const [first, last] = [run[0], run.at(-1)] as [number, number];
      const offs = offsOf[i] as number[];
      const off = offs[0] as number;
      const offAhead = offsOf[i - 1]?.at(-1) ?? 0;
      const offBehind = offsOf[i + 1]?.[0] ?? 0;
      const isStill =
        offs.includes(0) ||
        (i > 0 && isTold) ||
        Math.abs(off - offAhead) <= NEAR ||
        (isGapTold && Math.abs(off - offBehind) <= NEAR) ||
        run.some((k) => isStillCentred(d, k)) ||
        (isSpaceTold && run.some(isCentredInOwn)) ||
        (runs.length === 1 && isFromStart && !isWordsOnly(D[first] as Node));
      return isStill
        ? []
        : [{ isAtEnd: isAtEnd(i), k: isAtEnd(i) ? last : first, off }];
    });
  };
  /**
   * What of `ordered`, the things in the box `d` along the way `main` it is laid out, has left the
   * place the layout holds it to: the last of what it sets at the end, all of what it centres, any
   * of what it sets apart. What starts at the start, and in a row that is full, has only its gaps,
   * the box's own space, and what its texts leave over.
   */
  const movedAlong = (
    d: Node,
    ordered: readonly number[],
    main: Way
  ): readonly Moved[] => {
    if (sharesOut(d) && ordered.length > 1) {
      return movedApart(d, ordered, main);
    }
    const [point] = heldAt(d, main);
    if (point === START || (main === HORIZONTAL && isFullRow(d))) {
      return movedByWords(d, ordered, main);
    }
    const [first, last] = [ordered[0], ordered.at(-1)] as [number, number];
    const isFirstAway = isAway(d, first, ordered, main);
    const isLastAway = isAway(d, last, ordered, main);
    // A gap listed already tells of the move where only one end of the things is elsewhere.
    const isTold =
      !(isFirstAway && (point === END || isLastAway)) && hasGapListed(d);
    // Where words end says less than where an edge does: their element may fill the row.
    const isLoose =
      point === END && !isLastAway && isWordsOnly(D[last] as Node);
    if (isTold || isLoose) {
      return [];
    }
    if (point === END) {
      return [{ isAtEnd: true, k: last, off: awayBy(d, [last], main, [END]) }];
    }
    return [{ isAtEnd: false, k: first, off: awayBy(d, ordered, main) }];
  };
  /** Holds what is in the box `d` to its place along the way `main` it is laid out. */
  const compareAlong = (d: Node, b: Node, laid: Laid, main: Way) => {
    // A row written from its right and set at its end is held at its left, as its insets are.
    const isAtLeft = laid.isFromRight && heldAt(d, main)[0] === END;
    if (!(holdsAlong(d) && isBrokenAlike(laid)) || isAtLeft) {
      return;
    }
    const moved = laid.design.map((line) => movedAlong(d, line, main));
    // The first line that moved tells of them all, unless the space around them all does.
    const isTold =
      !isUnbroken(laid) &&
      found.some((f) => f.at === d.i && (f.side ?? 0) % 2 === 1);
    for (const one of isTold ? [] : (moved.find((of) => of.length > 0) ?? [])) {
      listMoved({ at: d.i, mine: d, theirs: b }, main, one);
    }
  };
  /** Whether `k` draws its own edge and holds no layer, so that nothing but a box holds it. */
  const isEdgeOnly = (k: number) => {
    const n = D[k] as Node;
    return (
      n.id !== undefined &&
      draws(n) &&
      pairedKids(n).length === 0 &&
      !(joined.has(k) || worded.has(k))
    );
  };
  /**
   * The order of the box's children along `axis`, and the gaps between them where the order is the
   * design's. Whether it is.
   */
  const compareNext = (
    d: Node,
    b: Node,
    laid: Laid,
    axis: ReturnType<typeof axisOf>
  ): boolean => {
    if (compareOrder(d, b, laid, axis[0])) {
      linkToOrder(d, laid, axis[0]);
      return false;
    }
    if (!sharesOut(d)) {
      compareGaps(d, b, laid, axis);
      linkToGap(d, laid.design.flat(), axis[0]);
      if (isUnbroken(laid)) {
        linkMovedEnd(d, laid.design.flat(), axis);
      }
    }
    return true;
  };
  /**
   * The text that is all the seen box `d` holds, straight in it or in bare boxes that fill it, and
   * whose padding is that of `d`: it is no field, and draws nothing or is one element with `d` in
   * the build.
   */
  const textFilling = (
    d: Node,
    kids: readonly number[]
  ): number | undefined => {
    const own = D[kids[0] ?? -1];
    if (
      kids.length !== 1 ||
      !(own && pair.has(own.i) && draws(d)) ||
      !(fillsInside(d, own) || sameBox(d, own))
    ) {
      return;
    }
    if (own.text === "") {
      return isSeen(own) ? undefined : textFilling(d, spacedKids(own));
    }
    const isOne = pair.get(own.i) === pair.get(d.i);
    return (isWordsOnly(own) || isOne) && !isField(own) ? own.i : undefined;
  };
  /**
   * Whether the one child of `d` is drawn at its place and passes the question of the space in it
   * down, but for what holds nothing itself and draws its own edge, as a button does. One that fills
   * `d` up to its border and is one element with it in the build always does.
   */
  const passesOn = (d: Node, kids: readonly number[]) => {
    const [only = -1] = kids;
    const inner = D[only];
    if (kids.length !== 1 || !inner) {
      return false;
    }
    const isOne = pair.get(only) === pair.get(d.i);
    return (
      (isOne && fillsInside(d, inner)) ||
      (!(leftOut.has(only) || isEdgeOnly(only)) &&
        sameBox(designPlaceOf(only), d))
    );
  };
  const placedKnown = new Map<number, ReadonlySet<number>>();
  /**
   * Whether the group `d` is found in an element of another size that does not hold all of `kids`:
   * one around some of them, which says nothing of where the group is.
   */
  const isAroundSome = (d: Node, kids: readonly number[]) => {
    const { mine, theirs } = placesOf(d.i);
    if (
      leftOut.has(d.i) ||
      ![VERTICAL, HORIZONTAL].some(
        ({ len }) => Math.abs(growthOf(mine, theirs, len)) > NEAR
      )
    ) {
      return false;
    }
    const held = within(pair.get(d.i) as number);
    return !kids.every((k) => held.has(pair.get(k) as number));
  };
  /** The children of `d` that it places by their own `x` and `y`, as a group does. */
  const placedInGroup = (d: Node): ReadonlySet<number> => {
    const kids = placedKnown.get(d.i) ?? readPlacedInGroup(d);
    placedKnown.set(d.i, kids);
    return kids;
  };
  const readPlacedInGroup = (d: Node): ReadonlySet<number> => {
    if (
      layers[d.id ?? ""]?.type !== "group" ||
      (isOfField(d.i) && !leftOut.has(d.i))
    ) {
      return new Set();
    }
    const isPlacedIn = (k: number) =>
      upTo(
        [k, ...ancestors(D, D[k] as Node)].map((n) => D[n] as Node),
        (n) => n === d
      ).some((n) => inSight.design[drawnFrom(n)]?.placed === true);
    const kids = pairedKids(d);
    return new Set(isAroundSome(d, kids) ? [] : kids.filter(isPlacedIn));
  };
  /** The line that says that the build has the layer `d` of another size along `way`, if any. */
  const sizeToldOf = (d: Node, { len }: Way) =>
    Math.abs(growthOf(designPlaceOf(d.i), sizedAs(d.i), len)) > NEAR
      ? found.find((f) => f.at === d.i && f.kind === "size")
      : undefined;
  /** Where the build has the children of the group `d` along `way`, from their place in it. */
  const shiftsIn = (
    d: Node,
    kids: readonly number[],
    way: Way
  ): readonly Shift[] => {
    const { len, pos } = way;
    const box = boxPlacesOf(leftOut.has(d.i) ? (holdersOf(d)[0] ?? d.i) : d.i);
    const isAlike = Math.abs(growthOf(box.mine, box.theirs, len)) <= NEAR;
    // How large a group that draws nothing is shows nowhere: with no line of its size, what it holds
    // is held to its start, or to its place in the boxes around it.
    const isHeldAtStart = isBare(d) && !isAlike && !sizeToldOf(d, way);
    const outer = isHeldAtStart
      ? seenAroundOf(d)
          .filter((k) => k !== d.i)
          .map(boxPlacesOf)
      : [];
    const goneFrom = (thing: Places, point: number, from: number) =>
      thing.theirs[pos] +
      point * thing.theirs[len] -
      (box.theirs[pos] + from * box.theirs[len]) -
      (thing.mine[pos] +
        point * thing.mine[len] -
        (box.mine[pos] + from * box.mine[len]));
    const boxesOf = (k: number): readonly Places[] => {
      const n = D[k] as Node;
      const seen = seenPlacesOf(k);
      if (isWordsOnly(n) && !(worded.has(k) || joined.has(k))) {
        const b = B[pair.get(k) as number] as Node;
        // Words of another size are held by the top of their lines too, or by the foot.
        return [seen, { mine: wordsOf(n), theirs: wordsOf(b) }];
      }
      return leftOut.has(k) ? [seen] : [placesOf(k), seen];
    };
    /** How far the build has a group it leaves out, which is as far as most of what it holds is. */
    const goneOfLost = (k: number) => {
      const n = D[k] as Node;
      const inner =
        leftOut.has(k) && placedInGroup(n).size > 0
          ? shiftsIn(n, pairedKids(n), way)
          : [];
      const by = inner.length > 0 ? movedAsOne(n, inner) : 0;
      return inner.some((s) => standsAt(s, by)) ? by : undefined;
    };
    return kids.map((k) => {
      const boxes = boxesOf(k);
      const from = isHeldAtStart || isAlike ? [START] : ANYWHERE;
      const lost = goneOfLost(k);
      const isAcross = len === "width";
      // Words are where they are across, however wide the box of their text is.
      const own = boxes.at(
        isAcross && isWordsOnly(D[k] as Node) ? -1 : 0
      ) as Places;
      return {
        boxes,
        // What it holds may have moved between two that have not, so its sides do not say it.
        ends:
          lost === undefined
            ? [goneFrom(own, START, START), goneFrom(own, END, END)]
            : [lost, lost],
        isAtOuter: outer.some((around) =>
          boxes.some(
            (thing) => Math.abs(movedIn(around, thing, way, ANYWHERE)) <= NEAR
          )
        ),
        isFromStart: isHeldAtStart,
        k,
        offs:
          lost === undefined
            ? boxes.flatMap((thing) =>
                ANYWHERE.flatMap((point) =>
                  from.map((at) => goneFrom(thing, point, at))
                )
              )
            : [lost],
      };
    });
  };
  /** Whether what is held as `of` says stands `by` from its place. */
  const standsAt = ({ isAtOuter, offs }: Shift, by: number) =>
    (by === 0 && isAtOuter) || offs.some((off) => Math.abs(off - by) <= NEAR);
  /**
   * How far the build has all of what a group holds from its place in it: not at all where one of
   * them is at its place, else as far as the most of them, or as the one that is most of the group.
   * A group the build leaves out has no place there, so the most of them say where it is, or the one
   * at its place that is most of the group.
   */
  const movedAsOne = (d: Node, shifts: readonly Shift[]) => {
    const still = shifts.filter((s) => standsAt(s, 0));
    if (still.length > 0 && !leftOut.has(d.i)) {
      return 0;
    }
    const areaOf = (k: number) => {
      const { height, width } = designPlaceOf(k);
      return height * width;
    };
    const [most] = [...new Set(shifts.map(({ offs }) => offs[0] as number))]
      .map((by) => {
        const at = shifts.filter((s) => standsAt(s, by)).map(({ k }) => k);
        return { area: Math.max(...at.map(areaOf)), by, count: at.length };
      })
      .sort((a, b) => b.count - a.count || b.area - a.area);
    const { bottom, left, right, top } = span(
      shifts.map(({ k }) => designPlaceOf(k))
    );
    const isMostOf = (area: number) =>
      area * 2 >= (bottom - top) * (right - left);
    const isStill =
      !most ||
      still.length >= most.count ||
      still.some(({ k }) => isMostOf(areaOf(k)));
    return isStill || !(most.count > 1 || isMostOf(most.area)) ? 0 : most.by;
  };
  /** Whether `a` is along `way` as far from `b` as in the design, by an end or the middle of each. */
  const keepsBeside = (a: Shift, b: Shift, { len, pos }: Way) =>
    a.boxes.some((one) =>
      b.boxes.some((other) =>
        [
          [START, START],
          [START, END],
          [MIDDLE, MIDDLE],
          [END, START],
          [END, END],
        ].some(([p, q]) => {
          const [mine, theirs] = (["mine", "theirs"] as const).map(
            (of) =>
              one[of][pos] +
              (p as number) * one[of][len] -
              other[of][pos] -
              (q as number) * other[of][len]
          ) as [number, number];
          return Math.abs(theirs - mine) <= NEAR;
        })
      )
    );
  /**
   * What the build lacks in the group `d`: where it is along `way`, and the room it takes with the
   * space to what is next to it, on the side that things go to by `sign`.
   */
  const roomsOfLost = (d: Node, sign: number, { len, pos }: Way) => {
    const lost = layerKids(d).filter((k) => !pair.has(k));
    const kids = lost.length > 0 ? pairedKids(d).map(designPlaceOf) : [];
    return lost.map((k) => {
      const m = D[k] as Node;
      const spaces = kids
        .map((o) =>
          sign < 0 ? o[pos] - m[pos] - m[len] : m[pos] - o[pos] - o[len]
        )
        .filter((space) => space >= 0);
      const beside = spaces.reduce(
        (a, b) => Math.min(a, b),
        Number.POSITIVE_INFINITY
      );
      return { at: m[pos], room: m[len] + (spaces.length > 0 ? beside : 0) };
    });
  };
  const leastOf = ({ offs }: Shift, by: number) =>
    offs
      .map((off) => off - by)
      .reduce((least, off) => (Math.abs(off) < Math.abs(least) ? off : least));
  /**
   * How much larger or smaller the build has what is held as `of` says along `way`. Words push what
   * is beside them by how wide their one line is, whatever the box of their text is, and what is
   * under them by their lines, whose height alone counts where a line tells of another look.
   */
  const grownBy = ({ boxes, k }: Shift, { len }: Way) => {
    const isWords = isWordsOnly(D[k] as Node);
    if (isWords && len === "width") {
      const { mine, theirs } = boxes.at(-1) as Places;
      return isOnOneLine(k) ? Math.abs(growthOf(mine, theirs, len)) : 0;
    }
    const isQuiet = isWords && !found.some((f) => f.at === k);
    return Math.max(
      ...(isQuiet ? boxes.slice(0, 1) : boxes).map(({ mine, theirs }) =>
        Math.abs(growthOf(mine, theirs, len))
      )
    );
  };
  /**
   * Those of `off` that have moved with another of `shifts`, which has another size or moved so, by
   * no more than all of those sizes make, or that went to the place of what the build lacks in `d`,
   * or from that of what it adds there.
   */
  const movedWith = (
    d: Node,
    shifts: readonly Shift[],
    off: readonly Shift[],
    by: number,
    way: Way
  ) => {
    const { pos } = way;
    const rooms = new Map(
      [-1, 1].map((sign) => [sign, roomsOfLost(d, sign, way)])
    );
    const added = found.flatMap((f) => {
      const b = B[f.buildAt ?? -1];
      return f.kind === "extra" && b && under(f.at, d.i) ? [b] : [];
    });
    const isIntoLost = ({ k }: Shift, gone: number) => {
      const sign = Math.sign(gone);
      const from = designPlaceOf(k)[pos];
      const room = (rooms.get(sign) ?? [])
        .filter((lost) => (lost.at - from) * sign > 0)
        .reduce((sum, lost) => sum + lost.room, 0);
      return Math.abs(gone) <= room + NEAR;
    };
    const isOffAdded = ({ k }: Shift, gone: number) => {
      const at = placeOf(k);
      const own = { ...boxOf(at), [pos]: at[pos] - gone };
      return added.some((b) => meets(own, b));
    };
    const isByCount = (s: Shift) =>
      isIntoLost(s, leastOf(s, by)) || isOffAdded(s, leastOf(s, by));
    const grown = shifts.map((s) => grownBy(s, way));
    const push = grown.reduce((sum, more) => sum + more, 0);
    const byCount = new Set(off.filter(isByCount));
    const movers = new Set([
      ...shifts.filter((_, i) => (grown[i] as number) > 0),
      ...byCount,
    ]);
    return new Set(
      off.filter(
        (s) =>
          byCount.has(s) ||
          (Math.abs(leastOf(s, by)) <= push + NEAR &&
            [...movers].some((m) => m !== s && keepsBeside(s, m, way)))
      )
    );
  };
  /** The places of layers that have moved by themselves in a group, which wait for all other spaces. */
  const ownPlaces: Found[] = [];
  /**
   * Lists where `s`, which the group `d` places, is along `way`, by the side it is nearest to: in a
   * group the build leaves out, from where that is, `by` from its place.
   */
  const listOwnPlace = (d: Node, s: Shift, by: number, way: Way) => {
    const { boxes, k } = s;
    const isWords = isWordsOnly(D[k] as Node);
    const spaces = insetsOf(
      d,
      span([isWords ? (boxes[0] as Places).mine : designPlaceOf(k)])
    );
    const end = (way.start + 2) % 4;
    const [spaceAtStart, spaceAtEnd] = [way.start, end].map((of) =>
      Math.abs(spaces[of] as number)
    ) as [number, number];
    const isAtEnd = spaceAtEnd < spaceAtStart - NEAR && !s.isFromStart;
    const side = isAtEnd ? end : way.start;
    const space = spaces[side] as number;
    const off = s.ends[isAtEnd ? 1 : 0] - by;
    if (Math.abs(off) <= NEAR) {
      return;
    }
    // Another size of the group moves what it holds from its start by no more than the group grew.
    const size = sizeToldOf(d, way);
    const grown = growthOf(designPlaceOf(d.i), sizedAs(d.i), way.len);
    const [gone] = s.ends;
    const isBySize =
      gone * grown > 0 && Math.abs(gone) <= Math.abs(grown) + NEAR;
    ownPlaces.push({
      at: k,
      build: round(space + (isAtEnd ? -off : off)),
      buildAt: pair.get(k) as number,
      ...(size && isBySize && { cause: size }),
      design: round(space),
      kind: "inset",
      ofGroup: d.i,
      side,
      what: `inset ${SIDE_NAMES[side]}`,
    });
  };
  /**
   * Compares where the group `d` has what it places, `those`, along `way`: each by its own distance
   * from the group's sides, but for what all of them moved by, which is the group's, and for what
   * moved with another of another size, or with what the build lacks or adds.
   */
  const comparePlaced = (
    d: Node,
    those: ReadonlySet<number>,
    way: Way
  ): Placing => {
    const shifts = shiftsIn(d, pairedKids(d), way);
    /** What has moved by itself, but for the `whole` that all of them have moved. */
    const movedBut = (whole: number) => {
      const off = shifts.filter((s) => !standsAt(s, whole));
      const led =
        off.length > 0
          ? movedWith(d, shifts, off, whole, way)
          : new Set<Shift>();
      return {
        by: whole,
        isStill: off.length === 0 && whole === 0,
        moved: off.filter((s) => those.has(s.k) && !led.has(s)),
      };
    };
    const all = movedBut(movedAsOne(d, shifts));
    const isOwn = new Set(all.moved);
    const startOf = (of: readonly Shift[]) =>
      Math.min(...of.map(({ k }) => designPlaceOf(k)[way.pos]));
    // The group's line is of the space at its start. Where what is there moved by itself, that is no
    // place of the others, and each is told of on its own.
    const isOfAll =
      all.by === 0 ||
      leftOut.has(d.i) ||
      startOf(shifts.filter((s) => !isOwn.has(s))) - startOf(shifts) <= NEAR;
    const { by, isStill, moved } = isOfAll ? all : movedBut(0);
    for (const s of moved) {
      listOwnPlace(d, s, leftOut.has(d.i) ? by : 0, way);
    }
    const { mine, theirs } = placesOf(d.i);
    return {
      by,
      isAsDrawn:
        isStill &&
        Math.abs(growthOf(mine, theirs, way.len)) <= NEAR &&
        // The box of a text may be wider than its words, which says nothing of where they are.
        shifts.every(
          (s) => isWordsOnly(D[s.k] as Node) || grownBy(s, way) <= NEAR
        ),
      moved: new Set(moved.map(({ k }) => k)),
    };
  };
  /**
   * The space in the group `d`, which places `those` of what it holds: where each of them is, then
   * what is between the group's sides and those that did not move by themselves.
   */
  const compareGroup = (d: Node, b: Node, those: ReadonlySet<number>) => {
    const kids = pairedKids(d);
    const laid = laidAlong(d, kids, axisOf(d, kids)[0]);
    const above = D[holdersOf(d)[0] ?? -1];
    const isItselfPlaced = above !== undefined && placedInGroup(above).has(d.i);
    const ways = [VERTICAL, HORIZONTAL].map((way) =>
      comparePlaced(d, those, way)
    );
    if (leftOut.has(d.i)) {
      if (!isItselfPlaced && ways.every(({ moved }) => moved.size === 0)) {
        compareOffset(d);
      }
      return;
    }
    const all = insetsOf(d, span(kids.map(designPlaceOf)));
    const compareSide = (side: number, isFreeToo: boolean) => {
      const { by, isAsDrawn, moved } = ways[side % 2] as Placing;
      const rest = kids.filter((k) => !moved.has(k));
      // Beside what is at its place, what moved is all there is to tell of.
      if (isAsDrawn || rest.length === 0 || (moved.size > 0 && by === 0)) {
        return;
      }
      const du = span(rest.map(designPlaceOf));
      const dIn = insetsOf(d, du);
      // Nor is the space at a side that of the rest, where what moved is what is there.
      if (Math.abs((dIn[side] as number) - (all[side] as number)) > NEAR) {
        return;
      }
      const bIn = insetsOf(asBuilt(b), span(rest.map(placeOf)));
      if (isFreeToo || !freeOf(d, rest, du, dIn).has(side)) {
        const at = [dIn[side] as number, bIn[side] as number] as const;
        compareInset(d, b, rest, side, spacesOf(d, b, side, at), laid);
      }
    };
    for (const side of [0, 1, 2, 3]) {
      compareSide(side, false);
    }
    // Where all of it moved, the place of its words is known too, which are else free to start.
    const isTold = ({ start }: Way) =>
      found.some((f) => f.at === d.i && (f.side ?? -1) % 2 === start % 2) ||
      stackEnds.some((of) => of.at === d && of.side % 2 === start % 2);
    for (const way of [VERTICAL, HORIZONTAL]) {
      if ((ways[way.start % 2] as Placing).by !== 0 && !isTold(way)) {
        compareSide(way.start, true);
      }
    }
  };
  /** The rows the build breaks elsewhere than the design does, with its things in their order. */
  const brokenElsewhere = new Map<number, Laid>();
  /** The space around and between `kids`, children of `d`, and their order. */
  const compareLaid = (d: Node, b: Node, kids: number[]) => {
    const axis = axisOf(d, kids);
    const lost = layerKids(d).filter((k) => !pair.has(k));
    const laid = laidAlong(d, kids, axis[0], lost);
    // Where the group `d` has what it places is compared by then.
    if (placedInGroup(d).size === 0) {
      if (leftOut.has(d.i)) {
        compareOffset(d);
      } else {
        compareInsets(d, b, kids, laid);
      }
    }
    // A photo is where its frame holds it: how it is set there says nothing more.
    if (
      framing.has(d.i) ||
      (kids.length > 1 && leftOut.has(d.i) && isMixedAround(d))
    ) {
      return;
    }
    // What each thing's place is depends on which is beside it, so a wrong order comes first.
    if (kids.length < 2 || compareNext(d, b, laid, axis)) {
      const main = axis[0] === "x" ? HORIZONTAL : VERTICAL;
      if (!isBrokenAlike(laid)) {
        brokenElsewhere.set(d.i, laid);
      }
      compareAcross(d, b, laid, main);
      compareAlong(d, b, laid, main);
    }
  };
  /** Space around and between a box's children, and their order. */
  const compareSpacing = (d: Node, b: Node) => {
    const mixed = mixedKids(d);
    const kids = mixed ?? spacedKids(d);
    const filling = textFilling(d, kids);
    if (filling !== undefined) {
      compareFilled(d, b, filling);
      return;
    }
    if (
      kids.length === 0 ||
      passesOn(d, kids) ||
      (kids.length === 1 && spacedAround(d))
    ) {
      return;
    }
    const inGroup = placedInGroup(d);
    if (inGroup.size === 0) {
      compareLaid(d, b, kids);
      return;
    }
    compareGroup(d, b, inGroup);
    // What a group places has no other thing beside it that says where it is.
    const stacked = kids.filter((k) => !inGroup.has(k));
    if (stacked.length > 0) {
      compareLaid(d, b, stacked);
    }
  };
  const compareAllSpacing = () => {
    for (const di of pair.keys()) {
      const d = D[di] as Node;
      if (d.text === "" && d.id !== undefined) {
        compareSpacing(d, placeOf(di));
      }
      const edge = worded.has(di) ? undefined : joined.get(di)?.edge;
      if (edge) {
        compareWords(d, B[pair.get(di) as number] as Node, edge);
      }
    }
    listStackEnds();
    found.push(...ownPlaces);
  };
  compareAllSpacing();
  /** What of the build holds all of the row `d`, which has no pair, and nothing of another layer. */
  const boxOfItems = (d: Node, { build }: Laid): Node | undefined => {
    const [first, ...others] = build
      .flat()
      .map((k) => B[pair.get(k) as number] as Node);
    let inside: ReadonlySet<number> = new Set();
    const box = ancestors(B, first as Node).find((n) => {
      inside = within(n);
      return others.every((o) => inside.has(o.i));
    });
    const isOfAnother = [...pair].some(
      ([k, n]) => inside.has(n) && !(leftOut.has(k) || under(k, d.i))
    );
    return isOfAnother ? undefined : B[box ?? -1];
  };
  /**
   * What the build has wider or narrower than the design, where that is why the row `d` is: the
   * outermost box around it as much so, or itself. Nothing where that fills what it is in, or the
   * words beside it may be why.
   */
  const ofOtherWidth = (d: Node, b: Node) => {
    const off = b.width - d.width;
    const around = holdersOf(d);
    const last = around.findIndex((k) => Math.abs(widerBy(k) - off) > NEAR);
    const its = [d.i, ...around.slice(0, Math.max(last, 0))].at(-1) as number;
    const beside = pairedKids(D[around[last] ?? 0] as Node);
    const isItsOwn =
      last >= 0 &&
      layers[D[its]?.id ?? ""]?.width !== "fill" &&
      Math.abs(off) > NEAR + faceIn(beside);
    return isItsOwn ? its : undefined;
  };
  /**
   * The first line that differs of a row, each from where the design writes it, and what comes on it
   * up to where the build breaks it, or up to what the build has on it still.
   */
  const breakOf = ({ build, design, isFromRight }: Laid) => {
    const asWritten = (lines: Laid["build"]) =>
      isFromRight ? lines.map((of) => of.toReversed()) : lines;
    const [mine, theirs] = [asWritten(design), asWritten(build)];
    const n = mine.findIndex((of, i) => of.length !== theirs[i]?.length);
    const [line, built] = [mine[n] ?? [], theirs[n] ?? []];
    const isLonger = built.length > line.length;
    const next = isLonger
      ? [...line, ...(mine[n + 1] ?? []).slice(0, 1)]
      : line.slice(0, built.length + 1);
    return { built, isLonger, line, next };
  };
  /**
   * The least space the row `d` of the design keeps between two things on a line: its gap, or less
   * where two on one of its `lines` are nearer.
   */
  const leastBetween = (d: Node, lines: Laid["design"]) =>
    Math.min(
      d.wraps?.gap ?? 0,
      ...lines.flatMap((line) =>
        line
          .slice(1)
          .map((k, i) => spaceBetween(line[i] as number, k, placesOf).design)
      )
    );
  /**
   * Whether the build breaks a line of the row `d` where nothing it draws there says why: not the
   * width of the row, nor its face, which may have made the words on it wider or narrower, but for
   * those on several lines, which are as wide as their box lets them. Only the first line that
   * differs is asked of, as those after it start elsewhere for that.
   */
  const isBrokenByItself = (d: Node, b: Node, laid: Laid) => {
    const { built, isLonger, line, next } = breakOf(laid);
    const spaces = insetsOf(d, span(laid.design.flat().map(designPlaceOf)));
    const face = faceIn(next.filter(isOnOneLine));
    // What is over beside things in the middle is no padding: more may stand there in another face.
    const align = layers[d.id ?? ""]?.align;
    const isMiddle = align === "center" || align === "around";
    const beside =
      face > 0 && isMiddle
        ? 0
        : Math.min(spaces[1] as number, spaces[3] as number);
    const wider = b.width - d.width;
    const widthOf = (kids: readonly number[]) =>
      boxAt(span(kids.map(designPlaceOf))).width;
    if (!isLonger) {
      const room = Math.max(
        d.width - 2 * beside,
        ...laid.design.map((of) => widthOf(of))
      );
      // Where another face is all but as wide as the room, it may be why.
      const spare = face > 0 ? -ROUNDED : ROUNDED;
      return widthOf(next) + face <= room + wider + spare;
    }
    // A row that breaks lets nothing out of it but what is alone on its line.
    if (boxAt(span(built.map(placeOf))).width > b.width + ROUNDED) {
      return true;
    }
    // The space a row shares out is there to take: what is on it needs no more than its gap.
    const gap = leastBetween(d, laid.design);
    const last = designPlaceOf(next.at(-1) as number).width;
    const least = sharesOut(d)
      ? next.reduce((sum, k) => sum + designPlaceOf(k).width + gap, -gap)
      : widthOf(line) + gap + last;
    return least - face > d.width - beside + wider + ROUNDED;
  };
  /** What breaks a row by being wider or narrower itself, which its face is not why of. */
  const breakerOf = (laid: Laid) => {
    const { isLonger, next } = breakOf(laid);
    return next.find(
      (k) =>
        layers[D[k]?.id ?? ""]?.width !== "fill" &&
        widerBy(k) * (isLonger ? -1 : 1) > NEAR + faceIn([k])
    );
  };
  /** Whether something listed says why the row `d`, the build's `b`, breaks elsewhere. */
  const isBreakTold = (d: Node, b: Node) =>
    found.some(
      (f) =>
        !(f.kind === "look" || f.kind === "order") &&
        (under(f.at, d.i) ||
          (f.kind === "extra" && within(b.i).has(f.buildAt ?? -1)))
    );
  /**
   * Lists why the row `d` breaks elsewhere than the design's where nothing else says so: the size of
   * a box around it, of a thing on it or its own, or, where it is as large, the space under what it
   * holds, or else after what is on the first line that differs.
   */
  const compareBreak = (d: Node, b: Node, laid: Laid) => {
    const wrong = ofOtherWidth(d, b);
    if (wrong !== undefined) {
      listSize(D[wrong] as Node, wrong === d.i ? b : placeOf(wrong));
      return;
    }
    const breaker = breakerOf(laid);
    if (breaker !== undefined) {
      listSize(D[breaker] as Node, placeOf(breaker));
      return;
    }
    if (!isBrokenByItself(d, b, laid)) {
      return;
    }
    if (!isOfSize(d, b, NEAR)) {
      listSize(d, b);
      return;
    }
    const [mine, theirs] = [
      insetsOf(d, span(laid.design.flat().map(designPlaceOf))),
      insetsOf(asBuilt(b), span(laid.build.flat().map(placeOf))),
    ];
    const space = [mine[2] as number, theirs[2] as number] as const;
    if (Math.abs(space[0] - space[1]) > NEAR) {
      listInset(d.i, b.i, 2, space);
      return;
    }
    const { built, line } = breakOf(laid);
    const end = heldAt(d, HORIZONTAL)[0] === END || laid.isFromRight ? 3 : 1;
    listInset(d.i, b.i, end, [
      insetsOf(d, span(line.map(designPlaceOf)))[end] as number,
      insetsOf(asBuilt(b), span(built.map(placeOf)))[end] as number,
    ]);
  };
  const compareBreaks = () => {
    for (const [di, laid] of brokenElsewhere) {
      const d = D[di] as Node;
      const b = leftOut.has(di) ? boxOfItems(d, laid) : placeOf(di);
      if (b && !isBreakTold(d, b)) {
        compareBreak(d, b, laid);
      }
    }
  };
  compareBreaks();
  /**
   * Lists the space inside a box under that of a group left out, where what the group holds is what
   * was nearest to that side and has moved by itself: the box's space tells of the same move. The
   * space of the group is itself under the box's order, or a gap in it, along the way it is laid out.
   */
  const linkToGroups = () => {
    for (const f of found) {
      const { at, side } = f;
      if (f.kind !== "inset" || side === undefined || !leftOut.has(at)) {
        continue;
      }
      const above = holdersOf(D[at] as Node)[0] ?? -1;
      const inset = found.find((g) => g.at === above && g.side === side);
      const kids = pairedKids(D[above] as Node);
      if (inset) {
        const rest = kids.filter((k) => k !== at);
        const moved = insetsMoved(above, rest)[side] as number;
        if (Math.abs(moved) <= NEAR) {
          inset.cause = f;
        }
      }
      const isAlong =
        (axisOf(D[above] as Node, kids)[0] === "x") === (side % 2 === 1);
      const told = found.find(
        (g) => g.at === above && (g.kind === "order" || g.kind === "gap")
      );
      if (isAlong && told) {
        f.cause = told;
      }
    }
  };
  linkToGroups();

  // Knock-ons: a size, inset or gap that follows from a change inside a child that changed size,
  // was taken out or was added; a box's insets and gaps that follow from its own size.
  const rootOf = (f: Found): Found => (f.cause ? rootOf(f.cause) : f);
  const depthOf = (f: Found) => (f.at >= 0 ? (D[f.at]?.depth ?? 0) : -1);
  const byDepth = [...found].sort(
    (a, b) =>
      depthOf(b) - depthOf(a) ||
      // At one layer, its size before its insets and gaps.
      Number(b.kind === "size") - Number(a.kind === "size")
  );
  /**
   * Whether the space on `side` is another by what the icon `b` the build adds to a row takes of it,
   * with the gap beside it, or by half of that, where the row is centred.
   */
  const isTakenByAdded = ({ build, design, side }: Found, b: Node) => {
    const kids = addedToRow.has(b.i) ? (lineAround(b)?.kids ?? []) : [];
    const at = kids.findIndex((k) => within(k).has(b.i));
    const [own, last, next] = [at, at - 1, at + 1].map((n) => B[kids[n] ?? -1]);
    if (!(side !== undefined && own && (last ?? next))) {
      return false;
    }
    const [pos, len] =
      side % 2 === 1 ? (["x", "width"] as const) : (["y", "height"] as const);
    const takes = next
      ? next[pos] - own[pos]
      : own[pos] + own[len] - (last as Node)[pos] - (last as Node)[len];
    const moved = Math.abs(Number(build) - Number(design));
    return [takes, takes / 2].some((n) => Math.abs(moved - n) <= NEAR);
  };
  /**
   * Whether the box or the picture `b` the build adds moved the space `g` is about: it is drawn in
   * it, or it moved where the row breaks. A size is that of what holds it, which it made larger and
   * no smaller.
   */
  const isMovedBy = (g: Found, b: Node) => {
    if (g.kind === "size") {
      const [d, mine] = [D[g.at] as Node, sizeToldBy(g)];
      return mine.width >= d.width - NEAR && mine.height >= d.height - NEAR;
    }
    if (g.side === undefined) {
      return (g.spaces ?? []).some((s) => meets(s, b)) || breaksRow(b);
    }
    // The space a group left out tells of is from what it holds, or the one thing of it that moved,
    // to the box it was in.
    const around = leftOut.has(g.at) ? inJoined.get(g.at) : undefined;
    const box = placeOf(around?.i ?? g.at);
    const space = around
      ? (insetsOf(box, span([placeOf(g.of ?? g.at)]))[g.side] as number)
      : Number(g.build) + (g.left ?? 0);
    const strips: readonly CheckBox[] = [
      { ...boxOf(box), height: space },
      { ...boxOf(box), width: space, x: box.x + box.width - space },
      { ...boxOf(box), height: space, y: box.y + box.height - space },
      { ...boxOf(box), width: space },
    ];
    return meets(strips[g.side] as CheckBox, b) || isTakenByAdded(g, b);
  };
  /**
   * Whether the space `g` is measured to the part around words that `f` is about: to where it is
   * drawn, so its size changes the space, and to the words where the build draws none.
   */
  const isMeasuredToPart = (f: Found, g: Found) =>
    (f.kind === "size" || f.build === "none") &&
    f.at !== g.at &&
    (g.of === undefined ? pairedKids(D[g.at] as Node) : [g.of]).some((k) =>
      under(k, f.at)
    );
  /** Whether the space `g` may follow from `f`, what the build adds. */
  const mayAddedMove = (f: Found, g: Found, moved: readonly number[]) => {
    const b = B[f.buildAt ?? -1] as Node;
    // What the build adds to the box of a group it leaves out may be drawn in the group's space.
    if (leftOut.has(g.at) && !under(f.at, g.at)) {
      return f.at === inJoined.get(g.at)?.i && isMovedBy(g, b);
    }
    // A text the build adds is somewhere in the space; a box or a picture has its place.
    if (f.text !== undefined) {
      return under(f.at, g.at);
    }
    if (f.at === g.at) {
      return isMovedBy(g, b);
    }
    // One added to the row of a group moves the groups beside it too, where the space is shared out.
    return (
      moved.some((k) => under(f.at, k)) ||
      (under(f.at, g.at) && isTakenByAdded(g, b))
    );
  };
  /** Whether `f` may be what the space `g` follows from; `moved` are the children that changed. */
  const mayMove = (f: Found, g: Found, moved: readonly number[]) => {
    if (f.kind === "missing") {
      return f.at !== g.at && under(f.at, g.at);
    }
    if (f.part !== undefined && !pair.has(f.at)) {
      return isMeasuredToPart(f, g);
    }
    return f.kind === "extra"
      ? mayAddedMove(f, g, moved)
      : moved.some((k) => under(f.at, k));
  };
  /**
   * The space on the way of `len` that the part `f` is about follows from: that of the box it is in,
   * which it fills but for as much at either end as the space is another by.
   */
  const insetBehind = (f: Found, len: Length) => {
    const d = D[f.at] as Node;
    const layer = D[layerOf(d)] as Node;
    const [mine, theirs] = [
      insetsOf(layer, span([d])),
      insetsOf(placeOf(layer.i), span([B[f.buildAt ?? -1] as Node])),
    ];
    const ends = len === "width" ? [1, 3] : [0, 2];
    const [one, two] = ends.map(
      (side) => (theirs[side] as number) - (mine[side] as number)
    ) as [number, number];
    return d[len] >= layer[len] * MOST && Math.abs(one - two) <= NEAR
      ? found.find(
          (g) =>
            g.kind === "inset" &&
            g.at === layer.i &&
            ends.includes(g.side ?? -1) &&
            Math.abs(one) > NEAR
        )
      : undefined;
  };
  /**
   * Puts the size of a part under the padding around it that made it larger or smaller: not that of
   * one in quite another size, which is its own and leaves other space around it.
   */
  const linkToPadding = () => {
    for (const f of found) {
      const b = B[f.buildAt ?? -1];
      const isPart = f.kind === "size" && f.part !== undefined;
      if (!(isPart && !f.cause && b) || ofAnotherSize.has(f.at)) {
        continue;
      }
      const d = D[f.at] as Node;
      const causes = (["width", "height"] as const)
        .filter((len) => Math.abs(growthOf(d, b, len)) > NEAR)
        .map((len) => insetBehind(f, len));
      if (causes.every((g) => g !== undefined)) {
        f.cause = causes[0];
      }
    }
  };
  linkToPadding();
  /** Whether `f`, or what it follows from, is about `at`. */
  const isCausedAt = (f: Found | undefined, at: number): boolean =>
    f !== undefined && (f.at === at || isCausedAt(f.cause, at));
  /**
   * Whether the space `g` follows from `f`, an icon the build adds to a row, before all else: the
   * icon is drawn in that gap, or the space at a side is another by what the icon takes.
   */
  const isOfAdded = (f: Found, g: Found) => {
    const b = f.kind === "extra" ? B[f.buildAt ?? -1] : undefined;
    return (
      b !== undefined &&
      addedToRow.has(b.i) &&
      (g.side === undefined
        ? (g.spaces ?? []).some((s) => meets(s, b))
        : isTakenByAdded(g, b))
    );
  };
  /**
   * What the space `g` follows from where it is measured to what a group that draws nothing holds:
   * the layer that moved in that, by as much, while the group is where it was. A group the build
   * leaves out is no larger for it, where what moved is all that is seen at that side.
   */
  const movedOutOf = (g: Found) => {
    if (ownPlaces.length === 0 || g.kind === "size") {
      return;
    }
    const mores = g.moves?.map(({ more }) => more) ?? [
      Number(g.build) - Number(g.design),
    ];
    const kids = pairedKids(D[g.at] as Node).filter((k) =>
      isBare(D[k] as Node)
    );
    return ownPlaces.find((f) => {
      const k = kids.find((kid) => under(f.ofGroup as number, kid));
      const isAcross = (f.side as number) % 2 === 1;
      if (
        k === undefined ||
        (g.side !== undefined && (g.side % 2 === 1) !== isAcross)
      ) {
        return false;
      }
      if (leftOut.has(k)) {
        const gone = Math.abs(Number(f.build) - Number(f.design));
        return mores.every((more) => Math.abs(Math.abs(more) - gone) <= NEAR);
      }
      const { len, pos } = isAcross ? HORIZONTAL : VERTICAL;
      const [seen, box] = [seenPlacesOf(k), placesOf(k)];
      const [mine, theirs] = (["mine", "theirs"] as const).map((of) => {
        const start = seen[of][pos] - box[of][pos];
        return [start, box[of][len] - start - seen[of][len]];
      }) as [number[], number[]];
      const changes = theirs.map((room, i) => room - (mine[i] as number));
      return mores.every((more) =>
        changes.some(
          (change) => Math.abs(change) > NEAR && Math.abs(more - change) <= NEAR
        )
      );
    });
  };
  /** The deepest first, and of one layer's the radius last: it moves nothing. */
  const closestFirst = (a: Found, b: Found) =>
    depthOf(b) - depthOf(a) ||
    Number(a.what === "radius") - Number(b.what === "radius");
  /** The line of a lattice of another width, where the space or the size `g` is off by no more than it moves. */
  const shiftedBy = (g: Found) => {
    const most = shiftedIn.get(g.at);
    if (most === undefined) {
      return;
    }
    const line = found.find(
      (f) =>
        f.what === "border" &&
        shiftedIn.has(f.at) &&
        (f.at === g.at || under(g.at, f.at))
    );
    const [d, b] = [D[g.at] as Node, sizeToldBy(g)];
    const mores =
      g.kind === "size"
        ? [b.width - d.width, b.height - d.height]
        : (g.moves?.map(({ more }) => more) ?? [
            Number(g.build) - Number(g.design),
          ]);
    return mores.every((more) => Math.abs(more) <= most + NEAR)
      ? line
      : undefined;
  };
  /** The room in the design's `n` beside what it holds, on each side. */
  const roomsIn = (n: Node) =>
    insetsOf(
      n,
      span(n.kids.length > 0 ? n.kids.map((k) => D[k] as Node) : [wordsOf(n)])
    );
  /**
   * Whether the size or the space `f` is off by no more than the line takes of cells of one size. It
   * takes it of the widest room in one: beside what is held to its other side, on either side of
   * what is in its middle, or between what is held to both.
   */
  const isTakenByLine = (f: Found) => {
    const by = takenByLine.get(f.at);
    if (!by) {
      return false;
    }
    const d = D[f.at] as Node;
    if (f.kind === "size") {
      const b = sizeToldBy(f);
      return (
        Math.abs(b.width - d.width) <= Math.abs(by[0]) + NEAR &&
        Math.abs(b.height - d.height) <= Math.abs(by[1]) + NEAR
      );
    }
    const at = f.moves?.[0]?.side ?? f.side ?? 0;
    const rooms = roomsIn(d);
    const isWidest = [at, (at + 2) % 4].every(
      (side) => Number.parseFloat(f.design) >= (rooms[side] as number) - NEAR
    );
    const most = by[at % 2 === 0 ? 1 : 0];
    const mores = f.moves?.map(({ more }) => more) ?? [
      Number(f.build) - Number(f.design),
    ];
    return (
      (f.kind === "gap" || f.kind === "inset") &&
      isWidest &&
      mores.every(
        (more) => more * most > 0 && Math.abs(more) <= Math.abs(most) + ROUNDED
      )
    );
  };
  for (const f of found.filter(isTakenByLine)) {
    found.splice(found.indexOf(f), 1);
  }
  const linkKnockOns = () => {
    // The place of a layer in its group moves nothing outside that, but where the build leaves the
    // group out, which is then as large as what it holds.
    const movers = found.filter(
      (f) =>
        !(f.kind === "extra" && overPage.has(f.buildAt ?? -1)) &&
        (f.ofGroup === undefined || leftOut.has(f.ofGroup))
    );
    for (const g of byDepth) {
      // Where a layer is in the group that places it is its own, whatever changed in it.
      if (!geometric.has(g.kind) || g.at < 0 || g.ofGroup !== undefined) {
        continue;
      }
      const at = D[g.at] as Node;
      // The children that changed size, went or came, and the differences inside them.
      const moved = (g.of === undefined ? pairedKids(at) : [g.of]).filter(
        (k) => grew.get(k) === true
      );
      const inside = movers.filter(
        (f) =>
          f !== g &&
          f.at >= 0 &&
          !(f.part !== undefined && isCausedAt(f.cause, g.at)) &&
          mayMove(f, g, moved)
      );
      const sameLayerSize = found.find(
        (f) =>
          f !== g && f.at === g.at && f.kind === "size" && g.kind !== "size"
      );
      const nearest =
        inside.find((f) => isOfAdded(f, g)) ??
        inside.sort(closestFirst)[0] ??
        movedOutOf(g) ??
        sameLayerSize ??
        shiftedBy(g);
      if (nearest && rootOf(nearest) !== g) {
        g.cause = nearest;
      }
    }
  };
  linkKnockOns();
  /** Takes `f` out of what is told: what followed from it follows from `cause`. */
  const takeOut = (f: Found, cause: Found | undefined) => {
    for (const g of found.filter((other) => other.cause === f)) {
      g.cause = cause;
    }
    found.splice(found.indexOf(f), 1);
  };
  /** Whether the size or the space `f` is off by what the border `line` is wider by, and no more. */
  const isTakenByBorder = (f: Found, { takes = [] }: Found) => {
    const [top = 0, right = 0, bottom = 0, left = 0] = takes;
    if (f.kind === "size") {
      const [d, b] = [D[f.at] as Node, sizeToldBy(f)];
      return (
        Math.abs(b.width - d.width - left - right) <= NEAR &&
        Math.abs(b.height - d.height - top - bottom) <= NEAR
      );
    }
    const by = takes[f.side ?? -1] ?? 0;
    const more = Number(f.build) - Number(f.design);
    return f.kind === "inset" && by !== 0 && Math.abs(more - by) <= NEAR;
  };
  /**
   * Takes out the space, and the size, that the border of a box takes with it on the sides where it
   * differs: that is one mistake with the border, and what follows from it follows from that.
   */
  const dropTaken = () => {
    for (const line of found.filter((f) => f.takes?.some(Boolean))) {
      for (const f of found.filter(
        (g) => g.at === line.at && isTakenByBorder(g, line)
      )) {
        takeOut(f, line);
      }
    }
  };
  dropTaken();
  /**
   * Takes out where one thing in a box has moved by itself, where that is told already: by another
   * space of the box that follows from the same difference, by the space a group the build leaves
   * out has lost or gained itself, or by what is wrong in a field drawn as one with its box, which
   * says where the box is taken to be.
   */
  const dropTold = () => {
    for (const f of [...found]) {
      const { of, side } = f;
      if (of === undefined || side === undefined) {
        continue;
      }
      const isTold = found.some(
        (g) =>
          g !== f &&
          ((fieldBoxes.has(of) && under(g.at, of)) ||
            (leftOut.has(of) &&
              g.at === of &&
              g.side !== undefined &&
              g.side % 2 === side % 2) ||
            (f.cause !== undefined &&
              g.cause !== undefined &&
              g.at === f.at &&
              geometric.has(g.kind) &&
              rootOf(g) === rootOf(f)))
      );
      if (isTold) {
        takeOut(f, f.cause);
      }
    }
  };
  dropTold();

  /**
   * The borders that follow from an order: a line between rows belongs to the place, not the row,
   * so a child that moved has the border of the place it is at now. The place it left must be as
   * the design has it too, or said wrong by the child now there: a border the build lacks is
   * never put down to the order alone.
   */
  const linkBorders = ({ buildOrder, designOrder, difference }: Reordered) => {
    const looksAt = (k?: number) => looked.get(k ?? -1);
    const rightAt = (place: number) => {
      const mine = looksAt(designOrder[place]);
      const theirs = looksAt(buildOrder[place]);
      return mine && theirs
        ? linesApart(mine.stack, theirs.built, false).length === 0
        : sameBorder(mine?.mine.border, theirs?.theirs.border);
    };
    for (const [place, k] of buildOrder.entries()) {
      const placeLeft = designOrder.indexOf(k);
      const border = looksAt(k)?.border;
      const said = looksAt(buildOrder[placeLeft])?.border !== undefined;
      if (border && rightAt(place) && (rightAt(placeLeft) || said)) {
        border.cause = difference;
      }
    }
  };
  for (const order of reordered) {
    linkBorders(order);
  }

  // Each difference once, its knock-ons under it, alike looks together.
  const layerNameOf = (k: number) => {
    const layer = k >= 0 ? layerOf(D[k] as Node) : -1;
    const id = D[layer]?.id;
    return id === undefined ? undefined : { id, name: layers[id]?.name ?? id };
  };
  const toDifference = (f: Found, knockOns: Difference[]): Difference => {
    const d = D[f.at];
    const b = B[f.buildAt ?? (d ? (pair.get(d.i) ?? -1) : -1)];
    const layer = layerNameOf(f.at);
    return {
      alike: [],
      build: f.build,
      design: f.design,
      kind: f.kind,
      knockOns,
      what: f.what,
      ...(layer && { layer }),
      ...(f.part !== undefined && { part: f.part }),
      ...(f.stretch && { stretch: f.stretch }),
      ...(f.text !== undefined && { text: f.text }),
      ...(d && f.kind !== "extra" && { designBox: boxOf(d) }),
      ...(b && { buildBox: boxOf(b) }),
    };
  };
  const roots = found.filter((f) => !f.cause);
  const differences: Difference[] = [];
  const alikeKey = new Map<string, Difference>();
  /** What is the same of the differences that one line tells of, for those that may share one. */
  const alikeBy = (r: Found, knockOns: readonly Difference[]) => {
    if (r.kind !== "look" || knockOns.length > 0) {
      return;
    }
    // Words in boxes of their own that are wrong alike are told of in one line, which names none.
    const isWords = r.part !== undefined && D[r.at]?.text !== "";
    return `${isWords ? "" : (r.part ?? "")} ${r.what} ${r.design} ${r.build} ${r.text === undefined}`;
  };
  const collect = () => {
    for (const r of roots) {
      const knockOns = found
        .filter((f) => f.cause && rootOf(f) === r)
        .map((f) => toDifference(f, []));
      const difference = toDifference(r, knockOns);
      const key = alikeBy(r, knockOns);
      const first = key === undefined ? undefined : alikeKey.get(key);
      if (first && difference.layer) {
        if (first.part !== difference.part) {
          Reflect.deleteProperty(first, "part");
        }
        (first.alike as string[]).push(difference.layer.id);
        continue;
      }
      if (key !== undefined) {
        alikeKey.set(key, difference);
      }
      differences.push(difference);
    }
  };
  collect();
  const counted = D.filter((d) => d.id !== undefined);
  // A group left out is found by a text it holds. One with none, as a button around an icon
  // alone, is not.
  const isFound = (d: Node) =>
    pair.has(d.i) && !(leftOut.has(d.i) && textless.includes(d));
  const layersIn = (nodes: readonly Node[]) =>
    new Set([...inSight.away, ...nodes.map((d) => d.id)]).size;
  return {
    differences,
    layers: layersIn(counted),
    pair,
    paired: layersIn(counted.filter(isFound)),
  };
};

/**
 * How many differences of a check are of more than a look, and how many of them say that something
 * is missing: an image read by the wrong box is told of as missing, or by its size or the space
 * around it.
 */
const mistakesIn = ({ differences }: BuildCheck) => ({
  all: differences.filter(({ kind }) => kind !== "look").length,
  missing: differences.filter(({ kind }) => kind === "missing").length,
});

/**
 * Whether the `other` reading of a build holds before the first: it finds more of the design, or as
 * much and less of it out of its place. One lost thing hides what else is wrong with it and around
 * it, so it counts for more than any number of other mistakes.
 */
const isNearer = (other: BuildCheck, first: BuildCheck) => {
  const [ofOther, ofFirst] = [mistakesIn(other), mistakesIn(first)];
  return ofOther.missing === ofFirst.missing
    ? ofOther.all < ofFirst.all
    : ofOther.missing < ofFirst.missing;
};

/** What a check found, and which element of the build stands for one of the design. */
interface Checked extends Pick<PairedCheck, "pair"> {
  readonly answer: BuildCheck;
}

/** The two sides checked, with their images read by the boxes they show. */
const checkSeen = (
  inSight: ReturnType<typeof seenRecordsOf>,
  layers: DesignLayers
): Checked => {
  const { build, design } = inSight;
  const check = (whole: ReadonlySet<RecordedElement>): Checked => {
    const read = whole.size > 0 ? wholeIn(inSight, whole) : inSight;
    const { pair, ...answer } = checkSides(inSight, read, layers);
    return { answer, pair };
  };
  const [ofD, ofB] = [design.filter(isImage), build.filter(isImage)];
  if (!mayLoseFrame({ build: ofB, design: ofD })) {
    return check(new Set());
  }
  const inPage = (found: ReadonlyMap<number, number>) =>
    [...design.entries()].flatMap(([at, d]) => {
      const b = isImage(d) ? build[found.get(at) ?? -1] : undefined;
      return b && isImage(b) ? [[d, b] as const] : [];
    });
  const framed = besideFramed(
    pairImages(ofD, ofB, isOfOneSize).map(
      ([d, b]) => [ofD[d], ofB[b]] as [RecordedElement, RecordedElement]
    )
  );
  const first = check(framed);
  const { answer, pair } = first;
  // The images alone may be paired wrong, where one picture is there many times and the build is
  // written in another order. The whole page says better which is which: its texts, its rows.
  if (mistakesIn(answer).all === 0) {
    // All is in its place: one that stands for an image without a frame either has lost none, and
    // is as large as it is drawn.
    const pairs = inPage(pair);
    const beside = besideFramed(pairs);
    const sized = new Set(
      pairs.flat().filter((e) => framed.has(e) && !beside.has(e))
    );
    return sized.size > 0
      ? check(new Set([...framed].filter((e) => !sized.has(e))))
      : first;
  }
  const byBoxes = check(new Set([...ofD, ...ofB].filter(isInPadding)));
  const framedInPage = besideFramed(inPage(byBoxes.pair));
  if (
    framedInPage.size === framed.size &&
    [...framed].every((e) => framedInPage.has(e))
  ) {
    return first;
  }
  const other = check(framedInPage);
  return isNearer(other.answer, answer) ? other : first;
};

/** The build checked against the design: every difference, and how much was paired. */
export const checkBuild = (
  designRecords: readonly RecordedElement[],
  buildRecords: readonly RecordedElement[],
  layers: DesignLayers
): BuildCheck => {
  const inSight = seenRecordsOf(designRecords, buildRecords);
  const { answer, pair } = checkSeen(inSight, layers);
  if (answer.differences.length === 0) {
    return answer;
  }
  // An icon that seems lost, or as large as its box, may be one the build draws in the styles of its
  // button or its box. Read so, more of the design is found, or the build is read as it was. A box of
  // no look of its own that is not found is told of by nothing but that count.
  const build = withStyledPictures(inSight.design, inSight.build, pair);
  if (!build) {
    return answer;
  }
  const { answer: other } = checkSeen({ ...inSight, build }, layers);
  return other.paired > answer.paired ||
    mistakesIn(other).missing < mistakesIn(answer).missing
    ? other
    : answer;
};

/** A layer as a report names it: `*Search* (c_12)`. */
const layerText = (layer: Difference["layer"]) =>
  layer ? `*${layer.name}* (${layer.id})` : "the page";

/** One difference as a line: `*New order* (c_12): radius 6 → 999`. */
export const differenceText = (d: Difference): string => {
  const alike =
    d.alike.length > 0
      ? ` and ${d.alike.length} more like it (${d.alike.join(", ")})`
      : "";
  const what = d.part === undefined ? d.what : `${d.part}: ${d.what}`;
  switch (d.kind) {
    case "missing":
      return d.text === undefined
        ? `${layerText(d.layer)}${d.what === "element" ? "" : `: ${d.what}, ${d.design},`} is missing`
        : `Text ${JSON.stringify(d.text)} is missing (${layerText(d.layer)})`;
    case "extra":
      return d.text === undefined
        ? `${layerText(d.layer)}: ${d.what}, ${d.build}, is not in the design`
        : `Text ${JSON.stringify(d.build)} is not in the design (in ${layerText(d.layer)})`;
    case "text":
      return `Text ${JSON.stringify(d.design)} → ${JSON.stringify(d.build)} (${d.layer?.id ?? "no id"})`;
    case "look":
      return d.text === undefined
        ? `${layerText(d.layer)}${alike}: ${what} ${d.design} → ${d.build}`
        : `Text ${JSON.stringify(d.text)} (${d.layer?.id ?? "no id"})${alike}: ${d.what} ${d.design} → ${d.build}`;
    case "order":
      return `${layerText(d.layer)}: order ${d.design} → ${d.build}${d.stretch ? ` (the stretch that moved, ${d.stretch.moved} of ${d.stretch.children} children)` : ""}`;
    default:
      return `${layerText(d.layer)}: ${what} ${d.design} → ${d.build}`;
  }
};

/** The check as an agent or a person reads it: the score, then each difference numbered. */
export const checkText = (check: BuildCheck): string => {
  // Rounded down, so 100% is every layer.
  const share =
    check.layers === 0 ? 100 : Math.floor((check.paired * 100) / check.layers);
  const score = `${check.paired} of ${check.layers} layers found in the build (${share}%).`;
  if (check.differences.length === 0) {
    return `No differences. ${score}`;
  }
  const lines = check.differences.flatMap((d, n) => [
    `${n + 1}. ${differenceText(d)}`,
    ...d.knockOns.map((k) => `   - follows from it: ${differenceText(k)}`),
  ]);
  return [
    `${check.differences.length} difference${check.differences.length === 1 ? "" : "s"}. ${score}`,
    ...lines,
  ].join("\n");
};
