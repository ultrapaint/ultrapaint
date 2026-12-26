import { create } from "zustand";
import { type AgentSetup, type PlatformAgent, platform } from "../platform.ts";
import { api } from "./connection.ts";

/**
 * The agents as the shell finds them on this machine (Platform): installed, signed in. Nothing in
 * a browser, where the editor knows only the server's launch configurations. Asked when the
 * settings or an agent picker opens, since an agent installed or signed in meanwhile changes it.
 * Signing one in (`signIn`) is the shell's, and the server is told of it.
 */
interface MachineAgentsStore {
  /** By the agent's id; empty until asked, and in a browser. */
  agents: Readonly<Record<string, PlatformAgent>>;
  load: () => Promise<void>;
}

export const useMachineAgents = create<MachineAgentsStore>((set) => ({
  agents: {},
  load: async () => {
    const list = (await platform().agents?.list()) ?? [];
    set({ agents: Object.fromEntries(list.map((a) => [a.id, a])) });
  },
}));

/** A word on an agent that is not ready, for its place in a picker; nothing when it is. */
export const readiness = (agent: PlatformAgent | undefined) => {
  if (!agent || agent.state === "ready") {
    return null;
  }
  return {
    missing: "Not installed",
    outdated: "Too old",
    "signed-out": "Not signed in",
  }[agent.state];
};

/**
 * Signs the agent in through the shell, in the browser, then tells the server: another account may
 * have the review models this one refused, which the review tries again (UP-222). The caller asks
 * for the agents again after, whether this failed or not.
 */
export const signIn = async (
  agentId: Parameters<NonNullable<AgentSetup>["signIn"]>[0]
) => {
  const setup = platform().agents;
  if (!setup) {
    return;
  }
  await setup.signIn(agentId);
  await api().request("agents.signedIn", { agentId });
};
