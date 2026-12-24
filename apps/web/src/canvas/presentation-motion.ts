/**
 * The presentation's motion (ADR 0012): what plays as a person clicks through the canvas's routes,
 * drawn from the same run and poses as a Stage (`stepRun`, `inViewAt`, `playRun`), on the
 * presentation's own clock.
 *
 * - Arriving at a page (the presentation opened, a link followed, back, forward, a route typed)
 *   plays its entrance.
 * - A press plays the tracks it sets off on the page, over what the page still plays.
 * - Following an element's link to a page plays its press, the leaving page's exit, the link's
 *   page change and the next page's entrance. The editor goes there at the press, so the URL and
 *   the history say the next page while the change plays, and a reload lands there.
 * - Going back over a change (a `back` link, the browser's back) plays it in reverse, and going
 *   forward again plays it forward: the last change that led to each page is kept, by the page
 *   it came from. Any other way of arriving cuts, and so does a link inside a line of text.
 * - Under reduced motion every page is cut to and drawn at rest: no track plays.
 * - A press while the presentation is between two pages (the leaving page's exit, the change)
 *   ends that at once, the next page shown as it ends, and does nothing else: what it pressed was
 *   on the page left. A press on the page while its tracks play plays its own over them.
 *
 * The page the presentation shows is drawn in its frame (`usePresented`'s `page`), which takes
 * input. While a fade, a push or a morph plays, the page coming in (`next`) is drawn in the change
 * frame, over or under it as the change has them; once the change is over the presentation's frame
 * draws the page and the change frame is put away. A morph moves the elements both pages share
 * across the two frames (`playMorph`), once both are drawn. A cut needs no change frame: the
 * presentation's frame draws the next page at once.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  type ChangeSegment,
  changesOf,
  inViewAt,
  type Played,
  type Step,
  stepRun,
} from "@ultrapaint/design-document/animation-run";
import {
  type Change,
  CUT,
  changeOfNode,
} from "@ultrapaint/design-document/page-change";
import { findNode } from "@ultrapaint/design-document/tree";
import { linkTargetOf, pageOfLink } from "@ultrapaint/shared/link";
import { create } from "zustand";
import { type Playing, playRun } from "../animations/player.ts";
import { followLink } from "../lib/links.ts";
import { useDocuments } from "../state/documents.ts";
import { pagesOfCanvas, useEditor } from "../state/editor.ts";
import { canGoBack } from "../state/location.ts";
import { motionReduced } from "../state/preferences.ts";
import { frameOf } from "./editor-frame.ts";

interface Presented {
  /** The page coming in while a fade, a push or a morph plays, in the change frame; else null. */
  readonly next: string | null;
  /** The page the presentation's frame draws; null for none. */
  readonly page: string | null;
}

/** What the presentation's frames draw, as its motion has them. */
export const usePresented = create<Presented>(() => ({
  next: null,
  page: null,
}));

/** The presentation's motion, started for its frames, until `stop`. */
export interface PresentationMotion {
  /** A link the presentation's frame asks to follow, told after the press it came from. */
  readonly follow: (link: string, replace: boolean) => void;
  /** A press in the presentation's frame, on these nodes, outermost first. */
  readonly press: (nodeIds: readonly string[]) => void;
  /** The page is drawn anew: its entrance plays again. */
  readonly restart: () => void;
  /** Stops what plays and puts every element back as it is drawn at rest. */
  readonly stop: () => void;
}

/** The frames the presentation draws in, and the screens around them that a change moves. */
export interface MotionFrames {
  /** The frame a page coming in is drawn in while it changes in. */
  readonly change: string;
  /** The screen around the change frame. */
  readonly changeScreen: () => HTMLElement | null;
  /** The presentation's own frame, which takes input. */
  readonly main: string;
  /** The screen around the presentation's frame. */
  readonly mainScreen: () => HTMLElement | null;
}

