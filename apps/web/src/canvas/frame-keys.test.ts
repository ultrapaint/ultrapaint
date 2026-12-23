// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ApplyInput, DesignNode } from "@ultrapaint/contracts/document";
import type {
  FrameLayout,
  Page,
  PlaceInput,
} from "@ultrapaint/contracts/pages";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressWindowKey } from "../lib/keymap.ts";
import { useCanvasPicks } from "../state/canvas-picks.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { layoutSaved } from "../state/page-layout.ts";
import { useProject } from "../state/project.ts";
import { select, selectPage } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const pageOf = (name: string, route: string): Page => ({
  canvas: "main",
  file: `designs/${name}.page.json`,
  id: `${name}.page.json`,
  name,
  path: `${name}.page.json`,
  route,
});
const home = pageOf("Home", "/");
const about = pageOf("About", "/about");
const CANVAS = canvasDocOf("main");
const NOTE = "node:note";

const frameAt = (x: number, y: number): FrameLayout => ({
  height: 900,
  preset: "desktop",
  width: 1440,
  x,
  y,
});

const pageRoot = (id: string) =>
  ({
    children: [
      { id: `${id}-title`, role: "paragraph", text: "Title", type: "text" },
      { id: `${id}-lede`, role: "paragraph", text: "Lede", type: "text" },
    ],
    id,
    type: "page",
  }) as DesignNode;

const canvasRoot = (locked: boolean) =>
  ({
    children: [
      {
        children: [
          { id: "inside", role: "paragraph", text: "Inside", type: "text" },
        ],
        height: 40,
        id: "note",
        locked,
        name: "Note",
        type: "group",
        width: 50,
        x: 100,
        y: 100,
      },
    ],
    id: "canvas-root",
    type: "group",
  }) as DesignNode;

const place = (locked = false) =>
  useDocuments.setState({
    canvas: "main",
    docs: {
      [CANVAS]: { doc: CANVAS, hash: "c@0", root: canvasRoot(locked) },
      [about.id]: { doc: about.id, hash: "a@0", root: pageRoot("about") },
      [home.id]: { doc: home.id, hash: "h@0", root: pageRoot("home") },
    },
    loaded: true,
  });

const initial = {
  documents: useDocuments.getState(),
  editor: useEditor.getState(),
  picks: useCanvasPicks.getState(),
  project: useProject.getState(),
};

const down = (key: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key,
    ...init,
  });
  document.body.dispatchEvent(e);
  return e;
};
const up = (key: string) =>
  document.body.dispatchEvent(
    new KeyboardEvent("keyup", { bubbles: true, key })
  );
const tap = (key: string, init?: KeyboardEventInit) => {
  down(key, init);
  up(key);
};

/** The layouts saved, the frames of each not saved before. */
const layouts = async () => {
  await layoutSaved();
  return fakeApi.calls
    .filter((c) => c.method === "canvas.set")
    .map((c) => (c.input as { frames: unknown }).frames);
};
const edits = () =>
  fakeApi.calls
    .filter((c) => c.method === "documents.apply")
    .map((c) => c.input as ApplyInput);

/** Pages and nodes saved together, a request each time. */
const places = () =>
  fakeApi.calls
    .filter((c) => c.method === "canvas.place")
    .map((c) => c.input as PlaceInput);

const homeAt = () => {
  const { x, y } = useEditor.getState().frames[home.id] as FrameLayout;
  return { x, y };
};

/** What a screen reader is told once it is said. */
const said = () => {
  vi.advanceTimersByTime(100);
  return document.querySelector('[data-ui-sdk-announcer="assertive"]')
    ?.textContent;
};

const onKey = (e: KeyboardEvent) => {
  pressWindowKey(e);
};

