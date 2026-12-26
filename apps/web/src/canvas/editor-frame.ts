/**
 * The frames the editor draws pages in, shadow roots of its own page (ADR 0008): a frame of the
 * canvas, the presentation, the boards, the pictures. `frameOf(id)` is
 * the one handle on frame `id`; it opens the frame (`open`: its host, placed in a holder and drawn
 * by the preview), says what it says (`listen`, one listener per kind), tells it what to draw
 * (`render`, which skips what it shows already) and asks it what is where, answered at once
 * (`hitTest`, `measure`). How its host is shown (its class, style, title, whether it
 * takes input, whether it is away) it tells the preview, which writes the host (`show`).
 *
 * The handle outlives the frame it speaks to. What it was asked to keep (the nodes it watches,
 * the skeletons, how its host is shown) is told again to the frame opened next, so a caller says
 * it once whether or not the frame is drawn yet.
 *
 * It does not outlive what it is for. With no frame open, nobody listening and no nodes to tell
 * the next frame, it is forgotten once the turn that left it so is over, and `frameOf(id)` makes
 * another when asked: a caller asks for the handle where it uses it, and holds on to one only
 * for as long as it listens to it. How a host is shown is said by what opens the frame, after it
 * opened it.
 *
 * What a view draws in a frame it says once, as a request (`useFrameDrawing`): drawn as soon as
 * the frame is open, again whenever the request changes, and again in a frame opened anew.
 *
 * It keeps the frame's latest error (`error`, `useFrameError`), whoever listens, on screen or
 * parked, until the frame draws again; a frame thrown away has none.
 *
 * A frame opened with `keep` (the canvas's) is parked when it is closed rather than thrown away
 * (ADR 0008): a frame that leaves the screen, a canvas switched away from or the presentation
 * opened takes its frames off the canvas, and a frame that comes back takes its own again, as it
 * was: nothing to draw again, nothing blank. Parked, a host is skipped by the browser
 * (`content-visibility: hidden`) and keeps the size it had, so nothing inside is laid out again.
 * Only so many are kept: the one not seen for longest goes first. New frames draw a few at a time
 * (`mounting.ts`), the nearest to the middle of the screen first: `isWarm` and `onPoolChange` say
 * which have drawn.
 *
 * A frame of the page canvas (opened with `stillAsPicture`: a page's, a variation's beside it) is
 * still while it is a picture, out of interact mode: its animations finish at once and its
 * transitions are cut (ADR 0008).
 */
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { PageDefaults } from "@ultrapaint/contracts/pages";
import type { RenderMode } from "@ultrapaint/contracts/preview";
import type {
  FrameEvents,
  FramePicture,
  FrameRect,
  RenderRequest as FrameRequest,
  FrameRuntime,
  FrameShown,
  PageError,
  Preview,
} from "@ultrapaint/preview-core/preview";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";

/** How many frames stay drawn while they are off the canvas. */
export const PARKED_MAX = 32;

/** How many new frames draw at once. */
export const LOADING_MAX = 3;

/** A frame that takes longer than this to draw is taken as drawn: it does not hold the queue. */
const LOAD_TIMEOUT_MS = 10_000;

/** What a frame says, a listener per kind (`FrameEvents`), and when it can be told what to draw. */
export interface FrameListeners extends FrameEvents {
  /**
   * The frame is open and answers: told to a listener as it starts listening to an open frame,
   * and to every listener when the frame is opened anew.
   */
  readonly ready?: () => void;
}

