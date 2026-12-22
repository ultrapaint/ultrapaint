// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useActions } from "../state/actions.ts";
import { useAgents } from "../state/agents.ts";
import { useAttachments } from "../state/attachments.ts";
import { useBoard } from "../state/board.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useCanvasPicks } from "../state/canvas-picks.ts";
import { useComponents } from "../state/components.ts";
import { useDocuments } from "../state/documents.ts";
import { useDrafts } from "../state/drafts.ts";
import { useEditor } from "../state/editor.ts";
import { usePanels } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { pressEnter } from "../testing/press-enter.ts";
import { pressWithPointer } from "../testing/press-with-pointer.ts";
import { Toolbar } from "./toolbar.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: Root | null = null;

const show = () => {
  const container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  const r = mounted;
  act(() => r.render(<Toolbar />));
};

const tools = () =>
  document.querySelector('[role="toolbar"][aria-label="Tools"]');
const field = () =>
  document.querySelector<HTMLInputElement>(
    'input[aria-label="Search or ask an agent"]'
  );

const press = (label: string) =>
  act(() =>
    document.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.click()
  );

const type = (text: string) => {
  const el = field() as HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const key = (k: string, more: KeyboardEventInit = {}) =>
  act(() => {
    field()?.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: k, ...more })
    );
  });

/** The list as it reads: headings and rows' titles, in order. */
const rows = () =>
  [...document.querySelectorAll('[role="option"]')].map(
    (el) => el.getAttribute("data-command") ?? ""
  );

/** Lets a command run after the bar is gone, on the next frame. */
const nextFrame = () =>
  act(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  );

beforeEach(() => {
  fakeApi.reset();
  localStorage.clear();
  useActions.setState({ open: false, recent: [], text: "" });
  useDrafts.setState({ byThread: {} });
  useAttachments.setState({ byThread: {} });
  useEditor.setState({
    also: [],
    canvas: "",
    leftTab: "layers",
    selection: null,
    workspace: "design",
  });
  usePanels.setState({ left: false });
  useDocuments.setState({ docs: {} });
  useAgents.setState({ current: null, threads: [], view: "list" });
  useBoard.setState({ open: null });
  useComponents.setState({ catalogue: [] });
  fakeApi.respond(
    "threads.create",
    () => ({ id: "thread_1", title: "" }) as never
  );
  fakeApi.respond("threads.prompt", () => undefined as never);
});

afterEach(() => {
  const r = mounted;
  mounted = null;
  act(() => r?.unmount());
  document.body.innerHTML = "";
});

/** A chat the agents' panel has open, whether or not the left panel shows it. */
const openChat = () =>
  useAgents.setState({
    current: "thread_9",
    threads: [{ id: "thread_9", title: "Header spacing" } as never],
    view: "thread",
  });

/** The pages "home" and "about", with a "Buy" text on home. */
const givePages = () => {
  const home = {
    children: [{ id: "cta", text: "Buy", type: "text" }],
    id: "root",
    type: "page",
  } as unknown as DesignNode;
  const about = { children: [], id: "root", type: "page" } as DesignNode;
  const page = (id: string) => ({
    canvas: "",
    file: `designs/${id}.page.json`,
    id,
    name: id,
    path: `${id}.page.json`,
    route: `/${id}`,
  });
  useProject.setState({ pages: [page("home"), page("about")] });
  useDocuments.setState({
    docs: {
      about: { doc: "about", hash: "h", root: about },
      home: { doc: "home", hash: "h", root: home },
    },
  });
};

/** The element "Buy" selected on the page, which an ask carries as its chip. */
const selectBuy = () => {
  givePages();
  useEditor.setState({ selection: { frame: "home", nodeId: "cta" } });
};

