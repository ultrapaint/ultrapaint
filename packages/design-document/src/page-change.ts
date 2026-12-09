/**
 * A page change (ADR 0012), pure: how one page becomes the next when a link is followed, a cut, a
 * fade, a push or a morph, posed at any progress from 0 (the old page as it was) to 1 (the new
 * page in place) without the frames before it, as a track is (`poseAt`). The Stage's player and
 * the presentation draw it from here, and the Code tab writes it from the same values.
 *
 * A morph moves the elements both pages share (`morphPairsOf`): each element of the new page that
 * one of the old page becomes is drawn from where that one was to its own place (`morphPoseAt`),
 * the one it comes from hidden, while the old page fades out and the rest of the new one fades in.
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
import { mixColor, type Rgba } from "./animation-pose.ts";
import { childrenOf } from "./tree.ts";

/** A page change with what it leaves out filled in. */
export interface Change {
  readonly direction: PushDirection;
  /** A morph's pairs set by hand: an element of the old page to one of the new, or to none. */
  readonly pairs: Readonly<Record<string, string | null>>;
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
 * until it is at 1; a fade fades the new page in over the old, which fades out; a push moves both
 * one way, the new page coming in where the old one leaves. A morph fades the old page out under
 * the new one, drawn whole: what of the new page fades in, and what flies, is the morph's own
 * pose (`morphPoseAt`).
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
    case "morph":
      return {
        next: AT_REST,
        old: { ...AT_REST, opacity: clamp01(1 - progress) },
      };
    default:
      return {
        next: { ...AT_REST, opacity: clamp01(progress) },
        old: { ...AT_REST, opacity: clamp01(1 - progress) },
      };
  }
};

/**
 * An element of the old page and the element of the new page it becomes in a morph. `within` is
 * the `to` of the nearest pair whose element on the new page holds this one's; null for none.
 */
export interface MorphPair {
  readonly from: string;
  readonly to: string;
  readonly within: string | null;
}

/** Every node of a page but the page itself, in the tree's order, by id. */
const elementsOf = (root: DesignNode): Map<string, DesignNode> => {
  const out = new Map<string, DesignNode>();
  const walk = (node: DesignNode) => {
    for (const child of childrenOf(node)) {
      out.set(child.id, child);
      walk(child);
    }
  };
  walk(root);
  return out;
};

/** A node's name and type, as two pages match them; null for a node without a name. */
const nameKey = (node: DesignNode) =>
  node.name === undefined ? null : `${node.type}\u0000${node.name}`;

/** The nodes of a page by their name and type, each held by one node of the page alone. */
const uniqueNames = (elements: Map<string, DesignNode>) => {
  const seen = new Map<string, string | null>();
  for (const node of elements.values()) {
    const key = nameKey(node);
    if (key !== null) {
      seen.set(key, seen.has(key) ? null : node.id);
    }
  }
  return seen;
};

/**
 * The elements a morph from page `left` to page `next` moves, in the new page's order, each
 * element of either page in one pair at most and the pages themselves in none. A pair set in
 * `pairs` comes first; an element set to none there is in none. Then an element of both pages
 * with the same id; then one whose name and type no other element of either page has.
 */
export const morphPairsOf = (
  pairs: Change["pairs"],
  left: DesignNode,
  next: DesignNode
): MorphPair[] => {
  const old = elementsOf(left);
  const fresh = elementsOf(next);
  const into = new Map<string, string>();
  const taken = new Set<string>();
  const unpaired = new Set<string>();
  const pair = (from: string, to: string) => {
    if (!(into.has(from) || unpaired.has(from) || taken.has(to))) {
      into.set(from, to);
      taken.add(to);
    }
  };
  for (const [from, to] of Object.entries(pairs)) {
    if (!old.has(from)) {
      continue;
    }
    if (to === null) {
      unpaired.add(from);
    } else if (fresh.has(to)) {
      pair(from, to);
    }
  }
  for (const id of old.keys()) {
    if (fresh.has(id)) {
      pair(id, id);
    }
  }
  const named = uniqueNames(fresh);
  const ownNames = uniqueNames(old);
  for (const node of old.values()) {
    const key = nameKey(node);
    const to = key === null ? null : named.get(key);
    if (key !== null && to && ownNames.get(key) === node.id) {
      pair(node.id, to);
    }
  }
  const sourceOf = new Map([...into].map(([a, b]) => [b, a]));
  const out: MorphPair[] = [];
  const walk = (node: DesignNode, within: string | null) => {
    for (const child of childrenOf(node)) {
      const source = sourceOf.get(child.id);
      if (source !== undefined) {
        out.push({ from: source, to: child.id, within });
      }
      walk(child, source === undefined ? within : child.id);
    }
  };
  walk(next, null);
  return out;
};

