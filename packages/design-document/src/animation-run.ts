/**
 * What plays as one, played (ADR 0012): an **animation** turned into its **run**, the segments it
 * plays in order, each a page and the tracks that play there from a time of the run, and the pose
 * of every element of a segment at any time of the run. The Animations place's Stage, its
 * timeline and its player draw from here, and keep no timing of their own.
 *
 * An animation is a page's entrance for now: its page's tracks, played as the page starts. A run
 * is a list of segments so that one passing through several pages is the same shape.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  spanEndOf,
  type Track,
  timelineLength,
  tracksOf,
} from "./animation.ts";
import { type Fields, poseAt, type Resolved } from "./animation-pose.ts";
import { childrenOf } from "./tree.ts";

/** A page's entrance: its tracks, played as the page starts. `page` is the page's id. */
export interface Entrance {
  readonly kind: "entrance";
  readonly page: string;
}

/** What plays as one: an item of the Animations place, with a Stage and a timeline. */
export type AnimationRef = Entrance;

/** The entrance of page `page`. */
export const entranceOf = (page: string): Entrance => ({
  kind: "entrance",
  page,
});

const ENTRANCE = "entrance:";

/** An animation's key, as the URL and the place's list name it: `entrance:<page id>`. */
export const animationKey = (animation: AnimationRef): string =>
  `${ENTRANCE}${animation.page}`;

/** The animation a key names; null for a key that names none. */
export const animationOfKey = (key: string): AnimationRef | null =>
  key.startsWith(ENTRANCE) && key.length > ENTRANCE.length
    ? entranceOf(key.slice(ENTRANCE.length))
    : null;

/** The pages an animation passes through, in order: what its Stage draws. */
export const pagesOfAnimation = (
  animation: AnimationRef
): readonly string[] => [animation.page];

/** A stretch of a run on one page: the tracks that play there, from `start` ms of the run. */
export interface PageSegment {
  readonly kind: "page";
  /** How long its tracks play, in ms: until the last stops, a loop's first play counted. */
  readonly length: number;
  readonly page: string;
  readonly start: number;
  /** In the order they start, as the page's timeline lists them (`tracksOf`). */
  readonly tracks: readonly Track[];
}

export type Segment = PageSegment;

/** An animation played: its segments in order, and how long it plays in all. */
export interface Run {
  readonly animation: AnimationRef;
  readonly length: number;
  readonly segments: readonly Segment[];
}

/**
 * The run of an animation, the pages read through `rootOf`: null when nothing of it moves (its
 * page moves nothing, or is not read).
 */
export const runOf = (
  animation: AnimationRef,
  rootOf: (page: string) => DesignNode | null | undefined
): Run | null => {
  const root = rootOf(animation.page);
  const tracks = root ? tracksOf(root) : [];
  if (tracks.length === 0) {
    return null;
  }
  const length = timelineLength(tracks);
  return {
    animation,
    length,
    segments: [
      { kind: "page", length, page: animation.page, start: 0, tracks },
    ],
  };
};

/**
 * When a track of a segment plays in its run, in ms of the run: from its start to where its last
 * play ends (`spanEndOf`).
 */
export const inRun = (segment: Segment, track: Track) => ({
  end: segment.start + spanEndOf(track),
  start: segment.start + track.start,
});

/**
 * Where a segment's tracks are when the run is at `time`, in ms from the segment's start: at its
 * start before it plays, at its end once it is over.
 */
export const timeInSegment = (segment: Segment, time: number) =>
  Math.min(Math.max(time - segment.start, 0), segment.length);

/** An element of a segment's page at the run's `time`: its tracks resolved on it, posed. */
export const segmentPoseAt = (
  segment: Segment,
  resolved: readonly Resolved[],
  time: number
): Partial<Fields> => poseAt(resolved, timeInSegment(segment, time));

/**
 * The nodes of a segment's page that nothing of it moves, outermost first: each node that neither
 * moves nor holds what moves, its children left out, so that the Stage dims them and what moves
 * stands out. What holds a moving node is kept as drawn, and so is what a moving node holds.
 */
export const stillIn = (segment: Segment, root: DesignNode): string[] => {
  const moving = new Set(segment.tracks.map((t) => t.id));
  const out: string[] = [];
  const holdsMoving = (node: DesignNode): boolean =>
    moving.has(node.id) || childrenOf(node).some(holdsMoving);
  const visit = (node: DesignNode) => {
    if (moving.has(node.id)) {
      return;
    }
    if (!holdsMoving(node)) {
      out.push(node.id);
      return;
    }
    for (const child of childrenOf(node)) {
      visit(child);
    }
  };
  visit(root);
  return out;
};
