/**
 * The Animations place's clock (ADR 0012): one time, in ms from the start of the animation its
 * timeline plays, that every frame of it is drawn from. Playing moves it, a scrub or a step sets it; Motion only draws
 * the page at it, so a paused frame is exactly the frame played through.
 */
import { FRAME_MS } from "@ultrapaint/design-document/animation";
import { create } from "zustand";

export const SPEEDS = [0.1, 0.25, 0.5, 1] as const;
export type Speed = (typeof SPEEDS)[number];

/** The part of the timeline played: all of it, or a soloed element's own stretch. */
export interface Span {
  readonly end: number;
  readonly start: number;
}

interface AnimationsStore {
  /** Moves the clock as much as a frame of the screen played: wraps or stops at the end. */
  advance: (elapsed: number, span: Span) => void;
  loop: boolean;
  pause: () => void;
  /** Plays from where the clock is, or from the start when it is at the end. */
  play: (span: Span) => void;
  playing: boolean;
  seek: (time: number, span: Span) => void;
  setLoop: (loop: boolean) => void;
  /** Plays one element alone, looped from its start; null plays the whole animation again. */
  setSolo: (
    solo: { readonly id: string; readonly start: number } | null
  ) => void;
  setSpeed: (speed: Speed) => void;
  /** The element played alone, by node id: only its animation, looped. */
  solo: string | null;
  speed: Speed;
  /** One frame (60 Hz) back or forward; with `big`, 100 ms. Pauses. */
  step: (direction: -1 | 1, big: boolean, span: Span) => void;
  time: number;
}

const within = (time: number, span: Span) =>
  Math.min(span.end, Math.max(span.start, time));

export const useAnimations = create<AnimationsStore>((set, get) => ({
  advance: (elapsed, span) => {
    const { loop, speed, time } = get();
    const next = time + elapsed * speed;
    if (next < span.end) {
      set({ time: Math.max(span.start, next) });
    } else if (loop) {
      set({ time: span.start });
    } else {
      set({ playing: false, time: span.end });
    }
  },
  loop: false,
  pause: () => set({ playing: false }),
  play: (span) =>
    set(({ time }) => ({
      playing: true,
      time: time >= span.end || time < span.start ? span.start : time,
    })),
  playing: false,
  seek: (time, span) => set({ playing: false, time: within(time, span) }),
  setLoop: (loop) => set({ loop }),
  setSolo: (solo) =>
    set(
      solo === null
        ? { solo: null }
        : { loop: true, playing: true, solo: solo.id, time: solo.start }
    ),
  setSpeed: (speed) => set({ speed }),
  solo: null,
  speed: 1,
  step: (direction, big, span) =>
    set(({ time }) => ({
      playing: false,
      time: within(time + direction * (big ? 100 : FRAME_MS), span),
    })),
  // At the end until played: every element drawn where it arrives, as it is designed.
  time: Number.POSITIVE_INFINITY,
}));
