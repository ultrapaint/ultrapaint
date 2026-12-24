/**
 * The canvas's camera, kept out of React. A pan or a zoom changes the view in the store once a
 * frame; the layer of frames and the grid are moved here, written straight onto the elements, and
 * nothing is rendered again for it. What depends on the view reads only what it needs: the zoom
 * (`useInv`), or which frames are near the screen (`useFramesInView`), which changes far less
 * often than the view.
 */
import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  isTyping,
  matchesChord,
  overlayOpen,
  parseChord,
} from "../lib/keys.ts";
import { sayZoom } from "../lib/say-zoom.ts";
import {
  findIn,
  measureViewportWith,
  panBy,
  type SeenArea,
  shownFrom,
  type View,
  viewTarget,
  zoomAt,
  zoomNotches,
} from "../state/camera.ts";
import { cardFrame, useComments } from "../state/comments.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { usePreferences } from "../state/preferences.ts";
import { useProject } from "../state/project.ts";
import { allFrames } from "../state/surface.ts";
import { asideBy, useVariations } from "../state/variations.ts";
import { useDrag } from "./drag.ts";
import { isWarm, LOADING_MAX, letFind, onPoolChange } from "./editor-frame.ts";
import { pixelGridBackground } from "./grid.ts";
import { framesNear, framesToShow, isNear, NEAR_MARGIN } from "./mounting.ts";
import { holdsKeys } from "./placed-text.ts";

/**
 * A length that keeps its size on screen whatever the zoom: `n` screen pixels, drawn in the
 * zoomed layer. The camera keeps `--inv` on the layer, so what is drawn this way follows a zoom
 * without being rendered again.
 */
export const screenPx = (n: number) => `calc(${n}px * var(--inv))`;

/** Scales what is drawn in the zoomed layer back to its size on screen. */
export const UNZOOM = "scale(var(--inv))";

/** A length of the canvas as it is on screen, in what `UNZOOM` scales back to screen size. */
export const onScreen = (n: number) => `calc(${n}px / var(--inv))`;

const writeInv = (el: HTMLElement, zoom: number) =>
  el.style.setProperty("--inv", String(1 / zoom));

/**
 * Keeps `--inv` exact on one element at every frame of a gesture, where the layer's follows the
 * zoom only once it has drifted: for the few things that must not grow or shrink as the view
 * zooms, as Figma's do not (the selection's size and agent's button, ADR 0024). Only that
 * element's own subtree is styled again each frame.
 */
export const useExactInv = (ref: RefObject<HTMLElement | null>) => {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    writeInv(el, useEditor.getState().view.zoom);
    return useEditor.subscribe((s, prev) => {
      if (s.view.zoom !== prev.view.zoom) {
        writeInv(el, s.view.zoom);
      }
    });
  }, [ref]);
};

/** How long after the view last moved the layer is drawn sharp. */
const SETTLE_MS = 200;

/**
 * Calls `rested` once the view has not `moved` for `ms`, and not before the browser has drawn its
 * last move: where that takes longer than `ms`, the hand's next move is waiting behind it, and is
 * heard before a timer set from the frame that follows.
 */
const restAfter = (ms: number, rested: () => void) => {
  let nextFrame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    if (nextFrame !== undefined) {
      cancelAnimationFrame(nextFrame);
    }
  };
  return {
    moved: () => {
      stop();
      const at = performance.now();
      nextFrame = requestAnimationFrame(() => {
        timer = setTimeout(rested, at + ms - performance.now());
      });
    },
    stop,
  };
};

/**
 * With more frames than this on screen, the layer is drawn again and `--inv` written less often
 * while the view moves: with 300, doing so took longer than the time to the next, and the canvas
 * fell behind the hand.
 */
const MANY_FRAMES = 100;

/** Whether more than that are on screen, or within `margin` of it, in the canvas's pixels. */
const hasMany = (view: View, margin = 0) =>
  framesNear(allFrames(), shownFrom(view), margin).size > MANY_FRAMES;

