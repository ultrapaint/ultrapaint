/**
 * The pictures a build's elements draw in their own styles (ADR 0017): an icon after a button's
 * word, a chevron that is a select's background, the tick in a checkbox; and the shapes: a radio's
 * dot or a switch's thumb, alone in its box, and a status dot beside a photo, an icon or a word. Each
 * is recorded on the element that draws it (`styled`).
 * Here, one that may be an icon or a shape the build seems to lack is read as an element of its own,
 * so that it is paired and compared as any other is. Pure.
 */

import { isPicture, isSamePicture } from "./glyph.ts";
import type { RecordedElement, StyledPicture } from "./record.ts";

/** An element of the build, or what its styles draw read as one. */
export interface ReadElement extends RecordedElement {
  /**
   * Whether it is a shape that styles draw beside what their element shows: where it is not the
   * design's, it is a line or a fill over that, of which nothing is said.
   */
  readonly shapeBeside?: true;
}

type Box = Pick<RecordedElement, "height" | "width" | "x" | "y">;
type Side = NonNullable<StyledPicture["side"]>;

/** Which element of the build stands for one of the design, by their places in their records. */
type Pairs = ReadonlyMap<number, number>;

/** Whether it shows a picture and no words. */
const showsPicture = (e: RecordedElement) => e.text === "" && isPicture(e);

const FIELDS = new Set(["input", "select", "textarea"]);
/** The roles of what a person ticks: a checkbox and a radio, `isToggle` in the recorder, among them. */
const TOGGLES = new Set([
  "checkbox",
  "menuitemcheckbox",
  "menuitemradio",
  "radio",
  "switch",
]);

/** Whether a person writes in it, or picks its words: not one they tick, which is a box. */
const isField = (e: RecordedElement) =>
  FIELDS.has(e.tag) && !TOGGLES.has(e.role ?? "");

/** Whether it shows words of its own, or those a person writes in it. */
const showsWords = (e: RecordedElement) => e.text !== "" || isField(e);

/** The box around all of `boxes`. */
const around = (boxes: readonly Box[]): Box | undefined => {
  const [first, ...others] = boxes;
  return others.reduce<Box | undefined>((all, b) => {
    if (!all) {
      return b;
    }
    const x = Math.min(all.x, b.x);
    const y = Math.min(all.y, b.y);
    return {
      height: Math.max(all.y + all.height, b.y + b.height) - y,
      width: Math.max(all.x + all.width, b.x + b.width) - x,
      x,
      y,
    };
  }, first);
};

/** How far a box is from another along the side it is on: 0 where it is in it. */
const farFrom = (a: Box, b: Box) =>
  Math.max(
    0,
    a.x - b.x - b.width,
    b.x - a.x - a.width,
    a.y - b.y - b.height,
    b.y - a.y - a.height
  );

/** Whether a box is over the middle of another. */
const isOverMiddle = (a: Box, b: Box) => {
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  return x > a.x && x < a.x + a.width && y > a.y && y < a.y + a.height;
};

/** Whether all of the `inner` box is in the `outer` one. */
const isInside = (inner: Box, outer: Box) =>
  inner.x >= outer.x - 1 &&
  inner.y >= outer.y - 1 &&
  inner.x + inner.width <= outer.x + outer.width + 1 &&
  inner.y + inner.height <= outer.y + outer.height + 1;

/** The side of `beside` a box is on: undefined where it is in it. */
const sideOf = (b: Box, beside: Box): Side | undefined => {
  if (b.x >= beside.x + beside.width - 1) {
    return "right";
  }
  if (b.x + b.width <= beside.x + 1) {
    return "left";
  }
  if (b.y >= beside.y + beside.height - 1) {
    return "bottom";
  }
  return b.y + b.height <= beside.y + 1 ? "top" : undefined;
};

const isAcross = (side: Side | undefined) =>
  side === "left" || side === "right";

/** The nearest element around the one at `i` that is paired: -1 where none is. */
const pairedAround = (
  records: readonly RecordedElement[],
  i: number,
  isPaired: (at: number) => boolean
) => {
  let at = records[i]?.parent ?? -1;
  while (at >= 0 && !isPaired(at)) {
    at = records[at]?.parent ?? -1;
  }
  return at;
};

