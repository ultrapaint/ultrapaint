// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { Thread, ThreadItem } from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgents } from "../state/agents.ts";
import { showLeftPanel } from "../state/panels.ts";
import { Item } from "./thread-transcript.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);
vi.mock("../state/panels.ts", () => ({ showLeftPanel: vi.fn() }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** The chat a Fresh round was sent to from this one. */
const fresh: Thread = {
  agentId: "claude-code",
  createdAt: 0,
  id: "t_fresh",
  queued: [],
  status: "running",
  title: "Variations of Home",
  updatedAt: 0,
};

const line: ThreadItem = {
  at: 1,
  chat: fresh.id,
  id: "i1",
  kind: "status",
  text: "Variations of Home in a new chat",
};

let mounted: Root;
let container: HTMLElement;

const draw = (item: ThreadItem) =>
  act(() =>
    mounted.render(<Item item={item} streaming={false} threadId="t1" />)
  );

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useAgents.setState({ threads: [] });
  vi.mocked(showLeftPanel).mockReset();
});

describe("a status line naming a chat (ADR 0021)", () => {
  it("opens the chat it names", () => {
    useAgents.setState({ threads: [fresh] });
    draw(line);
    const link = container.querySelector("button");
    expect(link?.textContent).toBe("Variations of Home in a new chat");
    act(() => link?.click());
    expect(showLeftPanel).toHaveBeenCalledWith({ chat: fresh.id });
  });

  it("is plain text once the chat is gone", () => {
    draw(line);
    expect(container.querySelector("button")).toBeNull();
    expect(container.textContent).toBe("Variations of Home in a new chat");
  });
});
