/**
 * The Animations place's timeline (ADR 0012), docked at the foot of the canvas: on a Stage, its
 * animation's (an entrance, a press from the press, an exit, or a saved animation across its
 * pages); on the page canvas, the entrance of the page the selection is in, when it has one. It
 * is drawn from the animation's run (design-document's `animation-run`): its clock and one row
 * per track, each at its segment's time, and a row per page change. Play and pause (Space, while
 * the focus is in it), a frame back or forward (← →, Shift for 100 ms), the speed and the loop;
 * a press or a drag on the ruler scrubs; a drag on a bar moves its delay, and on its end its
 * duration, on the ruler's marks (Alt off them). A saved animation's presses are marked on the
 * ruler, and a drag on one moves how long after the part before it the press happens. A bar, its
 * end and a press mark are focused too, and ← → move them (`timeline-spans.ts`); each drag or
 * key let go is one undo step. Each row selects its element (a page change's, the element
 * pressed), and its Solo, shown on the selected element's row, plays that element alone, looped;
 * otherwise every element of the animation plays.
 */
import type { Animation } from "@ultrapaint/contracts/animation";
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  animationsOf,
  arrivalOf,
  repeatOf,
  type Track,
  withAnimationAt,
} from "@ultrapaint/design-document/animation";
import {
  animationOfKey,
  type ChangeSegment,
  entranceOf,
  inRun,
  type PageSegment,
  type PressMark,
  type Run,
  runOf,
} from "@ultrapaint/design-document/animation-run";
import { findNode, nodeLabel } from "@ultrapaint/design-document/tree";
import {
  Pause,
  Play,
  Repeat,
  SkipBack,
  StepBack,
  StepForward,
  X,
} from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { ringOffClass } from "@/components/ui/looks";
import { cn } from "@/lib/cn";
import { frameOf as editorFrameOf } from "../canvas/editor-frame.ts";
import { CutText } from "../components/cut-text.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { OptionSelect } from "../components/ui/select.tsx";
import { updateNodesWith } from "../lib/node-actions.ts";
import {
  SPEEDS,
  type Span,
  type Speed,
  useAnimations,
} from "../state/animations.ts";
import { playerFrameOf, stageOpen, useBoard } from "../state/board.ts";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import {
  setSavedPressAfter,
  useCanvasPages,
  useRunLinks,
  useSavedAnimations,
} from "../state/saved-animations.ts";
import { select } from "../state/selection.ts";
import { animationLabel, pageOfFrame, useAnimationsFrame } from "./items.ts";
import { framesOfRun, type Playing, playRun } from "./player.ts";
import { stageFramesOf } from "./stage.tsx";
import {
  type Edge,
  type Moved,
  type TimelineSpan,
  type TimelineSpans,
  TRACK,
  timeOf,
  useTimelineSpans,
} from "./timeline-spans.ts";

/** What the frame draws, while it is a page. */
export const usePageOf = (frame: string | null): DesignNode | null => {
  const canvas = useEditor((s) => s.canvas);
  return useDocuments((d) => {
    if (frame === null) {
      return null;
    }
    const root = drawnRootOf(d.docs, canvas, frame);
    return root?.type === "page" ? root : null;
  });
};

/** A track of the run, with the segment it plays in and the frame that segment's page is drawn in. */
interface Row {
  readonly frame: string;
  readonly kind: "track";
  /** Its segment's place in the run. */
  readonly seg: number;
  readonly segment: PageSegment;
  readonly track: Track;
}

/** A page change of the run, and the frame the page it leaves is drawn in. */
interface ChangeRow {
  readonly frame: string;
  readonly kind: "change";
  readonly seg: number;
  readonly segment: ChangeSegment;
}

/**
 * The stretch played: a soloed element's own, from its first start, or the whole run. A segment's
 * times are the run's from its start.
 */
const spanOf = (run: Run, solo: readonly Row[]): Span =>
  solo.length > 0
    ? {
        end: Math.max(...solo.map((r) => inRun(r.segment, r.track).end)),
        start: Math.min(...solo.map((r) => inRun(r.segment, r.track).start)),
      }
    : { end: run.length, start: 0 };

