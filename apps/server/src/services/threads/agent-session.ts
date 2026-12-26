/**
 * Opening an ACP session on an agent just launched: `initialize`, then the thread's stored
 * session reopened when the agent can, else a new one, and the options and mode the thread chose
 * set on it where they differ and still exist. An agent that must be signed in first is not signed
 * in blindly: the thread says how it signs in, and the user does. What it gives back is the
 * thread's to keep, with what the agent said it can do; the session module writes it.
 */
import type {
  AcpAgent,
  McpServerConfig,
  NewSessionResponse,
} from "@ultrapaint/acp/acp-agent";
import type { AcpError } from "@ultrapaint/acp/errors";
import {
  AUTH_REQUIRED,
  type Negotiated,
  negotiated,
  type SignInMethod,
} from "@ultrapaint/acp/negotiated";
import { AgentFailure } from "@ultrapaint/contracts/errors";
import type { Reference } from "@ultrapaint/contracts/sources";
import {
  type AgentConfig,
  type ConfigOption,
  offeredChoice,
  type Thread,
  withNamedChoices,
} from "@ultrapaint/contracts/threads";
import { Effect, FileSystem, Path } from "effect";
import { AppLog } from "../../app-log.ts";
import { ReferenceGateway } from "../mcp/reference-gateway.ts";
import {
  type ChatServers,
  commandServer,
  serversFor,
} from "../reference-secrets.ts";
import { SecretStore } from "../secret-store.ts";
import type { LaunchedAcpAgent } from "./agent-launcher.ts";
import { ChatPreferences } from "./chat-preferences.ts";
import { ThreadStore } from "./thread-store.ts";
import { mapConfigOptions, optionValue } from "./transcript.ts";

export const agentFailure = (error: AcpError) =>
  new AgentFailure({ message: error.message });

type SessionInfo = Pick<
  NewSessionResponse,
  "configOptions" | "modes" | "sessionId"
>;

/** "Codex is not signed in. It signs in with ChatGPT, or with Log in, in a terminal." */
const signInText = (agentName: string, methods: readonly SignInMethod[]) => {
  const ways = methods.map(
    (m) =>
      `${m.name}${m.description ? ` (${m.description})` : ""}${m.kind === "terminal" ? ", in a terminal" : ""}`
  );
  return ways.length === 0
    ? `${agentName} is not signed in.`
    : `${agentName} is not signed in. It signs in with ${ways.join(", or with ")}.`;
};

/** A session opened: what the thread keeps of it, and whether it had the conversation back. */
interface OpenedSession {
  /** Whether the session was given the editor's MCP server. */
  readonly editorMcp: boolean;
  /** What the agent said it can do. */
  readonly negotiated: Negotiated;
  readonly patch: Pick<
    Thread,
    | "configOptions"
    | "context"
    | "currentModeId"
    | "modes"
    | "sandboxed"
    | "sessionId"
  >;
  /** The stored session was reopened: the agent has the conversation back. */
  readonly resumed: boolean;
  /** The project's MCP servers the session was given, with what each is for (ADR 0028). */
  readonly servers: ChatServers["given"];
}

