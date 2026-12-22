import { describe, expect, it } from "vitest";
import { spanAt, timeOf } from "./timeline-spans.ts";

/** A bar 120 ms after the start of a segment that starts at 600 ms of the run, 300 ms long. */
const bar = { base: 600, end: 1020, id: "bar", start: 720, track: "run" };
/** A press 100 ms after a part that ends at 300 ms of the run. */
const press = { base: 300, end: 400, id: "press", start: 400, track: "run" };

describe("a span of the timeline read in milliseconds", () => {
  it("is a bar's delay from its segment's start, its duration from its end, and a press's time after the part before", () => {
    expect(timeOf(bar, "start")).toBe(120);
    expect(timeOf(bar, "end")).toBe(300);
    expect(timeOf(press, "start")).toBe(100);
  });
});

describe("a span moved to a time of the run", () => {
  it("lands on the ruler's nearest mark, as long as it was", () => {
    expect(spanAt(bar, "start", 890, 200)).toEqual({
      ...bar,
      end: 1100,
      start: 800,
    });
  });

  it("lands on the whole millisecond nearest without marks", () => {
    expect(timeOf(spanAt(bar, "start", 733.4, 0), "start")).toBe(133);
  });

  it("is put back exactly where it was when that is nearer than a mark", () => {
    const uneven = { ...bar, end: 912.5, start: 612.5 };
    expect(spanAt(uneven, "start", 630, 200)).toBe(uneven);
  });

  it("starts no earlier than what it counts from", () => {
    expect(timeOf(spanAt(bar, "start", 100, 200), "start")).toBe(0);
    expect(timeOf(spanAt(press, "start", -50, 0), "start")).toBe(0);
  });
});

describe("a bar's end moved to a time of the run", () => {
  it("lands on the ruler's nearest mark, its start left where it is", () => {
    expect(spanAt(bar, "end", 1150, 200)).toEqual({ ...bar, end: 1200 });
  });

  it("makes a bar shorter than a mark's step, down to nothing and no further", () => {
    expect(timeOf(spanAt(bar, "end", 810, 200), "end")).toBe(80);
    expect(timeOf(spanAt(bar, "end", 500, 200), "end")).toBe(0);
  });
});
