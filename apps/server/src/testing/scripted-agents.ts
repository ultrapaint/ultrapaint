/**
 * The agents a test plays (`@ultrapaint/acp/scripted-agent`), behind the `AgentLauncher` a
 * thread starts its agent through. A thread's session asks the launcher as it always does; the
 * test takes the agent it got with `next`, then each prompt from it with `nextTurn`, and plays
 * the turn. Nothing is spawned and nothing is confined: a command the agent asks the editor to
 * run is run as asked.
 */

import {
  type AgentScript,
  makeScriptedAgent,
  type ScriptedAgent,
} from "@ultrapaint/acp/scripted-agent";
import type { AgentConfig } from "@ultrapaint/contracts/threads";
import { Context, Effect, FileSystem, Layer, Option, Queue } from "effect";
import { ServerConfig } from "../config.ts";
import { makeAgentClient } from "../services/threads/agent-client.ts";
import {
  AgentLauncher,
  type AgentLaunchOptions,
  hostless,
} from "../services/threads/agent-launcher.ts";
import { AgentSandbox } from "../services/threads/agent-sandbox.ts";

/** An agent the launcher started, with what it was started for. */
export interface LaunchedAgent extends ScriptedAgent {
  readonly config: AgentConfig;
  readonly root: string;
  /** The only temporary directory it may write to, when it was given one. */
  readonly tmpDir: string | undefined;
  readonly writable: string | undefined;
}

export class ScriptedAgents extends Context.Service<
  ScriptedAgents,
  {
    /** How many agents were started so far. */
    readonly launched: Effect.Effect<number>;
    /** The next agent started, in the order they were: waits for one. */
    readonly next: Effect.Effect<LaunchedAgent>;
    /**
     * How the agents started from now on answer before their first prompt: those of `agentId`,
     * or, without one, every agent that has no script of its own.
     */
    readonly script: (
      script: AgentScript,
      agentId?: string
    ) => Effect.Effect<void>;
  }
>()("ultrapaint/server/testing/ScriptedAgents") {
  /** The agents, and the launcher that starts them. */
  static readonly layer = Layer.effectContext(
    Effect.gen(function* () {
      const { version } = yield* ServerConfig;
      const client = yield* makeAgentClient();
      const started = yield* Queue.unbounded<LaunchedAgent>();
      const fs = yield* FileSystem.FileSystem;
      const scripts = new Map<string | undefined, AgentScript>();
      let count = 0;

      const launch = Effect.fnUntraced(function* (options: AgentLaunchOptions) {
        count += 1;
        // The editor's side as the live launcher builds it; nothing is confined.
        const handlers = options.host
          ? yield* client.handlersFor(options.host, {
              agentName: options.config.name,
              confine: (command) => command,
              writable: options.writable,
            })
          : hostless(options);
        const { agent, control } = yield* makeScriptedAgent({
          clientVersion: version,
          handlers,
          name: `${options.config.id}-${count}`,
          script: scripts.get(options.config.id) ?? scripts.get(undefined),
        });
        // Confined as the sandbox the test gives says, where it gives one.
        const sandbox = yield* Effect.serviceOption(AgentSandbox);
        const confined = Option.isSome(sandbox)
          ? (yield* sandbox.value.session({
              config: options.config,
              root: options.root,
              tmpDir: options.tmpDir ?? options.root,
              writable: options.writable,
            })).confined
          : false;
        yield* Queue.offer(started, {
          ...control,
          config: options.config,
          root: options.root,
          tmpDir: options.tmpDir,
          writable: options.writable,
        });
        // What the editor writes for the agent alone goes with the launch, as the live one's does.
        const tmpDir =
          options.tmpDir ??
          (yield* Effect.orDie(
            fs.makeTempDirectoryScoped({ prefix: "ultrapaint-agent-" })
          ));
        return { ...agent, confined, tmpDir };
      });

      return Context.make(
        ScriptedAgents,
        ScriptedAgents.of({
          launched: Effect.sync(() => count),
          next: Queue.take(started),
          script: (script, agentId) =>
            Effect.sync(() => {
              scripts.set(agentId, script);
            }),
        })
      ).pipe(Context.add(AgentLauncher, AgentLauncher.of({ launch })));
    })
  );
}
