// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { RequestError } from "@ultrapaint/client-runtime/connection";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Skill } from "@ultrapaint/contracts/skills";
import type {
  QueuedPrompt,
  Thread,
  ThreadItem,
} from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAgents } from "../state/agents.ts";
import { useAnswers } from "../state/answers.ts";
import { type Chip, useAttachments } from "../state/attachments.ts";
import { useDocuments } from "../state/documents.ts";
import { useDrafts } from "../state/drafts.ts";
import { useEditor } from "../state/editor.ts";
import { showLeftPanel } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import { useQueuedEdits } from "../state/queued-edit.ts";
import { useSendKey } from "../state/send-key.ts";
import { useSkills } from "../state/skills.ts";
import { useSlashCommands } from "../state/slash-commands.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { promptIn, promptRead, typedIn, typedOver } from "../testing/prompt.ts";
import { Composer } from "./thread-composer.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const queued: QueuedPrompt = {
  at: 1,
  attachments: [
    { dataUrl: "data:image/png;base64,AAAA", kind: "image", name: "ref.png" },
  ],
  id: "q1",
  text: "Make the header taller",
};

/** A thread whose agent works, with one prompt waiting for the turn to end. */
const thread: Thread = {
  agentId: "claude-code",
  createdAt: 0,
  id: "t1",
  queued: [queued],
  status: "running",
  title: "Landing page",
  updatedAt: 0,
};

let mounted: Root;
let container: HTMLElement;

const prompt = () => promptIn(container);

/** Types `text` in the composer, as the browser does: the field's value, then its input event. */
const type = (text: string) => act(() => typedOver(prompt(), text));

beforeEach(() => {
  fakeApi.reset();
  fakeApi.respond("commands.list", () => []);
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  act(() => mounted.render(<Composer thread={thread} />));
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useAttachments.setState({ byThread: {} });
  useDrafts.setState({ byThread: {} });
  useSlashCommands.setState({ commands: [], loaded: false });
  useSkills.setState({ loaded: false, skills: [] });
  useAgents.setState({ current: null, items: {}, view: "list" });
  useAnswers.setState({ drafts: {} });
  useSendKey.setState({ followUp: "steer", sendKey: "enter" });
  useQueuedEdits.setState({ byThread: {} });
  useDocuments.setState({ docs: {} });
  useEditor.setState({ selection: null });
  useProject.setState({ pages: [] });
  localStorage.clear();
});

/** The design skill the tool ships, on as the project's default. */
const designSkill: Skill = {
  enabled: true,
  name: "ultrapaint",
  source: "built-in",
  summary: "Interface design rules",
  text: "# Ultrapaint",
  title: "Ultrapaint",
};

/** The thread with no turn running, where Send sends at once. */
const idle: Thread = { ...thread, queued: [], status: "idle" };

/** Draws `shown` in place of what is on screen, as opening another chat does. */
const show = (shown: Thread) => {
  act(() => mounted.unmount());
  mounted = createRoot(container);
  act(() => mounted.render(<Composer thread={shown} />));
};

const sendButton = () =>
  container.querySelector<HTMLButtonElement>("button[aria-label='Send']");

/** A key pressed in the prompt, with what is held. */
const pressWith = (key: string, held: Partial<KeyboardEventInit> = {}) =>
  act(() => {
    prompt()?.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...held,
      })
    );
  });

/** What the composer's last prompt said of where it goes while the agent works. */
const lastFollowUp = () => {
  const input = fakeApi.calls.findLast((c) => c.method === "threads.prompt")
    ?.input as { followUp?: string } | undefined;
  return input?.followUp;
};

describe("the message box's paint (ADR 0019)", () => {
  const paint = (moment: string) =>
    container.querySelector(`[data-work-paint="${moment}"]`);

  it("moves while the agent works, and leaves while the person types", () => {
    expect(paint("work")?.parentElement?.className).toContain("opacity-60");
    type("and the footer");
    expect(paint("work")?.parentElement?.className).toContain("opacity-0");
  });

  it("is not there at rest, and passes once as a message is sent", async () => {
    show(idle);
    expect(container.querySelector("[data-work-paint]")).toBeNull();
    type("Make the header taller");
    await act(async () => {
      pressWith("Enter");
      await Promise.resolve();
    });
    expect(paint("send")).not.toBeNull();
    expect(paint("work")).toBeNull();
  });
});

