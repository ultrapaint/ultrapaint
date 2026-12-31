import { assert, describe, it } from "vitest";
import type { SideAround } from "./cells.ts";
import { toldBySide } from "./edges.ts";

const GREY = "1 #d4d4d8";
const BLUE = "4 #2563eb";
const RED = "1 #dc2626";
const NONE = ["", "", "", ""];
const ALL = [GREY, GREY, GREY, GREY];

describe("toldBySide", () => {
  it.each<
    [string, readonly string[], readonly string[], SideAround[], string, string]
  >([
    [
      "a side that is lost",
      ALL,
      [GREY, GREY, "", GREY],
      [2],
      "bottom 1 #d4d4d8",
      "none",
    ],
    [
      "sides that are too many, named once",
      ["", "", "", BLUE],
      [BLUE, BLUE, BLUE, BLUE],
      [0, 1, 2],
      "top, right, bottom none",
      "4 #2563eb",
    ],
    [
      "a line that moved, without the sides that have none",
      ["", "", "", BLUE],
      ["", BLUE, "", ""],
      [1, 3],
      "left 4 #2563eb",
      "right 4 #2563eb",
    ],
    [
      "each line with its sides, where they are more than one",
      ALL,
      [RED, GREY, BLUE, GREY],
      [0, 2],
      "top, bottom 1 #d4d4d8",
      "top 1 #dc2626, bottom 4 #2563eb",
    ],
    ["a whole border that is lost", ALL, NONE, [0, 1, 2, 3], GREY, "none"],
    [
      "a whole border that is lost, a side of it drawn by another box",
      ALL,
      NONE,
      [0, 1, 3],
      GREY,
      "none",
    ],
    [
      "the only side of a border, lost",
      ["", "", GREY, ""],
      NONE,
      [2],
      GREY,
      "none",
    ],
    [
      "one line that is another on every side it has",
      ["", "", GREY, ""],
      ["", "", RED, ""],
      [2],
      GREY,
      RED,
    ],
  ])("tells %s", (_name, mine, theirs, apart, design, build) => {
    assert.deepStrictEqual(toldBySide([mine, theirs], apart), {
      build,
      design,
    });
  });
});
