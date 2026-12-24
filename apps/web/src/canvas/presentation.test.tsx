// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import type {
  FrameEvents,
  FrameRuntime,
  Preview,
  RenderRequest,
} from "@ultrapaint/preview-core/preview";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { followHistory, goTo } from "../state/location.ts";
import { usePreferences } from "../state/preferences.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { pressEnter } from "../testing/press-enter.ts";
import { typed } from "../testing/typed.ts";
import { changeFrameOf, frameIdOf, Presentation } from "./presentation.tsx";
import { usePresented } from "./presentation-motion.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

/** The preview `usePreview` answers: the one the test gives. */
const current = vi.hoisted(() => {
  let preview: Preview | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => preview,
    set: (next: Preview | null) => {
      preview = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
});
vi.mock("./preview-module.ts", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    usePreview: () => useSyncExternalStore(current.subscribe, current.get),
  };
});

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** Draws a page's nodes in a frame as the renderer marks them: an element per node. */
const drawNode = (node: DesignNode): HTMLElement => {
  const el = document.createElement("div");
  el.setAttribute("data-ed-node", node.id);
  if ("text" in node && typeof node.text === "string") {
    el.textContent = node.text;
  }
  for (const child of "children" in node ? (node.children ?? []) : []) {
    el.append(drawNode(child as DesignNode));
  }
  return el;
};

/**
 * A preview whose frames draw each page's nodes in their shadow roots, as the renderer marks
 * them, and say at once that they drew. What each frame is told and says is kept by frame.
 */
const fakePreview = () => {
  const drawn = new Map<string, DesignNode | null>();
  const events = new Map<string, FrameEvents>();
  const preview = {
    fromFrame: () => false,
    mountFrame: (host, options) => {
      host.setAttribute("data-ed-frame-host", options.frame);
      const shadow = host.attachShadow({ mode: "open" });
      events.set(options.frame, options.events);
      let renders = 0;
      return {
        editText: () => undefined,
        endTextEdit: () => undefined,
        hitTest: () => [],
        measure: () => ({}),
        pageAt: () => [],
        render: (request: RenderRequest) => {
          drawn.set(options.frame, request.root);
          shadow.replaceChildren(
            ...(request.root ? [drawNode(request.root)] : [])
          );
          renders += 1;
          options.events.rendered?.(renders);
        },
        screenshot: () => Promise.resolve(null),
        scrollIntoView: () => undefined,
        show: () => undefined,
        skeleton: () => undefined,
        unmount: () => undefined,
        watchRects: () => undefined,
      } satisfies FrameRuntime;
    },
    setLook: () => undefined,
  } satisfies Preview;
  return { drawn, events, preview };
};

const HOME = "main/home.page.json";
const ABOUT = "main/about.page.json";
const MAIN = frameIdOf("main");
const CHANGE = changeFrameOf("main");
/** The numbers of a style's value, a transform's or a filter's. */
const NUMBERS = /-?[\d.]+/g;

/** Straight in 300 ms: halfway at 150 ms. */
const STRAIGHT = { curve: [0, 0, 1, 1], duration: 300, type: "ease" } as const;

const pageOf = (id: string, name: string, route: string): Page =>
  ({
    canvas: "main",
    file: `docs/designs/${id}`,
    id,
    name,
    path: id.slice("main/".length),
    route,
  }) as Page;

/**
 * Home: a hero that fades in as the page enters, a toast a press of Like fades in, a list that
 * fades out as the page is left, Buy pushing to About in 200 ms, and words linking to About.
 */
const homeRoot = {
  children: [
    {
      animation: { from: { opacity: 0 }, transition: STRAIGHT },
      id: "hero",
      role: "heading",
      text: "Hi",
      type: "text",
    },
    { children: [], id: "like", type: "group" },
    {
      animation: {
        from: { opacity: 0 },
        on: { press: "like" },
        transition: STRAIGHT,
      },
      children: [],
      id: "toast",
      type: "group",
    },
    {
      animation: {
        on: "leave",
        to: { opacity: 0 },
        transition: { ...STRAIGHT, duration: 100 },
      },
      children: [],
      id: "list",
      type: "group",
    },
    {
      children: [],
      id: "buy",
      link: "about.page.json",
      pageChange: {
        style: "push",
        transition: { ...STRAIGHT, duration: 200 },
      },
      type: "group",
    },
    { id: "words", role: "paragraph", text: "See us", type: "text" },
  ],
  id: "root",
  type: "page",
} as DesignNode;