/** How far past the zoom it was drawn at the moving layer is zoomed in before it is drawn again. */
const SHARPEN_AT = { few: 1.5, many: 3 };

/** How far the zoom of a moving view drifts, in or out, before `--inv` follows it (in log scale). */
const INV_DRIFT = { few: Math.log(1.15), many: Math.log(2) };

/**
 * Whether what is around a frame could be seen at a view, by the frame's element and the zoom what
 * is around it is sized for. Zoomed in since, that has grown with the frame, and reaches as much
 * farther. Always for a frame without a box, just made or on its way out, for the one a comment's
 * card hangs from, however far, and for a node dragged on the canvas, which is not at its box.
 */
const nearAt = (view: View) => {
  const boxes = allFrames();
  const shown = shownFrom(view);
  const { room } = useVariations.getState();
  const { dragged } = useDrag.getState();
  const card = cardFrame(useComments.getState());
  return (el: HTMLElement, zoom: number) => {
    const id = el.dataset.frame ?? "";
    const box = boxes[id];
    return (
      !box ||
      id === card ||
      (dragged?.kind === "loose" && id === dragged.frame) ||
      isNear(
        asideBy(box, room[id]),
        shown,
        NEAR_MARGIN / Math.min(zoom, view.zoom)
      )
    );
  };
};

/**
 * Keeps a write of `--inv` on the layer from styling what is around the frames far off screen while
 * the view moves: each keeps the one it had, as its own, until it comes near.
 */
const farFrames = (layerEl: HTMLElement) => {
  /** The frames with an `--inv` of their own, and the zoom it is for. */
  const kept = new Map<HTMLElement, number>();
  const letGo = (el: HTMLElement) => {
    el.style.removeProperty("--inv");
    kept.delete(el);
  };
  return {
    /** Has the far frames keep the layer's `--inv`, which is for `zoom` and about to change. */
    keepInv: (view: View, zoom: number) => {
      const near = nearAt(view);
      for (const el of layerEl.querySelectorAll<HTMLElement>("[data-frame]")) {
        if (!(kept.has(el) || near(el, zoom))) {
          writeInv(el, zoom);
          kept.set(el, zoom);
        }
      }
    },
    /** Has every frame follow the layer again. */
    letGoAll: () => {
      for (const el of kept.keys()) {
        letGo(el);
      }
    },
    /** Has the frames that have come near follow the layer again. */
    letGoNear: (view: View) => {
      if (kept.size === 0) {
        return;
      }
      const near = nearAt(view);
      for (const [el, zoom] of kept) {
        if (near(el, zoom)) {
          letGo(el);
        }
      }
    },
  };
};

const GRID_STYLES = [
  "backgroundImage",
  "backgroundPosition",
  "backgroundSize",
] as const;

/** Draws a background onto an element, or takes it off: nothing given, every part goes. */
const paint = (
  el: HTMLElement,
  drawn: Partial<Record<(typeof GRID_STYLES)[number], string | number>> = {}
) => {
  for (const key of GRID_STYLES) {
    el.style[key] = String(drawn[key] ?? "");
  }
};

/** What the browsers open their find field with, which the editor leaves to them. */
const FIND_KEYS = ["mod+f", "f3"].map(parseChord);

/** How soon after its key the find field has the focus: a window left later is left for another. */
const FIND_OPENS_MS = 1000;

/**
 * Lets the browser's find in page reach every text of the canvas: a text it finds is panned to
 * (`findIn`). It looks in nothing inert, and only where a person could scroll, so the frames are
 * findable and the pane scrolls while the find field has the focus: from the window's losing it
 * right after one of the find keys, until it has it back. While the window has the focus the pane
 * never scrolls, by a key, the wheel or the focus either. `redrawn` is told when the layer is to be
 * drawn again.
 */
