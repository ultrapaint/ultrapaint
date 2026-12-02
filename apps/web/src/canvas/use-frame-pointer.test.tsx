// @vitest-environment happy-dom
import type {
  ApplyInput,
  DesignNode,
  DocumentState,
  InstanceNode,
} from "@ultrapaint/contracts/document";
import type { Thread } from "@ultrapaint/contracts/threads";
import { applyOps } from "@ultrapaint/design-document/ops";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import type { PointerEvent as ReactPointerEvent } from "react";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paletteCommands } from "../lib/commands.ts";
import { type MenuEntry, menuFor, runMenuAction } from "../lib/menu-actions.ts";
import { openSelectionMenuByKey } from "../lib/shortcuts.ts";
import { useAgents } from "../state/agents.ts";
import { useAttachments } from "../state/attachments.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useCanvasPicks } from "../state/canvas-picks.ts";
import { useComments } from "../state/comments.ts";
import { useComponents } from "../state/components.ts";
import { useContextMenu } from "../state/context-menu.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { nodeFrameOf, viewFrameOf } from "../state/frame-ref.ts";
import { isolate, leaveTo, useIsolation } from "../state/isolation.ts";
import { layoutSaved } from "../state/page-layout.ts";
import { useProject } from "../state/project.ts";
import { select, selectMany } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { useChatKey } from "./click-keys.ts";
import { useDrag } from "./drag.ts";
import { useWatchMeasureKey } from "./measure-key.ts";
import { putBackGesture } from "./pointer-gesture.ts";
import { useFramePointer } from "./use-frame-pointer.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

/** The platform the editor runs on: a Mac, or Windows and Linux. */
const platform = vi.hoisted(() => ({ mac: false }));

vi.mock("../lib/keys.ts", async (original) => ({
  ...(await original<typeof import("../lib/keys.ts")>()),
  get isMac() {
    return platform.mac;
  },
}));

/**
 * What the page's preview has under every point: the text `t1` unless a test says otherwise, and
 * what a slot of a component edited in place holds there (nothing unless a test says so).
 */
const under = vi.hoisted(() => ({
  /** What is under a point, where a test draws the page; `chain` everywhere else. */
  at: null as ((x: number) => string[]) | null,
  chain: ["home-root", "t1"],
  held: [] as string[],
}));

/** The texts the page's preview was asked to edit in place. */
const edited = vi.hoisted(() => [] as string[]);

