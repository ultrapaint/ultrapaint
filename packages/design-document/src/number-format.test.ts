import { describe, expect, it } from "vitest";
import {
  formatCount,
  type NumberFormat,
  numberFormatOf,
} from "./number-format.ts";

describe("a text's number (ADR 0012)", () => {
  it("is read with its separators, its decimals and the words around it", () => {
    expect(numberFormatOf("Total: 1,280.50 pts")).toMatchObject({
      decimal: ".",
      decimals: 2,
      group: ",",
      prefix: "Total: ",
      suffix: " pts",
      value: 1280.5,
    });
  });

  it("is read with a dot grouping thousands and a comma before its decimals", () => {
    expect(numberFormatOf("1.280,5 €")).toMatchObject({
      decimal: ",",
      group: ".",
      value: 1280.5,
    });
  });

  it("is read without its sign of plus, and is none in a text without one", () => {
    expect(numberFormatOf("+12%")?.value).toBe(12);
    expect(numberFormatOf("No number")).toBeUndefined();
  });

  it("is written back as its text wrote it", () => {
    const format = numberFormatOf("Total: 1,280.50 pts") as NumberFormat;
    expect(formatCount(64_000, format)).toBe("Total: 64,000.00 pts");
  });
});
