/**
 * What of two records counts (ADR 0017): a build and its design are compared on what each page
 * shows, and both may hold more than that, as a closed section or a menu waiting beside the page
 * does. The texts `record.ts` says nobody sees, and the boxes hidden with them, are taken out of
 * both here before anything is paired, but for one the other side shows, where it may be compared.
 * Pure.
 */

import type { RecordedElement } from "./record.ts";

/** The two records with what counts for nothing left out. */
export interface SeenRecords {
  /** The design's layers left out, which the build owes nothing for. */
  readonly away: ReadonlySet<string>;
  readonly build: readonly RecordedElement[];
  readonly design: readonly RecordedElement[];
}

/** How many times each text is seen. */
const seenTexts = (records: readonly RecordedElement[]) => {
  const counts = new Map<string, number>();
  for (const { text, unseen } of records) {
    if (text !== "" && unseen === undefined) {
      counts.set(text, (counts.get(text) ?? 0) + 1);
    }
  }
  return counts;
};

/**
 * The elements of `mine` whose words are hidden: unseen, and not what `theirs` shows more times
 * than `mine` does. Words the other side does show are compared as any others are: a list the
 * design cuts at its last row and the build scrolls. Those unseen as `always` says never are.
 */
const hiddenTexts = (
  mine: readonly RecordedElement[],
  theirs: readonly RecordedElement[],
  always?: RecordedElement["unseen"]
) => {
  const own = seenTexts(mine);
  const others = seenTexts(theirs);
  const hidden = new Set<number>();
  for (const [i, { text, unseen }] of mine.entries()) {
    if (unseen === undefined || text === "") {
      continue;
    }
    const shown = own.get(text) ?? 0;
    if (unseen === always || shown >= (others.get(text) ?? 0)) {
      hidden.add(i);
    } else {
      own.set(text, shown + 1);
    }
  }
  return hidden;
};

/** The elements of a record that go with its `hidden` words: all of a box none of which is seen. */
const goneWith = (
  records: readonly RecordedElement[],
  hidden: ReadonlySet<number>
) => {
  const isAway = records.map(
    (e, i) =>
      (e.clipped === true || e.width === 0 || e.height === 0) &&
      (e.text === "" || hidden.has(i))
  );
  const holdsHidden = records.map((_, i) => hidden.has(i));
  for (let i = records.length - 1; i > 0; i -= 1) {
    const parent = records[i]?.parent ?? -1;
    if (parent >= 0) {
      isAway[parent] &&= isAway[i] === true;
      holdsHidden[parent] ||= holdsHidden[i] === true;
    }
  }
  const gone = new Set<number>();
  for (const [i, { parent }] of records.entries()) {
    if (parent >= 0 && (gone.has(parent) || (isAway[i] && holdsHidden[i]))) {
      gone.add(i);
    }
  }
  return gone;
};

/** A record without its `hidden` words, nor the elements `gone` with them. */
const withoutThem = (
  records: readonly RecordedElement[],
  hidden: ReadonlySet<number>,
  gone: ReadonlySet<number>
) => {
  const places = new Map<number, number>([[-1, -1]]);
  const kept: RecordedElement[] = [];
  for (const [i, e] of records.entries()) {
    if (gone.has(i)) {
      continue;
    }
    places.set(i, kept.length);
    const { words, ...wordless } = e;
    kept.push({
      ...(hidden.has(i) ? { ...wordless, text: "" } : e),
      parent: places.get(e.parent) ?? -1,
    });
  }
  return kept;
};

/** What of the `design` and the `build` counts when the two are compared. */
export const seenRecordsOf = (
  design: readonly RecordedElement[],
  build: readonly RecordedElement[]
): SeenRecords => {
  const [hiddenOfDesign, hiddenOfBuild] = [
    hiddenTexts(design, build),
    hiddenTexts(build, design, "surely"),
  ];
  const [goneOfDesign, goneOfBuild] = [
    goneWith(design, hiddenOfDesign),
    goneWith(build, hiddenOfBuild),
  ];
  return {
    away: new Set([...goneOfDesign].flatMap((i) => design[i]?.id ?? [])),
    build: withoutThem(build, hiddenOfBuild, goneOfBuild),
    design: withoutThem(design, hiddenOfDesign, goneOfDesign),
  };
};