export const makeSessionOpener = Effect.fnUntraced(function* () {
  const store = yield* ThreadStore;
  const preferences = yield* ChatPreferences;
  const log = yield* AppLog;
  const secrets = yield* SecretStore;
  const gateway = yield* ReferenceGateway;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  /**
   * The servers as the agent is told them: one at an address through the gateway, one started by
   * a command with its secrets in a file; none with a secret on the agent's command line.
   */
  const configsOf = Effect.fnUntraced(function* (
    servers: ChatServers["given"],
    tmpDir: string
  ) {
    const reached = yield* gateway.open(
      servers.flatMap(({ server }) =>
        server.kind === "gateway" ? [server.target] : []
      )
    );
    const started = yield* Effect.forEach(servers, ({ server }) =>
      server.kind === "command"
        ? commandServer(tmpDir, server).pipe(
            Effect.map((config) => [config]),
            Effect.provideService(FileSystem.FileSystem, fs),
            Effect.provideService(Path.Path, path)
          )
        : Effect.succeed([])
    );
    return [...reached, ...started.flat()];
  });

  /** Opens the stored session again when the agent can, otherwise starts a new one. */
  const reopenOrCreate = Effect.fnUntraced(function* (
    agent: AcpAgent,
    storedSessionId: string | undefined,
    root: string,
    meta: unknown,
    mcpServers: readonly McpServerConfig[]
  ) {
    if (storedSessionId) {
      const reopened = yield* agent
        .reopen(storedSessionId, root, { mcpServers, meta })
        .pipe(
          // An expired or unknown session is not an error for the user: start fresh.
          Effect.catch((error) =>
            Effect.as(
              log.log(
                "agent",
                "warn",
                `session reopen failed, starting fresh: ${error.message}`
              ),
              null
            )
          )
        );
      if (reopened) {
        const info: SessionInfo = { ...reopened, sessionId: storedSessionId };
        return { info, resumed: true };
      }
    }
    const info: SessionInfo = yield* agent.newSession(root, {
      mcpServers,
      meta,
    });
    return { info, resumed: false };
  });

  /**
   * Sets on a fresh session the values the thread chose, where they differ and still exist: the
   * model by its name, as an agent's update may give its value to a newer one.
   */
  const applyOptions = Effect.fnUntraced(function* (
    agent: AcpAgent,
    sessionId: string,
    reported: readonly ConfigOption[],
    wanted: readonly ConfigOption[]
  ) {
    let current = reported;
    for (const want of wanted) {
      const offered = current.find((o) => o.id === want.id);
      const value = offered && offeredChoice(offered, want, want.currentValue);
      if (!offered || value === undefined || offered.currentValue === value) {
        continue;
      }
      current = yield* agent
        .setConfigOption(sessionId, want.id, optionValue(offered, value))
        .pipe(
          Effect.map(
            (response) =>
              mapConfigOptions(response.configOptions) ??
              current.map((o) =>
                o.id === want.id ? { ...o, currentValue: value } : o
              )
          ),
          // The session works with the agent's own value; the menu shows which one.
          Effect.catch((error) =>
            Effect.as(
              log.log(
                "agent",
                "warn",
                `option ${want.id} not applied: ${error.message}`
              ),
              current
            )
          )
        );
    }
    return current;
  });

  /**
   * The session the thread's prompts go to, on an agent launched for it. The editor's MCP
   * server is offered where the agent says it reaches one over http, and so are the project's
   * MCP servers at an address, through the gateway; those started by a command are offered to
   * every agent. A server withheld is logged with why.
   */
  const open = Effect.fnUntraced(function* (options: {
    readonly agent: LaunchedAcpAgent;
    readonly config: AgentConfig;
    readonly editorMcp: McpServerConfig | null;
    /** The project's references as they are now: its MCP servers among them. */
    readonly references: readonly Reference[];
    readonly root: string;
    readonly thread: Thread;
  }) {
    const { agent, config, editorMcp, references, root, thread } = options;
    const threadId = thread.id;
    // As the launch was: the one answer the sandbox gave for it (ADR 0002).
    const { confined } = agent;
    const agreed = negotiated(
      yield* Effect.mapError(agent.initialize, agentFailure)
    );
    const servers = yield* serversFor(secrets, references, agreed.mcpHttp);
    for (const { name, reason } of servers.withheld) {
      yield* log.log(
        "agent",
        "warn",
        `MCP server ${name} not given: ${reason}`
      );
    }
    const editor = editorMcp && agreed.mcpHttp ? [editorMcp] : [];
    const mcpServers = [
      ...editor,
      ...(yield* configsOf(servers.given, agent.tmpDir)),
    ];
    const { info, resumed } = yield* reopenOrCreate(
      agent,
      thread.sessionId,
      root,
      confined ? config.sandboxMeta : undefined,
      mcpServers
    ).pipe(
      Effect.mapError((error) =>
        // ACP's own code, not the wording: the user signs in, the editor does not pick how.
        error._tag === "AcpRequestError" && error.code === AUTH_REQUIRED
          ? new AgentFailure({
              message: signInText(config.name, agreed.signIn),
            })
          : agentFailure(error)
      )
    );
    const modes = info.modes?.availableModes.map((m) => ({
      id: m.id,
      name: m.name,
      ...(m.description ? { description: m.description } : {}),
    }));
    const reported = mapConfigOptions(info.configOptions) ?? [];
    // A new session offers the agent's own defaults: what the next thread starts from.
    if (!resumed) {
      yield* preferences.remember({
        agentId: thread.agentId,
        configOptions: reported,
        currentModeId: info.modes?.currentModeId,
        modes,
      });
    }
    // Chosen before the session existed, or while it booted: the thread's, else the defaults.
    const wanted = withNamedChoices(
      (yield* store.get(threadId))?.configOptions ??
        (yield* preferences.optionsFor(thread.agentId)).configOptions ??
        []
    );
    const configOptions = yield* applyOptions(
      agent,
      info.sessionId,
      reported,
      wanted
    );
    const wantedMode = (yield* store.get(threadId))?.currentModeId;
    const currentModeId =
      wantedMode &&
      wantedMode !== info.modes?.currentModeId &&
      modes?.some((m) => m.id === wantedMode)
        ? yield* agent.setMode(info.sessionId, wantedMode).pipe(
            Effect.as(wantedMode),
            Effect.catch((error) =>
              Effect.as(
                log.log(
                  "agent",
                  "warn",
                  `mode ${wantedMode} not applied: ${error.message}`
                ),
                info.modes?.currentModeId
              )
            )
          )
        : info.modes?.currentModeId;
    const opened: OpenedSession = {
      editorMcp: editor.length > 0,
      negotiated: agreed,
      patch: {
        configOptions,
        // A new session starts with nothing in its context; one reopened says so when it does.
        ...(resumed ? {} : { context: undefined }),
        currentModeId,
        modes,
        sandboxed: confined,
        sessionId: info.sessionId,
      },
      resumed,
      servers: servers.given,
    };
    return opened;
  });

  return { open };
});