/** The page's preview: `under` at every point, the text `t1` where it is drawn. */
vi.mock("./editor-frame.ts", () => ({
  frameOf: () => ({
    editText: (id: string) => edited.push(id),
    hitTest: (x: number) => under.at?.(x) ?? under.chain,
    measure: () => ({
      "home-root": { height: 900, width: 1440, x: 0, y: 0 },
      t1: { height: 20, width: 50, x: 10, y: 10 },
      t2: { height: 20, width: 50, x: 10, y: 40 },
    }),
    pageAt: () => under.held,
  }),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";
/** A view of the home page: the page drawn again at another width (ADR 0036). */
const TABLET = viewFrameOf(HOME, "tablet");
const root: DesignNode = {
  children: [
    { id: "t1", role: "paragraph", text: "Hi", type: "text" },
    { id: "t2", role: "paragraph", text: "There", type: "text" },
  ],
  id: "home-root",
  type: "page",
} as DesignNode;
const homeDoc: DocumentState = { doc: HOME, hash: `${HOME}@0`, root };

type Handlers = ReturnType<typeof useFramePointer>;
let handlers: Handlers | null = null;

/** Hands on the handlers of each render, as the frame would use them. */
const Probe = ({
  frameId = HOME,
  report,
}: {
  frameId?: string;
  report: (h: Handlers) => void;
}) => {
  // ⌥ is heard on the window, as the canvas hears it.
  useWatchMeasureKey();
  const latest = useFramePointer({
    canvas: "main",
    frame: { x: 0, y: 0 },
    frameId,
    root,
  });
  useEffect(() => report(latest));
  return null;
};

const pointerAt = (clientX: number, clientY: number) =>
  ({
    altKey: false,
    button: 0,
    clientX,
    clientY,
    ctrlKey: false,
    currentTarget: {
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      isConnected: true,
      setPointerCapture: () => undefined,
    },
    metaKey: false,
    pointerId: 1,
    shiftKey: false,
  }) as unknown as ReactPointerEvent;

/** The pointer pressed in the frame, as the window hears it until it is let go. */
const windowHears = (type: string, clientX = 0, clientY = 0) =>
  act(() => {
    window.dispatchEvent(
      new PointerEvent(type, {
        buttons: type === "pointerup" ? 0 : 1,
        clientX,
        clientY,
        pointerId: 1,
      })
    );
  });

const current = (): Handlers => {
  if (!handlers) {
    throw new Error("the probe has not rendered");
  }
  return handlers;
};

/** A right-click in the frame, which opens the menu of what it is on. */
const rightClick = () =>
  act(() =>
    current().onContextMenu({
      ...pointerAt(20, 20),
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
    } as unknown as Parameters<Handlers["onContextMenu"]>[0])
  );

/** The rows of Select layer in the menu open now, or in the menu of a target. */
const layerRows = (
  target = useContextMenu.getState().request?.target
): MenuEntry[] => {
  const found = (target ? menuFor(target) : null)?.find(
    (e) => e.kind === "submenu" && e.id === "layers"
  );
  return found?.kind === "submenu" ? [...found.entries] : [];
};

const rowLabels = () =>
  layerRows().map((e) => (e.kind === "item" ? e.label : e.kind));

/** Picks a row of Select layer, by its label, as a click on it does. */
const pickRow = (label: string) => {
  const row = layerRows().find((e) => e.kind === "item" && e.label === label);
  if (row?.kind !== "item") {
    throw new Error(`no row ${label}`);
  }
  act(() => {
    runMenuAction(row.action);
  });
};

let mounted: Root;

beforeEach(() => {
  fakeApi.reset();
  fakeApi.respond("documents.apply", () => ({ created: [], documents: [] }));
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main", variants: [] }],
    info: {
      configured: true,
      host: { state: "stopped" },
      storage: { mode: "managed" },
    },
    pages: [
      {
        canvas: "main",
        file: `designs/${HOME}`,
        id: HOME,
        name: "home",
        path: HOME,
      },
    ],
  });
  useDocuments.setState({ docs: { [HOME]: homeDoc } });
  useEditor.setState({
    canvas: "main",
    frames: {
      [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
    },
    selection: { frame: HOME, nodeId: "t1" },
    view: { x: 0, y: 0, zoom: 1 },
  });
  useDrag.setState({ dragged: null, drop: null });
  mounted = createRoot(document.createElement("div"));
  act(() =>
    mounted.render(
      <Probe
        report={(h) => {
          handlers = h;
        }}
      />
    )
  );
});

afterEach(() => {
  putBackGesture();
  act(() => mounted.unmount());
  handlers = null;
  under.at = null;
  under.chain = ["home-root", "t1"];
  under.held = [];
  edited.length = 0;
  useIsolation.setState({ isolated: null });
  platform.mac = false;
});

describe("a node dragged inside a page", () => {
  it("is put back when the browser takes the pointer away", async () => {
    act(() => current().onPointerDown(pointerAt(20, 20)));
    // Off the page, over the empty canvas: let go there, it would land on the canvas.
    windowHears("pointermove", 2000, 2000);
    expect(useDrag.getState()).toMatchObject({
      dragged: { kind: "node" },
      drop: { kind: "canvas" },
    });
    windowHears("pointercancel");
    expect(useDrag.getState().dragged).toBeNull();
    // The pointerup that may still come lands nothing.
    windowHears("pointerup");
    await Promise.resolve();
    expect(fakeApi.calls.filter((c) => c.method === "documents.apply")).toEqual(
      []
    );
  });

  it("lands where it is let go", async () => {
    act(() => current().onPointerDown(pointerAt(20, 20)));
    windowHears("pointermove", 2000, 2000);
    windowHears("pointerup", 2000, 2000);
    await fakeApi.requested("documents.apply");
    expect(
      fakeApi.calls.filter((c) => c.method === "documents.apply")
    ).toHaveLength(1);
  });
});

describe("a click with S held, the chat key (ADR 0184, 0190)", () => {
  const chat: Thread = {
    agentId: "claude-code",
    createdAt: 0,
    id: "c1",
    status: "idle",
    title: "Header",
    updatedAt: 0,
  };
  const click = (fields: Partial<Record<string, unknown>> = {}) =>
    ({ ...pointerAt(20, 20), detail: 1, ...fields }) as unknown as Parameters<
      Handlers["onSelectClick"]
    >[0];
  const inChat = () =>
    (useAttachments.getState().byThread.c1 ?? []).map((c) =>
      c.kind === "node" ? c.nodeId : c.kind
    );

  /** S held, as the canvas hears it on the window. */
  const holdS = (held = true) => useChatKey.setState({ held });

  beforeEach(() => {
    useEditor.setState({ selection: null });
    useAgents.setState({ current: "c1", threads: [chat], view: "thread" });
  });

  afterEach(() => {
    holdS(false);
    useAgents.setState({ current: null, threads: [], view: "list" });
    useAttachments.setState({ byThread: {} });
  });

  it("adds what a click picks to the open chat and selects it, and again takes it out", async () => {
    holdS();
    await act(async () => current().onSelectClick(click()));
    expect(inChat()).toEqual(["t1"]);
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "t1",
    });
    await act(async () => current().onSelectClick(click()));
    expect(inChat()).toEqual([]);
  });

  it("keeps what it added in the chat as the selection moves on", async () => {
    holdS();
    await act(async () => current().onSelectClick(click()));
    holdS(false);
    act(() => current().onSelectClick(click()));
    useEditor.setState({ selection: { frame: HOME, nodeId: "t2" } });
    expect(inChat()).toEqual(["t1"]);
  });

  it("is the same key on a Mac, where ⌘-click and Ctrl-click add nothing to the chat", async () => {
    platform.mac = true;
    await act(async () => current().onSelectClick(click({ metaKey: true })));
    await act(async () => current().onSelectClick(click({ ctrlKey: true })));
    expect(inChat()).toEqual([]);
    holdS();
    await act(async () => current().onSelectClick(click()));
    expect(inChat()).toEqual(["t1"]);
  });

  it("is the same key on Windows and Linux, where Ctrl-click adds nothing to the chat", async () => {
    await act(async () => current().onSelectClick(click({ ctrlKey: true })));
    expect(inChat()).toEqual([]);
  });

  it("adds the node a plain click picks, not the innermost", async () => {
    under.chain = ["home-root", "t1", "t1-inner"];
    holdS();
    await act(async () => current().onSelectClick(click()));
    expect(inChat()).toEqual(["t1"]);
  });

  it("with no chat open starts a new chat with the element in it", async () => {
    useAgents.setState({ view: "list" });
    fakeApi.respond("threads.create", () => ({ ...chat, id: "c2" }) as never);
    holdS();
    await act(async () => current().onSelectClick(click()));
    await act(() => fakeApi.requested("threads.create"));
    expect(useAttachments.getState().byThread.c2).toMatchObject([
      { kind: "node", nodeId: "t1" },
    ]);
    expect(inChat()).toEqual([]);
  });

  it("adds nothing when the press turns into a drag, which moves as it always did", () => {
    platform.mac = true;
    holdS();
    act(() =>
      current().onPointerDown(pointerAt(20, 20) as unknown as ReactPointerEvent)
    );
    windowHears("pointermove", 200, 200);
    expect(useDrag.getState().dragged).toMatchObject({ kind: "node" });
    windowHears("pointerup", 200, 200);
    act(() => current().onSelectClick(click()));
    expect(inChat()).toEqual([]);
  });
});

