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

/** A chat started from this one. */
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

describe("a prompt's pictures (ADR 0019)", () => {
  const sent: ThreadItem = {
    at: 1,
    attachments: ["notes.md", "wide.png", "tall.png", "old.png"],
    id: "u1",
    kind: "user",
    pictures: [
      { attachment: 1, file: "a.png" },
      { attachment: 2, file: "b.png" },
    ],
    text: "Like these",
  };
  const list = (name: string) =>
    [
      ...container.querySelectorAll(`[aria-label='${name}'] > li`),
    ] as HTMLElement[];
  const names = () =>
    list("Pictures").map((li) => li.querySelector("img")?.alt);
  const dialog = () => document.querySelector("[role='dialog']");
  const press = (label: string) =>
    act(() =>
      document
        .querySelector<HTMLButtonElement>(`button[aria-label='${label}']`)
        ?.click()
    );

  it("are shown, and what has no picture is named", () => {
    draw(sent);
    expect(names()).toEqual(["wide.png", "tall.png"]);
    expect(list("Attached").map((li) => li.textContent)).toEqual([
      "notes.md",
      "old.png",
    ]);
  });

  it("whose file is gone is named instead", () => {
    draw(sent);
    act(() => {
      container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(names()).toEqual(["tall.png"]);
    expect(list("Attached").map((li) => li.textContent)).toEqual([
      "notes.md",
      "wide.png",
      "old.png",
    ]);
  });

  it("open large, the others of the prompt a press or an arrow key away", () => {
    draw(sent);
    press("Open wide.png");
    expect(dialog()?.textContent).toContain("1 of 2");
    expect(dialog()?.querySelector("img")?.alt).toBe("wide.png");
    press("Next picture");
    expect(dialog()?.querySelector("img")?.alt).toBe("tall.png");
    act(() => {
      dialog()?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "ArrowLeft" })
      );
    });
    expect(dialog()?.querySelector("img")?.alt).toBe("wide.png");
  });

  it("say so where one cannot be loaded large, and the others still open", () => {
    draw(sent);
    press("Open wide.png");
    act(() => {
      dialog()?.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(dialog()?.textContent).toContain("could not be loaded");
    press("Next picture");
    expect(dialog()?.querySelector("img")?.alt).toBe("tall.png");
  });
});