/** The run with only the element `solo` moving in it. */
const soloRun = (run: Run, solo: string): Run => ({
  ...run,
  segments: run.segments.map((s) =>
    s.kind === "page"
      ? { ...s, tracks: s.tracks.filter((t) => t.id === solo) }
      : s
  ),
});

/**
 * Keeps the run's frames drawn at the clock's time, only the element `solo` moving while one is
 * soloed: the player bound again whenever the run, the solo or its frames change, or a frame draws
 * its elements anew (drawn only once the camera reached it, say), and moved by the screen's frames
 * while playing.
 */
const usePlayer = (
  run: Run,
  solo: string | null,
  framesOf: (page: string) => readonly string[],
  rootOf: (page: string) => DesignNode | null,
  span: Span
) => {
  const playing = useRef<Playing | null>(null);
  const spanRef = useRef(span);
  spanRef.current = span;
  const reads = useRef({ framesOf, rootOf });
  reads.current = { framesOf, rootOf };
  const [drawnAnew, bindAgain] = useReducer((n: number) => n + 1, 0);
  // The frames the run plays in, one key: a run played in other frames binds again.
  const frames = framesOfRun(run, framesOf).join("\n");

  // biome-ignore lint/correctness/useExhaustiveDependencies: other frames, or a frame drawn anew, bind again.
  useEffect(() => {
    const made = playRun(
      solo === null ? run : soloRun(run, solo),
      reads.current.framesOf,
      reads.current.rootOf
    );
    playing.current = made;
    made?.draw(Math.min(useAnimations.getState().time, spanRef.current.end));
    return () => {
      made?.stop();
      playing.current = null;
    };
  }, [run, solo, frames, drawnAnew]);

  useEffect(() => {
    // Each time a frame draws: a player holding none of what it now draws binds again.
    const check = () => {
      const now = playing.current;
      if (now === null || now.stale()) {
        bindAgain();
      }
    };
    const stops = frames
      .split("\n")
      .map((frame) =>
        editorFrameOf(frame).listen({ ready: check, rendered: check })
      );
    return () => {
      for (const stop of stops) {
        stop();
      }
    };
  }, [frames]);

  useEffect(
    () =>
      useAnimations.subscribe((s) =>
        playing.current?.draw(Math.min(s.time, spanRef.current.end))
      ),
    []
  );

  const isPlaying = useAnimations((s) => s.playing);
  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    let last = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      useAnimations.getState().advance(now - last, spanRef.current);
      last = now;
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [isPlaying]);
};

const LABEL_WIDTH = 132;

/** Ruler steps, in ms: the first that leaves room for its label. */
const TICKS = [50, 100, 200, 250, 500, 1000, 2000, 5000];

/** A time on the timeline, in ms as the Design tab's fields have it. */
const formatMs = (ms: number) => `${Math.round(ms)} ms`;

/** The fewest pixels between two marks of the ruler, or two plays of a repeat drawn. */
const MARK_ROOM = 56;
const PLAY_ROOM = 2;

/** The ruler's step at `perMs` pixels a ms: the first that leaves room for its label. */
const tickOf = (perMs: number) =>
  TICKS.find((t) => t * perMs >= MARK_ROOM) ??
  10 ** Math.ceil(Math.log10(MARK_ROOM / perMs));

/**
 * Where each play after the first starts, as far as the ruler goes: plays closer together than
 * a couple of pixels drawn one in so many, the others hidden under them anyway.
 */
const playsAfter = (
  start: number,
  cycle: number,
  count: number,
  total: number,
  perMs: number
): number[] => {
  if (!(count > 1 && cycle > 0)) {
    return [];
  }
  const every = Math.max(1, Math.ceil(PLAY_ROOM / (cycle * perMs)));
  const plays = Math.min(count - 1, Math.ceil((total - start) / cycle));
  return Array.from(
    { length: Math.max(0, Math.floor(plays / every)) },
    (_, k) => start + (k + 1) * every * cycle
  );
};

/** A ruler's mark: the unit said once, on the first. */
const tickLabel = (ms: number) => (ms === 0 ? formatMs(ms) : String(ms));

/** A bar's name: its segment, its element, and which of the element's animations it is. */
const barId = (seg: number, { id, index }: Track) => `${seg}:${id}:${index}`;

