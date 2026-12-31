/**
 * The lines a page draws along the edge of a box (ADR 0017), whatever draws them: the box's own
 * border, that of a box around it, in it or next to it, a thin filled box, a shadow, or what is
 * read nowhere. A side of a border is lost only where none of them draws it.
 */

import {
  type Bounds,
  boundsOf,
  linesAround,
  SIDE_NAMES,
  SIDES_AROUND,
  type SideAround,
} from "./cells.ts";
import {
  fadedTo,
  isOpaque,
  isSameLine,
  lineColourOf,
  lineWidthOf,
  sameColour,
} from "./colours.ts";
import { outwards, sideOf } from "./lattice.ts";
import type { RecordedElement } from "./record.ts";

/** How far from the edge of a box a line may lie and be seen at it, in px. */
const NEAR = 1.5;
/** The width up to which a box is a line, in px. */
const THIN = 4;
/** How much of an edge a line along it may leave at each of its ends, in px. */
const AT_END = 4;
/** The space between two lines that are seen as one, in px. */
const SEAM = 1.1;
/** How far off a line's edges a record may have them, as it rounds what falls on a fraction, in px. */
const ROUNDING = 0.25;
/** How far a line may stand out of a box that is over it and be hidden by it, in px. */
const COVERED = 0.05;

/** A line across the page or down it. */
interface Line {
  /** Its colour, as faded as it is drawn; absent where that is read nowhere. */
  readonly colour?: string;
  /** From where to where it is, across its width. */
  readonly from: number;
  /** Whether it is of a cell or a row of a table, which has the line it shares with the next one too. */
  readonly isOfCell?: true;
  /** How many boxes the layout keeps no room for it is in, itself one: those are over the others. */
  readonly lifts: number;
  /**
   * What only may draw a line there: a shadow or an outline, which does not say how wide it is nor on
   * which sides, or a place where something is drawn that says no more than where it is.
   */
  readonly may?: "place" | "shadow";
  /** The box whose border it is, where it is one. */
  readonly of?: Bounds;
  /** Where in the page's order it is drawn: one that comes later is over the ones before it. */
  readonly order: number;
  /** From where to where it runs. */
  readonly start: number;
  readonly stop: number;
  readonly to: number;
}

const isDown = (at: SideAround) => at % 2 === 1;

/** What of a table draws the one line between two of its own, where its borders are collapsed. */
const OF_TABLE = new Set(["tbody", "td", "tfoot", "th", "thead", "tr"]);

/** From where to where the side `at` of a box runs. */
const runOf = (n: Bounds, at: SideAround): readonly [number, number] =>
  isDown(at) ? [n.top, n.bottom] : [n.left, n.right];

/** The line along the side `at` of a box, `width` px wide inside its edge, or outside it below 0. */
const alongSide = (
  n: Bounds,
  at: SideAround,
  width: number
): Pick<Line, "from" | "start" | "stop" | "to"> => {
  const edge = sideOf(n, at);
  const other = edge - outwards(at) * width;
  const [start, stop] = runOf(n, at);
  return {
    from: Math.min(edge, other),
    start,
    stop,
    to: Math.max(edge, other),
  };
};

type Unread = NonNullable<RecordedElement["unread"]>[number];

/** The last of `records` that is in each of them, or itself where it holds none. */
const endsOf = (records: readonly RecordedElement[]) => {
  const ends = records.map((_, k) => k);
  for (let k = records.length - 1; k > 0; k -= 1) {
    const { parent } = records[k] as RecordedElement;
    if (parent >= 0) {
      ends[parent] = Math.max(ends[parent] ?? 0, ends[k] ?? k);
    }
  }
  return ends;
};

