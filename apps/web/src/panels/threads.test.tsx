// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { RequestError } from "@ultrapaint/client-runtime/connection";
import type { ProjectInfo } from "@ultrapaint/contracts/project";
import type { Thread, ThreadItem } from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgents } from "../state/agents.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { Threads } from "./threads.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);
// The composer is no part of what the chat shows of its transcript.
vi.mock("./thread-composer.tsx", () => ({ Composer: () => null }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const thread: Thread = {
  agentId: "claude-code",
  createdAt: 0,
  id: "t1",
  status: "idle",
  title: "Landing page",
  updatedAt: 0,
};

/** A new chat's first starter, in a folder whose settings were detected. */
const STARTER = "Check what Ultrapaint found";

let mounted: Root;
let container: HTMLElement;

const initial = useAgents.getState();

const button = (label: string) =>
  [...container.querySelectorAll("button")].find(
    (b) => b.textContent === label
  );

/** The thread's stream says its transcript, `items`, and that it is up to date. */
const told = (items: readonly ThreadItem[]) =>
  act(async () => {
    fakeApi.send("threads.follow", {
      items,
      kind: "snapshot",
      run: "run_1",
      sequence: 1,
      thread,
    });
    fakeApi.send("threads.follow", {
      kind: "synchronized",
      run: "run_1",
      sequence: 1,
    });
    await Promise.resolve();
  });

/** The thread's stream fails, as a transcript that cannot be read does. */
const failed = (error: RequestError) =>
  act(async () => {
    fakeApi.failStream("threads.follow", error);
    await Promise.resolve();
  });

const follows = () => fakeApi.started.length;

beforeEach(async () => {
  fakeApi.reset();
  fakeApi.respond("agents.list", () => []);
  fakeApi.respond("threads.list", () => [thread]);
  // Followed, and nothing said of it yet.
  fakeApi.respondStream("threads.follow", () => []);
  useAgents.setState(initial, true);
  useAgents.setState({ threads: [thread] });
  useProject.setState({
    error: null,
    info: {
      configured: true,
      name: "bike-shop",
      setup: "detected",
      storage: { mode: "ephemeral" },
    } as ProjectInfo,
  });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  // The chat opened from the list: its transcript is asked for, and not answered yet.
  await act(async () => {
    useAgents.getState().open(thread.id);
    mounted.render(<Threads />);
    await Promise.resolve();
  });
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
});

describe("a chat opened", () => {
  it("draws no starters while its transcript is read, and a new chat's once it is read empty", async () => {
    expect(container.textContent).toContain("Landing page");
    expect(button(STARTER)).toBeUndefined();
    await told([]);
    expect(button(STARTER)).toBeDefined();
  });

  it("says in place that its transcript didn’t load, and reads it again", async () => {
    await failed(new RequestError("internal", "the file is gone"));
    expect(button(STARTER)).toBeUndefined();
    expect(container.querySelector("[role='alert']")?.textContent).toBe(
      "The chat didn’t loadTry again"
    );
    const asked = follows();
    await act(async () => {
      button("Try again")?.click();
      await Promise.resolve();
    });
    expect(follows()).toBe(asked + 1);
    expect(container.textContent).not.toContain("The chat didn’t load");
    // Read this time: something was said.
    const said: ThreadItem = { at: 1, id: "1", kind: "agent", text: "Hello" };
    await told([said]);
    expect(container.textContent).toContain("Hello");
    expect(button(STARTER)).toBeUndefined();
  });
});

describe("a design run whose turn left a question", () => {
  const run = (answers: Record<string, string> | null): ThreadItem[] => [
    { at: 1, attachments: [], id: "u1", kind: "user", text: "A pricing page" },
    {
      at: 2,
      entries: [
        { content: "Outline", status: "completed" },
        { content: "Build Plans", status: "completed" },
      ],
      id: "p1",
      kind: "plan",
    },
    {
      answers,
      at: 3,
      id: "q1",
      kind: "question",
      questions: [{ id: "q", options: [], question: "Keep the sidebar?" }],
    },
    {
      at: 4,
      changedFiles: ["designs/pricing.page.json"],
      id: "e1",
      kind: "turn_end",
      stopReason: "end_turn",
    },
  ];

  it("says nothing waits in a chat whose turns are not reviewed", async () => {
    // A chat that chose no design skill, its own review not turned on (ADR 0095).
    act(() => useAgents.setState({ threads: [{ ...thread, skills: [] }] }));
    await told(run(null));
    expect(container.textContent).toContain("A pricing page");
    expect(container.textContent).not.toContain("Waits for your answers");
  });

  it("says its review waits for the answers, until they are given", async () => {
    await told(run(null));
    expect(container.textContent).toContain("Waits for your answers");
    await told(run({ q: "yes" }));
    expect(container.textContent).not.toContain("Waits for your answers");
  });
});

const EARLIER_ROW = /^Earlier reviewWorking.*Open$/;
const LATER_ROW = /^Review copyWorking.*Open$/;

describe("chats a chat started (ADR 0186)", () => {
  const sender = { threadId: "t0", title: "Pricing page" };
  const parent: Thread = { ...thread, id: "t0", title: "Pricing page" };
  const prompt = (from?: typeof sender): ThreadItem => ({
    at: 1,
    attachments: [],
    id: "u1",
    kind: "user",
    text: "Review the pricing page",
    ...(from && { from }),
  });
  const bubble = () =>
    [...container.querySelectorAll("[data-variant]")].find((b) =>
      b.textContent?.includes("Review the pricing page")
    );

  it("draws a prompt another chat sent apart from the person's, under the chat it came from", async () => {
    useAgents.setState({ threads: [thread, parent] });
    await told([prompt(sender)]);
    expect(container.textContent).toContain("FromPricing page");
    expect(bubble()?.getAttribute("data-variant")).toBe("outline");
  });

  it("opens the chat a prompt came from, from its title", async () => {
    useAgents.setState({ threads: [thread, parent] });
    await told([prompt(sender)]);
    await act(async () => {
      button("Pricing page")?.click();
      await Promise.resolve();
    });
    expect(useAgents.getState().current).toBe("t0");
  });

  it("draws the person's own prompt as theirs, with no sender", async () => {
    await told([prompt()]);
    expect(container.textContent).not.toContain("From");
    expect(bubble()?.getAttribute("data-variant")).toBe("secondary");
  });

  it("names a sender that was deleted, with nothing to open", async () => {
    await told([prompt(sender)]);
    expect(container.textContent).toContain("FromPricing page");
    expect(button("Pricing page")).toBeUndefined();
  });

  it("lists in a turn's card the chats that turn started, where each stands, and opens one", async () => {
    const child = (id: string, title: string, at: number): Thread => ({
      ...thread,
      createdAt: at,
      id,
      startedBy: { threadId: thread.id, title: thread.title },
      status: "running",
      summary: { since: at, text: "", waiting: false },
      title,
    });
    useAgents.setState({
      threads: [
        thread,
        child("c1", "Review copy", 2),
        // Started by an earlier turn of the same chat: that turn lists it.
        child("c0", "Earlier review", 0.5),
      ],
    });
    await told([
      { at: 0, attachments: [], id: "u0", kind: "user", text: "Before" },
      {
        at: 0.8,
        changedFiles: [],
        id: "e0",
        kind: "turn_end",
        stopReason: "end_turn",
      },
      {
        at: 1,
        attachments: [],
        id: "u1",
        kind: "user",
        text: "Ask another chat",
      },
    ]);
    const lists = container.querySelectorAll(
      "[aria-label='Chats this turn started']"
    );
    // Each row: its title, where it stands (with how long it has worked), and Open.
    const rows = [...lists].map((l) => l.textContent ?? "");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(EARLIER_ROW);
    expect(rows[1]).toMatch(LATER_ROW);
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>("[aria-label='Open Review copy']")
        ?.click();
      await Promise.resolve();
    });
    expect(useAgents.getState().current).toBe("c1");
  });
});
