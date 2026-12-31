// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { RequestError } from "@ultrapaint/client-runtime/connection";
import type { ProjectInfo } from "@ultrapaint/contracts/project";
import type { Thread, ThreadItem } from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import { useAgents } from "../state/agents.ts";
import { useAttachments } from "../state/attachments.ts";
import { useDrafts } from "../state/drafts.ts";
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
    // A chat that chose no design skill, its own review not turned on (ADR 0019).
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

describe("a turn that is over", () => {
  const MINUTE = 60_000;
  const turn = (stopReason: "cancelled" | "end_turn"): ThreadItem[] => [
    { at: 0, attachments: [], id: "u1", kind: "user", text: "A pricing page" },
    {
      at: 1,
      content: [],
      id: "c1",
      kind: "tool",
      locations: [],
      status: "completed",
      title: "Read home",
      toolCallId: "c1",
    },
    { at: 2 * MINUTE, id: "a1", kind: "agent", text: "It is drawn." },
    {
      at: 3 * MINUTE,
      changedFiles: [],
      id: "e1",
      kind: "turn_end",
      stopReason,
    },
  ];

  it("says how long it took and in how many steps in one line, which opens them", async () => {
    await told(turn("end_turn"));
    const line = button("Took 3m · 1 step");
    expect(line?.getAttribute("aria-expanded")).toBe("false");
    expect(container.textContent).not.toContain("Read home");
    act(() => line?.click());
    expect(container.textContent).toContain("Read home");
  });

  it("says in the same line that it was stopped", async () => {
    await told(turn("cancelled"));
    expect(button("Stopped after 3m · 1 step")).toBeDefined();
  });

  it("leaves New chat in the panel's header", async () => {
    await told(turn("end_turn"));
    expect(
      container.querySelector("button[aria-label='New chat']")
    ).not.toBeNull();
  });
});

describe("a turn that failed (ADR 0019)", () => {
  const stopped = (error: string, items: ThreadItem[]) =>
    act(async () => {
      useAgents.setState({ threads: [{ ...thread, error, status: "error" }] });
      useAgents.setState({ items: { [thread.id]: items } });
      await Promise.resolve();
    });
  const asked = (attachments: string[] = []): ThreadItem => ({
    at: 0,
    attachments,
    id: "u1",
    kind: "user",
    text: "A pricing page",
  });
  const press = (name: string) =>
    act(async () => {
      button(name)?.click();
      await fakeApi.requested("threads.prompt");
    });
  const sent = () =>
    fakeApi.calls.filter((c) => c.method === "threads.prompt").at(-1)?.input;

  beforeEach(() => fakeApi.respond("threads.prompt", () => undefined));

  it("goes on with what the agent had begun", async () => {
    await stopped("The connection was lost.", [
      asked(),
      { at: 1, id: "a1", kind: "agent", text: "I’ll draw it." },
    ]);
    expect(container.querySelector("[role='alert']")?.textContent).toBe(
      "The agent stoppedThe connection was lost.Go on"
    );
    await press("Go on");
    expect(sent()).toEqual({
      attachments: [],
      text: "Go on from where you stopped.",
      threadId: thread.id,
    });
  });

  it("sends a prompt the agent never answered once more", async () => {
    await stopped("The connection was lost.", [asked()]);
    await press("Try again");
    expect(sent()).toMatchObject({ text: "A pricing page" });
  });

  it("opens a prompt with attachments in the composer, to attach them again", async () => {
    await stopped("The connection was lost.", [asked(["ref.png"])]);
    act(() => button("Edit and send again")?.click());
    expect(sent()).toBeUndefined();
    expect(useDrafts.getState().byThread[thread.id]).toBe("A pricing page");
  });

  it("brings a prompt's kept pictures back into the composer, once however often it is pressed", async () => {
    const asks = vi.fn((url: string) =>
      Promise.resolve(
        url.includes("gone.png")
          ? new Response(null, { status: 404 })
          : new Response(new Blob(["dots"], { type: "image/png" }))
      )
    );
    vi.stubGlobal("fetch", asks);
    const said = vi.spyOn(toast, "error");
    await stopped("The connection was lost.", [
      {
        ...asked(["notes.md", "ref.png", "old.png"]),
        pictures: [
          { attachment: 1, file: "kept.png" },
          { attachment: 2, file: "gone.png" },
        ],
      } as ThreadItem,
    ]);
    const chips = () => useAttachments.getState().byThread[thread.id] ?? [];
    const pressed = (times: number) =>
      act(async () => {
        button("Edit and send again")?.click();
        await vi.waitFor(() => {
          expect(asks).toHaveBeenCalledTimes(times * 2);
          expect(chips()).toHaveLength(1);
        });
      });
    await pressed(1);
    await pressed(2);
    expect(chips()).toMatchObject([
      { dataUrl: "data:image/png;base64,ZG90cw==", kind: "image" },
    ]);
    // The other one's file is gone, and the person is told to attach it again.
    expect(said).toHaveBeenCalledWith(
      "1 picture could not be brought back. Attach it again."
    );
    said.mockRestore();
    vi.unstubAllGlobals();
  });

  it("folds a long failure under Details", async () => {
    await stopped("one\ntwo", [asked()]);
    expect(container.textContent).not.toContain("two");
    act(() => button("Details")?.click());
    expect(container.textContent).toContain("two");
  });
});

const EARLIER_ROW = /^Earlier reviewWorking.*Open$/;
const LATER_ROW = /^Review copyWorking.*Open$/;

describe("chats a chat started (ADR 0002)", () => {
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

  it("lists under a turn the chats that turn started, where each stands, and opens one", async () => {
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
