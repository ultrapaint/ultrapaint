// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ApplyInput, DesignNode } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressWindowKey } from "../lib/keymap.ts";
import { windowPoint } from "../state/camera.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { select, selectPage } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { LinkOverlay } from "./link-handle.tsx";
import { SelectionChrome } from "./selection-chrome.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const pageOf = (name: string): Page => ({
  canvas: "main",
  file: `designs/${name}.page.json`,
  id: `${name}.page.json`,
  name,
  path: `${name}.page.json`,
  route: `/${name}`,
});
const [HOME, SHOP, HELP] = ["home", "shop", "help"].map(pageOf) as [
  Page,
  Page,
  Page,
];
const SIZE = { height: 900, width: 1440 };
const frameAt = (x: number, y: number) => ({
  ...SIZE,
  preset: "desktop" as const,
  x,
  y,
});

const root = {
  children: [
    { id: "buy", name: "Buy", role: "paragraph", text: "Buy", type: "text" },
    {
      id: "words",
      role: "paragraph",
      runs: [{ link: "https://example.com", text: "Words" }],
      text: "Words",
      type: "text",
    },
  ],
  id: "home",
  type: "page",
} as unknown as DesignNode;

const initial = {
  documents: useDocuments.getState(),
  editor: useEditor.getState(),
  project: useProject.getState(),
};

let mounted: Root;

const onKey = (e: KeyboardEvent) => {
  pressWindowKey(e);
};

beforeEach(() => {
  vi.useFakeTimers();
  fakeApi.reset();
  fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main" }],
    info: { configured: true, storage: { mode: "managed" } },
    pages: [HOME, SHOP, HELP],
  });
  useDocuments.setState({
    canvas: "main",
    docs: { [HOME.id]: { doc: HOME.id, hash: "h@0", root } },
    loaded: true,
  });
  useEditor.setState({
    canvas: "main",
    // The shop is to the right of the page, the help under it.
    frames: {
      [HELP.id]: frameAt(0, 1000),
      [HOME.id]: frameAt(0, 0),
      [SHOP.id]: frameAt(1600, 0),
    },
    held: {},
    mode: "select",
    rects: {
      [HOME.id]: {
        buy: { height: 40, width: 100, x: 200, y: 100 },
        home: { ...SIZE, x: 0, y: 0 },
        words: { height: 40, width: 100, x: 200, y: 200 },
      },
    },
    rightTab: "presentation",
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
        <SelectionChrome frame={SIZE} frameId={HOME.id} isNode={false} />
        <LinkOverlay />
      </>
    )
  );
});

afterEach(() => {
  act(() => {
    window.dispatchEvent(new Event("blur"));
    mounted.unmount();
  });
  window.removeEventListener("keydown", onKey);
  document.body.innerHTML = "";
  useDocuments.setState(initial.documents, true);
  useEditor.setState(initial.editor, true);
  useProject.setState(initial.project, true);
  vi.useRealTimers();
});

const handle = () =>
  document.querySelector<HTMLButtonElement>(
    'button[aria-label="Link to a page"]'
  );
const selectBuy = () => act(() => select({ frame: HOME.id, nodeId: "buy" }));
const focusHandle = () => {
  selectBuy();
  act(() => handle()?.focus());
};
const key = (name: string, init?: KeyboardEventInit) =>
  act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: name,
        ...init,
      })
    );
    await Promise.resolve();
  });
const pointer = (
  on: EventTarget | null,
  type: string,
  clientX: number,
  clientY: number
) =>
  act(async () => {
    on?.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        cancelable: true,
        clientX,
        clientY,
        pointerId: 1,
      })
    );
    await Promise.resolve();
  });

/** The page the link being made would lead to, by where it is outlined. */
const target = () =>
  document.querySelector<HTMLElement>("[data-link-target]")?.dataset
    .linkTarget ?? null;
const drawn = () => document.querySelector("[data-link-line]") !== null;

const edits = () =>
  fakeApi.calls
    .filter((c) => c.method === "documents.apply")
    .map((c) => c.input as ApplyInput);

