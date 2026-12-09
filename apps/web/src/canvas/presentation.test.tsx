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
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { followHistory, goTo } from "../state/location.ts";
import { usePreferences } from "../state/preferences.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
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
