// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DocumentState } from "@ultrapaint/contracts/document";
import type { Page, SavedAnimation } from "@ultrapaint/contracts/pages";
import { childrenOf } from "@ultrapaint/design-document/tree";
import type {
  FrameRuntime,
  Preview,
  RenderRequest,
} from "@ultrapaint/preview-core/preview";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DialogHost } from "../components/dialogs.tsx";
import { Layers } from "../panels/layers.tsx";
import { useAnimations } from "../state/animations.ts";
import {
  openStage,
  playerFrameOf,
  stageOpen,
  useBoard,
} from "../state/board.ts";
import { measureViewportWith } from "../state/camera.ts";
import { useComments } from "../state/comments.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { select } from "../state/selection.ts";
import { readUrl } from "../state/url.ts";
import {
  openVariations,
  useVariations,
  variationFrameOf,
} from "../state/variations.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { fakeBrowser } from "../testing/fake-browser.ts";
import { AnimationsPanel } from "./panel.tsx";
import { StageCanvas } from "./stage.tsx";
import { StageTimeline } from "./timeline.tsx";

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
vi.mock("../canvas/preview-module.ts", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    usePreview: () => useSyncExternalStore(current.subscribe, current.get),
  };
});

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** A preview whose frames keep what they are told to draw, by frame, and say they drew it. */
const fakePreview = () => {
  const renders: { frame: string; request: RenderRequest }[] = [];
  const preview = {
    fromFrame: () => false,
    mountFrame: (_host, options) =>
      ({
        editText: () => undefined,
        endTextEdit: () => undefined,
        hitTest: () => [],
        measure: () => ({}),
        pageAt: () => [],
        render: (request: RenderRequest) => {
          renders.push({ frame: options.frame, request });
          // Drawn at once: a frame that drew is parked, not thrown away, when it is closed.
          options.events.rendered?.(renders.length);
        },
        screenshot: () => Promise.resolve(null),
        scrollIntoView: () => undefined,
        show: () => undefined,
        skeleton: () => undefined,
        unmount: () => undefined,
        watchRects: () => undefined,
      }) satisfies FrameRuntime,
    setLook: () => undefined,
  } satisfies Preview;
  return { preview, renders };
};

const HOME = "main/home.page.json";
const ABOUT = "main/about.page.json";
const ENTRANCE = `entrance:${HOME}`;

const pageOf = (id: string, name: string): Page =>
  ({
    canvas: "main",
    file: `docs/designs/${id}`,
    id,
    name,
    path: id.slice("main/".length),
  }) as Page;

/** A page whose hero fades in, its title, and a footer holding a half-faded note that stay. */
const homeDoc: DocumentState = {
  doc: HOME,
  hash: `${HOME}@0`,
  root: {
    children: [
      {
        animation: {
          from: { opacity: 0 },
          transition: { duration: 300, type: "ease" },
        },
        id: "hero",
        role: "heading",
        text: "Hi",
        type: "text",
      },
      { id: "title", role: "heading", text: "Welcome", type: "text" },
      { id: "note", opacity: 0.5, role: "paragraph", text: "Hm", type: "text" },
    ],
    id: "root",
    type: "page",
  } as DocumentState["root"],
};

/** A page where nothing moves. */
const aboutDoc: DocumentState = {
  doc: ABOUT,
  hash: `${ABOUT}@0`,
  root: {
    children: [{ id: "about", role: "heading", text: "Us", type: "text" }],
    id: "root",
    type: "page",
  } as DocumentState["root"],
};

let root: Root | null = null;

const show = (element: ReactNode) => {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  const r = root;
  act(() => r.render(element));
};

const button = (name: string) => {
  const found = [...document.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(name)
  );
  if (!found) {
    throw new Error(`No button ${name}`);
  }
  return found;
};

const initialEditor = useEditor.getState();
const initialBoard = useBoard.getState();
const initialDocuments = useDocuments.getState();
const initialProject = useProject.getState();
const initialClock = useAnimations.getState();
const initialVariations = useVariations.getState();
const initialComments = useComments.getState();