describe("a prompt sent while the agent works (ADR 0019)", () => {
  it("goes into the turn on Enter, and waits in the queue on ⌘Enter", async () => {
    type("and the footer shorter");
    await act(async () => {
      pressWith("Enter");
      await fakeApi.requested("threads.prompt");
    });
    expect(lastFollowUp()).toBe("steer");
    type("then the header");
    await act(async () => {
      pressWith("Enter", { metaKey: true });
      await fakeApi.requested("threads.prompt", 2);
    });
    expect(lastFollowUp()).toBe("queue");
  });

  it("queues on Enter, and goes into the turn on ⌘Enter, once Queue is chosen", async () => {
    act(() => useSendKey.getState().setFollowUp("queue"));
    type("and the footer shorter");
    await act(async () => {
      pressWith("Enter");
      await fakeApi.requested("threads.prompt");
    });
    expect(lastFollowUp()).toBe("queue");
    type("then the header");
    await act(async () => {
      pressWith("Enter", { ctrlKey: true });
      await fakeApi.requested("threads.prompt", 2);
    });
    expect(lastFollowUp()).toBe("steer");
  });

  it("is tried again the way it was sent", async () => {
    let sends = 0;
    fakeApi.respond("threads.prompt", () => {
      sends += 1;
      return sends === 1
        ? Promise.reject(new RequestError("internal", "The agent is gone"))
        : Promise.resolve(undefined as never);
    });
    type("then the header");
    await act(async () => {
      pressWith("Enter", { metaKey: true });
      await fakeApi.requested("threads.prompt");
    });
    await act(async () => {
      [...container.querySelectorAll("button")]
        .find((b) => b.textContent === "Try again")
        ?.click();
      await fakeApi.requested("threads.prompt", 2);
    });
    expect(lastFollowUp()).toBe("queue");
  });

  it("says on its button what Enter does", () => {
    type("and the footer shorter");
    expect(
      container.querySelector("button[aria-label='Send now']")
    ).not.toBeNull();
    act(() => useSendKey.getState().setFollowUp("queue"));
    expect(
      container.querySelector("button[aria-label='Queue']")
    ).not.toBeNull();
  });

  it("waits in the queue while the agent is being stopped, and says so", async () => {
    show({ ...thread, status: "cancelling" });
    type("and the footer shorter");
    expect(
      container.querySelector("button[aria-label='Queue']")
    ).not.toBeNull();
    await act(async () => {
      pressWith("Enter");
      await fakeApi.requested("threads.prompt");
    });
    expect(lastFollowUp()).toBe("queue");
  });

  it("goes as any prompt once the agent is done", async () => {
    show(idle);
    type("Make the header taller");
    await act(async () => {
      pressWith("Enter");
      await fakeApi.requested("threads.prompt");
    });
    expect(lastFollowUp()).toBeUndefined();
  });
});

describe("the queue's keys in an empty composer", () => {
  it("edits the last queued prompt on ⌥↑", async () => {
    fakeApi.respond("threads.editQueued", () => queued);
    await act(async () => {
      pressWith("ArrowUp", { altKey: true });
      await fakeApi.requested("threads.editQueued");
    });
    expect(fakeApi.calls.at(-1)?.input).toEqual({
      edit: { action: "start" },
      id: "q1",
      threadId: "t1",
    });
  });

  it("sends the first queued prompt now on ⌘⇧Enter", async () => {
    await act(async () => {
      pressWith("Enter", { metaKey: true, shiftKey: true });
      await fakeApi.requested("threads.sendQueued");
    });
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("threads.prompt");
  });
});

describe("the composer's draft", () => {
  it("stays when the chat is left and opened again", () => {
    type("make the header taller and");
    show(thread);
    expect(promptRead(container)).toBe("make the header taller and");
  });

  it("takes a draft asked for with the caret at its end, to type on", () => {
    useAgents.setState({ current: thread.id, view: "thread" });
    act(() => {
      showLeftPanel({ chat: thread.id, draft: "Design a new page for " });
    });
    const field = prompt();
    expect(promptRead(container)).toBe("Design a new page for ");
    expect(document.activeElement).toBe(field);
    act(() => typedIn(field, "plants"));
    expect(promptRead(container)).toBe("Design a new page for plants");
  });
});

