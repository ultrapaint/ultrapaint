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
  type MorphPair,
  morphPairsOf,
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
 * `press:<page id>#<node id>` (the node's id URI-encoded), `exit:<page id>` or `saved:<id>`.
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
      return `${PRESS}${animation.page}#${encodeURIComponent(animation.node)}`;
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
  // The node's id is written encoded, so the last "#" ends the page's id, which can hold one.
  const mark = press?.lastIndexOf("#") ?? -1;
  if (press === null || mark <= 0 || mark >= press.length - 1) {
    return null;
  }
  const node = decoded(press.slice(mark + 1));
  return node === null ? null : pressOf(press.slice(0, mark), node);
};

const decoded = (text: string): string | null => {
  try {
    return decodeURIComponent(text);
  } catch {
    // A "%" not followed by a code: the key names no element.
    return null;
  }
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
  /** How the page changes, when it leads to another page: none to the page it is on. */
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
      change: to !== null && to !== page && node ? changeOfNode(node) : null,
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
 * pressed, or once the presentation goes back or forward, from `start` ms of the run, for `length`
 * ms (none for a cut). `reverse` plays it from its end back to its start, `from` the page it had
 * led to: the presentation going back over it.
 */
export interface ChangeSegment {
  readonly change: Change;
  readonly from: string;
  readonly kind: "change";
  readonly length: number;
  /** The element whose press changes the page; null for back, forward or a link in a text. */
  readonly node: string | null;
  readonly reverse?: boolean | undefined;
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

/**
 * What a run is drawn from: the pages it passes through, the first the one it starts on, its
 * segments, and how long it plays in all. The presentation's run is only this (`stepRun`).
 */
export type Played = Pick<Run, "length" | "pages" | "segments">;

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
 * The tracks `on` sets off on page `page`, its root `root`, from `start` ms; null for none, and
 * for a press of an element the page does not hold, which nothing can press.
 */
const segmentAt = (
  page: string,
  on: Trigger,
  root: DesignNode | null | undefined,
  start: number
): PageSegment | null => {
  const pressable =
    root && (on.kind !== "press" || findNode(root, on.node) !== null);
  const tracks = pressable ? tracksOf(root, on) : [];
  return tracks.length === 0
    ? null
    : { kind: "page", length: timelineLength(tracks), on, page, start, tracks };
};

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
    const segment = segmentAt(part.page, part.on, rootOf(part.page), start);
    if (segment) {
      segments.push(segment);
      start += segment.length;
    }
  }
  // A saved animation plays its pages even where nothing moves: its presses still take time.
  const plays =
    segments.length > 0 || (animation.kind === "saved" && pages.length > 0);
  return plays ? { animation, length: start, pages, presses, segments } : null;
};

/** A run's segments on pages, in order: what moves elements. */
export const pageSegmentsOf = (run: Pick<Run, "segments">): PageSegment[] =>
  run.segments.filter((s): s is PageSegment => s.kind === "page");

/** A run's page changes, in order. */
export const changesOf = (run: Pick<Run, "segments">): ChangeSegment[] =>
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

/**
 * How long a segment has played when the run is at `time`: 0 before it starts, and on past its
 * length, where a track that plays for ever goes on moving and every other one holds its end.
 */
const playedIn = (segment: Segment, time: number) =>
  Math.max(time - segment.start, 0);

/** An element of a segment's page at the run's `time`: its tracks resolved on it, posed. */
export const segmentPoseAt = (
  segment: PageSegment,
  resolved: readonly Resolved[],
  time: number
): Partial<Fields> => poseAt(resolved, playedIn(segment, time));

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

/**
 * The two pages of a change at the run's `time`, `old` the page it leaves and `next` the one it
 * brings, as the change has them: before it, the old page; after, the new one. Played in reverse,
 * the change is posed as far from its start as there is left of it, so going back over a push
 * pushes the other way and its `next` is the page left.
 */
export const changePoseIn = (
  segment: ChangeSegment,
  time: number
): ChangePose => changePoseAt(segment.change, changeProgressIn(segment, time));

/**
 * How far a change of a run has gone at the run's `time`, from 0 to 1 as `changeProgress` has it:
 * played in reverse, as far from its start as there is left of it.
 */
export const changeProgressIn = (segment: ChangeSegment, time: number) => {
  const elapsed = time - segment.start;
  return changeProgress(
    segment.change,
    segment.reverse ? segment.length - elapsed : elapsed
  );
};

/**
 * A morph of a run, its pages read through `rootOf`: the page it leaves and the page it brings as
 * the link that set it goes, whichever way it plays, and the elements both pages share. Null for
 * another change, or a morph of a page that is not read.
 */
