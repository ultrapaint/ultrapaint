/**
 * The Prototype place's timeline (ADR 0012), docked at the foot of the canvas while the place is
 * open: the page's clock and one row per animated element. Play, pause, a frame back or forward
 * (← →, Shift for 100 ms), the speed and the loop; a press or a drag on the ruler scrubs; a drag
 * on a bar moves its delay, and on its end its duration, one undo step when let go. Each row
 * selects its element, and its Solo plays that element alone, looped.
 */
import type { Animation } from "@ultrapaint/contracts/animation";
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  arrivalOf,
  durationOf,
  repeatOf,
  spanEndOf,
  type Track,
  timelineLength,
  tracksOf,
  withAnimationAt,
} from "@ultrapaint/design-document/animation";
import { findNode, nodeLabel } from "@ultrapaint/design-document/tree";
import {
  Pause,
  Play,
  Repeat,
  Repeat1,
  SkipBack,
  StepBack,
  StepForward,
  X,
} from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { frameOf } from "../canvas/editor-frame.ts";
import { IconButton } from "../components/icon-button.tsx";
import { Segmented } from "../components/segmented.tsx";
import { updateSelection } from "../lib/node-actions.ts";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import {
  SPEEDS,
  type Span,
  type Speed,
  usePrototype,
} from "../state/prototype.ts";
import { select } from "../state/selection.ts";
import { type Playing, playOn } from "./player.ts";

/**
 * The frame the place plays: the page the selection is in, or the page the editor is on.
 */
export const usePrototypeFrame = (): string | null => {
  const docs = useDocuments((d) => d.docs);
  return useEditor((s) => {
    const picked = s.selection?.frame;
    if (picked && drawnRootOf(docs, s.canvas, picked)?.type === "page") {
      return picked;
    }
    return s.activePage;
  });
};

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

/** The stretch played: a soloed element's own, from its first start, or the page's whole timeline. */
const spanOf = (tracks: readonly Track[], solo: readonly Track[]): Span =>
  solo.length > 0
    ? {
        end: Math.max(...solo.map(spanEndOf)),
        start: Math.min(...solo.map((t) => t.start)),
      }
    : { end: timelineLength(tracks), start: 0 };

/**
 * Keeps the frame's elements drawn at the clock's time: the player bound again whenever the page
 * changes, or the frame draws its elements anew (drawn only once the camera reached it, say), and
 * moved by the screen's frames while playing.
 */
const usePlayer = (
  frame: string | null,
  page: DesignNode | null,
  tracks: readonly Track[],
  span: Span
) => {
  const playing = useRef<Playing | null>(null);
  const spanRef = useRef(span);
  spanRef.current = span;
  const [drawnAnew, bindAgain] = useReducer((n: number) => n + 1, 0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a frame drawn anew binds again.
  useEffect(() => {
    if (frame === null || page === null) {
      return;
    }
    const made = playOn(frame, page, tracks);
    playing.current = made;
    made?.draw(Math.min(usePrototype.getState().time, spanRef.current.end));
    return () => {
      made?.stop();
      playing.current = null;
    };
  }, [frame, page, tracks, drawnAnew]);

  useEffect(() => {
    if (frame === null || tracks.length === 0) {
      return;
    }
    // Each time the frame draws: a player holding none of what it now draws binds again.
    const check = () => {
      const now = playing.current;
      if (now === null || now.stale()) {
        bindAgain();
      }
    };
    return frameOf(frame).listen({ ready: check, rendered: check });
  }, [frame, tracks.length]);

  useEffect(
    () =>
      usePrototype.subscribe((s) =>
        playing.current?.draw(Math.min(s.time, spanRef.current.end))
      ),
    []
  );

  const isPlaying = usePrototype((s) => s.playing);
  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    let last = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      usePrototype.getState().advance(now - last, spanRef.current);
      last = now;
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [isPlaying]);
};

const LABEL_WIDTH = 132;

/** Ruler steps, in ms: the first that leaves room for its label. */
const TICKS = [50, 100, 200, 250, 500, 1000, 2000, 5000];

/** A time on the timeline: in ms under a second, in seconds from one. */
export const formatMs = (ms: number) =>
  ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;

/** A bar's drag: which edge, from where, and what it reads now. */
interface BarDrag {
  readonly id: string;
  /** Which of the element's animations. */
  readonly index: number;
  readonly kind: "delay" | "duration";
  readonly start: number;
  readonly value: number;
  readonly x: number;
}

const withDrag = (animation: Animation, drag: BarDrag): Animation => {
  if (drag.kind === "delay") {
    return { ...animation, delay: drag.value };
  }
  return {
    ...animation,
    transition: { ...animation.transition, duration: drag.value },
  };
};