const foundInPage = (pane: HTMLElement, redrawn: () => void) => {
  let stop: (() => void) | null = null;
  /** When the last key pressed was one a browser opens its find field with. */
  let asked: number | null = null;
  const onKey = (e: KeyboardEvent) => {
    asked = FIND_KEYS.some((chord) => matchesChord(chord, e))
      ? performance.now()
      : null;
  };
  const away = () => {
    if (stop || asked === null || performance.now() - asked > FIND_OPENS_MS) {
      return;
    }
    pane.style.overflow = "scroll";
    pane.style.scrollbarWidth = "none";
    // Chrome makes a stop of Tab of what scrolls and holds nothing to focus.
    pane.tabIndex = -1;
    stop = findIn(pane, redrawn);
    letFind(true);
  };
  const back = () => {
    asked = null;
    if (!stop) {
      return;
    }
    stop();
    stop = null;
    letFind(false);
    pane.style.overflow = "";
    pane.style.scrollbarWidth = "";
    pane.removeAttribute("tabindex");
  };
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", away);
  window.addEventListener("focus", back);
  return () => {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", away);
    window.removeEventListener("focus", back);
    back();
  };
};

/**
 * Keeps the layer of frames at the view, and the grid with it when it is shown, until the answer
 * is called. While the view moves the layer is promoted (`will-change`), so a pan or a zoom moves
 * what is already drawn rather than drawing it again each frame; zoomed in far past what it was
 * drawn at, it is drawn again, so it does not blur, and once the view rests the promotion goes and
 * the browser draws the layer sharp at its zoom. What keeps its size on screen (`--inv`) follows the
 * zoom a few times a gesture, off screen only once it comes near (`farFrames`), and exactly at rest.
 * How often is by how many frames are on screen (`MANY_FRAMES`); with many, the layer is marked
 * `data-zooming-many` until the zoom rests, for what can do without being there meanwhile.
 */
const follow = (
  {
    canvasEl,
    layerEl,
    paneEl,
    pixelsEl,
  }: {
    canvasEl: HTMLElement;
    layerEl: HTMLElement;
    paneEl: HTMLElement;
    pixelsEl: HTMLElement | null;
  },
  background: Background | null
): (() => void) => {
  let drawnZoom: number | null = null;
  let moving = false;
  const far = farFrames(layerEl);
  // Whether many frames were on screen since the view last rested. Zoomed in to a few of them, a
  // redraw draws those few, but a write of `--inv` styles what is around all that are near.
  let manySinceRest = false;
  // How far the pane is scrolled, while the browser may find a text in it (`foundInPage`).
  let scrolled = { x: 0, y: 0 };
  const draw = (view: View) => {
    const { x, y, zoom } = view;
    manySinceRest ||= moving && hasMany(view);
    if (manySinceRest && zoom !== drawnZoom) {
      layerEl.dataset.zoomingMany = "";
    }
    layerEl.style.transform = `translate(${x + scrolled.x}px, ${y + scrolled.y}px) scale(${zoom})`;
    // What is around every frame but the far ones is styled again when `--inv` changes: while the
    // view moves it follows the zoom only once it has drifted, a few times a gesture rather than
    // every frame.
    if (
      zoom !== drawnZoom &&
      (!moving ||
        drawnZoom === null ||
        Math.abs(Math.log(zoom / drawnZoom)) >
          INV_DRIFT[
            manySinceRest && hasMany(view, NEAR_MARGIN / zoom) ? "many" : "few"
          ])
    ) {
      if (moving && drawnZoom !== null) {
        far.keepInv(view, drawnZoom);
      }
      drawnZoom = zoom;
      writeInv(layerEl, zoom);
    }
    far.letGoNear(view);
    if (background) {
      paint(canvasEl, background(view));
    }
    if (pixelsEl) {
      paint(pixelsEl, pixelGridBackground(view));
    }
  };
  draw(useEditor.getState().view);
  const stopFinding = foundInPage(paneEl, () => {
    scrolled = { x: paneEl.scrollLeft, y: paneEl.scrollTop };
    draw(useEditor.getState().view);
  });
  // The zoom the promoted layer was drawn at: zoomed in far past it, the layer is drawn again.
  let rasterZoom: number | null = null;
  const rest = () => {
    moving = false;
    manySinceRest = false;
    rasterZoom = null;
    delete layerEl.dataset.zoomingMany;
    far.letGoAll();
    draw(useEditor.getState().view);
    layerEl.style.willChange = "";
  };
  const resting = restAfter(SETTLE_MS, rest);
  const off = useEditor.subscribe((s, prev) => {
    if (s.view === prev.view) {
      return;
    }
    moving = true;
    draw(s.view);
    if (
      rasterZoom === null ||
      s.view.zoom > rasterZoom * SHARPEN_AT[hasMany(s.view) ? "many" : "few"]
    ) {
      layerEl.style.willChange = "";
      rasterZoom = s.view.zoom;
      requestAnimationFrame(() => {
        if (moving) {
          layerEl.style.willChange = "transform";
        }
      });
    }
    resting.moved();
  });
  return () => {
    off();
    stopFinding();
    resting.stop();
    // A promotion still waiting for its frame would outlast the gesture.
    moving = false;
    delete layerEl.dataset.zoomingMany;
    far.letGoAll();
    layerEl.style.willChange = "";
    paint(canvasEl);
    if (pixelsEl) {
      paint(pixelsEl);
    }
  };
};