describe("a selection that was not added (ADR 0019)", () => {
  it("shows no chip in the composer, and goes with no prompt", async () => {
    const root = {
      children: [{ id: "cta", text: "Buy", type: "text" }],
      id: "root",
      type: "page",
    } as unknown as DesignNode;
    useProject.setState({
      pages: [
        {
          canvas: "",
          file: "designs/home.page.json",
          id: "home",
          name: "home",
          path: "home.page.json",
          route: "/",
        },
      ],
    });
    useDocuments.setState({ docs: { home: { doc: "home", hash: "h", root } } });
    useEditor.setState({ selection: { frame: "home", nodeId: "cta" } });
    show(idle);
    expect(container.querySelector("[data-slot='chip'], .border-dashed")).toBe(
      null
    );
    expect(container.textContent).not.toContain("Buy");
    type("Make it calmer");
    await act(async () => {
      pressWith("Enter");
      await fakeApi.requested("threads.prompt");
    });
    const sent = fakeApi.calls.findLast((c) => c.method === "threads.prompt")
      ?.input as { attachments?: readonly unknown[] } | undefined;
    expect(sent?.attachments ?? []).toEqual([]);
  });
});

describe("Send", () => {
  it("sends the prompt as typed, with the page it attaches, however it asks for takes (ADR 0021)", async () => {
    const home: Chip = {
      file: "designs/home.page.json",
      kind: "page",
      name: "Home",
      pageId: "home",
    };
    act(() => useAttachments.setState({ byThread: { [idle.id]: [home] } }));
    show(idle);
    type("Give me 3 fresh variations of this page");
    await act(async () => {
      pressWith("Enter");
      await fakeApi.requested("threads.prompt");
    });
    const sent = fakeApi.calls.filter((c) => c.method === "threads.prompt");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.input).toMatchObject({
      text: "Give me 3 fresh variations of this page",
      threadId: idle.id,
    });
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("threads.create");
  });

  it("with nothing typed sends nothing and puts the caret in the prompt", () => {
    show(idle);
    act(() => sendButton()?.click());
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("threads.prompt");
    expect(document.activeElement).toBe(prompt());
  });

  it("says over the composer why a prompt didn't go, keeps it, and tries again", async () => {
    show(idle);
    let sends = 0;
    fakeApi.respond("threads.prompt", () => {
      sends += 1;
      return sends === 1
        ? Promise.reject(new RequestError("internal", "The agent is gone"))
        : Promise.resolve(undefined as never);
    });
    type("Make the header taller");
    await act(async () => {
      sendButton()?.click();
      await fakeApi.requested("threads.prompt");
    });
    const alert = container.querySelector("[role='alert']");
    expect(alert?.textContent).toContain("The agent is gone");
    // Right over the composer, which stays where it was.
    expect(
      container.querySelector("[data-composer-stack]")?.previousElementSibling
    ).toBe(alert);
    expect(promptRead(container)).toBe("Make the header taller");
    await act(async () => {
      [...(alert?.querySelectorAll("button") ?? [])]
        .find((b) => b.textContent === "Try again")
        ?.click();
      await fakeApi.requested("threads.prompt", 2);
    });
    expect(container.querySelector("[role='alert']")).toBeNull();
    expect(promptRead(container)).toBe("");
  });
});

describe("Force stop", () => {
  const forceStop = () =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "Force stop"
    );

  it("is offered only once the agent has not confirmed a stop", () => {
    expect(forceStop()).toBeUndefined();
    show({ ...thread, status: "cancelling" });
    expect(forceStop()).toBeUndefined();
    show({ ...thread, status: "unresponsive" });
    expect(container.querySelector("[role='status']")?.textContent).toContain(
      "isn't responding"
    );
    expect(forceStop()).toBeDefined();
  });

  it("asks the server to force stop the turn", async () => {
    fakeApi.respond("threads.forceStop", () => undefined);
    show({ ...thread, status: "unresponsive" });
    await act(async () => {
      forceStop()?.click();
      await fakeApi.requested("threads.forceStop");
    });
    expect(
      fakeApi.calls.find((c) => c.method === "threads.forceStop")?.input
    ).toEqual({ threadId: "t1" });
  });
});

/** The review's row in the model menu: its name, then its level. */
const REVIEW_ROW_RE = /^Review./;

/** The labels of the buttons under `selector`, up to their colon. */
const buttonNames = (selector: string) =>
  [...container.querySelectorAll<HTMLButtonElement>(selector)].map(
    (b) => b.getAttribute("aria-label")?.split(":")[0]
  );

