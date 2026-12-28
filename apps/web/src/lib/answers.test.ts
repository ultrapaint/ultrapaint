import type { ThreadItem } from "@ultrapaint/contracts/threads";
import { describe, expect, it } from "vitest";
import {
  type AnswerDraft,
  answeredWell,
  answerOf,
  endOf,
  holdingQuestionOf,
  type QuestionItem,
  type QuestionOf,
  waitsForPerson,
} from "./answers.ts";

const draft = (d: Partial<AnswerDraft> = {}): AnswerDraft => ({
  busy: false,
  other: {},
  picked: {},
  step: 0,
  ...d,
});

const choice: QuestionOf = {
  id: "q",
  options: [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
  ],
  question: "Which?",
};

const card = (id: string, rest: Partial<QuestionItem> = {}): QuestionItem => ({
  answers: null,
  at: 0,
  id,
  kind: "question",
  questions: [choice],
  ...rest,
});

const asked = { elicitation: { message: "The agent asks" } };

describe("the questions an agent holds its turn for (ADR 0003)", () => {
  it("are the oldest still waiting, whatever was answered or let go before", () => {
    const items: ThreadItem[] = [
      card("answered", { ...asked, answers: { q: "a" } }),
      card("declined", { ...asked, outcome: "declined" }),
      card("repeated", {
        ...asked,
        outcome: "cancelled",
        settled: { at: 2, how: "repeated" },
      }),
      card("live", asked),
      card("later", asked),
    ];
    expect(holdingQuestionOf(items)?.id).toBe("live");
  });

  it("are none whose answers go as a prompt: asked past the turn, or let go by a restart", () => {
    expect(holdingQuestionOf([card("prompt")])).toBeNull();
    expect(
      holdingQuestionOf([card("restarted", { ...asked, restartedAt: 2 })])
    ).toBeNull();
  });
});

describe("a question's answer", () => {
  it("is what was typed, over what was picked, on any question with options (ADR 0003)", () => {
    const d = draft({ other: { q: " mine " }, picked: { q: "a" } });
    expect(answerOf(d, choice)).toBe("mine");
    expect(answeredWell(draft({ other: { q: "mine" } }), choice)).toBe(true);
  });

  it("ignores typing only on a question that says an option alone answers it", () => {
    const closed = { ...choice, allowOther: false };
    const d = draft({ other: { q: "mine" }, picked: { q: "a" } });
    expect(answerOf(d, closed)).toBe("a");
  });

  it("is missing until given, unless the question is optional", () => {
    expect(answeredWell(draft(), choice)).toBe(false);
    expect(answeredWell(draft(), { ...choice, optional: true })).toBe(true);
    expect(answeredWell(draft({ picked: { q: [] } }), choice)).toBe(false);
  });

  it("must be a number where a number is asked", () => {
    const amount: QuestionOf = {
      id: "q",
      options: [],
      question: "How many?",
      value: "integer",
    };
    expect(answeredWell(draft({ other: { q: "2.5" } }), amount)).toBe(false);
    expect(answeredWell(draft({ other: { q: "3" } }), amount)).toBe(true);
  });
});

describe("how questions without an answer ended (ADR 0019)", () => {
  it("is Skipped when the person sent or let them go without one", () => {
    expect(endOf(card("c1", { answers: {} }))).toBe("Skipped");
    expect(endOf(card("c2", { outcome: "declined" }))).toBe("Skipped");
  });

  it("is No longer asked when the agent let them go", () => {
    expect(endOf(card("c1", { outcome: "cancelled" }))).toBe("No longer asked");
  });
});

describe("an agent that holds its turn for the person", () => {
  const permission = (decision: string | null): ThreadItem => ({
    at: 0,
    decision,
    id: "p",
    kind: "permission",
    options: [],
    requestId: "p",
    title: "Edit home",
  });

  it("waits on a permission until it is given, and on a question until it is answered", () => {
    expect(waitsForPerson([permission(null)])).toBe(true);
    expect(waitsForPerson([permission("allow")])).toBe(false);
    expect(waitsForPerson([card("q", asked)])).toBe(true);
    expect(waitsForPerson([card("q", { ...asked, answers: { q: "a" } })])).toBe(
      false
    );
  });

  it("does not wait on a question left for after the turn", () => {
    expect(waitsForPerson([card("q")])).toBe(false);
  });
});
