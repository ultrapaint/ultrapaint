import type { Animation } from "@ultrapaint/contracts/animation";
import { describe, expect, it } from "vitest";
import { curves, springAt, springPhysics } from "./animation.ts";
import {
  type Designed,
  type Fields,
  mixColor,
  poseAt,
  type ResolveContext,
  type Rgba,
  resolveAnimation,
  stopTimes,
  wayAt,
} from "./animation-pose.ts";

const WHITE: Rgba = [255, 255, 255, 1];
const BLACK: Rgba = [0, 0, 0, 1];
const COLORS: Record<string, Rgba> = { "#000": BLACK, "#fff": WHITE };

const context = (rest: Partial<Fields> = {}): ResolveContext => ({
  anchor: (id) => (id === "target" ? { x: 100, y: -50 } : undefined),
  color: (value) => COLORS[value],
  designed: ((field) => rest[field]) as Designed,
});

const frame = (
  animations: Animation | readonly Animation[],
  time: number,
  rest: Partial<Fields> = {}
) => {
  const list = Array.isArray(animations) ? animations : [animations];
  return poseAt(
    list.map((a, i) => resolveAnimation(a, i, context(rest))),
    time
  );
};

const linear = (duration: number) =>
  ({ curve: curves.linear, duration, type: "ease" }) as const;

describe("an animation's frame, as before (ADR 0012)", () => {
  const animation: Animation = {
    delay: 120,
    from: { opacity: 0, y: 24 },
    transition: { bounce: 0.2, duration: 500, type: "spring" },
  };

  it("moves only what an end sets, from its start before its delay, by its spring", () => {
    expect(frame(animation, 0)).toEqual({ opacity: 0, y: 24 });
    const physics = springPhysics(animation.transition);
    const at = frame(animation, 120 + 200);
    expect(at.y).toBeCloseTo(24 + (0 - 24) * springAt(200, physics), 6);
    expect(at.opacity).toBeCloseTo(springAt(200, physics), 6);
    expect(Object.keys(at).sort()).toEqual(["opacity", "y"]);
  });

  it("ends at the designed value an end leaves out, and at another element's place", () => {
    const ease: Animation = {
      from: { scale: 0.5 },
      to: { at: "target", x: 10 },
      transition: linear(100),
    };
    expect(frame(ease, 100, { scale: 1.2 })).toEqual({
      scale: 1.2,
      x: 110,
      y: -50,
    });
  });
});

describe("stops (ADR 0012)", () => {
  it("spread evenly where their times are left out", () => {
    const even = stopTimes([{}, {}]);
    for (const [i, t] of [0, 1 / 3, 2 / 3, 1].entries()) {
      expect(even[i]).toBeCloseTo(t, 9);
    }
    expect(stopTimes([{ time: 0.2 }, {}, { time: 0.8 }])).toEqual([
      0, 0.2, 0.5, 0.8, 1,
    ]);
  });

  it("are reached at their times, eased between each two", () => {
    const wobble: Animation = {
      from: { rotate: 0 },
      to: { rotate: 0 },
      transition: {
        curve: curves["ease in-out"],
        duration: 1000,
        type: "ease",
      },
      via: [
        { rotate: -8, time: 0.25 },
        { rotate: 8, time: 0.75 },
      ],
    };
    expect(frame(wobble, 250).rotate).toBeCloseTo(-8, 6);
    expect(frame(wobble, 750).rotate).toBeCloseTo(8, 6);
    // Halfway between two stops, an in-out curve is halfway between their values.
    expect(frame(wobble, 500).rotate).toBeCloseTo(0, 6);
  });

  it("left out of a stop, a field passes it by", () => {
    const pop: Animation = {
      from: { opacity: 0, scale: 0 },
      transition: linear(1000),
      via: [{ scale: 1.2, time: 0.5 }],
    };
    expect(frame(pop, 500)).toEqual({ opacity: 0.5, scale: 1.2 });
  });

  it("with a spring, are places along its way, passed past the last on its overshoot", () => {
    const spring: Animation = {
      from: { x: 0 },
      to: { x: 100 },
      transition: { bounce: 0.5, duration: 300, type: "spring" },
      via: [{ time: 0.5, x: 80 }],
    };
    const physics = springPhysics(spring.transition);
    const way = springAt(150, physics);
    const expected =
      way < 0.5 ? (way / 0.5) * 80 : 80 + ((way - 0.5) / 0.5) * 20;
    expect(frame(spring, 150).x).toBeCloseTo(expected, 6);
  });
});