/** What styles may draw of a design: its icons, and what is only a shape. */
type LayerKind = "picture" | "shape";

/** Which elements of a design styles may draw, by their places in its record. */
interface DrawnLayer {
  /** Whether it is all that the box right around it shows. */
  readonly isAlone: boolean;
  readonly kind: LayerKind;
}
type Kinds = ReadonlyMap<number, DrawnLayer>;

const kindsOf = (design: readonly RecordedElement[]): Kinds => {
  const held = new Map<number, number>();
  for (const { parent } of design) {
    held.set(parent, (held.get(parent) ?? 0) + 1);
  }
  const isShape = (e: RecordedElement, at: number) =>
    !(held.has(at) || showsWords(e)) &&
    [e.border, e.fill, e.ring].some((look) => look !== undefined) &&
    e.fill !== "gradient";
  const kinds = new Map<number, DrawnLayer>();
  for (const [at, e] of design.entries()) {
    const isAlone = held.get(e.parent) === 1 && design[e.parent]?.text === "";
    if (showsPicture(e)) {
      kinds.set(at, { isAlone, kind: "picture" });
    } else if (isShape(e, at)) {
      kinds.set(at, { isAlone, kind: "shape" });
    }
  }
  return kinds;
};

/** What of a kind an element's styles draw. */
const drawnAs = ({ styled = [] }: RecordedElement, kind: LayerKind) =>
  styled.filter(({ shape = false }) => shape === (kind === "shape"));

/** What of a kind an element with nothing else in it draws: a shape only where it draws no more. */
const drawnAlone = (e: RecordedElement, kind: LayerKind) =>
  kind === "shape" && e.styled?.length !== 1 ? [] : drawnAs(e, kind);

/**
 * Whether a picture is what an element shows itself, as a photo that is its background is, also one
 * whose address names no file: not one that its styles draw before or after that.
 */
const showsOwnPicture = (e: RecordedElement) => {
  const drawn = drawnAs(e, "picture");
  return (
    showsPicture(e) &&
    (e.glyph !== undefined || drawn.length > 0) &&
    drawn.every(({ by }) => by === "background")
  );
};

/**
 * Whether the element at `i` shows nothing itself, nor holds anything that has a size: what its styles
 * draw is alone in it.
 */
const isBareAt = (records: readonly RecordedElement[], i: number) => {
  const e = records[i] as RecordedElement;
  let at = i + 1;
  // What it holds comes right after it, each deeper than it is.
  while ((records[at]?.depth ?? 0) > e.depth) {
    const { height, width } = records[at] as RecordedElement;
    if (height * width > 0) {
      return false;
    }
    at += 1;
  }
  return !(showsWords(e) || showsOwnPicture(e));
};

/** An icon of the design, or what is only a shape in it, that the build seems to lack. */
interface Lost {
  readonly at: number;
  /** The nearest box of the design around it that something in the build stands for. */
  readonly holder: number;
  readonly kind: LayerKind;
}

const lostIn = (
  design: readonly RecordedElement[],
  kinds: Kinds,
  pairs: Pairs
): Lost[] =>
  [...kinds].flatMap(([at, { kind }]) => {
    if (pairs.has(at)) {
      return [];
    }
    const holder = pairedAround(design, at, (box) => pairs.has(box));
    return holder >= 0 ? [{ at, holder, kind }] : [];
  });

/** How much room the only thing of a kind an element's styles draw leaves in it: undefined where not told. */
const roomIn = (e: RecordedElement, kind: LayerKind) => {
  const { height, width } = e;
  const [picture, ...others] = drawnAlone(e, kind);
  return picture?.height === undefined ||
    picture.width === undefined ||
    others.length > 0
    ? undefined
    : [height - picture.height, width - picture.width];
};

/**
 * Whether the only thing of a kind that the styles of the element at `i` draw leaves room beside it in
 * that: a shape only where the element shows nothing else.
 */
const isInItsBox = (
  build: readonly RecordedElement[],
  i: number,
  kind: LayerKind
) =>
  Math.max(...(roomIn(build[i] as RecordedElement, kind) ?? [0])) >= 1 &&
  (kind === "picture" || isBareAt(build, i));

const isAsLarge = (a: Box, b: Box) =>
  Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;

