import { assert, describe, it } from "vitest";
import type { Bounds } from "./cells.ts";
import { cornerCell, type Lattice, latticeOf } from "./lattice.ts";

const bounds = (
  left: number,
  top: number,
  width: number,
  height: number
): Bounds => ({ bottom: top + height, left, right: left + width, top });

const BOX = bounds(0, 0, 101, 61);
/** Two by two cells of 49 × 29 with 1 px between them and around. */
const CELLS = [
  bounds(1, 1, 49, 29),
  bounds(51, 1, 49, 29),
  bounds(1, 31, 49, 29),
  bounds(51, 31, 49, 29),
];
const WIDEST = 4;

describe("latticeOf", () => {
  it("is the line between the cells of a box and around them", () => {
    const lattice = latticeOf(BOX, CELLS, WIDEST) as Lattice;
    assert.strictEqual(lattice.width, 1);
    assert.deepStrictEqual(lattice.around, [1, 1, 1, 1]);
    assert.deepStrictEqual(lattice.atSide, [
      [0, 1],
      [1, 3],
      [2, 3],
      [0, 2],
    ]);
    assert.deepStrictEqual(lattice.seams, [
      { at: 1, first: 0, isLined: true, second: 1 },
      { at: 1, first: 2, isLined: true, second: 3 },
      { at: 2, first: 0, isLined: true, second: 2 },
      { at: 2, first: 1, isLined: true, second: 3 },
    ]);
    assert.deepStrictEqual(
      ([0, 1, 2, 3] as const).map((at) => cornerCell(lattice, at)),
      [0, 1, 3, 2]
    );
  });

  it("is a whole px wide where cells fall on fractions", () => {
    const thirds = [0, 1, 2].map((i) => bounds(i * 33.67, 0, 32.56, 20));
    const lattice = latticeOf(
      bounds(0, 0, 99.9, 20),
      thirds,
      WIDEST
    ) as Lattice;
    assert.strictEqual(lattice.width, 1);
    assert.deepStrictEqual(lattice.around, [0, 0, 0, 0]);
  });

  it.each([
    ["one is wider than the next", [CELLS[0], bounds(53, 1, 47, 29)]],
    ["it is wider than a line", [bounds(0, 0, 45, 61), bounds(56, 0, 45, 61)]],
    ["a cell is missing", CELLS.slice(0, 3)],
    ["cells are over one another", [...CELLS, bounds(20, 10, 60, 40)]],
    ["one cell touches the side", [bounds(1, 0, 49, 30), ...CELLS.slice(1)]],
    ["there is only one cell", [bounds(1, 1, 99, 59)]],
  ] as [string, readonly Bounds[]][])("is no line where %s", (_, cells) => {
    assert.strictEqual(latticeOf(BOX, cells, WIDEST), undefined);
  });

  it("is a line beside a place the other side has a cell for", () => {
    const [, , , last] = CELLS as [Bounds, Bounds, Bounds, Bounds];
    assert.strictEqual(
      latticeOf(BOX, CELLS.slice(0, 3), WIDEST, { lacking: [last] })?.width,
      1
    );
  });

  it("is a line between cells that may end inside the box, with the sides they are open on", () => {
    const three = CELLS.slice(0, 3);
    assert.strictEqual(latticeOf(BOX, three, WIDEST), undefined);
    assert.deepStrictEqual(
      latticeOf(BOX, three, WIDEST, { mayEnd: true })?.open,
      [
        { at: 2, cell: 1 },
        { at: 1, cell: 2 },
      ]
    );
  });

  it("is no line of cells that are not all beside one another", () => {
    const apart = [...CELLS.slice(0, 2), bounds(1, 45, 49, 15)];
    assert.strictEqual(
      latticeOf(BOX, apart, WIDEST, { mayEnd: true }),
      undefined
    );
  });
});
