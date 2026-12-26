import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  type AgentOptions,
  type ConfigOption,
  defaultChoice,
  editorToolOf,
  isEditorMcpCall,
  isPersonaOption,
  namedChoices,
  offeredChoice,
  offeredReviewModels,
  PromptAttachment,
  reviewModelName,
  startingMode,
  summarise,
  TEXT_ATTACHMENT_LIMIT,
  type ThreadItem,
  waitsForAnswers,
  withChunk,
  withNamedChoices,
} from "./threads.ts";

const claudeModels: ConfigOption = {
  category: "model",
  currentValue: "default",
  id: "model",
  name: "Model",
  options: [
    { name: "Default (recommended)", value: "default" },
    { name: "Opus 5.5", value: "opus[1m]" },
    { name: "Sonnet 5", value: "sonnet" },
  ],
};

const effort: ConfigOption = {
  category: "thought_level",
  currentValue: "default",
  id: "effort",
  name: "Effort",
  options: [
    { name: "Default", value: "default" },
    { name: "Low", value: "low" },
    { name: "Medium", value: "medium" },
    { name: "High", value: "high" },
  ],
};

const fast: ConfigOption = {
  category: "model_config",
  currentValue: "off",
  id: "fast",
  name: "Fast mode",
  options: [
    { name: "On", value: "on" },
    { name: "Off", value: "off" },
  ],
};

/** The model option offering these, each a value and its name. */
const modelsOf = (choices: Readonly<Record<string, string>>): ConfigOption => ({
  ...claudeModels,
  options: Object.entries(choices).map(([value, name]) => ({ name, value })),
});

describe("offeredChoice", () => {
  /** A model option that offers `choices`, each a value and its name. */
  const before = modelsOf({
    "claude-large-2": "Large 2",
    large: "Large 1",
    small: "Small 1",
  });

  it("keeps the model that was chosen when its value now means a newer one", () => {
    const now = modelsOf({ large: "Large 2", "large-1": "Large 1" });
    expect(offeredChoice(now, before, "large")).toBe("large-1");
  });

  it("keeps the model that was chosen when it goes by another value", () => {
    const now = modelsOf({ large: "Large 2", "large-1": "Large 1" });
    expect(offeredChoice(now, before, "claude-large-2")).toBe("large");
  });

  it("takes the value where the model is no longer offered by its name", () => {
    const now = modelsOf({ large: "Large 3", small: "Small 1" });
    expect(offeredChoice(now, before, "large")).toBe("large");
    expect(offeredChoice(now, before, "small")).toBe("small");
    expect(offeredChoice(now, undefined, "small")).toBe("small");
  });

  it("is undefined where neither the model nor its value is offered", () => {
    const now = modelsOf({ small: "Small 1" });
    expect(offeredChoice(now, before, "large")).toBeUndefined();
  });

  it("goes by the value alone for any other option", () => {
    const renamed: ConfigOption = {
      ...effort,
      options: [
        { name: "Medium", value: "low" },
        { name: "Even", value: "medium" },
      ],
    };
    expect(offeredChoice(renamed, effort, "medium")).toBe("medium");
    expect(offeredChoice(renamed, effort, "high")).toBeUndefined();
  });
});

describe("the review models as their agents list them now", () => {
  /** What `agentId` offers: its models, each a value and its name, and its efforts. */
  const offers = (
    agentId: string,
    choices: Readonly<Record<string, string>>
  ): AgentOptions => ({
    agentId,
    configOptions: [modelsOf(choices), effort],
  });
  const since = [offers("a", { large: "Large 2", "large-1": "Large 1" })];
  const one = { agentId: "a", effort: "high", model: "large", name: "Large 1" };

  it("finds one by its name when its value now means a newer model, its effort kept", () => {
    const [model] = offeredReviewModels([one], since);
    expect(model).toEqual({ ...one, model: "large-1" });
    expect(reviewModelName(one, since)).toBe("Large 1");
  });

  it("keeps the value of one saved without a name, and guesses no name", () => {
    const nameless = { agentId: "a", model: "large" };
    expect(offeredReviewModels([nameless], since)).toEqual([nameless]);
    expect(reviewModelName(nameless, since)).toBe("Large 2");
  });

  it("keeps the value where no model goes by the name any more, listed or not", () => {
    const renamed = { ...one, name: "Large 0" };
    expect(offeredReviewModels([renamed], since)).toEqual([renamed]);
    expect(reviewModelName(renamed, since)).toBe("Large 2");
    const gone = { agentId: "a", model: "gone", name: "Gone 1" };
    expect(offeredReviewModels([gone], since)).toEqual([gone]);
    expect(reviewModelName(gone, since)).toBe("Gone 1");
  });

  it("keeps those of an agent that hasn't said what it offers, by the name they had", () => {
    const other = { ...one, agentId: "b" };
    expect(offeredReviewModels([other], since)).toEqual([other]);
    expect(reviewModelName(other, since)).toBe("Large 1");
    expect(reviewModelName({ agentId: "b", model: "large" }, since)).toBe(
      "large"
    );
  });

  it("tells two apart that were saved by one value under two names", () => {
    const two = { agentId: "a", model: "large", name: "Large 2" };
    expect(offeredReviewModels([one, two], since).map((m) => m.model)).toEqual([
      "large-1",
      "large",
    ]);
  });

  it("has two that are now one model once, as the first of them", () => {
    const same = { agentId: "a", model: "large-1" };
    const other = { agentId: "b", model: "large-1" };
    expect(offeredReviewModels([one, same, other], since)).toEqual([
      { ...one, model: "large-1" },
      other,
    ]);
  });
});