/**
 * Whether the picture an element's styles draw fills one side of it, as the file's shape has it, in
 * an element as wide for its height as the design's `icon` is: made for the icon, it is no box.
 */
const isFilledAs = (e: RecordedElement, icon: Box) =>
  !!drawnAs(e, "picture")[0]?.fitted &&
  Math.min(...(roomIn(e, "picture") ?? [1])) < 1 &&
  Math.abs(e.width - (icon.width * e.height) / icon.height) < 1;

/** What is in a box of the design that nothing in the build stands for. */
interface Free {
  readonly kind: LayerKind;
  /** The icon or the shape in it. */
  readonly layer: RecordedElement;
}

/**
 * What of the build that stands for nothing may stand for each of the boxes in `free`: one in what
 * stands for the same box around them, first of all one that draws the same icon.
 */
const foundFor = (
  free: ReadonlyMap<number, Map<number, Free>>,
  build: readonly RecordedElement[],
  built: ReadonlySet<number>
) => {
  const found = new Map<number, number>();
  for (const [b, e] of build.entries()) {
    if (built.has(b) || e.text !== "" || !e.styled) {
      continue;
    }
    const holder = pairedAround(build, b, (at) => built.has(at));
    const boxes = free.get(holder);
    const inIt = [...(boxes ?? [])].filter(
      ([, { kind, layer }]) =>
        isInItsBox(build, b, kind) && !isFilledAs(e, layer)
    );
    const [box] =
      inIt.find(([, { layer }]) =>
        isSamePicture(drawnAs(e, "picture")[0]?.glyph, layer.glyph)
      ) ??
      inIt[0] ??
      [];
    if (box !== undefined) {
      found.set(box, b);
      boxes?.delete(box);
    }
  }
  return found;
};

/**
 * What stands for what, but that an element of the build which draws a picture or a shape smaller
 * than itself in its own styles, and shows no words, stands for a box right around an icon or a shape
 * where nothing else does: a button of no look of its own is read as the icon in it, or as nothing.
 * One as large as the layer it is read as, or that the picture fills as the icon's drawing fills it,
 * is that layer.
 */
const asBoxes = (
  design: readonly RecordedElement[],
  kinds: Kinds,
  build: readonly RecordedElement[],
  pairs: Pairs
): Pairs => {
  const boxes = new Map(pairs);
  // What a box right around it may be known by: a shape only where that shows nothing else.
  const boxedKind = (d: number) => {
    const { isAlone, kind } = kinds.get(d) ?? {};
    return kind === "shape" && !isAlone ? undefined : kind;
  };
  // One the build seems to leave out is read as what stands for the box around it.
  const isFree = (box: number) => {
    const { id, parent = -1 } = design[box] ?? {};
    const by = boxes.get(box);
    return (
      id !== undefined &&
      parent >= 0 &&
      (by === undefined || by === boxes.get(parent))
    );
  };
  for (const [d, b] of pairs) {
    const layer = design[d] as RecordedElement;
    const e = build[b] as RecordedElement;
    const kind = boxedKind(d);
    if (
      kind &&
      isFree(layer.parent) &&
      isInItsBox(build, b, kind) &&
      !(isAsLarge(layer, e) || isFilledAs(e, layer))
    ) {
      boxes.delete(d);
      boxes.set(layer.parent, b);
    }
  }
  // The boxes that nothing stands for, by what stands for the nearest around each.
  const free = new Map<number, Map<number, Free>>();
  for (const d of kinds.keys()) {
    const layer = design[d] as RecordedElement;
    const kind = boxedKind(d);
    if (kind && !pairs.has(d) && isFree(layer.parent)) {
      const holder = pairedAround(design, layer.parent, (at) => pairs.has(at));
      const by = pairs.get(holder) ?? -1;
      free.set(
        by,
        (free.get(by) ?? new Map()).set(layer.parent, { kind, layer })
      );
    }
  }
  return free.size === 0
    ? boxes
    : new Map([...boxes, ...foundFor(free, build, new Set(pairs.values()))]);
};

/** Where what each element holds ends in their list: the place after the last in it. */
const endsOf = (records: readonly RecordedElement[]) => {
  const ends = records.map((_, i) => i + 1);
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const parent = records[i]?.parent ?? -1;
    if (parent >= 0) {
      ends[parent] = Math.max(ends[parent] ?? 0, ends[i] ?? 0);
    }
  }
  return ends;
};

