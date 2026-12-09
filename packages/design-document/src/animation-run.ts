/**
 * What plays as one, played (ADR 0012): an **animation** turned into its **run**, the segments it
 * plays in order, each a page and the tracks one trigger sets off there from a time of the run, and
 * the pose of every element of a segment at any time of the run. The Animations place's Stage, its
 * timeline and its player draw from here, and keep no timing of their own.
 *
 * An animation is a page's entrance (its tracks set off by the page entering), a press on a page
 * (the tracks a press of one of its elements sets off, from the press) or a page's exit (its tracks
 * set off by the page leaving). A run is a list of segments so that one passing through several
 * pages, a press's tracks then its page's exit, is the same shape.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  ENTERING,
  spanEndOf,
  type Track,
  type Trigger,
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

/** A press of the element `node` of page `page`: the tracks it sets off, from the press. */
export interface Press {
  readonly kind: "press";
  readonly node: string;
  readonly page: string;
}

/** A page's exit: its tracks set off by the page leaving, played before the next page shows. */
export interface Exit {
  readonly kind: "exit";
  readonly page: string;
}

/** What plays as one: an item of the Animations place, with a Stage and a timeline. */
export type AnimationRef = Entrance | Press | Exit;

/** The entrance of page `page`. */
export const entranceOf = (page: string): Entrance => ({
  kind: "entrance",
  page,
});

/** A press of the element `node` of page `page`. */
export const pressOf = (page: string, node: string): Press => ({
  kind: "press",
  node,
  page,
});

/** The exit of page `page`. */
export const exitOf = (page: string): Exit => ({ kind: "exit", page });

const ENTRANCE = "entrance:";
const PRESS = "press:";
const EXIT = "exit:";

/**
 * An animation's key, as the URL and the place's list name it: `entrance:<page id>`,
 * `press:<page id>#<node id>` or `exit:<page id>`.
 */
export const animationKey = (animation: AnimationRef): string => {
  switch (animation.kind) {
    case "entrance":
      return `${ENTRANCE}${animation.page}`;
    case "exit":
      return `${EXIT}${animation.page}`;
    default:
      return `${PRESS}${animation.page}#${animation.node}`;
  }
};

/** The animation a key names; null for a key that names none. */
export const animationOfKey = (key: string): AnimationRef | null => {
  const after = (prefix: string) =>
    key.startsWith(prefix) && key.length > prefix.length
      ? key.slice(prefix.length)
      : null;
  const entrance = after(ENTRANCE);
  if (entrance !== null) {
    return entranceOf(entrance);
  }
  const exit = after(EXIT);
  if (exit !== null) {
    return exitOf(exit);
  }
  const press = after(PRESS);
  // A node's id holds no "#"; a page's could.
  const mark = press?.lastIndexOf("#") ?? -1;
  return press !== null && mark > 0 && mark < press.length - 1
    ? pressOf(press.slice(0, mark), press.slice(mark + 1))
    : null;
};

/** What sets off the tracks an animation plays on its first page. */
export const triggerOfAnimation = (animation: AnimationRef): Trigger => {
  switch (animation.kind) {
    case "entrance":
      return ENTERING;
    case "exit":
      return { kind: "leave" };
    default:
      return { kind: "press", node: animation.node };
  }
};

/**
 * The animations of page `page`, its root `root`, as the Animations place lists them: its
 * entrance, a press for each element of it whose press sets something off, in the tree's order,
 * then its exit; each only when it moves something. A press of an element not on the page plays
 * nothing.
 */
export const animationsOfPage = (
  page: string,
  root: DesignNode
): AnimationRef[] => {
  const tracks = tracksOf(root);
  const pressed = new Set(
    tracks.flatMap((t) => (t.trigger.kind === "press" ? [t.trigger.node] : []))
  );
  const presses: Press[] = [];
  const walk = (node: DesignNode) => {
    if (pressed.has(node.id)) {
      presses.push(pressOf(page, node.id));
    }
    childrenOf(node).forEach(walk);
  };
  walk(root);
  return [
    ...(tracks.some((t) => t.trigger.kind === "enter")
      ? [entranceOf(page)]
      : []),
    ...presses,
    ...(tracks.some((t) => t.trigger.kind === "leave") ? [exitOf(page)] : []),
  ];
};

/** The pages an animation passes through, in order: what its Stage draws. */
export const pagesOfAnimation = (
  animation: AnimationRef
): readonly string[] => [animation.page];

/**
 * A stretch of a run on one page: the tracks one trigger sets off there, from `start` ms of the
 * run, each timed from it.
 */
export interface PageSegment {
  readonly kind: "page";
  /** How long its tracks play, in ms: until the last stops, a loop's first play counted. */
  readonly length: number;
  /** What sets its tracks off. */
  readonly on: Trigger;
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

/** A part of a run: a page, and what sets off the tracks it plays there. */
interface Part {
  readonly on: Trigger;
  readonly page: string;
}

/**
 * What an animation plays, in order. A press plays the tracks it sets off; once links change
 * pages, a press that follows one goes on with its page's exit and the next page's entrance.
 */
const partsOf = (animation: AnimationRef): readonly Part[] => [
  { on: triggerOfAnimation(animation), page: animation.page },
];

/**
 * The run of an animation, the pages read through `rootOf`: each part one after another, a part
 * that moves nothing left out. Null when nothing of it moves (its pages move nothing on its
 * triggers, or are not read).
 */
export const runOf = (
  animation: AnimationRef,
  rootOf: (page: string) => DesignNode | null | undefined
): Run | null => {
  const segments: Segment[] = [];
  let start = 0;
  for (const { on, page } of partsOf(animation)) {
    const root = rootOf(page);
    const tracks = root ? tracksOf(root, on) : [];
    if (tracks.length === 0) {
      continue;
    }
    const length = timelineLength(tracks);
    segments.push({ kind: "page", length, on, page, start, tracks });
    start += length;
  }
  return segments.length === 0 ? null : { animation, length: start, segments };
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
