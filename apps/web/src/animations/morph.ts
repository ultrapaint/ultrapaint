/**
 * A morph played on two frames drawn one over the other (ADR 0012): a Stage's player and the
 * presentation draw each page of a change in a frame of its own, inside a **screen** the change
 * poses as a whole (`CHANGE_SCREEN`), the two screens side by side in one parent. Once both pages
 * are drawn, each element both share is measured at rest, the old page's and the new page's, and
 * any time of the run is drawn from those measures (`morphPoseAt`) as inline styles: the old
 * element hidden, the new one moved and scaled from where the old one was to its own place, its
 * opacity, corners and fill blended, and what of the new page no pair moves faded in as the old
 * page fades out under it. Outside the change nothing is written: both pages are drawn at rest.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import { rgbaCss } from "@ultrapaint/design-document/animation-pose";
import {
  type ChangeSegment,
  changeProgressIn,
  morphOf,
} from "@ultrapaint/design-document/animation-run";
import type {
  MorphBox,
  MorphElementPose,
  MorphEnd,
  MorphMeasure,
} from "@ultrapaint/design-document/page-change";
import { morphPoseAt } from "@ultrapaint/design-document/page-change";
import { channelsOf, elementOf, type Keeper, lengthOf } from "./drawn.ts";

/**
 * Marks the element a page change poses as a whole around a frame: a screen of a Stage's player or
 * of the presentation. Two frames whose screens are side by side are drawn one over the other.
 */
export const CHANGE_SCREEN = "data-change-screen";

/** The props that mark a screen as `CHANGE_SCREEN` says. */
export const CHANGE_SCREEN_MARK = { [CHANGE_SCREEN]: "" } as const;

/** A frame drawn in a screen: its host, the shadow root it draws its page in, and the screen. */
interface Placed {
  readonly frame: string;
  readonly host: HTMLElement;
  readonly root: ShadowRoot;
  readonly screen: HTMLElement;
}

const placedOf = (frame: string): Placed | null => {
  const host = document.querySelector<HTMLElement>(
    `[data-ed-frame-host="${CSS.escape(frame)}"]`
  );
  const root = host?.shadowRoot ?? null;
  const screen = host?.closest<HTMLElement>(`[${CHANGE_SCREEN}]`) ?? null;
  return host && root && screen ? { frame, host, root, screen } : null;
};

/** A frame of each page drawn one over the other, their screens side by side; null for none. */
const overlaid = (
  oldFrames: readonly string[],
  nextFrames: readonly string[]
) => {
  for (const o of oldFrames) {
    const old = placedOf(o);
    for (const n of old ? nextFrames : []) {
      const next = placedOf(n);
      if (
        old &&
        next &&
        next.screen !== old.screen &&
        next.screen.parentElement === old.screen.parentElement
      ) {
        return { next, old };
      }
    }
  }
  return null;
};

/** An element's box in its page's own pixels from its frame's top left, the zoom taken out. */
const boxIn = (host: HTMLElement, el: HTMLElement): MorphBox => {
  const origin = host.getBoundingClientRect();
  const zoom = (host.offsetWidth > 0 && origin.width / host.offsetWidth) || 1;
  const r = el.getBoundingClientRect();
  return {
    height: r.height / zoom,
    width: r.width / zoom,
    x: (r.left - origin.left) / zoom,
    y: (r.top - origin.top) / zoom,
  };
};

/** An element of a pair as drawn at rest. */
const endOf = (host: HTMLElement, el: HTMLElement): MorphEnd => {
  const style = getComputedStyle(el);
  return {
    box: boxIn(host, el),
    fill: channelsOf(style.backgroundColor),
    opacity: style.opacity === "" ? 1 : Number(style.opacity),
    radius: lengthOf(
      style.borderTopLeftRadius,
      Math.min(el.offsetWidth, el.offsetHeight)
    ),
  };
};

/** What holds an element, out of the shadow root it is drawn in to the frame's host. */
const parentOf = (el: Element): HTMLElement | null => {
  if (el.parentElement) {
    return el.parentElement;
  }
  const root = el.parentNode;
  return root instanceof ShadowRoot && root.host instanceof HTMLElement
    ? root.host
    : null;
};

/** The elements an element holds, and those its shadow root draws. */
const childrenIn = (el: HTMLElement): HTMLElement[] =>
  [...el.children, ...(el.shadowRoot?.children ?? [])].filter(
    (c): c is HTMLElement => c instanceof HTMLElement
  );

/**
 * What of a screen no pair moves, as the morph fades it in: each element that holds a flying one,
 * up to the screen, whose fill fades (`holders`); and each element beside them, which fades whole
 * (`rest`). With nothing flying, all the screen holds is the rest.
 */