/** A link followed from a press, until the page it leads to is arrived at. */
interface Intent {
  /** Whether it goes back. */
  readonly back: boolean;
  readonly from: string;
  /** The element whose link it is; null for a link inside a line of text. */
  readonly node: string | null;
  /** The elements pressed, whose press tracks play before the page is left. */
  readonly nodes: readonly string[];
}

/** A press told by the frame, read by the link it follows, if any. */
interface Pressed {
  /** The innermost element pressed that has a link: the one the frame follows. */
  readonly linked: string | null;
  readonly nodes: readonly string[];
  readonly page: string;
}

/** A way to another page under way: from the press until the next page is in the presentation's frame. */
interface Visit {
  readonly change: ChangeSegment;
  readonly to: string;
}

const rootOf = (page: string): DesignNode | null =>
  useDocuments.getState().docs[page]?.root ?? null;

/** A page with no route is no page of the presentation: arriving from it is opening. */
const routed = (page: string) =>
  pagesOfCanvas(useEditor.getState().canvas).some(
    (p) => p.id === page && p.route !== undefined
  );

const AT_REST = { opacity: "", transform: "", visibility: "", zIndex: "" };

const styleScreen = (el: HTMLElement | null, style: typeof AT_REST) => {
  if (el) {
    Object.assign(el.style, style);
  }
};

const HIDDEN = { ...AT_REST, visibility: "hidden" };