/** What a frame is told to draw. */
export interface RenderRequest {
  /** The breakpoint the page is resolved at, which its app components are drawn at too. */
  readonly at?: string | undefined;
  /** A stylesheet of the frame's own: a board's, for an easing's animation. */
  readonly css?: string | undefined;
  /** What the canvas draws every page in (`CanvasLayout.defaults`). */
  readonly defaults?: PageDefaults | undefined;
  readonly designSystem: DesignSystem | null;
  /** The nodes that are each a frame of their own: a board's (ADR 0016). */
  readonly frames?: FrameRequest["frames"];
  /** An app component's instance edited in place (ADR 0015). */
  readonly isolate?: FrameRequest["isolate"];
  readonly message?: string;
  readonly mode: RenderMode;
  /** An element drawn by itself lies on its theme's paper (ADR 0011). */
  readonly onPaper?: FrameRequest["onPaper"];
  readonly root: DesignNode | null;
}

interface OpenOptions {
  /** Whose images relative paths are: a canvas's own, else the shared ones. */
  readonly canvas: string;
  /** The host's classes, shown whenever it is opened. */
  readonly className?: string;
  /** Where the host goes. */
  readonly holder: HTMLElement;
  /** Parked when closed, for when it comes back: the canvas's frames. Otherwise thrown away. */
  readonly keep?: boolean;
  readonly preview: Preview;
  /** Drawn at once, without transitions, always: what pictures are taken of. */
  readonly still?: boolean;
  /** Still while it is a picture, not taking input: a frame of the page canvas (ADR 0008). */
  readonly stillAsPicture?: boolean;
  /** The host's own style, shown whenever it is opened. */
  readonly style?: string;
}

/** A frame opened in a holder, until `close`. */
export interface OpenedFrame {
  /** Parks the frame (opened with `keep`, and drawn) or throws it away. */
  readonly close: () => void;
  readonly host: HTMLElement;
}

/** A frame drawn by the preview, in the pool. */
interface Mount {
  readonly canvas: string;
  /** It has drawn since it was opened. */
  drawn: boolean;
  readonly host: HTMLElement;
  readonly keep: boolean;
  /** In a holder; false while parked. */
  placed: boolean;
  readonly preview: Preview;
  readonly runtime: FrameRuntime;
  /** Still while it is a picture, as its opener said (`OpenOptions.stillAsPicture`). */
  stillAsPicture: boolean;
  /** When it was last placed or parked, for the oldest to go first. */
  touched: number;
}

/** What the frame was last told to draw, by which runtime. */
interface Shown {
  readonly at: string | undefined;
  readonly css: string | undefined;
  readonly defaults: PageDefaults | undefined;
  readonly designSystem: DesignSystem | null;
  readonly frames: RenderRequest["frames"];
  readonly isolate: RenderRequest["isolate"];
  readonly message: string | undefined;
  readonly mode: RenderMode;
  readonly onPaper: RenderRequest["onPaper"];
  readonly renderId: number;
  readonly root: DesignNode | null;
  readonly runtime: FrameRuntime;
}

/**
 * A frame of the page canvas is still while it is a picture (ADR 0008): an animation that never
 * ends would have the browser composite apart again what overlaps it, at every change anywhere in
 * the editor.
 */
const stillWhen = (asPicture: boolean | undefined, interactive: boolean) =>
  asPicture === true && !interactive;

const frames = new Map<string, EditorFrame>();
const poolListeners = new Set<() => void>();
let renders = 0;
let clock = 0;
let parking: HTMLElement | null = null;
/** Whether the browser's find in page finds the frames' text (`letFind`). */
let findable = false;

const poolChanged = () => {
  for (const listener of poolListeners) {
    listener();
  }
};

/** Out of sight, and skipped by the browser: nothing in it is laid out or painted. */
const parkingLot = () => {
  if (!parking) {
    parking = document.createElement("div");
    parking.setAttribute("aria-hidden", "true");
    parking.dataset.previewParking = "";
    parking.style.cssText =
      "position:fixed;left:-100000px;top:0;content-visibility:hidden;pointer-events:none";
    document.body.append(parking);
  }
  return parking;
};

