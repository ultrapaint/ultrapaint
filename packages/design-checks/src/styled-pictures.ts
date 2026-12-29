/**
 * The pictures a build's elements draw in their own styles (ADR 0017): an icon after a button's
 * word, a chevron that is a select's background, the tick in a checkbox. Each is recorded on the
 * element that draws it (`styled`). Here, one that may be an icon the build seems to lack is read as
 * an element of its own, so that it is paired and compared as any other icon is. Pure.
 */

import { isPicture, isSamePicture } from "./glyph.ts";
import type { RecordedElement, StyledPicture } from "./record.ts";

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

/** An icon of the design that the build seems to lack. */
interface Lost {
  readonly at: number;
  /** The nearest box of the design around it that something in the build stands for. */
  readonly holder: number;
}

const lostIn = (design: readonly RecordedElement[], pairs: Pairs): Lost[] =>
  [...design.entries()].flatMap(([at, e]) => {
    if (pairs.has(at) || !showsPicture(e)) {
      return [];
    }
    const holder = pairedAround(design, at, (box) => pairs.has(box));
    return holder < 0 ? [] : [{ at, holder }];
  });

/** How much room the only picture an element's styles draw leaves in it: undefined where not told. */
const roomIn = ({ height, styled = [], width }: RecordedElement) => {
  const [picture, ...others] = styled;
  return picture?.height === undefined ||
    picture.width === undefined ||
    others.length > 0
    ? undefined
    : [height - picture.height, width - picture.width];
};

/** Whether the only picture an element's styles draw leaves room beside it in the element. */
const isInItsBox = (e: RecordedElement) => Math.max(...(roomIn(e) ?? [0])) >= 1;

const isAsLarge = (a: Box, b: Box) =>
  Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;

/**
 * Whether the picture an element's styles draw fills one side of it, as the file's shape has it, in
 * an element as wide for its height as the design's `icon` is: made for the icon, it is no box.
 */
const isFilledAs = (e: RecordedElement, icon: Box) =>
  !!e.styled?.[0]?.fitted &&
  Math.min(...(roomIn(e) ?? [1])) < 1 &&
  Math.abs(e.width - (icon.width * e.height) / icon.height) < 1;

/**
 * What of the build that stands for nothing may stand for each of the boxes in `free`: one in what
 * stands for the same box around them, first of all one that draws the same icon.
 */