const restOf = (screen: HTMLElement, flying: readonly HTMLElement[]) => {
  const fly = new Set(flying);
  const holders = new Set<HTMLElement>();
  for (const el of flying) {
    for (let p = parentOf(el); p && p !== screen; p = parentOf(p)) {
      if (!fly.has(p)) {
        holders.add(p);
      }
    }
  }
  const rest = [screen, ...holders]
    .flatMap(childrenIn)
    .filter((c) => !(holders.has(c) || fly.has(c)));
  return { holders: [...holders], rest };
};

/** A number as a style writes it: to a ten-thousandth, under a pixel on a large element. */
const round = (n: number) => Number(n.toFixed(4)) + 0;

const CORNERS = [
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
];

/** A morph bound to its two frames, drawn at the run's times. */
export interface MorphPlaying {
  readonly draw: (time: number) => void;
  /** Whether either frame now draws its page anew, or no longer draws an element held. */
  readonly stale: () => boolean;
}

/** One element of the next page drawn flying as `p` poses it. */
const drawFlying = (k: Keeper, p: MorphElementPose) => {
  k.style("transform-origin", "0 0");
  k.style(
    "transform",
    `translate(${round(p.x)}px, ${round(p.y)}px) scale(${round(p.scaleX)}, ${round(p.scaleY)})`
  );
  k.style("opacity", String(round(p.opacity)));
  if (p.radius > 0) {
    // Drawn scaled: each corner's radius undoes the scale so that the corner shows round.
    const rx = p.radius / (Math.abs(p.scaleX) || 1);
    const ry = p.radius / (Math.abs(p.scaleY) || 1);
    for (const corner of CORNERS) {
      k.style(corner, `${round(rx)}px ${round(ry)}px`);
    }
  }
  if (p.fill) {
    k.style("background-color", rgbaCss(p.fill));
  }
};

/**
 * A change of a run played as a morph on the two frames `framesOf` gives its pages, drawn one over
 * the other, its pages read through `rootOf`, its writes kept by `keep`. Null for a change that is
 * no morph, or whose pages are not drawn one over the other.
 */
export const playMorph = (
  segment: ChangeSegment,
  framesOf: (page: string) => readonly string[],
  rootOf: (page: string) => DesignNode | null,
  keep: (el: HTMLElement) => Keeper
): MorphPlaying | null => {
  const morph = morphOf(segment, rootOf);
  const frames = morph
    ? overlaid(framesOf(morph.old), framesOf(morph.next))
    : null;
  if (!(morph && frames)) {
    return null;
  }
  const { next, old } = frames;
  // Every element measured at rest, before any is drawn.
  const found = morph.pairs.flatMap((pair) => {
    const from = elementOf(old.root, pair.from);
    const to = elementOf(next.root, pair.to);
    return from && to ? [{ from, pair, to }] : [];
  });
  const measures: MorphMeasure[] = found.map(({ from, pair, to }) => ({
    ...pair,
    next: endOf(next.host, to),
    old: endOf(old.host, from),
  }));
  const flying = new Map(found.map((f) => [f.pair.to, f.to]));
  const { holders, rest } = restOf(
    next.screen,
    found.map((f) => f.to)
  );
  const fills = holders.flatMap((el) => {
    const fill = channelsOf(getComputedStyle(el).backgroundColor);
    return fill && fill[3] > 0 ? [{ el, fill }] : [];
  });
  const filters = rest.map((el) => {
    const own = getComputedStyle(el).filter;
    return { el, own: own && own !== "none" ? `${own} ` : "" };
  });
  const held = [...found.flatMap((f) => [f.from, f.to]), ...holders, ...rest];
  const end = segment.start + segment.length;
  return {
    draw: (time) => {
      if (time < segment.start || time >= end) {
        return;
      }
      const pose = morphPoseAt(measures, changeProgressIn(segment, time));
      for (const { from } of found) {
        keep(from).style("visibility", "hidden");
      }
      for (const p of pose.pairs) {
        const el = flying.get(p.id);
        if (!el) {
          continue;
        }
        drawFlying(keep(el), p);
      }
      for (const { el, own } of filters) {
        keep(el).style("filter", `${own}opacity(${round(pose.rest)})`);
      }
      for (const { el, fill } of fills) {
        const [r, g, b, a] = fill;
        keep(el).style("background-color", rgbaCss([r, g, b, a * pose.rest]));
      }
    },
    stale: () =>
      placedOf(old.frame)?.root !== old.root ||
      placedOf(next.frame)?.root !== next.root ||
      held.some((el) => !el.isConnected),
  };
};