/** Drops the parked frames beyond `PARKED_MAX`, the least recently seen first. */
const trim = () => {
  const parked = [...frames.values()]
    .filter((f) => f.parkedAt() !== null)
    .sort((a, b) => (a.parkedAt() ?? 0) - (b.parkedAt() ?? 0));
  for (const frame of parked.slice(
    0,
    Math.max(0, parked.length - PARKED_MAX)
  )) {
    frame.drop();
  }
};

/** What `pnpm bench:canvas` times frames by, in development. */
const tellBench = (frame: string, kind: keyof FrameListeners) => {
  if (import.meta.env.DEV && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("ed:frame", { detail: { frame, type: `ed:${kind}` } })
    );
  }
};

export class EditorFrame {
  readonly id: string;
  private mount: Mount | null = null;
  private shown: Shown | null = null;
  private readonly listeners = new Set<FrameListeners>();
  /** What the frame is to keep up to date, told again to a frame opened later. */
  private watched: readonly string[] = [];
  private skeletons: readonly string[] = [];
  /** How its host is shown, told again to a frame opened later. */
  private shownAs: FrameShown = {
    away: false,
    className: "",
    findable: false,
    interactive: false,
    still: false,
    style: "",
    title: "",
  };
  /** The last render the frame said it drew; what it is told again it does not draw again. */
  private rendered = 0;
  /** Its latest error, and the render it was told during: only a later one draws again. */
  private failure: {
    readonly during: number;
    readonly error: PageError;
  } | null = null;
  private readonly errorListeners = new Set<() => void>();

  constructor(id: string) {
    this.id = id;
    // Found by its id from the start, and for longer than the turn once it takes something on.
    this.hold();
    this.letGo();
  }

  /**
   * Whether anything is left of it: a frame open, someone listening, something to tell the frame
   * opened next. How its host is shown is its opener's to say, and the next opener says it again.
   */
  private get needed() {
    return (
      this.mount !== null ||
      this.listeners.size > 0 ||
      this.errorListeners.size > 0 ||
      this.watched.length > 0 ||
      this.skeletons.length > 0
    );
  }

  /** It is the handle `frameOf` finds, again when it takes something on after it was forgotten. */
  private hold() {
    if (!frames.has(this.id)) {
      frames.set(this.id, this);
    }
  }

  /**
   * It gave something up: with nothing left of it when the turn is over, it is forgotten. Not at
   * once, as an effect that closes a frame to open it again, or stops listening to listen again,
   * finds the handle it had, with how its host is shown.
   */
  private letGo() {
    if (this.needed) {
      return;
    }
    queueMicrotask(() => {
      if (!this.needed && frames.get(this.id) === this) {
        frames.delete(this.id);
      }
    });
  }

  /** The frame is open and answers. */
  get ready() {
    return this.mount !== null;
  }

  /** The last render the frame said it drew. */
  get renderedId() {
    return this.rendered;
  }

  /**
   * What went wrong in the frame's page, whoever listened when it was told, until the frame draws
   * again. Null when nothing did, or the frame is not open.
   */
  get error(): PageError | null {
    return this.failure?.error ?? null;
  }

  /** Hears whenever `error` changes. Answers the function that stops it. */
  onErrorChange(listener: () => void): () => void {
    this.errorListeners.add(listener);
    this.hold();
    return () => {
      this.errorListeners.delete(listener);
      this.letGo();
    };
  }

  private fail(failure: EditorFrame["failure"]) {
    if (failure === this.failure) {
      return;
    }
    this.failure = failure;
    for (const listener of this.errorListeners) {
      listener();
    }
  }

  /** It has drawn since it was opened: it shows at once when placed. */
  get warm() {
    return this.mount?.drawn === true;
  }

  /** It is open and on the canvas, not parked. */
  get placed() {
    return this.mount?.placed === true;
  }

  /** It has drawn the last thing it was told, and that is a page or a message, not nothing. */
  get settled() {
    const { shown } = this;
    return (
      shown !== null &&
      this.rendered >= shown.renderId &&
      (shown.root !== null || shown.message !== undefined)
    );
  }

