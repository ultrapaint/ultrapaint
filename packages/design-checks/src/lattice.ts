/**
 * The line that a filled box shows between the cells on it, and around them (ADR 0017): where they
 * cover all of it but for one even line, that is all that is seen of its fill.
 */

import { type Bounds, SIDES_AROUND, type SideAround } from "./cells.ts";

/** Two cells side by side: `first` is left of `second`, or above it, on its side `at`. */
export interface Seam {
  readonly at: SideAround;
  readonly first: number;
  /** Whether the line is between the two, which else touch. */
  readonly isLined: boolean;
  readonly second: number;
}

/** The line of a box, by its cells' places in the list they are given in. */
export interface Lattice {
  /** How wide the box shows around its cells on each side; undefined where no cell is at it. */
  readonly around: readonly (number | undefined)[];
  /** The cells at each side of the box. */
  readonly atSide: readonly (readonly number[])[];
  readonly seams: readonly Seam[];
  readonly width: number;
}

/** What two edges that touch may be apart, as a record rounds them, in px. */
const TOUCHING = 0.3;

/** The sides, from the top around: which way each looks, and what it runs between. */
const SIDES = [
  { from: "left", name: "top", sign: -1, to: "right" },
  { from: "top", name: "right", sign: 1, to: "bottom" },
  { from: "left", name: "bottom", sign: 1, to: "right" },
  { from: "top", name: "left", sign: -1, to: "bottom" },
] as const;

export const oppositeOf = (at: SideAround) => ((at + 2) % 4) as SideAround;

/** Which way is out of a box on its side `at`: 1 to the right and down, -1 to the left and up. */
export const outwards = (at: SideAround) => SIDES[at].sign;

/** How far `edge` is from the edge of `n` on the side `at`, outwards. */
export const outFrom = (n: Bounds, at: SideAround, edge: number) =>
  (edge - n[SIDES[at].name]) * SIDES[at].sign;

/** The edge of `n` on the side `at`. */
export const sideOf = (n: Bounds, at: SideAround) => n[SIDES[at].name];

/** Whether `a` and `b` are beside each other: they run along a part of the same edge. */
const runsAlong = (a: Bounds, b: Bounds, at: SideAround) => {
  const { from, to } = SIDES[at];
  return Math.min(a[to], b[to]) - Math.max(a[from], b[from]) > 0.5;
};

interface Facing extends Omit<Seam, "isLined"> {
  readonly apart: number;
}

/** The cells right of each and under it, up to `most` px away. */
const facingOf = (cells: readonly Bounds[], most: number) => {
  const facing: Facing[] = [];
  for (const at of [1, 2] as const) {
    const start = SIDES[oppositeOf(at)].name;
    const byStart = new Map<number, number[]>();
    for (const [i, cell] of cells.entries()) {
      const key = Math.round(cell[start]);
      const beside = byStart.get(key);
      if (beside) {
        beside.push(i);
      } else {
        byStart.set(key, [i]);
      }
    }
    for (const [first, cell] of cells.entries()) {
      const end = sideOf(cell, at);
      for (
        let key = Math.floor(end - 1);
        key <= Math.ceil(end + most + 1);
        key += 1
      ) {
        for (const second of byStart.get(key) ?? []) {
          const other = cells[second] as Bounds;
          const apart = other[start] - end;
          if (
            second !== first &&
            apart >= -TOUCHING &&
            apart <= most &&
            runsAlong(cell, other, at)
          ) {
            facing.push({ apart, at, first, second });
          }
        }
      }
    }
  }
  return facing;
};

/** How wide the line between cells is: a whole px where cells at fractions leave about that. */
const widthOf = (facing: readonly Facing[]) => {
  const most = Math.max(0, ...facing.map(({ apart }) => apart));
  const whole = Math.round(most);
  return Math.abs(most - whole) <= 0.2 ? whole : most;
};

/** Whether `beside` run along all of the side `at` of `cell`, but for lines `width` px wide. */
const isMet = (
  cell: Bounds,
  at: SideAround,
  beside: readonly Bounds[],
  width: number
) => {
  const { from, to } = SIDES[at];
  let end = cell[from];
  for (const next of [...beside].sort((a, b) => a[from] - b[from])) {
    if (next[from] - end > width) {
      return false;
    }
    end = Math.max(end, next[to]);
  }
  return cell[to] - end <= width;
};

/**
 * The line of `box`, no wider than `most` px, where `cells` cover all of it but for that: on each of
 * its sides a cell has others, as far away as the line is wide or touching it, or the edge of the
 * box. What the box shows at `lacking`, where cells of the other side are that it has none for, is
 * no part of the line.
 */
export const latticeOf = (
  box: Bounds,
  cells: readonly Bounds[],
  most: number,
  lacking: readonly Bounds[] = []
): Lattice | undefined => {
  const facing = facingOf(cells, most + 0.5);
  const width = widthOf(facing);
  const off = Math.min(0.5, width / 2);
  const isLine = (px: number) => Math.abs(px - width) <= off;
  if (
    width < 0.5 ||
    width > most + TOUCHING ||
    !facing.every(({ apart }) => isLine(apart) || apart <= TOUCHING)
  ) {
    return;
  }
  const beside = cells.map(() => SIDES_AROUND.map((): Bounds[] => []));
  for (const { at, first, second } of facing) {
    beside[first]?.[at]?.push(cells[second] as Bounds);
    beside[second]?.[oppositeOf(at)]?.push(cells[first] as Bounds);
  }
  const rooms = SIDES_AROUND.map((): number[] => []);
  const atSide = SIDES_AROUND.map((): number[] => []);
  for (const [i, cell] of cells.entries()) {
    for (const at of SIDES_AROUND) {
      const room = outFrom(cell, at, sideOf(box, at));
      if (Math.abs(room) <= off || isLine(room)) {
        rooms[at]?.push(room);
        atSide[at]?.push(i);
        continue;
      }
      const near = lacking.filter((place) => {
        const apart = outFrom(cell, at, sideOf(place, oppositeOf(at)));
        return Math.abs(apart) <= most && runsAlong(cell, place, at);
      });
      if (
        !isMet(cell, at, [...(beside[i]?.[at] ?? []), ...near], width + off)
      ) {
        return;
      }
    }
  }
  const around = rooms.map((at) =>
    at.length === 0
      ? undefined
      : at.reduce((sum, px) => sum + px, 0) / at.length
  );
  // All the cells at a side touch it, or all leave the line there.
  const isEven = rooms.every(
    (at) => at.length === 0 || Math.max(...at) - Math.min(...at) <= off
  );
  const isReached = lacking.length > 0 || !around.includes(undefined);
  return isEven && isReached
    ? {
        around: around.map((px) => px && (isLine(px) ? width : 0)),
        atSide,
        seams: facing.map(({ apart, ...seam }) => ({
          ...seam,
          isLined: isLine(apart),
        })),
        width,
      }
    : undefined;
};

/** The place of the cell at the corner of the box between its side `at` and the one before it. */
export const cornerCell = ({ atSide }: Lattice, at: SideAround) =>
  atSide[at]?.find((i) => atSide[(at + 3) % 4]?.includes(i));
