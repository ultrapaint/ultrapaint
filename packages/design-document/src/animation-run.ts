/**
 * What plays as one, played (ADR 0012): an **animation** turned into its **run**, the segments it
 * plays in order, each a page and the tracks one trigger sets off there from a time of the run, and
 * the pose of every element of a segment at any time of the run. The Animations place's Stage, its
 * timeline and its player draw from here, and keep no timing of their own.
 *
 * An animation is a page's entrance (its tracks set off by the page entering), a press on a page
 * (the tracks a press of one of its elements sets off, from the press), a page's exit (its tracks
 * set off by the page leaving) or a saved animation: a start page and the presses that follow,
 * each press playing its tracks and, when the element pressed leads to another page, the leaving
 * page's exit, the page change and the next page's entrance. A run is a list of segments, the
 * pages' and the page changes', so that one passing through several pages is the same shape as
 * an entrance.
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
import {
  type Change,
  type ChangePose,
  changeLength,
  changeOfNode,
  changePoseAt,
  changeProgress,
  type PagePose,
} from "./page-change.ts";
import { childrenOf, findNode } from "./tree.ts";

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

/**
 * A saved animation, by its id in the canvas's `animations`: a start page and the presses that
 * follow, across the pages they lead to.
 */
export interface Saved {
  readonly id: string;
  readonly kind: "saved";
}

/** What plays as one: an item of the Animations place, with a Stage and a timeline. */
export type AnimationRef = Entrance | Press | Exit | Saved;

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

/** The saved animation `id`. */
export const savedOf = (id: string): Saved => ({ id, kind: "saved" });

const ENTRANCE = "entrance:";
const PRESS = "press:";
const EXIT = "exit:";
const SAVED = "saved:";

/**
 * An animation's key, as the URL and the place's list name it: `entrance:<page id>`,
 * `press:<page id>#<node id>`, `exit:<page id>` or `saved:<id>`.
 */