  /** When it was parked, or null while it is placed or not open. */
  parkedAt(): number | null {
    return this.mount && !this.mount.placed ? this.mount.touched : null;
  }

  /**
   * Puts the frame's host in `options.holder`: the one kept for it when it was opened with the
   * same preview and canvas, moved there as it is, or a new one drawn by the preview.
   */
  open(options: OpenOptions): OpenedFrame {
    this.hold();
    let m = this.mount;
    if (m && (m.preview !== options.preview || m.canvas !== options.canvas)) {
      this.drop();
      m = null;
    }
    clock += 1;
    this.shownAs = {
      ...this.shownAs,
      className: options.className ?? "",
      findable,
      still: stillWhen(options.stillAsPicture, this.shownAs.interactive),
      style: options.style ?? "",
    };
    if (m) {
      m.placed = true;
      m.stillAsPicture = options.stillAsPicture === true;
      m.touched = clock;
      // As it is asked for now: the size it was parked at goes.
      m.runtime.show({
        className: this.shownAs.className,
        still: this.shownAs.still,
        style: this.shownAs.style,
      });
      if (m.host.parentElement !== options.holder) {
        options.holder.append(m.host);
      }
    } else {
      m = this.mountIn(options);
    }
    const opened = m;
    return {
      close: () => {
        if (this.mount === opened) {
          this.close();
        }
      },
      host: m.host,
    };
  }

  private mountIn(options: OpenOptions): Mount {
    const host = document.createElement("div");
    options.holder.append(host);
    // What the runtime says before `mountFrame` returns is heard, not counted as its drawing.
    let mounted: Mount | null = null;
    const runtime = options.preview.mountFrame(host, {
      canvas: options.canvas,
      events: this.eventsOf(() => mounted),
      frame: this.id,
      shown: this.shownAs,
      ...(options.still && { still: true }),
    });
    const m: Mount = {
      canvas: options.canvas,
      drawn: false,
      host,
      keep: options.keep === true,
      placed: true,
      preview: options.preview,
      runtime,
      stillAsPicture: options.stillAsPicture === true,
      touched: clock,
    };
    mounted = m;
    this.mount = m;
    this.shown = null;
    if (this.watched.length > 0) {
      runtime.watchRects(this.watched);
    }
    if (this.skeletons.length > 0) {
      runtime.skeleton(this.skeletons);
    }
    // A frame that never says it drew (a page that throws before it draws) does not hold the
    // queue.
    setTimeout(() => this.drewOn(m), LOAD_TIMEOUT_MS);
    if (this.listeners.size > 0) {
      tellBench(this.id, "ready");
      for (const l of this.listeners) {
        l.ready?.();
      }
    }
    return m;
  }

  /**
   * What a mount's runtime tells the frame, for its listeners: every kind, so one left out does
   * not compile. Its error the frame keeps.
   */
  private eventsOf(mount: () => Mount | null): Required<FrameEvents> {
    const tell = (
      kind: keyof FrameEvents,
      call: (l: FrameListeners) => void
    ) => {
      tellBench(this.id, kind);
      for (const l of this.listeners) {
        call(l);
      }
    };
    return {
      error: (error) => {
        const m = mount();
        // Said by a page thrown away since (an error is told once its line is looked up).
        if (m !== null && m !== this.mount) {
          return;
        }
        this.drewOn(m);
        // Told during a render, before it says it drew: that render does not clear it.
        const during = this.shown?.renderId ?? this.rendered;
        this.fail({ during, error });
        tell("error", (l) => l.error?.(error));
      },
      linkWords: (nodeId, words) =>
        tell("linkWords", (l) => l.linkWords?.(nodeId, words)),
      navigateTo: (route, replace) =>
        tell("navigateTo", (l) => l.navigateTo?.(route, replace)),
      pressed: (nodeIds) => tell("pressed", (l) => l.pressed?.(nodeIds)),
      rects: (rects) => tell("rects", (l) => l.rects?.(rects)),
      rendered: (renderId) => {
        this.rendered = Math.max(this.rendered, renderId);
        this.drewOn(mount());
        const { failure } = this;
        if (failure && renderId > failure.during) {
          this.fail(null);
        }
        tell("rendered", (l) => l.rendered?.(renderId));
      },
      size: (size) => tell("size", (l) => l.size?.(size)),
      // As it was said: a plain text's commit names no runs.
      textCommit: (...commit) =>
        tell("textCommit", (l) => l.textCommit?.(...commit)),
      textEditing: (nodeId) =>
        tell("textEditing", (l) => l.textEditing?.(nodeId)),
    };
  }

