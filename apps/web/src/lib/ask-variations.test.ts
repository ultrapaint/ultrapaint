import "../testing/fake-browser.ts";
import { commandOf } from "@ultrapaint/contracts/tasks";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDrafts } from "../state/drafts.ts";
import { fakeApi } from "../testing/fake-api.ts";
import {
  askForVariations,
  tryAgain,
  variationsTask,
} from "./ask-variations.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const hero = { doc: "home", node: "hero" };

beforeEach(() => {
  fakeApi.reset();
  useDrafts.setState({ byThread: {} });
  fakeApi.respond(
    "threads.create",
    () => ({ id: "thread_1", title: "" }) as never
  );
});

describe("asking for variations", () => {
  it("leaves the ask in its chat's composer when it could not be sent", async () => {
    fakeApi.respond("threads.prompt", () => {
      throw new Error("the agent went away");
    });
    await askForVariations(hero, 3, "the headline's tone", "Hero");
    expect(useDrafts.getState().byThread.thread_1).toBe(
      commandOf(variationsTask(hero, 3, "the headline's tone"))
    );
  });

  it("leaves no draft once the ask is sent", async () => {
    fakeApi.respond("threads.prompt", () => undefined as never);
    await askForVariations(hero, 3, "the headline's tone", "Hero");
    expect(useDrafts.getState().byThread).toEqual({});
  });
});

describe("asking a Fresh round's chat for more", () => {
  const fresh = { distance: "fresh", keep: "system" } as const;

  it("asks in that chat", async () => {
    fakeApi.respond("threads.prompt", () => undefined as never);
    await askForVariations(hero, 2, "", "Hero", fresh, "thread_9");
    expect(fakeApi.calls.map((c) => c.method)).toEqual(["threads.prompt"]);
    expect(fakeApi.calls[0]?.input).toMatchObject({ threadId: "thread_9" });
  });

  it("gives way to a new chat when that chat cannot take it", async () => {
    fakeApi.respond("threads.prompt", ({ threadId }: { threadId: string }) => {
      if (threadId === "thread_9") {
        throw new Error("no such chat");
      }
      return undefined as never;
    });
    await askForVariations(hero, 2, "", "Hero", fresh, "thread_9");
    expect(
      fakeApi.calls
        .filter((c) => c.method === "threads.prompt")
        .map((c) => (c.input as { threadId: string }).threadId)
    ).toEqual(["thread_9", "thread_1"]);
  });
});

describe("trying again", () => {
  it("asks the round's chat for its failed takes, from where the round started", async () => {
    const sent: string[] = [];
    fakeApi.respond("threads.prompt", ({ text, threadId }) => {
      sent.push(`${threadId}: ${text}`);
      return undefined as never;
    });
    await tryAgain({
      ...hero,
      distance: "fresh",
      id: "round_1",
      keep: "brand",
      takes: [{ state: "handedIn", variation: "v1" }, { state: "failed" }],
      thread: "thread_7",
      vary: "airier",
    });
    expect(sent).toEqual([
      "thread_7: /variations home#hero 1 start=fresh keep=brand airier",
    ]);
  });
});

describe("the variations task", () => {
  it("leaves out this design, and a keep away from a fresh start", () => {
    expect(variationsTask(hero, 2, "", { distance: "this" })).toEqual({
      _tag: "Variations",
      count: 2,
      target: "home#hero",
    });
    expect(
      variationsTask(hero, 2, "", { distance: "different", keep: "brand" })
    ).toEqual({
      _tag: "Variations",
      count: 2,
      distance: "different",
      target: "home#hero",
    });
  });
});