/** About: a title that fades in as the page enters, and a way back. */
const aboutRoot = {
  children: [
    {
      animation: { from: { opacity: 0 }, transition: STRAIGHT },
      id: "title",
      role: "heading",
      text: "Us",
      type: "text",
    },
    { children: [], id: "back", link: "back", type: "group" },
  ],
  id: "root",
  type: "page",
} as DesignNode;

const docOf = (doc: string, page: DesignNode): DocumentState =>
  ({ doc, hash: `${doc}@0`, root: page }) as DocumentState;

let root: Root | null = null;
let stopFollowing: () => void = () => undefined;
let frames = fakePreview();

/** The element a frame draws node `id` as. */
const el = (frame: string, id: string) =>
  document
    .querySelector(`[data-ed-frame-host="${frame}"]`)
    ?.shadowRoot?.querySelector<HTMLElement>(`[data-ed-node="${id}"]`) ?? null;

const opacityOf = (frame: string, id: string) =>
  Number(el(frame, id)?.style.opacity || 1);

/** The screen around a frame, which a page change moves. */
const screenOf = (frame: string) =>
  document.querySelector(`[data-ed-frame-host="${frame}"]`)?.parentElement
    ?.parentElement as HTMLElement | undefined;

const TRANSLATE = /translate\((-?[\d.]+)%/;

/** How far across a screen is moved, in % of its width; 0 at rest. */
const xOf = (frame: string) =>
  Number.parseFloat(
    (screenOf(frame)?.style.transform ?? "").match(TRANSLATE)?.[1] ?? "0"
  );

/** Moves the presentation's clock on by `ms`, a frame of the screen at a time. */
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

/** A press in the presentation's frame on these nodes, outermost first, following `link` if any. */
const press = (nodes: string[], link?: string) =>
  act(() => {
    const said = frames.events.get(MAIN);
    said?.pressed?.(nodes);
    if (link !== undefined) {
      said?.navigateTo?.(link, false);
    }
  });

const present = () => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const r = root;
  act(() => r.render(<Presentation />));
};

const initialEditor = useEditor.getState();
const initialDocuments = useDocuments.getState();
const initialProject = useProject.getState();
const initialPreferences = usePreferences.getState();

beforeEach(() => {
  // fake clock: the presentation's clock is the screen's frames.
  vi.useFakeTimers({
    toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1600);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(1200);
  fakeApi.reset();
  usePreferences.setState({ motion: "full" });
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main" }],
    pages: [pageOf(HOME, "Home", "/"), pageOf(ABOUT, "About", "/about")],
  });
  useDocuments.setState({
    canvas: "main",
    docs: { [ABOUT]: docOf(ABOUT, aboutRoot), [HOME]: docOf(HOME, homeRoot) },
  });
  useEditor.setState({ canvas: "main", workspace: "presentation" });
  // The editor just opened in a tab that showed another page before it.
  window.history.pushState(null, "", "/?mode=presentation&canvas=main");
  goTo({ route: "/" }, { push: false });
  stopFollowing = followHistory();
  frames = fakePreview();
  act(() => current.set(frames.preview));
});

afterEach(() => {
  const r = root;
  root = null;
  act(() => r?.unmount());
  act(() => current.set(null));
  stopFollowing();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  useEditor.setState(initialEditor, true);
  useDocuments.setState(initialDocuments, true);
  useProject.setState(initialProject, true);
  usePreferences.setState(initialPreferences, true);
});