export const animationKey = (animation: AnimationRef): string => {
  switch (animation.kind) {
    case "entrance":
      return `${ENTRANCE}${animation.page}`;
    case "exit":
      return `${EXIT}${animation.page}`;
    case "saved":
      return `${SAVED}${animation.id}`;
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
  const saved = after(SAVED);
  if (saved !== null) {
    return savedOf(saved);
  }
  const press = after(PRESS);
  // A node's id holds no "#"; a page's could.
  const mark = press?.lastIndexOf("#") ?? -1;
  return press !== null && mark > 0 && mark < press.length - 1
    ? pressOf(press.slice(0, mark), press.slice(mark + 1))
    : null;
};

/** What sets off the tracks an animation plays on its first page: a saved one's start entering. */
export const triggerOfAnimation = (animation: AnimationRef): Trigger => {
  switch (animation.kind) {
    case "entrance":
    case "saved":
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

/** A saved animation as a run reads it: the page it starts on, by id, and its presses. */
export interface SavedPath {
  readonly presses: readonly {
    /** Ms after the part before it ends. */
    readonly after?: number | undefined;
    readonly node: string;
  }[];
  readonly start: string;
}

/** What a run reads besides the pages' trees: the saved animations, and where links lead. */
export interface RunLinks {
  /**
   * The page, by id, a link of page `page` leads to; null for back, another site, a URL no page
   * serves or a page that is not there.
   */
  readonly pageOfLink: (page: string, link: string) => string | null;
  /** The saved animation `id`; null when the canvas has none of that id. */
  readonly saved: (id: string) => SavedPath | null | undefined;
}

/** Nothing saved, and no link leading anywhere: an entrance, a press or an exit needs neither. */
export const NO_LINKS: RunLinks = {
  pageOfLink: () => null,
  saved: () => null,
};

/**
 * A press of a saved animation, on the page it is on by then: where the element pressed leads,
 * and how the page changes there.
 */
export interface PathStep {
  /** Ms after the part before it ends. */
  readonly after: number;
  /** How the page changes, when it leads to a page. */
  readonly change: Change | null;
  /** Its place in the saved animation's presses. */
  readonly index: number;
  readonly node: string;
  readonly page: string;
  /** The page it leads to; null when it stays on its page. */
  readonly to: string | null;
}

/**
 * The way a saved animation goes, the pages read through `rootOf`: its presses in order, each on
 * the page the presses before it led to. A press whose element leads somewhere that is no page
 * (back, another site) ends it: the presses after it are not reached.
 */
export const pathOf = (
  saved: SavedPath,
  rootOf: (page: string) => DesignNode | null | undefined,
  links: RunLinks
): PathStep[] => {
  const steps: PathStep[] = [];
  let page = saved.start;
  for (const [index, press] of saved.presses.entries()) {
    const root = rootOf(page);
    const node = root ? findNode(root, press.node) : undefined;
    const link = node?.link;
    const to = link ? links.pageOfLink(page, link) : null;
    steps.push({
      after: press.after ?? 0,
      change: to !== null && node ? changeOfNode(node) : null,
      index,
      node: press.node,
      page,
      to,
    });
    if (link && to === null) {
      break;
    }
    page = to ?? page;
  }
  return steps;
};

/**
 * The pages an animation passes through, in order, each once: what its Stage draws. A saved
 * animation's are read through `rootOf` and `links`.
 */
export const pagesOfAnimation = (
  animation: AnimationRef,
  rootOf: (page: string) => DesignNode | null | undefined = () => null,
  links: RunLinks = NO_LINKS
): readonly string[] => {
  if (animation.kind !== "saved") {
    return [animation.page];
  }
  const saved = links.saved(animation.id);
  if (!saved) {
    return [];
  }
  const pages = [
    saved.start,
    ...pathOf(saved, rootOf, links).flatMap((s) => (s.to ? [s.to] : [])),
  ];
  return [...new Set(pages)];
};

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

/**
 * A page change of a run: page `from` becoming page `to` once the element `node` of `from` is
 * pressed, from `start` ms of the run, for `length` ms (none for a cut).
 */
export interface ChangeSegment {
  readonly change: Change;
  readonly from: string;
  readonly kind: "change";
  readonly length: number;
  readonly node: string;
  readonly start: number;
  readonly to: string;
}

export type Segment = PageSegment | ChangeSegment;

/** A press of a saved animation on its run: when it happens, and how long after the part before. */
export interface PressMark {
  readonly after: number;
  /** When it happens, in ms of the run. */
  readonly at: number;
  /** Its place in the saved animation's presses. */
  readonly index: number;
  readonly node: string;
  readonly page: string;
}

/** An animation played: its segments in order, and how long it plays in all. */
export interface Run {
  readonly animation: AnimationRef;
  readonly length: number;
  /** The pages it passes through, in order, each once; the first is the one it starts on. */
  readonly pages: readonly string[];
  /** A saved animation's presses, each where it happens; none for another animation. */
  readonly presses: readonly PressMark[];
  readonly segments: readonly Segment[];
}

/** A part of a run: tracks a trigger sets off on a page, or a page change. */
type Part =
  | {
      /** Ms after the part before it ends. */
      readonly after: number;
      readonly kind: "page";
      readonly on: Trigger;
      readonly page: string;
      /** The press it is, of a saved animation's presses. */
      readonly press?: PathStep | undefined;
    }
  | {
      readonly change: Change;
      readonly from: string;
      readonly kind: "change";
      readonly node: string;
      readonly to: string;
    };

const LEAVING: Trigger = { kind: "leave" };

/**
 * What an animation plays, in order. An entrance, a press or an exit is its own trigger on its
 * page. A saved animation is its start page's entrance, then each press after its `after`: the
 * tracks it sets off, then, when the element pressed leads to another page, that page's exit,
 * the page change and the next page's entrance.
 */
const partsOf = (
  animation: AnimationRef,
  rootOf: (page: string) => DesignNode | null | undefined,
  links: RunLinks
): readonly Part[] => {
  if (animation.kind !== "saved") {
    return [
      {
        after: 0,
        kind: "page",
        on: triggerOfAnimation(animation),
        page: animation.page,
      },
    ];
  }
  const saved = links.saved(animation.id);
  if (!saved) {
    return [];
  }
  const parts: Part[] = [
    { after: 0, kind: "page", on: ENTERING, page: saved.start },
  ];
  for (const step of pathOf(saved, rootOf, links)) {
    parts.push({
      after: step.after,
      kind: "page",
      on: { kind: "press", node: step.node },
      page: step.page,
      press: step,
    });
    if (step.to !== null && step.change !== null) {
      parts.push(
        { after: 0, kind: "page", on: LEAVING, page: step.page },
        {
          change: step.change,
          from: step.page,
          kind: "change",
          node: step.node,
          to: step.to,
        },
        { after: 0, kind: "page", on: ENTERING, page: step.to }
      );
    }
  }
  return parts;
};

/**
 * The run of an animation, the pages read through `rootOf` and a saved animation's path through
 * `links`: each part one after another, a part of a page that moves nothing left out, a page
 * change kept even when it is a cut. Null when nothing of it plays: its pages move nothing on its
 * triggers, or are not read, or it is a saved animation the canvas does not have.
 */
export const runOf = (
  animation: AnimationRef,
  rootOf: (page: string) => DesignNode | null | undefined,
  links: RunLinks = NO_LINKS
): Run | null => {
  const segments: Segment[] = [];
  const presses: PressMark[] = [];
  const pages: string[] = [];
  let start = 0;
  for (const part of partsOf(animation, rootOf, links)) {
    if (part.kind === "change") {
      const length = changeLength(part.change);
      segments.push({ ...part, length, start });
      start += length;
      continue;
    }
    start += part.after;
    if (!pages.includes(part.page)) {
      pages.push(part.page);
    }
    if (part.press) {
      const { after, index, node, page } = part.press;
      presses.push({ after, at: start, index, node, page });
    }
    const root = rootOf(part.page);
    const tracks = root ? tracksOf(root, part.on) : [];
    if (tracks.length === 0) {
      continue;
    }
    const length = timelineLength(tracks);
    segments.push({
      kind: "page",
      length,
      on: part.on,
      page: part.page,
      start,
      tracks,
    });
    start += length;
  }
  // A saved animation plays its pages even where nothing moves: its presses still take time.
  const plays =
    segments.length > 0 || (animation.kind === "saved" && pages.length > 0);
  return plays ? { animation, length: start, pages, presses, segments } : null;
};

/** A run's segments on pages, in order: what moves elements. */
export const pageSegmentsOf = (run: Run): PageSegment[] =>
  run.segments.filter((s): s is PageSegment => s.kind === "page");

/** A run's page changes, in order. */
export const changesOf = (run: Run): ChangeSegment[] =>
  run.segments.filter((s): s is ChangeSegment => s.kind === "change");

/**
 * When a track of a segment plays in its run, in ms of the run: from its start to where its last
 * play ends (`spanEndOf`).
 */
export const inRun = (segment: PageSegment, track: Track) => ({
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
  segment: PageSegment,
  resolved: readonly Resolved[],
  time: number
): Partial<Fields> => poseAt(resolved, timeInSegment(segment, time));

/**
 * The nodes of a segment's page that nothing of it moves, outermost first: each node that neither
 * moves nor holds what moves, its children left out, so that the Stage dims them and what moves
 * stands out. What holds a moving node is kept as drawn, and so is what a moving node holds.
 */
export const stillIn = (
  segment: Pick<PageSegment, "tracks">,
  root: DesignNode
): string[] => {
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

/** The two pages of a change at the run's `time`: before it, the old page; after, the new one. */
export const changePoseIn = (
  segment: ChangeSegment,
  time: number
): ChangePose =>
  changePoseAt(
    segment.change,
    changeProgress(segment.change, time - segment.start)
  );

/** A page as a person sees it at a time of a run, and how it is drawn there. */
export interface PageInView {
  readonly page: string;
  readonly pose: PagePose;
}

const IN_PLACE: PagePose = { opacity: 1, x: 0, y: 0 };

/**
 * What a person sees of a run at `time`, as its player shows it: the page it is on, or while a
 * page changes both pages, the old one first, each posed by the change. Nothing for a run on no
 * page.
 */
export const inViewAt = (run: Run, time: number): PageInView[] => {
  let [page] = run.pages;
  for (const change of changesOf(run)) {
    if (time < change.start) {
      break;
    }
    if (time < change.start + change.length) {
      const pose = changePoseIn(change, time);
      return [
        { page: change.from, pose: pose.old },
        { page: change.to, pose: pose.next },
      ];
    }
    page = change.to;
  }
  return page === undefined ? [] : [{ page, pose: IN_PLACE }];
};
