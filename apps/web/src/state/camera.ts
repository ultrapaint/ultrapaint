/**
 * The camera: where the canvas is looked at from (`view` in the editor's store, which this
 * module alone writes) and how it moves there. A pan or a zoom waits for the next frame and takes
 * every change of that frame in one; a fit is there at once, a zoom to the selection glides, at
 * once or once its frame is laid out. Each gives way to the next: a move said outright drops what
 * was waiting and lands what was flying; a pan let go of fast goes on a little (`throwView`). Where
 * a move ends is ui-sdk's viewport's to work out (`lib/viewport.ts`), how it gets there is this
 * module's. A move is fitted into what of the canvas is seen, which the canvas on screen measures
 * (`measureViewportWith`). `canvas/camera.ts` draws the view onto the canvas.
 */
import {
  type CanvasRect,
  clampZoom,
  type GroundBox,
  thrownBy,
  type View,
  viewportOf,
} from "../lib/viewport.ts";
import { useDocuments } from "./documents.ts";
import { useEditor } from "./editor.ts";
import { motionReduced } from "./preferences.ts";
import { selectedPageNow } from "./selection.ts";
import { allFrames } from "./surface.ts";

export type { View } from "../lib/viewport.ts";

/**
 * The part of the canvas nothing covers, in the canvas's own coordinates: `x` is where it begins,
 * past the left panel floating over the canvas's left edge.
 */
export interface SeenArea {
  height: number;
  width: number;
  x: number;
}

/** How what of the canvas is seen is measured, while the canvas is on screen. */
let measure: (() => SeenArea) | null = null;
const shownListeners = new Set<() => void>();

/**
 * The canvas on screen says how what of it is seen is measured (its element, less the panels
 * floating over its edges), until the answer is called: it left the screen, for the presentation.
 * A test measures with a stub.
 */
export const measureViewportWith = (measured: () => SeenArea) => {
  measure = measured;
  for (const listener of shownListeners) {
    listener();
  }
  return () => {
    if (measure === measured) {
      measure = null;
    }
  };
};

/**
 * The part of the canvas that can be seen: what is fitted or zoomed into belongs there. Without a
 * canvas on screen, the window less the panels' usual width.
 */
export const viewportSize = (): SeenArea =>
  measure?.() ?? {
    height: window.innerHeight,
    width: window.innerWidth - 544,
    x: 0,
  };

/**
 * How many canvas pixels make one on screen. What is drawn in the zoomed layer at a constant size
 * on screen (names, handles, outlines) is scaled by it. Only what draws such things reads it, so a
 * zoom redraws them and not the frames around them.
 */
export const useInv = () => useEditor((s) => 1 / s.view.zoom);

/** Nothing on screen: the window's corner. */
const NO_GROUND: GroundBox = { height: 0, left: 0, top: 0, width: 0 };

/**
 * Where the ground is in the window, as the ground on screen measured it when it was laid out
 * (`CanvasGround`): a pointer move or a wheel reading it off the DOM would make the browser lay
 * out again what the last one changed, once per event.
 */
let ground = NO_GROUND;

/** The ground on screen says where it is, whenever it is laid out; null as it goes. */
export const groundIsAt = (box: GroundBox | null) => {
  ground = box ?? NO_GROUND;
};

const show = (view: View) => useEditor.setState({ view });

/** Where the canvas is being panned or zoomed to, until the next frame draws it. */
let pendingView: View | null = null;
let viewFrame: number | null = null;

const cancelPendingView = () => {
  if (viewFrame !== null) {
    cancelAnimationFrame(viewFrame);
    viewFrame = null;
  }
  pendingView = null;
};

/** A move of the camera on its way, and where it goes. */
let flight: { frame: number; to: View } | null = null;

/** A mouse wheel's notches gliding there, and the zoom they go to. */
let notchGlide: { frame: number; zoom: number } | null = null;

/** Where the camera is moving to, while it moves: what is there loads first. */
export const viewTarget = (): View | null => flight?.to ?? null;

/** Lets go of what ends a throw, while one goes on (`throwView`); null while none does. */
let endThrow: (() => void) | null = null;

/** Gives up a move waiting for its frame to be laid out (`zoomToSelectionOnceLaidOut`). */
let stopWaiting: () => void = () => undefined;

/**
 * Stops a move of the camera where it is, or one waiting to begin: the user took the canvas, or
 * another move began.
 */
const land = () => {
  stopWaiting();
  endThrow?.();
  if (flight) {
    cancelAnimationFrame(flight.frame);
    flight = null;
  }
  if (notchGlide) {
    cancelAnimationFrame(notchGlide.frame);
    notchGlide = null;
  }
};

