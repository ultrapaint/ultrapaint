import { FRAME_MS } from "@ultrapaint/design-document/animation";
import { afterEach, describe, expect, it } from "vitest";
import { useAnimations } from "./animations.ts";

const span = { end: 1000, start: 0 };
const clock = () => useAnimations.getState();

afterEach(() => {
  useAnimations.setState(useAnimations.getInitialState(), true);
});

describe("the Animations place's clock (ADR 0012)", () => {
  it("plays from the start when it stands at the end", () => {
    clock().play(span);
    expect(clock()).toMatchObject({ playing: true, time: 0 });
  });

  it("plays from where it stands otherwise", () => {
    clock().seek(400, span);
    clock().play(span);
    expect(clock().time).toBe(400);
  });

  it("moves by the time played times its speed", () => {
    clock().play(span);
    clock().setSpeed(0.25);
    clock().advance(400, span);
    expect(clock().time).toBe(100);
  });

  it("stops at the end without a loop", () => {
    clock().play(span);
    clock().advance(10_000, span);
    expect(clock()).toMatchObject({ playing: false, time: 1000 });
  });

  it("wraps to the span's start with a loop", () => {
    const solo = { end: 900, start: 300 };
    clock().setLoop(true);
    clock().seek(850, solo);
    clock().play(solo);
    clock().advance(100, solo);
    expect(clock()).toMatchObject({ playing: true, time: 300 });
  });

  it("steps a frame forward, and pauses", () => {
    clock().seek(500, span);
    clock().play(span);
    clock().step(1, false, span);
    expect(clock().playing).toBe(false);
    expect(clock().time).toBeCloseTo(500 + FRAME_MS);
  });

  it("steps 100 ms with Shift", () => {
    clock().seek(500, span);
    clock().step(-1, true, span);
    expect(clock().time).toBe(400);
  });

  it("steps no further than the span", () => {
    clock().seek(0, span);
    clock().step(-1, false, span);
    expect(clock().time).toBe(0);
  });

  it("solos an element by looping it from its start, and plays the page again without", () => {
    clock().setSolo({ id: "ring", start: 250 });
    expect(clock()).toMatchObject({
      loop: true,
      playing: true,
      solo: "ring",
      time: 250,
    });
    clock().setSolo(null);
    expect(clock().solo).toBeNull();
  });
});
