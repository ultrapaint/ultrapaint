/**
 * Which image of the build is which one of the design, before anything else is known of the two
 * pages: by what they are drawn from, by their size and by their order on the page.
 */
import { isOtherPicture, isSamePicture } from "./glyph.ts";
import type { RecordedElement } from "./record.ts";

type Size = Pick<RecordedElement, "height" | "width">;

/** An image of the design and one of the build, as places in the two lists. */
type Pair = readonly [number, number];

/**
 * What two images have in common: `SAME` at most, for one picture drawn in one size. It is less by
 * one where only their whole boxes are as large, the frame of one of them being lost.
 */
const SAME = 6;
/** The least two have in common that may be one picture: any less, and they are not. */
const MAY_BE_SAME = 4;

/** Of the images in one class nothing here is told apart: each class is compared once. */
const classesOf = (images: readonly RecordedElement[]) => {
  const ids = new Map<string, number>();
  const first: RecordedElement[] = [];
  const of = images.map((e) => {
    const { at, file, shape, sign, turn } = e.glyph ?? {};
    const drawn = e.drawn ?? e;
    const key = JSON.stringify([
      [at, file, shape, sign, turn],
      [e.width, e.height, drawn.width, drawn.height],
    ]);
    const id = ids.get(key) ?? ids.size;
    if (id === ids.size) {
      ids.set(key, id);
      first.push(e);
    }
    return id;
  });
  return { first, of };
};

/** One picture on both sides that `pairs` leaves without its pair, in any order, the most alike first. */
const inAnyOrder = (
  design: readonly RecordedElement[],
  build: readonly RecordedElement[],
  pairs: readonly Pair[],
  alike: (one: number, other: number) => number
): readonly Pair[] => {
  const [ofD, ofB] = [new Set<number>(), new Set<number>()];
  for (const [one, other] of pairs) {
    ofD.add(one);
    ofB.add(other);
  }
  const free = [...build.keys()].filter((at) => !ofB.has(at));
  const left = [...design.entries()].filter(([at]) => !ofD.has(at));
  const found: Pair[] = [];
  for (const least of [SAME, SAME - 1, MAY_BE_SAME]) {
    for (const [one, { glyph }] of left) {
      const at = ofD.has(one)
        ? -1
        : free.findIndex(
            (b) =>
              alike(one, b) >= least && isSamePicture(build[b]?.glyph, glyph)
          );
      const [other] = at < 0 ? [] : free.splice(at, 1);
      if (other !== undefined) {
        found.push([one, other]);
        ofD.add(one);
      }
    }
  }
  return found;
};

/**
 * The images of the build paired with the design's, each one once, in the order of the page, with
 * as many of one picture as can be and of those the most alike in size, and then those that stand
 * in another order, the most alike first.
 */
export const pairImages = (
  design: readonly RecordedElement[],
  build: readonly RecordedElement[],
  isAsLarge: (d: Size, b: Size) => boolean
): readonly Pair[] => {
  const [D, B] = [classesOf(design), classesOf(build)];
  const known = new Int8Array(D.first.length * B.first.length).fill(-1);
  const alike = (one: number, other: number) => {
    const [ofD, ofB] = [D.of[one] as number, B.of[other] as number];
    const at = ofD * B.first.length + ofB;
    if (known[at] === -1) {
      const [drawn, built] = [D.first[ofD], B.first[ofB]] as [
        RecordedElement,
        RecordedElement,
      ];
      const isOther = isOtherPicture(built.glyph, drawn.glyph);
      const drawnAlike = isAsLarge(drawn.drawn ?? drawn, built.drawn ?? built);
      known[at] =
        (isOther ? 1 : MAY_BE_SAME) +
        (drawnAlike ? 2 : Number(isAsLarge(drawn, built)));
    }
    return known[at] as number;
  };

  // One more of the same picture counts for more than all the sizes together: one picture many
  // times over, each a little smaller, would else be paired with the next that is drawn as large.
  const many = SAME * Math.min(design.length, build.length);
  const weightOf = (one: number, other: number) => {
    const of = alike(one, other);
    return of < MAY_BE_SAME ? of : of + many;
  };

  const pairs: Pair[] = [];
  // What is the same at both ends is paired as it stands: only what is between is weighed.
  let start = 0;
  let [endD, endB] = [design.length, build.length];
  while (start < endD && start < endB && alike(start, start) === SAME) {
    pairs.push([start, start]);
    start += 1;
  }
  while (endD > start && endB > start && alike(endD - 1, endB - 1) === SAME) {
    endD -= 1;
    endB -= 1;
    pairs.push([endD, endB]);
  }
  const wide = endB - start + 1;
  const best = new Int32Array((endD - start + 1) * wide);
  for (let d = endD - 1; d >= start; d -= 1) {
    for (let b = endB - 1; b >= start; b -= 1) {
      const at = (d - start) * wide + b - start;
      best[at] = Math.max(
        best[at + wide] as number,
        best[at + 1] as number,
        (best[at + wide + 1] as number) + weightOf(d, b)
      );
    }
  }
  let [d, b] = [start, start];
  while (d < endD && b < endB) {
    const at = (d - start) * wide + b - start;
    if (best[at] === (best[at + wide + 1] as number) + weightOf(d, b)) {
      pairs.push([d, b]);
      d += 1;
      b += 1;
    } else if (best[at] === best[at + wide]) {
      d += 1;
    } else {
      b += 1;
    }
  }

  const sure = pairs.filter(([one, other]) => alike(one, other) >= MAY_BE_SAME);
  sure.push(...inAnyOrder(design, build, sure, alike));
  const [ofD, ofB] = [0, 1].map((side) => new Set(sure.map((of) => of[side])));
  return [
    ...sure,
    ...pairs.filter(([one, other]) => !(ofD?.has(one) || ofB?.has(other))),
  ];
};