/** Where along one side a box `size` long goes beside `to`, as `icon` is beside `drawn`. */
const alignedAs = (
  icon: readonly [from: number, size: number],
  drawn: readonly [from: number, size: number],
  to: readonly [from: number, size: number],
  size: number
) => {
  const off = (part: number) =>
    icon[0] + icon[1] * part - drawn[0] - drawn[1] * part;
  const share = [0.5, 0, 1].find((at) => Math.abs(off(at)) <= 1) ?? 0;
  return to[0] + to[1] * share + off(share) - size * share;
};

/**
 * A `picture` as large as the design's `icon` would be, were it drawn as that: a drawing leaves part
 * of its box where it has another shape, as an image does that is drawn whole in it. A square box is
 * known by the longer side of what is drawn in it, any other only where that fills a side of it: else
 * the picture is as large as it is drawn.
 */
const framedAs = (
  picture: StyledPicture,
  icon: RecordedElement
): StyledPicture => {
  const { height, width, x, y } = picture;
  const isWhole = icon.tag === "svg" || icon.fitted;
  if (!(picture.fitted && isWhole && height && width)) {
    return picture;
  }
  const isSquare = icon.height === icon.width;
  const side = Math.max(height, width);
  const framed = isSquare
    ? { height: side, width: side }
    : { height: icon.height, width: icon.width };
  const [over, beside] = [framed.height - height, framed.width - width];
  if (Math.abs(Math.min(over, beside)) >= 1) {
    return picture;
  }
  return {
    ...picture,
    ...framed,
    ...(x === undefined ? {} : { x: x - beside / 2 }),
    ...(y === undefined ? {} : { y: y - over / 2 }),
  };
};

/** What stands beside a picture: all that the element that draws it shows. */
interface Beside {
  /** In the design, each of what stands for that, and the box around them all. */
  readonly drawn: readonly Box[];
  readonly drawnAll: Box;
  /** Whether a field is among it, whose words may end anywhere in it. */
  readonly hasField: boolean;
  /** Whether that is nothing: the pictures are alone in the box. */
  readonly isAlone: boolean;
  /** In the build, the box around all of it. */
  readonly shown: Box;
}

/** The space from each side of a box to one in it. */
const insetsOf = (outer: Box, b: Box): Record<Side, number> => ({
  bottom: outer.y + outer.height - b.y - b.height,
  left: b.x - outer.x,
  right: outer.x + outer.width - b.x - b.width,
  top: b.y - outer.y,
});

/**
 * The box of a `picture`. Where the page does not tell all of it, it is as far from what its element
 * shows as the design's `icon` is, on the side the picture is on, so nothing is said of what was not
 * measured; beside a field, whose words may end anywhere, it is as far from the side of the box
 * around them, `holder`, on each side. One that is alone in its box is where in that the icon is, and
 * so is a shape over what the box shows, as a dot at the corner of a photo is, where nothing tells on
 * which side of that it is.
 */
const boxOf = (
  picture: StyledPicture,
  icon: Box,
  { drawn, drawnAll, hasField, isAlone, shown }: Beside,
  holder: { readonly build: Box; readonly design: Box }
): Box => {
  const { height = icon.height, width = icon.width } = picture;
  const isLaidOver = picture.shape && !(picture.side || sideOf(icon, drawnAll));
  if (isAlone || isLaidOver) {
    const { build, design } = holder;
    const inIt = {
      x: alignedAs(
        [icon.x, icon.width],
        [design.x, design.width],
        [build.x, build.width],
        width
      ),
      y: alignedAs(
        [icon.y, icon.height],
        [design.y, design.height],
        [build.y, build.height],
        height
      ),
    };
    return { height, width, x: picture.x ?? inIt.x, y: picture.y ?? inIt.y };
  }
  const drawnOn = sideOf(icon, drawnAll);
  const side = picture.side ?? drawnOn ?? "right";
  const gap = drawnOn
    ? farFrom(icon, drawnAll)
    : Math.min(...drawn.map((b) => farFrom(icon, b)));
  const inset = insetsOf(holder.design, icon)[drawnOn ?? side];
  // The box whose sides it is beside, and how far out of them.
  const [box, out] = hasField ? [holder.build, -inset] : [shown, gap];
  const [inWidth, inHeight] = hasField ? [width, height] : [0, 0];
  const along = {
    bottom: box.y + box.height + out - inHeight,
    left: box.x - out - width + inWidth,
    right: box.x + box.width + out - inWidth,
    top: box.y - out - height + inHeight,
  }[side];
  const isAsDrawn = isAcross(side) === isAcross(drawnOn);
  const from = isAsDrawn ? drawnAll : icon;
  const x = isAcross(side)
    ? along
    : alignedAs(
        [icon.x, icon.width],
        [from.x, from.width],
        [shown.x, shown.width],
        width
      );
  const y = isAcross(side)
    ? alignedAs(
        [icon.y, icon.height],
        [from.y, from.height],
        [shown.y, shown.height],
        height
      )
    : along;
  return { height, width, x: picture.x ?? x, y: picture.y ?? y };
};

