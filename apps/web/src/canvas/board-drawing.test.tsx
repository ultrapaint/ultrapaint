// @vitest-environment happy-dom

import type { SystemComponentFile } from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import { createPreview } from "@ultrapaint/preview-core/frame";
import type {
  FrameRuntime,
  Preview,
  RenderRequest,
} from "@ultrapaint/preview-core/preview";
import { renderToCanvas } from "@ultrapaint/renderer-react/render";
import {
  catalogueOf,
  SYSTEM_COMPONENTS,
} from "@ultrapaint/system-components/catalogue";
import { defaultLookOf } from "@ultrapaint/system-components/defaults";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OVERVIEW } from "../boards/library-boards.ts";
import {
  type BoardPlace,
  openBoard,
  pickOf,
  useBoard,
} from "../state/board.ts";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { followLook } from "../state/look.ts";
import { BoardCanvas } from "./board-canvas.tsx";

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

/** A preview whose frames keep what they are told to draw, by frame. */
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

const ds = {
  colors: [
    {
      name: "primary",
      tokens: [{ name: "color-primary-600", value: "#2563eb" }],
    },
  ],
  radius: [],
  shadows: [],
  spacing: { base: "0.25rem" },
  themes: ["light", "dark"],
  typography: {
    fonts: [],
    sizes: [{ name: "text-sm", value: "0.875rem" }],
    styles: [],
    weights: [],
  },
  version: 1,
} as unknown as DesignSystem;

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

const setPreview = (preview: Preview | null) => act(() => current.set(preview));

/** The ids of a drawn tree's nodes, depth first. */
const idsOf = (request: RenderRequest | undefined): string[] => {
  const ids: string[] = [];
  const walk = (node: { children?: readonly unknown[]; id: string }) => {
    ids.push(node.id);
    for (const child of node.children ?? []) {
      walk(child as { children?: readonly unknown[]; id: string });
    }
  };
  if (request?.root) {
    walk(request.root as { id: string });
  }
  return ids;
};

const BUTTON: BoardPlace = { item: "Button", view: "library" };

beforeEach(() => {
  useDesignSystem.setState({ designSystem: ds });
  useComponents.setState({ catalogue: catalogueOf([]), components: [] });
});

afterEach(() => {
  const r = root;
  root = null;
  act(() => r?.unmount());
  setPreview(null);
});

describe("a board's drawing", () => {
  it("draws a system component's boards, each once, its matrix's cells named for their place", () => {
    const { preview, renders } = fakePreview();
    setPreview(preview);
    show(<BoardCanvas open={BUTTON} />);
    expect(renders.map((r) => r.frame)).toEqual([
      "board:library/Button/matrix",
      "board:library/Button/axis-size",
    ]);
    const matrix = renders[0]?.request;
    expect(idsOf(matrix)).toContain("cell:variant=outline:hover");
    // The grid the matrix is laid out in is the board's own stylesheet.
    expect(matrix?.css).toContain("display: grid");

    // Drawn again with the same boards: nothing changed, nothing is drawn.
    show(<BoardCanvas open={BUTTON} />);
    expect(renders).toHaveLength(2);
  });

  it("draws its boards again when the component's file changes", () => {
    const { preview, renders } = fakePreview();
    setPreview(preview);
    show(<BoardCanvas open={BUTTON} />);
    const before = renders.length;
    const saved = defaultLookOf("Button") as SystemComponentFile;
    const button: SystemComponentFile = {
      ...saved,
      variants: {
        ...saved.variants,
        variant: {
          ...saved.variants.variant,
          brand: { root: { fill: "#f00" } },
        },
      },
    };
    act(() => useComponents.setState({ components: [button] }));
    const drawn = renders.slice(before);
    expect(drawn.map((r) => r.frame)).toEqual([
      "board:library/Button/matrix",
      "board:library/Button/axis-size",
    ]);
    // A member the file adds is a row of the matrix.
    expect(idsOf(drawn[0]?.request)).toContain("cell:variant=brand:base");
  });

  it("draws Color a board a theme, each in its own", () => {
    const { preview, renders } = fakePreview();
    setPreview(preview);
    show(<BoardCanvas open={{ item: "color", view: "system" }} />);
    expect(renders.map((r) => r.request.defaults?.theme)).toEqual([
      "light",
      "dark",
    ]);
    expect(idsOf(renders[0]?.request)).toContain("token:color-primary-600");
  });
});

