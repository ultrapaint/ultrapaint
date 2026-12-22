/**
 * The ground of the main area, the page canvas's and a board view's alike (ADR 0016): what the
 * one camera moves (the layer under it, `useCamera`), panned by the pointer (the middle button,
 * Space held, the pan tool) and by the wheel, zoomed about the pointer with ⌘/Ctrl or a pinch,
 * with the cursors a pan shows, on the surface's background. A pan is followed from the press to
 * the release as every gesture on the canvas is (`pointer-gesture.ts`, ADR 0024), and let go of
 * fast it goes on a little (`throwView`). A press on
 * nothing is the surface's (`onGroundPress`); what else the pointer does on the ground is the
 * caller's.
 */

import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/cn";
import { throwOf } from "../lib/viewport.ts";
import {
  groundIsAt,
  nextView,
  setViewSoon,
  throwView,
} from "../state/camera.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useEditor } from "../state/editor.ts";
import { type Surface, surfaceNow } from "../state/surface.ts";
import { useCamera, useSpacePan, wheelView } from "./camera.ts";
import { useWatchChatKey } from "./click-keys.ts";
import { fromFrame } from "./from-frame.ts";
import { dotsBackground, gridBackground } from "./grid.ts";
import { useWatchMeasureKey } from "./measure-key.ts";
import { followPointer, putBackGesture } from "./pointer-gesture.ts";

/**
 * Whether the hand is out, which pans whatever the pointer is over: Space held, or the pan tool.
 * Nothing on the canvas shows the hover that says a click selects it while it is: a click pans.
 */
export const pansAnywhere = (s: { mode: string; spacePan: boolean }) =>
  s.spacePan || s.mode === "pan";

/** Whether the hand is out (`pansAnywhere`), for what draws a hover. */
export const useHand = () => useEditor(pansAnywhere);

/** Where the pointer was last over the ground, in the window; null while it is off the ground. */
let pointerAt: { x: number; y: number } | null = null;

/**
 * Where the pointer rests over the ground: what comes under it there without its moving (a
 * frame's select layer, as the hand is put down) hit-tests it there.
 */
export const pointerResting = () => pointerAt;

/** The pattern the camera draws on the ground at each zoom: the page's grid when shown, the dots. */
const usePattern = (background: Surface["background"]) => {
  const grid = useCanvasGrid((s) => s.visible);
  if (background === "board") {
    return dotsBackground;
  }
  return grid ? gridBackground : null;
};