/** The element a `picture` would be, had the build drawn it in one of its own in or beside `host`. */
const elementOf = (
  picture: StyledPicture,
  host: RecordedElement,
  box: Box,
  isAlone: boolean
): Omit<ReadElement, "parent"> => {
  const { border, corners, cutOut, edged, fill, glyph, opacity } = picture;
  const { height, radius, ring, shape, unsized, width } = picture;
  const isSized = height !== undefined && width !== undefined && !unsized;
  const faded = (host.opacity ?? 1) * (opacity ?? 1);
  return {
    ...(border === undefined ? {} : { border }),
    ...(corners ? { corners } : {}),
    color: host.color,
    ...(cutOut ? { cutOut } : {}),
    depth: host.depth + 1,
    ...(shape && !isAlone ? { shapeBeside: true as const } : {}),
    ...(edged ? { edged } : {}),
    ...(fill === undefined ? {} : { fill }),
    flow: "block",
    fontFamily: host.fontFamily,
    fontSize: host.fontSize,
    fontWeight: host.fontWeight,
    ...(glyph ? { glyph } : {}),
    ...(faded < 1 ? { opacity: faded } : {}),
    ...(cutOut || shape ? {} : { picture: true as const }),
    radius,
    ...(ring ? { ring } : {}),
    tag: "i",
    text: "",
    ...(isSized ? {} : { unsized: true as const }),
    ...box,
  };
};

/** What styles draw and the lost layer it may be, and how much is for that. */
interface Match {
  readonly like: number;
  readonly one: Lost;
  readonly picture: StyledPicture;
}

/** What styles draw, read as an element, which box draws it, and the layer it stands for. */
interface Read {
  readonly by: StyledPicture["by"];
  readonly element: Omit<ReadElement, "parent">;
  /** The design's icon or shape. */
  readonly layer: RecordedElement;
}

/**
 * An element without the pictures its styles draw that are `read` as elements of their own. One that
 * shows nothing else was recorded as a picture for them.
 */
const bareOf = (
  host: RecordedElement,
  read: readonly Read[]
): RecordedElement => {
  const { styled: _, unread, ...e } = host;
  const isRead = (by: StyledPicture["by"] | undefined) =>
    read.some((one) => one.by === by);
  const left = unread?.filter(({ by }) => !isRead(by)) ?? [];
  const isItself =
    isRead("background") ||
    (!showsOwnPicture(host) &&
      read.some(
        ({ element }) =>
          element.glyph === e.glyph || isSamePicture(element.glyph, e.glyph)
      ));
  const { glyph: __, picture: ___, ...plain } = e;
  return {
    ...(isItself ? plain : e),
    ...(left.length > 0 ? { unread: left } : {}),
  };
};

/**
 * What the build's styles draw that stands for one of the design's that is `lost`, by the element
 * that draws it: the one that stands for the box around the layer or for the words beside it, for a
 * shape also for the picture beside it or for a box that fills the one around both, one in that which
 * stands for nothing, or one with nothing but that in it, as the box around a select that draws its
 * chevron.
 */