/** What a page draws that may be seen as a line, those across it and those down it. */
const linesOf = (
  records: readonly RecordedElement[],
  lifts: readonly number[]
) => {
  const across: Line[] = [];
  const down: Line[] = [];
  const ends = endsOf(records);
  /** Where what is added is drawn, over what, and how faded the box is that draws it. */
  let drawn: Pick<Line, "lifts" | "order"> & { readonly opacity?: number } = {
    lifts: 0,
    order: 0,
  };
  const add = (at: SideAround, line: Omit<Line, "lifts" | "order">) => {
    const { lifts: over, opacity, order } = drawn;
    const colour = fadedTo(line.colour, opacity);
    (isDown(at) ? down : across).push({
      ...line,
      ...(colour !== undefined && { colour }),
      lifts: over,
      order,
    });
  };
  /** A box of one colour, or of one not read, is a line where it is thin. */
  const addThin = (n: Bounds, colour: string | undefined) => {
    const [width, height] = [n.right - n.left, n.bottom - n.top];
    if (Math.min(width, height) <= THIN) {
      const at = width < height ? 1 : 0;
      const line = alongSide(n, at, at === 1 ? width : height);
      add(at, { ...line, ...(colour !== undefined && { colour }) });
    }
  };
  /** The border of a box, and the shadows and outlines around it. */
  const addBorder = (n: RecordedElement) => {
    const box = boundsOf(n);
    const lines = linesAround(n);
    const isOfCell = OF_TABLE.has(n.tag);
    for (const at of SIDES_AROUND) {
      const own = lines[at] ?? "";
      if (own) {
        const line = alongSide(box, at, lineWidthOf(own));
        const colour = lineColourOf(own) ?? "";
        add(at, { ...line, colour, of: box, ...(isOfCell && { isOfCell }) });
      }
      for (const colour of n.edged ?? []) {
        add(at, { ...alongSide(box, at, 0), colour, may: "shadow" });
      }
    }
  };
  /** What a box draws that is read by its place, and by its colour where that is all it has. */
  const addUnread = (n: RecordedElement, place: Unread) => {
    const around = boundsOf(place);
    const shape = n.styled?.find(({ by }) => by === place.by);
    const isPlain = !(shape?.border || shape?.edged || shape?.ring);
    const fill = place.fill ?? (isPlain ? shape?.fill : undefined);
    const colour = fadedTo(fill, shape?.opacity);
    if (Math.min(place.width, place.height) <= THIN) {
      addThin(around, colour);
      return;
    }
    for (const at of SIDES_AROUND) {
      const line = alongSide(around, at, 0);
      add(at, { ...line, ...(colour && { colour }), may: "place" });
    }
  };
  for (const [k, n] of records.entries()) {
    if (n.clipped) {
      continue;
    }
    const { opacity } = n;
    drawn = { lifts: lifts[k] ?? 0, opacity, order: k };
    addBorder(n);
    if (n.fill !== undefined && !n.cutOut) {
      addThin(boundsOf(n), n.fill === "gradient" ? undefined : n.fill);
    }
    // What styles draw in an element is over its border, and, but for what they draw before it, over
    // all that it holds. They mostly keep no room for it, which is not recorded: it is taken to have
    // none.
    const over = { lifts: (lifts[k] ?? 0) + 1, opacity };
    for (const place of n.unread ?? []) {
      const last = place.by === "before" ? k : (ends[k] ?? k);
      drawn = { ...over, order: last + 0.5 };
      addUnread(n, place);
    }
  }
  const byPlace = (a: Line, b: Line) => a.from - b.from;
  return { across: across.sort(byPlace), down: down.sort(byPlace) };
};

/** What hides the lines under it: the part of a box of one colour that is seen, inside its border. */
interface Cover extends Bounds {
  readonly lifts: number;
  readonly order: number;
}

/** How many boxes the layout keeps no room for each of `records` is in, itself one. */
const liftsOf = (records: readonly RecordedElement[]) => {
  const lifts: number[] = [];
  for (const { parent, placed } of records) {
    lifts.push((lifts[parent] ?? 0) + (placed ? 1 : 0));
  }
  return lifts;
};

/**
 * The boxes that hide what is drawn under them. Which boxes cut what they hold is not recorded, so
 * each hides no more than what is in all the boxes around it. One of a table is not said to hide a
 * line: collapsed borders are over the cells.
 */
const coversOf = (
  records: readonly RecordedElement[],
  lifts: readonly number[]
): readonly Cover[] => {
  const covers: Cover[] = [];
  const shown: Bounds[] = [];
  for (const [order, n] of records.entries()) {
    const [top, right, bottom, left] = linesAround(n).map(lineWidthOf);
    const box = boundsOf(n);
    const around = shown[n.parent] ?? box;
    const within = (inside: Bounds): Bounds => ({
      bottom: Math.min(inside.bottom, around.bottom),
      left: Math.max(inside.left, around.left),
      right: Math.min(inside.right, around.right),
      top: Math.max(inside.top, around.top),
    });
    shown.push(within(box));
    const isSolid = isOpaque(n.fill) && (n.opacity ?? 1) >= 1;
    if (isSolid && !(n.cutOut || n.clipped || OF_TABLE.has(n.tag))) {
      const inside = within({
        bottom: box.bottom - (bottom ?? 0),
        left: box.left + (left ?? 0),
        right: box.right - (right ?? 0),
        top: box.top + (top ?? 0),
      });
      covers.push({ ...inside, lifts: lifts[order] ?? 0, order });
    }
  }
  return covers;
};

