/**
 * Where an agent comes from. A launch names the agent, the repository it works in and the host
 * it works for; the launcher gives back an `AcpAgent` for as long as the scope, and closing the
 * scope stops it. It builds the editor's side of the launch itself (`agent-client.ts`): the
 * files and terminals the agent asks for, its terminals confined as the agent is. The live
 * launcher starts the agent's process confined by the sandbox and speaks ACP to it through the
 * SDK; a test gives an agent of its own, scripted in memory (`testing/scripted-agents.ts`).
 * Live sessions and discovery both ask here, and neither knows whether a process runs.
 */
import type {
  AcpAgent,
  AcpHandlers,
  SessionNotification,
} from "@ultrapaint/acp/acp-agent";
import type { AcpSpawnError } from "@ultrapaint/acp/errors";
import { refusingHandlers } from "@ultrapaint/acp/refusing-handlers";
import type { AgentConfig } from "@ultrapaint/contracts/threads";
import { Context, Effect, FileSystem, Layer, type Scope } from "effect";
import { ChildProcessSpawner } from "effect/process";
import { ServerConfig } from "../../config.ts";
import { acp } from "../../late-code.ts";
import { SettingsService } from "../settings.ts";
import { type AgentHost, makeAgentClient } from "./agent-client.ts";
import { AgentSandbox } from "./agent-sandbox.ts";

/** One start of an agent. */
export interface AgentLaunchOptions {
  /** The project's code sources outside the repository, which its sandbox opens too (ADR 0028). */
  readonly codeRoots?: readonly string[] | undefined;
  readonly config: AgentConfig;
  /**
   * The thread the agent works for. Without one the agent is only asked something (what its
   * sessions offer), and whatever it asks of the editor is refused.
   */
  readonly host: AgentHost | null;
  /**
   * Without a host, for an agent that only looks (a review model, ADR 0020): where its session
   * updates go, what it says among them. Whatever else it asks of the editor is still refused.
   */
  readonly listen?:
    | ((notification: SessionNotification) => Effect.Effect<void>)
    | undefined;
  /** The agent's working directory, and the repository its sandbox confines it to. */
  readonly root: string;
  /**
   * The only temporary directory the agent may write to. Left out, one of its own, which goes
   * with the scope.
   */
  readonly tmpDir?: string | undefined;
  /**
   * The only part of the repository the agent may write, when not all of it: a reviewer's scratch
   * directory; a thread's agent writes the repository (ADR 0002).
   */
  readonly writable?: string | undefined;
}

/** What an agent without a thread is refused, whatever it asks. */
const LISTING_ONLY = "the editor is only listing models";

/** What a review model is refused, whatever it asks: it changes nothing (ADR 0020). */
const ONLY_LOOKS = "a review model only looks and changes nothing";

/**
 * Set for every agent the editor starts (ADR 0003). It reaches the editor's tools directly, so a
 * hub it shares with agents outside the editor can leave out its copy of them for it, one that skips a
 * server when a variable is set: else the same tools twice, one of them without the thread's presence.
 */
export const EDITOR_AGENT_ENV = "ULTRAPAINT_AGENT";

/** The editor's side of an agent without a thread: everything refused, its updates heard if asked. */
export const hostless = (options: AgentLaunchOptions): AcpHandlers =>
  options.listen
    ? { ...refusingHandlers(ONLY_LOOKS), onUpdate: options.listen }
    : refusingHandlers(LISTING_ONLY);

/**
 * An agent launched, and whether its launch was confined: what its session's `_meta` and the
 * thread's `sandboxed` say, from the one answer the sandbox gave (ADR 0002). Its temporary
 * directory goes with the launch: what the editor writes there for the agent alone (an MCP
 * server's secrets, ADR 0028) goes with it.
 */
export type LaunchedAcpAgent = AcpAgent & {
  readonly confined: boolean;
  readonly tmpDir: string;
};

export class AgentLauncher extends Context.Service<
  AgentLauncher,
  {
    /** The agent of this launch, until the scope closes. */
    readonly launch: (
      options: AgentLaunchOptions
    ) => Effect.Effect<LaunchedAcpAgent, AcpSpawnError, Scope.Scope>;
  }
>()("ultrapaint/server/AgentLauncher") {
  /** The agent's own process, in the sandbox `AgentSandbox` makes for the session. */
  static readonly layer = Layer.effect(
    AgentLauncher,
    Effect.gen(function* () {
      const sandbox = yield* AgentSandbox;
      const settings = yield* SettingsService;
      const fs = yield* FileSystem.FileSystem;
      const { machine, version } = yield* ServerConfig;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const client = yield* makeAgentClient();
      return AgentLauncher.of({
        launch: Effect.fn("AgentLauncher.launch")(function* (
          options: AgentLaunchOptions
        ) {
          const { codeRoots, config, host, root, writable } = options;
          const tmpDir =
            options.tmpDir ??
            (yield* Effect.orDie(
              fs.makeTempDirectoryScoped({ prefix: "ultrapaint-agent-" })
            ));
          const confined = yield* sandbox.session({
            codeRoots,
            config,
            root,
            tmpDir,
            writable,
          });
          const handlers = host
            ? yield* client.handlersFor(host, {
                agentName: config.name,
                confine: confined.confine,
                // The references that are on as the agent starts, as its sandbox reads them.
                reads: (yield* settings.readableReferences).map(
                  (reference) => reference.path
                ),
                writable,
              })
            : hostless(options);
          const { spawnAcpAgent } = yield* acp;
          const agent = yield* spawnAcpAgent(confined.launch, {
            clientVersion: version,
            cwd: root,
            env: { ...machine.env, [EDITOR_AGENT_ENV]: "1" },
            handlers,
          }).pipe(
            Effect.provideService(
              ChildProcessSpawner.ChildProcessSpawner,
              spawner
            )
          );
          return { ...agent, confined: confined.confined, tmpDir };
        }),
      });
    })
  );
}
