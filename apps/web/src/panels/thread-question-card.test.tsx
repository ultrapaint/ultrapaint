// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { Thread } from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuestionItem } from "../lib/answers.ts";
import { pickByNumber } from "../lib/pick-by-number.ts";
import { useAgents } from "../state/agents.ts";
import { useAnswers } from "../state/answers.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { QuestionCard, QuestionRecord } from "./thread-question-card.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const thread: Thread = {
  agentId: "claude-code",
  createdAt: 0,
  id: "t1",
  status: "running",
  title: "Pricing",
  updatedAt: 0,
};

/** One question with options, the agent waiting on it within its turn. */
const PLAN: QuestionItem = {
  answers: null,
  at: 1,
  elicitation: { message: "The agent asks" },
  id: "ask1",
  kind: "question",
  questions: [
    {
      id: "plan",
      options: [
        { id: "free", label: "Free" },
        { id: "pro", label: "Pro" },
      ],
      question: "Which plan leads?",
    },
  ],
};

/** Two questions, the second to type. */
const TWO: QuestionItem = {
  ...PLAN,
  questions: [
    ...PLAN.questions,
    { id: "why", optional: true, options: [], question: "Why that one?" },
  ],
};

let mounted: Root;
let container: HTMLElement;

beforeEach(() => {
  fakeApi.reset();
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useAnswers.setState({ drafts: {} });
  useAgents.setState({ items: {} });
});

const show = (item: QuestionItem, last = true, shown = thread) =>
  act(() =>
    mounted.render(<QuestionCard item={item} last={last} thread={shown} />)
  );

const button = (name: string) =>
  [...container.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(name)
  );
const picked = () =>
  [...container.querySelectorAll("[aria-pressed='true']")].map(
    (b) => b.textContent
  );
const field = () =>
  container.querySelector<HTMLTextAreaElement>(
    "textarea[aria-label='Your answer']"
  );

const press = (el: Element | null | undefined, key: string, held = {}) =>
  act(() => {
    el?.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...held,
      })
    );
  });

const typed = (text: string) => {
  const set = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value"
  )?.set;
  act(() => {
    const el = field();
    set?.call(el, text);
    el?.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const answersSent = () =>
  fakeApi.calls.find((c) => c.method === "threads.answer")?.input;

describe("an agent's questions, answered where they were asked (ADR 0019)", () => {
  it("takes a number pressed in the empty composer as the option, with the focus", () => {
    useAgents.setState({ items: { t1: [PLAN] } });
    show(PLAN);
    const key = { altKey: false, ctrlKey: false, metaKey: false };
    act(() => {
      expect(pickByNumber({ ...key, key: "2" }, "t1")).toBe(true);
    });
    expect(picked()).toEqual(["2Pro"]);
    expect(document.activeElement).toBe(button("Pro"));
    // No such option, or not a number alone: it is typed.
    expect(pickByNumber({ ...key, key: "7" }, "t1")).toBe(false);
    expect(pickByNumber({ ...key, key: "b" }, "t1")).toBe(false);
    expect(pickByNumber({ ...key, key: "2", metaKey: true }, "t1")).toBe(false);
  });

  it("puts the caret in the last row by its number, from the card and from the composer", () => {
    show(PLAN);
    press(button("Free"), "3");
    expect(document.activeElement).toBe(field());
    act(() => field()?.blur());
    useAgents.setState({ items: { t1: [PLAN] } });
    const key = { altKey: false, ctrlKey: false, key: "3", metaKey: false };
    act(() => {
      expect(pickByNumber(key, "t1")).toBe(true);
    });
    expect(document.activeElement).toBe(field());
  });

  it("picks an option by its number, and Enter on it sends", async () => {
    show(PLAN);
    press(button("Free"), "2");
    expect(picked()).toEqual(["2Pro"]);
    press(button("Pro"), "1");
    expect(picked()).toEqual(["1Free"]);
    await act(async () => {
      button("Free")?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })
      );
      await fakeApi.requested("threads.answer");
    });
    expect(answersSent()).toEqual({
      answers: { plan: "free" },
      itemId: "ask1",
      threadId: "t1",
    });
  });

  it("is one Tab stop for its options, the arrows moving between them", () => {
    show(PLAN);
    act(() => button("Free")?.focus());
    press(button("Free"), "ArrowDown");
    expect(document.activeElement).toBe(button("Pro"));
    expect(button("Free")?.tabIndex).toBe(-1);
    press(button("Pro"), "ArrowDown");
    expect(document.activeElement).toBe(button("Free"));
    expect(picked()).toEqual([]);
  });

  it("takes an answer typed instead, on a question with only options, no option picked then", async () => {
    show(PLAN);
    act(() => button("Pro")?.click());
    typed("The one for schools");
    expect(picked()).toEqual([]);
    await act(async () => {
      button("Send")?.click();
      await fakeApi.requested("threads.answer");
    });
    expect(answersSent()).toMatchObject({
      answers: { plan: "The one for schools" },
    });
  });

  it("asks one question at a time, and keeps an answer when going back to it", () => {
    show(TWO);
    expect(container.textContent).toContain("1 of 2");
    expect(button("Next")?.disabled).toBe(true);
    act(() => button("Pro")?.click());
    act(() => button("Next")?.click());
    expect(container.textContent).toContain("Why that one? (optional)");
    expect(button("Send")?.disabled).toBe(false);
    act(() => button("Previous")?.click());
    expect(picked()).toEqual(["2Pro"]);
  });

  it("goes on with ⌘Enter from the field too", async () => {
    show(PLAN);
    typed("Neither");
    await act(async () => {
      field()?.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          key: "Enter",
          metaKey: true,
        })
      );
      await fakeApi.requested("threads.answer");
    });
    expect(answersSent()).toMatchObject({ answers: { plan: "Neither" } });
  });

  it("is skipped only while the agent waits on it: a restart let it go, so its answer is a prompt", () => {
    show(PLAN);
    expect(button("Skip")).toBeDefined();
    show({ ...PLAN, restartedAt: 2 });
    expect(button("Skip")).toBeUndefined();
  });

  it("is a line with Answer once the person went on without it", () => {
    show({ ...PLAN, elicitation: undefined }, false, {
      ...thread,
      status: "idle",
    });
    expect(container.textContent).toBe("Which plan leads?Answer");
    act(() => button("Answer")?.click());
    expect(button("Pro")).toBeDefined();
  });
});

describe("questions no longer waiting (ADR 0019)", () => {
  const record = (item: QuestionItem) =>
    act(() => mounted.render(<QuestionRecord item={item} />));

  it("keep each question with its answer under it, and say which was skipped", () => {
    record({ ...TWO, answers: { plan: "pro" } });
    expect(
      [...container.querySelectorAll("dt, dd")].map((el) => el.textContent)
    ).toEqual(["Which plan leads?", "Pro", "Why that one?", "Skipped"]);
  });

  it("are one line that says how they ended when none was answered", () => {
    record({ ...PLAN, outcome: "declined" });
    expect(container.textContent).toBe("SkippedWhich plan leads?");
    record({ ...TWO, outcome: "cancelled" });
    expect(container.textContent).toBe("No longer asked2 questions");
  });

  it("say when the answers may not have reached the agent, and what to do", () => {
    record({ ...PLAN, answers: { plan: "pro" }, outcome: "undelivered" });
    expect(container.textContent).toContain("Delivery not confirmed");
    expect(container.textContent).toContain("Pro");
    expect(container.textContent).toContain("Say them again in the chat.");
  });
});
