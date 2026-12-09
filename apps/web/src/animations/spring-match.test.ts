import {
  type SpringPhysics,
  springAt,
  springPhysics,
} from "@ultrapaint/design-document/animation";
import { spring } from "motion";
import { describe, expect, it } from "vitest";

/**
 * Reanimated's `withSpring` from rest, as its `springUtils` computes each frame (Reanimated is a
 * React Native library, not installed here): underdamped below a damping ratio of 1, critically
 * damped from 1 up, with `x0 = to - from` and no starting velocity.
 */
const reanimatedAt = (
  ms: number,
  { damping, mass, stiffness }: SpringPhysics,
  from: number,
  to: number
) => {
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const omega0 = Math.sqrt(stiffness / mass);
  const x0 = to - from;
  const t = ms / 1000;
  if (zeta < 1) {
    const omega1 = omega0 * Math.sqrt(1 - zeta ** 2);
    const envelope = Math.exp(-zeta * omega0 * t);
    return (
      to -
      envelope *
        (Math.sin(omega1 * t) * ((zeta * omega0 * x0) / omega1) +
          x0 * Math.cos(omega1 * t))
    );
  }
  return to - Math.exp(-omega0 * t) * (x0 + omega0 * x0 * t);
};

const SPRINGS = [
  { bounce: 0, duration: 300 },
  { bounce: 0.25, duration: 520 },
  { bounce: 0.6, duration: 800 },
  { bounce: 1, duration: 400 },
];

/**
 * The spring the editor plays (Motion, given the physics) and the spring the app plays
 * (Reanimated's `withSpring`, given the same physics) draw one curve: an animation tuned here
 * moves the same in the app (ADR 0012).
 */
describe("a spring in Motion and in Reanimated", () => {
  it.each(SPRINGS)(
    "draws the same curve at bounce $bounce, $duration ms",
    (knobs) => {
      const physics = springPhysics({ ...knobs, type: "spring" });
      const motion = spring({
        ...physics,
        keyframes: [0, 100],
        restDelta: 0.0001,
        restSpeed: 0.0001,
      });
      for (let t = 0; t <= 2000; t += 10) {
        expect(motion.next(t).value).toBeCloseTo(
          reanimatedAt(t, physics, 0, 100),
          3
        );
      }
    }
  );

  it.each(SPRINGS)(
    "is drawn on the timeline as both draw it at bounce $bounce",
    (knobs) => {
      const physics = springPhysics({ ...knobs, type: "spring" });
      for (let t = 0; t <= 2000; t += 10) {
        expect(springAt(t, physics, 0, 100)).toBeCloseTo(
          reanimatedAt(t, physics, 0, 100),
          6
        );
      }
    }
  );

  it("matches Motion's own reading of a visualDuration", () => {
    const knobs = { bounce: 0.3, duration: 450 };
    const physics = springPhysics({ ...knobs, type: "spring" });
    const motion = spring({
      bounce: knobs.bounce,
      keyframes: [0, 100],
      restDelta: 0.0001,
      restSpeed: 0.0001,
      visualDuration: knobs.duration / 1000,
    });
    for (let t = 0; t <= 2000; t += 10) {
      expect(motion.next(t).value).toBeCloseTo(springAt(t, physics, 0, 100), 3);
    }
  });
});