describe("a double-click on a text", () => {
  const twice = (fields: Partial<Record<string, unknown>> = {}) =>
    ({ ...pointerAt(20, 20), detail: 2, ...fields }) as unknown as Parameters<
      Handlers["onDoubleClick"]
    >[0];
  const selected = () => [
    useEditor.getState().selection?.nodeId,
    ...useEditor.getState().also.map((a) => a.nodeId),
  ];

  beforeEach(() => {
    useEditor.setState({ also: [], selection: { frame: HOME, nodeId: "t2" } });
  });

  it("selects the text and edits it where it is written", () => {
    act(() => current().onDoubleClick(twice()));
    expect(selected()).toEqual(["t1"]);
    expect(edited).toEqual(["t1"]);
  });

  it("with Shift held edits nothing and leaves the selection to its two clicks", () => {
    act(() => current().onDoubleClick(twice({ shiftKey: true })));
    expect(selected()).toEqual(["t2"]);
    expect(edited).toEqual([]);
  });
});

describe("a Mac's Ctrl-click (ADR 0190)", () => {
  const menuEvent = (button: number) =>
    ({
      ...pointerAt(20, 20),
      button,
      ctrlKey: true,
      detail: 1,
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
    }) as unknown as Parameters<Handlers["onContextMenu"]>[0];

  beforeEach(() => {
    platform.mac = true;
    useEditor.setState({ selection: null });
    useContextMenu.setState({ open: false, request: null });
    under.chain = ["home-root", "t1", "t1-inner"];
  });

  it("opens the menu, as a right-click does", () => {
    act(() => current().onContextMenu(menuEvent(0)));
    expect(useContextMenu.getState().request).not.toBeNull();
    expect(useEditor.getState().selection?.nodeId).toBe("t1");
  });

  it("with the secondary button still opens the menu", () => {
    act(() => current().onContextMenu(menuEvent(2)));
    expect(useContextMenu.getState().request).not.toBeNull();
  });
});

describe("a marquee", () => {
  it("hovers nothing while it is drawn", () => {
    useEditor.setState({ hover: { frame: HOME, nodeId: "t2" } });
    under.chain = ["home-root"];
    act(() => current().onPointerDown(pointerAt(0, 0)));
    windowHears("pointermove", 40, 30);
    expect(useEditor.getState().hover).toBeNull();
    windowHears("pointerup", 40, 30);
  });
});

describe("a component edited in place", () => {
  /** A click at a point, as the frame's select layer is clicked. */
  const clickAt = (x: number, y: number) =>
    ({ ...pointerAt(x, y), detail: 1 }) as unknown as Parameters<
      Handlers["onSelectClick"]
    >[0];
  const editing = (frame: string) =>
    useIsolation.setState({
      isolated: {
        around: null,
        component: "Promo",
        drawn: "t1",
        frame,
        instance: "t1",
        variant: null,
      },
    });

  it("is kept by a click on it, and left by a click on the page dimmed around it", () => {
    editing(HOME);
    act(() => current().onSelectClick(clickAt(20, 20)));
    expect(useIsolation.getState().isolated).not.toBeNull();
    // The page around it is not hit: nothing is under the pointer there.
    under.chain = [];
    act(() => current().onSelectClick(clickAt(600, 600)));
    expect(useIsolation.getState().isolated).toBeNull();
    // The instance it was entered from is selected again.
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "t1",
    });
  });

  it("is left by a click in another frame, which selects there", () => {
    editing(TABLET);
    act(() => current().onSelectClick(clickAt(20, 20)));
    expect(useIsolation.getState().isolated).toBeNull();
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "t1",
    });
  });
});

