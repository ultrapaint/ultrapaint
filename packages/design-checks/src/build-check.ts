/**
 * A running build checked against its design (ADR 0017): the elements each shows (`record.ts`),
 * paired without ids, then compared on what a person sees. Pure: the records come from wherever
 * they were read.
 *
 * Pairing goes from what is surest to what is least: a text written once on both sides; a text
 * written several times, by its place beside the nearest once-written text of its box; a control
 * by its role and label, an image by its file or alt text; a box by the texts it holds, deepest
 * first, or by the element of its one text when the build draws the two as one (a button holding
 * its label, its words measured where they sit; a padded field standing for the box drawn around
 * the design's); a box with no text by its place within its parent's pair, and its size.
 *
 * Comparing reads what shows. A box's looks (fill, border, corners) are read together with the
 * wrappers drawn at its place, so a build that draws a border on another element of the same box
 * matches. An icon's colour is read as it is seen, whether a mask or a drawing gives it. Space is measured between boxes, never read from CSS: the insets between a box and
 * what it holds, and the gaps between its children. The design's layout says which sides are free
 * space the layout hands out, so a text that is wider in another face is not a spacing mistake.
 *
 * A difference that follows from another, a gap that grew around an element taken out or a line
 * between rows that changed places, is a knock-on, listed under the mistake that caused it.
 */

import type { RecordedElement } from "./record.ts";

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
  /** The design's layer it is on: for an extra text, the one the build shows it in. */
  readonly layer?: { readonly id: string; readonly name: string };
  /** For an order that lists only the stretch that moved: how many children it lists, of how many. */
  readonly stretch?: Stretch;
  /** The text it is about, for a text's difference. */
  readonly text?: string;
  /** What differs: `radius`, `fill`, `inset left`, `weight`… */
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
/** The share of its size two boxes that are one may differ by. */
const ALIKE = 0.3;
/** How far from its place, in px, a box is still at it, and how far one may have moved. */
const AT_PLACE = 4;
const MOVED = 48;

interface Node extends RecordedElement {
  readonly i: number;
  readonly kids: number[];
}

