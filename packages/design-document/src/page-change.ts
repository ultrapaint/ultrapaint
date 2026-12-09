/**
 * A page change (ADR 0012), pure: how one page becomes the next when a link is followed, a cut, a
 * fade, a push or a morph, posed at any progress from 0 (the old page as it was) to 1 (the new
 * page in place) without the frames before it, as a track is (`poseAt`). The Stage's player and
 * the presentation draw it from here, and the Code tab writes it from the same values.
 *
 * A morph moves the elements both pages share; until those are matched it changes the pages as a
 * fade does.
 */
import type {
  PageChange,
  PageChangeStyle,
  PushDirection,
  Transition,
} from "@ultrapaint/contracts/animation";
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  bezierAt,
  curveOf,
  durationOf,
  springAt,
  springPhysics,
  transitionLength,
} from "./animation.ts";

/** A page change with what it leaves out filled in. */
export interface Change {
  readonly direction: PushDirection;
  readonly pairs: Readonly<Record<string, string>>;
  readonly style: PageChangeStyle;
  readonly transition: Transition;
}

/** What a change moves with when its transition is left out: an ease of 400 ms. */
export const DEFAULT_CHANGE_TRANSITION: Transition = { type: "ease" };

/** The way a push goes when it says none: forward, the new page in from the right. */
export const DEFAULT_PUSH: PushDirection = "left";

/** A cut: the next page at once. */
export const CUT: Change = {
  direction: DEFAULT_PUSH,
  pairs: {},
  style: "cut",
  transition: { type: "instant" },
};

/** A page change as it plays, what it leaves out filled in; a cut for none. */
export const changeOf = (change: PageChange | undefined): Change =>
  change === undefined || change.style === "cut"
    ? CUT
    : {
        direction: change.direction ?? DEFAULT_PUSH,
        pairs: change.pairs ?? {},
        style: change.style,
        transition: change.transition ?? DEFAULT_CHANGE_TRANSITION,
      };

/**
 * The change a node's link plays: its `pageChange`, a cut when it has none. Only a node's own link
 * changes a page so: words that link inside a text cut.
 */
export const changeOfNode = (node: DesignNode): Change =>
  changeOf(node.pageChange);

/** How long a change plays, in ms: a spring until it settles, a cut none. */
export const changeLength = (change: Change) =>
  change.style === "cut" ? 0 : transitionLength(change.transition);

/**
 * How far a change has gone `elapsed` ms after it starts, from 0 to 1 along its transition: a
 * spring may pass 1 on its way, an ease follows its curve, an instant and a cut are at 1 at once.
 */
export const changeProgress = (change: Change, elapsed: number) => {
  const t = change.transition;
  if (change.style === "cut" || t.type === "instant") {
    return elapsed >= 0 ? 1 : 0;
  }
  if (elapsed <= 0) {
    return 0;
  }
  if (t.type === "spring") {
    return springAt(elapsed, springPhysics(t));
  }
  return bezierAt(elapsed / Math.max(durationOf(t), 1), curveOf(t));
};

/**
 * How one of the two pages is drawn during a change: its opacity, and how far it is moved, in
 * widths (`x`) and heights (`y`) of the viewport.
 */
export interface PagePose {
  readonly opacity: number;
  readonly x: number;
  readonly y: number;
}

const AT_REST: PagePose = { opacity: 1, x: 0, y: 0 };

/** The two pages of a change at a progress, the new one drawn over the old. */
export interface ChangePose {
  readonly next: PagePose;
  readonly old: PagePose;
}

/** Where a push moves each page per unit of progress, by its direction. */
const PUSH_AXIS: Record<PushDirection, { x: number; y: number }> = {
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
};

const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);

/** A distance without a sign on its zero: -0 is drawn and compared as 0. */
const plain = (n: number) => n + 0;

/**
 * The old page and the new at `progress` (0 to 1, a spring's past 1 too). A cut shows the old page
 * until it is at 1; a fade (and a morph, for now) fades the new page in over the old, which fades
 * out; a push moves both one way, the new page coming in where the old one leaves.
 */
export const changePoseAt = (change: Change, progress: number): ChangePose => {
  switch (change.style) {
    case "cut":
      return progress >= 1
        ? { next: AT_REST, old: { ...AT_REST, opacity: 0 } }
        : { next: { ...AT_REST, opacity: 0 }, old: AT_REST };
    case "push": {
      const axis = PUSH_AXIS[change.direction];
      return {
        next: {
          opacity: 1,
          x: plain(axis.x * (progress - 1)),
          y: plain(axis.y * (progress - 1)),
        },
        old: {
          opacity: 1,
          x: plain(axis.x * progress),
          y: plain(axis.y * progress),
        },
      };
    }
    default:
      return {
        next: { ...AT_REST, opacity: clamp01(progress) },
        old: { ...AT_REST, opacity: clamp01(1 - progress) },
      };
  }
};