describe("what a slot of a component edited in place holds (ADR 0123)", () => {
  const click = (fields: Partial<Record<string, unknown>> = {}) =>
    ({ ...pointerAt(20, 20), detail: 1, ...fields }) as unknown as Parameters<
      Handlers["onSelectClick"]
    >[0];
  const instanceIn = (tree: DesignNode, id: string) =>
    (tree.type !== "text" && "children" in tree
      ? (tree.children ?? []).find((n) => n.id === id)
      : undefined) as InstanceNode;
  const promo: DesignNode = {
    children: [{ children: [], id: "d-extra", type: "column" }],
    id: "d-root",
    type: "column",
  } as DesignNode;
  const shell: DesignNode = {
    children: [
      { component: "Switcher", from: "#app", id: "switch", type: "instance" },
      { id: "label", role: "paragraph", text: "Menu", type: "text" },
    ],
    id: "root",
    type: "row",
  } as DesignNode;
  const page: DesignNode = {
    children: [
      {
        children: [
          {
            children: [
              { id: "t2-inner", role: "paragraph", text: "Hi", type: "text" },
            ],
            id: "t2",
            type: "column",
          },
        ],
        component: "Promo",
        from: "#app",
        id: "promo",
        type: "instance",
      },
      { component: "Shell", from: "#app", id: "shell", type: "instance" },
    ],
    id: "home-root",
    type: "page",
  } as DesignNode;
  const app = (name: string, tree: DesignNode) => ({
    name,
    origin: "app" as const,
    properties: [],
    slots: [],
    tree,
    version: 1,
  });

  beforeEach(() => {
    useComponents.setState({
      components: [
        app("Promo", promo),
        app("Shell", shell),
        app("Switcher", {
          children: [{ children: [], id: "s-slot", type: "column" }],
          id: "s-root",
          type: "column",
        } as DesignNode),
      ],
    });
    useDocuments.setState({ docs: { [HOME]: { ...homeDoc, root: page } } });
  });

  afterEach(() => {
    leaveTo(0);
  });

  it("is reached past the slot's node, the component left and the page's node selected", () => {
    isolate(HOME, instanceIn(page, "promo"));
    under.chain = ["d-root", "d-extra"];
    under.held = ["t2", "t2-inner"];
    // The slot's node first: the click stays in the component.
    act(() => current().onSelectClick(click()));
    expect(useIsolation.getState().isolated).not.toBeNull();
    expect(useEditor.getState().selection?.nodeId).toBe("d-extra");
    // Past it, the page's node the slot holds.
    act(() => current().onSelectClick(click()));
    expect(useIsolation.getState().isolated).toBeNull();
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "t2",
    });
  });

  it("is reached at once, its innermost node, with a deep click", () => {
    isolate(HOME, instanceIn(page, "promo"));
    under.chain = ["d-root", "d-extra"];
    under.held = ["t2", "t2-inner"];
    act(() => current().onSelectClick(click({ altKey: true })));
    expect(useIsolation.getState().isolated).toBeNull();
    expect(useEditor.getState().selection?.nodeId).toBe("t2-inner");
  });

  it("is selected at the level around that holds it, by its own id there", () => {
    isolate(HOME, instanceIn(page, "shell"));
    const outer = useIsolation.getState().isolated;
    isolate(HOME, instanceIn(shell, "switch"));
    expect(useIsolation.getState().isolated?.drawn).toBe("shell/switch");
    useEditor.setState({ selection: { frame: HOME, nodeId: "s-slot" } });
    under.chain = ["s-root", "s-slot"];
    under.held = ["shell/label"];
    act(() => current().onSelectClick(click()));
    expect(useIsolation.getState().isolated).toBe(outer);
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "label",
    });
  });
});

describe("an instance's layers on a page (ADR 0114)", () => {
  const click = (x: number, fields: Partial<Record<string, unknown>> = {}) =>
    ({ ...pointerAt(x, 20), detail: 1, ...fields }) as unknown as Parameters<
      Handlers["onSelectClick"]
    >[0];
  const selected = () => useEditor.getState().selection?.nodeId;

  beforeEach(() => {
    useComponents.setState({
      components: [
        {
          name: "NavItem",
          origin: "app",
          properties: [],
          slots: [],
          tree: {
            children: [
              { id: "text", role: "paragraph", text: "Home", type: "text" },
            ],
            id: "item",
            type: "row",
          },
          version: 1,
        },
        {
          name: "Shell",
          origin: "app",
          properties: [],
          slots: [],
          tree: {
            children: [
              {
                children: [
                  {
                    component: "NavItem",
                    from: "#app",
                    id: "nav",
                    type: "instance",
                  },
                ],
                id: "side",
                type: "column",
              },
            ],
            id: "root",
            type: "row",
          },
          version: 1,
        },
      ],
    });
    useDocuments.setState({
      docs: {
        [HOME]: {
          ...homeDoc,
          root: {
            children: [
              {
                component: "Shell",
                from: "#app",
                id: "shell",
                type: "instance",
              },
            ],
            id: "home-root",
            type: "page",
          },
        },
      },
    });
    useEditor.setState({ selection: null });
    under.chain = [
      "home-root",
      "shell",
      "shell/side",
      "shell/nav",
      "shell/nav/text",
    ];
  });

  it("are stepped into a click at a time, nested instances' too", () => {
    const steps: (string | undefined)[] = [];
    for (let i = 0; i < 4; i += 1) {
      act(() => current().onSelectClick(click(20)));
      steps.push(selected());
    }
    expect(steps).toEqual([
      "shell",
      "shell/side",
      "shell/nav",
      "shell/nav/text",
    ]);
  });

  it("are reached at once with Alt everywhere, ⌘ on a Mac and Ctrl elsewhere (ADR 0190)", () => {
    act(() => current().onSelectClick(click(20, { altKey: true })));
    expect(selected()).toBe("shell/nav/text");
    useEditor.setState({ selection: null });
    act(() => current().onSelectClick(click(20, { ctrlKey: true })));
    expect(selected()).toBe("shell/nav/text");
    useEditor.setState({ selection: null });
    platform.mac = true;
    act(() => current().onSelectClick(click(20, { metaKey: true })));
    expect(selected()).toBe("shell/nav/text");
  });

  it("are listed by a right-click by their names, nested instances' too, down to the instance (ADR 0143)", () => {
    rightClick();
    expect(rowLabels()).toEqual(["Home", "NavItem", "Column", "Shell", "home"]);
  });

  it("are selected by their row in a right-click's Select layer (ADR 0143)", () => {
    rightClick();
    pickRow("NavItem");
    expect(selected()).toBe("shell/nav");
  });

  it("are never moved on the page, and a double-click opens no main component", () => {
    useEditor.setState({ selection: { frame: HOME, nodeId: "shell/side" } });
    under.chain = ["home-root", "shell", "shell/side"];
    act(() => current().onPointerDown(pointerAt(20, 20)));
    windowHears("pointermove", 400, 400);
    expect(useDrag.getState().dragged).toBeNull();
    windowHears("pointerup", 400, 400);
    under.chain = ["home-root", "shell"];
    act(() => current().onDoubleClick(click(20)));
    expect(useIsolation.getState().isolated).toBeNull();
  });
});