beforeEach(() => {
  vi.useFakeTimers();
  fakeApi.reset();
  fakeApi.respond("canvas.place", () => ({ changes: [] }));
  fakeApi.respond("canvas.set", () => undefined);
  fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main" }],
    info: { configured: true, storage: { mode: "managed" } },
    pages: [home, about],
  });
  useEditor.setState({
    canvas: "main",
    frames: { [about.id]: frameAt(2000, 0), [home.id]: frameAt(0, 0) },
    held: {},
    view: { x: 0, y: 0, zoom: 1 },
  });
  place();
  window.addEventListener("keydown", onKey);
});

afterEach(() => {
  window.dispatchEvent(new Event("blur"));
  window.removeEventListener("keydown", onKey);
  useCanvasPicks.setState(initial.picks, true);
  useDocuments.setState(initial.documents, true);
  useEditor.setState(initial.editor, true);
  useProject.setState(initial.project, true);
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("arrows move what is selected as a whole on the canvas (ADR 0024)", () => {
  it("moves a page's frame by a pixel, by ten with Shift, each tap saved as a step", async () => {
    selectPage(home.id);
    tap("ArrowRight");
    tap("ArrowDown", { shiftKey: true });
    expect(await layouts()).toEqual([
      { [about.path]: frameAt(2000, 0), [home.path]: frameAt(1, 0) },
      { [home.path]: frameAt(1, 10) },
    ]);
    expect(said()).toBe("Home moved to 1, 10.");
  });

  it("moves a node placed on the canvas, held where it goes until its document has it", () => {
    select({ frame: NOTE, nodeId: "note" });
    down("ArrowLeft", { shiftKey: true });
    expect(useEditor.getState().held[NOTE]).toMatchObject({ x: 90, y: 100 });
    up("ArrowLeft");
    expect(edits()).toEqual([
      {
        edits: [
          {
            doc: CANVAS,
            ops: [{ id: "note", op: "update", set: { x: 90, y: 100 } }],
          },
        ],
        label: "Move",
      },
    ]);
    expect(said()).toBe("Note moved to 90, 100.");
  });

  it("draws a held key as it goes and saves it once, when it is let go", async () => {
    selectPage(home.id);
    down("ArrowRight");
    down("ArrowRight", { repeat: true });
    down("ArrowRight", { repeat: true });
    expect(homeAt()).toEqual({ x: 3, y: 0 });
    expect(await layouts()).toEqual([]);
    up("ArrowRight");
    expect(await layouts()).toEqual([
      { [about.path]: frameAt(2000, 0), [home.path]: frameAt(3, 0) },
    ]);
  });

  it("saves what a held key moved before another key is heard, so an undo finds it", async () => {
    selectPage(home.id);
    down("ArrowRight");
    down("Control", { ctrlKey: true });
    expect(await layouts()).toEqual([
      { [about.path]: frameAt(2000, 0), [home.path]: frameAt(1, 0) },
    ]);
  });

  it("puts back what a held key moved by Escape, which does nothing else", async () => {
    selectPage(home.id);
    down("ArrowRight");
    down("ArrowRight", { repeat: true });
    down("Escape");
    up("ArrowRight");
    expect(homeAt()).toEqual({ x: 0, y: 0 });
    expect(await layouts()).toEqual([]);
    expect(useEditor.getState().selection?.nodeId).toBe("home");
  });

  it("does nothing more while the Escape that put it back is held", () => {
    selectPage(home.id);
    down("ArrowRight");
    down("Escape");
    down("Escape", { repeat: true });
    expect(useEditor.getState().selection?.nodeId).toBe("home");
    up("Escape");
    tap("Escape");
    expect(useEditor.getState().selection).toBeNull();
  });

  it("is one step while any arrow is down", async () => {
    selectPage(home.id);
    down("ArrowRight");
    down("ArrowDown");
    up("ArrowRight");
    down("ArrowDown", { repeat: true });
    expect(await layouts()).toEqual([]);
    up("ArrowDown");
    expect(await layouts()).toEqual([
      { [about.path]: frameAt(2000, 0), [home.path]: frameAt(1, 2) },
    ]);
  });

  it("puts a node back to its document's place when the tap before was saved meanwhile", async () => {
    let saved: () => void = () => undefined;
    fakeApi.respond(
      "documents.apply",
      () =>
        new Promise((resolve) => {
          saved = () => resolve({ changes: [], created: [] });
        })
    );
    select({ frame: NOTE, nodeId: "note" });
    tap("ArrowRight");
    await fakeApi.requested("documents.apply");
    down("ArrowRight");
    saved();
    await vi.advanceTimersByTimeAsync(0);
    down("Escape");
    expect(useEditor.getState().held[NOTE]).toBeUndefined();
  });

  it("saves nothing when the keys come back to where they began", async () => {
    selectPage(home.id);
    down("ArrowRight");
    down("ArrowLeft");
    up("ArrowLeft");
    expect(homeAt()).toEqual({ x: 0, y: 0 });
    expect(await layouts()).toEqual([]);
  });

  /** The place an arrow gives Home, About and the note, picked together. */
  const placedAt = (dx: number, dy: number): PlaceInput => ({
    canvas: "main",
    frames: {
      [about.path]: frameAt(2000 + dx, dy),
      [home.path]: frameAt(dx, dy),
    },
    label: "Move",
    nodes: [{ id: "note", op: "update", set: { x: 100 + dx, y: 100 + dy } }],
  });

  it("moves the frames picked together, pages and a node saved as one step", async () => {
    useCanvasPicks.setState({ ids: [home.id, about.id, NOTE] });
    tap("ArrowDown", { shiftKey: true });
    expect(await layouts()).toEqual([]);
    expect(edits()).toEqual([]);
    expect(places()).toEqual([placedAt(0, 10)]);
    expect(said()).toBe("3 frames moved to 0, 10.");
  });

  it("saves frames picked together once for a key held, and once for each tap", async () => {
    useCanvasPicks.setState({ ids: [home.id, about.id, NOTE] });
    down("ArrowRight");
    down("ArrowRight", { repeat: true });
    down("ArrowRight", { repeat: true });
    expect(places()).toEqual([]);
    up("ArrowRight");
    expect(places()).toEqual([placedAt(3, 0)]);
    await layoutSaved();
    useCanvasPicks.setState({ ids: [home.id, about.id] });
    tap("ArrowRight");
    tap("ArrowRight");
    expect(await layouts()).toHaveLength(2);
    expect(places()).toHaveLength(1);
  });

  it("leaves a locked node where it is", () => {
    place(true);
    select({ frame: NOTE, nodeId: "note" });
    tap("ArrowRight");
    expect(useEditor.getState().held[NOTE]).toBeUndefined();
    expect(edits()).toEqual([]);
    expect(useEditor.getState().selection?.nodeId).toBe("note");
  });

  it("still walks the tree from an element inside a page, which stays where it is", async () => {
    select({ frame: home.id, nodeId: "home-title" });
    tap("ArrowDown");
    expect(useEditor.getState().selection?.nodeId).toBe("home-lede");
    expect(homeAt()).toEqual({ x: 0, y: 0 });
    expect(await layouts()).toEqual([]);
  });

  it("moves nothing while a panel has the focus", async () => {
    selectPage(home.id);
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    tap("ArrowDown");
    expect(homeAt()).toEqual({ x: 0, y: 0 });
    expect(await layouts()).toEqual([]);
  });
});

describe("Enter steps into what the arrows move (ADR 0024)", () => {
  it("selects the first element of a page selected as a whole", () => {
    selectPage(home.id);
    tap("Enter");
    expect(useEditor.getState().selection?.nodeId).toBe("home-title");
  });

  it("selects the first element of a node on the canvas", () => {
    select({ frame: NOTE, nodeId: "note" });
    tap("Enter");
    expect(useEditor.getState().selection?.nodeId).toBe("inside");
  });
});