/** What a link from Buy to the shop writes, however it is made. */
const LINKED_TO_SHOP = [
  {
    edits: [
      {
        doc: HOME.id,
        ops: [{ id: "buy", op: "update", set: { link: "shop.page.json" } }],
      },
    ],
    label: "Link",
  },
];

const said = () => {
  vi.advanceTimersByTime(100);
  return document.querySelector('[data-ui-sdk-announcer="assertive"]')
    ?.textContent;
};

describe("a link made on the canvas (ADR 0012)", () => {
  it("is offered on an element of a page while the Presentation tab is open", () => {
    selectBuy();
    expect(handle()?.tabIndex).toBe(0);
    act(() => useEditor.setState({ rightTab: "design" }));
    expect(handle()).toBeNull();
    act(() => useEditor.setState({ rightTab: "presentation" }));
    expect(handle()).not.toBeNull();
  });

  it("is not offered on a page, nor on a text whose words link", () => {
    act(() => selectPage(HOME.id));
    expect(handle()).toBeNull();
    act(() => select({ frame: HOME.id, nodeId: "words" }));
    expect(handle()).toBeNull();
  });

  it("is dragged from the element onto a page", async () => {
    selectBuy();
    await pointer(handle(), "pointerdown", 310, 120);
    await pointer(window, "pointermove", 800, 300);
    expect({ drawn: drawn(), target: target() }).toEqual({
      drawn: true,
      target: null,
    });
    await pointer(window, "pointermove", 1700, 300);
    expect(target()).toBe(SHOP.id);
    await pointer(window, "pointerup", 1700, 300);
    expect(edits()).toEqual(LINKED_TO_SHOP);
    expect(drawn()).toBe(false);
    expect(said()).toBe("Buy goes to shop.");
  });

  it("is made by the keyboard: the arrows go to the pages, Enter links", async () => {
    focusHandle();
    await key("Enter");
    expect(said()).toBe(
      "Linking Buy. The arrow keys choose a page, Enter links, Escape cancels."
    );
    await key("ArrowDown");
    expect(target()).toBe(HELP.id);
    expect(said()).toBe("To help.");
    await key("ArrowRight");
    expect(target()).toBe(SHOP.id);
    await key("Enter");
    expect(edits()).toEqual(LINKED_TO_SHOP);
    expect(said()).toBe("Buy goes to shop.");
    expect(useEditor.getState().selection?.nodeId).toBe("buy");
  });

  it("brings the page chosen into view", async () => {
    focusHandle();
    await key("Enter");
    // The shop's middle, at 2320, is past the window's right edge.
    await key("ArrowRight");
    act(() => vi.advanceTimersByTime(1000));
    const middle = windowPoint(1600 + 720, 450);
    expect(middle.x).toBeGreaterThan(0);
    expect(middle.x).toBeLessThan(window.innerWidth);
  });

  it("let go over no page but its own, writes nothing", async () => {
    selectBuy();
    await pointer(handle(), "pointerdown", 310, 120);
    await pointer(window, "pointermove", 800, 300);
    await pointer(window, "pointerup", 800, 300);
    expect(edits()).toEqual([]);
    expect(drawn()).toBe(false);
  });

  it("dragged, is put back by Escape, the element still selected", async () => {
    selectBuy();
    await pointer(handle(), "pointerdown", 310, 120);
    await pointer(window, "pointermove", 1700, 300);
    await key("Escape");
    expect(drawn()).toBe(false);
    expect(edits()).toEqual([]);
    expect(useEditor.getState().selection?.nodeId).toBe("buy");
  });

  it("made by the keyboard, is cancelled by Escape, held or not, the element still selected", async () => {
    focusHandle();
    await key("Enter");
    await key("ArrowRight");
    expect(target()).toBe(SHOP.id);
    await key("Escape");
    await key("Escape", { repeat: true });
    expect(drawn()).toBe(false);
    expect(edits()).toEqual([]);
    expect(useEditor.getState().selection?.nodeId).toBe("buy");
  });

  it("is cancelled when the focus leaves its handle", async () => {
    focusHandle();
    await key("Enter");
    expect(drawn()).toBe(true);
    act(() => handle()?.blur());
    expect(drawn()).toBe(false);
  });
});