describe("the comment tool", () => {
  it("on a view of a page, starts the page's comment on what was clicked, in that view", () => {
    useComments.setState({ comments: [], draft: null, visible: true });
    act(() =>
      mounted.render(
        <Probe
          frameId={TABLET}
          report={(h) => {
            handlers = h;
          }}
        />
      )
    );
    current().onPlaceComment(pointerAt(30.4, 40.6));
    expect(useComments.getState().draft).toEqual({
      element: "Hi",
      frame: TABLET,
      nodeId: "t1",
      pageId: HOME,
      x: 30,
      y: 41,
    });
  });

  it("on a node beside the pages, starts the canvas's comment on that node, which it moves with", () => {
    const card = {
      children: [{ id: "c1", role: "paragraph", text: "Card", type: "text" }],
      id: "card",
      type: "column",
    } as DesignNode;
    const canvasRoot = { children: [card], id: "canvas-root", type: "page" };
    useDocuments.setState({
      docs: {
        [HOME]: homeDoc,
        [canvasDocOf("main")]: {
          doc: canvasDocOf("main"),
          hash: "canvas@0",
          root: canvasRoot as DesignNode,
        },
      },
    });
    useComments.setState({ comments: [], draft: null, visible: true });
    act(() =>
      mounted.render(
        <Probe
          frameId={nodeFrameOf("card")}
          report={(h) => {
            handlers = h;
          }}
        />
      )
    );
    // On an element inside it, still the node's: one of its children may go, the node stays.
    under.chain = ["card", "c1"];
    current().onPlaceComment(pointerAt(12, 8));
    expect(useComments.getState().draft).toEqual({
      element: "Column",
      frame: nodeFrameOf("card"),
      nodeId: "card",
      pageId: null,
      x: 12,
      y: 8,
    });
  });
});

describe("⌥ held over a page (ADR 0131)", () => {
  /** The text `t1` drawn inside a card, which a plain hover stops at. */
  const inACard = () => {
    under.chain = ["home-root", "card", "t1"];
    useEditor.setState({ selection: { frame: HOME, nodeId: "t2" } });
  };
  const hovered = () => useEditor.getState().hover?.nodeId;
  /** ⌥ pressed or let go on the window, with Ctrl or ⌘ held or not. */
  const alt = (
    type: "keydown" | "keyup",
    others: { ctrlKey?: boolean; metaKey?: boolean } = {}
  ) =>
    act(() => {
      window.dispatchEvent(new KeyboardEvent(type, { key: "Alt", ...others }));
    });

  it("hovers the innermost node under a pointer at rest the moment it is pressed", () => {
    inACard();
    act(() => current().onPointerMove(pointerAt(20, 20)));
    expect(hovered()).toBe("card");
    alt("keydown");
    expect(hovered()).toBe("t1");
  });

  it("hovers again what a click would select once it is let go", () => {
    inACard();
    act(() => current().onPointerMove(pointerAt(20, 20)));
    alt("keydown");
    alt("keyup");
    expect(hovered()).toBe("card");
  });

  it("keeps hovering the innermost node when it is let go with ⌘ still held on a Mac (ADR 0190)", () => {
    platform.mac = true;
    inACard();
    act(() => current().onPointerMove(pointerAt(20, 20)));
    alt("keydown");
    alt("keyup", { metaKey: true });
    // A click with ⌘ held on a Mac still goes to the innermost node.
    expect(hovered()).toBe("t1");
  });

  it("hovers what a click picks again when it is let go with Ctrl held on a Mac, its menu key (ADR 0190)", () => {
    platform.mac = true;
    inACard();
    act(() => current().onPointerMove(pointerAt(20, 20)));
    alt("keydown");
    alt("keyup", { ctrlKey: true });
    expect(hovered()).toBe("card");
  });

  it("hovers the innermost node once a press it was pressed during ends", () => {
    inACard();
    act(() => current().onPointerMove(pointerAt(20, 20)));
    act(() => current().onPointerDown(pointerAt(20, 20)));
    alt("keydown");
    // The press keeps what it is about while it lasts.
    expect(hovered()).toBe("card");
    windowHears("pointerup", 20, 20);
    expect(hovered()).toBe("t1");
  });

  it("hovers what is under the pointer where a press let it go", () => {
    inACard();
    // The page is empty left of 100, the text in its card from there on.
    under.at = (x) => (x < 100 ? ["home-root"] : under.chain);
    act(() => current().onPointerDown(pointerAt(20, 20)));
    // The press travels, the layer holding the pointer hearing it as the window does.
    windowHears("pointermove", 300, 300);
    act(() => current().onPointerMove(pointerAt(300, 300)));
    windowHears("pointerup", 300, 300);
    alt("keydown");
    expect(hovered()).toBe("t1");
  });

  it("still selects the innermost node with a click", () => {
    inACard();
    act(() =>
      current().onSelectClick({
        ...pointerAt(20, 20),
        altKey: true,
        detail: 1,
      } as unknown as Parameters<Handlers["onSelectClick"]>[0])
    );
    expect(useEditor.getState().selection?.nodeId).toBe("t1");
  });
});