const readIn = (
  design: readonly RecordedElement[],
  build: readonly RecordedElement[],
  pairs: Pairs,
  lost: readonly Lost[]
) => {
  const standsFor = new Map<number, number[]>();
  for (const [d, b] of pairs) {
    standsFor.set(b, [...(standsFor.get(b) ?? []), d]);
  }
  const lostAt = new Map<number, Set<Lost>>();
  for (const one of lost) {
    for (const box of [design[one.at]?.parent ?? -1, one.holder]) {
      lostAt.set(box, (lostAt.get(box) ?? new Set()).add(one));
    }
  }
  const [endsOfDesign, endsOfBuild] = [endsOf(design), endsOf(build)];
  const taken = new Set<Lost>();
  const read = new Map<number, Read[]>();
  // What an element shows of its own. The one that draws the pictures shows its words, and a picture
  // in a place of its own behind an element is none of what that shows: it is what is read here. A
  // shape is beside that picture too.
  const shownBy = (
    e: RecordedElement,
    isDrawing = false,
    kind: LayerKind = "picture"
  ): Box[] => {
    if (showsWords(e)) {
      return [e.words ?? e];
    }
    if (kind === "shape" && showsOwnPicture(e)) {
      return [e];
    }
    const isOn = isDrawing || e.styled?.some(({ by }) => by === "background");
    return showsPicture(e) && !isOn ? [e] : [];
  };

  // The design's boxes that one of its elements fills, from the inside out, as a button does one that
  // holds it and its dot: a build has them all in one element, which stands for the innermost.
  const filledBy = (e: RecordedElement) => {
    const filled: number[] = [];
    let inner = e;
    let box = design[inner.parent];
    while (box && isInside(box, inner)) {
      filled.push(inner.parent);
      inner = box;
      box = design[inner.parent];
    }
    return filled;
  };

  // Which of the lost of a kind an element that stands for one of `of` may draw. A shape is right in
  // the design's box that the element stands for, or right beside the words or the picture it does, or
  // beside a box it does, or one around that, which fills the one around both.
  const mineOf = (of: readonly number[], kind: LayerKind) => {
    const isShape = kind === "shape";
    const mine = of.flatMap((d) => {
      const e = design[d] as RecordedElement;
      const isIn = (box: number) => (one: Lost) =>
        !isShape || design[one.at]?.parent === box;
      const inIt = [...(lostAt.get(d) ?? [])].filter(
        ({ holder }) => holder === d
      );
      const isBeside = showsWords(e) || (isShape && showsPicture(e));
      const beside = new Set([
        ...(isBeside ? [e.parent] : []),
        ...(isShape ? filledBy(e) : []),
      ]);
      return [
        // What the page draws in its own styles is what the icons are on.
        ...(e.parent === -1 ? [] : inIt.filter(isIn(d))),
        ...[...beside].flatMap((box) =>
          [...(lostAt.get(box) ?? [])].filter(isIn(box))
        ),
      ];
    });
    return new Set(mine.filter((one) => one.kind === kind && !taken.has(one)));
  };

  // What the design shows, but the lost, in the elements that one stands for.
  const drawnIn = (of: readonly number[]): Box[] =>
    of.flatMap((d) =>
      design
        .slice(d, endsOfDesign[d])
        .flatMap((e, k) => (pairs.has(d + k) ? shownBy(e, k === 0) : []))
    );

  // What the element at `i` shows, and what of the design stands for that: with the icons found in
  // it so far, and without those still lost.
  const besideIn = (
    i: number,
    of: readonly number[],
    kind: LayerKind
  ): Beside => {
    const inIt = build.slice(i, endsOfBuild[i]);
    const shown = inIt.map((e, k) => ({
      boxes: shownBy(e, k === 0, kind),
      found: read.get(i + k) ?? [],
      of: standsFor.get(i + k) ?? [],
    }));
    const paired = shown.flatMap(({ boxes, found, of: standing }) => [
      ...found.map(({ layer }) => layer),
      ...(boxes.length > 0 ? standing : []).flatMap((d) =>
        shownBy(design[d] as RecordedElement)
      ),
    ]);
    const drawn = paired.length > 0 ? paired : drawnIn(of);
    const box = design[of[0] ?? 0] as RecordedElement;
    const shownAll = around(
      shown.flatMap(({ boxes, found }) => [
        ...boxes,
        ...found.map(({ element }) => element),
      ])
    );
    return {
      drawn: drawn.length > 0 ? drawn : [box],
      drawnAll: around(drawn) ?? box,
      hasField: inIt.some(isField),
      isAlone: !shownAll,
      shown: shownAll ?? (build[i] as RecordedElement),
    };
  };

  // How far a shape that styles draw is from the size and the fill of a lost one, by what is measured
  // of it: 0 for an icon, whose drawing tells.
  const unlikeness = (picture: StyledPicture, layer: RecordedElement) =>
    picture.shape
      ? Math.abs((picture.height ?? layer.height) - layer.height) +
        Math.abs((picture.width ?? layer.width) - layer.width) +
        (picture.fill === layer.fill ? 0 : 1)
      : 0;

  // How likely what styles draw is a lost layer: an icon's drawing says most, then the side, then
  // how near it is and, for a shape, how it looks.
  const likeness = (picture: StyledPicture, one: Lost, beside: Beside) => {
    const icon = design[one.at] as RecordedElement;
    const { height = 0, side, width = 0, x, y } = picture;
    const on =
      x === undefined || y === undefined
        ? side
        : sideOf({ height, width, x, y }, beside.shown);
    return (
      (isSamePicture(picture.glyph, icon.glyph) ? 2e6 : 0) +
      (on === sideOf(icon, beside.drawnAll) ? 1e6 : 0) -
      farFrom(icon, beside.drawnAll) -
      unlikeness(picture, icon)
    );
  };

  // The picture and the lost icon that are most likely one.
  const likeliest = (
    pictures: ReadonlySet<StyledPicture>,
    mine: ReadonlySet<Lost>,
    beside: Beside
  ) => {
    let best: Match | undefined;
    for (const picture of pictures) {
      for (const one of mine) {
        const like = likeness(picture, one, beside);
        if (!best || like > best.like) {
          best = { like, one, picture };
        }
      }
    }
    return best;
  };

  // Those of a kind that the element at `i` draws, `drawn`, that are each one of `mine`.
  const foundIn = (
    i: number,
    kind: LayerKind,
    drawn: readonly StyledPicture[],
    mine: Set<Lost>,
    beside: Beside
  ): Read[] => {
    const host = build[i] as RecordedElement;
    const alone = beside.isAlone ? drawnAlone(host, kind) : drawn;
    const pictures = new Set(drawn.filter((one) => alone.includes(one)));
    const found: Read[] = [];
    let match = likeliest(pictures, mine, beside);
    while (match) {
      const { one, picture } = match;
      const icon = design[one.at] as RecordedElement;
      const box = boxOf(framedAs(picture, icon), icon, beside, {
        build: build[pairs.get(one.holder) ?? 0] as RecordedElement,
        design: design[one.holder] as RecordedElement,
      });
      pictures.delete(picture);
      // A picture behind what its element shows is what that is on, as a photo is, and a shape that
      // covers all of that is a fill over it.
      const isOver =
        picture.by === "background"
          ? sideOf(box, beside.shown) === undefined &&
            isOverMiddle(box, beside.shown)
          : kind === "shape" && isInside(beside.shown, box);
      if (beside.isAlone || !isOver) {
        found.push({
          by: picture.by,
          element: elementOf(picture, host, box, beside.isAlone),
          layer: icon,
        });
        mine.delete(one);
        taken.add(one);
      }
      match = likeliest(pictures, mine, beside);
    }
    return found;
  };

  // The element with a design's that the one at `i` draws for: it, the only one in it, or the
  // nearest around it.
  const hostOf = (i: number) => {
    let only = i;
    while (
      !standsFor.has(only) &&
      only + 1 < (endsOfBuild[i] ?? 0) &&
      endsOfBuild[only + 1] === endsOfBuild[i]
    ) {
      only += 1;
    }
    if (standsFor.has(only)) {
      return only;
    }
    let at = i;
    while (at >= 0 && !standsFor.has(at)) {
      at = build[at]?.parent ?? -1;
    }
    return at;
  };

  // Whether elements of the design, `of`, one of which stands for what draws the pictures alone, are
  // the box right around one of `mine`, and no picture themselves.
  const isBoxAround = (of: readonly number[], mine: ReadonlySet<Lost>) =>
    !of.some((d) => showsPicture(design[d] as RecordedElement)) &&
    [...mine].some(({ at, holder }) => design[at]?.parent === holder);

  // Which of the lost of a kind the element at `i` may draw, and what stands beside them.
  const askedAt = (i: number, kind: LayerKind) => {
    const of = standsFor.get(hostOf(i)) ?? [];
    const mine = mineOf(of, kind);
    if (mine.size === 0) {
      return;
    }
    const beside = besideIn(i, of, kind);
    return !beside.isAlone || isBoxAround(of, mine)
      ? { beside, mine }
      : undefined;
  };

  // Reads what of a kind the element at `i` draws in its styles, `drawn`, that is lost.
  const readAt = (
    i: number,
    kind: LayerKind,
    drawn: readonly StyledPicture[]
  ) => {
    const asked = askedAt(i, kind);
    const found = asked
      ? foundIn(i, kind, drawn, asked.mine, asked.beside)
      : [];
    if (found.length > 0) {
      read.set(i, [...(read.get(i) ?? []), ...found]);
    }
  };

  // The shapes that the element at `i` draws where it may draw a lost one, each with how far it is at
  // least from the size and the fill of one of those, and how likely it is the likeliest.
  const shapesAt = (i: number) => {
    const shapes = drawnAs(build[i] as RecordedElement, "shape");
    const asked = shapes.length > 0 ? askedAt(i, "shape") : undefined;
    if (!asked) {
      return [];
    }
    const { beside, mine } = asked;
    const layers = [...mine].map(({ at }) => design[at] as RecordedElement);
    return shapes.map((shape) => ({
      far: Math.min(...layers.map((layer) => unlikeness(shape, layer))),
      i,
      like: likeliest(new Set([shape]), mine, beside)?.like ?? 0,
      shape,
    }));
  };

  // What is in an element is read before it: its own pictures stand beside those too.
  const inwards = [...build.keys()].reverse();
  for (const i of inwards) {
    const icons = drawnAs(build[i] as RecordedElement, "picture");
    if (icons.length > 0) {
      readAt(i, "picture", icons);
    }
  }
  // The shapes stand beside the icons. The likest is read first, as a line under a word is not the dot
  // that the word before it draws; of those that are as like, the one in the likeliest place, as a word
  // whose dot is not beside it in the design is not before one whose dot is.
  const shapes = inwards
    .flatMap(shapesAt)
    .sort((a, b) => a.far - b.far || b.like - a.like);
  for (const { i, shape } of shapes) {
    readAt(i, "shape", [shape]);
  }
  return read;
};