export const CanvasGround = ({
  background,
  children,
  cursor,
  groundCursor,
  groundRef,
  onContextMenu,
  onPointerDown,
  onPointerLeave,
  onPointerMove,
  onSize,
  overlay,
}: {
  background: Surface["background"];
  /** What the camera moves: the frames, and what is drawn among them. */
  children: ReactNode;
  /** Cursors a tool shows over all of it while it does not pan. */
  cursor?: string | false;
  /** The cursor a tool shows over the ground itself while it does not pan, as a CSS value. */
  groundCursor?: string;
  /** The ground's element, for what listens to it besides the pointer (drops, pastes). */
  groundRef?: RefObject<HTMLDivElement | null>;
  onContextMenu: (e: ReactMouseEvent) => void;
  /**
   * A press that does not pan; a press on nothing the caller leaves alone is the surface's. What
   * it begins is followed to its release by `followPointer`.
   */
  onPointerDown?: (e: ReactPointerEvent) => void;
  onPointerLeave?: () => void;
  /** The pointer over the ground, as it hovers; `panning` while it pans. */
  onPointerMove?: (e: ReactPointerEvent, panning: boolean) => void;
  /** The ground's size whenever it changes: what can be seen of the frames. */
  onSize?: (size: { height: number; width: number }) => void;
  /** What sits over the ground and does not move with the camera. */
  overlay?: ReactNode;
}) => {
  const own = useRef<HTMLDivElement>(null);
  const ref = groundRef ?? own;
  const layer = useRef<HTMLDivElement>(null);
  const pixels = useRef<HTMLDivElement>(null);
  const pansAll = useEditor(pansAnywhere);
  const [panning, setPanning] = useState(false);
  const pane = useRef<HTMLDivElement>(null);
  useCamera({ canvas: ref, layer, pane, pixels }, usePattern(background));
  useSpacePan();
  useWatchMeasureKey();
  useWatchChatKey();

  const sized = useEffectEvent((size: { height: number; width: number }) =>
    onSize?.(size)
  );
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const measure = () => {
      const { height, left, top, width } = el.getBoundingClientRect();
      groundIsAt({ height, left, top, width });
      sized({ height: el.clientHeight, width: el.clientWidth });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    measure();
    // Wheel: pan, or zoom with ⌘/Ctrl (pinch gestures arrive with ctrlKey). A comment thread
    // scrolls itself, unless it is a pinch, which still zooms; so does a frame that takes input.
    const onWheel = (e: WheelEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) &&
        ((e.target as Element | null)?.closest("[data-canvas-scroll]") ||
          fromFrame(e))
      ) {
        return;
      }
      e.preventDefault();
      wheelView(e);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      el.removeEventListener("wheel", onWheel);
      groundIsAt(null);
      pointerAt = null;
    };
  }, [ref]);

  /** Whether the ground is being panned by the pointer. */
  const pans = useRef<boolean>(false);
  const stopPan = () => {
    pans.current = false;
    setPanning(false);
  };
  // A ground taken away while it pans (a board closed) leaves nothing following the pointer.
  useEffect(
    () => () => {
      if (pans.current) {
        putBackGesture();
      }
    },
    []
  );

  /**
   * A press anywhere on the canvas takes the focus from what had it outside, the chat's composer
   * or a panel's field, as a click on the page would: the presses that draw a marquee or move a
   * frame keep the browser from doing it, so the canvas does. Typing is the canvas's again. A
   * corner's handle, which is on the canvas, gives it up too: the arrows move after a press.
   */
  const onDownCapture = (e: ReactPointerEvent) => {
    const focused = document.activeElement;
    if (
      focused instanceof HTMLElement &&
      focused !== document.body &&
      (!e.currentTarget.contains(focused) ||
        focused.matches("[data-selection-handle]"))
    ) {
      focused.blur();
    }
  };

  const onDown = (e: ReactPointerEvent) => {
    if (!(e.button === 1 || pansAnywhere(useEditor.getState()))) {
      onPointerDown?.(e);
      if (!e.defaultPrevented && e.target === e.currentTarget) {
        surfaceNow().onGroundPress();
      }
      return;
    }
    e.preventDefault();
    // Kept from the frames under the pointer while it pans: their hover would show.
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const from = nextView();
    const { clientX, clientY } = e;
    const thrown = throwOf();
    thrown.add(e.nativeEvent);
    followPointer(e, {
      cancel: stopPan,
      move: (ev) => {
        thrown.add(ev);
        setViewSoon({
          x: from.x + (ev.clientX - clientX),
          y: from.y + (ev.clientY - clientY),
        });
      },
      up: (ev) => {
        stopPan();
        const way = ev ? thrown.at(ev.timeStamp) : null;
        if (ev && way) {
          throwView(way, ev.timeStamp);
        }
      },
    });
    pans.current = true;
    setPanning(true);
  };
  const onMove = (e: ReactPointerEvent) => {
    pointerAt = { x: e.clientX, y: e.clientY };
    onPointerMove?.(e, pans.current);
  };
  const onLeave = () => {
    pointerAt = null;
    onPointerLeave?.();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/noNoninteractiveElementInteractions: the canvas is the pointer's; its menu is on the context menu key too.
    <div
      className={cn(
        "relative h-full w-full overflow-hidden",
        background === "board" ? "bg-board" : "bg-canvas",
        // Frame chrome sets its own cursors; while panning the hand wins everywhere.
        pansAll && "cursor-grab [&_*]:cursor-grab!",
        !pansAll && cursor,
        panning && "cursor-grabbing! [&_*]:cursor-grabbing!"
      )}
      data-board-canvas={background === "board" ? "" : undefined}
      data-canvas
      onContextMenu={onContextMenu}
      onPointerDown={onDown}
      onPointerDownCapture={onDownCapture}
      onPointerLeave={onLeave}
      onPointerMove={onMove}
      ref={ref}
      style={{
        ...(!pansAll && { cursor: groundCursor }),
        // A compositor layer of its own (ADR 0008): a change outside the canvas, a word streamed
        // into a chat, repaints a layer without the canvas's frames in it.
        willChange: "transform",
      }}
    >
      {/* What find in page scrolls, turned into pans: a press goes through it to the ground. */}
      <div className="pointer-events-none absolute inset-0" ref={pane}>
        {/* Moved by the camera, not by rendering: see `useCamera`. */}
        <div
          className="pointer-events-auto absolute top-0 left-0"
          ref={layer}
          style={{ transformOrigin: "0 0" }}
        >
          {children}
        </div>
      </div>
      {/* The pixel grid, over the frames, drawn by the camera once zoomed in far. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        ref={pixels}
      />
      {overlay}
    </div>
  );
};