/** What is seen of a line, down the page or across it, that `covers` are drawn over. */
const seenOf = (
  line: Line,
  isLineDown: boolean,
  covers: readonly Cover[]
): readonly Line[] => {
  let seen: readonly Line[] = [line];
  for (let k = covers.length - 1; k >= 0 && seen.length > 0; k -= 1) {
    const cover = covers[k] as Cover;
    if (cover.order <= line.order) {
      break;
    }
    const [from, to, start, stop] = isLineDown
      ? [cover.left, cover.right, cover.top, cover.bottom]
      : [cover.top, cover.bottom, cover.left, cover.right];
    if (
      cover.lifts >= line.lifts &&
      from <= line.from + COVERED &&
      to >= line.to - COVERED &&
      start < line.stop &&
      stop > line.start
    ) {
      seen = seen.flatMap((part) =>
        [
          { ...part, stop: Math.min(part.stop, start) },
          { ...part, start: Math.max(part.start, stop) },
        ].filter((left) => left.stop > left.start)
      );
    }
  }
  return seen;
};

/** Whether `lines` run all along what is from `start` to `stop`, but for its ends. */
const isRun = (lines: readonly Line[], [start, stop]: readonly number[]) => {
  const room = Math.min(AT_END, ((stop ?? 0) - (start ?? 0)) / 4);
  let at = (start ?? 0) + room;
  for (const line of [...lines].sort((a, b) => a.start - b.start)) {
    if (line.start > at + SEAM) {
      return false;
    }
    at = Math.max(at, line.stop);
  }
  return at >= (stop ?? 0) - room;
};

/** How wide `lines` are together all along `run`: those that lie one over another count once. */
const widthIn = (lines: readonly Line[], run: readonly number[]) => {
  const places = [...new Set(lines.flatMap(({ from, to }) => [from, to]))];
  places.sort((a, b) => a - b);
  return places.slice(1).reduce((width, to, k) => {
    const from = places[k] as number;
    const there = lines.filter((o) => o.from <= from && o.to >= to);
    return isRun(there, run) ? width + to - from : width;
  }, 0);
};

/** What is drawn along the edges of the boxes of a page. */
export interface Edges {
  /**
   * Whether a line in `colour` is where a line `width` px wide inside the edge of `n` is on the side
   * `at`, all of it, whatever draws it: one of the two is over the other. With `after`, it is the
   * one in `colour`, which is drawn after the element at that place of the records.
   */
  readonly isAcross: (
    n: Bounds,
    at: SideAround,
    line: {
      readonly after?: number;
      readonly colour: string;
      readonly width: number;
    }
  ) => boolean;
  /**
   * Whether something is all along the side `at` of `n` that may draw a line in `colour` there, and
   * does not say that it does: how wide it is, on which sides or in what colour. Shadows and outlines
   * count where `withShadows`, and what is as large as a box and says no colour, as a gradient or a
   * veil over it, where `withPlaces`.
   */
  readonly mayBeAt: (
    n: Bounds,
    at: SideAround,
    colour: string,
    counted: { readonly withPlaces: boolean; readonly withShadows: boolean }
  ) => boolean;
  /**
   * How wide a line in `colour` is seen all along the side `at` of `n`, whatever draws it: inside its
   * edge and beyond it together, without what a box drawn later hides, or the wider of the two where a
   * cell or a row of a table draws one, for those whose borders are collapsed each have the one line
   * between them.
   */
  readonly widthAt: (n: Bounds, at: SideAround, colour: string) => number;
}

/** The first of `lines`, by where they are, that is at `place` or after it. */
const firstFrom = (lines: readonly Line[], place: number) => {
  let [low, high] = [0, lines.length];
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if ((lines[middle] as Line).from < place) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
};