describe("the Actions bar", () => {
  it("takes the tools' place from their Actions button, and gives it back on Escape", () => {
    show();
    expect(field()).toBeNull();
    press("Actions");
    expect(tools()).toBeNull();
    expect(document.activeElement).toBe(field());
    key("Escape");
    expect(field()).toBeNull();
    expect(tools()).not.toBeNull();
  });

  it("asks an agent what it finds no command for, in a new chat", async () => {
    show();
    press("Actions");
    type("make the header calmer");
    expect(rows()).toEqual(["ask"]);
    key("Enter");
    await act(() => fakeApi.requested("threads.prompt"));
    expect(
      fakeApi.calls.find((c) => c.method === "threads.prompt")?.input
    ).toEqual({
      attachments: [],
      text: "make the header calmer",
      threadId: "thread_1",
    });
    expect(field()).toBeNull();
  });

  it("runs the command found on Enter, and asks with the mod key instead", async () => {
    show();
    press("Actions");
    type("grid");
    expect(rows().at(-1)).toBe("ask");
    const grid = useCanvasGrid.getState().visible;
    key("Enter");
    await nextFrame();
    expect(useCanvasGrid.getState().visible).toBe(!grid);
    expect(fakeApi.calls.some((c) => c.method === "threads.create")).toBe(
      false
    );

    press("Actions");
    type("grid");
    key("Enter", { ctrlKey: true, metaKey: true });
    await act(() => fakeApi.requested("threads.prompt"));
  });

  it("lists the command run last first, the next time it opens", async () => {
    show();
    press("Actions");
    type("grid");
    key("Enter");
    await nextFrame();
    press("Actions");
    expect(rows()[0]).toBe("grid");
    expect(document.querySelector("#action-list")?.textContent).toContain(
      "Recents"
    );
  });
  it("asks in the chat open in the left panel once the person says so", async () => {
    openChat();
    useEditor.setState({ leftTab: "chat" });
    show();
    press("Actions");
    press("Ask in: a new chat");
    expect(
      document.querySelector('[aria-label="Ask in: the open chat"]')
    ).not.toBeNull();
    type("and the footer too");
    key("Enter");
    await act(() => fakeApi.requested("threads.prompt"));
    expect(
      fakeApi.calls.find((c) => c.method === "threads.prompt")?.input
    ).toEqual({
      attachments: [],
      text: "and the footer too",
      threadId: "thread_9",
    });
    expect(fakeApi.calls.some((c) => c.method === "threads.create")).toBe(
      false
    );
  });

  it("lists the Library's components on Assets, and opens the board of one with nowhere to insert it", async () => {
    useComponents.setState({
      catalogue: [
        {
          category: "Inputs",
          importFrom: "@ultrapaint/system",
          name: "Button",
          props: [],
          slots: [],
          variants: {},
        },
      ],
    });
    show();
    press("Actions");
    const assets = [...document.querySelectorAll('[role="tab"]')].find(
      (t) => t.textContent === "Assets"
    ) as HTMLElement;
    act(() => assets.click());
    expect(rows()).toEqual(["component:Button"]);
    key("Enter");
    await nextFrame();
    expect(useBoard.getState().open).toMatchObject({
      item: "Button",
      view: "library",
    });
  });
  it("offers no open chat to ask in while the left panel shows something else", () => {
    openChat();
    show();
    press("Actions");
    expect(
      document.querySelector('[aria-label="Ask in: a new chat"]')
    ).toBeNull();
  });

  it("fills the field with a suggestion picked, and sends nothing until the person does", async () => {
    selectBuy();
    show();
    press("Actions");
    const suggestion = document.querySelector<HTMLElement>(
      '[data-command="suggestion"]'
    );
    expect(suggestion?.textContent).toContain("Tighten the spacing in Buy");
    act(() => suggestion?.click());
    expect(field()?.value).toBe("Tighten the spacing in Buy");
    expect(fakeApi.calls.some((c) => c.method === "threads.prompt")).toBe(
      false
    );
    key("Enter");
    await act(() => fakeApi.requested("threads.prompt"));
    const sent = fakeApi.calls.find((c) => c.method === "threads.prompt")
      ?.input as { attachments: readonly { kind: string }[] };
    expect(sent.attachments.map((a) => a.kind)).toEqual(["selection"]);
  });

  it("asks with nothing attached once the selection's chip is taken out", async () => {
    selectBuy();
    show();
    press("Actions");
    expect(
      document.querySelector('[data-command="suggestion"]')
    ).not.toBeNull();
    key("Backspace");
    expect(document.querySelector('[data-command="suggestion"]')).toBeNull();
    type("make it calmer");
    key("Enter");
    await act(() => fakeApi.requested("threads.prompt"));
    expect(
      fakeApi.calls.find((c) => c.method === "threads.prompt")?.input
    ).toMatchObject({ attachments: [] });
  });
  it("asks with each frame picked together attached", async () => {
    givePages();
    useCanvasPicks.setState({ drawing: false, ids: ["home", "about"] });
    show();
    press("Actions");
    expect(document.body.textContent).toContain("2 selected");
    type("make them match");
    key("Enter", { ctrlKey: true, metaKey: true });
    await act(() => fakeApi.requested("threads.prompt"));
    const sent = fakeApi.calls.find((c) => c.method === "threads.prompt")
      ?.input as { attachments: readonly unknown[] };
    expect(sent.attachments).toHaveLength(2);
  });

  it("gives a prompt that fails back in its chat's composer, with its chip", async () => {
    selectBuy();
    fakeApi.respond("threads.prompt", () => {
      throw new Error("the agent went away");
    });
    show();
    press("Actions");
    type("make it calmer");
    key("Enter");
    await act(() => fakeApi.requested("threads.prompt"));
    await act(() => Promise.resolve());
    expect(useDrafts.getState().byThread.thread_1).toBe("make it calmer");
    expect(
      useAttachments.getState().byThread.thread_1?.map((c) => c.kind)
    ).toEqual(["node"]);
  });

  it("opens again holding a prompt no chat could be started for", async () => {
    fakeApi.respond("threads.create", () => {
      throw new Error("the server went away");
    });
    show();
    press("Actions");
    type("make the header calmer");
    key("Enter");
    await act(() => fakeApi.requested("threads.create"));
    await act(() => Promise.resolve());
    expect(field()?.value).toBe("make the header calmer");
    expect(
      document
        .querySelector('[role="option"][aria-selected="true"]')
        ?.getAttribute("data-command")
    ).toBe("ask");
  });

  it("leaves the Enter that ends an input method's composing to the method", () => {
    show();
    press("Actions");
    type("にほん");
    key("Enter", { isComposing: true });
    expect(field()).not.toBeNull();
    expect(fakeApi.calls.some((c) => c.method === "threads.create")).toBe(
      false
    );
  });

  it("leaves the Enter that ends composing to the method where it comes as a method's key", () => {
    show();
    press("Actions");
    type("にほん");
    // Safari: composing is over by this key, which carries the code of a key the method took.
    key("Enter", { keyCode: 229 });
    expect(field()).not.toBeNull();
    expect(fakeApi.calls.some((c) => c.method === "threads.create")).toBe(
      false
    );
  });

  it("closes on Escape from the ask's button too", () => {
    show();
    press("Actions");
    type("make it calmer");
    const send = document.querySelector<HTMLElement>(
      '[aria-label="Ask an agent"]'
    );
    act(() => {
      send?.focus();
      send?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
      );
    });
    expect(field()).toBeNull();
    expect(tools()).not.toBeNull();
  });

  it("gives the field the focus back once the chip's × takes the selection out", () => {
    selectBuy();
    show();
    press("Actions");
    press("Remove Buy");
    expect(document.activeElement).toBe(field());
  });
});