describe("a call of the editor's tools", () => {
  it.each([
    "ultrapaint: list_pages",
    "mcp__ultrapaint__list_pages",
    "mcp.ultrapaint.list_pages",
  ])("is known by its title, %s", (title) => {
    expect(isEditorMcpCall(title)).toBe(true);
    expect(editorToolOf(title)).toBe("list_pages");
  });

  it.each([
    "other: list_pages",
    "Read ultrapaint: list_pages",
    "my-ultrapaint: list_pages",
    "ultrapaint",
    undefined,
  ])("is no other call, %s", (title) => {
    expect(isEditorMcpCall(title)).toBe(false);
    expect(editorToolOf(title)).toBeUndefined();
  });
});

describe("isPersonaOption", () => {
  const persona: ConfigOption = {
    currentValue: "default",
    id: "agent",
    name: "Agent",
    options: [
      { name: "Default", value: "default" },
      { name: "web-fetch", value: "web-fetch" },
    ],
  };

  it("is Claude Code's main-thread agent, and no other agent's option of that id", () => {
    expect(isPersonaOption("claude-code", persona)).toBe(true);
    expect(isPersonaOption("claude-code", claudeModels)).toBe(false);
    expect(isPersonaOption("codex", persona)).toBe(false);
  });
});

describe("withNamedChoices", () => {
  it("replaces the agent's unnamed defaults with the choices they stand for", () => {
    const [model, level, other] = withNamedChoices([
      claudeModels,
      effort,
      fast,
    ]);
    expect(model?.currentValue).toBe("opus[1m]");
    expect(level?.currentValue).toBe("medium");
    expect(other).toBe(fast);
  });

  it("keeps a choice that is already named", () => {
    const chosen = { ...claudeModels, currentValue: "sonnet" };
    expect(withNamedChoices([chosen])[0]?.currentValue).toBe("sonnet");
  });

  it("lists the choices without the unnamed default", () => {
    expect(namedChoices(claudeModels).map((c) => c.value)).toEqual([
      "opus[1m]",
      "sonnet",
    ]);
  });

  it("names a default only where the agent offers an unnamed one", () => {
    expect(defaultChoice(effort)).toBe("medium");
    const codexEffort = { ...effort, options: effort.options.slice(1) };
    expect(defaultChoice(codexEffort)).toBeUndefined();
  });
});

describe("startingMode", () => {
  it("starts in the agent's automatic mode", () => {
    expect(
      startingMode(
        [
          { id: "default", name: "Manual" },
          { id: "auto", name: "Auto" },
        ],
        "default"
      )
    ).toBe("auto");
    expect(
      startingMode(
        [
          { id: "read-only", name: "Read-only" },
          { id: "agent", name: "Auto review" },
        ],
        "read-only"
      )
    ).toBe("agent");
  });

  it("keeps the agent's own mode when it has no automatic one", () => {
    expect(startingMode([{ id: "plan", name: "Plan" }], "plan")).toBe("plan");
  });
});

describe("summarise", () => {
  const at = 0;
  it("is the last thing said, on one line and without markdown", () => {
    expect(
      summarise([
        { at, attachments: [], id: "1", kind: "user", text: "Reorder it" },
        { at, id: "2", kind: "agent", text: "**Done.** The table\nnow reads" },
      ])
    ).toEqual({ since: 0, text: "Done. The table", waiting: false });
  });

  it("begins the turn at the person's last prompt, not at a review's findings sent on", () => {
    expect(
      summarise([
        { at: 10, attachments: [], id: "1", kind: "user", text: "Reorder it" },
        { at: 20, id: "2", kind: "agent", text: "Done." },
        {
          at: 30,
          attachments: [],
          id: "3",
          kind: "user",
          review: "r1",
          text: "Findings",
        },
      ]).since
    ).toBe(10);
    expect(
      summarise([{ at: 20, id: "2", kind: "agent", text: "Hello" }])
    ).not.toHaveProperty("since");
  });

  it("waits on the user while a question is unanswered", () => {
    expect(
      summarise([
        { at, id: "1", kind: "agent", text: "One thing first" },
        {
          answers: null,
          at,
          id: "2",
          kind: "question",
          questions: [{ id: "q", options: [], question: "Which alarm types?" }],
        },
      ])
    ).toEqual({ text: "Which alarm types?", waiting: true });
  });

  it.each(["declined", "cancelled"] as const)(
    "no longer waits once a question is %s",
    (outcome) => {
      expect(
        summarise([
          { at, id: "1", kind: "agent", text: "One thing first" },
          {
            answers: null,
            at,
            id: "2",
            kind: "question",
            outcome,
            questions: [
              { id: "q", options: [], question: "Which alarm types?" },
            ],
          },
        ])
      ).toEqual({ text: "One thing first", waiting: false });
    }
  );
});