export const edgesOf = (records: readonly RecordedElement[]): Edges => {
  const lifts = liftsOf(records);
  const { across, down } = linesOf(records, lifts);
  const covers = coversOf(records, lifts);
  const seen = new Map<Line, readonly Line[]>();
  /** What is seen of `line`, which is of the side `at` of a box: one of a table is never hidden. */
  const partsOf = (line: Line, at: SideAround) => {
    const parts =
      seen.get(line) ??
      (line.isOfCell ? [line] : seenOf(line, isDown(at), covers));
    seen.set(line, parts);
    return parts;
  };
  const widest = Math.max(
    0,
    ...[...across, ...down].map(({ from, to }) => to - from)
  );
  /** The lines in `colour` that are near the side `at` of `n`, and those that do not say theirs. */
  const nearTo = (n: Bounds, at: SideAround, colour: string) => {
    const lines = isDown(at) ? down : across;
    const edge = sideOf(n, at);
    const [start, stop] = runOf(n, at);
    const [low, high] = [edge - NEAR, edge + NEAR];
    const near: Line[] = [];
    for (let k = firstFrom(lines, low - widest); k < lines.length; k += 1) {
      const line = lines[k] as Line;
      if (line.from > high) {
        break;
      }
      if (
        line.to >= low &&
        line.start < stop &&
        line.stop > start &&
        (line.colour === undefined || sameColour(line.colour, colour))
      ) {
        near.push(line);
      }
    }
    return near;
  };
  const isSaid = ({ colour, may }: Line) => !may && colour !== undefined;
  return {
    isAcross: (n, at, { after = -1, colour, width }) => {
      const { from, to } = alongSide(n, at, width);
      return isRun(
        nearTo(n, at, colour)
          .filter(
            (line) =>
              !line.may &&
              line.order > after &&
              line.from <= from + ROUNDING &&
              line.to >= to - ROUNDING
          )
          .flatMap((line) => partsOf(line, at)),
        runOf(n, at)
      );
    },
    mayBeAt: (n, at, colour, { withPlaces, withShadows }) =>
      isRun(
        nearTo(n, at, colour).filter((line) => {
          if (line.may === "shadow") {
            return withShadows;
          }
          return line.may ? withPlaces || line.colour : !line.colour;
        }),
        runOf(n, at)
      ),
    widthAt: (n, at, colour) => {
      const edge = sideOf(n, at);
      const run = runOf(n, at);
      const near = nearTo(n, at, colour)
        .filter(isSaid)
        .flatMap((line) => partsOf(line, at));
      if (!near.some(({ isOfCell }) => isOfCell)) {
        return widthIn(near, run);
      }
      const isBeyond = ({ from, to }: Line) =>
        outwards(at) * ((from + to) / 2 - edge) > 0;
      const isAround = ({ of }: Line) =>
        of !== undefined &&
        of.left <= n.left &&
        of.top <= n.top &&
        of.right >= n.right &&
        of.bottom >= n.bottom;
      return Math.max(
        widthIn(near.filter(isBeyond), run),
        widthIn(
          near.filter((line) => !isBeyond(line) || isAround(line)),
          run
        )
      );
    },
  };
};

/** Two borders, the design's and the build's, as a line tells them. */
interface ToldBorders {
  readonly build: string;
  readonly design: string;
}

/** The sides `apart` of a border that have one line, by that line. */
const groupsOf = (
  lines: readonly string[],
  apart: readonly SideAround[]
): readonly { readonly line: string; readonly names: string }[] => {
  const groups: { line: string; sides: SideAround[] }[] = [];
  for (const at of apart) {
    const line = lines[at] ?? "";
    const alike = groups.find((group) => isSameLine(group.line, line));
    if (alike) {
      alike.sides.push(at);
    } else {
      groups.push({ line, sides: [at] });
    }
  }
  return groups.map(({ line, sides }) => ({
    line: line || "none",
    names: sides.map((at) => SIDE_NAMES[at]).join(", "),
  }));
};

/** The widest of `lines` as a line tells it, or `none`. */
const toldWidest = (lines: readonly string[]) =>
  lines.reduce((a, b) => (lineWidthOf(b) > lineWidthOf(a) ? b : a), "") ||
  "none";

/**
 * Whether two borders that differ on the sides `apart` are told of as they are, without their sides:
 * one goes around a whole box, or is apart wherever it has a line, and the other is nowhere; or each
 * is one line on the same sides, and that line is another, whoever draws a side of it.
 */
const isWhole = (
  borders: readonly [readonly string[], readonly string[]],
  apart: readonly SideAround[]
) => {
  const [mine, theirs] = borders;
  if (borders.some((lines) => !lines.some(Boolean))) {
    return borders.some(
      (lines) =>
        lines.every(Boolean) ||
        SIDES_AROUND.every((at) => !lines[at] === !apart.includes(at))
    );
  }
  const lined = SIDES_AROUND.filter((at) => mine[at]);
  return (
    SIDES_AROUND.every((at) => !mine[at] === !theirs[at]) &&
    lined.every((at) => !isSameLine(mine[at] ?? "", theirs[at] ?? "")) &&
    borders.every((lines) => groupsOf(lines, lined).length === 1)
  );
};

/**
 * What a line says of two borders that differ on the sides `apart`: each line with the sides it is
 * on, `left 4 #2563eb` and `right 4 #2563eb`. A side without one is named only where none of them
 * has one, and the sides are named once where each border has one line on all of them. No side is
 * named where the borders are told of as they are (`isWhole`).
 */
export const toldBySide = (
  borders: readonly [readonly string[], readonly string[]],
  apart: readonly SideAround[]
): ToldBorders => {
  const [mine, theirs] = borders;
  if (isWhole(borders, apart)) {
    return { build: toldWidest(theirs), design: toldWidest(mine) };
  }
  const [design, build] = [groupsOf(mine, apart), groupsOf(theirs, apart)];
  const said = (groups: typeof design) =>
    groups
      .filter(({ line }) => groups.length === 1 || line !== "none")
      .map(({ line, names }) => `${names} ${line}`)
      .join(", ");
  const isOneEach = design.length === 1 && build.length === 1;
  return {
    build: isOneEach ? (build[0]?.line ?? "none") : said(build),
    design: said(design),
  };
};
