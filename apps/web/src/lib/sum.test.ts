import { expect, it } from "vitest";
import { sumOf } from "./sum.ts";

it.each([
  ["125*2", "250"],
  ["-500+10", "-490"],
  ["16px + 8", "24px"],
  ["100% / 3", "33.33%"],
  ["2 + 3 × 4", "14"],
  ["10 - -4", "14"],
])("%s comes to %s", (text, total) => {
  expect(sumOf(text)).toBe(total);
});

it.each([
  "12",
  "-4",
  "10px + 2rem",
  "4 / 0",
  "gray-500",
  "12 +",
  "1 2",
  "*2+1",
  "",
])("%j is no sum", (text) => {
  expect(sumOf(text)).toBeNull();
});