/** How far a panel floating over one edge of the canvas reaches into it; a hidden one, not at all. */
const coverOf = (rect: DOMRect, side: "left" | "right") => {
  const panel = document
    .querySelector(`[data-canvas-cover="${side}"]`)
    ?.getBoundingClientRect();
  if (!panel || panel.width === 0) {
    return 0;
  }
  return Math.max(
    0,
    side === "left" ? panel.right - rect.left : rect.right - panel.left
  );
};

/**
 * The part of the canvas that can be seen, in the canvas's own coordinates: the side panels float
 * over the canvas's edges, and what is fitted or zoomed into belongs in what is left between them.
 */
const seenOf = (el: HTMLElement): SeenArea => {
  const rect = el.getBoundingClientRect();
  const left = coverOf(rect, "left");
  const right = coverOf(rect, "right");
  return { height: rect.height, width: rect.width - left - right, x: left };
};

/** What a canvas draws under its frames at a view: the page canvas's grid, a board's dots. */
export type Background = (view: View) => CSSProperties;

/**
 * Moves the canvas's layer of frames and what is drawn under them (the grid, when it is shown)
 * with the view (see `follow`), and measures what of the canvas is seen for the camera while it
 * is on screen: from the moment it is laid out, as the panels beside it are, before the browser
 * paints.
 */
export const useCamera = (
  {
    canvas,
    layer,
    pane,
    pixels,
  }: {
    canvas: RefObject<HTMLDivElement | null>;
    layer: RefObject<HTMLDivElement | null>;
    /** What holds the layer alone, and fills the canvas. */
    pane: RefObject<HTMLDivElement | null>;
    /** What draws the pixel grid over the frames, zoomed in far (`pixelGridBackground`). */
    pixels: RefObject<HTMLDivElement | null>;
  },
  background: Background | null
) => {
  useLayoutEffect(() => {
    const el = canvas.current;
    return el ? measureViewportWith(() => seenOf(el)) : undefined;
  }, [canvas]);
  useLayoutEffect(() => {
    if (!(canvas.current && layer.current && pane.current)) {
      return;
    }
    return follow(
      {
        canvasEl: canvas.current,
        layerEl: layer.current,
        paneEl: pane.current,
        pixelsEl: pixels.current,
      },
      background
    );
  }, [canvas, layer, background, pane, pixels]);
};

/**
 * Notches of a mouse wheel in `e`, or null for a trackpad's stream: a wheel reports lines or pages,
 * or a large jump at once, where a trackpad reports pixels a little at a time.
 */