export const morphOf = (
  segment: ChangeSegment,
  rootOf: (page: string) => DesignNode | null | undefined
): { next: string; old: string; pairs: MorphPair[] } | null => {
  if (segment.change.style !== "morph") {
    return null;
  }
  const old = segment.reverse ? segment.to : segment.from;
  const next = segment.reverse ? segment.from : segment.to;
  const left = rootOf(old);
  const fresh = rootOf(next);
  return left && fresh
    ? { next, old, pairs: morphPairsOf(segment.change.pairs, left, fresh) }
    : null;
};

/** A page as a person sees it at a time of a run, and how it is drawn there. */
export interface PageInView {
  readonly page: string;
  readonly pose: PagePose;
}

const IN_PLACE: PagePose = { opacity: 1, x: 0, y: 0 };

/**
 * What a person sees of a run at `time`, as its player shows it: the page it is on, or while a
 * page changes both pages, the one drawn under first, each posed by the change: the old page under
 * the new one, and going back, the page arrived at under the one left, as the change drew them.
 * Nothing for a run on no page.
 */
export const inViewAt = (
  run: Pick<Run, "pages" | "segments">,
  time: number
): PageInView[] => {
  let [page] = run.pages;
  for (const change of changesOf(run)) {
    if (time < change.start) {
      break;
    }
    if (time < change.start + change.length) {
      const pose = changePoseIn(change, time);
      return change.reverse
        ? [
            { page: change.to, pose: pose.old },
            { page: change.from, pose: pose.next },
          ]
        : [
            { page: change.from, pose: pose.old },
            { page: change.to, pose: pose.next },
          ];
    }
    page = change.to;
  }
  return page === undefined ? [] : [{ page, pose: IN_PLACE }];
};

/**
 * What the presentation does next (ADR 0012): opens on a page; plays a press of `nodes` (the
 * element pressed and those around it, each its own press) on the page it is on; or goes from
 * page `from` to page `to`, pressed there on `nodes` or gone back or forward to, by `change`,
 * played in `reverse` going back over the change that led to `from`.
 */
export type Step =
  | { readonly kind: "open"; readonly page: string }
  | {
      readonly kind: "press";
      readonly nodes: readonly string[];
      readonly page: string;
    }
  | {
      readonly change: Change;
      readonly from: string;
      readonly kind: "go";
      /** The element whose link is followed; null going back or forward. */
      readonly node: string | null;
      readonly nodes: readonly string[];
      readonly reverse: boolean;
      readonly to: string;
    };

/** Where the last of some segments ends, or `from` when they end before it. */
const endOfAll = (segments: readonly Segment[], from: number) =>
  Math.max(from, ...segments.map((s) => s.start + s.length));

/**
 * The presentation's run gone on by `step` at `time` ms of it, the pages read through `rootOf`.
 * Opening a page plays its entrance from `time`. A press plays the tracks each element pressed
 * sets off, all from `time`, over what its page still plays (an element drawn by what started
 * last, as `playRun` draws it). Going to another page plays the press, then once its longest
 * part is over the leaving page's exit, the page change and the next page's entrance, as a saved
 * animation's press does; what the run held of other pages is let go, so a page gone back to
 * enters afresh. Null `played` is the presentation before any page.
 */
export const stepRun = (
  played: Played | null,
  step: Step,
  time: number,
  rootOf: (page: string) => DesignNode | null | undefined
): Played => {
  if (step.kind === "open") {
    const entrance = segmentAt(step.page, ENTERING, rootOf(step.page), time);
    const segments = entrance ? [entrance] : [];
    return { length: endOfAll(segments, time), pages: [step.page], segments };
  }
  const page = step.kind === "press" ? step.page : step.from;
  const root = rootOf(page);
  // What the page still plays, since it was last entered.
  const kept = (played?.segments ?? []).filter(
    (s) => s.kind === "page" && s.page === page
  );
  const presses = step.nodes.flatMap((node) => {
    const segment = segmentAt(page, { kind: "press", node }, root, time);
    return segment ? [segment] : [];
  });
  if (step.kind === "press" || step.to === page) {
    const segments = [...kept, ...presses];
    return { length: endOfAll(segments, time), pages: [page], segments };
  }
  const exit = segmentAt(page, LEAVING, root, endOfAll(presses, time));
  const start = exit ? exit.start + exit.length : endOfAll(presses, time);
  const change: ChangeSegment = {
    change: step.change,
    from: page,
    kind: "change",
    length: changeLength(step.change),
    node: step.node,
    start,
    to: step.to,
    ...(step.reverse && { reverse: true }),
  };
  const entrance = segmentAt(
    step.to,
    ENTERING,
    rootOf(step.to),
    start + change.length
  );
  const segments = [
    ...kept,
    ...presses,
    ...(exit ? [exit] : []),
    change,
    ...(entrance ? [entrance] : []),
  ];
  return {
    length: endOfAll(segments, time),
    pages: [page, step.to],
    segments,
  };
};