  /** The mount has drawn: it no longer holds a place in the queue. */
  private drewOn(m: Mount | null) {
    if (m !== null && this.mount === m && !m.drawn) {
      m.drawn = true;
      poolChanged();
    }
  }

  /**
   * Takes the frame out of its holder. One opened with `keep` that has drawn is parked, drawn,
   * for when it comes back; any other is thrown away, so one still drawing does not hold the
   * queue for a frame no longer wanted.
   */
  private close() {
    const m = this.mount;
    if (!m) {
      return;
    }
    if (!(m.keep && m.drawn)) {
      this.drop();
      return;
    }
    // Kept at the size it was drawn at: the page inside is not laid out again.
    m.runtime.show({
      style: [
        this.shownAs.style,
        `width: ${m.host.offsetWidth}px`,
        `height: ${m.host.offsetHeight}px`,
      ]
        .filter(Boolean)
        .join(";"),
    });
    m.placed = false;
    clock += 1;
    m.touched = clock;
    parkingLot().append(m.host);
    trim();
  }

  /** Throws the frame's page away; what it was asked to keep stays for the next. */
  drop() {
    const m = this.mount;
    if (!m) {
      return;
    }
    this.mount = null;
    this.shown = null;
    m.runtime.unmount();
    m.host.remove();
    this.fail(null);
    poolChanged();
    this.letGo();
  }

  /**
   * Hears what the frame says, from now on; `ready` at once when it is open. Answers the
   * function that stops it.
   */
  listen(listeners: FrameListeners): () => void {
    this.listeners.add(listeners);
    this.hold();
    if (this.mount) {
      tellBench(this.id, "ready");
      listeners.ready?.();
    }
    return () => {
      this.listeners.delete(listeners);
      this.letGo();
    };
  }

  /**
   * Tells the frame what to draw; answers the id its `rendered` carries. What it shows already it
   * is not told again: a frame taken back from the pool is not drawn for nothing.
   */
  render(request: RenderRequest): number {
    const runtime = this.mount?.runtime ?? null;
    const { shown } = this;
    if (
      runtime !== null &&
      shown !== null &&
      shown.runtime === runtime &&
      shown.at === request.at &&
      shown.css === request.css &&
      shown.defaults === request.defaults &&
      shown.designSystem === request.designSystem &&
      shown.frames === request.frames &&
      shown.isolate === request.isolate &&
      shown.root === request.root &&
      shown.mode === request.mode &&
      shown.onPaper === request.onPaper &&
      shown.message === request.message
    ) {
      return shown.renderId;
    }
    renders += 1;
    if (!runtime) {
      this.shown = null;
      return renders;
    }
    this.shown = {
      at: request.at,
      css: request.css,
      defaults: request.defaults,
      designSystem: request.designSystem,
      frames: request.frames,
      isolate: request.isolate,
      message: request.message,
      mode: request.mode,
      onPaper: request.onPaper,
      renderId: renders,
      root: request.root,
      runtime,
    };
    runtime.render({
      ...(request.at !== undefined && { at: request.at }),
      ...(request.css !== undefined && { css: request.css }),
      defaults: request.defaults,
      designSystem: request.designSystem,
      ...(request.frames && { frames: request.frames }),
      ...(request.isolate && { isolate: request.isolate }),
      mode: request.mode,
      ...(request.onPaper && { onPaper: true }),
      renderId: renders,
      root: request.root,
      ...(request.message !== undefined && { message: request.message }),
    });
    return renders;
  }

