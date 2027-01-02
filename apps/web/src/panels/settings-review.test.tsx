// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ReviewSettings } from "@ultrapaint/contracts/review";
import type { AgentConfig, AgentOptions } from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgents } from "../state/agents.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { ReviewGroup } from "./settings-review.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: Root;
let container: HTMLElement;
let saved: (ReviewSettings | undefined)[];

const render = (review: ReviewSettings | undefined) => {
  act(() => {
    mounted.render(
      <ReviewGroup onChange={(next) => saved.push(next)} review={review} />
    );
  });
};

/** A level's option, or a segmented control's button, by its name. */
const level = (name: string) =>
  container.querySelector<HTMLElement>(
    `[data-choice="${name.toLowerCase()}"]`
  ) ??
  [...container.querySelectorAll("button")].find((b) => b.textContent === name);

/** The level chosen and the segments chosen, by their names. */
const pressed = () =>
  [...container.querySelectorAll("[role=radio][aria-checked=true]")].map(
    (b) =>
      b.querySelector(".font-body-medium")?.firstChild?.textContent ??
      b.textContent
  );

const rows = () =>
  [...container.querySelectorAll("label")].map((l) => l.textContent);

/** The button that names the review models and opens the list of them. */
const trigger = () =>
  container.querySelector<HTMLElement>("button[aria-label^='Review models']");

beforeEach(() => {
  fakeApi.reset();
  fakeApi.respond("agents.options", () => []);
  saved = [];
  container = document.createElement("div");
  mounted = createRoot(container);
});

const noAgents = useAgents.getState();

afterEach(() => {
  act(() => mounted.unmount());
  useAgents.setState(noAgents, true);
});

describe("Settings › Review", () => {
  it("shows the project's level, Standard when nothing is set, every level's line in view", () => {
    render(undefined);
    expect(pressed()).toEqual(["Standard"]);
    expect(container.textContent).toContain(
      "One model reviews each round, then all check the fixes."
    );
    expect(container.textContent).toContain(
      "Your first review model looks, then checks the fixes."
    );
    expect(container.textContent).toContain("Recommended");
    // Keeping findings is the person's, in General (ADR 0020).
    expect(rows()).toEqual(["Review models"]);
  });

  it("saves a level as its settings, the defaults left out", () => {
    render(undefined);
    act(() => level("Quick")?.click());
    expect(saved.at(-1)).toEqual({ approval: "one", eachRound: "one" });
    act(() => level("Off")?.click());
    expect(saved.at(-1)).toEqual({ on: false });
  });

  it("shows Off, and no review models to choose", () => {
    render({ on: false });
    expect(pressed()).toEqual(["Off"]);
    expect(container.textContent).toContain(
      "Nothing checks the design before it’s done."
    );
    expect(rows()).toEqual([]);
  });

  it("opens Custom's rows when chosen, and is Custom with a goal", () => {
    render(undefined);
    act(() => level("Custom")?.click());
    expect(saved).toEqual([]);
    // Custom's own rows sit under it, before the models.
    expect(rows()).toEqual(["Each round", "Approval", "Goal", "Review models"]);
    render({ goal: { score: 90 } });
    expect(pressed()).toContain("Custom");
    expect(pressed()).toContain("A score");
  });

  it("names each row's choices by the row", () => {
    render(undefined);
    act(() => level("Custom")?.click());
    const groups = [
      ...container.querySelectorAll('[role="group"], [role="radiogroup"]'),
    ].map((g) => g.getAttribute("aria-label"));
    expect(groups).toEqual(["Level", "Each round", "Goal"]);
  });

  it("keeps a saved Custom's rows while one is set to what a named level has", () => {
    // Everyone looks each round and the round's reviewer approves: no named level.
    render({ approval: "one", eachRound: "all" });
    expect(pressed()).toContain("Custom");
    act(() => level("One")?.click());
    // Quick's own settings now, and still Custom's rows to go on choosing with.
    expect(saved.at(-1)).toEqual({ approval: "one", eachRound: "one" });
    render(saved.at(-1));
    expect(pressed()).toContain("Custom");
    expect(rows()).toEqual(["Each round", "Approval", "Goal", "Review models"]);
    // A level chosen puts them away.
    act(() => level("Quick")?.click());
    render(saved.at(-1));
    expect(pressed()).toEqual(["Quick"]);
    expect(rows()).toEqual(["Review models"]);
  });

  it("moves nothing on a drop after a drag let go outside the list", () => {
    render({
      reviewModels: [
        { agentId: "claude", model: "opus" },
        { agentId: "codex", model: "sol" },
      ],
    });
    act(() => trigger()?.click());
    const handle = (name: string) =>
      document.body.querySelector<HTMLElement>(
        `button[aria-label='Move ${name}']`
      );
    const drag = (type: string, target: Element | null | undefined) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const data = new Map<string, string>();
      Object.assign(event, {
        dataTransfer: {
          effectAllowed: "uninitialized",
          setData: (format: string, value: string) => data.set(format, value),
        },
      });
      act(() => {
        target?.dispatchEvent(event);
      });
      return { data, event };
    };
    const picked = drag("dragstart", handle("opus"));
    // What the browser carries, so the drag starts in every browser.
    expect(picked.data.get("text/plain")).toBe("opus");
    drag("dragend", handle("opus"));
    drag("drop", handle("sol")?.closest("li"));
    expect(saved).toEqual([]);

    drag("dragstart", handle("opus"));
    drag("drop", handle("sol")?.closest("li"));
    expect(saved.at(-1)?.reviewModels?.map((m) => m.model)).toEqual([
      "sol",
      "opus",
    ]);
  });
});