export const startPresentationMotion = (
  frames: MotionFrames
): PresentationMotion => {
  /** The page the presentation is on, or on its way to. */
  let at: string | null = null;
  let run: Played | null = null;
  let time = 0;
  let playing: Playing | null = null;
  let visit: Visit | null = null;
  /**
   * The pages each frame last drew. The change frame keeps its page once put away: drawn the same
   * again, it is not drawn anew and tells nothing.
   */
  let mainDrawn: string | null = null;
  let changeDrawn: string | null = null;
  let intent: Intent | null = null;
  let pressed: Pressed | null = null;
  /** The press told came while between two pages: the link it follows is not followed. */
  let dropping = false;
  /** An arrival told while the presentation's frame still drew another page: gone to once it does. */
  let waiting = false;
  /** The last change that led to each page, and the page it came from. */
  const arrivals = new Map<string, { change: Change; from: string }>();
  let tick: number | null = null;
  let stopped = false;

  const setShown = (page: string | null) => {
    if (usePresented.getState().page !== page) {
      usePresented.setState({ page });
    }
  };
  const setNext = (next: string | null) => {
    if (usePresented.getState().next !== next) {
      usePresented.setState({ next });
    }
  };

  /** Whether the page coming in is drawn where the change shows it. */
  const ready = (v: Visit) =>
    v.change.length === 0 ? mainDrawn === v.to : changeDrawn === v.to;

  const framesOf = (page: string): readonly string[] => {
    if (page === mainDrawn) {
      return [frames.main];
    }
    return visit?.to === page && changeDrawn === page ? [frames.change] : [];
  };

  /** Each screen shown and moved as the change has its page now, or at rest outside one. */
  const pose = () => {
    const main = frames.mainScreen();
    const change = frames.changeScreen();
    if (visit === null || time < visit.change.start || !ready(visit)) {
      styleScreen(main, AT_REST);
      styleScreen(change, HIDDEN);
      return;
    }
    const views = run ? inViewAt(run, time) : [];
    const screenOf = (page: string | null) =>
      page === null ? null : (views.find((v) => v.page === page) ?? null);
    const place = (el: HTMLElement | null, page: string | null) => {
      const view = screenOf(page);
      styleScreen(
        el,
        view
          ? {
              opacity: String(view.pose.opacity),
              transform: `translate(${view.pose.x * 100}%, ${view.pose.y * 100}%)`,
              visibility: "",
              zIndex: String(views.indexOf(view)),
            }
          : HIDDEN
      );
    };
    place(main, mainDrawn);
    place(change, visit.to === changeDrawn ? changeDrawn : null);
  };

  const draw = () => {
    playing?.draw(time);
    pose();
  };

  /** Binds the run to the frames its pages are drawn in now, and draws it. */
  const bind = () => {
    playing?.stop();
    playing = run ? playRun(run, framesOf, rootOf) : null;
    draw();
  };

  /** The visit is over: the next page is in the presentation's frame. */
  const arrived = () => {
    visit = null;
    setNext(null);
    bind();
    if (waiting) {
      waiting = false;
      sync();
    }
  };

  /** Whether the run has an element that moves for ever, which keeps the clock going. */
  const endless = () =>
    run?.segments.some(
      (s) =>
        s.kind === "page" &&
        s.page === at &&
        s.tracks.some((t) => !Number.isFinite(t.end))
    ) ?? false;

  const advance = (elapsed: number) => {
    if (motionReduced()) {
      atRest();
      return;
    }
    if (visit === null) {
      // The page's own tracks wait for it to be drawn.
      if (mainDrawn === at) {
        time += elapsed;
      }
    } else {
      const v = visit;
      const { start } = v.change;
      time = ready(v) ? time + elapsed : Math.min(time + elapsed, start);
      if (time >= start && v.change.length === 0) {
        // A cut: the presentation's frame draws the next page at once.
        setShown(v.to);
      } else if (time >= start + v.change.length) {
        setShown(v.to);
      }
    }
    draw();
  };

  const running = () =>
    visit !== null || (run !== null && time < run.length) || endless();

  const startClock = () => {
    if (tick !== null || stopped) {
      return;
    }
    let last = performance.now();
    const frame = (now: number) => {
      advance(Math.max(now - last, 0));
      last = now;
      tick = running() && !stopped ? requestAnimationFrame(frame) : null;
    };
    tick = requestAnimationFrame(frame);
  };

  const stopClock = () => {
    if (tick !== null) {
      cancelAnimationFrame(tick);
      tick = null;
    }
  };

  /** Nothing plays: every element at rest, the presentation on the page it is on. */
  const atRest = () => {
    stopClock();
    playing?.stop();
    playing = null;
    run = null;
    visit = null;
    setNext(null);
    setShown(at);
    pose();
  };

  /** Goes to `page` at once: under reduced motion at rest, otherwise playing its entrance. */
  const cutTo = (page: string | null) => {
    at = page;
    visit = null;
    atRest();
    if (page === null || motionReduced()) {
      return;
    }
    time = 0;
    run = stepRun(null, { kind: "open", page }, 0, rootOf);
    bind();
    startClock();
  };

  /** Ends the visit under way at once: the next page shown as it ends. */
  const finishVisit = () => {
    if (visit === null) {
      return;
    }
    const { to } = visit;
    time = Math.max(time, run?.length ?? 0);
    visit = null;
    setNext(null);
    setShown(to);
    bind();
  };

  /** How the presentation goes from `from` to `to`: by the press that led there, or back or forward. */
  const wayOf = (
    from: string,
    to: string
  ): Omit<Extract<Step, { kind: "go" }>, "from" | "kind" | "to"> => {
    const led = intent?.from === from ? intent : null;
    intent = null;
    if (led && !led.back) {
      const node = led.node === null ? null : findNode(rootOf(from), led.node);
      const leads =
        node?.link !== undefined &&
        pageOfLink(pagesOfCanvas(useEditor.getState().canvas), node.link)
          ?.id === to;
      return {
        change: node && leads ? changeOfNode(node) : CUT,
        node: led.node,
        nodes: led.nodes,
        reverse: false,
      };
    }
    const nodes = led?.nodes ?? [];
    const node = led?.node ?? null;
    const left = arrivals.get(from);
    if (left?.from === to) {
      return { change: left.change, node, nodes, reverse: true };
    }
    const again = arrivals.get(to);
    return again?.from === from
      ? { change: again.change, node, nodes, reverse: false }
      : { change: CUT, node, nodes, reverse: false };
  };

  /** The editor is on another page: the presentation goes there. */
  function sync() {
    const target = useEditor.getState().activePage;
    if (stopped || (target === at && visit === null) || visit?.to === target) {
      return;
    }
    if (
      motionReduced() ||
      target === null ||
      at === null ||
      !routed(at) ||
      run === null
    ) {
      intent = null;
      cutTo(target);
      return;
    }
    finishVisit();
    if (mainDrawn !== at) {
      // The presentation's frame does not draw the page it is on yet: it goes on once it does.
      waiting = true;
      return;
    }
    const from = at;
    const way = wayOf(from, target);
    run = stepRun(run, { ...way, from, kind: "go", to: target }, time, rootOf);
    const change = changesOf(run).at(-1);
    if (!change) {
      cutTo(target);
      return;
    }
    if (!way.reverse) {
      arrivals.set(target, { change: way.change, from });
    }
    at = target;
    visit = { change, to: target };
    setNext(change.length > 0 ? target : null);
    bind();
    // A cut with nothing before it is at once.
    advance(0);
    startClock();
  }

  /** Plays the press of `nodes` on the page the presentation is on. */
  const playPress = (nodes: readonly string[]) => {
    if (at === null || run === null || motionReduced()) {
      return;
    }
    const before = run.segments.length;
    run = stepRun(run, { kind: "press", nodes, page: at }, time, rootOf);
    if (run.segments.length > before) {
      bind();
      startClock();
    }
  };

  const listening = [
    frameOf(frames.main).listen({
      rendered: () => {
        mainDrawn = usePresented.getState().page;
        if (visit !== null && mainDrawn === visit.to) {
          arrived();
          return;
        }
        if (
          visit === null &&
          at !== null &&
          mainDrawn === at &&
          run?.segments.length === 0
        ) {
          // Opened before its page's document was read, the entrance had nothing to play: it is
          // read again from the page drawn. A run with anything in it is not started again.
          time = 0;
          run = stepRun(null, { kind: "open", page: at }, 0, rootOf);
          bind();
          startClock();
        } else {
          bind();
        }
        if (waiting && mainDrawn === at) {
          waiting = false;
          sync();
        }
      },
    }),
    frameOf(frames.change).listen({
      rendered: () => {
        changeDrawn = usePresented.getState().next ?? changeDrawn;
        bind();
      },
    }),
    useEditor.subscribe((s, before) => {
      if (s.activePage !== before.activePage) {
        sync();
      }
    }),
  ];

  sync();

  return {
    follow: (link, replace) => {
      if (dropping) {
        dropping = false;
        return;
      }
      const press = pressed;
      pressed = null;
      const node =
        press?.linked &&
        findNode(rootOf(press.page), press.linked)?.link === link
          ? press.linked
          : null;
      const back = linkTargetOf(link)?.kind === "back" && canGoBack();
      if (at !== null) {
        // A press on a linked element held its tracks back for the page it leads to.
        intent = {
          back,
          from: at,
          node,
          nodes: press?.linked ? press.nodes : [],
        };
      }
      const from = at;
      followLink(link, { push: !replace });
      if (intent !== null && at === from && !back) {
        // It led nowhere in the presentation (another site, a draft, back from the first route
        // shown): its press still plays.
        const { nodes } = intent;
        intent = null;
        playPress(nodes);
      }
    },
    press: (nodeIds) => {
      intent = null;
      pressed = null;
      if (visit !== null || mainDrawn !== at) {
        // Between two pages: what it pressed is on the page left, and so is the link it follows
        // in the same click, if any.
        finishVisit();
        dropping = true;
        setTimeout(() => {
          dropping = false;
        }, 0);
        return;
      }
      dropping = false;
      if (at === null) {
        return;
      }
      const root = rootOf(at);
      const linked =
        nodeIds.findLast((id) => findNode(root, id)?.link !== undefined) ??
        null;
      pressed = { linked, nodes: nodeIds, page: at };
      if (linked === null) {
        playPress(nodeIds);
      }
    },
    restart: () => {
      // Drawn anew in a frame of its own: its entrance waits for it.
      mainDrawn = null;
      cutTo(at);
    },
    stop: () => {
      stopped = true;
      stopClock();
      playing?.stop();
      playing = null;
      for (const stop of listening) {
        stop();
      }
      usePresented.setState({ next: null, page: null });
    },
  };
};
