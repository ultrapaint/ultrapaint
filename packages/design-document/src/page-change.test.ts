import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { springPhysics, springSettleMs } from "./animation.ts";
import {
  CUT,
  changeLength,
  changeOf,
  changePoseAt,
  changeProgress,
  type MorphMeasure,
  morphPairsOf,
  morphPoseAt,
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

/** A page of `children`, each `[id, type, name?, children?]`. */
type Spec = readonly [string, string, (string | undefined)?, Spec[]?];
const nodeOf = ([id, type, name, children]: Spec): DesignNode =>
  ({
    children: (children ?? []).map(nodeOf),
    id,
    type,
    ...(name !== undefined && { name }),
  }) as DesignNode;
const pageOf = (...children: Spec[]): DesignNode =>
  nodeOf(["root", "page", undefined, children]);

describe("morphPairsOf", () => {
  const list = pageOf(
    ["card", "column", "Card", [["photo", "image", "Photo"]]],
    ["title", "text", "Title"],
    ["price", "text", "Price"],
    ["price-2", "text", "Price"]
  );
  const detail = pageOf(
    ["hero", "column", "Hero", [["big", "image", "Photo"]]],
    ["title", "text", "Heading"],
    ["price", "text", "Cost"],
    ["p", "text", "Price"]
  );

  it("pairs the elements with the same id, then a name and type unique on both pages, the pages themselves left out", () => {
    expect(morphPairsOf({}, list, detail)).toEqual([
      { from: "photo", to: "big", within: null },
      { from: "title", to: "title", within: null },
      { from: "price", to: "price", within: null },
    ]);
  });

  it("skips a name and type two elements of a page share", () => {
    const pairs = morphPairsOf({}, list, detail);
    expect(pairs.some((p) => p.to === "p")).toBe(false);
  });

  it("does not pair a name across types", () => {
    const left = pageOf(["a", "text", "Photo"]);
    const right = pageOf(["b", "image", "Photo"]);
    expect(morphPairsOf({}, left, right)).toEqual([]);
  });

  it("takes a pair set on the link over the matching, each element in one pair", () => {
    expect(
      morphPairsOf({ card: "hero", photo: "title" }, list, detail)
    ).toEqual([
      { from: "card", to: "hero", within: null },
      { from: "photo", to: "title", within: null },
      { from: "price", to: "price", within: null },
    ]);
  });

  it("breaks a match paired to none, and ignores a pair to an element neither page has", () => {
    expect(
      morphPairsOf({ ghost: "hero", price: null, title: "gone" }, list, detail)
    ).toEqual([
      { from: "photo", to: "big", within: null },
      { from: "title", to: "title", within: null },
    ]);
  });

  it("names the pair whose next element holds another's, in the next page's order", () => {
    expect(morphPairsOf({ card: "hero" }, list, detail)).toEqual([
      { from: "card", to: "hero", within: null },
      { from: "photo", to: "big", within: "hero" },
      { from: "title", to: "title", within: null },
      { from: "price", to: "price", within: null },
    ]);
  });
});

describe("a morph's pose", () => {
  const morph = changeOf({
    style: "morph",
    transition: { curve: [0, 0, 1, 1], duration: 400, type: "ease" },
  });

  it("fades the old page out under the new one, which is drawn whole", () => {
    expect(changePoseAt(morph, 0.25)).toEqual({
      next: { opacity: 1, x: 0, y: 0 },
      old: { opacity: 0.75, x: 0, y: 0 },
    });
  });

  const card: MorphMeasure = {
    from: "card",
    next: {
      box: { height: 200, width: 400, x: 0, y: 100 },
      fill: [0, 0, 255, 1],
      opacity: 1,
      radius: 0,
    },
    old: {
      box: { height: 100, width: 100, x: 20, y: 20 },
      fill: [255, 0, 0, 1],
      opacity: 0.5,
      radius: 16,
    },
    to: "hero",
    within: null,
  };

  it("draws each shared element from where the old one was to its own place, its look between both", () => {
    const start = morphPoseAt([card], 0);
    expect(start.rest).toBe(0);
    expect(start.pairs[0]).toMatchObject({
      fill: [255, 0, 0, 1],
      id: "hero",
      opacity: 0.5,
      radius: 16,
      scaleX: 0.25,
      scaleY: 0.5,
      x: 20,
      y: -80,
    });
    const half = morphPoseAt([card], 0.5);
    expect(half.rest).toBe(0.5);
    expect(half.pairs[0]).toMatchObject({
      fill: [186, 0, 186, 1],
      opacity: 0.75,
      radius: 8,
      scaleX: 0.625,
      scaleY: 0.75,
      x: 10,
      y: -40,
    });
    expect(morphPoseAt([card], 1).pairs[0]).toMatchObject({
      scaleX: 1,
      scaleY: 1,
      x: 0,
      y: 0,
    });
  });

  it("draws an element inside another shared one as it lands, whatever its holder does", () => {
    const photo: MorphMeasure = {
      from: "photo",
      next: {
        box: { height: 100, width: 400, x: 0, y: 100 },
        opacity: 1,
        radius: 0,
      },
      old: {
        box: { height: 50, width: 100, x: 20, y: 20 },
        opacity: 1,
        radius: 0,
      },
      to: "big",
      within: "hero",
    };
    const [, inner] = morphPoseAt([card, photo], 0).pairs;
    // The holder draws its box at (20, 20) scaled 0.25 × 0.5: the photo's own place, (0, 100),
    // lands at (20, 20) with it, 100 × 50. Its own pose undoes nothing more.
    expect(inner).toMatchObject({ scaleX: 1, scaleY: 1, x: 0, y: 0 });
    const [, half] = morphPoseAt([card, photo], 0.5).pairs;
    expect(half?.scaleX).toBeCloseTo(1);
  });

  it("is seekable at any progress and run back the same, a spring passing its end", () => {
    expect(morphPoseAt([card], 0.3)).toEqual(morphPoseAt([card], 0.3));
    const over = morphPoseAt([card], 1.1);
    expect(over.rest).toBe(1);
    expect(over.pairs[0]?.scaleX).toBeGreaterThan(1);
  });
});
