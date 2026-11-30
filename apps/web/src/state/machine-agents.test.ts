import "../testing/fake-browser.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgentSetup, setPlatform } from "../platform.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { signIn, useMachineAgents } from "./machine-agents.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

afterEach(() => {
  setPlatform(null);
  fakeApi.reset();
  useMachineAgents.setState({ agents: {} });
});

/** The shell's agents, only what signing in uses, signing in as `outcome` says; `done` records it. */
const shellSigningIn = (done: string[], outcome: () => Promise<void>) => {
  const agents: Pick<NonNullable<AgentSetup>, "list" | "signIn"> = {
    list: () => Promise.resolve([]),
    signIn: (agentId) => {
      done.push(`shell: ${agentId}`);
      return outcome();
    },
  };
  setPlatform({
    agents: agents as NonNullable<AgentSetup>,
    serverUrl: "ws://127.0.0.1:4770/ws",
  });
};

describe("signing an agent in", () => {
  it("tells the server once the shell has signed it in, so the review tries its refused models again", async () => {
    const done: string[] = [];
    fakeApi.respond("agents.signedIn", ({ agentId }) => {
      done.push(`server: ${agentId}`);
    });
    shellSigningIn(done, () => Promise.resolve());
    await signIn("codex");
    expect(done).toEqual(["shell: codex", "server: codex"]);
  });

  it("tells the server nothing when the sign-in failed", async () => {
    const done: string[] = [];
    fakeApi.respond("agents.signedIn", ({ agentId }) => {
      done.push(`server: ${agentId}`);
    });
    shellSigningIn(done, () =>
      Promise.reject(new Error("The sign-in was cancelled."))
    );
    await expect(signIn("codex")).rejects.toThrow("cancelled");
    expect(done).toEqual(["shell: codex"]);
  });
});
