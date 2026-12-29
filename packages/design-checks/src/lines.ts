/**
 * How the things of a row are read where it breaks: line by line from the top, each line from its
 * left (ADR 0017). Pure.
 */
import type { RecordedElement } from "./record.ts";

type Box = Pick<RecordedElement, "height" | "width" | "x" | "y">;

/** How far one thing reaches under another before it is on a line of its own, in CSS pixels. */
const UNDER = 1.5;
/** How far two lines may reach into one another, in CSS pixels, for what a browser rounds. */
const ROUNDED = 0.75;
/** How much of its height a thing may share with one of another line, where the two are alike. */
const SHARED = 0.25;

/** Whether one of the two is beside the other: the middle of the lower is on the other's height. */
export const onOneLine = (a: Box, b: Box) => {
  const [short, tall] = a.height < b.height ? [a, b] : [b, a];
  const middle = short.y + short.height / 2;
  return middle >= tall.y && middle <= tall.y + tall.height;
};

/**
 * Whether `b` is below `a` and under some of it. Lines of things about as high may reach a little
 * into one another; a small thing on the corner of another is beside it.
 */
const isUnder = (a: Box, b: Box) => {
  const [short, tall] = [a.height, b.height].sort((p, q) => p - q) as [
    number,
    number,
  ];
  const most = short * 2 >= tall ? Math.max(short * SHARED, ROUNDED) : ROUNDED;
  return (
    a.y + a.height - b.y <= most &&
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > UNDER
  );
};

/** Whether numbers only grow, or only shrink, which two alone do not tell. */
const isOneWay = (of: readonly number[]) =>
  (of.length > 2 ? [1, -1] : [1]).some((way) =>
    of.every((n, i) => i === 0 || (n - (of[i - 1] as number)) * way > 0)
  );

/**
 * The lines `things`, in the order they come in, are on by where `placeOf` has them. A line starts
 * under the one before it. What is lower or higher than the rest and under none of them has only
 * moved, and is on their line: unless it is wholly below them and only its own line has it in its
 * order, as the last of a centred row may be under the space between two.
 */
export const linesIn = (
  things: readonly number[],
  placeOf: (thing: number) => Box
): readonly (readonly number[])[] => {
  const all = things.map((thing, order) => ({
    order,
    place: placeOf(thing),
    thing,
  }));
  type Line = typeof all;
  const fromLeft = (line: Line) =>
    line.sort((a, b) => a.place.x - b.place.x || a.order - b.order);
  const lines: Line[] = [];
  for (const one of [...all].sort((a, b) => a.place.y - b.place.y)) {
    const line = lines.at(-1);
    if (line?.some((o) => onOneLine(o.place, one.place))) {
      line.push(one);
    } else {
      lines.push([one]);
    }
  }
  const isOneLine = (upper: Line, lower: Line) => {
    if (upper.some((a) => lower.some((b) => isUnder(a.place, b.place)))) {
      return false;
    }
    const foot = Math.max(...upper.map((a) => a.place.y + a.place.height));
    return (
      lower.some((b) => b.place.y < foot) ||
      isOneWay(fromLeft([...upper, ...lower]).map((a) => a.order))
    );
  };
  const read: Line[] = [];
  for (const line of lines) {
    const upper = read.at(-1);
    if (upper && isOneLine(upper, line)) {
      upper.push(...line);
    } else {
      read.push(line);
    }
  }
  return read.map((line) => fromLeft(line).map(({ thing }) => thing));
};

/** The number of the line each thing is on. */
export const numbersIn = (lines: readonly (readonly number[])[]) =>
  new Map(lines.flatMap((line, n) => line.map((thing) => [thing, n] as const)));
