import { assert, describe, it } from "vitest";

import type { CastShadow } from "./record.ts";
import {
  isSharp,
  offsetOf,
  reachOf,
  seenShadowOf,
  shadowColourOf,
} from "./soft-shadows.ts";

const cast = (css: string, ...seen: number[]): CastShadow => ({ css, seen });
const on = (colour: string | undefined) => () => colour;
const CARD = cast("0 4px 12px #00000033", 0.2, 0.5, 0.8, 0.5);

describe("a shadow as it is written", () => {
  it("has a colour, an offset and a reach", () => {
    const css = "0 -4px 12px 2px #00000033";
    assert.strictEqual(shadowColourOf(css), "#00000033");
    assert.deepStrictEqual(offsetOf(css), { x: 0, y: -4 });
    assert.strictEqual(reachOf(css), 18);
  });

  it("is sharp with no blur", () => {
    assert.isTrue(isSharp("4px 4px 0 #18181b"));
    assert.isFalse(isSharp(CARD.css));
  });
});

describe("what is seen of a box's shadows", () => {
  it("is the one that shows most, and every side one is seen on", () => {
    const faint = cast("0 1px 2px #0000000d", 0, 0.3, 0.5, 0.3);
    assert.deepStrictEqual(
      seenShadowOf({ cast: [faint, CARD] }, on("#ffffff")),
      {
        css: CARD.css,
        sides: [0, 1, 2, 3],
      }
    );
  });

  it("is nothing where the colour behind hides it", () => {
    assert.isUndefined(seenShadowOf({ cast: [CARD] }, on("#050505")));
    assert.isDefined(seenShadowOf({ cast: [CARD] }, on("#ffffff")));
  });

  it("is seen on the sides where it falls on another colour", () => {
    const behindAt = (side: number) => (side === 2 ? "#ffffff" : "#050505");
    assert.deepStrictEqual(seenShadowOf({ cast: [CARD] }, behindAt), {
      css: CARD.css,
      sides: [2],
    });
  });

  it("is told from what is behind by more than 4 levels of a channel", () => {
    // 2% of black over white is 5 levels, and 1.6% is 4.
    const black = cast("0 0 8px #000000", 0, 0, 0.02, 0.016);
    assert.deepStrictEqual(
      seenShadowOf({ cast: [black] }, on("#ffffff"))?.sides,
      [2]
    );
  });

  it("is what several too faint alone add up to", () => {
    const faint = cast("0 0 8px #000000", 0, 0, 0.015, 0);
    assert.isUndefined(seenShadowOf({ cast: [faint] }, on("#ffffff")));
    assert.isDefined(seenShadowOf({ cast: [faint, faint] }, on("#ffffff")));
  });

  it("is as faint as its box is drawn", () => {
    assert.isUndefined(seenShadowOf({ cast: [CARD] }, on("#ffffff"), 0.05));
  });

  it("is no more than its box, however many are drawn over each other", () => {
    const black = cast("0 6px 0 #000000", 0, 0, 1, 0);
    assert.isUndefined(
      seenShadowOf({ cast: [black, black] }, on("#ffffff"), 0.01)
    );
  });

  it("is seen over a picture, whose colour is not known", () => {
    assert.isDefined(seenShadowOf({ cast: [CARD] }, on(undefined)));
  });

  it("is as seen over a colour that lets what is not known through", () => {
    const black = cast("0 0 8px #000000", 0, 0, 0.001, 0);
    assert.isUndefined(seenShadowOf({ cast: [black] }, on("#ffffff80")));
    assert.isDefined(seenShadowOf({ cast: [CARD] }, on("#ffffff80")));
  });

  it("is nothing for a box with none", () => {
    assert.isUndefined(seenShadowOf({ cast: [] }, on("#ffffff")));
  });
});
