import type { Animation } from "@ultrapaint/contracts/animation";
import { describe, expect, it } from "vitest";
import { springPhysics } from "./animation.ts";
import {
  motionCode,
  reanimatedCode,
  reanimatedDrive,
} from "./animation-code.ts";
import {
  type Designed,
  type Fields,
  type Rgba,
  resolveAnimation,
} from "./animation-pose.ts";
import { numberFormatOf } from "./number-format.ts";

const RED: Rgba = [255, 0, 0, 1];

const resolved = (
  animations: readonly Animation[],
  rest: Partial<Fields> = {}
) =>
  animations.map((a, i) =>
    resolveAnimation(a, i, {
      color: (v) => (v === "red" ? RED : undefined),
      designed: ((field) => rest[field]) as Designed,
    })
  );

const entrance: Animation = {
  delay: 120,
  from: { opacity: 0, y: 24 },
  transition: { bounce: 0.2, duration: 500, type: "spring" },
};

describe("Reanimated (ADR 0012)", () => {
  it("gives the spring its exact physics after its delay", () => {
    const { damping, stiffness } = springPhysics(entrance.transition);
    expect(
      reanimatedDrive({ delay: 120, transition: entrance.transition })
    ).toBe(
      `withDelay(120, withSpring(1, { damping: ${Number(damping.toFixed(2))}, mass: 1, stiffness: ${Number(stiffness.toFixed(2))} }))`
    );
    expect(
      reanimatedDrive({
        transition: { curve: [0.2, 0, 0, 1], duration: 300, type: "ease" },
      })
    ).toBe(
      "withTiming(1, { duration: 300, easing: Easing.bezier(0.2, 0, 0, 1) })"
    );
  });

  it("interpolates only what moves, opacity held between 0 and 1", () => {
    const code = reanimatedCode("XP ring", resolved([entrance]));
    expect(code).toContain("const xpRing = useSharedValue(0);");
    expect(code).toContain(
      "opacity: interpolate(xpRing.value, [0, 1], [0, 1], Extrapolation.CLAMP)"
    );
    expect(code).toContain(
      "{ translateY: interpolate(xpRing.value, [0, 1], [24, 0]) }"
    );
    expect(code).not.toContain("scale");
  });

  const swing: Animation = {
    repeat: { count: 3, gap: 100, mirror: true },
    to: { rotate: 10 },
    transition: { curve: [0, 0, 1, 1], duration: 1000, type: "ease" },
    via: [{ rotate: -10, time: 0.25 }],
  };
  const ease = "easing: Easing.bezier(0, 0, 1, 1)";
  const forward = `withSequence(withTiming(0.25, { duration: 250, ${ease} }), withTiming(1, { duration: 750, ${ease} }))`;

  it("eases from stop to stop, each field interpolated over its stops", () => {
    expect(reanimatedDrive({ ...swing, repeat: undefined })).toBe(forward);
    expect(reanimatedCode("Bell", resolved([swing], { rotate: 0 }))).toContain(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the code written is a template literal.
      "{ rotate: `${interpolate(bell.value, [0, 0.25, 1], [0, -10, 10])}deg` }"
    );
  });

  it("repeats mirrored, holding its gap after each play", () => {
    const back = `withSequence(withTiming(0.25, { duration: 750, ${ease} }), withTiming(0, { duration: 250, ${ease} }))`;
    const hold = (n: number) =>
      `withDelay(100, withTiming(${n}, { duration: 0 }))`;
    expect(reanimatedDrive(swing)).toBe(
      `withSequence(withRepeat(withSequence(${forward}, ${hold(1)}, ${back}, ${hold(0)}), 1), ${forward})`
    );
  });

  it("plays for ever, back to its start each time", () => {
    expect(
      reanimatedDrive({
        repeat: {},
        to: { rotate: 360 },
        transition: { type: "instant" },
      })
    ).toBe(
      "withRepeat(withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 0 })), -1)"
    );
  });

  const card = () =>
    reanimatedCode(
      "Card",
      resolved(
        [
          { from: { opacity: 0 }, transition: { duration: 200, type: "ease" } },
          {
            from: { fill: "red", rotateY: 90, x: 0 },
            perspective: 600,
            transition: { type: "spring" },
          },
          { delay: 400, to: { x: 40 }, transition: { type: "spring" } },
        ],
        { fill: [0, 0, 255, 1] }
      )
    );

  it("drives each animation on its own progress", () => {
    expect(card()).toContain("const card1 = useSharedValue(0);");
    expect(card()).toContain("const card3 = useSharedValue(0);");
  });

  it("gives a field moved by two animations to the one started last", () => {
    expect(card()).toContain(
      "{ translateX: card3.value !== 0 ? interpolate(card3.value, [0, 1], [0, 40]) : interpolate(card2.value, [0, 1], [0, 0]) }"
    );
  });

  it("blends a colour between its ends", () => {
    expect(card()).toContain(
      'backgroundColor: interpolateColor(card2.value, [0, 1], ["rgb(255, 0, 0)", "rgb(0, 0, 255)"])'
    );
  });

  it("turns in 3D through its perspective, written first", () => {
    expect(card()).toContain("{ perspective: 600 },");
  });

  it("counts in the text's own format, on the UI thread", () => {
    const code = reanimatedCode(
      "Score",
      resolved(
        [{ from: { count: 0 }, transition: { duration: 800, type: "ease" } }],
        { count: 1280 }
      ),
      { count: numberFormatOf("1,280 pts") }
    );
    expect(code).toContain(
      "const n = interpolate(score.value, [0, 1], [0, 1280]);"
    );
    expect(code).toContain('.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ",")');
    expect(code).toContain("useAnimatedProps");
  });

  const saving: Animation = {
    from: { text: "Saving" },
    to: { text: "Saved" },
    transition: { duration: 300, type: "ease" },
    via: [{ text: "Almost", time: 0.5 }],
  };

  it("switches words at each stop, the last one reached held", () => {
    expect(reanimatedCode("Status", resolved([saving]))).toContain(
      'return status.value >= 1 ? "Saved" : status.value >= 0.5 ? "Almost" : "Saving";'
    );
  });

  it("writes a count in the words that hold a number, as they write it", () => {
    const code = reanimatedCode(
      "Status",
      resolved([
        {
          from: { count: 0, text: "Saving" },
          to: { count: 1280, text: "1,280 saved" },
          transition: { duration: 300, type: "ease" },
        },
      ])
    );
    expect(code).toContain(
      "const n = interpolate(status.value, [0, 1], [0, 1280]);"
    );
    expect(code).toContain(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the code written is a template literal.
      'return status.value >= 1 ? `${written(0, ",", ".")} saved` : "Saving";'
    );
  });
});

describe("Motion (ADR 0012)", () => {
  const coin = () =>
    motionCode(
      "Coin",
      resolved([
        {
          delay: 200,
          from: { y: 0 },
          repeat: { count: 2, mirror: true },
          to: { y: 0 },
          transition: { curve: [0, 0, 1, 1], duration: 600, type: "ease" },
          via: [{ y: -40 }],
        },
      ])
    );

  it("transforms each field from its animation's progress, over its stops", () => {
    expect(coin()).toContain(
      "const coinY = useTransform(coin, [0, 0.5, 1], [0, -40, 0], { clamp: false });"
    );
    expect(coin()).toContain("<motion.div style={{ y: coinY }}></motion.div>");
  });

  it("animates the progress with its transition, its stops' times and its repeat", () => {
    expect(coin()).toContain(
      'animate(coin, [0, 0.5, 1], { duration: 0.6, ease: [0, 0, 1, 1], times: [0, 0.5, 1], repeat: 1, repeatType: "mirror", delay: 0.2 })'
    );
  });
});