/** A track's bar, as a span of the run: from its delay to where it arrives. */
const barSpan = (
  seg: number,
  { start: base }: PageSegment,
  track: Track
): TimelineSpan => {
  const start = base + track.start;
  return {
    base,
    end: start + arrivalOf(track.animation.transition),
    id: barId(seg, track),
    start,
    track: TRACK,
  };
};

const pressId = (index: number) => `press:${index}`;

/** A press's mark, as a span of the run without length, counted from the end of the part before. */
const pressSpan = ({ after, at, index }: PressMark): TimelineSpan => ({
  base: at - after,
  end: at,
  id: pressId(index),
  start: at,
  track: TRACK,
});
/** Every span of a run: its bars, and the presses of a saved animation. */
const spansOf = (run: Run): TimelineSpan[] => [
  ...run.segments.flatMap((segment, seg) =>
    segment.kind === "page"
      ? segment.tracks.map((track) => barSpan(seg, segment, track))
      : []
  ),
  ...(run.animation.kind === "saved" ? run.presses.map(pressSpan) : []),
];

/** What a bar's edge sets, as the Design tab's fields name it. */
const EDGE_FIELD = { end: "Duration", start: "Delay" } as const;
const edgeWord = (edge: Edge) => EDGE_FIELD[edge].toLowerCase();

/** An animation with what its bar's edge sets: its delay, or its duration. */
const withEdge = (animation: Animation, edge: Edge, ms: number): Animation =>
  edge === "start"
    ? { ...animation, delay: ms }
    : { ...animation, transition: { ...animation.transition, duration: ms } };

/** How many times the lane's length a drag is followed for, past its end. */
const REACH = 10;

/**
 * What makes a bar, its end or a press mark a slider of the milliseconds it sets, `max` the ruler's
 * end: its keys, and the ring it has while it is focused, clear of its own fill.
 */
const sliderProps = (
  timeline: TimelineSpans,
  {
    edge,
    id,
    label,
    max,
    ms,
    said = formatMs(ms),
  }: {
    edge: Edge;
    id: string;
    label: string;
    max: number;
    ms: number;
    /** The time in words, when it is not only a time. */
    said?: string;
  }
) => ({
  "aria-label": label,
  "aria-valuemax": Math.round(Math.max(max, ms)),
  "aria-valuemin": 0,
  "aria-valuenow": Math.round(ms),
  "aria-valuetext": said,
  onBlur: timeline.release,
  onKeyDown: (e: KeyboardEvent) => timeline.key(e, id, edge),
  onKeyUp: timeline.keyUp,
  role: "slider",
  tabIndex: 0,
});

/** The room a drag's value takes after its bar, in px. */
const DRAG_LABEL_ROOM = 130;

/** What moving a bar sets, read while it is set: after the bar's end. */
const DragValue = ({
  moved,
  from,
  to,
  width,
}: {
  moved: Moved | null;
  /** The bar's start and end, in px along the lane. */
  from: number;
  to: number;
  /** The lane's width: a label with no room after the bar goes before it. */
  width: number;
}) =>
  moved ? (
    <span
      className="pointer-events-none absolute top-1.5 flex h-4 items-center whitespace-nowrap font-body-small text-foreground tabular-nums"
      style={
        to + DRAG_LABEL_ROOM > width
          ? { right: width - from + 6 }
          : { left: to + 6 }
      }
    >
      {EDGE_FIELD[moved.edge]} {formatMs(timeOf(moved.span, moved.edge))}
    </span>
  ) : null;

/** The name of the page a run plays first, as the timeline is headed. */
const usePageName = (page: string | null) =>
  useProject((s) => s.pages.find((p) => p.id === page)?.name ?? null);

/**
 * On the page canvas, the timeline of the page the selection is in, or the page the editor is on:
 * its entrance, played in the frame it is drawn in.
 */
export const Timeline = () => {
  const frame = useAnimationsFrame();
  const page = usePageOf(frame);
  const pageId = pageOfFrame(frame);
  const run = useMemo(
    () =>
      pageId === null || page === null
        ? null
        : runOf(entranceOf(pageId), () => page),
    [page, pageId]
  );
  const title = usePageName(pageId);
  // Only a page that moves has a timeline: the panel lists the pages that do.
  if (frame === null || page === null || run === null) {
    return null;
  }
  return (
    <RunTimeline
      framesOf={() => [frame]}
      rootOf={() => page}
      run={run}
      title={title}
    />
  );
};