describe("waitsForAnswers", () => {
  const at = 0;
  const prompt = (id: string, review?: string): ThreadItem => ({
    at,
    attachments: [],
    id,
    kind: "user",
    text: "A calm settings page",
    ...(review !== undefined && { review }),
  });
  const card = (
    id: string,
    settled: Partial<Extract<ThreadItem, { kind: "question" }>> = {}
  ): ThreadItem => ({
    answers: null,
    at,
    id,
    kind: "question",
    questions: [{ id: "q", options: [], question: "Keep the sidebar?" }],
    ...settled,
  });
  const end: ThreadItem = {
    at,
    changedFiles: [],
    id: "end",
    kind: "turn_end",
    stopReason: "end_turn",
  };

  it("holds while the turn just ended left a question of its own unanswered", () => {
    expect(waitsForAnswers([prompt("1"), card("2"), end])).toBe(true);
    // Its prompt a round's findings: the question is still that turn's.
    expect(
      waitsForAnswers([prompt("1"), prompt("2", "r1"), card("3"), end])
    ).toBe(true);
  });

  it("does not while the turn goes on", () => {
    expect(waitsForAnswers([prompt("1"), card("2")])).toBe(false);
  });

  it.each([
    ["answered", { answers: { q: "yes" } }],
    ["declined", { outcome: "declined" }],
    ["withdrawn", { outcome: "cancelled" }],
  ] as const)("does not once the question is %s", (_, settled) => {
    expect(waitsForAnswers([prompt("1"), card("2", settled), end])).toBe(false);
  });

  it("does not once the person steers instead of answering, but does for a question after the steer", () => {
    const steer: ThreadItem = {
      at,
      attachments: [],
      id: "s",
      kind: "user",
      steer: true,
      text: "Make the header bolder",
    };
    expect(waitsForAnswers([prompt("1"), card("2"), steer, end])).toBe(false);
    expect(waitsForAnswers([prompt("1"), steer, card("2"), end])).toBe(true);
  });

  it("does not for a question an earlier turn left, the person having prompted since", () => {
    expect(
      waitsForAnswers([prompt("1"), card("2"), end, prompt("3"), end])
    ).toBe(false);
  });
});

describe("a text file attached to a prompt", () => {
  const decodes = (text: string) =>
    Schema.is(PromptAttachment)({ kind: "text", name: "notes.md", text });

  it("holds up to the limit, and no more", () => {
    expect(decodes("x".repeat(TEXT_ATTACHMENT_LIMIT))).toBe(true);
    expect(decodes("x".repeat(TEXT_ATTACHMENT_LIMIT + 1))).toBe(false);
  });
});

describe("withChunk", () => {
  it("puts a chunk that starts where the text ends at its end", () => {
    expect(withChunk("Hello ", { offset: 6, text: "world" })).toBe(
      "Hello world"
    );
    expect(withChunk("", { offset: 0, text: "Hello" })).toBe("Hello");
  });

  it("leaves the text as it is for a chunk it already holds", () => {
    expect(withChunk("Hello world", { offset: 6, text: "world" })).toBe(
      "Hello world"
    );
    expect(withChunk("Hello world!", { offset: 6, text: "wor" })).toBe(
      "Hello world!"
    );
  });

  it("takes only what a chunk says past the end of the text", () => {
    expect(withChunk("Hello wor", { offset: 6, text: "world" })).toBe(
      "Hello world"
    );
  });

  it("takes nothing of a chunk that starts past the end of the text", () => {
    expect(withChunk("Hello ", { offset: 9, text: "ld" })).toBeNull();
  });

  it("gives the reply whichever chunks a read of it already held", () => {
    const chunks = [
      { offset: 0, text: "Hello " },
      { offset: 6, text: "wor" },
      { offset: 9, text: "ld" },
      { offset: 11, text: "!" },
    ];
    for (const read of ["", "Hello ", "Hello wor", "Hello world!"]) {
      expect(
        chunks.reduce((held, chunk) => withChunk(held, chunk) ?? held, read)
      ).toBe("Hello world!");
    }
  });
});