describe("the presentation's motion", () => {
  it("plays a page's entrance as it arrives", async () => {
    present();
    expect(opacityOf(MAIN, "hero")).toBe(0);
    await wait(150);
    expect(opacityOf(MAIN, "hero")).toBeCloseTo(0.5, 1);
    await wait(200);
    expect(opacityOf(MAIN, "hero")).toBe(1);
  });

  it("plays a page's entrance once its document is read, opened before it is", async () => {
    useDocuments.setState({ docs: { [ABOUT]: docOf(ABOUT, aboutRoot) } });
    present();
    await wait(100);
    act(() =>
      useDocuments.setState((d) => ({
        docs: { ...d.docs, [HOME]: docOf(HOME, homeRoot) },
      }))
    );
    expect(opacityOf(MAIN, "hero")).toBe(0);
    await wait(150);
    expect(opacityOf(MAIN, "hero")).toBeCloseTo(0.5, 1);
  });

  it("plays a press's tracks over what the page still plays", async () => {
    present();
    await wait(150);
    press(["root", "like"]);
    await wait(170);
    expect(opacityOf(MAIN, "hero")).toBe(1);
    expect(opacityOf(MAIN, "toast")).toBeGreaterThan(0.3);
    expect(opacityOf(MAIN, "toast")).toBeLessThan(0.7);
  });

  it("plays what a press sets off, on the page", async () => {
    present();
    await wait(400);
    press(["root", "like"]);
    expect(opacityOf(MAIN, "toast")).toBe(0);
    await wait(150);
    expect(opacityOf(MAIN, "toast")).toBeCloseTo(0.5, 1);
    expect(useEditor.getState().activePage).toBe(HOME);
  });

  it("follows a link by the leaving page's exit, its page change over two frames and the next page's entrance, the URL there from the press", async () => {
    present();
    await wait(400);
    press(["root", "buy"], "about.page.json");

    // The editor is on About at once; Home is drawn until its exit is over.
    expect(useEditor.getState().route).toBe("/about");
    expect(usePresented.getState()).toEqual({ next: ABOUT, page: HOME });
    expect(frames.drawn.get(CHANGE)).toBe(aboutRoot);
    await wait(50);
    expect(opacityOf(MAIN, "list")).toBeCloseTo(0.5, 1);
    expect(screenOf(CHANGE)?.style.visibility).toBe("hidden");

    // Halfway through the push, About coming in from the right, at its entrance's start.
    await wait(150);
    expect(xOf(MAIN)).toBeCloseTo(-50, -1);
    expect(xOf(CHANGE)).toBeCloseTo(50, -1);
    expect(xOf(CHANGE) - xOf(MAIN)).toBeCloseTo(100);
    expect(opacityOf(CHANGE, "title")).toBe(0);

    // Past the change: About in the presentation's own frame, its entrance under way.
    await wait(150);
    expect(usePresented.getState()).toEqual({ next: null, page: ABOUT });
    expect(screenOf(MAIN)?.style.transform).toBe("");
    expect(screenOf(CHANGE)?.style.visibility).toBe("hidden");
    expect(opacityOf(MAIN, "title")).toBeGreaterThan(0);
    expect(opacityOf(MAIN, "title")).toBeLessThan(1);
  });

  it("plays the change that led to a page in reverse going back", async () => {
    present();
    press(["root", "buy"], "about.page.json");
    await wait(800);
    expect(usePresented.getState().page).toBe(ABOUT);

    press(["root", "back"], "back");
    expect(useEditor.getState().activePage).toBe(HOME);
    await wait(100);
    // Halfway back: About leaves to the right, Home comes back from the left, under it.
    expect(xOf(MAIN)).toBeCloseTo(50, -1);
    expect(xOf(CHANGE)).toBeCloseTo(-50, -1);
    expect(Number(screenOf(CHANGE)?.style.zIndex)).toBeLessThan(
      Number(screenOf(MAIN)?.style.zIndex)
    );
    await wait(500);
    expect(usePresented.getState().page).toBe(HOME);
  });

  it("plays the change that led to a page forward again going forward", async () => {
    present();
    press(["root", "buy"], "about.page.json");
    await wait(800);
    press(["root", "back"], "back");
    await wait(600);
    expect(usePresented.getState().page).toBe(HOME);

    // The browser's forward, as the editor follows it.
    act(() => {
      goTo({ route: "/about" }, { push: false });
    });
    expect(useEditor.getState().activePage).toBe(ABOUT);
    // Home's exit, then halfway through the push.
    await wait(200);
    expect(xOf(MAIN)).toBeCloseTo(-50, -1);
  });

  it("cuts a link inside a line of text after the leaving page's exit, the next page's entrance still played", async () => {
    present();
    await wait(400);
    press(["root", "words"], "about.page.json");
    expect(usePresented.getState().page).toBe(HOME);
    await wait(130);
    expect(usePresented.getState()).toEqual({ next: null, page: ABOUT });
    expect(opacityOf(MAIN, "title")).toBeLessThan(0.1);
    await wait(150);
    expect(opacityOf(MAIN, "title")).toBeCloseTo(0.5, 1);
  });

  it("cuts between pages and draws everything at rest under reduced motion", () => {
    usePreferences.setState({ motion: "reduced" });
    present();
    expect(el(MAIN, "hero")?.style.opacity).toBe("");
    press(["root", "like"]);
    expect(el(MAIN, "toast")?.style.opacity).toBe("");
    press(["root", "buy"], "about.page.json");
    expect(usePresented.getState()).toEqual({ next: null, page: ABOUT });
    expect(el(MAIN, "title")?.style.opacity).toBe("");
  });

  it("morphs the elements both pages share across its two frames, and back going back", async () => {
    // Buy morphs Home into About in 200 ms, Home's hero becoming About's title.
    const morphing = {
      ...homeRoot,
      children: (
        homeRoot as unknown as { children: DesignNode[] }
      ).children.map((n) =>
        n.id === "buy"
          ? {
              ...n,
              pageChange: {
                pairs: { hero: "title" },
                style: "morph",
                transition: { ...STRAIGHT, duration: 200 },
              },
            }
          : n
      ),
    } as DesignNode;
    useDocuments.setState({
      docs: {
        [ABOUT]: docOf(ABOUT, aboutRoot),
        [HOME]: docOf(HOME, morphing),
      },
    });
    // Home's hero is drawn at the top, About's title lower and larger.
    const rects: Record<string, DOMRect> = {
      [`${ABOUT} title`]: DOMRect.fromRect({ height: 40, width: 200, y: 100 }),
      [`${HOME} hero`]: DOMRect.fromRect({ height: 20, width: 100 }),
    };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        const { host } = this.getRootNode() as ShadowRoot;
        const frame = host?.getAttribute("data-ed-frame-host");
        const page = frame ? frames.drawn.get(frame) : null;
        const doc = page === morphing ? HOME : ABOUT;
        return (
          rects[`${doc} ${this.getAttribute("data-ed-node")}`] ?? new DOMRect()
        );
      }
    );
    /** About's title about halfway from Home's hero to its own place: moved up, scaled down. */
    const expectHalfway = (title: HTMLElement | null) => {
      const [x, y, sx, sy] = (title?.style.transform.match(NUMBERS) ?? []).map(
        Number
      );
      expect(x).toBe(0);
      // A frame of the screen either side of halfway.
      expect(Math.abs((y ?? 0) + 50)).toBeLessThan(8);
      expect(sx).toBeCloseTo(0.75, 1);
      expect(sy).toBeCloseTo(0.75, 1);
    };
    present();
    await wait(400);
    press(["root", "buy"], "about.page.json");

    // Home's exit (100 ms), then halfway through the morph.
    await wait(200);
    expect(el(MAIN, "hero")?.style.visibility).toBe("hidden");
    expectHalfway(el(CHANGE, "title"));
    // What About does not share fades in as Home fades out under it.
    const faded = Number(el(CHANGE, "back")?.style.filter.match(NUMBERS)?.[0]);
    expect(faded).toBeCloseTo(0.5, 1);
    expect(Number(screenOf(MAIN)?.style.opacity)).toBeCloseTo(1 - faded);
    expect(screenOf(CHANGE)?.style.opacity).toBe("1");

    await wait(800);
    expect(usePresented.getState()).toEqual({ next: null, page: ABOUT });
    expect(el(MAIN, "title")?.style.transform).toBe("");

    // Back: About's title goes back to where Home's hero is, over Home.
    press(["root", "back"], "back");
    await wait(100);
    expectHalfway(el(MAIN, "title"));
    expect(el(CHANGE, "hero")?.style.visibility).toBe("hidden");
    expect(Number(screenOf(CHANGE)?.style.zIndex)).toBeLessThan(
      Number(screenOf(MAIN)?.style.zIndex)
    );
    await wait(500);
    expect(usePresented.getState().page).toBe(HOME);
    expect(el(MAIN, "hero")?.style.visibility).toBe("");
  });

  it("ends a page change at once on a press while it plays, the press otherwise dropped", async () => {
    present();
    await wait(400);
    press(["root", "buy"], "about.page.json");
    await wait(200);
    expect(xOf(MAIN)).toBeLessThan(0);
    // A press on Home's Buy again, halfway through the push.
    press(["root", "buy"], "about.page.json");
    expect(usePresented.getState()).toEqual({ next: null, page: ABOUT });
    expect(screenOf(MAIN)?.style.transform).toBe("");
    expect(screenOf(CHANGE)?.style.visibility).toBe("hidden");
    // About is drawn as its entrance ends, and nothing else was followed.
    expect(opacityOf(MAIN, "title")).toBe(1);
    expect(useEditor.getState().route).toBe("/about");
    await wait(1000);
    expect(usePresented.getState().page).toBe(ABOUT);
  });
});