/**
 * On a Stage, its animation's timeline, headed by its page and what it is there ("Home · Press
 * Buy"), or by a saved animation's name: each of its pages read as the page canvas draws it, and
 * played in its own frame, which is the page's, and in a saved animation's player.
 */
export const StageTimeline = () => {
  const key = useBoard((s) => stageOpen(s.open)?.item ?? null);
  const animation = useMemo(
    () => (key === null ? null : animationOfKey(key)),
    [key]
  );
  const canvas = useEditor((s) => s.canvas);
  const docs = useDocuments((d) => d.docs);
  const rootOf = useMemo(() => {
    const root = (page: string): DesignNode | null => {
      const drawn = drawnRootOf(docs, canvas, page);
      return drawn?.type === "page" ? drawn : null;
    };
    return root;
  }, [docs, canvas]);
  const links = useRunLinks();
  const run = useMemo(
    () => (animation ? runOf(animation, rootOf, links) : null),
    [animation, rootOf, links]
  );
  const onPage = animation?.kind === "saved" ? null : animation;
  const pageName = usePageName(onPage?.page ?? null);
  const savedName = useSavedAnimations().find(
    (a) => animation?.kind === "saved" && a.id === animation.id
  )?.name;
  const title =
    savedName ??
    (onPage && pageName !== null
      ? `${pageName} · ${animationLabel(onPage, rootOf(onPage.page))}`
      : pageName);
  const player =
    animation?.kind === "saved" && key !== null ? playerFrameOf(key) : null;
  const framesOf = useMemo(
    () => (run ? stageFramesOf(run, player) : () => []),
    [run, player]
  );
  if (run === null) {
    return null;
  }
  // Each animation its own timeline: another one opened starts afresh.
  return (
    <RunTimeline
      framesOf={framesOf}
      key={key}
      rootOf={rootOf}
      run={run}
      title={title}
    />
  );
};

