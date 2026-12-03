import type { PageNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import {
  bezierAt,
  curves,
  motionCode,
  poseOf,
  progressAt,
  reanimatedCall,
  reanimatedCode,
  springAt,
  springPhysics,
  springSettleMs,
  timelineLength,
  tracksOf,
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

describe("progressAt", () => {
  it("holds before the delay and jumps for an instant", () => {
    expect(progressAt(-10, { duration: 200, type: "ease" })).toBe(0);
    expect(progressAt(1, { type: "instant" })).toBe(1);
    expect(progressAt(200, { duration: 200, type: "ease" })).toBe(1);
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
});

describe("code", () => {
  const animation = {
    delay: 120,
    from: { opacity: 0, y: 24 },
    transition: { bounce: 0.2, duration: 500, type: "spring" as const },
  };
  const from = poseOf(animation.from, 1);
  const to = poseOf(undefined, 1);

  it("gives Reanimated the spring's exact physics after its delay", () => {
    const { damping, stiffness } = springPhysics(animation.transition);
    expect(reanimatedCall(animation.transition, 120)).toBe(
      `withDelay(120, withSpring(1, { damping: ${Number(damping.toFixed(2))}, mass: 1, stiffness: ${Number(stiffness.toFixed(2))} }))`
    );
    expect(
      reanimatedCall({ curve: [0.2, 0, 0, 1], duration: 300, type: "ease" })
    ).toBe(
      "withTiming(1, { duration: 300, easing: Easing.bezier(0.2, 0, 0, 1) })"
    );
  });

  it("interpolates only what moves, opacity held between 0 and 1", () => {
    const code = reanimatedCode("XP ring", animation, from, to);
    expect(code).toContain("const xpRing = useSharedValue(0);");
    expect(code).toContain(
      "opacity: interpolate(xpRing.value, [0, 1], [0, 1], Extrapolation.CLAMP)"
    );
    expect(code).toContain(
      "{ translateY: interpolate(xpRing.value, [0, 1], [24, 0]) }"
    );
    expect(code).not.toContain("scale");
  });

  it("writes Motion's initial, animate and transition", () => {
    const code = motionCode("Card", animation, from, to);
    expect(code).toContain("initial={{ y: 24, opacity: 0 }}");
    expect(code).toContain("animate={{ y: 0, opacity: 1 }}");
    expect(code).toContain('type: "spring"');
    expect(code).toContain("delay: 0.12");
  });
});