/** The view as the next frame will draw it: what a wheel or a drag goes on from. */
export const nextView = (): View => pendingView ?? useEditor.getState().view;

/** Takes a view on the next frame, which draws the last one asked for. */
const showSoon = (view: View) => {
  pendingView = view;
  viewFrame ??= requestAnimationFrame(() => {
    viewFrame = null;
    const next = pendingView;
    pendingView = null;
    if (next) {
      show(next);
    }
  });
};

/** Takes a view at once, over whatever was waiting for the next frame. */
const showNow = (view: View) => {
  cancelPendingView();
  show(view);
};

/** How the view the viewport asks for is reached, while a move asks for one (`moveCamera`). */
let reach: ((view: View) => void) | null = null;

/** The view the viewport is asked about, when it is not the next one (`askFrom`). */
let asked: View | null = null;

/** Draws the view again where it is, for `findIn`. */
let redraw: () => void = () => undefined;

const viewport = viewportOf({
  ground: () => ground,
  move: (view) => {
    if (reach) {
      reach(view);
      return;
    }
    // Nothing of the editor's asked: the browser found something in the page (`findIn`).
    land();
    showSoon(view);
  },
  redraw: () => redraw(),
  view: () => asked ?? nextView(),
});

/** Moves the camera by what `move` asks of the viewport, there as `how` says. */
const moveCamera = (how: (view: View) => void, move: () => void) => {
  land();
  reach = how;
  try {
    move();
  } finally {
    reach = null;
  }
};

/** What the viewport says of the canvas looked at from `view`. */
const askFrom = <T>(view: View, ask: () => T): T => {
  asked = view;
  try {
    return ask();
  } finally {
    asked = null;
  }
};

/** A pointer event's position in the canvas's own coordinates, as the canvas is drawn. */
export const canvasPoint = (clientX: number, clientY: number) =>
  askFrom(useEditor.getState().view, () => viewport.toCanvas(clientX, clientY));

/** Where in the window a point of the canvas is drawn. */
export const windowPoint = (x: number, y: number) =>
  askFrom(useEditor.getState().view, () => viewport.toScreen({ x, y }));

/** The part of the canvas the ground shows, the panels over it included, looked at from `view`. */
export const shownFrom = (view: View): CanvasRect =>
  askFrom(view, () => viewport.visible());

/**
 * Lets the browser's find in page bring a text of the canvas into view, until the answer is
 * called: what it scrolls in `pane`, which holds the canvas's layer alone, pans the canvas
 * instead. The pane then rests scrolled far from its origin: `redrawn` draws the layer that far
 * off, whenever that changes.
 */
export const findIn = (pane: HTMLElement, redrawn: () => void) => {
  redraw = redrawn;
  const stop = viewport.bindFindable(pane);
  return () => {
    stop();
    redraw = () => undefined;
  };
};

/** The nearest a fit (to the frames, to the selection) brings the canvas. */
const FIT_MAX_ZOOM = 4;

/** What a fit leaves free around what it shows, in screen pixels. */
const FIT_PADDING = 60;

/** What a mouse wheel's notch zooms by. */
const NOTCH = 1.25;

/** How much of what is left of a notch's way each frame goes: quick, then easing in. */
const NOTCH_EASE = 0.35;

/** A point of the window, or a way across it, in its pixels. */
interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * Zooms by a mouse wheel's `notches` (in for more than none, out for fewer), about `at` in the
 * window, which stays where it is on the canvas. It glides there in a few frames rather than
 * jumping; a notch while one glides goes on from where that one was going. At once when the system
 * asks for reduced motion.
 */
export const zoomNotches = (notches: number, at: Point) => {
  const going = notchGlide?.zoom ?? nextView().zoom;
  const target = clampZoom(going * NOTCH ** notches);
  cancelPendingView();
  const toward = (zoom: number) =>
    moveCamera(showNow, () => viewport.zoomTo(zoom, at));
  if (typeof matchMedia !== "undefined" && motionReduced()) {
    toward(target);
    return;
  }
  land();
  const step = () => {
    const was = useEditor.getState().view.zoom;
    const left = Math.log(target / was);
    const done = Math.abs(left) < 0.002;
    toward(done ? target : was * Math.exp(left * NOTCH_EASE));
    notchGlide = done
      ? null
      : { frame: requestAnimationFrame(step), zoom: target };
  };
  notchGlide = { frame: requestAnimationFrame(step), zoom: target };
};

const FLIGHT_MS = 320;

const easeInOut = (k: number) =>
  k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;