/** A box on a page, in the page's own pixels from the top left of the screen it is drawn in. */
export interface MorphBox {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

/** An element of a morph as it is drawn at rest: its box, and what of its look a morph blends. */
export interface MorphEnd {
  readonly box: MorphBox;
  /** Its fill; none for an element with no fill of one colour. */
  readonly fill?: Rgba | undefined;
  readonly opacity: number;
  /** Its corners' radius, in its own pixels. */
  readonly radius: number;
}

/** A pair of a morph with both its elements as they are drawn at rest. */
export interface MorphMeasure extends MorphPair {
  readonly next: MorphEnd;
  readonly old: MorphEnd;
}

/**
 * An element of the new page as a morph draws it: moved by `x`, `y` and then scaled from its own
 * top left, as drawn inside what holds it, so that its box lands where the morph has it; and its
 * look. `radius` is the radius it shows, before its scale.
 */
export interface MorphElementPose {
  readonly fill?: Rgba | undefined;
  readonly id: string;
  readonly opacity: number;
  readonly radius: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly x: number;
  readonly y: number;
}

/** A morph at a progress: how far the rest of the new page has faded in, and each pair. */
export interface MorphPose {
  readonly pairs: readonly MorphElementPose[];
  /** The opacity of what of the new page no pair moves, from 0 to 1. */
  readonly rest: number;
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/** A scale and an offset along one axis: a point at `p` drawn at `scale * p + offset`. */
interface AxisMap {
  readonly offset: number;
  readonly scale: number;
}

const SAME: AxisMap = { offset: 0, scale: 1 };

/**
 * A morph's pairs at `progress` (0 to 1, a spring's past 1 too), measured in `measures` in the new
 * page's order. Each pair's box is drawn between the old element's and its own, its opacity,
 * radius and fill between both, all from the progress alone: a morph seeks any progress, and is
 * run back by its progress going back. An element inside another pair's is posed inside it, so
 * that what holds it moving does not move it twice.
 */
export const morphPoseAt = (
  measures: readonly MorphMeasure[],
  progress: number
): MorphPose => {
  const look = clamp01(progress);
  const drawn = new Map<string, { x: AxisMap; y: AxisMap }>();
  const pairs = measures.map((m): MorphElementPose => {
    const own = m.next.box;
    const at = {
      height: lerp(m.old.box.height, own.height, progress),
      width: lerp(m.old.box.width, own.width, progress),
      x: lerp(m.old.box.x, own.x, progress),
      y: lerp(m.old.box.y, own.y, progress),
    };
    // Where the page has the element drawn: its box at rest onto the box it is at now.
    const axis = (
      to: number,
      size: number,
      from: number,
      ownSize: number
    ): AxisMap => {
      const scale = ownSize > 0 ? size / ownSize : 1;
      return { offset: to - scale * from, scale };
    };
    const page = {
      x: axis(at.x, at.width, own.x, own.width),
      y: axis(at.y, at.height, own.y, own.height),
    };
    drawn.set(m.to, page);
    const holder = m.within === null ? null : drawn.get(m.within);
    // Inside its holder, which draws it with the holder's own move: that move taken out.
    const inside = (mine: AxisMap, theirs: AxisMap = SAME): AxisMap => {
      const scale = theirs.scale === 0 ? 1 : theirs.scale;
      return {
        offset: (mine.offset - theirs.offset) / scale,
        scale: mine.scale / scale,
      };
    };
    const x = inside(page.x, holder?.x);
    const y = inside(page.y, holder?.y);
    // A CSS move and scale from the element's own top left.
    return {
      fill:
        m.old.fill && m.next.fill
          ? mixColor(m.old.fill, m.next.fill, look)
          : undefined,
      id: m.to,
      opacity: clamp01(lerp(m.old.opacity, m.next.opacity, look)),
      radius: Math.max(lerp(m.old.radius, m.next.radius, look), 0),
      scaleX: x.scale,
      scaleY: y.scale,
      x: plain(x.offset - own.x * (1 - x.scale)),
      y: plain(y.offset - own.y * (1 - y.scale)),
    };
  });
  return { pairs, rest: look };
};