describe("the review models to add", () => {
  const agent = (id: string): AgentConfig => ({
    args: [],
    builtIn: true,
    command: id,
    env: {},
    id,
    name: id,
  });

  it("asks each agent for its models once, whichever answers first", async () => {
    const agents = [agent("claude"), agent("codex")];
    fakeApi.respond("agents.list", () => agents);
    fakeApi.respond("threads.list", () => []);
    const answers = new Map<string, (options: AgentOptions) => void>();
    fakeApi.respond(
      "agents.discover",
      ({ agentId }) =>
        new Promise((resolve) => {
          answers.set(agentId, resolve);
        })
    );
    useAgents.setState({ agents });
    render(undefined);
    await act(async () => {
      trigger()?.click();
      await fakeApi.requested("agents.discover", 2);
    });
    await act(async () => {
      answers.get("claude")?.({ agentId: "claude", configOptions: [] });
      await Promise.resolve();
    });
    // Claude answered: what is known changed, and Codex is still being asked.
    expect(document.body.textContent).toContain("Asking codex for its models…");
    expect(document.body.textContent).not.toContain(
      "Asking claude for its models…"
    );
    expect(
      fakeApi.calls.flatMap((c) =>
        c.method === "agents.discover" ? [c.input] : []
      )
    ).toEqual([{ agentId: "claude" }, { agentId: "codex" }]);
  });

  /** Agent `a` offering these models, each a value and its name. */
  const offering = (models: Readonly<Record<string, string>>) => {
    useAgents.setState({ agents: [agent("a")] });
    fakeApi.respond("agents.list", () => [agent("a")]);
    fakeApi.respond("threads.list", () => []);
    fakeApi.respond("agents.options", () => [
      {
        agentId: "a",
        configOptions: [
          {
            category: "model",
            currentValue: Object.keys(models)[0] ?? "",
            id: "model",
            name: "Model",
            options: Object.entries(models).map(([value, name]) => ({
              name,
              value,
            })),
          },
        ],
      },
    ]);
  };
  /** The settings shown once what the agents offer has come, and the list of models opened. */
  const opened = async (review: ReviewSettings | undefined) => {
    render(review);
    await act(() => fakeApi.requested("agents.options"));
    act(() => trigger()?.click());
  };
  /** A model to add, by its name. */
  const toAdd = (name: string) =>
    [...document.body.querySelectorAll("button")].find(
      (b) => b.textContent === name
    );

  it("saves a model with the name its agent gives it", async () => {
    offering({ large: "Large 1", small: "Small 1" });
    await opened(undefined);
    act(() => toAdd("Large 1")?.click());
    expect(saved.at(-1)?.reviewModels).toEqual([
      { agentId: "a", model: "large", name: "Large 1" },
    ]);
  });

  it("shows a model that goes by another value now as the one that was chosen", async () => {
    offering({ large: "Large 2", "large-1": "Large 1" });
    await opened({
      reviewModels: [{ agentId: "a", model: "large", name: "Large 1" }],
    });
    expect(trigger()?.textContent).toBe("Large 1");
    // The newer model is there to add; the one chosen, already in use, is not.
    expect(toAdd("Large 2")).toBeDefined();
    expect(toAdd("Large 1")).toBeUndefined();
    // Opening it rewrites nothing.
    expect(saved).toEqual([]);
  });

  it("saves a model that goes by another value now with that value, beside the newer one", async () => {
    offering({ large: "Large 2", "large-1": "Large 1" });
    await opened({
      reviewModels: [{ agentId: "a", model: "large", name: "Large 1" }],
    });
    act(() => toAdd("Large 2")?.click());
    expect(saved.at(-1)?.reviewModels).toEqual([
      { agentId: "a", model: "large-1", name: "Large 1" },
      { agentId: "a", model: "large", name: "Large 2" },
    ]);
  });

  it("shows one saved without a name by its value, and gives it none", async () => {
    offering({ large: "Large 2", "large-1": "Large 1" });
    await opened({ reviewModels: [{ agentId: "a", model: "large" }] });
    expect(trigger()?.textContent).toBe("Large 2");
    act(() => toAdd("Large 1")?.click());
    expect(saved.at(-1)?.reviewModels).toEqual([
      { agentId: "a", model: "large" },
      { agentId: "a", model: "large-1", name: "Large 1" },
    ]);
  });
});