/**
 * Moves the camera to `to` over a third of a second, the point in the middle of `seen`
 * gliding while the zoom changes evenly in scale, so the way from one place to the other is
 * seen. At once when the system asks for reduced motion.
 */
const flyTo = (to: View, seen: SeenArea) => {
  const start = useEditor.getState().view;
  const still =
    typeof requestAnimationFrame === "undefined" ||
    typeof matchMedia === "undefined" ||
    motionReduced();
  if (
    still ||
    (start.x === to.x && start.y === to.y && start.zoom === to.zoom)
  ) {
    show(to);
    return;
  }
  // The screen point that stays the middle of what is seen, in the canvas at each end.
  const mx = seen.x + seen.width / 2;
  const my = seen.height / 2;
  const a = { x: (mx - start.x) / start.zoom, y: (my - start.y) / start.zoom };
  const b = { x: (mx - to.x) / to.zoom, y: (my - to.y) / to.zoom };
  const za = Math.log(start.zoom);
  const zb = Math.log(to.zoom);
  let began: number | null = null;
  const step = (time: number) => {
    began ??= time;
    const k = Math.min(1, (time - began) / FLIGHT_MS);
    if (k >= 1 || !flight) {
      flight = null;
      show(to);
      return;
    }
    const e = easeInOut(k);
    const zoom = Math.exp(za + (zb - za) * e);
    const cx = a.x + (b.x - a.x) * e;
    const cy = a.y + (b.y - a.y) * e;
    show({ x: mx - cx * zoom, y: my - cy * zoom, zoom });
    flight.frame = requestAnimationFrame(step);
  };
  flight = { frame: requestAnimationFrame(step), to };
};

/** How little of a throw's way is left, in screen pixels, when it is over. */
const THROW_END = 0.5;

/**
 * Goes on with a pan let go of fast, `way` screen pixels further, slowing to a stop: `released` is
 * when it was let go, on the clock of the events. It stops where it is at the next press, wheel or
 * key, or when the window loses the focus, and gives way to any other move; Escape stops it and does
 * nothing else, wherever the focus is. A key held since before is no news: Space still pans. None at
 * all when the system asks for reduced motion.
 */
export const throwView = (way: Point, released: number) => {
  const start = nextView();
  land();
  showNow(start);
  if (motionReduced()) {
    return;
  }
  const to = { ...start, x: start.x + way.x, y: start.y + way.y };
  const length = Math.hypot(way.x, way.y);
  const step = (time: number) => {
    const done = thrownBy(time - released);
    if (length * (1 - done) < THROW_END) {
      land();
      show(to);
      return;
    }
    show({ ...start, x: start.x + way.x * done, y: start.y + way.y * done });
    flight = { frame: requestAnimationFrame(step), to };
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat) {
      return;
    }
    land();
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  // Heard as they begin their way: what is pressed acts on a canvas that stands still.
  const options = { capture: true, passive: true } as const;
  window.addEventListener("pointerdown", land, options);
  window.addEventListener("wheel", land, options);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", land);
  endThrow = () => {
    endThrow = null;
    window.removeEventListener("pointerdown", land, options);
    window.removeEventListener("wheel", land, options);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", land);
  };
  flight = { frame: requestAnimationFrame(step), to };
};

/**
 * Pans or zooms the canvas on the next frame. A wheel or a pointer reports many times a frame,
 * and the canvas is drawn once a frame: it takes them all in one change.
 */
export const setViewSoon = (view: Partial<View>) =>
  moveCamera(showSoon, () => viewport.setViewport({ ...nextView(), ...view }));

/** Pans by screen pixels on the next frame. */
export const panBy = (dx: number, dy: number) =>
  moveCamera(showSoon, () => viewport.panBy(dx, dy));

/** Zooms by `factor` on the next frame, about `at` in the window, which stays where it is. */
export const zoomAt = (factor: number, at: Point) =>
  moveCamera(showSoon, () => viewport.zoomBy(factor, at));

/** Sets the view at once. Said outright, it goes over whatever was waiting for the next frame. */
export const setView = (view: Partial<View>) => {
  const next = { ...nextView(), ...view };
  cancelPendingView();
  moveCamera(showNow, () => viewport.setViewport(next));
};

/** Zooms by `factor` at once, about the middle of what of the canvas is seen. */
export const zoomBy = (factor: number) => {
  const { height, width, x } = viewportSize();
  moveCamera(showNow, () =>
    viewport.zoomBy(factor, {
      x: ground.left + x + width / 2,
      y: ground.top + height / 2,
    })
  );
};

