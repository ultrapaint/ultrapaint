/**
 * The pictures a build's elements draw in their own styles (ADR 0017): an icon after a button's
 * word, a chevron that is a select's background. Each is recorded on the element that draws it
 * (`styled`). Here, one that may be an icon the build seems to lack is read as an element of its
 * own, so that it is paired and compared as any other icon is. Pure.
 */

import type { RecordedElement, StyledPicture } from "./record.ts";

type Box = Pick<RecordedElement, "height" | "width" | "x" | "y">;

/** Which element of the build stands for one of the design, by their places in their records. */
type Pairs = ReadonlyMap<number, number>;

const PICTURES = new Set(["canvas", "img", "svg", "video"]);

/** Whether it is an icon or an image, which shows no words. */
const isPicture = (e: RecordedElement) =>
  e.text === "" &&
  (e.cutOut === true || e.picture === true || PICTURES.has(e.tag));

const FIELDS = new Set(["input", "select", "textarea"]);

/** Whether it says something itself: its words, or those a person writes in it. */
const isWorded = (e: RecordedElement) => e.text !== "" || FIELDS.has(e.tag);

const midOf = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Whether the element at `at` is `holder`, or in it. */
const isIn = (
  records: readonly RecordedElement[],
  at: number,
  holder: number
) => {
  let i = at;
  while (i > holder) {
    i = records[i]?.parent ?? -1;
  }
  return i === holder;
};

/** An icon of the design that the build seems to lack, and the element that stands for its box. */
interface Lost {
  readonly at: number;
  readonly holder: number;
}

/** What the design shows that no element of the build stands for, of its pictures. */
const lostIn = (design: readonly RecordedElement[], pairs: Pairs): Lost[] =>
  [...design.entries()].flatMap(([at, e]) => {
    if (pairs.has(at) || !isPicture(e)) {
      return [];
    }
    let holder = e.parent;
    while (holder >= 0 && !pairs.has(holder)) {
      holder = design[holder]?.parent ?? -1;
    }
    return holder < 0 ? [] : [{ at, holder }];
  });

/**
 * The words of the design beside its picture `at`: the nearest in the box they are both in. The
 * other side's are those of the element that draws the picture, or the nearest in it.
 */
const wordsBeside = (
  records: readonly RecordedElement[],
  holder: number,
  to: Box | "first" | "last"
): Box | undefined => {
  const texts: Box[] = [];
  for (let i = holder; i < records.length; i += 1) {
    const e = records[i] as RecordedElement;
    if (i > holder && !isIn(records, i, holder)) {
      break;
    }
    if (isWorded(e)) {
      texts.push(e.words ?? e);
    }
  }
  if (to === "first" || to === "last") {
    return texts.at(to === "first" ? 0 : -1);
  }
  const from = midOf(to);
  const farOff = (b: Box) =>
    Math.abs(midOf(b).x - from.x) + Math.abs(midOf(b).y - from.y);
  return texts.toSorted((a, b) => farOff(a) - farOff(b))[0];
};

/** The side of `words` a picture is on. */
const sideOf = (b: Box, words: Box): NonNullable<StyledPicture["side"]> => {
  if (b.x >= words.x + words.width - 1) {
    return "right";
  }
  if (b.x + b.width <= words.x + 1) {
    return "left";
  }
  return midOf(b).y < midOf(words).y ? "top" : "bottom";
};

const OPPOSITE = {
  bottom: "top",
  left: "right",
  right: "left",
  top: "bottom",
} as const;

/**
 * The box of a `picture` beside `words`, where the page does not tell all of it: there it is as
 * the design's `icon` is beside its own words, on the side the picture is on, so nothing is said of
 * what was not measured.
 */
const boxOf = (
  picture: StyledPicture,
  words: Box,
  icon: Box,
  iconWords: Box
): Box => {
  const { height = icon.height, width = icon.width } = picture;
  const drawn = sideOf(icon, iconWords);
  const side = picture.side ?? drawn;
  const isAcross = side === "left" || side === "right";
  const isTold = side === drawn || side === OPPOSITE[drawn];
  const gaps = {
    bottom: icon.y - iconWords.y - iconWords.height,
    left: iconWords.x - icon.x - icon.width,
    right: icon.x - iconWords.x - iconWords.width,
    top: iconWords.y - icon.y - icon.height,
  };
  const gap = isTold ? gaps[drawn] : 0;
  const off = isTold
    ? {
        x: midOf(icon).x - midOf(iconWords).x,
        y: midOf(icon).y - midOf(iconWords).y,
      }
    : { x: 0, y: 0 };
  const along = {
    bottom: words.y + words.height + gap,
    left: words.x - gap - width,
    right: words.x + words.width + gap,
    top: words.y - gap - height,
  }[side];
  const mid = midOf(words);
  return {
    height,
    width,
    x: picture.x ?? (isAcross ? along : mid.x + off.x - width / 2),
    y: picture.y ?? (isAcross ? mid.y + off.y - height / 2 : along),
  };
};

