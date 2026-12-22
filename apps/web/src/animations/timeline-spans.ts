/**
 * The timeline's bars and press marks as spans of the run (ADR 0012): dragged by ui-sdk's spans, a
 * bar as a whole or by its end, and moved by the arrow keys. A span is in the run's time, so what
 * it sets, a delay, a duration or a press's time after the part before it, is read off it in ms.
 *
 * The ruler's marks and a span's limits are ours: ui-sdk's step is also the shortest a span may
 * be, and its least start is the track's, not each segment's. So are the keys: its own commit each
 * press, resize with Shift and delete.
 */
import {
  createSpans,
  type Span,
  type SpansDraft,
  type Store,
} from "@ui-sdk/core";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";
import { createStore, useStore } from "zustand";

/** A bar, or a press mark, which has no length. */
export interface TimelineSpan extends Span {
  /** The time it is counted from: its segment's start, or the end of the part before a press. */
  readonly base: number;
}

/** Which end is moved: the start takes the whole span with it. */
export type Edge = "end" | "start";

/** What an edge sets, in ms: a bar's delay or a press's time at its start, a duration at its end. */
export const timeOf = (span: TimelineSpan, edge: Edge) =>
  edge === "end" ? span.end - span.start : span.start - span.base;

/**
 * `from` with an edge moved to the time `to` of the run: on the nearest of the ruler's marks,
 * `marks` ms apart (0 for none), or where it was when that is nearer; in whole ms, and never
 * before the time it is counted from.
 */
export const spanAt = (
  from: TimelineSpan,
  edge: Edge,
  to: number,
  marks: number
): TimelineSpan => {
  const mark = marks > 0 ? Math.round(to / marks) * marks : to;
  if (Math.abs(to - from[edge]) <= Math.abs(to - mark)) {
    return from;
  }
  if (edge === "end") {
    return {
      ...from,
      end: from.start + Math.max(0, Math.round(mark - from.start)),
    };
  }
  const start = from.base + Math.max(0, Math.round(mark - from.base));
  return { ...from, end: start + from.end - from.start, start };
};

/** What an arrow key moves an edge by, in ms: with Shift, as the clock's; with Alt, the finest. */
const KEY_STEP = 10;
const KEY_STEP_LARGE = 100;
const KEY_STEP_FINE = 1;

/** The one track every span is on: a drag never takes a bar to another row. */
export const TRACK = "run";

/** A span on its way: an edge of it moved, and not yet in the design. */
export interface Moved {
  readonly edge: Edge;
  readonly span: TimelineSpan;
}

interface State {
  /** What a pointer drags, as ui-sdk follows it: off the marks. */
  draft: SpansDraft<TimelineSpan> | null;
  /** Dragged off the marks, while Alt is held. */
  free: boolean;
  /** Moved by a key that is down, or let go and being saved. */
  held: Moved | null;
  spans: TimelineSpan[];
}

interface Options {
  /** What says a span to a screen reader when it is dropped, or put back. */
  readonly label: (span: TimelineSpan, edge: Edge) => string;
  /** The ruler's marks, in ms apart. */
  readonly marks: number;
  /** The time at the end of the track a drag is followed on. */
  readonly max: number;
  readonly spans: readonly TimelineSpan[];
  /** Saves an edge moved, one undo step; resolves when the design has it, or will not. */
  readonly write: (span: TimelineSpan, edge: Edge) => Promise<unknown>;
}

const edgeOf = (draft: SpansDraft<TimelineSpan>): Edge =>
  draft.action === "resize" ? "end" : "start";

