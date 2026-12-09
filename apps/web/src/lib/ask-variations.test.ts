import "../testing/fake-browser.ts";
import { commandOf } from "@ultrapaint/contracts/tasks";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDrafts } from "../state/drafts.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { askForVariations, variationsTask } from "./ask-variations.ts";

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