describe("the Actions bar from the keyboard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const focused = () =>
    document.activeElement?.getAttribute("aria-label") ??
    document.activeElement?.textContent;

  const caret = (at: number) => field()?.setSelectionRange(at, at);

  it("goes past the end of the field to where an ask goes and to its button, which Enter presses", async () => {
    openChat();
    useEditor.setState({ leftTab: "chat" });
    show();
    press("Actions");
    await settled();
    type("calmer");
    caret(2);
    await pressKey("ArrowRight");
    // Inside the text the arrow is the caret's.
    expect(document.activeElement).toBe(field());
    caret(6);
    await pressKey("ArrowRight");
    expect(focused()).toBe("Ask in: a new chat");
    await pressEnter();
    expect(focused()).toBe("Ask in: the open chat");
    await pressKey("ArrowRight");
    expect(focused()).toBe("Ask an agent");
    // The last one: the arrow does not go round to the field.
    await pressKey("ArrowRight");
    expect(focused()).toBe("Ask an agent");
    await pressEnter();
    await act(() => fakeApi.requested("threads.prompt"));
    expect(
      fakeApi.calls.find((c) => c.method === "threads.prompt")?.input
    ).toMatchObject({ text: "calmer", threadId: "thread_9" });
  });

  it("comes back to the field with the caret where the arrow left it, at the end of the text", async () => {
    show();
    press("Actions");
    await settled();
    type("calmer");
    caret(6);
    await pressKey("ArrowRight");
    expect(focused()).toBe("Ask an agent");
    await pressKey("ArrowLeft");
    expect(document.activeElement).toBe(field());
    expect(field()?.selectionStart).toBe(6);
  });

  it("stays in the field while there is nothing to ask", async () => {
    show();
    press("Actions");
    await settled();
    await pressKey("ArrowRight");
    expect(document.activeElement).toBe(field());
  });

  it("has All and Assets as one stop of Tab before the field, Enter showing the one the arrows reach", async () => {
    show();
    press("Actions");
    await settled();
    const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1]);
    expect(tabs.map((t) => t.getAttribute("aria-controls"))).toEqual([
      "action-list",
      "action-list",
    ]);
    act(() => tabs[0]?.focus());
    await pressKey("ArrowRight");
    expect(focused()).toBe("Assets");
    await pressEnter();
    expect(field()?.placeholder).toBe("Search components or ask an agent");
  });

  it("keeps the focus in the field when a tab is clicked with the pointer", async () => {
    show();
    press("Actions");
    await settled();
    pressWithPointer(document.querySelectorAll('[role="tab"]')[1] ?? null);
    expect(field()?.placeholder).toBe("Search components or ask an agent");
    expect(document.activeElement).toBe(field());
  });

  it("walks its list from the field alone: the list is no stop of Tab, though it scrolls", async () => {
    show();
    press("Actions");
    await settled();
    const list = document.querySelector("#action-list");
    // Read as written: a scroller's own `tabIndex` says nothing of the stop Chrome makes it.
    expect(list?.getAttribute("tabindex")).toBe("-1");
  });
});
