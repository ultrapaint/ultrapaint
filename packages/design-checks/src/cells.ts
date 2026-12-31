/**
 * What the cells of a row draw together (ADR 0017): a fill or a line that they draw over the whole
 * of it is seen as the row's own. Cells are what a row holds, in whatever wraps them; the rows of a
 * column are read the same way.
 */

import { sameBorder, sameColour } from "./colours.ts";
import type { RecordedElement } from "./record.ts";

interface Cell extends RecordedElement {
  readonly i: number;
  readonly kids: readonly number[];
}

export interface Bounds {
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

/** From where to where something reaches, one way across the page. */
type Reach = readonly [from: number, to: number];

/** How far what cells draw may stay from the edge of their row, in px. */
const AROUND = 1.1;
/** The space between two cells that is seen as a line: a whole pixel, as a record rounds it. */
const SEAM = 0.8;
/** Corners up to this radius, in px, are square. */
const SQUARE = 0.5;

/** The sides, in the order a record has their lines. */
export const SIDES_AROUND = [0, 1, 2, 3] as const;
export type SideAround = (typeof SIDES_AROUND)[number];
/** What each side is called. */
export const SIDE_NAMES = ["top", "right", "bottom", "left"] as const;

/** The border of `n` on each side from the top around, `""` on one that has none. */
export const linesAround = (n: RecordedElement): readonly string[] =>
  n.lines ?? SIDES_AROUND.map(() => n.border ?? "");

const widthsOf = (lines: readonly string[]) =>
  lines.map((line) => Number.parseFloat(line) || 0);

/** The looks of an element whose borders are `lines`: the widest is its border. */
export const borderedBy = (lines: readonly string[]) => {
  const widths = widthsOf(lines);
  const border = lines[widths.indexOf(Math.max(...widths))];
  return border ? { border, lines } : { border: undefined, lines: undefined };
};

/** The space inside the border of `n`. */
export const insideOf = (n: RecordedElement): Bounds => {
  const [top = 0, right = 0, bottom = 0, left = 0] = widthsOf(linesAround(n));
  return {
    bottom: n.y + n.height - bottom,
    left: n.x + left,
    right: n.x + n.width - right,
    top: n.y + top,
  };
};

export const boundsOf = (
  n: Pick<RecordedElement, "height" | "width" | "x" | "y">
): Bounds => ({
  bottom: n.y + n.height,
  left: n.x,
  right: n.x + n.width,
  top: n.y,
});

/** Whether `reaches` cover all of `whole` with nothing seen between them. */
const isCovered = (reaches: readonly Reach[], [from, to]: Reach) => {
  let at = from;
  let most = AROUND;
  for (const [start, end] of [...reaches].sort((a, b) => a[0] - b[0])) {
    if (start - at >= most) {
      return false;
    }
    if (end > at) {
      at = end;
      most = SEAM;
    }
  }
  return to - at < AROUND;
};

/** Whether `cells` cover all of `box`: in each of its bands where the same cells are. */
const isTiled = (cells: readonly Bounds[], box: Bounds) => {
  const ys = [
    ...new Set([
      box.top,
      box.bottom,
      ...cells
        .flatMap((c) => [c.top, c.bottom])
        .filter((y) => y > box.top && y < box.bottom),
    ]),
  ].sort((a, b) => a - b);
  return ys.slice(1).every((bottom, k) => {
    const top = ys[k] as number;
    const isAtEdge = top === box.top || bottom === box.bottom;
    if (bottom - top < (isAtEdge ? AROUND : SEAM)) {
      return true;
    }
    const inBand = cells.filter((c) => c.top <= top && c.bottom >= bottom);
    return isCovered(
      inBand.map((c) => [c.left, c.right]),
      [box.left, box.right]
    );
  });
};

/** Each side, in the same order: its name, the two it runs between, and the corners at its ends. */
const SIDES = [
  { between: ["left", "right"], corners: [0, 1], name: "top" },
  { between: ["top", "bottom"], corners: [1, 2], name: "right" },
  { between: ["left", "right"], corners: [2, 3], name: "bottom" },
  { between: ["top", "bottom"], corners: [3, 0], name: "left" },
] as const;

/** Whether `cell` stays in `row` between the sides `from` and `to`. */
const staysIn = (
  cell: Bounds,
  row: Bounds,
  [from, to]: (typeof SIDES)[number]["between"]
) => cell[from] > row[from] - AROUND && cell[to] < row[to] + AROUND;

/** Where the corners of a box are, from the top left one around. */
const cornersAt = (e: Bounds) =>
  [
    [e.left, e.top],
    [e.right, e.top],
    [e.right, e.bottom],
    [e.left, e.bottom],
  ] as const;

/** The radii of those `corners` of `n` that are at the row's own, and of the others. */
const radiiOf = (
  n: RecordedElement,
  corners: readonly number[],
  row: Bounds
) => {
  const radii = n.corners ?? [n.radius, n.radius, n.radius, n.radius];
  const mine = cornersAt(boundsOf(n));
  const theirs = cornersAt(row);
  const isAtRows = (k: number) =>
    [0, 1].every(
      (way) =>
        Math.abs((mine[k]?.[way] ?? 0) - (theirs[k]?.[way] ?? 0)) < AROUND
    );
  const radiusOf = (ks: readonly number[]) =>
    Math.max(0, ...ks.map((k) => radii[k] ?? 0));
  return {
    atRows: radiusOf(corners.filter(isAtRows)),
    others: radiusOf(corners.filter((k) => !isAtRows(k))),
  };
};

/** What cells draw together: the look, who draws it, and the row's corners as they draw them. */
export interface DrawnTogether<N> {
  readonly cells: readonly N[];
  readonly look: string;
  readonly radius: number;
}

interface Piece<N> {
  readonly cell: N;
  /** Whether what it draws there is held to something else than the row's look. */
  readonly isKept: boolean;
  readonly look: string;
  readonly size: number;
}

/** The look most of `pieces` have, by the size of what they draw. */
const mostSeen = <N>(
  pieces: readonly Piece<N>[],
  isSame: (a: string, b: string) => boolean
) => {
  const looks: { look: string; size: number }[] = [];
  for (const { look, size } of pieces.filter((p) => !p.isKept)) {
    const alike = looks.find((l) => isSame(l.look, look));
    if (alike) {
      alike.size += size;
    } else {
      looks.push({ look, size });
    }
  }
  return looks.sort((a, b) => b.size - a.size)[0]?.look;
};

/** Reads the cells of a row: `isCell` says which elements may be one, or hold one. */
export const cellsOf = <N extends Cell>(
  nodes: readonly N[],
  row: N,
  isCell: (n: N) => boolean
) => {
  const box = insideOf(row);
  const outside = boundsOf(row);
  const cellsIn = (n: N) =>
    n.kids
      .map((k) => nodes[k] as N)
      .filter((k) => isCell(k) && k.opacity === row.opacity);
  const filledIn = (n: N): N[] =>
    cellsIn(n).flatMap((k) => (k.fill === undefined ? filledIn(k) : [k]));
  const linedIn = (n: N, side: SideAround): N[] =>
    cellsIn(n)
      .filter((k) => {
        const { name } = SIDES[side];
        return Math.abs(boundsOf(k)[name] - box[name]) < AROUND;
      })
      .flatMap((k) => (linesAround(k)[side] ? [k] : linedIn(k, side)));
  /** The look the pieces give all of the row, those a cell keeps left out of it. */
  const together = (
    pieces: readonly Piece<N>[],
    corners: readonly number[],
    isSame: (a: string, b: string) => boolean,
    ways: readonly (typeof SIDES)[number]["between"][],
    isWhole: (cells: readonly Bounds[]) => boolean
  ): DrawnTogether<N> | undefined => {
    const look = mostSeen(pieces, isSame);
    if (look === undefined) {
      return;
    }
    const drawn = pieces
      .filter((p) => p.isKept || isSame(p.look, look))
      .map((p) => ({ ...p, ...radiiOf(p.cell, corners, box) }))
      .filter(
        ({ cell, others }) =>
          others <= SQUARE &&
          ways.every((way) => staysIn(boundsOf(cell), outside, way))
      );
    return isWhole(drawn.map((p) => boundsOf(p.cell)))
      ? {
          cells: drawn.filter((p) => !p.isKept).map((p) => p.cell),
          look,
          radius: Math.max(0, ...drawn.map((p) => p.atRows)),
        }
      : undefined;
  };
  return {
    /** The fill they draw together, but for those that `isKept` says keep theirs. */
    fill: (isKept: (n: N) => boolean) =>
      together(
        filledIn(row)
          .map((cell) => ({
            cell,
            isKept: isKept(cell),
            look: cell.fill as string,
            size: cell.width * cell.height,
          }))
          .filter((p) => p.isKept || p.look.startsWith("#")),
        SIDES_AROUND,
        sameColour,
        [SIDES[0].between, SIDES[1].between],
        (cells) => isTiled(cells, box)
      ),
    /** The line they draw together on `side`, but for those that `isKept` says have their own. */
    line: (side: SideAround, isKept: (n: N) => boolean) => {
      const { between, corners } = SIDES[side];
      const [from, to] = between;
      return together(
        linedIn(row, side).map((cell) => ({
          cell,
          isKept: isKept(cell),
          look: linesAround(cell)[side] as string,
          size: boundsOf(cell)[to] - boundsOf(cell)[from],
        })),
        corners,
        sameBorder,
        [between],
        (cells) =>
          isCovered(
            cells.map((c) => [c[from], c[to]]),
            [box[from], box[to]]
          )
      );
    },
  };
};
