// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Thread } from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgents } from "../state/agents.ts";
import { addChip, nodeChip, useAttachments } from "../state/attachments.ts";
import { useCanvasPicks } from "../state/canvas-picks.ts";
import { useDocuments } from "../state/documents.ts";
import { type Selection, useEditor } from "../state/editor.ts";
import { showLeftPanel } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { AskAgent } from "./ask-agent.tsx";
import { ChatButton } from "./chat-button.tsx";
import { useWatchChatKey } from "./click-keys.ts";
import { HeldChatChrome } from "./selection-chrome.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);
vi.mock("../state/panels.ts", () => ({ showLeftPanel: vi.fn() }));
// Windows and Linux; the chat key, S, is the same on a Mac.
vi.mock("../lib/keys.ts", async (original) => ({
  ...(await original<typeof import("../lib/keys.ts")>()),
  isMac: false,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home";
const TITLE: Selection = { frame: HOME, nodeId: "title" };
const CTA: Selection = { frame: HOME, nodeId: "cta" };
const title = {
  id: "title",
  role: "heading",
  text: "Bikes",
  type: "text",
} as DesignNode;
const cta = {
  id: "cta",
  role: "paragraph",
  text: "Buy",
  type: "text",
} as DesignNode;
const root = {
  children: [title, cta],
  id: "root",
  type: "page",
} as unknown as DesignNode;

/** An element attached to chat `c1`'s next prompt. */
const attach = (selection: Selection, node: DesignNode) => {
  const chip = nodeChip(selection, node);
  if (chip) {
    addChip("c1", chip);
  }
};

const chat: Thread = {
  agentId: "claude-code",
  createdAt: 0,
  id: "c1",
  status: "idle",
  title: "Header",
  updatedAt: 0,
};

let mounted: Root;
let container: HTMLElement;

const render = (node: React.ReactNode) => act(() => mounted.render(node));

const button = () =>
  container.querySelector<HTMLButtonElement>(
    "button[aria-label$='chat'][aria-pressed]"
  );
/** The button's face: whether it is in the chat, lit, and its icon. */
const face = (within: ParentNode = container) => {
  const el = within.querySelector<HTMLElement>("[data-chat]");
  return el
    ? {
        icon: el.querySelector("svg")?.getAttribute("class")?.split(" ")[1],
        in: el.dataset.chat,
        lit: el.dataset.lit === "true",
      }
    : null;
};
const press = () => act(() => button()?.click());
const hover = (over: boolean) =>
  act(() => {
    button()?.dispatchEvent(
      new PointerEvent(over ? "pointerover" : "pointerout", { bubbles: true })
    );
  });
const inChat = (id = "c1") =>
  (useAttachments.getState().byThread[id] ?? []).map((c) =>
    c.kind === "node" ? c.nodeId : c.kind
  );

beforeEach(() => {
  fakeApi.reset();
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  useProject.setState({
    pages: [
      {
        canvas: "",
        file: "designs/home.page.json",
        id: HOME,
        name: "home",
        path: "home.page.json",
        route: "/",
      },
    ],
  });
  useDocuments.setState({ docs: { [HOME]: { doc: HOME, hash: "h", root } } });
  useEditor.setState({ canvas: "" });
  useAgents.setState({ current: "c1", threads: [chat], view: "thread" });
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  vi.mocked(showLeftPanel).mockReset();
  useAgents.setState({ current: null, threads: [], view: "list" });
  useAttachments.setState({ byThread: {} });
  useDocuments.setState({ docs: {} });
  useEditor.setState({ hover: null, rects: {}, selection: null });
  useProject.setState({ pages: [] });
});

describe("the selection's chat button (ADR 0184)", () => {
  it("is a speech bubble with a plus in the selection's colour, filled while the pointer is on it", () => {
    render(<ChatButton targets={[TITLE]} />);
    expect(button()?.getAttribute("aria-label")).toBe("Add to chat");
    expect(face()).toEqual({
      icon: "lucide-message-square-plus",
      in: "out",
      lit: false,
    });
    hover(true);
    expect(face()?.lit).toBe(true);
  });

  it("adds the selection to the open chat as chips, opening it with nothing sent", async () => {
    render(<ChatButton targets={[TITLE, CTA]} />);
    await act(async () => press());
    expect(inChat()).toEqual(["title", "cta"]);
    expect(showLeftPanel).toHaveBeenCalledWith({ chat: "c1" });
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("threads.prompt");
  });

  it("shows once it is in, a cross under the pointer, and a press takes it back out", async () => {
    render(<ChatButton targets={[TITLE]} />);
    await act(async () => press());
    expect(button()?.getAttribute("aria-label")).toBe("Remove from chat");
    expect(face()).toEqual({
      icon: "lucide-message-square-check",
      in: "in",
      lit: false,
    });
    hover(true);
    expect(face()).toEqual({
      icon: "lucide-message-square-x",
      in: "in",
      lit: true,
    });
    press();
    expect(inChat()).toEqual([]);
  });

  it("adds the rest of a selection that is partly in the chat", async () => {
    attach(TITLE, title);
    render(<ChatButton targets={[TITLE, CTA]} />);
    expect(face()?.in).toBe("out");
    await act(async () => press());
    expect(inChat()).toEqual(["title", "cta"]);
  });

  it("with no chat open, starts a new chat with the selection in it", async () => {
    useAgents.setState({ view: "list" });
    fakeApi.respond("threads.create", () => ({ ...chat, id: "c2" }) as never);
    render(<ChatButton targets={[TITLE]} />);
    await act(async () => press());
    await act(() => fakeApi.requested("threads.create"));
    expect(inChat("c2")).toEqual(["title"]);
  });
});

describe("the agent button's popover (ADR 0184)", () => {
  it("offers no Add to or Remove from the open chat", () => {
    render(
      <AskAgent
        onOpenChange={() => undefined}
        open
        subject="Bikes"
        targets={[TITLE]}
      />
    );
    expect(document.body.textContent).not.toContain("Add to");
    expect(document.body.textContent).not.toContain("Remove from");
  });
});

describe("S, the chat key, held over the canvas (ADR 0184, 0190)", () => {
  const Canvas = () => {
    useWatchChatKey();
    return <HeldChatChrome frameId={HOME} />;
  };
  const key = (
    type: "keydown" | "keyup",
    init: KeyboardEventInit = { code: "KeyS", key: "s" }
  ) =>
    act(() => {
      window.dispatchEvent(new KeyboardEvent(type, init));
    });

  beforeEach(() => {
    useEditor.setState({
      hover: { frame: HOME, nodeId: "cta" },
      rects: { [HOME]: { cta: { height: 20, width: 50, x: 10, y: 40 } } },
    });
  });

  it("draws the hovered element's chat button lit, gone once the key is let go", () => {
    render(<Canvas />);
    expect(face()).toBeNull();
    key("keydown");
    expect(face()).toEqual({
      icon: "lucide-message-square-plus",
      in: "out",
      lit: true,
    });
    key("keyup");
    expect(face()).toBeNull();
  });

  it("is not held with ⌘, Ctrl or Alt, nor by another key", () => {
    render(<Canvas />);
    key("keydown", { code: "KeyS", key: "s", metaKey: true });
    key("keydown", { code: "KeyS", ctrlKey: true, key: "s" });
    key("keydown", { ctrlKey: true, key: "Control" });
    expect(face()).toBeNull();
  });

  it("draws it no more once the window is left, the key's release never heard", () => {
    render(<Canvas />);
    key("keydown");
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    expect(face()).toBeNull();
  });

  it("draws the cross for an element already in the chat", () => {
    attach(CTA, cta);
    render(<Canvas />);
    key("keydown");
    expect(face()).toMatchObject({ icon: "lucide-message-square-x", in: "in" });
  });

  it("draws it while frames are picked as wholes, where the click still adds to the chat", () => {
    useCanvasPicks.setState({ ids: [HOME, "about"] });
    render(<Canvas />);
    key("keydown");
    expect(face()).toMatchObject({ in: "out", lit: true });
    useCanvasPicks.setState({ ids: [] });
  });

  it("is not lit by S typed in a field", () => {
    const field = document.createElement("input");
    document.body.append(field);
    render(<Canvas />);
    act(() => {
      field.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, code: "KeyS", key: "s" })
      );
    });
    expect(face()).toBeNull();
    field.remove();
  });

  it("leaves the one element selected to its own button", () => {
    useEditor.setState({ selection: CTA });
    render(<Canvas />);
    key("keydown");
    expect(face()).toBeNull();
  });
});