describe("the board of a component that opens", () => {
  const DIALOG: BoardPlace = { item: "Dialog", view: "library" };

  const frames = () =>
    [...document.querySelectorAll("*")].flatMap((e) =>
      e.shadowRoot ? [e.shadowRoot] : []
    );

  // A frame draws in a root of its own, when it is ready to: the test waits for what it draws.
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  /** What had the focus before the board opened. */
  let before: HTMLInputElement;
  let stopLook: (() => void) | undefined;
  beforeEach(() => {
    environment.IS_REACT_ACT_ENVIRONMENT = false;
    before = document.createElement("input");
    document.body.append(before);
    before.focus();
  });
  afterEach(async () => {
    stopLook?.();
    const drawn = frames();
    root?.unmount();
    root = null;
    // The frames' own roots go after it.
    await vi.waitUntil(() =>
      drawn.every((frame) => !frame.querySelector("[data-ed-node]"))
    );
    before.remove();
    useBoard.setState({ open: null });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    environment.IS_REACT_ACT_ENVIRONMENT = true;
  });

  /** Opens a board in real frames, once each has drawn what it was told to. */
  const drawnFrames = async (open: BoardPlace) => {
    if (open.item === "Tooltip" || open.item === OVERVIEW) {
      // Strict, ui-sdk throws at a trigger without a name. A tooltip's is only the box around what
      // the design puts in it, which has its own.
      vi.stubGlobal("__UI_SDK_STRICT__", false);
      vi.spyOn(console, "warn").mockReturnValue();
    }
    const container = document.createElement("div");
    document.body.append(container);
    openBoard(open);
    const preview = createPreview(renderToCanvas, {
      assets: "/api/asset",
      remoteFiles: "/api/remote",
      theme: "light",
    });
    stopLook = followLook(preview);
    current.set(preview);
    root = createRoot(container);
    root.render(<BoardCanvas open={open} />);
    return await vi.waitUntil(() => {
      const drawn = frames();
      return (
        drawn.length > 0 &&
        drawn.every((frame) => frame.querySelector("[data-ed-node]")) &&
        drawn
      );
    });
  };

  const cellOf = (dialog: Element) =>
    dialog.closest('[data-ed-node^="cell:"]')?.getAttribute("data-ed-node");

  /** Clicks a board on what it drew: happy-dom lays nothing out, so the frame is told what is there. */
  const clickOn = (element: Element) => {
    const frame = element.getRootNode() as ShadowRoot;
    frame.elementsFromPoint = () => [element];
    frame.host
      .closest("[data-board-frame]")
      ?.querySelector<HTMLElement>('button[aria-label^="Pick in"]')
      ?.click();
  };

  /** The rules of a frame's looks that say a value, once there is one. */
  const rulesWith = (frame: ShadowRoot, value: string) =>
    vi.waitUntil(() => {
      const rules = frame.adoptedStyleSheets.flatMap((sheet) =>
        [...sheet.cssRules].filter((r) => r.cssText.includes(value))
      ) as CSSStyleRule[];
      return rules.length > 0 && rules;
    });

  const dialogsIn = (drawn: readonly ShadowRoot[]) =>
    drawn.flatMap((r) => [...r.querySelectorAll('[data-slot="dialog"]')]);

  /** The Dialog's board, and the small one drawn hovered. */
  const dialogBoard = async () => {
    const dialogs = dialogsIn(await drawnFrames(DIALOG));
    const small = dialogs.find(
      (d) => cellOf(d) === "cell:size=sm:hover"
    ) as Element;
    return { dialogs, frame: small.getRootNode() as ShadowRoot, small };
  };

  it("keeps each in its cell, and leaves the focus where it was", async () => {
    const { dialogs } = await dialogBoard();
    const cells = dialogs.map(cellOf);
    expect(cells).toContain("cell:size=sm:base");
    expect(cells).not.toContain(undefined);
    expect(new Set(cells).size).toBe(cells.length);
    expect(document.activeElement).toBe(before);
  });

  it("picks the place of the look a click is on", async () => {
    const { small } = await dialogBoard();
    clickOn(small.querySelector('[data-slot="dialog-title"]') as Element);
    expect(pickOf(useBoard.getState())).toEqual({
      frame: "board:library/Dialog/matrix",
      nodeId: "cell:size=sm:hover",
    });
    expect(document.activeElement).toBe(before);
  });

  it("leaves Escape and a press outside to the editor, and closes nothing for them", async () => {
    const { dialogs } = await dialogBoard();
    const heard: string[] = [];
    const hear = (e: Event) => {
      heard.push(`${e.type} ${e.defaultPrevented}`);
    };
    window.addEventListener("keydown", hear);
    window.addEventListener("pointerdown", hear);
    before.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Escape",
      })
    );
    before.dispatchEvent(
      new Event("pointerdown", { bubbles: true, cancelable: true })
    );
    window.removeEventListener("keydown", hear);
    window.removeEventListener("pointerdown", hear);
    expect(heard).toEqual(["keydown false", "pointerdown false"]);
    // Drawn again since, by an edit of its look, each is still there.
    useComponents.setState({
      components: [defaultLookOf("Dialog") as SystemComponentFile],
    });
    await vi.waitUntil(() => dialogsIn(frames()).length > 0);
    expect(dialogsIn(frames())).toEqual(dialogs);
  });

  it("follows a popup's fill as its look is changed, with what is open left mounted", async () => {
    const { frame, small } = await dialogBoard();
    const look = defaultLookOf("Dialog") as SystemComponentFile;
    const base = { ...look.base, dialog: { fill: "rgb(1, 2, 3)" } };
    useComponents.setState({ components: [{ ...look, base }] });
    await rulesWith(frame, "rgb(1, 2, 3)");
    expect(small.isConnected).toBe(true);
  });

  /** What a component puts over the page or beside its trigger. */
  const OPENED =
    '[data-system-portal], [data-system-toasts], [data-slot="drawer-viewport"]';
  /** Whether an element has something to see in it: words, a picture or a field. */
  const shows = (element: Element | null | undefined) =>
    Boolean(
      element?.textContent?.trim() || element?.querySelector("svg, img, input")
    );
  // By its `open` prop alone: whatever else its entry says, it is seen open somewhere.
  const opening = SYSTEM_COMPONENTS.filter(
    (c) => c.props.some((p) => p.name === "open") && !c.opensInPlace
  ).map((c) => c.name);

  it.each(opening)("shows what %s opens, drawn in its cell", async (name) => {
    const drawn = await drawnFrames({ item: name, view: "library" });
    const opened = drawn.flatMap((r) => [...r.querySelectorAll(OPENED)]);
    expect(opened.some(shows)).toBe(true);
    expect(opened.filter((o) => !o.closest('[data-ed-node^="cell:"]'))).toEqual(
      []
    );
  });

  /** The states a control is in itself, its list or its month closed. */
  const OWN_STATES = ["disabled", "focus", "hover", "invalid"];
  const controls = SYSTEM_COMPONENTS.filter(
    (c) => opening.includes(c.name) && c.states.includes("focus")
  ).map((c) => c.name);
  /** The parts the look draws otherwise in a state, whatever the member. */
  const partsIn = (look: SystemComponentFile, state: string) => [
    ...new Set(
      [
        look.states,
        ...Object.values(look.variantStates ?? {}).flatMap((members) =>
          Object.values(members)
        ),
      ].flatMap((states) =>
        Object.keys(states[state as keyof typeof states] ?? {})
      )
    ),
  ];

  // Whatever the entry says: a component added later is held to it here.
  it.each(controls)(
    "draws %s open in the states of parts it has only open, and closed in the others",
    async (name) => {
      const look = defaultLookOf(name) as SystemComponentFile;
      const drawn = await drawnFrames({ item: name, view: "library" });
      const cells = drawn.flatMap((r) => [
        ...r.querySelectorAll('[data-ed-node^="cell:"]'),
      ]);
      const has = (cell: Element | undefined, part: string) =>
        part === "root" ||
        Boolean(cell?.querySelector(`[data-slot="${part}"]`));
      const base = cells.find((c) =>
        c.getAttribute("data-ed-node")?.endsWith(":base")
      );
      expect(base?.querySelector(OPENED)).toBeNull();
      for (const cell of cells) {
        const state = cell.getAttribute("data-ed-node")?.split(":").at(-1);
        if (!state || state === "base") {
          continue;
        }
        const parts = partsIn(look, state);
        const seenClosed =
          OWN_STATES.includes(state) || parts.some((p) => has(base, p));
        expect([state, cell.querySelector(OPENED) !== null]).toEqual([
          state,
          state === "open" || !seenClosed,
        ]);
        if (!(seenClosed || state === "open")) {
          expect([state, parts.some((p) => has(cell, p))]).toEqual([
            state,
            true,
          ]);
        }
      }
    }
  );

  const SELECT: BoardPlace = { item: "Select", view: "library" };
  /** An item of the list a Select's board draws open under Highlighted. */
  const highlightedItem = async () => {
    const items = (await drawnFrames(SELECT)).flatMap((r) => [
      ...r.querySelectorAll('[data-slot="select-item"]'),
    ]);
    const item = items.find((i) => cellOf(i) === "cell:base:highlighted");
    if (!item) {
      throw new Error("No item is drawn under Highlighted");
    }
    return item;
  };

  it("draws the item under Highlighted with the fill the look gives it, as it is changed", async () => {
    const item = await highlightedItem();
    const look = defaultLookOf("Select") as SystemComponentFile;
    const states = {
      ...look.states,
      highlighted: { "select-item": { fill: "rgb(1, 2, 3)" } },
    };
    useComponents.setState({ components: [{ ...look, states }] });
    const rules = await rulesWith(
      item.getRootNode() as ShadowRoot,
      "rgb(1, 2, 3)"
    );
    expect(rules.some((r) => item.matches(r.selectorText))).toBe(true);
    expect(item.isConnected).toBe(true);
  });

  it("picks the state a click on what is open for it is on", async () => {
    clickOn(await highlightedItem());
    expect(pickOf(useBoard.getState())).toEqual({
      frame: "board:library/Select/matrix",
      nodeId: "cell:base:highlighted",
    });
  });

  it("leaves no tile of the Overview blank for a component that opens", async () => {
    const [overview] = await drawnFrames({ item: OVERVIEW, view: "library" });
    const blank = opening.filter(
      (name) =>
        !shows(overview?.querySelector(`[data-ed-node="stage:${name}"]`))
    );
    expect(blank).toEqual([]);
  });
});