const createTimelineSpans = (initial: Options) => {
  let options = initial;
  const store = createStore<State>(() => ({
    draft: null,
    free: false,
    held: null,
    spans: [...initial.spans],
  }));
  const { getState: get, setState: set } = store;
  const marks = () => (get().free ? 0 : options.marks);

  const spanOf = (id: string) => get().spans.find((s) => s.id === id);

  /** Reads the spans as the design has them, but for the one held. */
  const read = () => {
    const { held } = get();
    set({
      spans: options.spans.map((s) => (held?.span.id === s.id ? held.span : s)),
    });
  };
  const hold = (held: Moved | null) => {
    set({ held });
    read();
  };

  const save = async (moved: Moved) => {
    await options.write(moved.span, moved.edge);
    // Another key or drag may have taken it on since: that one is saved in its turn.
    if (get().held === moved) {
      hold(null);
    }
  };

  /** Where a drag has a span: `to` is where the pointer has it, off the marks. */
  const dragged = (to: TimelineSpan, edge: Edge) =>
    spanAt(spanOf(to.id) ?? to, edge, to[edge], marks());

  const destroyers: (() => void)[] = [];
  const spans = createSpans<State, TimelineSpan>(
    {
      onDestroy: (destroy) => destroyers.push(destroy),
      // It reads, writes and follows its two keys, and asks nothing else of a store.
      store: {
        get,
        set,
        subscribe: store.subscribe,
      } as unknown as Store<State>,
    },
    {
      axis: "x",
      createAutoScroll: false,
      draft: "draft",
      key: "spans",
      label: (span) => {
        const { draft } = get();
        const edge = draft ? edgeOf(draft) : "start";
        return options.label(dragged(span, edge), edge);
      },
      max: () => options.max,
      minSize: () => 0,
      set: (next, { action, id }) => {
        const edge = action === "resize" ? "end" : "start";
        const from = spanOf(id);
        const to = next.find((s) => s.id === id);
        const span = to && dragged(to, edge);
        if (!(from && span) || timeOf(span, edge) === timeOf(from, edge)) {
          return false;
        }
        const moved = { edge, span } as const;
        hold(moved);
        save(moved);
        return true;
      },
      // The marks are `spanAt`'s: a step would keep a bar from being shorter than one.
      step: () => 0,
    }
  );

  /** What the arrow keys moved had when the first of them went down. */
  let before: number | null = null;

  /** The key is let go, or the focus gone: what it moved is saved, one undo step. */
  const release = () => {
    const { held } = get();
    if (before === null || held === null) {
      return;
    }
    const changed = timeOf(held.span, held.edge) !== before;
    before = null;
    if (changed) {
      save(held);
    } else {
      hold(null);
    }
  };

  /** The press that is down, until it is let go. */
  let pressed: AbortController | null = null;

  return {
    destroy: () => {
      pressed?.abort();
      for (const destroy of destroyers) {
        destroy();
      }
    },
    /** A pointer moved: with Alt, what it drags leaves the ruler's marks. */
    follow: (e: PointerEvent) => {
      if (e.altKey !== get().free) {
        set({ free: e.altKey });
      }
    },
    /** ← and → on a focused span move its edge, and go no further. */
    key: (e: KeyboardEvent, id: string, edge: Edge) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") {
        // Shift and Alt change the step of a key that is down; any other finds what it moved saved.
        if (e.key !== "Shift" && e.key !== "Alt") {
          release();
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const from = spanOf(id);
      if (!from || get().draft) {
        return;
      }
      before ??= timeOf(from, edge);
      const by = e.key === "ArrowLeft" ? -stepOf(e) : stepOf(e);
      hold({ edge, span: spanAt(from, edge, from[edge] + by, 0) });
    },
    /** The span moved in `state`, by a pointer or a key, until the design has it. */
    moved: ({ draft, held }: State): Moved | null => {
      const to = draft?.spans.find((s) => s.id === draft.id);
      if (!(draft && to)) {
        return held;
      }
      const edge = edgeOf(draft);
      return { edge, span: dragged(to, edge) };
    },
    /**
     * A press on a span, or on its end (`data-span-edge`): a drag follows it. `after` runs once it is
     * let go and what it moved is read, as whatever it opens may move the timeline.
     */
    press: (e: PointerEvent<HTMLElement>, id: string, after?: () => void) => {
      release();
      set({ free: e.altKey });
      // What is pressed holds the pointer, and so its cursor, until it is let go.
      const unbind = spans.bindSpan(e.currentTarget, id);
      spans.spanPointerdown(e.nativeEvent, id);
      unbind();
      if (after) {
        // The window hears it last: ui-sdk's drag ends in the document.
        pressed?.abort();
        const over = new AbortController();
        pressed = over;
        const letGo = () => {
          over.abort();
          after();
        };
        window.addEventListener("pointerup", letGo, over);
        window.addEventListener("pointercancel", letGo, over);
      }
    },
    release,
    store,
    track: (el: HTMLElement | null) =>
      el ? spans.bindTrack(el, TRACK) : undefined,
    update: (next: Options) => {
      const other = next.spans !== options.spans;
      options = next;
      if (other) {
        read();
      }
    },
  };
};

const stepOf = (e: KeyboardEvent) => {
  if (e.altKey) {
    return KEY_STEP_FINE;
  }
  return e.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
};

/** The spans of a timeline, and what moves them. */
export const useTimelineSpans = (options: Options) => {
  const [timeline] = useState(() => createTimelineSpans(options));
  useLayoutEffect(() => timeline.update(options));
  // A drag under way as the timeline goes is put back.
  useEffect(() => timeline.destroy, [timeline]);
  return {
    moved: timeline.moved(useStore(timeline.store)),
    timeline,
    /** For the element as wide as the time from 0 to `max`, which a drag is followed on. */
    trackRef: timeline.track,
  };
};

/** What the parts of a timeline are moved with. */
export type TimelineSpans = ReturnType<typeof createTimelineSpans>;