describe("going back in the presentation", () => {
  const backButton = () =>
    document.querySelector<HTMLElement>('button[aria-label="Back"]');
  const canGoBack = () =>
    backButton()?.getAttribute("aria-disabled") !== "true";
  const pressBack = () => act(() => backButton()?.click());

  it("offers no Back on the first route shown", () => {
    present();
    expect(canGoBack()).toBe(false);
    pressBack();
    expect(useEditor.getState().route).toBe("/");
    expect(window.location.search).toContain("mode=presentation");
  });

  it("goes back through the links followed, to the first route shown", () => {
    present();
    press(["root", "buy"], "about.page.json");
    expect(canGoBack()).toBe(true);
    pressBack();
    expect(useEditor.getState().route).toBe("/");
    expect(canGoBack()).toBe(false);
  });

  it("stays on the first route shown when a design's own back link is pressed there, the press still playing", async () => {
    const pressed = {
      animation: {
        from: { opacity: 0 },
        on: { press: "back" },
        transition: STRAIGHT,
      },
      children: [],
      id: "pressed",
      type: "group",
    };
    const { children } = aboutRoot as unknown as { children: DesignNode[] };
    const about = { ...aboutRoot, children: [...children, pressed] };
    useDocuments.setState({
      docs: { [ABOUT]: docOf(ABOUT, about as DesignNode) },
    });
    goTo({ route: "/about" }, { push: false });
    present();
    await wait(400);
    const { search } = window.location;
    press(["root", "back"], "back");
    expect(opacityOf(MAIN, "pressed")).toBe(0);
    await wait(150);
    expect(opacityOf(MAIN, "pressed")).toBeCloseTo(0.5, 1);
    expect(useEditor.getState().route).toBe("/about");
    expect(window.location.search).toBe(search);
  });

  it("knows how far back it can go after a reload", () => {
    present();
    press(["root", "buy"], "about.page.json");
    // A reload: the editor starts again on the entry the browser kept.
    act(() => root?.unmount());
    stopFollowing();
    stopFollowing = followHistory();
    goTo({ route: "/about" }, { push: false });
    present();
    expect(canGoBack()).toBe(true);
    pressBack();
    expect(useEditor.getState().route).toBe("/");
    expect(canGoBack()).toBe(false);
  });

  it("counts no step made on the canvas before Play", () => {
    act(() => useEditor.getState().setWorkspace("design"));
    goTo({ route: "/about" });
    act(() => useEditor.getState().setWorkspace("presentation"));
    present();
    expect(canGoBack()).toBe(false);
  });
});