describe("repeat (ADR 0012)", () => {
  const pulse = (repeat: Animation["repeat"]): Animation => ({
    from: { scale: 1 },
    repeat,
    to: { scale: 2 },
    transition: linear(100),
  });

  it("plays its count, each play from its start", () => {
    const thrice = pulse({ count: 3 });
    expect(frame(thrice, 150).scale).toBeCloseTo(1.5, 6);
    expect(frame(thrice, 250).scale).toBeCloseTo(1.5, 6);
    expect(frame(thrice, 10_000).scale).toBeCloseTo(2, 6);
  });

  it("mirrored, runs every other play back, and waits its gap", () => {
    const swing = pulse({ count: 2, gap: 50, mirror: true });
    expect(frame(swing, 120).scale).toBeCloseTo(2, 6);
    expect(frame(swing, 150 + 25).scale).toBeCloseTo(1.75, 6);
    expect(frame(swing, 10_000).scale).toBeCloseTo(1, 6);
  });

  it("back through its stops, each reached as far from the end", () => {
    const stops: Animation = {
      from: { x: 0 },
      repeat: { count: 2, mirror: true },
      to: { x: 100 },
      transition: linear(1000),
      via: [{ time: 0.2, x: 50 }],
    };
    expect(wayAt(stops, 1000 + 800)).toBeCloseTo(0.2, 6);
    expect(frame(stops, 1000 + 800).x).toBeCloseTo(50, 6);
  });

  it("left without a count, plays for ever", () => {
    const spin: Animation = {
      repeat: {},
      to: { rotate: 360 },
      transition: linear(1000),
    };
    expect(frame(spin, 100_250).rotate).toBeCloseTo(90, 4);
  });
});

describe("several animations on one element (ADR 0012)", () => {
  it("move their own fields each on its own transition", () => {
    const frameOf = frame(
      [
        { from: { opacity: 0 }, transition: linear(200) },
        { from: { y: 40 }, transition: linear(400) },
      ],
      100
    );
    expect(frameOf.opacity).toBeCloseTo(0.5, 6);
    expect(frameOf.y).toBeCloseTo(30, 6);
    expect(Object.keys(frameOf).sort()).toEqual(["opacity", "y"]);
  });

  it("on one field, the one that started last holds it; before any, the first to start", () => {
    const out = { from: { x: 0 }, to: { x: 100 }, transition: linear(100) };
    const back = {
      delay: 500,
      from: { x: 100 },
      to: { x: 0 },
      transition: linear(100),
    };
    expect(frame([back, out], 0).x).toBe(0);
    expect(frame([back, out], 300).x).toBe(100);
    expect(frame([back, out], 550).x).toBeCloseTo(50, 6);
  });
});

describe("colours, counts and words (ADR 0012)", () => {
  it("blend colours as Reanimated does, a gamma of 2.2", () => {
    expect(mixColor(BLACK, WHITE, 0)).toEqual(BLACK);
    expect(mixColor(BLACK, WHITE, 1)).toEqual(WHITE);
    expect(mixColor(BLACK, WHITE, 0.5)[0]).toBe(
      Math.round(255 * 0.5 ** (1 / 2.2))
    );
    const fill = frame(
      { from: { fill: "#000" }, transition: linear(100) },
      50,
      { fill: WHITE }
    );
    expect(fill.fill).toEqual(mixColor(BLACK, WHITE, 0.5));
  });

  it("leave a colour they cannot read as drawn", () => {
    expect(
      frame({ from: { fill: "#000" }, transition: linear(100) }, 50)
    ).toEqual({});
  });

  it("count a text's number", () => {
    expect(
      frame({ from: { count: 0 }, transition: linear(100) }, 50, {
        count: 1280,
      }).count
    ).toBeCloseTo(640, 6);
  });

  it("switch words at their stop, not blended", () => {
    const saving: Animation = {
      from: { text: "Saving" },
      to: { text: "Saved" },
      transition: linear(100),
      via: [{ text: "Almost", time: 0.5 }],
    };
    expect(frame(saving, 49).text).toBe("Saving");
    expect(frame(saving, 50).text).toBe("Almost");
    expect(frame(saving, 100).text).toBe("Saved");
  });
});