/**
 * The build with the pictures and the shapes its styles draw read as elements, where each may be one
 * of the design's that nothing else in the build stands for. Undefined where there is none.
 */
export const withStyledPictures = (
  design: readonly RecordedElement[],
  build: readonly RecordedElement[],
  found: Pairs
): readonly ReadElement[] | undefined => {
  if (!build.some((e) => e.styled)) {
    return;
  }
  const kinds = kindsOf(design);
  const pairs = asBoxes(design, kinds, build, found);
  const lost = lostIn(design, kinds, pairs);
  const pictures =
    lost.length > 0
      ? readIn(design, build, pairs, lost)
      : new Map<number, Read[]>();
  if (pictures.size === 0) {
    return;
  }
  // Each goes in the list where an element of its own would be: first or last in the one that draws
  // it, or right after a field, which holds none.
  const read: ReadElement[] = [];
  const places = new Map<number, number>([[-1, -1]]);
  const open: { readonly end: () => void; readonly i: number }[] = [];
  const closeTo = (parent: number) => {
    while (open.length > 0 && open.at(-1)?.i !== parent) {
      open.pop()?.end();
    }
  };
  for (const [i, e] of build.entries()) {
    closeTo(e.parent);
    const at = read.length;
    places.set(i, at);
    const parent = places.get(e.parent) ?? -1;
    const mine = pictures.get(i);
    read.push({ ...(mine ? bareOf(e, mine) : e), parent });
    if (!mine) {
      open.push({ end: () => undefined, i });
      continue;
    }
    const holder = isField(e) ? parent : at;
    const put = (isFirst: boolean) => {
      for (const { by, element } of mine) {
        if ((by === "before") === isFirst) {
          read.push({ ...element, parent: holder });
        }
      }
    };
    put(true);
    open.push({ end: () => put(false), i });
  }
  closeTo(-1);
  return read;
};