describe("the composer's bar", () => {
  it("has Attach at its start, then the model and Send at its end", () => {
    show(idle);
    expect(buttonNames("[data-composer] button[aria-label]")).toEqual([
      "Attach",
      "Agent and model",
      "Send",
    ]);
  });

  /** The menu the model button opens, read as its rows. */
  const openMenu = async (label: string) => {
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>(`button[aria-label^='${label}']`)
        ?.click();
      await Promise.resolve();
    });
    return [...document.querySelectorAll("[role^='menuitem']")].map(
      (row) => row.textContent
    );
  };
  const skill = (name: string, enabled = false): Skill => ({
    enabled,
    file: `.claude/skills/${name}/SKILL.md`,
    name,
    source: "project",
    summary: `What ${name} does`,
    text: `# ${name}`,
    title: name,
  });

  it("keeps the chat's skills and review in the model's menu, each with its value (ADR 0021)", async () => {
    act(() => useSkills.setState({ loaded: true, skills: [designSkill] }));
    show(idle);
    const rows = await openMenu("Agent and model");
    expect(rows.slice(-2)).toEqual([
      "SkillsUltrapaint",
      expect.stringMatching(REVIEW_ROW_RE),
    ]);
  });

  it("names the skills beside Attach once they are not the project's, and lists them a line each", async () => {
    act(() =>
      useSkills.setState({
        loaded: true,
        skills: [designSkill, skill("voice", true), skill("grilling")],
      })
    );
    show({ ...idle, skills: ["ultrapaint", "grilling"] });
    expect(buttonNames("[data-composer] button[aria-label]")).toContain(
      "Skills"
    );
    const trigger = container.querySelector("button[aria-label^='Skills']");
    expect(trigger?.getAttribute("aria-label")).toBe(
      "Skills: Ultrapaint +1, changed for this chat"
    );
    expect(await openMenu("Skills")).toEqual(
      expect.arrayContaining(["UltrapaintDefault", "voiceDefault"])
    );
  });

  it("names the review beside Attach once it is not the project's, but not where no design skill already says so", () => {
    act(() => useSkills.setState({ loaded: true, skills: [designSkill] }));
    show({ ...idle, review: { on: false } });
    expect(
      container.querySelector("button[aria-label^='Review']")?.textContent
    ).toBe("No review");
    show({ ...idle, review: { on: false }, skills: [] });
    expect(buttonNames("[data-composer] button[aria-label]")).toEqual([
      "Attach",
      "Skills",
      "Agent and model",
      "Send",
    ]);
  });

  it("offers neither in a chat that writes the code", async () => {
    act(() => useSkills.setState({ loaded: true, skills: [designSkill] }));
    show({ ...idle, purpose: "implement", review: { on: false } });
    expect(buttonNames("[data-composer] button[aria-label]")).toEqual([
      "Attach",
      "Agent and model",
      "Send",
    ]);
    const rows = await openMenu("Agent and model");
    expect(rows.some((r) => r?.startsWith("Skills"))).toBe(false);
  });
});

/**
 * Claude's AskUserQuestion as the server draws it from claude-agent-acp's form: one question,
 * options only, the agent waiting on the answer within its turn.
 */
const navbarGap: ThreadItem = {
  answers: null,
  at: 1,
  elicitation: {
    message: "A spacing check says the navbar (search) sits close to the panel",
  },
  id: "ask1",
  kind: "question",
  questions: [
    {
      id: "question_0",
      optional: true,
      options: [
        { id: "Add a rule under navbar (Recommended)", label: "Add a rule" },
        { id: "Leave as is", label: "Leave as is" },
      ],
      question: "Navbar gap",
    },
  ],
};

describe("the composer while the agent asks (ADR 0003)", () => {
  beforeEach(() => {
    useAgents.setState({ items: { t1: [navbarGap] } });
    show({ ...thread, queued: [] });
  });

  it("stays free for a prompt, and says the answer has its own place", () => {
    expect(prompt()).not.toBeNull();
    expect(
      container.querySelector("[aria-placeholder], [data-placeholder]")
        ?.outerHTML ?? container.innerHTML
    ).toContain("Answer above, or say something else…");
  });

  it("sends a prompt into the turn, then lets the question go", async () => {
    fakeApi.respond("threads.prompt", () => undefined);
    act(() => useSendKey.getState().setFollowUp("queue"));
    type("Never mind the gap, make it 8px");
    await act(async () => {
      pressWith("Enter");
      await fakeApi.requested("threads.decline");
    });
    expect(lastFollowUp()).toBe("steer");
    expect(
      fakeApi.calls
        .map((c) => c.method)
        .filter((m) => m === "threads.prompt" || m === "threads.decline")
    ).toEqual(["threads.prompt", "threads.decline"]);
    expect(
      fakeApi.calls.find((c) => c.method === "threads.decline")?.input
    ).toEqual({ itemId: "ask1", threadId: "t1" });
  });
});