const nodesOf = (records: readonly RecordedElement[]): Node[] => {
  const nodes = records.map((r, i): Node => ({ ...r, i, kids: [] }));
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

/** Whether it is a field, whose words are its value or its placeholder. */
const isField = (n: Node) => n.tag === "input" || n.tag === "textarea";

/** Whether it draws a box: one with corners alone shows none. */
const draws = (n: Pick<Node, "border" | "fill">) =>
  n.fill !== undefined || n.border !== undefined;

/** Tags of elements that are a picture themselves, whatever box they draw. */
const PICTURES = new Set([
  "audio",
  "canvas",
  "embed",
  "iframe",
  "img",
  "object",
  "svg",
  "video",
]);

/** Whether it is a picture: an icon, an image, a drawing or a control. */
const isPicture = (n: Node) =>
  n.cutOut === true || n.picture === true || PICTURES.has(n.tag);

/** Whether something of it is seen besides words: its box, or the picture it is. */
const isSeen = (n: Node) => draws(n) || isPicture(n);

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

/** Whether one of the two is beside the other: the middle of the lower is on the other's height. */
const onOneLine = (a: CheckBox, b: CheckBox) => {
  const [short, tall] = a.height < b.height ? [a, b] : [b, a];
  const middle = short.y + short.height / 2;
  return middle >= tall.y && middle <= tall.y + tall.height;
};

/**
 * The elements drawn at `n`'s place showing the same texts: `n`, the wrappers around it, and the
 * one element inside it at that place, outermost first.
 */
const stackOf = (
  nodes: readonly Node[],
  texts: readonly Set<number>[],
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

const channels = (hex: string) => {
  const h = hex.slice(1);
  return [0, 2, 4, 6].map((at) =>
    at < h.length ? Number.parseInt(h.slice(at, at + 2), 16) : 255
  );
};

/** Whether two colours are one, within the rounding a colour space conversion makes. */
const sameColour = (a: string | undefined, b: string | undefined) => {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  // `gradient`, and an icon's `none`, are like nothing but themselves.
  if (!(a.startsWith("#") && b.startsWith("#"))) {
    return a === b;
  }
  const ca = channels(a);
  const cb = channels(b);
  return ca.every((v, k) => Math.abs(v - (cb[k] ?? 0)) <= (k === 3 ? 8 : 4));
};

const sameBorder = (a: string | undefined, b: string | undefined) => {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  const [wa = "", ca] = a.split(" ");
  const [wb = "", cb] = b.split(" ");
  return Math.abs(Number(wa) - Number(wb)) <= 0.5 && sameColour(ca, cb);
};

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

/** The space `n` leaves around what covers `u`, by side as `SIDES` has them. */
const insetsOf = (n: CheckBox, u: Span) => [
  u.top - n.y,
  n.x + n.width - u.right,
  n.y + n.height - u.bottom,
  u.left - n.x,
];

/** What comes before the first of `nodes` that is `stop`. */
const upTo = (nodes: readonly Node[], stop: (n: Node) => boolean) => {
  const at = nodes.findIndex(stop);
  return at < 0 ? nodes : nodes.slice(0, at);
};

/** The side names, in the order insets are kept. */
const SIDES = ["top", "right", "bottom", "left"] as const;

/**
 * The sides of a stack whose space is free, handed out by its alignment rather than set: a row
 * aligned to its start has its free space at its right.
 */
const freeSides = (layer: DesignLayer | undefined): Set<number> => {
  if (!layer) {
    return new Set();
  }
  const row =
    layer.type === "row" ||
    (layer.type === "page" && layer.direction === "row");
  const stacked =
    layer.type === "row" || layer.type === "column" || layer.type === "page";
  if (!stacked) {
    return new Set();
  }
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

interface Found {
  /** The design element it is on, or that the build shows an extra text in. */
  readonly at: number;
  readonly build: string;
  readonly buildAt?: number;
  /** Set for a knock-on: the difference it follows from. */
  cause?: Found;
  readonly design: string;
  readonly kind: DifferenceKind;
  readonly stretch?: Stretch;
  readonly text?: string;
  readonly what: string;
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
  readonly mine: ReturnType<typeof lookOf>;
  readonly theirs: ReturnType<typeof lookOf>;
}

/** What two stacks show, as it is compared: `corners` where the design's are seen. */
interface HeldLooks extends Pick<Looks, "mine" | "theirs"> {
  readonly corners: boolean;
  /** Their icons' colours, under the word a difference between them is listed by. */
  readonly ink?: {
    readonly build: string;
    readonly design: string;
    readonly what: "colour" | "fill";
  };
}

/** The build checked against the design: every difference, and how much was paired. */
export const checkBuild = (
  designRecords: readonly RecordedElement[],
  buildRecords: readonly RecordedElement[],
  layers: DesignLayers
): BuildCheck => {
  const D = nodesOf(designRecords);
  const B = nodesOf(buildRecords);
  const dTexts = textsOf(D);
  const bTexts = textsOf(B);
  /** Design element → build element. */
  const pair = new Map<number, number>();
  /** Build elements paired, to a design element. */
  const taken = new Map<number, number>();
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
  const bKeyed = keyed(B);
  const pairKeyed = () => {
    for (const [key, ds] of keyed(D)) {
      const bs = bKeyed.get(key) ?? [];
      const [d] = ds as [Node, ...Node[]];
      const [b] = bs;
      if (
        ds.length === 1 &&
        bs.length === 1 &&
        b &&
        !pair.has(d.i) &&
        !taken.has(b.i)
      ) {
        take(d.i, b.i);
      }
    }
  };
  pairKeyed();

  // Texts left over: changed when a text of the build is where the design's was, else missing.
  const lostTexts = D.filter((d) => d.text !== "" && !pair.has(d.i));
  const strayTexts = B.filter((b) => b.text !== "" && !taken.has(b.i));
  /** Where `d` starts along one axis, moved as its nearest paired text moved: by the edge it follows. */
  const along = (
    d: readonly [number, number],
    p: readonly [number, number],
    b: readonly [number, number]
  ) =>
    d[0] >= p[0] + p[1] ? d[0] - p[0] - p[1] + b[0] + b[1] : d[0] - p[0] + b[0];
  /** Where a text's words sit: a button holding its label, or a field, has its padding around them. */
  const wordsOf = (n: Node): CheckBox => (n.words ? n.words : n);
  /** Where the build would draw `d`'s words, by the paired text nearest it. */
  const expectedAt = (d: Node): CheckBox => {
    let near: [Node, Node] | undefined;
    let nearest = Number.POSITIVE_INFINITY;
    for (const [di, bi] of pair) {
      const p = D[di] as Node;
      const distance = Math.abs(p.x - d.x) + Math.abs(p.y - d.y);
      if (p.text !== "" && distance < nearest) {
        near = [p, B[bi] as Node];
        nearest = distance;
      }
    }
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

  // Boxes holding texts, by the texts they hold, deepest first.
  const layered = (d: Node) => d.id !== undefined && d.text === "";
  const holding = D.filter(
    (d) => layered(d) && (dTexts[d.i]?.size ?? 0) > 0
  ).sort((a, b) => b.depth - a.depth || a.i - b.i);
  const apart = (a: CheckBox, b: CheckBox) =>
    Math.abs(a.width - b.width) + Math.abs(a.height - b.height);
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
      apart(d, first) <= Math.max(4, (d.width + d.height) * 0.1) &&
      apart(d, first) + 4 < apart(itsText, first)
    );
  };
  /**
   * The boxes the build draws as one with the field in them: by the design's text of that field,
   * the innermost box, whose looks and spacing the build's field is held to.
   */
  const joined = new Map<number, Node>();
  /** The build's fields that stand for those boxes, each the outermost box drawn at its place. */
  const joinedFields = new Set<number>();
  /** What such a box holds its field in, drawing nothing: by its place in the list, the box. */
  const inJoined = new Map<number, Node>();
  /** The design's layers at the place of such a box, each with the field in it. */
  const joinedBoxes = new Map<number, number>();
  /** The elements around `n`, nearest first, but the page's outermost. */
  const wrappersOf = (nodes: readonly Node[], n: Node) =>
    ancestors(nodes, n)
      .map((k) => nodes[k] as Node)
      .filter((w) => w.parent >= 0);
  /**
   * The design's elements around a field's text `d` that hold no text the build draws outside
   * its `field`. One the build leaves out is not outside: it is listed as missing.
   */
  const aroundText = (d: Node, field: Node) =>
    wrappersOf(D, d).filter((n) =>
      [...(dTexts[n.i] as Set<number>)].every((t) => {
        const b = B[pair.get(t) ?? -1];
        return b === undefined || isOver(b, field);
      })
    );
  /** Whether `d` shows no box of its own in `box`: it draws none, or one that is the box's. */
  const isBareIn = (d: Node, box: Node) =>
    sameBox(d, box) ||
    (d.border === undefined &&
      (d.fill === undefined || sameColour(d.fill, box.fill)));
  /**
   * Whether the build draws a box of its own for the design's `box` around its field: an element
   * around that field (`own`, with what is at its place) that holds no text of the design's but
   * the box's, is no other box of the design's around it, and draws one where the field does not.
   * Where both do or neither does, the one that fits the design's box better is the box.
   */
  const hasOwnBox = (d: Node, box: Node, b: Node, own: readonly Node[]) => {
    const words = span([wordsOf(d)]);
    const bWords = span([wordsOf(b)]);
    const field = own[0] as Node;
    const look = lookOf(own);
    // How far an element of the build is from the design's `n`, in pixels: the space it leaves
    // over, under and before the field's words, whatever its width, a wrong fill or border as 8.
    const misfit = (n: Node, built: Node, shown: ReturnType<typeof lookOf>) => {
      const mine = insetsOf(n, words);
      const theirs = insetsOf(built, bWords);
      const wanted = lookOf(stackOf(D, dTexts, n));
      return SIDES.reduce(
        (sum, side, at) =>
          side === "right"
            ? sum
            : sum + Math.abs((mine[at] as number) - (theirs[at] as number)),
        (sameBorder(wanted.border, shown.border) ? 0 : 8) +
          (sameColour(wanted.fill, shown.fill) ? 0 : 8)
      );
    };
    const others = wrappersOf(D, box).filter(draws);
    return wrappersOf(B, field).some((n) => {
      const shown = lookOf(stackOf(B, bTexts, n));
      const asBox = misfit(box, n, shown);
      const nearer =
        draws(shown) === draws(look)
          ? asBox < misfit(box, field, look)
          : draws(shown);
      return (
        nearer &&
        [...(bTexts[n.i] as Set<number>)].every((t) => {
          const mine = taken.get(t);
          return mine === undefined || dTexts[box.i]?.has(mine);
        }) &&
        !others.some((o) => misfit(o, n, shown) < asBox)
      );
    });
  };
  /**
   * A build may draw a field and the box around it as one padded field. The design's box is the
   * nearest one drawn around its field, or the field's own when it draws another look than that
   * one. The build's field stands for it, with the wrappers at its place, unless the build draws
   * a box of its own there. A field that is its own box in no layer at its place is compared as
   * the field it is.
   */
  const joinField = (d: Node, b: Node) => {
    const around = aroundText(d, b);
    const nearest = around.find(draws);
    const holds = nearest !== undefined && isBareIn(d, nearest);
    const box = holds ? nearest : d;
    const bare = holds ? upTo(around, draws) : [];
    // What else is drawn at the box's place is the box too: a label around the field.
    const boxes = upTo(around.slice(bare.length), (n) => !sameBox(n, box));
    const [innermost] = boxes;
    const stack = stackOf(B, bTexts, b);
    // A border on a wrapper the field fills is the field's edge.
    const own = stack.slice(Math.max(0, stack.findIndex(draws)));
    const alone = !(holds || boxes.some(layered));
    if (!innermost || alone || hasOwnBox(d, box, b, own)) {
      return;
    }
    const field = own[0] as Node;
    joined.set(d.i, innermost);
    joinedFields.add(field.i);
    for (const n of bare) {
      inJoined.set(n.i, innermost);
    }
    for (const n of boxes.filter(layered)) {
      joinedBoxes.set(n.i, d.i);
    }
    for (const n of [...bare, ...boxes]) {
      if (layered(n)) {
        pair.set(n.i, field.i);
      }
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
  /** The build's box that holds what `d` holds, the closest in texts, place and depth. */
  const holderOf = (d: Node): Node | undefined => {
    const want = [...(dTexts[d.i] as Set<number>)]
      .map((t) => pair.get(t))
      .filter((b): b is number => b !== undefined);
    const first = B[want[0] ?? -1];
    if (!first) {
      return;
    }
    const itself = drawsBox(d, want, first);
    const options = [first.i, ...ancestors(B, first)]
      .map((k) => B[k] as Node)
      .filter(
        (b) =>
          (b.text === "" || (b === first && itself)) &&
          want.every((w) => bTexts[b.i]?.has(w))
      );
    let best: Node | undefined;
    let bestKey: number[] = [];
    for (const b of options) {
      // Its texts, then its place; a build whose text wraps otherwise moves the box off its
      // place, and its size tells it from the text's own wrappers.
      const key = [
        (bTexts[b.i]?.size ?? 0) - want.length,
        1 - overlap(d, b),
        apart(d, b),
        -b.depth,
      ];
      if (!best || before(key, bestKey)) {
        best = b;
        bestKey = key;
      }
    }
    return best;
  };
  const pairHolding = () => {
    for (const d of holding) {
      const best = pair.has(d.i) ? undefined : holderOf(d);
      if (best) {
        pair.set(d.i, best.i);
        if (!taken.has(best.i)) {
          taken.set(best.i, d.i);
        }
      }
    }
  };
  pairHolding();

  /**
   * Texts the build draws as one element with their box, but a field's (`joined`): their words
   * are where they sit.
   */
  const drawnWithBox = new Set<number>();
  const markDrawnWithBox = () => {
    for (const d of holding) {
      const b = B[pair.get(d.i) ?? -1];
      const t = b && b.text !== "" ? taken.get(b.i) : undefined;
      if (t !== undefined && t !== d.i && !joined.has(t)) {
        drawnWithBox.add(t);
      }
    }
  };
  markDrawnWithBox();

  /**
   * A page none of whose texts is in the build is the build itself: its outermost element, or the
   * one inside it that alone holds the rest and is most alike in its box, about as wide.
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
    for (let at = best; at; at = B[at.kids[0] as number]) {
      const wide = Math.abs(at.width - page.width) <= page.width * ALIKE;
      if (best && wide && overlap(page, at) > overlap(page, best)) {
        best = at;
      }
      const inside = at.kids.length === 1 && B[at.kids[0] as number];
      // What is seen there is what fills the page in the design, or else the application's paper.
      if (!inside || inside.kids.length === 0 || (isFilled && isSeen(inside))) {
        break;
      }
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
  const within = (b: number) => {
    const out = new Set<number>();
    const stack = [b];
    while (stack.length > 0) {
      const k = stack.pop() as number;
      out.add(k);
      stack.push(...(B[k]?.kids ?? []));
    }
    return out;
  };
  /**
   * Where the build may draw what a box of the design's holds, `PB` being that box's pair: within
   * it. What a field standing for its box holds may be laid over it from anywhere in the page, or
   * be beside it, in the outermost element around it that draws nothing and holds no other text.
   */
  const heldBy = (PB: Node) => {
    if (!joinedFields.has(PB.i)) {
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
  const seenOf = seenIn(D);
  const seenInBuild = seenIn(B);
  /** Whether the build's `b` may stand for the textless `d`, by what each shows and holds. */
  const isFree = (b: Node, d: Node) => {
    if (b.text !== "" || taken.has(b.i) || (bTexts[b.i]?.size ?? 0) > 0) {
      return false;
    }
    const held = seenOf(d).filter((n) => n !== d);
    const inBuild = seenInBuild(b).filter((n) => n !== b);
    const bare = !isSeen(d) || (draws(d) && !isSeen(b));
    if (bare && held.some((n) => pair.has(n.i))) {
      // A button that draws nothing, or lost its fill, is around its icon in the build too.
      const builds = new Set(held.map((n) => pair.get(n.i)));
      return inBuild.some((n) => builds.has(n.i));
    }
    if (isSeen(b)) {
      // A button whose icon is lost is no other icon. Where its icon is no layer, a component's
      // instance is one element with it.
      return isSeen(d) || inBuild.length > 0 || !held.some(layered);
    }
    if (inBuild.length === 0) {
      // An empty element is a box that lost its fill, or a button left without its icon. It is no
      // picture, and nothing would tell what is lost where that is no layer.
      return isSeen(d)
        ? draws(d) && layered(d)
        : held.length === 0 || held.some(layered);
    }
    // One that draws nothing is no icon while it holds one, and is no other's button.
    return held.length > 0 && inBuild.some((n) => !taken.has(n.i));
  };
  const isSized = (b: Node, d: Node) =>
    Math.abs(b.width - d.width) <= Math.max(3, d.width * ALIKE) &&
    Math.abs(b.height - d.height) <= Math.max(3, d.height * ALIKE);
  /** Whether the two may be one icon: a mask is filled with its colour, a drawing has no fill. */
  const isSameIcon = (b: Node, d: Node) =>
    seenOf(d).length === 1 &&
    seenInBuild(b).length === 1 &&
    [b, d].some((n) => n.fill === undefined && PICTURES.has(n.tag));
  /** What other looks cost a pair, as if it were that many px away. */
  const looksCost = (b: Node, d: Node) =>
    (sameColour(b.fill, d.fill) || isSameIcon(b, d) ? 0 : 30) +
    (sameBorder(b.border, d.border) ? 0 : 30) +
    (isSeen(d) && !isSeen(b) ? 30 : 0);
  /**
   * The build's free textless boxes `d` may be, with a cost: at most `moved` px from its place
   * within the pair of its nearest holder, or over that place within the pair of the holder
   * `further` out. One sought at its very place has its looks too.
   */
  const textlessOptionsOf = (
    d: Node,
    further: number,
    moved: number
  ): [number, number, number][] => {
    const above = holdersOf(d)[further] ?? -1;
    const P = inJoined.get(above) ?? D[above];
    const PB = B[pair.get(above) ?? -1];
    if (!(P && PB)) {
      return [];
    }
    const { near, over } = heldBy(PB);
    const cx = d.x + d.width / 2 - P.x;
    const cy = d.y + d.height / 2 - P.y;
    const options: [number, number, number][] = [];
    for (const k of new Set([...over, ...near])) {
      const b = B[k] as Node;
      const dx = Math.abs(b.x + b.width / 2 - PB.x - cx);
      const dy = Math.abs(b.y + b.height / 2 - PB.y - cy);
      const distance = dx + dy;
      const placed =
        further === 0 || moved === AT_PLACE
          ? distance <= moved || (moved > AT_PLACE && over.has(k))
          : dx <= d.width / 2 && dy <= d.height / 2;
      const cost = looksCost(b, d);
      const alike = moved > AT_PLACE || cost === 0;
      if (placed && alike && isFree(b, d) && isSized(b, d)) {
        options.push([distance + cost, d.i, k]);
      }
    }
    return options;
  };
  const pairByPlace = (
    boxes: readonly Node[],
    further: number,
    moved: number
  ) => {
    const options = boxes.flatMap((d) => textlessOptionsOf(d, further, moved));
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
   * some of it, then what is seen again, now that its holder may be known. All of it at its place
   * before any that moved, so that a lost one takes no neighbour's.
   */
  const pairTextless = () => {
    const deepest = Math.max(0, ...D.map((d) => d.depth));
    const turns = [...turnsOfSeen, ...turnsOfHolders, ...turnsOfSeen];
    const go = (further: number, moved: number) => {
      for (const turn of turns) {
        pairByPlace(
          turn.filter((d) => !pair.has(d.i)),
          further,
          moved
        );
      }
    };
    for (let further = 0; further <= deepest; further += 1) {
      go(further, AT_PLACE);
    }
    go(0, MOVED);
    // A build with fewer elements around a box may draw it outside the pair of its holder.
    for (let further = 1; further <= deepest; further += 1) {
      go(further, MOVED);
    }
  };
  pairTextless();
  /**
   * The textless layers the build leaves out, where something of them is seen: one that draws
   * itself, and one that only holds what is drawn when none of that is found either, for a build
   * may show the same without it. Each is listed once, on the outermost, for all that is lost
   * with it.
   */
  const reportLostBoxes = () => {
    const listed = new Set<number>();
    for (const d of textless) {
      const seen = seenOf(d);
      const whole = seen.every((n) => !pair.has(n.i));
      const inside = ancestors(D, d).some((k) => listed.has(k));
      if (pair.has(d.i) || seen.length === 0 || inside) {
        continue;
      }
      if (whole) {
        listed.add(d.i);
      }
      if (whole || isSeen(d)) {
        found.push({
          at: d.i,
          build: "",
          design: `${round(d.width)}×${round(d.height)}`,
          kind: "missing",
          what: "element",
        });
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

  // What shows: a text's colour and face, and each stack's looks, once.
  const looked = new Map<number, Looks>();
  const layerOf = (d: Node): number => {
    for (let at = d.i; at >= 0; at = D[at]?.parent ?? -1) {
      if (D[at]?.id !== undefined) {
        return at;
      }
    }
    return d.i;
  };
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
   * Whether the layer drawn at `at` is filled alike. A page with no fill leaves its background to
   * the application, which may paint its own.
   */
  const sameFill = (at: number, mine?: string, theirs?: string) =>
    sameColour(mine, theirs) ||
    (mine === undefined && layers[D[at]?.id ?? ""]?.type === "page");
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
    const box = boxLookOf(stack);
    const builtBox = boxLookOf(built);
    const boxes = { corners: draws(box), mine: box, theirs: builtBox };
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
        mine: { ...box, radius: mine.radius },
        theirs: { ...builtBox, radius: theirs.radius },
      };
    }
    // A drawing has a colour and no fill: that word would be for a square behind it.
    return design === "gradient" || build === "gradient"
      ? boxes
      : { ...boxes, ink: { build, design, what: "colour" } };
  };
  /** The looks of a stack of the design's against the build's, once, on the layer of `on`. */
  const compareStack = (
    on: Node,
    b: Node,
    stack = stackOf(D, dTexts, on),
    built = stackOf(B, bTexts, b)
  ) => {
    if (stack.some((n) => looked.has(n.i))) {
      return;
    }
    const { corners, ink, mine, theirs } = heldLooks(stack, built);
    const at = on.text === "" ? layerOf(on) : on.i;
    const looks: Looks = { mine, theirs };
    for (const n of stack) {
      looked.set(n.i, looks);
    }
    const differs = (what: string, design: string, build: string): Found => {
      const f: Found = { at, build, buildAt: b.i, design, kind: "look", what };
      found.push(f);
      return f;
    };
    if (!sameFill(at, mine.fill, theirs.fill)) {
      differs("fill", mine.fill ?? "none", theirs.fill ?? "none");
    }
    if (ink && !sameColour(ink.design, ink.build)) {
      differs(ink.what, ink.design, ink.build);
    }
    if (!sameBorder(mine.border, theirs.border)) {
      looks.border = differs(
        "border",
        mine.border ?? "none",
        theirs.border ?? "none"
      );
    }
    if (corners && Math.abs(mine.radius - theirs.radius) > 0.5) {
      differs("radius", round(mine.radius), round(theirs.radius));
    }
  };
  /**
   * All that is drawn at the place of a field's box, outermost first: a wrapper there shows
   * through the field whether or not it holds a text laid over it too.
   */
  const boxStackOf = (stack: readonly Node[], around: readonly Node[]) => {
    const outer = stack[0] as Node;
    return [...upTo(around, (n) => !sameBox(n, outer))].reverse().concat(stack);
  };
  /** The looks of a field's `box` and the field in it against the build's field, on the box. */
  const compareJoined = (d: Node, box: Node, b: Node) => {
    // The field's own look is the box's when it is at its place: a stack starts from the text.
    const mine = stackOf(D, dTexts, sameBox(d, box) ? d : box);
    const theirs = stackOf(B, bTexts, b);
    const stack = boxStackOf(
      mine,
      upTo(
        wrappersOf(D, mine[0] as Node),
        (n) => layered(n) && !joinedBoxes.has(n.i)
      )
    );
    const built = boxStackOf(
      theirs,
      // What stands for another layer of the design's is compared there.
      upTo(wrappersOf(B, theirs[0] as Node), (n) => taken.has(n.i))
    );
    compareStack(box, b, stack, built);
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
      // A text drawn with its box has its box's looks compared on the box.
      const stacked =
        d.text === "" ? d.id !== undefined : !drawnWithBox.has(di);
      const box = joined.get(di);
      if (box) {
        compareJoined(d, box, b);
      } else if (stacked && !(inJoined.has(di) || joinedBoxes.has(di))) {
        compareStack(d, b);
      }
    }
  };
  compareLooks();

  /** The paired elements nearest under `d`, through elements that are no layer. */
  const pairedKids = (d: Node): number[] => {
    const out: number[] = [];
    const walk = (k: number) => {
      if (pair.has(k)) {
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
   * The design's texts the build lays over a field that stands for its box. What holds one there
   * may be as tall as the field and padded from its edge: such a text is found by its words.
   */
  const laidOver = new Set<number>();
  const markLaidOver = () => {
    const fields = [...joinedFields].map((k) => B[k] as Node);
    for (const [di, bi] of pair) {
      const b = B[bi] as Node;
      if (
        D[di]?.text !== "" &&
        !isField(b) &&
        fields.some((f) => isOver(b, f))
      ) {
        laidOver.add(di);
      }
    }
  };
  markLaidOver();
  /**
   * Where the design draws an element: a field the build draws as one with its box, its words. A
   * text it draws for such a field reaches from where its words start to its own end.
   */
  const designPlaceOf = (di: number): Node => {
    const d = D[di] as Node;
    if (!(joined.has(di) && d.words)) {
      return d;
    }
    const { x } = d.words;
    return isField(d)
      ? { ...d, ...d.words }
      : { ...d, width: d.x + d.width - x, x };
  };
  /**
   * Where the words of a field drawn as one with its box are: an input's line sits in its middle
   * however tall, and a field does not say how wide its words are.
   */
  const fieldPlaceOf = (di: number, b: Node): Node => {
    const words = wordsOf(b);
    const mine = designPlaceOf(di);
    const line = b.tag === "input" ? mine.height : words.height;
    return {
      ...b,
      ...words,
      height: line,
      width: isField(mine) ? words.width : mine.width,
      y: words.y + (words.height - line) / 2,
    };
  };
  /** Where `b` would be, drawn around `theirs` as the design draws `d` around `mine`. */
  const placeAround = (d: Node, b: Node, mine: Span, theirs: Span): Node => ({
    ...b,
    height: d.height + theirs.bottom - theirs.top - (mine.bottom - mine.top),
    width: d.width + theirs.right - theirs.left - (mine.right - mine.left),
    x: d.x + theirs.left - mine.left,
    y: d.y + theirs.top - mine.top,
  });
  /** Where what holds the field in such a box would be: around what it holds, as in the design. */
  const heldPlaceOf = (d: Node, b: Node): Node => {
    const kids = pairedKids(d);
    return placeAround(
      d,
      b,
      span(kids.map(designPlaceOf)),
      span(kids.map(placeOf))
    );
  };
  /**
   * The box the words of a text `d` sit in. A build may hold a line's words in an inline element of
   * their own inside it, whose box ends where the words do.
   */
  const lineBoxOf = (d: Node, b: Node): Node => {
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
   * Where the build draws a design element: its pair, or for a text, the box its words sit in.
   */
  const placeOf = (di: number): Node => {
    const d = D[di] as Node;
    const b = B[pair.get(di) as number] as Node;
    if (joined.has(di)) {
      return fieldPlaceOf(di, b);
    }
    if (d.text === "") {
      return inJoined.has(di) ? heldPlaceOf(d, b) : b;
    }
    if (laidOver.has(di)) {
      return placeAround(d, b, span([wordsOf(d)]), span([wordsOf(b)]));
    }
    if (drawnWithBox.has(di) && b.words) {
      return { ...b, ...b.words };
    }
    return lineBoxOf(d, b);
  };

  // Sizes the design fixes.
  const grew = new Map<number, boolean>();
  const compareSizes = () => {
    for (const [di] of pair) {
      const d = D[di] as Node;
      const b = placeOf(di);
      // A field drawn as one with its box is as large as the box, which is what grew.
      grew.set(
        di,
        !joined.has(di) &&
          (Math.abs(d.width - b.width) > NEAR ||
            Math.abs(d.height - b.height) > NEAR)
      );
      if (d.id === undefined || d.text !== "" || inJoined.has(di)) {
        continue;
      }
      const layer = layers[d.id];
      const leaf = d.kids.length === 0;
      const fixedW =
        typeof layer?.width === "number" || (leaf && layer?.width !== "fill");
      const fixedH =
        typeof layer?.height === "number" || (leaf && layer?.height !== "fill");
      if (
        (fixedW && Math.abs(d.width - b.width) > NEAR) ||
        (fixedH && Math.abs(d.height - b.height) > NEAR)
      ) {
        found.push({
          at: di,
          build: `${round(b.width)}×${round(b.height)}`,
          buildAt: b.i,
          design: `${round(d.width)}×${round(d.height)}`,
          kind: "size",
          what: "size",
        });
      }
    }
  };
  compareSizes();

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

  /**
   * The sides whose space the layout leaves free. A text ends where its words end, which another
   * face moves: the side after it is free, and the side before it when it is not set at its
   * start. Lines that wrap move its bottom.
   */
  const freeOf = (d: Node, kids: number[], du: Span, dIn: number[]) => {
    const layer = layers[d.id ?? ""];
    const free = freeSides(layer);
    const inner = d.width - (dIn[1] ?? 0) - (dIn[3] ?? 0) - 1;
    // A text narrower than its line may be centred by its parent's alignment; a field's words start
    // where its own padding puts them.
    const stacked =
      layer?.type === "row" ||
      layer?.type === "column" ||
      layer?.type === "page";
    const touching = (side: number) =>
      kids.map(designPlaceOf).filter((n) => {
        const edge = [n.y, n.x + n.width, n.y + n.height, n.x][side] as number;
        const of = [du.top, du.right, du.bottom, du.left][side] as number;
        return n.text !== "" && Math.abs(edge - of) <= 1;
      });
    if (touching(1).length > 0) {
      free.add(1);
    }
    if (!stacked && touching(3).some((n) => n.width < inner && !isField(n))) {
      free.add(3);
    }
    if (touching(2).some((n) => n.height > n.fontSize * 1.8)) {
      free.add(2);
    }
    return free;
  };
  /** Whether what the design draws at `kids` is all on one line. */
  const onLine = (kids: readonly number[]) =>
    kids.every((k) =>
      kids.every((o) => onOneLine(designPlaceOf(k), designPlaceOf(o)))
    );
  /**
   * What says how high `kids`, drawn in such a box, sit in it: the field in them where they are all
   * on one line, else the first from the top, as the gaps hold the rest to it.
   */
  const lineAmong = (kids: readonly number[]): number | undefined => {
    const at = onLine(kids)
      ? (kids.find((k) => joined.has(k)) ?? kids.find((k) => inJoined.has(k)))
      : [...kids].sort((p, q) => designPlaceOf(p).y - designPlaceOf(q).y)[0];
    return at !== undefined && inJoined.has(at)
      ? lineAmong(pairedKids(D[at] as Node))
      : at;
  };
  /**
   * A box that centres what it holds leaves the space over and under it free, but a field drawn as
   * one with its box places its words itself: an input in the middle of its padding, a textarea
   * under it. Padding that differs moves them off the design's line.
   */
  const compareLine = (d: Node, b: Node, kids: readonly number[]) => {
    const at = lineAmong(kids);
    if (at === undefined) {
      return;
    }
    const mine = designPlaceOf(at);
    const theirs = placeOf(at);
    const lineIn = (n: Node, box: Node) =>
      theirs.tag === "input"
        ? n.y + n.height / 2 - (box.y + box.height / 2)
        : n.y - box.y;
    if (Math.abs(lineIn(mine, d) - lineIn(theirs, b)) > NEAR) {
      found.push({
        at: d.i,
        build: round(theirs.y - b.y),
        buildAt: b.i,
        design: round(mine.y - d.y),
        kind: "inset",
        what: "inset top",
      });
    }
  };
  /** The space around `d`'s children, on the sides the layout fixes. */
  const compareInsets = (d: Node, b: Node, kids: number[]) => {
    const du = span(kids.map(designPlaceOf));
    const dIn = insetsOf(d, du);
    const bIn = insetsOf(b, span(kids.map(placeOf)));
    const free = freeOf(d, kids, du, dIn);
    if (joinedBoxes.has(d.i) && free.has(0) && free.has(2)) {
      compareLine(d, b, kids);
    }
    for (const s of [0, 1, 2, 3]) {
      const mine = dIn[s] as number;
      const theirs = bIn[s] as number;
      if (!free.has(s) && Math.abs(mine - theirs) > NEAR) {
        found.push({
          at: d.i,
          build: round(theirs),
          buildAt: b.i,
          design: round(mine),
          kind: "inset",
          what: `inset ${SIDES[s]}`,
        });
      }
    }
  };
  const shownNameOf = (k: number) => {
    const n = D[k] as Node;
    return n.text || layers[n.id ?? ""]?.name || n.id || n.tag;
  };
  const reordered: Reordered[] = [];
  /** Whether the build shows `ordered` in another order along `pos`, reported if so. */
  const compareOrder = (
    d: Node,
    b: Node,
    ordered: number[],
    pos: "x" | "y"
  ) => {
    const inBuild = ordered.map((k) => placeOf(k)[pos]);
    const tied = ordered.some(
      (k, n) =>
        n > 0 &&
        Math.abs(
          designPlaceOf(k)[pos] - designPlaceOf(ordered[n - 1] as number)[pos]
        ) < 2
    );
    const swapped =
      !tied &&
      inBuild.some((v, n) => n > 0 && v < (inBuild[n - 1] as number) - 2);
    if (!swapped) {
      return false;
    }
    const byBuild = [...ordered].sort(
      (p, q) => placeOf(p)[pos] - placeOf(q)[pos]
    );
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
   * The gaps between `ordered` along the axis. Children that overlap along it are not spaced by
   * a gap; a layer the build leaves out between two, a spacer that fills, hands out the space
   * between them.
   */
  const compareGaps = (
    d: Node,
    b: Node,
    ordered: number[],
    [pos, len]: readonly ["x", "width"] | readonly ["y", "height"]
  ) => {
    const lost = layerKids(d)
      .filter((k) => !pair.has(k))
      .map((k) => D[k] as Node);
    const gaps = ordered.slice(1).map((k, n) => {
      const p = ordered[n] as number;
      const dp = designPlaceOf(p);
      const dk = designPlaceOf(k);
      const bp = placeOf(p);
      const bk = placeOf(k);
      const spaced = lost.some(
        (l) => l[pos] >= dp[pos] + dp[len] - 1 && l[pos] + l[len] <= dk[pos] + 1
      );
      return {
        build: bk[pos] - (bp[pos] + bp[len]),
        design: dk[pos] - (dp[pos] + dp[len]),
        spaced,
      };
    });
    const offGaps = gaps.filter(
      (g) => !g.spaced && g.design >= 0 && Math.abs(g.design - g.build) > NEAR
    );
    if (offGaps.length > 0) {
      found.push({
        at: d.i,
        build: offGaps.map((g) => round(g.build)).join(", "),
        buildAt: b.i,
        design: offGaps.map((g) => round(g.design)).join(", "),
        kind: "gap",
        what: "gap",
      });
    }
  };
  /** Whether a field drawn as one with its box is among `kids`, and they all share its line. */
  const besideField = (kids: readonly number[]) =>
    kids.length > 1 && kids.some((k) => joined.has(k)) && onLine(kids);
  /**
   * What `d` spaces. A layer at the place of a field's box may hold the field in another there, a
   * component's instance, with an icon laid over it: the icon is beside the field's words.
   */
  const spacedKids = (d: Node): number[] => {
    const kids = pairedKids(d);
    if (!joinedBoxes.has(d.i)) {
      return kids;
    }
    const fields = kids.map((k) => joinedBoxes.get(k) ?? k);
    return besideField(fields) ? fields : kids;
  };
  /** Whether a layer around `d`, at the place of the same box, spaces the field in it. */
  const spacedAround = (d: Node) =>
    joinedBoxes.has(d.i) &&
    ancestors(D, d).some(
      (k) =>
        joinedBoxes.get(k) === joinedBoxes.get(d.i) &&
        besideField(spacedKids(D[k] as Node))
    );
  /** Space around and between a box's children, and their order. */
  const compareSpacing = (d: Node, b: Node) => {
    const kids = spacedKids(d);
    // A child drawn at the box's own place passes the question down to it.
    const passed =
      kids.length === 1 && sameBox(designPlaceOf(kids[0] as number), d);
    if (kids.length === 0 || passed || (kids.length === 1 && spacedAround(d))) {
      return;
    }
    compareInsets(d, b, kids);
    if (kids.length < 2) {
      return;
    }
    const layer = layers[d.id ?? ""];
    const row =
      layer?.type === "row" ||
      (layer?.type === "page" && layer.direction === "row") ||
      (layer?.type !== "column" && layer?.type !== "page" && d.flow === "row");
    // Whatever lays them out, an icon over its field is beside the field's words.
    const axis =
      row || besideField(kids)
        ? (["x", "width"] as const)
        : (["y", "height"] as const);
    const ordered = [...kids].sort(
      (p, q) => designPlaceOf(p)[axis[0]] - designPlaceOf(q)[axis[0]] || p - q
    );
    // Order: the build's children along the same axis, in the design's order.
    const swapped = compareOrder(d, b, ordered, axis[0]);
    const spread = layer?.align === "between" || layer?.align === "around";
    if (!(swapped || spread)) {
      compareGaps(d, b, ordered, axis);
    }
  };
  const compareAllSpacing = () => {
    for (const di of pair.keys()) {
      const d = D[di] as Node;
      if (d.text === "" && d.id !== undefined) {
        compareSpacing(d, placeOf(di));
      }
    }
  };
  compareAllSpacing();

  // Knock-ons: a size, inset or gap that follows from a change inside a child that changed size,
  // was taken out or was added; a box's insets and gaps that follow from its own size.
  const geometric = new Set<DifferenceKind>(["size", "inset", "gap"]);
  const under = (k: number, of: number) => {
    for (let at = k; at >= 0; at = D[at]?.parent ?? -1) {
      if (at === of) {
        return true;
      }
    }
    return false;
  };
  const rootOf = (f: Found): Found => (f.cause ? rootOf(f.cause) : f);
  const depthOf = (f: Found) => (f.at >= 0 ? (D[f.at]?.depth ?? 0) : -1);
  const byDepth = [...found].sort(
    (a, b) =>
      depthOf(b) - depthOf(a) ||
      // At one layer, its size before its insets and gaps.
      Number(b.kind === "size") - Number(a.kind === "size")
  );
  const linkKnockOns = () => {
    for (const g of byDepth) {
      if (!geometric.has(g.kind) || g.at < 0) {
        continue;
      }
      const at = D[g.at] as Node;
      // The children that changed size, went or came, and the differences inside them.
      const moved = pairedKids(at).filter((k) => grew.get(k) === true);
      const inside = found.filter((f) => {
        if (f === g || f.at < 0) {
          return false;
        }
        if (f.kind === "extra" || f.kind === "missing") {
          return f.at === g.at
            ? f.kind === "extra"
            : under(f.at, g.at) && f.at !== g.at;
        }
        return moved.some((k) => under(f.at, k));
      });
      const sameLayerSize = found.find(
        (f) =>
          f !== g && f.at === g.at && f.kind === "size" && g.kind !== "size"
      );
      const nearest =
        inside.sort((a, b) => depthOf(b) - depthOf(a))[0] ?? sameLayerSize;
      if (nearest && rootOf(nearest) !== g) {
        g.cause = nearest;
      }
    }
  };
  linkKnockOns();

  /**
   * The borders that follow from an order: a line between rows belongs to the place, not the row,
   * so a child that moved has the border of the place it is at now. The place it left must be as
   * the design has it too, or said wrong by the child now there: a border the build lacks is
   * never put down to the order alone.
   */
  const linkBorders = ({ buildOrder, designOrder, difference }: Reordered) => {
    const looksAt = (k?: number) => looked.get(k ?? -1);
    const rightAt = (place: number) =>
      sameBorder(
        looksAt(designOrder[place])?.mine.border,
        looksAt(buildOrder[place])?.theirs.border
      );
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
      ...(f.stretch && { stretch: f.stretch }),
      ...(f.text !== undefined && { text: f.text }),
      ...(d && f.kind !== "extra" && { designBox: boxOf(d) }),
      ...(b && { buildBox: boxOf(b) }),
    };
  };
  const roots = found.filter((f) => !f.cause);
  const differences: Difference[] = [];
  const alikeKey = new Map<string, Difference>();
  const collect = () => {
    for (const r of roots) {
      const knockOns = found
        .filter((f) => f.cause && rootOf(f) === r)
        .map((f) => toDifference(f, []));
      const difference = toDifference(r, knockOns);
      const key =
        r.kind === "look" && knockOns.length === 0
          ? `${r.what} ${r.design} ${r.build} ${r.text === undefined}`
          : undefined;
      const first = key === undefined ? undefined : alikeKey.get(key);
      if (first && difference.layer) {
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
  return {
    differences,
    layers: new Set(counted.map((d) => d.id)).size,
    paired: new Set(counted.filter((d) => pair.has(d.i)).map((d) => d.id)).size,
  };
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
  switch (d.kind) {
    case "missing":
      return d.text === undefined
        ? `${layerText(d.layer)} is missing`
        : `Text ${JSON.stringify(d.text)} is missing (${layerText(d.layer)})`;
    case "extra":
      return `Text ${JSON.stringify(d.build)} is not in the design (in ${layerText(d.layer)})`;
    case "text":
      return `Text ${JSON.stringify(d.design)} → ${JSON.stringify(d.build)} (${d.layer?.id ?? "no id"})`;
    case "look":
      return d.text === undefined
        ? `${layerText(d.layer)}${alike}: ${d.what} ${d.design} → ${d.build}`
        : `Text ${JSON.stringify(d.text)} (${d.layer?.id ?? "no id"})${alike}: ${d.what} ${d.design} → ${d.build}`;
    case "order":
      return `${layerText(d.layer)}: order ${d.design} → ${d.build}${d.stretch ? ` (the stretch that moved, ${d.stretch.moved} of ${d.stretch.children} children)` : ""}`;
    default:
      return `${layerText(d.layer)}: ${d.what} ${d.design} → ${d.build}`;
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
