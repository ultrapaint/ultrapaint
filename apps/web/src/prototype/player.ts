/**
 * Plays a page's animations on its frame's own elements with Motion (ADR 0201). The page's tracks
 * become one Motion sequence, kept paused: the Prototype place's clock sets its time, so a played
 * frame and a scrubbed one are the same frame. Motion is loaded the first time a page is played,
 * so the editor pays nothing for it while the place is shut.
 */
import type { AnimationPose } from "@ultrapaint/contracts/animation";
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  curveOf,
  durationOf,
  type Pose,
  poseOf,
  springPhysics,
  type Track,
} from "@ultrapaint/design-document/animation";
import { findNode } from "@ultrapaint/design-document/tree";
import { elementsOf } from "@ultrapaint/preview-core/dom";

import type { AnimationSequence } from "motion";

type MotionModule = typeof import("motion");

let motion: Promise<MotionModule> | null = null;

/** Motion, loaded once when first needed. */
export const loadMotion = () => {
  motion ??= import("motion");
  return motion;
};

/** The shadow root a frame draws its page in. */
export const frameRoot = (frameId: string): ShadowRoot | null =>
  document.querySelector<HTMLElement>(
    `[data-ed-frame-host="${CSS.escape(frameId)}"]`
  )?.shadowRoot ?? null;

/** The element a node is drawn as in a frame, the first when it is drawn as several. */
const elementOf = (root: ParentNode, id: string): HTMLElement | null => {
  const [first] = elementsOf(id, root);
  return first instanceof HTMLElement ? first : null;
};

/**
 * The ends of each element a frame plays, as they were measured when it started: an anchor is
 * measured with every element in its designed place, which a played frame no longer is.
 */
const measured = new Map<string, Map<string, Ends>>();

interface Ends {
  readonly from: Pose;
  readonly to: Pose;
}

/** The styles Motion writes, as they were before it played, to be put back. */
interface Kept {
  /** The node's own opacity when it was kept. */
  readonly designed: number | undefined;
  readonly el: HTMLElement;
  readonly id: string;
  readonly opacity: string;
  readonly transform: string;
  readonly willChange: string;
}

/**
 * How far another element's centre is from this one's, in the page's own pixels: what an end
 * `at` that element moves by. Measured as drawn, the canvas's zoom taken out.
 */
const offsetTo = (el: HTMLElement, other: HTMLElement) => {
  const a = el.getBoundingClientRect();
  const b = other.getBoundingClientRect();
  const zoom = el.offsetWidth > 0 ? a.width / el.offsetWidth : 1;
  return {
    x: (b.left + b.width / 2 - (a.left + a.width / 2)) / (zoom || 1),
    y: (b.top + b.height / 2 - (a.top + a.height / 2)) / (zoom || 1),
  };
};

/** An end of an animation as the element is drawn there, its anchor measured. */
const measuredPose = (
  root: ParentNode,
  el: HTMLElement,
  end: AnimationPose | undefined,
  designedOpacity: number
): Pose => {
  const other = end?.at ? elementOf(root, end.at) : null;
  return poseOf(end, designedOpacity, other ? offsetTo(el, other) : undefined);
};

/**
 * The two ends of a node's animation, its anchors measured: as the frame playing it measured them,
 * or on the frame as drawn when it is not played, which is then its designed state. An end whose
 * element or anchor is not drawn is its offsets alone.
 */
export const endsOf = (
  frameId: string,
  nodeId: string,
  animation: { readonly from?: AnimationPose; readonly to?: AnimationPose },
  designedOpacity: number
): Ends => {
  const played = measured.get(frameId)?.get(nodeId);
  if (played) {
    return played;
  }
  const root = frameRoot(frameId);
  const el = root ? elementOf(root, nodeId) : null;
  if (!(root && el)) {
    return {
      from: poseOf(animation.from, designedOpacity),
      to: poseOf(animation.to, designedOpacity),
    };
  }
  return {
    from: measuredPose(root, el, animation.from, designedOpacity),
    to: measuredPose(root, el, animation.to, designedOpacity),
  };
};

/** Motion's transition for a track, placed on the sequence at its delay. */
const transitionOf = (track: Track) => {
  const t = track.animation.transition;
  const at = track.start / 1000;
  if (t.type === "spring") {
    return {
      ...springPhysics(t),
      at,
      restDelta: 0.001,
      restSpeed: 0.001,
      type: "spring" as const,
    };
  }
  if (t.type === "ease") {
    return {
      at,
      duration: durationOf(t) / 1000,
      ease: [...curveOf(t)] as [number, number, number, number],
    };
  }
  return { at, duration: 0.0001 };
};

/**
 * The opacity an element is put back with: its own style as it was when the page has not
 * changed its opacity since, otherwise the page's (none for none).
 */
const opacityAfter = (kept: Kept, opacity: number | undefined) => {
  if (opacity === kept.designed) {
    return kept.opacity;
  }
  return opacity === undefined ? "" : String(opacity);
};

/** A page's animations held on its frame, drawn at the time the clock gives. */
export interface Playing {
  /** Draws the page at `time` ms. */
  readonly draw: (time: number) => void;
  /**
   * Stops and puts every element back as it is drawn: as it was, or with the opacity the page now
   * gives it where an edit changed it while Motion held it.
   */
  readonly stop: (page: DesignNode | null) => void;
}

/** The page's animations ready to draw on a frame, or null when its elements are not drawn. */
export const playOn = async (
  frameId: string,
  page: DesignNode,
  tracks: readonly Track[]
): Promise<Playing | null> => {
  const root = frameRoot(frameId);
  if (!root || tracks.length === 0) {
    return null;
  }
  const { animate } = await loadMotion();
  const kept: Kept[] = [];
  const sequence: AnimationSequence = [];
  // A node drawn as several elements (a list's repeated row) moves as each of them.
  const found = tracks.flatMap((track) =>
    elementsOf(track.id, root).flatMap((el) =>
      el instanceof HTMLElement ? [{ el, track }] : []
    )
  );
  // Every element as designed before any is measured: an anchor is a designed place.
  for (const { el, track } of found) {
    kept.push({
      designed: findNode(page, track.id)?.opacity,
      el,
      id: track.id,
      opacity: el.style.opacity,
      transform: el.style.transform,
      willChange: el.style.willChange,
    });
    el.style.transform = "";
  }
  const ends = new Map<string, Ends>();
  for (const { el, track } of found) {
    const node = findNode(page, track.id);
    const designed = node?.opacity ?? 1;
    const from = measuredPose(root, el, track.animation.from, designed);
    const to = measuredPose(root, el, track.animation.to, designed);
    if (!ends.has(track.id)) {
      ends.set(track.id, { from, to });
    }
    sequence.push([
      el,
      {
        opacity: [from.opacity, to.opacity],
        rotate: [from.rotate, to.rotate],
        scale: [from.scale, to.scale],
        x: [from.x, to.x],
        y: [from.y, to.y],
      },
      transitionOf(track),
    ]);
  }
  const controls = animate(sequence);
  controls.pause();
  measured.set(frameId, ends);
  return {
    draw: (time) => {
      controls.time = Math.max(0, time) / 1000;
    },
    stop: (now) => {
      controls.stop();
      if (measured.get(frameId) === ends) {
        measured.delete(frameId);
      }
      for (const k of kept) {
        const opacity = now ? findNode(now, k.id)?.opacity : k.designed;
        k.el.style.transform = k.transform;
        k.el.style.opacity = opacityAfter(k, opacity);
        k.el.style.willChange = k.willChange;
      }
    },
  };
};
