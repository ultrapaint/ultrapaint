import { assert, describe, it } from "vitest";

import { linesIn } from "./lines.ts";

/** Things 20 px high, each at `[x, y, width]`, and the lines they are read on. */
const linesOf = (...at: readonly (readonly [number, number, number])[]) =>
  linesIn(
    at.map((_, i) => i),
    (i) => {
      const [x, y, width] = at[i] as readonly [number, number, number];
      return { height: 20, width, x, y };
    }
  );

describe("the lines a row is on", () => {
  it("are read from the top, each from its left", () => {
    assert.deepStrictEqual(
      linesOf([60, 0, 50], [0, 0, 50], [60, 28, 50], [0, 28, 50]),
      [
        [1, 0],
        [3, 2],
      ]
    );
  });

  it("are one where a thing on it has only moved down", () => {
    assert.deepStrictEqual(linesOf([0, 0, 50], [60, 25, 50], [120, 0, 50]), [
      [0, 1, 2],
    ]);
  });

  it("are one where a thing on it lies on another's corner", () => {
    const badge = { height: 7, width: 7, x: 14, y: -5.5 };
    const icon = { height: 18, width: 18, x: 0, y: 0 };
    assert.deepStrictEqual(
      linesIn([0, 1], (i) => (i === 0 ? icon : badge)),
      [[0, 1]]
    );
  });

  it("are two where the last is under the space between two", () => {
    assert.deepStrictEqual(linesOf([0, 0, 40], [90, 0, 40], [45, 28, 40]), [
      [0, 1],
      [2],
    ]);
  });

  it("are two where the lower of two is left of the upper", () => {
    assert.deepStrictEqual(linesOf([60, 0, 50], [0, 28, 50]), [[0], [1]]);
  });
});