export const Timeline = () => {
  const frame = usePrototypeFrame();
  const page = usePageOf(frame);
  const allTracks = useMemo(() => (page ? tracksOf(page) : []), [page]);
  const soloId = usePrototype((s) => s.solo);
  const soloed = useMemo(
    () => allTracks.filter((t) => t.id === soloId),
    [soloId, allTracks]
  );
  const soloNode = page && soloId ? findNode(page, soloId) : null;
  const solo = soloed.length > 0 && soloNode ? soloNode : null;
  const tracks = solo ? soloed : allTracks;
  const span = spanOf(allTracks, solo ? soloed : []);
  usePlayer(frame, page, tracks, span);

  const time = usePrototype((s) => Math.min(s.time, span.end));
  const isPlaying = usePrototype((s) => s.playing);
  const speed = usePrototype((s) => s.speed);
  const loop = usePrototype((s) => s.loop);
  const selected = useEditor((s) =>
    s.selection?.frame === frame ? s.selection.nodeId : null
  );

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
  const total = Math.max(1000, timelineLength(allTracks) * 1.25);
  const perMs = Math.max(width, 1) / total;
  const tick = TICKS.find((t) => t * perMs >= 56) ?? 10_000;

  const [drag, setDrag] = useState<BarDrag | null>(null);
  const scrubbing = useRef<boolean>(false);

  const toggle = () => {
    const s = usePrototype.getState();
    if (s.playing) {
      s.pause();
    } else {
      s.play(span);
    }
  };

  const seekAt = (clientX: number) => {
    const box = lane.current?.getBoundingClientRect();
    if (box) {
      usePrototype.getState().seek((clientX - box.left) / perMs, span);
    }
  };

  const commitDrag = (d: BarDrag) => {
    const track = allTracks.find((t) => t.id === d.id && t.index === d.index);
    const node = page ? findNode(page, d.id) : null;
    if (!(frame && track && node)) {
      return;
    }
    const before =
      d.kind === "delay"
        ? (track.animation.delay ?? 0)
        : durationOf(track.animation.transition);
    if (d.value !== before) {
      updateSelection(
        {
          animation: withAnimationAt(
            node.animation,
            d.index,
            withDrag(track.animation, d)
          ) as unknown as JsonValue,
        },
        d.kind === "delay" ? "Change delay" : "Change duration",
        { frame, nodeId: d.id }
      );
    }
  };

  if (!page) {
    return null;
  }

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the keys its buttons name, from its slider or a button of it
    <section
      aria-label="Timeline"
      className="pointer-events-auto flex max-h-64 flex-col overflow-hidden rounded-lg border bg-sidebar shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
      onKeyDown={(e) => {
        const s = usePrototype.getState();
        if (e.key === " ") {
          toggle();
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
    >
      <div className="flex h-9 shrink-0 items-center gap-1 border-b px-2">
        <IconButton
          onClick={() => usePrototype.getState().seek(span.start, span)}
          size="icon-sm"
          tooltip="To the start (Home)"
        >
          <SkipBack />
        </IconButton>
        <IconButton
          onClick={() => usePrototype.getState().step(-1, false, span)}
          size="icon-sm"
          tooltip="A frame back (←, Shift 100 ms)"
        >
          <StepBack />
        </IconButton>
        <IconButton
          onClick={toggle}
          size="icon-sm"
          tooltip={isPlaying ? "Pause (Space)" : "Play (Space)"}
        >
          {isPlaying ? <Pause /> : <Play />}
        </IconButton>
        <IconButton
          onClick={() => usePrototype.getState().step(1, false, span)}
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
              onClick={() => usePrototype.getState().setSolo(null)}
              size="icon-sm"
              tooltip="Play the whole page"
            >
              <X />
            </IconButton>
          </span>
        ) : null}
        <Segmented<string>
          aria-label="Speed"
          className="w-auto shrink-0"
          onChange={(v) => usePrototype.getState().setSpeed(Number(v) as Speed)}
          options={SPEEDS.map((s) => ({ label: `${s}×`, value: String(s) }))}
          value={String(speed)}
        />
        <IconButton
          aria-pressed={loop}
          className="aria-pressed:bg-accent"
          onClick={() => usePrototype.getState().setLoop(!loop)}
          size="icon-sm"
          tooltip="Loop"
        >
          <Repeat />
        </IconButton>
      </div>
      {allTracks.length === 0 ? (
        <p className="px-3 py-3 font-body-small text-muted-foreground">
          Nothing on this page moves yet. Select an element and add an animation
          in the Design tab.
        </p>
      ) : null}
      <div
        className={cn(
          "min-h-0 overflow-y-auto overflow-x-hidden",
          allTracks.length === 0 && "hidden"
        )}
      >
        <div className="relative flex">
          <div className="shrink-0" style={{ width: LABEL_WIDTH }}>
            <div className="h-6 border-b" />
            {allTracks.map((t) => (
              <div
                className={cn(
                  "group flex h-7 items-center gap-1 pr-1 pl-3 font-body-small",
                  t.id === selected && "bg-accent",
                  solo && t.id !== solo.id && "opacity-40"
                )}
                key={`${t.id}:${t.index}`}
              >
                <button
                  className="min-w-0 flex-1 truncate text-left"
                  onClick={() => frame && select({ frame, nodeId: t.id })}
                  type="button"
                >
                  {t.name}
                </button>
                <IconButton
                  aria-pressed={soloId === t.id}
                  className="size-5 opacity-0 group-hover:opacity-100 aria-pressed:opacity-100"
                  onClick={() =>
                    usePrototype.getState().setSolo(
                      soloId === t.id
                        ? null
                        : // The tracks go by their starts: the element's first is where its solo starts.
                          (allTracks.find((o) => o.id === t.id) ?? t)
                    )
                  }
                  size="icon-sm"
                  tooltip={
                    soloId === t.id
                      ? "Play the whole page"
                      : "Solo: loop only this"
                  }
                >
                  <Repeat1 />
                </IconButton>
              </div>
            ))}
          </div>
          <div
            aria-label="Time"
            aria-valuemax={Math.round(span.end)}
            aria-valuemin={Math.round(span.start)}
            aria-valuenow={Math.round(time)}
            aria-valuetext={formatMs(time)}
            className="relative min-w-0 flex-1 cursor-col-resize border-l outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest("[data-bar]")) {
                return;
              }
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
            ref={lane}
            role="slider"
            tabIndex={0}
          >
            <div className="relative h-6 border-b">
              {Array.from(
                { length: Math.floor(total / tick) + 1 },
                (_, i) => i * tick
              ).map((ms) => (
                <span
                  className="absolute top-0 h-full border-l pl-1 font-body-small text-muted-foreground tabular-nums"
                  key={ms}
                  style={{ left: ms * perMs }}
                >
                  {formatMs(ms)}
                </span>
              ))}
            </div>
            {allTracks.map((t) => {
              const d =
                drag?.id === t.id && drag.index === t.index ? drag : null;
              const start = d?.kind === "delay" ? d.value : t.start;
              const designed = arrivalOf(t.animation.transition);
              // A spring visibly arrives at its duration and settles after it: the bar is the
              // duration, the faint tail the settling, which scales with it.
              const arrive = d?.kind === "duration" ? d.value : designed;
              const settle = t.play * (designed > 0 ? arrive / designed : 1);
              const instant = t.animation.transition.type === "instant";
              const { count, gap } = repeatOf(t.animation);
              const cycle = settle + gap;
              // Each play after the first, as far as the ruler goes.
              const again =
                count > 1 && cycle > 0
                  ? Array.from(
                      {
                        length: Math.min(
                          count - 1,
                          Math.ceil((total - start) / cycle)
                        ),
                      },
                      (_, k) => start + (k + 1) * cycle
                    )
                  : [];
              return (
                <div className="relative h-7" key={`${t.id}:${t.index}`}>
                  {again.map((at) => (
                    <div
                      className="pointer-events-none absolute top-1.5 h-4 rounded-sm bg-foreground/8 ring-1 ring-foreground/12"
                      key={at}
                      style={{
                        left: at * perMs,
                        width: Math.max(4, arrive * perMs),
                      }}
                    />
                  ))}
                  {settle > arrive ? (
                    <div
                      className="pointer-events-none absolute top-2.5 h-2 rounded-r-sm bg-foreground/8"
                      style={{
                        left: (start + arrive) * perMs,
                        width: (settle - arrive) * perMs,
                      }}
                    />
                  ) : null}
                  <div
                    className={cn(
                      "absolute top-1.5 h-4 cursor-grab rounded-sm bg-foreground/15 ring-1 ring-foreground/25 active:cursor-grabbing",
                      t.id === selected && "bg-primary/30 ring-primary",
                      solo && t.id !== solo.id && "opacity-40"
                    )}
                    data-bar
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      // The end's handle, a third of a short bar at most, so its body still moves.
                      const box = e.currentTarget.getBoundingClientRect();
                      const edge =
                        !instant &&
                        e.clientX > box.right - Math.min(8, box.width / 3);
                      setDrag({
                        id: t.id,
                        index: t.index,
                        kind: edge ? "duration" : "delay",
                        start: edge
                          ? durationOf(t.animation.transition)
                          : t.start,
                        value: edge
                          ? durationOf(t.animation.transition)
                          : t.start,
                        x: e.clientX,
                      });
                      if (frame) {
                        select({ frame, nodeId: t.id });
                      }
                    }}
                    onPointerMove={(e) => {
                      if (!d) {
                        return;
                      }
                      const ms = (e.clientX - d.x) / perMs;
                      const value = Math.max(
                        0,
                        Math.round((d.start + ms) / 10) * 10
                      );
                      setDrag({ ...d, value });
                    }}
                    onPointerUp={() => {
                      if (d) {
                        commitDrag(d);
                        setDrag(null);
                      }
                    }}
                    style={{
                      left: start * perMs,
                      width: Math.max(instant ? 4 : 8, arrive * perMs),
                    }}
                  >
                    {instant ? null : (
                      <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-sm bg-foreground/25" />
                    )}
                  </div>
                </div>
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