describe("Select layer, the layers under a right-click (ADR 0143)", () => {
  const title = {
    id: "title",
    level: 3,
    role: "heading",
    text: "Plans",
    type: "text",
  } as DesignNode;
  const card = {
    children: [title],
    id: "card",
    name: "Card",
    type: "column",
  } as DesignNode;
  const other = { children: [], id: "other", type: "column" } as DesignNode;
  /** Drawn over the list, beside it in the page: not one of the layers the list is in. */
  const overlay = { children: [], id: "overlay", type: "group" } as DesignNode;
  const list = {
    children: [card, other],
    id: "list",
    type: "row",
  } as DesignNode;

  /** The page, its card or its title changed. */
  const withPage = (changes: Partial<Record<string, Partial<DesignNode>>>) => {
    const at = (node: DesignNode): DesignNode =>
      ({
        ...node,
        ...changes[node.id],
        ...("children" in node && {
          children: node.children.map(at),
        }),
      }) as DesignNode;
    useDocuments.setState({
      docs: {
        [HOME]: {
          ...homeDoc,
          root: at({
            children: [list, overlay],
            id: "home-root",
            type: "page",
          } as DesignNode),
        },
      },
    });
  };

  /** Every node selected now, the one the inspector shows first. */
  const allSelected = () => {
    const { also, selection } = useEditor.getState();
    return selection ? [selection, ...also] : [];
  };
  const ticked = () =>
    layerRows().flatMap((e) =>
      e.kind === "item" && e.checked ? [e.label] : []
    );

  /** The probe drawn in another frame: a view of the page, or a node beside the pages. */
  const renderIn = (frameId: string) =>
    act(() =>
      mounted.render(
        <Probe
          frameId={frameId}
          report={(h) => {
            handlers = h;
          }}
        />
      )
    );

  /** The card placed beside the pages, and the probe in its frame. */
  const besideThePages = () => {
    useDocuments.setState({
      docs: {
        [HOME]: homeDoc,
        [canvasDocOf("main")]: {
          doc: canvasDocOf("main"),
          hash: "canvas@0",
          root: {
            children: [card],
            id: "canvas-root",
            type: "page",
          } as DesignNode,
        },
      },
    });
    renderIn(nodeFrameOf("card"));
  };

  beforeEach(() => {
    withPage({});
    useEditor.setState({ also: [], selection: null });
    under.chain = ["home-root", "list", "card", "title"];
  });

  it("lists every layer the element under the pointer is in, the deepest first and the page last, and no sibling drawn over them", () => {
    rightClick();
    expect(rowLabels()).toEqual(["Plans", "Card", "Row", "home"]);
  });

  it("names each layer as Layers does: its name, else what it is and what it says", () => {
    withPage({ card: { name: undefined }, title: { text: "" } });
    rightClick();
    expect(rowLabels()).toEqual(["Heading 3", "Column", "Row", "home"]);
  });

  it("ticks the layers selected", () => {
    select({ frame: HOME, nodeId: "list" });
    rightClick();
    expect(ticked()).toEqual(["Row"]);
  });

  it("selects the layer picked alone, as a click on it would", () => {
    rightClick();
    pickRow("Plans");
    expect(allSelected()).toEqual([{ frame: HOME, nodeId: "title" }]);
  });

  it("selects the page by its row", () => {
    rightClick();
    pickRow("home");
    expect(allSelected()).toEqual([{ frame: HOME, nodeId: "home-root" }]);
  });

  it("lists the layers of a node beside the pages down to that node", () => {
    besideThePages();
    under.chain = ["card", "title"];
    rightClick();
    expect(rowLabels()).toEqual(["Plans", "Card"]);
  });

  it("selects a node beside the pages by its row, in its frame", () => {
    besideThePages();
    under.chain = ["card", "title"];
    rightClick();
    pickRow("Card");
    expect(allSelected()).toEqual([
      { frame: nodeFrameOf("card"), nodeId: "card" },
    ]);
  });

  it("leaves out a locked layer and what it holds, as a click passes them by", () => {
    withPage({ card: { locked: true } });
    rightClick();
    expect(rowLabels()).toEqual(["Row", "home"]);
  });

  it("leaves out a hidden layer", () => {
    withPage({ title: { hidden: true } });
    rightClick();
    expect(rowLabels()).toEqual(["Card", "Row", "home"]);
  });

  it("lists a layer hidden at the base and shown at the breakpoint of the view right-clicked in (ADR 0036)", () => {
    withPage({ title: { at: { md: { hidden: false } }, hidden: true } });
    // A view at 800 px: `md`, of the default breakpoints.
    useEditor.setState((s) => ({
      frames: {
        ...s.frames,
        [TABLET]: { height: 900, preset: "custom", width: 800, x: 0, y: 0 },
      },
    }));
    renderIn(TABLET);
    rightClick();
    expect(rowLabels()).toEqual(["Plans", "Card", "Row", "home"]);
  });

  /** The card and its neighbour selected, the card first. */
  const cardAndOther = () =>
    selectMany([
      { frame: HOME, nodeId: "card" },
      { frame: HOME, nodeId: "other" },
    ]);

  it("keeps a selection of several right-clicked in", () => {
    cardAndOther();
    rightClick();
    expect(allSelected()).toHaveLength(2);
  });

  it("ticks the layers of a selection of several that are under the pointer", () => {
    cardAndOther();
    rightClick();
    expect(ticked()).toEqual(["Card"]);
  });

  it("narrows a selection of several to the layer picked", () => {
    cardAndOther();
    rightClick();
    pickRow("Plans");
    expect(allSelected()).toEqual([{ frame: HOME, nodeId: "title" }]);
  });

  it("in a view of the page, lists the layers as it draws them and selects in that view (ADR 0036)", () => {
    renderIn(TABLET);
    rightClick();
    expect(rowLabels()).toEqual(["Plans", "Card", "Row", "home"]);
    pickRow("Card");
    expect(allSelected()).toEqual([{ frame: TABLET, nodeId: "card" }]);
  });

  it("is not offered for a single layer", () => {
    besideThePages();
    // The node's own ground, nothing inside it under the pointer.
    under.chain = ["card"];
    rightClick();
    expect(useContextMenu.getState().request?.target).toMatchObject({
      nodeId: "card",
    });
    expect(layerRows()).toEqual([]);
  });

  it("is not in the menu the menu key or ⇧F10 opens", () => {
    select({ frame: HOME, nodeId: "card" });
    useContextMenu.setState({ open: false, request: null });
    act(() => {
      openSelectionMenuByKey();
    });
    expect(useContextMenu.getState().request?.target).toMatchObject({
      nodeId: "card",
    });
    expect(layerRows()).toEqual([]);
  });

  it("is not in a node's menu opened without a point, as a Layers row's and a frame header's are", () => {
    expect(layerRows({ frame: HOME, kind: "node", nodeId: "card" })).toEqual(
      []
    );
  });

  it("is not in the command palette", () => {
    useEditor.setState({ workspace: "design" });
    select({ frame: HOME, nodeId: "card" });
    expect(
      paletteCommands().filter((c) => c.title.startsWith("Select layer"))
    ).toEqual([]);
  });
});