/** The timeline of a run that moves, drawn from its first track on. */
const RunTimeline = ({
  framesOf,
  rootOf,
  run,
  title,
}: {
  /** The frames each page of the run is played in, the first the one its elements are picked in. */
  framesOf: (page: string) => readonly string[];
  /** Each page of the run, as it is drawn. */
  rootOf: (page: string) => DesignNode | null;
  run: Run;
  title: string | null;
}) => {
  const frameOf = (page: string) => framesOf(page)[0] ?? page;
  const lines: readonly (Row | ChangeRow)[] = run.segments.flatMap(
    (segment, seg): (Row | ChangeRow)[] =>
      segment.kind === "change"
        ? [{ frame: frameOf(segment.from), kind: "change", seg, segment }]
        : segment.tracks.map((track) => ({
            frame: frameOf(segment.page),
            kind: "track",
            seg,
            segment,
            track,
          }))
  );
  const rows = lines.filter((l): l is Row => l.kind === "track");
  const soloId = useAnimations((s) => s.solo);
  const soloRows = rows.filter((r) => r.track.id === soloId);
  const [firstSolo] = soloRows;
  const solo =
    firstSolo && soloId
      ? findNode(rootOf(firstSolo.segment.page) ?? undefined, soloId)
      : null;
  const span = spanOf(run, solo ? soloRows : []);
  usePlayer(run, solo === null ? null : solo.id, framesOf, rootOf, span);
  // An animation left, or one that no longer moves, stops the clock and plays nothing alone: the
  // next starts paused, every element of it playing.
  useEffect(
    () => () => {
      const clock = useAnimations.getState();
      clock.pause();
      clock.setSolo(null);
    },
    []
  );

  const time = useAnimations((s) => Math.min(s.time, span.end));
  const isPlaying = useAnimations((s) => s.playing);
  const speed = useAnimations((s) => s.speed);
  const loop = useAnimations((s) => s.loop);
  const selection = useEditor((s) => s.selection);
  const isSelected = (r: Row) =>
    selection?.frame === r.frame && selection.nodeId === r.track.id;

  const lane = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  useEffect(() => {
    const el = lane.current;
    if (!el) {
      return;
    }
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  // Room past the last bar to drag one longer.
  const total = Math.max(1000, run.length * 1.25);
  const perMs = Math.max(width, 1) / total;
  const tick = tickOf(perMs);

  const scrubbing = useRef<boolean>(false);
  const saved = run.animation.kind === "saved" ? run.animation.id : null;

  const toggle = () => {
    const s = useAnimations.getState();
    if (s.playing) {
      s.pause();
    } else {
      s.play(span);
    }
  };

  const seekAt = (clientX: number) => {
    const box = lane.current?.getBoundingClientRect();
    if (box) {
      useAnimations.getState().seek((clientX - box.left) / perMs, span);
    }
  };

  /** The track a bar is of, by the bar's id. */
  const rowOf = (id: string) => rows.find((r) => barId(r.seg, r.track) === id);
  /** The press a mark is of, by the mark's id. */
  const pressAt = (id: string) =>
    run.presses.find((p) => pressId(p.index) === id);
  const write = async (at: TimelineSpan, edge: Edge) => {
    const ms = timeOf(at, edge);
    const press = pressAt(at.id);
    if (press && saved !== null) {
      setSavedPressAfter(saved, press.index, ms);
      return;
    }
    const row = rowOf(at.id);
    if (row) {
      const { id, index } = row.track;
      // This element alone, whatever is selected, from the animation it has by now.
      await updateNodesWith(
        [{ frame: row.frame, nodeId: id }],
        ({ animation }): Record<string, JsonValue> => {
          const now = animationsOf(animation)[index];
          return now
            ? {
                animation: withAnimationAt(
                  animation,
                  index,
                  withEdge(now, edge, ms)
                ) as unknown as JsonValue,
              }
            : {};
        },
        `Change ${edgeWord(edge)}`
      );
    }
  };
  const spans = useMemo(() => spansOf(run), [run]);
  const { movedOf, timeline, trackRef } = useTimelineSpans({
    label: (at, edge) => {
      const press = pressAt(at.id);
      const ms = timeOf(at, edge);
      return press
        ? `${pressLabel(press, rootOf)}, ${pressTime(ms)}`
        : `${rowOf(at.id)?.track.name}, ${edgeWord(edge)} ${formatMs(ms)}`;
    },
    marks: tick,
    max: total * REACH,
    spans,
    write,
  });

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the keys its buttons name, from its slider or a button of it
    <section
      aria-label="Timeline"
      className="pointer-events-auto flex max-h-64 flex-col overflow-hidden rounded-lg border bg-sidebar shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-space-plays
      onKeyDown={(e) => {
        // A key of the speed's menu, which opens elsewhere in the page, is the menu's.
        if (!e.currentTarget.contains(e.target as Element)) {
          return;
        }
        const s = useAnimations.getState();
        // By its place, as the pan reads it: ⌥ Space types another character on a Mac.
        if (e.code === "Space") {
          // Held down, it plays or pauses once.
          if (!e.repeat) {
            toggle();
          }
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          s.step(e.key === "ArrowLeft" ? -1 : 1, e.shiftKey, span);
        } else if (e.key === "Home") {
          s.seek(span.start, span);
        } else if (e.key === "End") {
          s.seek(span.end, span);
        } else {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyUp={(e) => {
        // Some browsers click a focused button as Space is let go: here it played instead.
        if (
          e.code === "Space" &&
          e.currentTarget.contains(e.target as Element)
        ) {
          e.preventDefault();
        }
      }}
      onPointerMove={timeline.follow}
    >
      <div className="flex h-9 shrink-0 items-center gap-1 border-b px-2">
        {title === null ? null : (
          <h3
            className="mr-1 min-w-0 max-w-40 truncate pl-1 font-body-small-medium"
            title={title}
          >
            {title}
          </h3>
        )}
        <IconButton
          onClick={() => useAnimations.getState().seek(span.start, span)}
          size="icon-sm"
          tooltip="To the start (Home)"
        >
          <SkipBack />
        </IconButton>
        <IconButton
          onClick={() => useAnimations.getState().step(-1, false, span)}
          size="icon-sm"
          tooltip="A frame back (←, Shift 100 ms)"
        >
          <StepBack />
        </IconButton>
        <IconButton
          onClick={toggle}
          size="icon-sm"
          tooltip={
            isPlaying
              ? "Pause (Space)"
              : `Play ${solo ? nodeLabel(solo) : "every element"} (Space)`
          }
        >
          {isPlaying ? <Pause /> : <Play />}
        </IconButton>
        <IconButton
          onClick={() => useAnimations.getState().step(1, false, span)}
          size="icon-sm"
          tooltip="A frame forward (→, Shift 100 ms)"
        >
          <StepForward />
        </IconButton>
        <span className="ml-1 shrink-0 whitespace-nowrap font-body-small text-muted-foreground tabular-nums">
          {formatMs(time)} / {formatMs(span.end)}
        </span>
        <div className="flex-1" />
        {solo ? (
          <span className="flex items-center gap-1 rounded-md bg-accent py-0.5 pr-0.5 pl-2 font-body-small">
            Solo: {nodeLabel(solo)}
            <IconButton
              className="size-5"
              onClick={() => useAnimations.getState().setSolo(null)}
              size="icon-sm"
              tooltip="Play every element again"
            >
              <X />
            </IconButton>
          </span>
        ) : null}
        <OptionSelect
          aria-label="Speed"
          className="w-auto shrink-0"
          onChange={(v) =>
            useAnimations.getState().setSpeed(Number(v) as Speed)
          }
          options={SPEEDS.map((s) => ({ label: `${s}×`, value: String(s) }))}
          size="sm"
          value={String(speed)}
        />
        <IconButton
          aria-pressed={loop}
          className="aria-pressed:bg-accent"
          onClick={() => useAnimations.getState().setLoop(!loop)}
          size="icon-sm"
          tooltip="Loop"
        >
          <Repeat />
        </IconButton>
      </div>
      <div className="min-h-0 overflow-y-auto overflow-x-hidden">
        <div className="relative flex">
          <div className="shrink-0" style={{ width: LABEL_WIDTH }}>
            <div className="sticky top-0 z-10 h-6 border-b bg-sidebar" />
            {lines.map((r) => {
              if (r.kind === "change") {
                return (
                  <ChangeLabel
                    frame={r.frame}
                    key={`${r.seg}:change`}
                    segment={r.segment}
                  />
                );
              }
              const t = r.track;
              return (
                <div
                  className={cn(
                    "group flex h-row items-center gap-1 pr-1 pl-3 font-body-small",
                    isSelected(r) && "bg-accent",
                    solo && t.id !== solo.id && "opacity-40"
                  )}
                  key={barId(r.seg, t)}
                >
                  <button
                    className="min-w-0 flex-1 truncate text-left"
                    onClick={() => select({ frame: r.frame, nodeId: t.id })}
                    type="button"
                  >
                    <CutText className="block truncate">{t.name}</CutText>
                  </button>
                  <IconButton
                    aria-pressed={soloId === t.id}
                    className={cn(
                      "text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover:opacity-100 aria-pressed:bg-foreground/10 aria-pressed:text-foreground aria-pressed:opacity-100",
                      // The selected element's own: shown at rest, beside the row it plays.
                      isSelected(r) && "opacity-100"
                    )}
                    label="Solo"
                    onClick={() => {
                      // The rows go by their starts: the element's first is where its solo starts.
                      const first =
                        rows.find(
                          (o) => o.frame === r.frame && o.track.id === t.id
                        ) ?? r;
                      useAnimations.getState().setSolo(
                        soloId === t.id
                          ? null
                          : {
                              id: t.id,
                              start: inRun(first.segment, first.track).start,
                            }
                      );
                    }}
                    size="xs"
                    tooltip={
                      soloId === t.id
                        ? "Solo: play every element again"
                        : "Solo: play only this, looped"
                    }
                  >
                    Solo
                  </IconButton>
                </div>
              );
            })}
          </div>
          <div className="relative min-w-0 flex-1 border-l" ref={lane}>
            <div
              aria-label="Time"
              aria-valuemax={Math.round(span.end)}
              aria-valuemin={Math.round(span.start)}
              aria-valuenow={Math.round(time)}
              aria-valuetext={formatMs(time)}
              className="absolute inset-0 cursor-col-resize outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onPointerDown={(e) => {
                scrubbing.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                seekAt(e.clientX);
              }}
              onPointerMove={(e) => {
                if (scrubbing.current) {
                  seekAt(e.clientX);
                }
              }}
              onPointerUp={() => {
                scrubbing.current = false;
              }}
              role="slider"
              tabIndex={0}
            />
            {/* What a drag is followed on: the ruler's time, and as far again as it may go. */}
            <div className="pointer-events-none absolute inset-0 overflow-clip">
              <div
                className="h-full"
                ref={trackRef}
                style={{ width: width * REACH }}
              />
            </div>
            {/* The ruler and the rows lie over the lane, which takes every press but on a span. */}
            <div className="pointer-events-none sticky top-0 z-10 h-6 border-b bg-sidebar">
              {Array.from(
                { length: Math.floor(total / tick) + 1 },
                (_, i) => i * tick
              ).map((ms) => (
                <span
                  className="absolute top-0 h-full border-l pl-1 font-body-small text-muted-foreground"
                  key={ms}
                  style={{ left: ms * perMs }}
                >
                  {tickLabel(ms)}
                </span>
              ))}
              {saved === null
                ? null
                : run.presses.map((press) => (
                    <PressMarker
                      key={press.index}
                      label={pressLabel(press, rootOf)}
                      max={total}
                      moved={movedOf(pressId(press.index))}
                      perMs={perMs}
                      press={press}
                      timeline={timeline}
                    />
                  ))}
            </div>
            {lines.map((r) => {
              if (r.kind === "change") {
                return (
                  <ChangeBar
                    key={`${r.seg}:change`}
                    perMs={perMs}
                    segment={r.segment}
                  />
                );
              }
              return (
                <TrackBars
                  faded={solo !== null && r.track.id !== solo.id}
                  key={barId(r.seg, r.track)}
                  moved={movedOf(barId(r.seg, r.track))}
                  perMs={perMs}
                  row={r}
                  selected={isSelected(r)}
                  timeline={timeline}
                  total={total}
                  width={width}
                />
              );
            })}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 w-px bg-primary"
              style={{ left: time * perMs }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};

/** A page change's row: the pages it goes between, selecting the element whose press changes them. */
const ChangeLabel = ({
  frame,
  segment,
}: {
  /** The frame the page it leaves is drawn in. */
  frame: string;
  segment: ChangeSegment;
}) => {
  const pages = useCanvasPages();
  const name = (id: string) => pages.find((p) => p.id === id)?.name ?? id;
  const label = `${name(segment.from)} → ${name(segment.to)}`;
  return (
    <div className="flex h-row items-center pr-1 pl-3 font-body-small text-muted-foreground">
      <button
        className="min-w-0 flex-1 truncate text-left"
        onClick={() => {
          if (segment.node !== null) {
            select({ frame, nodeId: segment.node });
          }
        }}
        title={`Page change: ${label}`}
        type="button"
      >
        <CutText className="block truncate">{label}</CutText>
      </button>
    </div>
  );
};

/** A page change's bar: as long as the change, a mark for a cut. */
const ChangeBar = ({
  perMs,
  segment,
}: {
  perMs: number;
  segment: ChangeSegment;
}) => (
  <div className="relative h-row">
    <div
      className="pointer-events-none absolute top-1.5 h-4 rounded-sm bg-primary/15 ring-1 ring-primary/40"
      data-change={segment.change.style}
      style={{
        left: segment.start * perMs,
        width: Math.max(4, segment.length * perMs),
      }}
    />
  </div>
);

/**
 * A track's row of the lane: its bar, whose start is its delay and whose end its duration, what is
 * left of a spring after it, and each play after the first.
 */
const TrackBars = ({
  faded,
  moved,
  perMs,
  row,
  selected,
  timeline,
  total,
  width,
}: {
  /** Another element plays alone. */
  faded: boolean;
  moved: Moved | null;
  perMs: number;
  row: Row;
  selected: boolean;
  timeline: TimelineSpans;
  /** The ruler's length in ms, and the lane's in px. */
  total: number;
  width: number;
}) => {
  const { frame, seg, segment, track } = row;
  const bar = moved?.span ?? barSpan(seg, segment, track);
  const { count, gap } = repeatOf(track.animation);
  const instant = track.animation.transition.type === "instant";
  // A spring visibly arrives at its duration and settles after it: the bar is the duration, the
  // faint tail the settling, which scales with it.
  const arrive = timeOf(bar, "end");
  const designed = arrivalOf(track.animation.transition);
  const settle = track.play * (designed > 0 ? arrive / designed : 1);
  const again = playsAfter(bar.start, settle + gap, count, total, perMs);
  const left = bar.start * perMs;
  const long = Math.max(instant ? 4 : 8, arrive * perMs);
  // The end's handle, a third of a short bar at most, so its body still moves.
  const handle = Math.min(8, long / 3);
  const press = (e: PointerEvent<HTMLElement>) =>
    timeline.press(e, bar.id, () => select({ frame, nodeId: track.id }));
  return (
    <div className="pointer-events-none relative h-row">
      {again.map((at) => (
        <div
          className="absolute top-1.5 h-4 rounded-sm bg-foreground/8 ring-1 ring-foreground/12"
          key={at}
          style={{ left: at * perMs, width: Math.max(4, arrive * perMs) }}
        />
      ))}
      <DragValue from={left} moved={moved} to={bar.end * perMs} width={width} />
      {settle > arrive ? (
        <div
          className="absolute top-2.5 h-2 rounded-r-sm bg-foreground/8"
          style={{ left: bar.end * perMs, width: (settle - arrive) * perMs }}
        />
      ) : null}
      <div
        {...sliderProps(timeline, {
          edge: "start",
          id: bar.id,
          label: `${track.name}, ${edgeWord("start")}`,
          max: total,
          ms: timeOf(bar, "start"),
        })}
        className={cn(
          ringOffClass,
          "pointer-events-auto absolute top-1.5 h-4 cursor-grab rounded-sm bg-foreground/15 ring-1 ring-foreground/25 active:cursor-grabbing",
          selected && "bg-primary ring-primary",
          faded && "opacity-40 focus-visible:opacity-100"
        )}
        onPointerDown={press}
        style={{ left, width: long }}
      />
      {instant ? null : (
        <div
          {...sliderProps(timeline, {
            edge: "end",
            id: bar.id,
            label: `${track.name}, ${edgeWord("end")}`,
            max: total,
            ms: arrive,
          })}
          className={cn(
            ringOffClass,
            "pointer-events-auto absolute top-1.5 h-4 cursor-ew-resize rounded-r-sm bg-foreground/25",
            selected && "bg-primary-foreground/50",
            faded && "opacity-40 focus-visible:opacity-100"
          )}
          data-span-edge="end"
          onPointerDown={press}
          style={{ left: left + long - handle, width: handle }}
        />
      )}
    </div>
  );
};

/** A press's name: the element pressed, "Press Buy". */
const pressLabel = (
  { node, page }: PressMark,
  rootOf: (page: string) => DesignNode | null
) => animationLabel({ kind: "press", node, page }, rootOf(page));

/** When a press happens, in words: `after` ms after the part of the run before it. */
const pressTime = (after: number) => `${formatMs(after)} after the part before`;

/**
 * A saved animation's press on the ruler, at the time it happens: moved, it sets how long after the
 * part before it that is.
 */
const PressMarker = ({
  label,
  max,
  moved,
  perMs,
  press,
  timeline,
}: {
  label: string;
  max: number;
  moved: Moved | null;
  perMs: number;
  press: PressMark;
  timeline: TimelineSpans;
}) => {
  const mark = moved?.span ?? pressSpan(press);
  const after = timeOf(mark, "start");
  const left = mark.start * perMs;
  return (
    <>
      <div
        {...sliderProps(timeline, {
          edge: "start",
          id: mark.id,
          label,
          max,
          ms: after,
          said: pressTime(after),
        })}
        className={cn(
          ringOffClass,
          "pointer-events-auto absolute top-1 z-10 size-3 -translate-x-1/2 cursor-ew-resize rounded-full bg-primary ring-2 ring-sidebar"
        )}
        data-press={press.index}
        onPointerDown={(e) => timeline.press(e, mark.id)}
        style={{ left }}
        title={`${label}, ${pressTime(after)}`}
      />
      {moved ? (
        <span
          className="absolute top-0 z-10 whitespace-nowrap bg-sidebar pl-1 font-body-small text-foreground tabular-nums"
          style={{ left: left + 12 }}
        >
          {label} after {formatMs(after)}
        </span>
      ) : null}
    </>
  );
};