/** The element a `picture` would be, had the build drawn it in one of its own in or beside `host`. */
const elementOf = (
  picture: StyledPicture,
  host: RecordedElement,
  box: Box
): Omit<RecordedElement, "parent"> => {
  const { border, corners, cutOut, fill, glyph, opacity, radius } = picture;
  const isSized = picture.width !== undefined && !picture.unsized;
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

/** An element without the pictures its styles draw, which are read as elements of their own. */
const bareOf = ({
  styled = [],
  unread,
  ...e
}: RecordedElement): RecordedElement => {
  const left = unread?.filter((place) => place.by === undefined) ?? [];
  const { glyph: _, picture: __, ...plain } = e;
  return {
    ...(styled.some(({ by }) => by === "background") ? plain : e),
    ...(left.length > 0 ? { unread: left } : {}),
  };
};

/** Which of the `lost` each element of the build that draws a picture may be drawing. */
const drawersOf = (
  design: readonly RecordedElement[],
  build: readonly RecordedElement[],
  pairs: Pairs,
  lost: readonly Lost[]
) => {
  const standsFor = new Map([...pairs].map(([d, b]) => [b, d]));
  const mayDraw = new Map<number, Lost[]>();
  for (const [i, e] of build.entries()) {
    let at = e.styled ? i : -1;
    while (at >= 0 && !standsFor.has(at)) {
      at = build[at]?.parent ?? -1;
    }
    const d = standsFor.get(at) ?? -1;
    const drawn = design[d];
    if (!drawn) {
      continue;
    }
    const mine = lost.filter(
      ({ at: icon, holder }) =>
        (holder === d && drawn.parent !== -1) ||
        (isWorded(drawn) && drawn.parent === design[icon]?.parent)
    );
    if (mine.length > 0) {
      mayDraw.set(i, mine);
    }
  }
  return mayDraw;
};

/**
 * The build with the pictures its styles draw read as elements, where one may be a picture of the
 * design's that no other of the build stands for: in the element that stands for the box that holds
 * it, or in that of the words beside it. Undefined where there is none.
 */
export const withStyledPictures = (
  design: readonly RecordedElement[],
  build: readonly RecordedElement[],
  pairs: Pairs
): readonly RecordedElement[] | undefined => {
  if (!build.some((e) => e.styled)) {
    return;
  }
  const lost = lostIn(design, pairs);
  if (lost.length === 0) {
    return;
  }
  const mayDraw = drawersOf(design, build, pairs, lost);
  if (mayDraw.size === 0) {
    return;
  }
  const picturesOf = (i: number, mine: readonly Lost[]) => {
    const host = build[i] as RecordedElement;
    const left = [...mine];
    return (host.styled ?? []).flatMap((picture) => {
      const words =
        wordsBeside(build, i, picture.by === "before" ? "first" : "last") ??
        host;
      const sided = left.findIndex((one) => {
        const drawn = design[one.at] as RecordedElement;
        const beside = wordsBeside(design, drawn.parent, drawn);
        return beside && sideOf(drawn, beside) === picture.side;
      });
      const [{ at }] = (
        left.length > 0 ? left.splice(Math.max(sided, 0), 1) : mine
      ) as [Lost];
      const icon = design[at] as RecordedElement;
      const box = boxOf(
        picture,
        words,
        icon,
        wordsBeside(design, icon.parent, icon) ?? icon
      );
      return { by: picture.by, element: elementOf(picture, host, box) };
    });
  };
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
    const mine = mayDraw.get(i);
    read.push({ ...(mine ? bareOf(e) : e), parent });
    if (!mine) {
      open.push({ end: () => undefined, i });
      continue;
    }
    const holder = FIELDS.has(e.tag) ? parent : at;
    const pictures = picturesOf(i, mine);
    const put = (isFirst: boolean) => {
      for (const { by, element } of pictures) {
        if ((by === "before") === isFirst) {
          read.push({ ...element, parent: holder });
        }
      }
    };
    put(true);
    open.push({ end: () => put(false), i });
  }
  closeTo(-1);
  while (open.length > 0) {
    open.pop()?.end();
  }
  return read;
};