describe("the presentation's bar from the keyboard", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.useFakeTimers();
  });

  const bar = () =>
    document.querySelector<HTMLElement>(
      '[role="toolbar"][aria-label="Presentation"]'
    );
  const focused = () => document.activeElement?.getAttribute("aria-label");

  /** How many stops of Tab the bar is, and what the right arrow goes through from the first. */
  const walk = async () => {
    const stops = [
      ...(bar()?.querySelectorAll<HTMLElement>("button, input") ?? []),
    ].filter((control) => control.tabIndex === 0);
    act(() => stops[0]?.focus());
    const walked = [focused()];
    for (let i = 0; i < 8; i += 1) {
      // The arrows leave a field from the end of its text.
      if (document.activeElement instanceof HTMLInputElement) {
        const { length } = document.activeElement.value;
        document.activeElement.setSelectionRange(length, length);
      }
      // biome-ignore lint/performance/noAwaitInLoops: each press starts where the one before it left the focus.
      await pressKey("ArrowRight");
      walked.push(focused());
    }
    return { stops: stops.length, walked };
  };

  const AFTER_BACK = [
    "Forward",
    "Restart",
    "URL",
    "Mobile",
    "Tablet",
    "Desktop",
    "Show hotspots",
    "Comment",
  ];

  it("is one stop of Tab, the arrows going through it by way of the address", async () => {
    goTo({ route: "/about" });
    present();
    await settled();
    expect(await walk()).toEqual({
      stops: 1,
      walked: ["Back", ...AFTER_BACK],
    });
  });

  it("is entered past Back on the first route, the arrows still reaching it", async () => {
    present();
    await settled();
    expect(await walk()).toEqual({
      stops: 1,
      walked: [...AFTER_BACK, "Back"],
    });
  });

  it("follows the route typed in its address on Enter", async () => {
    present();
    await settled();
    const address = bar()?.querySelector("input") as HTMLInputElement;
    act(() => address.focus());
    act(() => typed(address, "/about"));
    await pressEnter();
    expect(useEditor.getState().route).toBe("/about");
  });
});