const foundFor = (
  free: ReadonlyMap<number, Map<number, RecordedElement>>,
  build: readonly RecordedElement[],
  built: ReadonlySet<number>
) => {
  const found = new Map<number, number>();
  for (const [b, e] of build.entries()) {
    if (built.has(b) || e.text !== "" || !isInItsBox(e)) {
      continue;
    }
    const holder = pairedAround(build, b, (at) => built.has(at));
    const boxes = free.get(holder);
    const inIt = [...(boxes ?? [])].filter(([, icon]) => !isFilledAs(e, icon));
    const [box] =
      inIt.find(([, icon]) =>
        isSamePicture(e.styled?.[0]?.glyph, icon.glyph)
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
 * What stands for what, but that an element of the build which draws a picture smaller than itself in
 * its own styles, and shows no words, stands for a box right around an icon where nothing else does:
 * a button of no look of its own is read as the icon in it, or as nothing. One as large as the icon
 * it is read as, or that the picture fills as the icon's drawing fills it, is that icon.
 */
const asBoxes = (
  design: readonly RecordedElement[],
  build: readonly RecordedElement[],
  pairs: Pairs
): Pairs => {
  const boxes = new Map(pairs);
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
    const icon = design[d] as RecordedElement;
    const e = build[b] as RecordedElement;
    if (
      showsPicture(icon) &&
      isFree(icon.parent) &&
      isInItsBox(e) &&
      !(isAsLarge(icon, e) || isFilledAs(e, icon))
    ) {
      boxes.delete(d);
      boxes.set(icon.parent, b);
    }
  }
  // The boxes that nothing stands for, by what stands for the nearest around each.
  const free = new Map<number, Map<number, RecordedElement>>();
  for (const [d, icon] of design.entries()) {
    if (!pairs.has(d) && showsPicture(icon) && isFree(icon.parent)) {
      const holder = pairedAround(design, icon.parent, (at) => pairs.has(at));
      const by = pairs.get(holder) ?? -1;
      free.set(by, (free.get(by) ?? new Map()).set(icon.parent, icon));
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
 * around them, `holder`, on each side. One that is alone in its box is where in that the icon is.
 */
const boxOf = (
  picture: StyledPicture,
  icon: Box,
  { drawn, drawnAll, hasField, isAlone, shown }: Beside,
  holder: { readonly build: Box; readonly design: Box }
): Box => {
  const { height = icon.height, width = icon.width } = picture;
  if (isAlone) {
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
  box: Box
): Omit<RecordedElement, "parent"> => {
  const { border, corners, cutOut, fill, glyph, opacity, radius } = picture;
  const { height, unsized, width } = picture;
  const isSized = height !== undefined && width !== undefined && !unsized;
  const faded = (host.opacity ?? 1) * (opacity ?? 1);
  return {
    ...(border === undefined ? {} : { border }),
    ...(corners ? { corners } : {}),
    color: host.color,
    ...(cutOut ? { cutOut } : { picture: true as const }),
    depth: host.depth + 1,
    ...(fill === undefined ? {} : { fill }),
    flow: "block",
    fontFamily: host.fontFamily,
    fontSize: host.fontSize,
    fontWeight: host.fontWeight,
    ...(glyph ? { glyph } : {}),
    ...(faded < 1 ? { opacity: faded } : {}),
    radius,
    tag: "i",
    text: "",
    ...(isSized ? {} : { unsized: true as const }),
    ...box,
  };
};

/** A picture that styles draw and the lost icon it may be, and how much is for that. */
interface Match {
  readonly like: number;
  readonly one: Lost;
  readonly picture: StyledPicture;
}

/** A picture that styles draw, read as an element, what draws it, and the icon it stands for. */
interface Read {
  readonly by: StyledPicture["by"];
  readonly element: Omit<RecordedElement, "parent">;
  readonly icon: RecordedElement;
}

/**
 * An element without the pictures its styles draw that are `read` as elements of their own. One that
 * shows nothing else was recorded as a picture for them.
 */
const bareOf = (
  { styled: _, unread, ...e }: RecordedElement,
  read: readonly Read[]
): RecordedElement => {
  const isRead = (by: StyledPicture["by"] | undefined) =>
    read.some((one) => one.by === by);
  const left = unread?.filter(({ by }) => !isRead(by)) ?? [];
  const isItself =
    isRead("background") ||
    read.some(
      ({ element }) =>
        element.glyph === e.glyph || isSamePicture(element.glyph, e.glyph)
    );
  const { glyph: __, picture: ___, ...plain } = e;
  return {
    ...(isItself ? plain : e),
    ...(left.length > 0 ? { unread: left } : {}),
  };
};

/**
 * The pictures of the build's styles that each stand for one of the design's that is `lost`, by the
 * element that draws them: the one that stands for the box around the icon or for the words beside
 * it, one in that which stands for nothing, or one with nothing but that in it, as the box around a
 * select that draws its chevron.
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
  // in a place of its own behind an element is none of what that shows: it is what is read here.
  const shownBy = (e: RecordedElement, isDrawing = false): Box[] => {
    if (showsWords(e)) {
      return [e.words ?? e];
    }
    const isOn = isDrawing || e.styled?.some(({ by }) => by === "background");
    return showsPicture(e) && !isOn ? [e] : [];
  };

  // Which of the lost an element that stands for one of `of` may draw.
  const mineOf = (of: readonly number[]) => {
    const mine = of.flatMap((d) => {
      const e = design[d] as RecordedElement;
      const inIt = [...(lostAt.get(d) ?? [])].filter(
        ({ holder }) => holder === d
      );
      return [
        // What the page draws in its own styles is what the icons are on.
        ...(e.parent === -1 ? [] : inIt),
        ...(showsWords(e) ? (lostAt.get(e.parent) ?? []) : []),
      ];
    });
    return new Set(mine.filter((one) => !taken.has(one)));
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
  const besideIn = (i: number, of: readonly number[]): Beside => {
    const inIt = build.slice(i, endsOfBuild[i]);
    const shown = inIt.map((e, k) => ({
      boxes: shownBy(e, k === 0),
      found: read.get(i + k) ?? [],
      of: standsFor.get(i + k) ?? [],
    }));
    const paired = shown.flatMap(({ boxes, found, of: standing }) => [
      ...found.map(({ icon }) => icon),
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

  // How likely a picture is a lost icon: its drawing says most, then its side, then how near it is.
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
      farFrom(icon, beside.drawnAll)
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

  // The pictures of the element at `i` that are each one of `mine`.
  const foundIn = (i: number, mine: Set<Lost>, beside: Beside): Read[] => {
    const host = build[i] as RecordedElement;
    const pictures = new Set(host.styled);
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
      // One that is behind what its element shows is what that is on, as a photo is.
      const isBehind =
        !beside.isAlone &&
        picture.by === "background" &&
        sideOf(box, beside.shown) === undefined &&
        isOverMiddle(box, beside.shown);
      if (!isBehind) {
        found.push({
          by: picture.by,
          element: elementOf(picture, host, box),
          icon,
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

  // What is in an element is read before it: its own pictures stand beside those too.
  for (let i = build.length - 1; i >= 0; i -= 1) {
    if (!build[i]?.styled) {
      continue;
    }
    const of = standsFor.get(hostOf(i)) ?? [];
    const mine = mineOf(of);
    const beside = mine.size > 0 ? besideIn(i, of) : undefined;
    const found =
      beside && (!beside.isAlone || isBoxAround(of, mine))
        ? foundIn(i, mine, beside)
        : [];
    if (found.length > 0) {
      read.set(i, found);
    }
  }
  return read;
};

/**
 * The build with the pictures its styles draw read as elements, where each may be a picture of the
 * design's that nothing else in the build stands for. Undefined where there is none.
 */
export const withStyledPictures = (
  design: readonly RecordedElement[],
  build: readonly RecordedElement[],
  found: Pairs
): readonly RecordedElement[] | undefined => {
  if (!build.some((e) => e.styled)) {
    return;
  }
  const pairs = asBoxes(design, build, found);
  const lost = lostIn(design, pairs);
  const pictures =
    lost.length > 0
      ? readIn(design, build, pairs, lost)
      : new Map<number, Read[]>();
  if (pictures.size === 0) {
    return;
  }
  // Each goes in the list where an element of its own would be: first or last in the one that draws
  // it, or right after a field, which holds none.
  const read: RecordedElement[] = [];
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
