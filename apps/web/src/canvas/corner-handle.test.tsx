// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ApplyInput, DesignNode } from "@ultrapaint/contracts/document";
import type { FrameLayout } from "@ultrapaint/contracts/pages";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressWindowKey } from "../lib/keymap.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useHeldSizes } from "../state/node-sizing.ts";
import { layoutSaved } from "../state/page-layout.ts";
import { useProject } from "../state/project.ts";
import { select, selectPage } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { ResizeHandles } from "./frame.tsx";
import { SelectionChrome } from "./selection-chrome.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";
const PHONE = `${HOME}@390`;
const CANVAS = canvasDocOf("main");
const NOTE = "node:note";
const SIZE = { height: 900, width: 1440 };
const START: FrameLayout = { ...SIZE, preset: "desktop", x: 0, y: 0 };

const pageRoot = {
  children: [
    { id: "title", role: "paragraph", text: "Title", type: "text" },
    { children: [], id: "box", name: "Box", type: "group" },
  ],
  id: "home",
  type: "page",
} as DesignNode;

const note = {
  children: [],
  height: 40,
  id: "note",
  name: "Note",
  type: "group",
  width: 50,
  x: 100,
  y: 100,
} as DesignNode;

const initial = {
  documents: useDocuments.getState(),
  editor: useEditor.getState(),
  held: useHeldSizes.getState(),
  project: useProject.getState(),
};

let mounted: Root;

const onKey = (e: KeyboardEvent) => {
  pressWindowKey(e);
};

beforeEach(() => {
  vi.useFakeTimers();
  fakeApi.reset();
  fakeApi.respond("canvas.set", () => undefined);
  fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main" }],
    info: { configured: true, storage: { mode: "managed" } },
    pages: [
      {
        canvas: "main",
        file: `designs/${HOME}`,
        id: HOME,
        name: "Home",
        path: HOME,
      },
    ],
  });
  useDocuments.setState({
    canvas: "main",
    docs: {
      [CANVAS]: {
        doc: CANVAS,
        hash: "c@0",
        root: { children: [note], id: "root", type: "group" } as DesignNode,
      },
      [HOME]: { doc: HOME, hash: "h@0", root: pageRoot },
    },
    loaded: true,
  });
  useEditor.setState({
    canvas: "main",
    frames: { [HOME]: START },
    held: {},
    mode: "select",
    rects: {
      [HOME]: {
        box: { height: 40, width: 100, x: 10, y: 60 },
        home: { ...SIZE, x: 0, y: 0 },
      },
    },
    selection: null,
    view: { x: 0, y: 0, zoom: 1 },
  });
  window.addEventListener("keydown", onKey);
  const host = document.createElement("div");
  host.dataset.canvas = "";
  document.body.append(host);
  mounted = createRoot(host);
  act(() =>
    mounted.render(
      <>
        <section aria-label="Home">
          <SelectionChrome frame={SIZE} frameId={HOME} isNode={false} />
          <ResizeHandles
            frameId={HOME}
            isNode={false}
            onDragStart={() => undefined}
            root={pageRoot}
          />
        </section>
        <section aria-label="Home on a phone">
          <ResizeHandles
            frameId={PHONE}
            isNode={false}
            onDragStart={() => undefined}
            root={pageRoot}
          />
        </section>
        <section aria-label="Note">
          <ResizeHandles
            frameId={NOTE}
            isNode
            onDragStart={() => undefined}
            root={note}
          />
        </section>
      </>
    )
  );
});

afterEach(() => {
  window.dispatchEvent(new Event("blur"));
  window.removeEventListener("keydown", onKey);
  act(() => mounted.unmount());
  document.body.innerHTML = "";
  useDocuments.setState(initial.documents, true);
  useEditor.setState(initial.editor, true);
  useHeldSizes.setState(initial.held, true);
  useProject.setState(initial.project, true);
  vi.useRealTimers();
});

const handlesIn = (region: string) => [
  ...document.querySelectorAll<HTMLButtonElement>(
    `[aria-label="${region}"] button[aria-label^="Resize from"]`
  ),
];

/** The handles a screen reader is told of. */
const told = () =>
  document.querySelectorAll(
    'button[aria-label^="Resize from"]:not([aria-hidden="true"])'
  );

/** The names of the handles Tab stops at, in its order. */
const stops = () =>
  ["Home", "Home on a phone", "Note"].flatMap((region) =>
    handlesIn(region)
      .filter((b) => b.tabIndex === 0)
      .map((b) => `${region}: ${b.getAttribute("aria-label")}`)
  );

const focusHandle = (region: string, corner: string) => {
  const handle = handlesIn(region).find(
    (b) =>
      b.tabIndex === 0 &&
      b.getAttribute("aria-label") === `Resize from the ${corner}`
  );
  if (!handle) {
    throw new Error(`no handle on the ${corner} of ${region}`);
  }
  act(() => handle.focus());
};

const send = (
  type: "keydown" | "keyup",
  key: string,
  init?: KeyboardEventInit
) =>
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent(type, { bubbles: true, cancelable: true, key, ...init })
    );
  });
const down = (key: string, init?: KeyboardEventInit) =>
  send("keydown", key, init);