  /** The nodes under the point, outermost first; empty on nothing, or while it is not open. */
  hitTest(x: number, y: number): readonly string[] {
    return this.mount?.runtime.hitTest(x, y) ?? [];
  }

  /**
   * While an instance is edited in place, the page's own nodes under the point inside the
   * innermost node `hitTest` gives, outermost first: what its slots hold there (ADR 0015).
   */
  pageAt(x: number, y: number): readonly string[] {
    return this.mount?.runtime.pageAt(x, y) ?? [];
  }

  /** Where these nodes are right now, in the page's own coordinates. */
  measure(nodeIds: readonly string[]): Readonly<Record<string, FrameRect>> {
    return this.mount?.runtime.measure(nodeIds) ?? {};
  }

  /**
   * A picture of what the frame draws, or of nodes of it in place, cut out as one; with `layers`,
   * where each layer is in it comes with it.
   */
  screenshot(
    nodeIds?: string | readonly string[],
    scale?: number,
    layers?: boolean
  ): Promise<FramePicture | null> {
    return (
      this.mount?.runtime.screenshot(nodeIds, scale, layers) ??
      Promise.resolve(null)
    );
  }

  /** Nodes whose rects the frame tells (`rects`) whenever any of them moves. */
  watchRects(nodeIds: readonly string[]) {
    this.watched = nodeIds;
    this.holdFor(nodeIds);
    this.mount?.runtime.watchRects(nodeIds);
  }

  /** Nodes an agent is rewriting, drawn as placeholders until it is done. */
  skeleton(nodeIds: readonly string[]) {
    this.skeletons = [...nodeIds];
    this.holdFor(nodeIds);
    this.mount?.runtime.skeleton(this.skeletons);
  }

  /** Something to tell the next frame was set, or set to nothing. */
  private holdFor(nodeIds: readonly string[]) {
    if (nodeIds.length > 0) {
      this.hold();
    } else {
      this.letGo();
    }
  }

  /** Edits a text in place, its words selected; `typed` replaces them, as typing it would. */
  editText(nodeId: string, typed?: string) {
    this.mount?.runtime.editText(nodeId, typed);
  }

  /** Ends the text edited in place, if one is, keeping what was typed. */
  endTextEdit() {
    this.mount?.runtime.endTextEdit();
  }

  /**
   * Whether the page responds to input: in the presentation and in interact mode. Otherwise it is a
   * picture, which the pointer goes past, and a frame of the canvas is still.
   */
  setInteractive(interactive: boolean) {
    this.show({
      interactive,
      still: stillWhen(this.mount?.stillAsPicture, interactive),
    });
  }

  /** What the frame is read by. */
  setTitle(title: string) {
    this.show({ title });
  }

  /** Off the screen: kept as it is, and skipped by the browser. */
  setAway(away: boolean) {
    this.show({ away });
  }

  /** Whether the browser's find in page finds its text. */
  setFindable(on: boolean) {
    this.show({ findable: on });
  }

  private show(shown: Partial<FrameShown>) {
    this.shownAs = { ...this.shownAs, ...shown };
    this.mount?.runtime.show(shown);
  }
}

/**
 * The handle on frame `id`, made when there is none: the same one for as long as there is
 * something to it (a frame open, a listener, something to tell the next frame), and for the
 * turn it is made in. One only asked what is where, of a frame that is not open, goes with it.
 */
export const frameOf = (id: string): EditorFrame =>
  frames.get(id) ?? new EditorFrame(id);

/**
 * Whether the browser's find in page finds the text of the frames, those opened from now on too:
 * while the browser's find field has the focus (`foundInPage`). A frame that is a picture is inert,
 * and the browser finds nothing in what is. Every frame is styled again for it.
 */
