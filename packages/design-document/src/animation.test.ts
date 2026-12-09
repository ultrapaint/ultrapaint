import type { PageNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import {
  animationsOf,
  bezierAt,
  curves,
  ENTERING,
  springAt,
  springPhysics,
  springSettleMs,
  type Trigger,
  timelineLength,
  tracksOf,
  triggerOf,
  withAnimationAt,
  withTrigger,
} from "./animation.ts";

describe("springPhysics", () => {
  it("resolves a duration and bounce as Motion resolves a visualDuration", () => {
    // Motion: stiffness (2π / (1.2 · 0.5 s))², damping 2 · (1 − 0.25) · √stiffness.
    const { damping, mass, stiffness } = springPhysics({
      bounce: 0.25,
      duration: 500,
      type: "spring",
    });
    expect(stiffness).toBeCloseTo(((2 * Math.PI) / 0.6) ** 2, 6);
    expect(damping).toBeCloseTo(2 * 0.75 * Math.sqrt(stiffness), 6);
    expect(mass).toBe(1);
  });

  it("arrives at about its duration whatever its bounce", () => {
    for (const bounce of [0, 0.3, 0.6]) {
      const physics = springPhysics({ bounce, duration: 400, type: "spring" });
      expect(springAt(400, physics)).toBeGreaterThan(0.9);
    }
  });
});

describe("springAt", () => {
  it("starts at its start and settles at its end", () => {
    const physics = springPhysics({
      bounce: 0.4,
      duration: 300,
      type: "spring",
    });
    expect(springAt(0, physics, 10, 20)).toBe(10);
    expect(springAt(springSettleMs(physics), physics, 10, 20)).toBeCloseTo(
      20,
      1
    );
  });

  it("passes its end when it bounces, and not when it does not", () => {
    const peak = (bounce: number) => {
      const physics = springPhysics({ bounce, duration: 400, type: "spring" });
      let most = 0;
      for (let t = 0; t < 2000; t += 5) {
        most = Math.max(most, springAt(t, physics));
      }
      return most;
    };
    expect(peak(0.5)).toBeGreaterThan(1.05);
    expect(peak(0)).toBeLessThanOrEqual(1);
  });
});

describe("bezierAt", () => {
  it("is linear for the linear curve and ends at 0 and 1", () => {
    expect(bezierAt(0.3, curves.linear)).toBeCloseTo(0.3, 5);
    expect(bezierAt(0, curves["ease out"])).toBe(0);
    expect(bezierAt(1, curves["ease out"])).toBe(1);
  });

  it("eases out ahead of time and in behind it", () => {
    expect(bezierAt(0.5, curves["ease out"])).toBeGreaterThan(0.8);
    expect(bezierAt(0.5, curves["ease in"])).toBeLessThan(0.3);
  });
});

describe("tracksOf", () => {
  const page: PageNode = {
    children: [
      {
        animation: { delay: 300, transition: { duration: 200, type: "ease" } },
        children: [],
        id: "b",
        name: "Coins",
        type: "row",
      },
      {
        animation: { transition: { duration: 400, type: "ease" } },
        children: [],
        id: "a",
        name: "Card",
        type: "column",
      },
      { children: [], id: "c", type: "column" },
    ],
    id: "root",
    type: "page",
  };

  it("lists the animated elements by when they start, with when they end", () => {
    const tracks = tracksOf(page);
    expect(tracks.map((t) => [t.name, t.start, t.end])).toEqual([
      ["Card", 0, 400],
      ["Coins", 300, 500],
    ]);
    expect(timelineLength(tracks)).toBe(500);
  });

  it("lists the tracks one trigger sets off, each timed from it, an untriggered one on entering", () => {
    const ease = { duration: 200, type: "ease" as const };
    const triggered: PageNode = {
      children: [
        {
          animation: [
            { transition: ease },
            { delay: 50, on: { press: "buy" }, transition: ease },
            { on: "leave", transition: ease },
          ],
          children: [],
          id: "toast",
          name: "Toast",
          type: "row",
        },
        {
          animation: { on: { press: "back" }, transition: ease },
          children: [],
          id: "menu",
          name: "Menu",
          type: "row",
        },
      ],
      id: "root",
      type: "page",
    };
    const said = (trigger?: Trigger) =>
      tracksOf(triggered, trigger).map((t) => [t.name, t.start]);
    expect(said(ENTERING)).toEqual([["Toast 1", 0]]);
    expect(said({ kind: "press", node: "buy" })).toEqual([["Toast 2", 50]]);
    expect(said({ kind: "leave" })).toEqual([["Toast 3", 0]]);
    expect(said({ kind: "press", node: "nothing" })).toEqual([]);
    expect(tracksOf(triggered).map((t) => t.trigger)).toEqual([
      ENTERING,
      { kind: "leave" },
      { kind: "press", node: "back" },
      { kind: "press", node: "buy" },
    ]);
  });
});

describe("a track's trigger", () => {
  const fade = { transition: { duration: 200, type: "ease" as const } };

  it("is written as its on, none for entering, and read back", () => {
    for (const trigger of [
      ENTERING,
      { kind: "leave" } as const,
      { kind: "press", node: "buy" } as const,
    ]) {
      const set = withTrigger({ ...fade, on: "leave" }, trigger);
      expect(triggerOf(set)).toEqual(trigger);
    }
    expect(withTrigger({ ...fade, on: "leave" }, ENTERING)).toEqual(fade);
  });
});

describe("a node's animations (ADR 0012)", () => {
  const fade = { transition: { duration: 200, type: "ease" as const } };
  const rise = {
    from: { y: 24 },
    transition: { duration: 400, type: "spring" as const },
  };

  it("are one or a list, and stay one when one is left", () => {
    expect(animationsOf(fade)).toEqual([fade]);
    expect(animationsOf([fade, rise])).toEqual([fade, rise]);
    expect(animationsOf(undefined)).toEqual([]);
    expect(withAnimationAt([fade, rise], 1, null)).toEqual(fade);
    expect(withAnimationAt(fade, 0, rise)).toEqual(rise);
    expect(withAnimationAt(fade, 0, null)).toBeNull();
  });

  it("are a row each on the timeline, numbered, and one played for ever spans one play", () => {
    const page: PageNode = {
      children: [
        {
          animation: [
            fade,
            {
              delay: 100,
              repeat: { gap: 100 },
              transition: { duration: 300, type: "ease" },
            },
          ],
          children: [],
          id: "a",
          name: "Coin",
          type: "row",
        },
      ],
      id: "root",
      type: "page",
    };
    const tracks = tracksOf(page);
    expect(tracks.map((t) => [t.name, t.index, t.start, t.end])).toEqual([
      ["Coin 1", 0, 0, 200],
      ["Coin 2", 1, 100, Number.POSITIVE_INFINITY],
    ]);
    expect(timelineLength(tracks)).toBe(500);
  });

  it("counted, end after every play and the gaps between them", () => {
    const page: PageNode = {
      children: [
        {
          animation: {
            repeat: { count: 3, gap: 50, mirror: true },
            transition: { duration: 200, type: "ease" },
          },
          children: [],
          id: "a",
          type: "row",
        },
      ],
      id: "root",
      type: "page",
    };
    expect(tracksOf(page)[0]?.end).toBe(3 * 200 + 2 * 50);
  });
});