const up = (key: string) => send("keyup", key);

const layouts = async () => {
  await layoutSaved();
  return fakeApi.calls
    .filter((c) => c.method === "canvas.set")
    .map(
      (c) => (c.input as { frames: Record<string, FrameLayout> }).frames[HOME]
    );
};
const edits = () =>
  fakeApi.calls
    .filter((c) => c.method === "documents.apply")
    .map((c) => c.input as ApplyInput);

const said = () => {
  vi.advanceTimersByTime(100);
  return document.querySelector('[data-ui-sdk-announcer="assertive"]')
    ?.textContent;
};

const CORNERS = ["top left", "top right", "bottom left", "bottom right"];

describe("a corner's handle, by the keyboard (ADR 0024)", () => {
  it("is a stop of Tab on what is selected alone, in the view it was selected in", () => {
    expect(stops()).toEqual([]);
    expect(told()).toHaveLength(0);
    act(() => selectPage(HOME));
    expect(told()).toHaveLength(4);
    expect(stops()).toEqual(CORNERS.map((c) => `Home: Resize from the ${c}`));
    act(() => select({ frame: HOME, nodeId: "box" }));
    expect(stops()).toEqual(CORNERS.map((c) => `Home: Resize from the ${c}`));
    act(() => select({ frame: NOTE, nodeId: "note" }));
    expect(stops()).toEqual(CORNERS.map((c) => `Note: Resize from the ${c}`));
  });

  it("sizes a page's frame, a held key saved once when it is let go", async () => {
    act(() => selectPage(HOME));
    focusHandle("Home", "bottom right");
    down("ArrowRight");
    down("ArrowRight", { repeat: true });
    down("ArrowDown", { shiftKey: true });
    up("ArrowDown");
    expect(await layouts()).toEqual([]);
    up("ArrowRight");
    expect(await layouts()).toEqual([
      { height: 910, preset: "custom", width: 1442, x: 0, y: 0 },
    ]);
    expect(said()).toBe("Home resized to 1442 by 910.");
  });

  it("keeps the opposite corner where it is", async () => {
    act(() => selectPage(HOME));
    focusHandle("Home", "top left");
    down("ArrowLeft", { shiftKey: true });
    up("ArrowLeft");
    expect(await layouts()).toEqual([
      { height: 900, preset: "custom", width: 1450, x: -10, y: 0 },
    ]);
  });

  it("keeps the opposite edges of a frame between two pixels where they are drawn", async () => {
    // Its right edge is at 1440.8 and its bottom one at 900.8.
    const between = { height: 900.4, width: 1440.4, x: 0.4, y: 0.4 };
    act(() =>
      useEditor.setState({ frames: { [HOME]: { ...START, ...between } } })
    );
    act(() => selectPage(HOME));
    focusHandle("Home", "top left");
    down("ArrowLeft");
    up("ArrowLeft");
    expect(await layouts()).toEqual([
      { height: 901, preset: "custom", width: 1442, x: -1, y: 0 },
    ]);
  });

  it("sizes an element of a page in one edit", () => {
    act(() => select({ frame: HOME, nodeId: "box" }));
    focusHandle("Home", "bottom right");
    down("ArrowRight", { shiftKey: true });
    expect(useHeldSizes.getState().byFrame[HOME]).toMatchObject({
      height: 40,
      nodeId: "box",
      width: 110,
    });
    up("ArrowRight");
    expect(edits()).toMatchObject([
      {
        edits: [
          { doc: HOME, ops: [{ id: "box", set: { height: 40, width: 110 } }] },
        ],
        label: "Resize",
      },
    ]);
    expect(said()).toBe("Box resized to 110 by 40.");
  });

  it("sizes a node on the canvas, no smaller than its least", () => {
    act(() => select({ frame: NOTE, nodeId: "note" }));
    focusHandle("Note", "bottom right");
    for (let i = 0; i < 6; i += 1) {
      down("ArrowUp", { repeat: i > 0, shiftKey: true });
    }
    up("ArrowUp");
    expect(edits().map((e) => e.edits[0]?.ops)).toEqual([
      [
        {
          id: "note",
          op: "update",
          set: { height: 8, width: 50, x: 100, y: 100 },
        },
      ],
    ]);
  });

  it("gives up the focus once what it sizes is let go of", async () => {
    act(() => selectPage(HOME));
    focusHandle("Home", "bottom right");
    act(() => select(null));
    expect(document.activeElement).toBe(document.body);
    act(() => select({ frame: NOTE, nodeId: "note" }));
    down("ArrowRight");
    up("ArrowRight");
    expect(useEditor.getState().frames[HOME]).toEqual(START);
    expect(await layouts()).toEqual([]);
    expect(edits()).toMatchObject([{ label: "Move" }]);
  });

  it("puts the size back by Escape, which does nothing else", async () => {
    act(() => selectPage(HOME));
    focusHandle("Home", "bottom right");
    down("ArrowRight");
    down("Escape");
    up("ArrowRight");
    expect(useEditor.getState().frames[HOME]).toEqual(START);
    expect(await layouts()).toEqual([]);
    expect(useEditor.getState().selection?.nodeId).toBe("home");
  });
});