beforeEach(() => {
  fakeApi.reset();
  useBoard.setState(initialBoard, true);
  useEditor.setState(initialEditor, true);
  useEditor.setState({
    canvas: "main",
    frames: {
      [ABOUT]: { height: 700, preset: "desktop", width: 1280, x: 2000, y: 0 },
      [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
    },
    leftTab: "animations",
    workspace: "design",
  });
  useDocuments.setState({
    canvas: "main",
    docs: { [ABOUT]: aboutDoc, [HOME]: homeDoc },
  });
  useProject.setState({
    pages: [pageOf(HOME, "Home"), pageOf(ABOUT, "About")],
  });
  fakeBrowser.visit("/?canvas=main");
  measureViewportWith(() => ({ height: 800, width: 1000, x: 300 }));
});

afterEach(() => {
  const r = root;
  root = null;
  act(() => r?.unmount());
  act(() => current.set(null));
  document.body.replaceChildren();
  useBoard.setState(initialBoard, true);
  useEditor.setState(initialEditor, true);
  useDocuments.setState(initialDocuments, true);
  useProject.setState(initialProject, true);
  useAnimations.setState(initialClock, true);
  useVariations.setState(initialVariations, true);
  useComments.setState(initialComments, true);
});

describe("the Animations place", () => {
  it("lists each page that moves as its entrance, and opens its Stage", () => {
    show(<AnimationsPanel />);
    const entrance = button("Entrance");
    expect(entrance.textContent).toBe("HomeEntrance");
    expect(document.body.textContent).not.toContain("About");

    act(() => entrance.click());

    expect(useBoard.getState().open).toEqual({
      item: ENTRANCE,
      view: "stage",
    });
    expect(readUrl().board).toEqual({ item: ENTRANCE, view: "stage" });
    expect(button("Entrance").getAttribute("aria-current")).toBe("true");
  });

  it("selects an element of the Stage's page in place from its row", () => {
    show(<AnimationsPanel />);
    act(() => button("Entrance").click());
    act(() => button("Fade").click());
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "hero",
    });
    expect(stageOpen(useBoard.getState().open)?.item).toBe(ENTRANCE);
  });
});

