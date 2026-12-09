import { describe, expect, it } from "vitest";
import { springPhysics, springSettleMs } from "./animation.ts";
import {
  CUT,
  changeLength,
  changeOf,
  changePoseAt,
  changeProgress,
} from "./page-change.ts";

const linear = { curve: [0, 0, 1, 1], duration: 200, type: "ease" } as const;

describe("changeOf", () => {
  it("is a cut for a node with none, or one that says cut", () => {
    expect(changeOf(undefined)).toEqual(CUT);
    expect(changeOf({ style: "cut", transition: linear })).toEqual(CUT);
  });

  it("fills in an ease of its own and a push forward where they are left out", () => {
    expect(changeOf({ style: "push" })).toEqual({
      direction: "left",
      pairs: {},
      style: "push",
      transition: { type: "ease" },
    });
  });
});

describe("changeLength", () => {
  it("is none for a cut, an ease's duration, and a spring until it settles", () => {
    expect(changeLength(CUT)).toBe(0);
    expect(changeLength(changeOf({ style: "fade" }))).toBe(400);
    const spring = { bounce: 0.3, duration: 500, type: "spring" } as const;
    expect(changeLength(changeOf({ style: "fade", transition: spring }))).toBe(
      springSettleMs(springPhysics(spring))
    );
  });
});

describe("changeProgress", () => {
  const fade = changeOf({ style: "fade", transition: linear });

  it("follows its transition from 0 to 1, seeking any time without the frames before it", () => {
    expect(changeProgress(fade, -10)).toBe(0);
    expect(changeProgress(fade, 50)).toBeCloseTo(0.25);
    expect(changeProgress(fade, 150)).toBeCloseTo(0.75);
    expect(changeProgress(fade, 200)).toBe(1);
  });

  it("is at its end at once for a cut and an instant", () => {
    expect(changeProgress(CUT, 0)).toBe(1);
    const instant = changeOf({
      style: "fade",
      transition: { type: "instant" },
    });
    expect(changeProgress(instant, 0)).toBe(1);
  });

  it("passes its end on a spring that bounces", () => {
    const spring = changeOf({
      style: "push",
      transition: { bounce: 0.5, duration: 400, type: "spring" },
    });
    const peak = Math.max(
      ...Array.from({ length: 60 }, (_, i) => changeProgress(spring, i * 16))
    );
    expect(peak).toBeGreaterThan(1);
  });
});

describe("changePoseAt", () => {
  it("shows the old page of a cut until it is done, then the new one", () => {
    expect(changePoseAt(CUT, 0.5)).toEqual({
      next: { opacity: 0, x: 0, y: 0 },
      old: { opacity: 1, x: 0, y: 0 },
    });
    expect(changePoseAt(CUT, 1)).toEqual({
      next: { opacity: 1, x: 0, y: 0 },
      old: { opacity: 0, x: 0, y: 0 },
    });
  });

  it("fades the new page in over the old one, which fades out", () => {
    expect(changePoseAt(changeOf({ style: "fade" }), 0.25)).toEqual({
      next: { opacity: 0.25, x: 0, y: 0 },
      old: { opacity: 0.75, x: 0, y: 0 },
    });
  });

  it("changes the pages of a morph as a fade while nothing of them is matched", () => {
    expect(changePoseAt(changeOf({ style: "morph" }), 0.4)).toEqual(
      changePoseAt(changeOf({ style: "fade" }), 0.4)
    );
  });

  it("pushes both pages the way it says, the new one coming in where the old one leaves", () => {
    const at = (direction: "left" | "right" | "up" | "down") =>
      changePoseAt(changeOf({ direction, style: "push" }), 0.5);
    expect(at("left")).toEqual({
      next: { opacity: 1, x: 0.5, y: 0 },
      old: { opacity: 1, x: -0.5, y: 0 },
    });
    expect(at("right")).toEqual({
      next: { opacity: 1, x: -0.5, y: 0 },
      old: { opacity: 1, x: 0.5, y: 0 },
    });
    expect(at("up")).toEqual({
      next: { opacity: 1, x: 0, y: 0.5 },
      old: { opacity: 1, x: 0, y: -0.5 },
    });
    expect(at("down")).toEqual({
      next: { opacity: 1, x: 0, y: -0.5 },
      old: { opacity: 1, x: 0, y: 0.5 },
    });
  });

  it("has the new page in place at the end of a push, and the old one off screen", () => {
    expect(changePoseAt(changeOf({ style: "push" }), 1)).toEqual({
      next: { opacity: 1, x: 0, y: 0 },
      old: { opacity: 1, x: -1, y: 0 },
    });
  });
});