const notchesOf = (e: WheelEvent): number | null => {
  if (e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) {
    return -Math.sign(e.deltaY);
  }
  return Math.abs(e.deltaY) >= NOTCH_DELTA ? -Math.sign(e.deltaY) : null;
};

/** A wheel event moving this far at once is a notch of a mouse wheel. */
const NOTCH_DELTA = 40;

/**
 * A wheel over a canvas, the page canvas's or a board view's: a pan, or with ctrl or meta (a
 * pinch arrives with ctrl) a zoom about the pointer.
 */
export const wheelView = (e: WheelEvent) => {
  // A mouse wheel zooms on its own when the person chose so; a trackpad's two fingers still pan.
  const wheelZooms =
    usePreferences.getState().scrollWheel === "zoom" &&
    !e.shiftKey &&
    notchesOf(e) !== null;
  if (e.ctrlKey || e.metaKey || wheelZooms) {
    const at = { x: e.clientX, y: e.clientY };
    // A mouse wheel zooms a step a notch, gliding; a pinch or a trackpad follows the fingers.
    const notches = notchesOf(e);
    sayZoom();
    if (notches === null) {
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), at);
    } else {
      zoomNotches(notches, at);
    }
  } else {
    panBy(-e.deltaX, -e.deltaY);
  }
};

/** The focus is in the timeline, which Space plays (`data-space-plays`). */
const inTimeline = ({ target }: KeyboardEvent) =>
  target instanceof Element && target.closest("[data-space-plays]") !== null;

/**
 * Space held pans whatever the tool, while a canvas is on screen: unless it is typed into a field
 * or for a text just placed (`placed-text.ts`),
 * the focus is in the timeline, or a dialog, a menu or the settings are open, whose key it is then
 * (as `windowScopes` has it).
 */
const spacePans = (e: KeyboardEvent) =>
  !(
    isTyping(e) ||
    holdsKeys() ||
    inTimeline(e) ||
    overlayOpen() ||
    useProject.getState().settingsOpen
  );

/**
 * Space held pans for as long as it is held. While it pans the key is the pan's alone: the window
 * takes it before what has the focus, so a focused button (a tool of the toolbar, a toggle) is
 * never pressed by it, on the press, its repeats or the release. The pan ends when Space is
 * released, wherever the focus went meanwhile, and when the window or the page is left, where
 * that release never arrives.
 */