describe("a Stage", () => {
  it("draws its page in the page's own frame, what does not move dimmed by its own stylesheet", () => {
    const { preview, renders } = fakePreview();
    act(() => current.set(preview));
    show(<AnimationsPanel />);
    act(() => button("Entrance").click());
    show(<StageCanvas open={{ item: ENTRANCE, view: "stage" }} />);

    expect(new Set(renders.map((r) => r.frame))).toEqual(new Set([HOME]));
    const drawn = renders.at(-1)?.request;
    expect(drawn?.css).toContain(
      '[data-ed-node="title"]{opacity:0.3!important}'
    );
    // A designed opacity is dimmed from where it is.
    expect(drawn?.css).toContain(
      '[data-ed-node="note"]{opacity:0.15!important}'
    );
    expect(drawn?.css).not.toContain('"hero"');
    // Never written into the design: the page's document is as it was, and nothing was sent.
    expect(useDocuments.getState().docs[HOME]).toBe(homeDoc);
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("documents.apply");
  });

  it("dims an element from its opacity at the breakpoint its frame is drawn at", () => {
    const [hero, title] = homeDoc.root ? childrenOf(homeDoc.root) : [];
    const atMd = {
      ...homeDoc,
      root: {
        ...homeDoc.root,
        children: [
          hero,
          title,
          {
            at: { md: { opacity: 0.2 } },
            id: "note",
            opacity: 0.5,
            role: "paragraph",
            text: "Hm",
            type: "text",
          },
        ],
      },
    } as DocumentState;
    act(() =>
      useDocuments.setState({ docs: { [ABOUT]: aboutDoc, [HOME]: atMd } })
    );
    const { preview, renders } = fakePreview();
    act(() => current.set(preview));
    show(<StageCanvas open={{ item: ENTRANCE, view: "stage" }} />);

    // Home is 1440 wide, past md: the note is drawn at 0.2 there.
    expect(renders.at(-1)?.request.css).toContain(
      '[data-ed-node="note"]{opacity:0.06!important}'
    );
  });

  it("draws its page without its stylesheet once it is left", () => {
    const { preview, renders } = fakePreview();
    act(() => current.set(preview));
    show(<AnimationsPanel />);
    act(() => button("Entrance").click());
    show(<StageCanvas open={{ item: ENTRANCE, view: "stage" }} />);
    expect(renders.at(-1)?.request.css).toBeTruthy();

    show(null);

    expect(renders.at(-1)?.frame).toBe(HOME);
    expect(renders.at(-1)?.request).not.toHaveProperty("css");
  });

  it("docks its animation's timeline, a row per track", () => {
    act(() => useBoard.setState({ open: { item: ENTRANCE, view: "stage" } }));
    show(<StageTimeline />);
    const timeline = document.querySelector('section[aria-label="Timeline"]');
    expect(timeline?.querySelector("h3")?.textContent).toBe("Home · Entrance");
    expect(
      [...(timeline?.querySelectorAll("button") ?? [])]
        .map((b) => b.textContent)
        .filter((t) => t === "Hi")
    ).toHaveLength(1);
    expect(timeline?.textContent).toContain("/ 300 ms");
  });

  it("says its pages are loading while none is laid out on the page canvas yet", () => {
    act(() => useEditor.setState({ frames: {} }));
    const { preview, renders } = fakePreview();
    act(() => current.set(preview));
    show(<StageCanvas open={{ item: ENTRANCE, view: "stage" }} />);
    expect(document.body.textContent).toContain("Loading its pages");

    act(() =>
      useEditor.setState({
        frames: {
          [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
        },
      })
    );

    expect(document.body.textContent).not.toContain("Loading its pages");
    expect(renders.map((r) => r.frame)).toContain(HOME);
  });

  it("pins the comments left on its page", () => {
    act(() =>
      useComments.setState({
        comments: [
          {
            author: "Ada",
            createdAt: 0,
            element: null,
            id: "c1",
            kind: "comment",
            nodeId: null,
            page: "home.page.json",
            replies: [],
            resolved: false,
            text: "Slower?",
            updatedAt: 0,
            view: null,
            x: 40,
            y: 60,
          },
        ],
        visible: true,
      })
    );
    const { preview } = fakePreview();
    act(() => current.set(preview));
    show(<StageCanvas open={{ item: ENTRANCE, view: "stage" }} />);

    expect(
      document.querySelector('[aria-label="Comment by Ada: Slower?"]')
    ).not.toBeNull();
  });

  it("draws an element's variations beside its page where the Stage draws it", () => {
    act(() =>
      useVariations.setState({
        byDoc: {
          [HOME]: {
            hero: {
              inUse: "original",
              variations: [
                { id: "original", name: "Original" },
                {
                  id: "big",
                  name: "Big",
                  tree: {
                    id: "hero",
                    role: "heading",
                    text: "Hello",
                    type: "text",
                  },
                },
              ],
            },
          },
        },
        canvas: "main",
      })
    );
    // Far to the right on the page canvas; first on the Stage.
    const far = { height: 900, preset: "desktop" as const, width: 1440 };
    act(() =>
      useEditor.setState({ frames: { [HOME]: { ...far, x: 9000, y: 0 } } })
    );
    const { preview, renders } = fakePreview();
    act(() => current.set(preview));
    show(<StageCanvas open={{ item: ENTRANCE, view: "stage" }} />);
    const page = useBoard.getState().frames[HOME];
    expect(page?.x).toBeLessThan(9000);

    act(() => openVariations({ frame: HOME, nodeId: "hero" }));

    const frame = variationFrameOf({ doc: HOME, node: "hero" }, "big");
    expect(renders.map((r) => r.frame)).toContain(frame);
    const big = document.querySelector<HTMLElement>('[data-variation="big"]');
    const left = Number.parseFloat(big?.style.left ?? "");
    expect(left).toBeGreaterThan((page?.x ?? 0) + (page?.width ?? 0));
    expect(left).toBeLessThan(9000);
  });
});

describe("a timeline of extreme timings", () => {
  it("draws a ruler and repeats a few hundred marks long at most", () => {
    const far: DocumentState = {
      ...homeDoc,
      root: {
        ...homeDoc.root,
        children: [
          {
            animation: [
              {
                delay: 4e13,
                from: { opacity: 0 },
                transition: { duration: 300, type: "ease" },
              },
              {
                from: { x: 4 },
                repeat: { gap: 0.001 },
                transition: { type: "instant" },
              },
            ],
            id: "hero",
            role: "heading",
            text: "Hi",
            type: "text",
          },
        ],
      } as DocumentState["root"],
    };
    act(() =>
      useDocuments.setState({ docs: { [ABOUT]: aboutDoc, [HOME]: far } })
    );
    act(() => useBoard.setState({ open: { item: ENTRANCE, view: "stage" } }));

    show(<StageTimeline />);

    const timeline = document.querySelector('section[aria-label="Timeline"]');
    expect(timeline?.querySelectorAll("div, span").length).toBeLessThan(1000);
  });
});

describe("a press", () => {
  const PRESS = `press:${HOME}#buy`;
  /** Home, with a Buy button whose press brings in a toast 100 ms after it. */
  const pressDoc: DocumentState = {
    ...homeDoc,
    root: {
      ...homeDoc.root,
      children: [
        ...(homeDoc.root as unknown as { children: unknown[] }).children,
        { id: "buy", role: "paragraph", text: "Buy", type: "text" },
        {
          animation: {
            delay: 100,
            from: { opacity: 0 },
            on: { press: "buy" },
            transition: { duration: 300, type: "ease" },
          },
          id: "toast",
          role: "paragraph",
          text: "Added",
          type: "text",
        },
      ],
    } as DocumentState["root"],
  };

  beforeEach(() => {
    useDocuments.setState({ docs: { [ABOUT]: aboutDoc, [HOME]: pressDoc } });
  });

  it("is listed after its page's entrance, said by the element pressed", () => {
    show(<AnimationsPanel />);
    expect(button("Press Buy").textContent).toBe("HomePress Buy");
    const items = [...document.querySelectorAll("section")].map((s) =>
      s.getAttribute("aria-label")
    );
    expect(items).toEqual(["Home, Entrance", "Home, Press Buy"]);
  });

  it("opens its own Stage", () => {
    show(<AnimationsPanel />);

    act(() => button("Press Buy").click());

    expect(useBoard.getState().open).toEqual({ item: PRESS, view: "stage" });
    expect(readUrl().board).toEqual({ item: PRESS, view: "stage" });
  });

  it("dims on its Stage what the press does not move, the entrance's movers among them", () => {
    const { preview, renders } = fakePreview();
    act(() => current.set(preview));
    act(() => openStage(PRESS));
    show(<StageCanvas open={{ item: PRESS, view: "stage" }} />);

    const css = renders.at(-1)?.request.css;
    expect(css).toContain('[data-ed-node="hero"]{opacity:0.3!important}');
    expect(css).toContain('[data-ed-node="buy"]{opacity:0.3!important}');
    expect(css).not.toContain('"toast"');
  });

  it("plays its tracks on its Stage's timeline from the press", () => {
    act(() => useBoard.setState({ open: { item: PRESS, view: "stage" } }));
    show(<StageTimeline />);
    const timeline = document.querySelector('section[aria-label="Timeline"]');
    expect(timeline?.querySelector("h3")?.textContent).toBe("Home · Press Buy");
    const rows = [...(timeline?.querySelectorAll("button") ?? [])].map(
      (b) => b.textContent
    );
    expect(rows).toContain("Added");
    expect(rows).not.toContain("Hi");
    expect(timeline?.textContent).toContain("/ 400 ms");
  });
  it("opens another Stage paused, with nothing played alone", () => {
    act(() => useBoard.setState({ open: { item: ENTRANCE, view: "stage" } }));
    show(<StageTimeline />);
    act(() =>
      useAnimations.setState({ playing: true, solo: "hero", time: 100 })
    );

    act(() => useBoard.setState({ open: { item: PRESS, view: "stage" } }));

    expect(useAnimations.getState()).toMatchObject({
      playing: false,
      solo: null,
    });
  });
});

describe("Layers on a Stage", () => {
  /** The tree's row named `name`. */
  const row = (name: string) => {
    const found = [
      ...document.querySelectorAll<HTMLElement>("[role=treeitem]"),
    ].find((r) => r.textContent?.trim().startsWith(name));
    if (!found) {
      throw new Error(`No row ${name}`);
    }
    // The row's line takes the click, the treeitem around it the keys.
    return found.querySelector<HTMLElement>("div") ?? found;
  };
  const allLayers = () =>
    document.querySelector<HTMLElement>('[role="switch"]');

  beforeEach(() => {
    useDocuments.setState({ loaded: true });
  });

  it("lists the Stage's pages alone, and every layer of the canvas once asked", () => {
    act(() => openStage(ENTRANCE));
    show(<Layers />);
    expect(document.body.textContent).toContain("Show all layers");
    expect(allLayers()?.getAttribute("aria-checked")).toBe("false");
    expect(document.body.textContent).toContain("Home");
    expect(document.body.textContent).not.toContain("About");
    // No page is added from a Stage.
    expect(document.querySelector('[aria-label="New page"]')).toBeNull();

    act(() => allLayers()?.click());

    expect(useBoard.getState().allLayers).toBe(true);
    expect(document.body.textContent).toContain("About");
  });

  it("selects a layer of a page on the Stage there, and leaves the Stage for one that is not", async () => {
    act(() => openStage(ENTRANCE));
    show(<Layers />);
    act(() => allLayers()?.click());

    act(() => row("Welcome").click());
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "title",
    });
    expect(stageOpen(useBoard.getState().open)?.item).toBe(ENTRANCE);

    await act(async () => row("About").click());
    expect(useBoard.getState().open).toBeNull();
    expect(readUrl().board).toBeNull();
    expect(useEditor.getState().selection).toEqual({
      frame: ABOUT,
      nodeId: "root",
    });
    // In view: the camera glides to the page, fitted into the viewport.
    await vi.waitFor(() =>
      expect(useEditor.getState().view).toEqual({
        x: -1015,
        y: 159.375,
        zoom: 0.6875,
      })
    );
  });

  it("opens each Stage on its own pages", () => {
    act(() => openStage(ENTRANCE));
    show(<Layers />);
    act(() => allLayers()?.click());
    act(() => row("About").click());
    expect(useBoard.getState().open).toBeNull();

    act(() => openStage(ENTRANCE));

    expect(useBoard.getState().allLayers).toBe(false);
    expect(allLayers()?.getAttribute("aria-checked")).toBe("false");
    expect(document.body.textContent).not.toContain("About");
  });
});

