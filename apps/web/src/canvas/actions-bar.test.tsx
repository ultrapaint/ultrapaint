// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useActions } from "../state/actions.ts";
import { useAgents } from "../state/agents.ts";
import { useBoard } from "../state/board.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useComponents } from "../state/components.ts";
import { useEditor } from "../state/editor.ts";
import { fakeApi } from "../testing/fake-api.ts";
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

const tools = () => document.querySelector('[role="toolbar"]');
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
  useActions.setState({ open: false, recent: [] });
  useEditor.setState({ also: [], canvas: "", selection: null });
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
    useAgents.setState({
      current: "thread_9",
      threads: [{ id: "thread_9", title: "Header spacing" } as never],
      view: "thread",
    });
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
});