export const useSpacePan = () => {
  useEffect(() => {
    const store = useEditor.getState;
    // The Space now down is the pan's: a held key's repeats are for what its press was, so one
    // that picked an option, its list then closed, never pans.
    let ours = false;
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space") {
        return;
      }
      if (!e.repeat) {
        ours = spacePans(e);
      }
      if (!ours) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (!store().spacePan) {
        store().setSpacePan(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && store().spacePan) {
        e.preventDefault();
        e.stopPropagation();
        store().setSpacePan(false);
      }
    };
    const end = () => store().setSpacePan(false);
    const hidden = () => {
      if (document.hidden) {
        end();
      }
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", end);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", end);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
};

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((id) => b.has(id));

/** How long a zoom rests before the frames it brought near are drawn. */
const ZOOM_REST_MS = 120;

type EditorState = ReturnType<typeof useEditor.getState>;

/**
 * The frames to show next, from those shown and the screen's size, as the view, the frames and
 * a drag have them now.
 */
const framesShownNext = (
  shown: ReadonlySet<string>,
  seen: { readonly height: number; readonly width: number }
): Set<string> => {
  const boxes = allFrames();
  const now = useEditor.getState().view;
  // While the camera glides to a place, what is there loads, not what it passes over: the
  // frames shown stay while they are near, and only those where it goes are added.
  const target = viewTarget();
  const view = target ?? now;
  const nearTo = (at: View) =>
    framesNear(boxes, shownFrom(at), NEAR_MARGIN / at.zoom);
  const near = nearTo(view);
  if (target) {
    for (const id of nearTo(now)) {
      if (shown.has(id)) {
        near.add(id);
      }
    }
  }
  const next = framesToShow({
    boxes,
    loadingMax: LOADING_MAX,
    near,
    screen: seen,
    shown,
    view,
    warm: isWarm,
  });
  const { dragged } = useDrag.getState();
  if (dragged?.kind === "loose") {
    next.add(dragged.frame);
  }
  return next;
};

/** A zoom by the user, not a glide to a place (which loads where it goes). */
const zoomedBy = (s: EditorState, prev: EditorState) =>
  s.view.zoom !== prev.view.zoom && !viewTarget();

/** What changes which frames are near the screen, or where they are. */
const movesFrames = (s: EditorState, prev: EditorState) =>
  s.view !== prev.view ||
  s.frames !== prev.frames ||
  s.sizes !== prev.sizes ||
  s.held !== prev.held ||
  s.canvas !== prev.canvas;

/**
 * Whether a zoom goes on: `zoomed` says one did, and `rested` is called once none has for
 * `ZOOM_REST_MS` (`restAfter`). `stop` lets go of the wait.
 */
const zoomRest = (rested: () => void) => {
  let zooming = false;
  const rest = restAfter(ZOOM_REST_MS, () => {
    zooming = false;
    rested();
  });
  return {
    stop: rest.stop,
    zoomed: () => {
      zooming = true;
      rest.moved();
    },
    zooming: () => zooming,
  };
};

/**
 * The frames to show: those near the screen, worked out once a frame from the view, the frames
 * and the nodes on the canvas, and handed to React only when the set changes. A frame whose
 * preview is loaded (kept by the pool) shows at once; the others load a few at a time, nearest the
 * middle first (`framesToShow`). A node dragged by its name is shown: it is where the pointer is.
 * While a zoom goes on the frames shown stay as they are, a page drawn being a frame's whole work:
 * the ones it brought near are drawn once it has rested `ZOOM_REST_MS`. A glide (a fit, a zoom to
 * the selection) loads where it goes at once.
 */
export const useFramesInView = (screen: {
  height: number;
  width: number;
}): ReadonlySet<string> => {
  const [inView, setInView] = useState<ReadonlySet<string>>(() => new Set());
  const shown = useRef<ReadonlySet<string>>(inView);
  const { height, width } = screen;
  useEffect(() => {
    let pending: number | null = null;
    // A zoom going on: nothing is drawn anew until it rests.
    const zoom = zoomRest(() => soon());
    const update = () => {
      pending = null;
      if (zoom.zooming()) {
        return;
      }
      const next = framesShownNext(shown.current, { height, width });
      if (!sameSet(shown.current, next)) {
        shown.current = next;
        setInView(next);
      }
    };
    // Several stores may change in one go (a canvas opened, then its view): one look at them all.
    const soon = () => {
      pending ??= requestAnimationFrame(update);
    };
    update();
    const offs = [
      useEditor.subscribe((s, prev) => {
        if (zoomedBy(s, prev)) {
          zoom.zoomed();
        }
        if (movesFrames(s, prev)) {
          soon();
        }
      }),
      useDocuments.subscribe((s, prev) => {
        if (s.docs !== prev.docs) {
          soon();
        }
      }),
      // Its breakpoints say how large a node on the canvas is drawn.
      useDesignSystem.subscribe((s, prev) => {
        if (s.designSystem !== prev.designSystem) {
          soon();
        }
      }),
      useDrag.subscribe((s, prev) => {
        if (s.dragged !== prev.dragged) {
          soon();
        }
      }),
      // A preview that drew lets the next one load.
      onPoolChange(soon),
    ];
    return () => {
      for (const off of offs) {
        off();
      }
      if (pending !== null) {
        cancelAnimationFrame(pending);
      }
      zoom.stop();
    };
  }, [height, width]);
  return inView;
};