describe("a saved animation", () => {
  const SAVED = "saved:a_1";
  /** Home, whose Buy leads to About with a straight push of 200 ms. */
  const leadingDoc: DocumentState = {
    ...homeDoc,
    root: {
      ...homeDoc.root,
      children: [
        ...(homeDoc.root as unknown as { children: unknown[] }).children,
        {
          id: "buy",
          link: "about.page.json",
          pageChange: {
            style: "push",
            transition: { curve: [0, 0, 1, 1], duration: 200, type: "ease" },
          },
          role: "paragraph",
          text: "Buy",
          type: "text",
        },
      ],
    } as DocumentState["root"],
  };
  /** Home's entrance (300 ms), Buy pressed 100 ms after it, the push to About (400–600 ms). */
  const checkout: SavedAnimation = {
    id: "a_1",
    name: "Checkout",
    presses: [{ after: 100, node: "buy" }],
    start: "home.page.json",
  };
  const savedAs = (animations: readonly SavedAnimation[]) =>
    useEditor.setState((s) => ({ layout: { ...s.layout, animations } }));
  /** What each write of the saved animations sent: its label, and the animations. */
  const writes = () =>
    fakeApi.calls
      .filter((c) => c.method === "canvas.setAnimations")
      .map((c) => {
        const input = c.input as {
          animations: readonly SavedAnimation[];
          label: string;
        };
        return [input.label, input.animations] as const;
      });
  const named = (label: string) => {
    const found = document.querySelector<HTMLElement>(
      `[aria-label="${label}"]`
    );
    if (!found) {
      throw new Error(`No ${label}`);
    }
    return found;
  };
  const menuItem = (name: string) => {
    const found = [
      ...document.querySelectorAll<HTMLElement>("[role=menuitem]"),
    ].find((i) => i.textContent?.includes(name));
    if (!found) {
      throw new Error(`No menu item ${name}`);
    }
    return found;
  };

  beforeEach(() => {
    useDocuments.setState({ docs: { [ABOUT]: aboutDoc, [HOME]: leadingDoc } });
    useProject.setState({
      info: { configured: true, storage: { mode: "managed" } },
    });
    fakeApi.respond("canvas.setAnimations", () => undefined);
    savedAs([checkout]);
  });

  it("is made on the page the selection is in, and opened on its Stage", () => {
    savedAs([]);
    act(() => select({ frame: HOME, nodeId: "hero" }));
    show(<AnimationsPanel />);

    act(() => named("New animation from Home").click());

    const [[label, animations] = ["", []]] = writes();
    expect(label).toBe("New animation");
    expect(animations).toEqual([
      {
        id: expect.any(String),
        name: "Home animation",
        presses: [],
        start: "home.page.json",
      },
    ]);
    expect(useBoard.getState().open).toEqual({
      item: `saved:${animations[0]?.id}`,
      view: "stage",
    });
    expect(document.body.textContent).toContain("Home animation");
    expect(document.body.textContent).toContain(
      "Select an element on Home to add its press."
    );
  });

  it("is renamed and deleted from its menu, each one write", async () => {
    show(
      <>
        <AnimationsPanel />
        <DialogHost />
      </>
    );
    act(() => named("More for Checkout").click());
    act(() => menuItem("Rename").click());
    const field = document.querySelector<HTMLInputElement>(
      "[role=dialog] input"
    );
    act(() => {
      if (field) {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value"
        )?.set?.call(field, "Payment");
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await act(async () => {
      field?.form?.requestSubmit();
      await Promise.resolve();
    });
    expect(document.body.textContent).toContain("Payment");

    act(() => named("More for Payment").click());
    act(() => menuItem("Delete").click());

    expect(writes()).toEqual([
      ["Rename animation", [{ ...checkout, name: "Payment" }]],
      ["Delete animation", []],
    ]);
    expect(document.body.textContent).not.toContain("Payment");
  });

  it("lists its presses on the pages they are pressed on, and adds the element selected on the page they lead to", () => {
    show(<AnimationsPanel />);
    const presses = document.querySelector('section[aria-label="Checkout"] ol');
    expect(presses?.textContent).toBe("Press BuyHome");
    // Its last press leads to About: an element of Home is not offered.
    act(() => select({ frame: HOME, nodeId: "title" }));
    expect(document.body.textContent).not.toContain("Add press");

    act(() => select({ frame: ABOUT, nodeId: "about" }));
    act(() => button("Add press: Us").click());

    expect(writes()).toEqual([
      [
        "Add press",
        [{ ...checkout, presses: [...checkout.presses, { node: "about" }] }],
      ],
    ]);
  });

  it("removes one press from its list, the presses after it kept", () => {
    const twice = {
      ...checkout,
      presses: [...checkout.presses, { node: "about" }],
    };
    savedAs([twice]);
    show(<AnimationsPanel />);

    act(() => named("Remove Press Buy").click());

    expect(writes()).toEqual([
      ["Remove press", [{ ...checkout, presses: [{ node: "about" }] }]],
    ]);
  });

  it("draws its player before its pages, one page changing into the next at the clock's time", () => {
    const { preview, renders } = fakePreview();
    act(() => current.set(preview));
    act(() => openStage(SAVED));
    show(<StageCanvas open={{ item: SAVED, view: "stage" }} />);
    const player = playerFrameOf(SAVED);

    expect(useBoard.getState().boards.ids).toEqual([player, HOME, ABOUT]);
    expect(new Set(renders.map((r) => r.frame))).toEqual(
      new Set([HOME, ABOUT, `${player}:0`, `${player}:1`])
    );
    // The player draws each page in full; on its own frame, what does not move is dimmed.
    const last = (frame: string) =>
      renders.filter((r) => r.frame === frame).at(-1)?.request;
    expect(last(`${player}:0`)?.css).toBeFalsy();
    expect(last(HOME)?.css).toContain('[data-ed-node="buy"]');
    // Nothing moves on About: it is drawn as it is.
    expect(last(ABOUT)?.css).toBeFalsy();

    const screen = (page: string) =>
      document.querySelector<HTMLElement>(`[data-player-page="${page}"]`);
    act(() => useAnimations.setState({ time: 0 }));
    expect(screen(HOME)?.style.visibility).toBe("visible");
    expect(screen(ABOUT)?.style.visibility).toBe("hidden");

    act(() => useAnimations.setState({ time: 500 }));
    expect(screen(HOME)?.style.transform).toBe("translate(-720px, 0px)");
    expect(screen(ABOUT)?.style.transform).toBe("translate(720px, 0px)");

    act(() => useAnimations.setState({ time: 600 }));
    expect(screen(HOME)?.style.visibility).toBe("hidden");
    expect(screen(ABOUT)?.style.transform).toBe("translate(0px, 0px)");
  });

  it("draws the page coming in over the one it leaves on its player, back to its first page too", () => {
    const returning: DocumentState = {
      ...aboutDoc,
      root: {
        ...aboutDoc.root,
        children: [
          {
            id: "home",
            link: "home.page.json",
            pageChange: {
              style: "fade",
              transition: { curve: [0, 0, 1, 1], duration: 200, type: "ease" },
            },
            role: "paragraph",
            text: "Home",
            type: "text",
          },
        ],
      } as DocumentState["root"],
    };
    act(() =>
      useDocuments.setState({
        docs: { [ABOUT]: returning, [HOME]: leadingDoc },
      })
    );
    // The push to About at 400–600, then the fade back to Home at 600–800.
    savedAs([
      { ...checkout, presses: [...checkout.presses, { node: "home" }] },
    ]);
    const { preview } = fakePreview();
    act(() => current.set(preview));
    act(() => openStage(SAVED));
    show(<StageCanvas open={{ item: SAVED, view: "stage" }} />);
    const screen = (page: string) =>
      document.querySelector<HTMLElement>(`[data-player-page="${page}"]`);

    act(() => useAnimations.setState({ time: 700 }));

    expect(screen(HOME)?.style.visibility).toBe("visible");
    expect(screen(ABOUT)?.style.visibility).toBe("visible");
    expect(Number(screen(HOME)?.style.zIndex)).toBeGreaterThan(
      Number(screen(ABOUT)?.style.zIndex)
    );
  });

  it("morphs on its player the elements both pages share, each from where it was to where it lands", async () => {
    /** Where each element is drawn, by its id: the title moves down and grows on About. */
    const rects: Record<string, Record<string, DOMRect>> = {
      [ABOUT]: {
        title: DOMRect.fromRect({ height: 40, width: 200, x: 0, y: 100 }),
      },
      [HOME]: {
        title: DOMRect.fromRect({ height: 20, width: 100, x: 0, y: 0 }),
      },
    };
    // A preview that draws each page's elements in its frame's shadow root, where they are.
    const { preview } = fakePreview();
    const drawing: Preview = {
      ...preview,
      mountFrame: (host, options) => {
        host.setAttribute("data-ed-frame-host", options.frame);
        const shadow = host.attachShadow({ mode: "open" });
        const runtime = preview.mountFrame(host, options);
        return {
          ...runtime,
          render: (request: RenderRequest) => {
            const page = options.frame.endsWith(":1") ? ABOUT : HOME;
            shadow.replaceChildren(
              ...(
                (request.root?.type === "page" && request.root.children) ||
                []
              ).map((node) => {
                const el = document.createElement("div");
                el.setAttribute("data-ed-node", node.id);
                const rect = rects[page]?.[node.id];
                el.getBoundingClientRect = () => rect ?? new DOMRect();
                return el;
              })
            );
            runtime.render(request);
          },
        };
      },
    };
    const morphing = (doc: DocumentState, change?: unknown): DocumentState => ({
      ...doc,
      root: {
        ...doc.root,
        children: (
          doc.root as unknown as { children: { id: string }[] }
        ).children.map((n) =>
          n.id === "buy" ? { ...n, pageChange: change } : n
        ),
      } as unknown as DocumentState["root"],
    });
    useDocuments.setState({
      docs: {
        [ABOUT]: {
          ...aboutDoc,
          root: {
            children: [
              { id: "title", role: "heading", text: "Us", type: "text" },
            ],
            id: "root",
            type: "page",
          } as DocumentState["root"],
        },
        [HOME]: morphing(leadingDoc, {
          style: "morph",
          transition: { curve: [0, 0, 1, 1], duration: 200, type: "ease" },
        }),
      },
    });
    act(() => current.set(drawing));
    act(() => openStage(SAVED));
    show(
      <>
        <StageCanvas open={{ item: SAVED, view: "stage" }} />
        <StageTimeline />
      </>
    );
    await act(async () => {
      await Promise.resolve();
    });
    const player = playerFrameOf(SAVED);
    const drawnIn = (frame: string, id: string) =>
      document
        .querySelector(`[data-ed-frame-host="${frame}"]`)
        ?.shadowRoot?.querySelector<HTMLElement>(`[data-ed-node="${id}"]`);

    // Halfway through the morph (400–600 ms): Home's title hidden, About's on its way.
    act(() => useAnimations.setState({ time: 500 }));
    expect(drawnIn(`${player}:0`, "title")?.style.visibility).toBe("hidden");
    expect(drawnIn(`${player}:1`, "title")?.style.transform).toBe(
      "translate(0px, -50px) scale(0.75, 0.75)"
    );
    // On About's own frame, the Stage's page, nothing flies.
    expect(drawnIn(ABOUT, "title")?.style.transform).toBe("");
    const screen = (page: string) =>
      document.querySelector<HTMLElement>(`[data-player-page="${page}"]`);
    expect(screen(HOME)?.style.opacity).toBe("0.5");
    expect(screen(ABOUT)?.style.opacity).toBe("1");

    act(() => useAnimations.setState({ time: 600 }));
    expect(drawnIn(`${player}:1`, "title")?.style.transform).toBe("");
  });

  it("takes no selection in its player", () => {
    act(() => openStage(SAVED));
    act(() => select({ frame: `${playerFrameOf(SAVED)}:0`, nodeId: "hero" }));
    expect(useEditor.getState().selection).toBeNull();
  });

  it("docks a timeline across its pages, with its page change, and moves a press by its marker", () => {
    act(() => useBoard.setState({ open: { item: SAVED, view: "stage" } }));
    show(<StageTimeline />);
    const timeline = document.querySelector('section[aria-label="Timeline"]');
    expect(timeline?.querySelector("h3")?.textContent).toBe("Checkout");
    expect(timeline?.textContent).toContain("Home → About");
    expect(timeline?.textContent).toContain("/ 600 ms");

    // The lane is drawn 0 px wide here: a pixel is a second of the timeline.
    const marker = timeline?.querySelector<HTMLElement>('[data-press="0"]');
    const pointer = (type: string, clientX: number) =>
      act(() => {
        marker?.dispatchEvent(
          new PointerEvent(type, { bubbles: true, clientX, pointerId: 1 })
        );
      });
    pointer("pointerdown", 0);
    pointer("pointermove", 0.2);
    pointer("pointerup", 0.2);

    expect(writes()).toEqual([
      [
        "Change press time",
        [{ ...checkout, presses: [{ after: 300, node: "buy" }] }],
      ],
    ]);
  });
});