export const letFind = (on: boolean) => {
  findable = on;
  for (const frame of frames.values()) {
    frame.setFindable(on);
  }
};

/** Frame `id`'s error (`EditorFrame.error`) as it changes; null for no frame. */
export const useFrameError = (id: string | null): PageError | null => {
  const subscribe = useCallback(
    (listener: () => void) =>
      id === null ? () => undefined : frameOf(id).onErrorChange(listener),
    [id]
  );
  return useSyncExternalStore(subscribe, () =>
    id === null ? null : frameOf(id).error
  );
};

/** Every frame's error, by frame. */
export const frameErrors = (): Readonly<Record<string, string>> =>
  Object.fromEntries(
    [...frames.values()].flatMap((frame) =>
      frame.error ? [[frame.id, frame.error.message]] : []
    )
  );

/** Whether a frame has drawn: it shows at once when placed. */
export const isWarm = (id: string) => frames.get(id)?.warm === true;

/**
 * Whether every frame placed on the canvas has drawn what it was last told, and how many are
 * placed: the editor's splash waits for them (`app.tsx`), so the canvas it uncovers is drawn, not
 * blank frames filling in.
 */
export const placedFramesDrawn = (): {
  readonly drawn: boolean;
  readonly placed: number;
} => {
  let placed = 0;
  let drawn = true;
  for (const frame of frames.values()) {
    if (frame.placed) {
      placed += 1;
      drawn &&= frame.settled;
    }
  }
  return { drawn, placed };
};

/** Hears whenever a frame has drawn or gone: the frames that may draw next. */
export const onPoolChange = (listener: () => void) => {
  poolListeners.add(listener);
  return () => {
    poolListeners.delete(listener);
  };
};

/**
 * Listeners that call the latest of `latest()`'s, whatever it is when the frame speaks: every
 * kind, so one left out does not compile.
 */
export const forwardTo = (
  latest: () => FrameListeners
): Required<FrameListeners> => ({
  error: (error) => latest().error?.(error),
  linkWords: (nodeId, words) => latest().linkWords?.(nodeId, words),
  navigateTo: (route, replace) => latest().navigateTo?.(route, replace),
  pressed: (nodeIds) => latest().pressed?.(nodeIds),
  ready: () => latest().ready?.(),
  rects: (rects) => latest().rects?.(rects),
  rendered: (renderId) => latest().rendered?.(renderId),
  size: (size) => latest().size?.(size),
  textCommit: (...commit) => latest().textCommit?.(...commit),
  textEditing: (nodeId) => latest().textEditing?.(nodeId),
});

/**
 * Hands what frame `id` says to `listeners`, as they are at each render, while `id` is not null;
 * `ready` as soon as this listens to an open frame. The frame stays when this stops listening.
 */
export const useFrameEvents = (
  id: string | null,
  listeners: FrameListeners
) => {
  const latest = useRef(listeners);
  useLayoutEffect(() => {
    latest.current = listeners;
  });
  useEffect(() => {
    if (id === null) {
      return;
    }
    return frameOf(id).listen(forwardTo(() => latest.current));
  }, [id]);
};

/**
 * Draws `request` in frame `id` as soon as the frame is open, whenever the request changes and
 * whenever the frame is opened anew (the preview started again, the frame thrown away), while
 * neither is null. What the frame shows already it is not told again (`render` compares the
 * request's parts), so a request built afresh with the same parts draws nothing: a caller builds
 * it from parts that are the same objects while nothing changed.
 */
export const useFrameDrawing = (
  id: string | null,
  request: RenderRequest | null
) => {
  useFrameEvents(id, {
    ready: () => {
      if (id !== null && request !== null) {
        frameOf(id).render(request);
      }
    },
  });
  useEffect(() => {
    if (id !== null && request !== null && frameOf(id).ready) {
      frameOf(id).render(request);
    }
  }, [id, request]);
};