describe("a drag that starts on what is selected", () => {
  const ABOUT = "about.page.json";
  const aboutDoc: DocumentState = {
    doc: ABOUT,
    hash: `${ABOUT}@0`,
    root: { children: [], id: "about-root", type: "page" } as DesignNode,
  };
  const at = (x: number) => ({
    height: 900,
    preset: "desktop" as const,
    width: 1440,
    x,
    y: 0,
  });
  /** The frames saved, one entry a save. */
  const saved = () =>
    fakeApi.calls
      .filter((c) => c.method === "canvas.set")
      .map(
        (c) => (c.input as { frames: Record<string, { x: number }> }).frames
      );

  const grid = useCanvasGrid.getState().visible;

  beforeEach(() => {
    fakeApi.respond("canvas.set", () => undefined);
    useCanvasGrid.setState({ visible: false });
    useProject.setState({
      pages: [
        ...useProject.getState().pages,
        {
          canvas: "main",
          file: `designs/${ABOUT}`,
          id: ABOUT,
          name: "about",
          path: ABOUT,
        },
      ],
    });
    useDocuments.setState({ docs: { [ABOUT]: aboutDoc, [HOME]: homeDoc } });
    useEditor.setState({ frames: { [ABOUT]: at(2000), [HOME]: at(0) } });
  });

  afterEach(async () => {
    useCanvasPicks.setState({ ids: [] });
    useCanvasGrid.setState({ visible: grid });
    useEditor.setState({ also: [] });
    await layoutSaved();
  });

  it("moves every frame picked, pressed inside one of them, saved as one step", async () => {
    useEditor.setState({ selection: null });
    useCanvasPicks.setState({ ids: [HOME, ABOUT] });
    act(() => current().onPointerDown(pointerAt(20, 20)));
    windowHears("pointermove", 40, 30);
    windowHears("pointermove", 70, 50);
    windowHears("pointerup", 70, 50);
    expect(useEditor.getState().frames).toMatchObject({
      [ABOUT]: { x: 2050, y: 30 },
      [HOME]: { x: 50, y: 30 },
    });
    await layoutSaved();
    expect(saved()).toEqual([
      {
        [ABOUT]: { ...at(2050), y: 30 },
        [HOME]: { ...at(50), y: 30 },
      },
    ]);
    // Still picked, and nothing drawn in the page.
    expect(useCanvasPicks.getState().ids).toEqual([HOME, ABOUT]);
    expect(current().marquee).toBeNull();
    expect(useDrag.getState().dragged).toBeNull();
  });

  it("moves the page selected, pressed anywhere inside it", async () => {
    useEditor.setState({ selection: { frame: HOME, nodeId: "home-root" } });
    act(() => current().onPointerDown(pointerAt(20, 20)));
    windowHears("pointermove", 70, 50);
    windowHears("pointerup", 70, 50);
    await layoutSaved();
    expect(saved()).toEqual([{ [HOME]: { ...at(50), y: 30 } }]);
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "home-root",
    });
  });

  it("puts every frame picked back where it was, the move put back mid-way, and saves nothing", async () => {
    useEditor.setState({ selection: null });
    useCanvasPicks.setState({ ids: [HOME, ABOUT] });
    act(() => current().onPointerDown(pointerAt(20, 20)));
    windowHears("pointermove", 70, 50);
    expect(useEditor.getState().frames[ABOUT]).toMatchObject({ x: 2050 });
    act(() => {
      putBackGesture();
    });
    expect(useEditor.getState().frames).toMatchObject({
      [ABOUT]: { x: 2000, y: 0 },
      [HOME]: { x: 0, y: 0 },
    });
    windowHears("pointerup", 70, 50);
    await layoutSaved();
    expect(saved()).toEqual([]);
  });

  it("steps into the page selected with a press that does not travel", () => {
    useEditor.setState({ selection: { frame: HOME, nodeId: "home-root" } });
    act(() => current().onPointerDown(pointerAt(20, 20)));
    windowHears("pointermove", 21, 21);
    windowHears("pointerup", 21, 21);
    act(() =>
      current().onSelectClick({
        ...pointerAt(21, 21),
        detail: 1,
      } as unknown as Parameters<Handlers["onSelectClick"]>[0])
    );
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "t1",
    });
    expect(useEditor.getState().frames[HOME]).toMatchObject({ x: 0, y: 0 });
  });

  it("draws a marquee in a page that is not selected, another frame selected", async () => {
    useEditor.setState({ selection: { frame: ABOUT, nodeId: "about-root" } });
    under.chain = ["home-root"];
    act(() => current().onPointerDown(pointerAt(20, 20)));
    windowHears("pointermove", 70, 50);
    // Drawn at the next frame of the screen.
    await act(() => new Promise((done) => requestAnimationFrame(done)));
    expect(current().marquee).toEqual({ height: 30, width: 50, x: 20, y: 20 });
    expect(useEditor.getState().frames).toMatchObject({
      [ABOUT]: { x: 2000 },
      [HOME]: { x: 0 },
    });
    windowHears("pointerup", 70, 50);
  });

  it("drops every node selected in the page together where it is let go in the page, in their order", async () => {
    useEditor.setState({
      also: [{ frame: HOME, nodeId: "t1" }],
      selection: { frame: HOME, nodeId: "t2" },
    });
    under.chain = ["home-root", "t2"];
    act(() => current().onPointerDown(pointerAt(20, 45)));
    windowHears("pointermove", 300, 300);
    windowHears("pointerup", 300, 300);
    await fakeApi.requested("documents.apply");
    const applied = fakeApi.calls.filter((c) => c.method === "documents.apply");
    expect(applied).toHaveLength(1);
    const [{ input }] = applied as [{ input: ApplyInput }];
    const { edits, label } = input;
    expect(label).toBe("Move");
    // Let go past the page's last node: each lands at its end, in their order.
    const [edit] = edits;
    const after = applyOps(root, edit?.ops ?? [], { next: () => "n" }).root;
    expect(edit?.doc).toBe(HOME);
    expect(
      after.type === "page" ? after.children?.map((n) => n.id) : []
    ).toEqual(["t1", "t2"]);
    expect(edit?.ops.map((op) => op.op)).toEqual(["move", "move"]);
  });

  it("moves every node selected in the page with the one pressed, in their order, as one edit", async () => {
    useEditor.setState({ also: [{ frame: HOME, nodeId: "t2" }] });
    under.chain = ["home-root", "t2"];
    // Pressed on `t2`, 10 px in and 5 down: `t1` is 30 px above it.
    act(() => current().onPointerDown(pointerAt(20, 45)));
    windowHears("pointermove", 2000, 2000);
    expect(useDrag.getState().dragged).toMatchObject({
      kind: "node",
      node: { id: "t2" },
    });
    windowHears("pointerup", 2000, 2000);
    await fakeApi.requested("documents.apply");
    const CANVAS = canvasDocOf("main");
    const point = (x: number, y: number) => ({ x, y });
    expect(
      fakeApi.calls.filter((c) => c.method === "documents.apply")
    ).toMatchObject([
      {
        input: {
          edits: [
            {
              doc: HOME,
              ops: [
                { id: "t1", op: "remove" },
                { id: "t2", op: "remove" },
              ],
            },
            {
              doc: CANVAS,
              ops: [
                { node: { id: "t1", ...point(1990, 1965) }, op: "insert" },
                { node: { id: "t2", ...point(1990, 1995) }, op: "insert" },
              ],
            },
          ],
          label: "Move onto the canvas",
        },
      },
    ]);
  });
});