const fitTo = (
  seen: SeenArea,
  boxes: { x: number; y: number; width: number; height: number }[],
  /** Glides there, rather than being there at once. */
  glide = false
) => {
  const rect = {
    bottom: Math.max(...boxes.map((b) => b.y + b.height)),
    left: Math.min(...boxes.map((b) => b.x)),
    right: Math.max(...boxes.map((b) => b.x + b.width)),
    top: Math.min(...boxes.map((b) => b.y)),
  };
  // A fit takes the whole view: a pan or zoom still waiting for the next frame (a trackpad's
  // inertia) would otherwise land on top of it.
  cancelPendingView();
  moveCamera(glide ? (view) => flyTo(view, seen) : showNow, () =>
    viewport.fit(rect, {
      // A small thing fitted is shown at 400% at most: further in is asked for, never jumped to.
      maxZoom: FIT_MAX_ZOOM,
      // What is seen is the ground less the panels over it.
      padding: {
        bottom: ground.height - seen.height + FIT_PADDING,
        left: seen.x + FIT_PADDING,
        right: ground.width - seen.x - seen.width + FIT_PADDING,
        top: FIT_PADDING,
      },
    })
  );
};

/** Glides to fit these boxes of the canvas into what of it is seen: a page and its variations. */
export const zoomToBoxes = (
  boxes: readonly { x: number; y: number; width: number; height: number }[]
) => {
  if (boxes.length > 0) {
    fitTo(viewportSize(), [...boxes], true);
  }
};

/** Fits everything on the canvas, pages and nodes, into what of it is seen. */
export const zoomToFit = () => {
  const frames = Object.values(allFrames());
  if (frames.length === 0) {
    return;
  }
  fitTo(viewportSize(), frames);
};

interface Box {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

/**
 * What of a node a zoom to it goes to, in the canvas's pixels: the part of it its frame shows. A
 * node drawn outside its frame (an element the Animations place holds at an end off the page, or a
 * rect measured while it was there) goes to the frame, so the frame stays on the screen.
 */
export const zoomTargetOf = (frame: Box, rect: Box | undefined): Box => {
  if (!rect) {
    return frame;
  }
  const x1 = Math.max(frame.x, frame.x + rect.x);
  const y1 = Math.max(frame.y, frame.y + rect.y);
  const x2 = Math.min(frame.x + frame.width, frame.x + rect.x + rect.width);
  const y2 = Math.min(frame.y + frame.height, frame.y + rect.y + rect.height);
  if (x2 - x1 < 1 || y2 - y1 < 1) {
    return frame;
  }
  return { height: y2 - y1, width: x2 - x1, x: x1, y: y1 };
};

/** Glides to the page selected, or the node selected: what its frame shows of it, its frame else. */
export const zoomToSelection = () => {
  const seen = viewportSize();
  const { selection, rects } = useEditor.getState();
  const frames = allFrames();
  const selectedPage = selectedPageNow();
  const pageFrame = selectedPage ? frames[selectedPage] : undefined;
  if (pageFrame) {
    fitTo(seen, [pageFrame], true);
    return;
  }
  if (!selection) {
    return;
  }
  const frame = frames[selection.frame];
  if (!frame) {
    return;
  }
  fitTo(
    seen,
    [zoomTargetOf(frame, rects[selection.frame]?.[selection.nodeId])],
    true
  );
};

/**
 * Glides to the selection once `frame` is laid out: the canvas on screen (the presentation left, the
 * panels beside it placed) and the frame's box known, a node beside the pages once its document
 * is read. The frame need not be drawn: one off screen is drawn once the camera is there. Gives
 * way to any move of the camera meanwhile, this one asked again included, and gives up when the
 * canvas changes or the presentation opens.
 */
export const zoomToSelectionOnceLaidOut = (frame: string) => {
  land();
  const { canvas } = useEditor.getState();
  const offs: (() => void)[] = [];
  const stop = () => {
    for (const off of offs.splice(0)) {
      off();
    }
    if (stopWaiting === stop) {
      stopWaiting = () => undefined;
    }
  };
  /** Whether it is done waiting, there or given up. */
  const check = (): boolean => {
    const editor = useEditor.getState();
    if (editor.canvas !== canvas || editor.workspace !== "design") {
      stop();
      return true;
    }
    if (!(measure && allFrames()[frame])) {
      return false;
    }
    stop();
    zoomToSelection();
    return true;
  };
  if (check()) {
    return;
  }
  shownListeners.add(check);
  offs.push(
    () => shownListeners.delete(check),
    useEditor.subscribe(check),
    useDocuments.subscribe(check)
  );
  stopWaiting = stop;
};
