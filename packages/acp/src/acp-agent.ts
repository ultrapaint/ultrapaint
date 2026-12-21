/**
 * Effect wrapper over `@agentclientprotocol/sdk`. This is the only module in the tool that
 * imports the SDK. It owns the agent process for the lifetime of a scope, turns the SDK's
 * promise calls into effects with typed errors, and delivers session updates in order.
 *
 * Nothing outside this file sees an SDK value other than the protocol's plain data types, so
 * the implementation can be replaced without touching the thread service.
 */
import { pathToFileURL } from "node:url";
import {
  type Stream as AcpStream,
  type AnyMessage,
  type ContentBlock,
  type CreateElicitationRequest,
  type CreateElicitationResponse,
  type CreateTerminalRequest,
  type CreateTerminalResponse,
  client,
  type InitializeRequest,
  type InitializeResponse,
  type KillTerminalRequest,
  type LoadSessionResponse,
  type NewSessionResponse,
  ndJsonStream,
  PROTOCOL_VERSION,
  type PromptResponse,
  type ReadTextFileRequest,
  type ReadTextFileResponse,
  type ReleaseTerminalRequest,
  RequestError,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionNotification,
  type SetSessionConfigOptionResponse,
  type TerminalOutputRequest,
  type TerminalOutputResponse,
  type WaitForTerminalExitRequest,
  type WaitForTerminalExitResponse,
  type WriteTextFileRequest,
} from "@agentclientprotocol/sdk";
import {
  type Cause,
  Deferred,
  Effect,
  Exit,
  Option,
  Predicate,
  Queue,
  Result,
  Schema,
  type Scope,
  Stream,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import {
  type AcpError,
  AcpHostError,
  AcpProcessExited,
  AcpRequestError,
  AcpSpawnError,
  type ResourceNotFound,
} from "./errors.ts";
import { BASELINE, negotiated } from "./negotiated.ts";
import type { AgentLaunch } from "./sandbox.ts";
import { makeUpdates, type Updates } from "./updates.ts";

export type {
  AnyMessage,
  ContentBlock,
  CreateElicitationRequest,
  CreateElicitationResponse,
  CreateTerminalRequest,
  InitializeRequest,
  InitializeResponse,
  LoadSessionResponse,
  NewSessionResponse,
  Plan,
  PromptResponse,
  ReadTextFileRequest,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionConfigOption,
  SessionConfigSelectOptions,
  SessionNotification,
  SessionUpdate,
  SetSessionConfigOptionResponse,
  StopReason,
  Stream as AcpStream,
  ToolCallContent,
  ToolCallLocation,
  ToolCallUpdate,
  WriteTextFileRequest,
} from "@agentclientprotocol/sdk";

/**
 * Completes once the response a handler returned has gone to the agent: true when it was written,
 * false when it could not be, the agent having exited or the connection closed first (ADR 0003).
 */
export type Written = Effect.Effect<boolean>;

/** The response of a host that answers at once, and can tell no write. */
export const writtenAtOnce: Written = Effect.succeed(true);

/**
 * What the host does on behalf of the agent. A failing handler is reported to the agent as a
 * JSON-RPC error: a file that is not there (`ResourceNotFound`) as ACP's "resource not found",
 * anything else the host could not do (`AcpHostError`) as an internal error carrying its message.
 */
export interface AcpHandlers {
  /**
   * Questions for the user from an MCP server the agent called, waited on within the turn. The
   * editor says it draws forms; anything it cannot draw it declines. `written` tells when the
   * response reached the agent.
   */
  readonly onElicitation: (
    request: CreateElicitationRequest,
    written: Written
  ) => Effect.Effect<CreateElicitationResponse>;
  /** A permission the agent asks for; `written` tells when the pick reached it. */
  readonly onPermission: (
    request: RequestPermissionRequest,
    written: Written
  ) => Effect.Effect<RequestPermissionResponse>;
  readonly onStderr: (text: string) => Effect.Effect<void>;
  /**
   * Every `session/update`, one at a time, in the order the agent sent it; a replay of a
   * session reopened, which the host has already, is not among them.
   */
  readonly onUpdate: (notification: SessionNotification) => Effect.Effect<void>;
  readonly readTextFile: (
    request: ReadTextFileRequest
  ) => Effect.Effect<ReadTextFileResponse, AcpHostError | ResourceNotFound>;
  readonly terminal: {
    readonly create: (
      request: CreateTerminalRequest
    ) => Effect.Effect<CreateTerminalResponse, AcpHostError>;
    readonly kill: (request: KillTerminalRequest) => Effect.Effect<void>;
    readonly output: (
      request: TerminalOutputRequest
    ) => Effect.Effect<TerminalOutputResponse, AcpHostError>;
    readonly release: (request: ReleaseTerminalRequest) => Effect.Effect<void>;
    readonly waitForExit: (
      request: WaitForTerminalExitRequest
    ) => Effect.Effect<WaitForTerminalExitResponse, AcpHostError>;
  };
  readonly writeTextFile: (
    request: WriteTextFileRequest
  ) => Effect.Effect<void, AcpHostError>;
}

/**
 * What a host that does nothing for the agent answers: an agent started only to be asked
 * something (its models, a sign-in) is refused whatever it asks of the host, for `why`, and its
 * updates and output go nowhere.
 */
export const refusingHandlers = (why: string): AcpHandlers => {
  const refuse = () => Effect.fail(new AcpHostError({ message: why }));
  return {
    onElicitation: () => Effect.succeed({ action: "decline" }),
    onPermission: () => Effect.succeed({ outcome: { outcome: "cancelled" } }),
    onStderr: () => Effect.void,
    onUpdate: () => Effect.void,
    readTextFile: refuse,
    terminal: {
      create: refuse,
      kill: () => Effect.void,
      output: refuse,
      release: () => Effect.void,
      waitForExit: refuse,
    },
    writeTextFile: refuse,
  };
};

/** A name and its value: a header sent to an MCP server, or a variable it is started with. */
interface Named {
  readonly name: string;
  readonly value: string;
}

/**
 * An MCP server the agent may call, as ACP describes one: reached at an address, where the
 * agent says it can, or a command the agent starts, which every agent can.
 */
export type McpServerConfig =
  | {
      readonly headers: readonly Named[];
      readonly name: string;
      readonly type: "http";
      readonly url: string;
    }
  | {
      readonly args: readonly string[];
      readonly command: string;
      readonly env: readonly Named[];
      readonly name: string;
    };

/** What a session is opened with: the MCP servers it may call, and the agent's own `_meta`. */
interface SessionOptions {
  readonly mcpServers?: readonly McpServerConfig[];
  readonly meta?: unknown;
}

/** What an agent says of a session it opened again: its options and modes, where it has any. */
export type SessionState = Pick<LoadSessionResponse, "configOptions" | "modes">;

export interface AcpExit {
  readonly code: number | null;
  readonly signal: string | null;
}

export interface AcpAgent {
  readonly authenticate: (methodId: string) => Effect.Effect<void, AcpError>;
  readonly cancel: (sessionId: string) => Effect.Effect<void, AcpError>;
  /** Completes when the agent process ends, for any reason. */
  readonly exited: Effect.Effect<AcpExit>;
  /** The handshake; what the agent said of itself decides what `reopen` does. */
  readonly initialize: Effect.Effect<InitializeResponse, AcpError>;
  readonly newSession: (
    cwd: string,
    options?: SessionOptions
  ) => Effect.Effect<NewSessionResponse, AcpError>;
  readonly pid: number | undefined;
  /** A turn: over once the agent answered and every update it sent meanwhile was handled. */
  readonly prompt: (
    sessionId: string,
    blocks: ContentBlock[]
  ) => Effect.Effect<PromptResponse, AcpError>;
  /**
   * Opens a stored session again: resumed where the agent can (`session/resume`), else loaded
   * (`session/load`) with its replay kept from the host, which has it already. Null where the
   * agent can do neither, or before `initialize`.
   */
  readonly reopen: (
    sessionId: string,
    cwd: string,
    options?: SessionOptions
  ) => Effect.Effect<SessionState | null, AcpError>;
  readonly setConfigOption: (
    sessionId: string,
    configId: string,
    value: string | boolean
  ) => Effect.Effect<SetSessionConfigOptionResponse, AcpError>;
  readonly setMode: (
    sessionId: string,
    modeId: string
  ) => Effect.Effect<void, AcpError>;
  /**
   * Puts a prompt into the turn the agent works on, through ACP's steering extension
   * (`_session/steering`), for an agent whose `initialize` says it steers
   * (`Negotiated.steering`): `injected` once the turn has it, `noTurn` when the agent had none
   * running to put it in, and the prompt is the host's to send as a turn of its own.
   */
  readonly steer: (
    sessionId: string,
    blocks: ContentBlock[]
  ) => Effect.Effect<Steered, AcpError>;
}

/** Where a prompt put into the agent's turn went (`AcpAgent.steer`). */
export type Steered = "injected" | "noTurn";

/** ACP's steering extension: a prompt for the turn under way, not a turn of its own. */
export const STEERING_METHOD = "_session/steering";

const SteeringAnswer = Schema.Struct({ outcome: Schema.String });

/**
 * What a steer's answer says. The prompt is in the turn when the agent says so, and when the
 * agent started a turn with it itself (Codex does, having none running, whatever the host
 * asked): either way the agent has it. Anything else (`promptRequired`, `failed`, an answer it
 * does not give) leaves it the host's to send.
 */
export const steeredOf = (answer: unknown): Steered => {
  const outcome = Option.map(
    Schema.decodeUnknownOption(SteeringAnswer)(answer),
    (a) => a.outcome
  );
  return Option.isSome(outcome) &&
    (outcome.value === "injected" || outcome.value === "startedNewTurn")
    ? "injected"
    : "noTurn";
};

/**
 * What the editor says of itself when an agent starts: who it is, and what it does for the
 * agent. Every adapter sends this, so a scripted agent sees what a real one would.
 */
export const initializeRequest = (
  clientVersion: string
): InitializeRequest => ({
  clientCapabilities: {
    elicitation: { form: {} },
    fs: { readTextFile: true, writeTextFile: true },
    // A boolean option is drawn as on and off, and set as a boolean.
    session: { configOptions: { boolean: {} } },
    terminal: true,
  },
  clientInfo: { name: "ultrapaint", version: clientVersion },
  protocolVersion: PROTOCOL_VERSION,
});

/**
 * A call whose answer the agent sends after updates of its own (a prompt's turn): answered once
 * they are handled too, whether it succeeded or not, so the host sees the turn whole. Not when
 * interrupted: the session is closing, and its updates with it.
 */
export const settling =
  (updates: Updates) =>
  <A, E>(effect: Effect.Effect<A, E>): Effect.Effect<A, E> =>
    effect.pipe(
      Effect.tap(() => updates.settled),
      Effect.tapError(() => updates.settled)
    );

/** `_meta` on a request, when there is any. */
export const withMeta = (meta: unknown) =>
  meta === undefined ? {} : { _meta: meta as Record<string, unknown> };

const describe = (error: unknown): { code: number | null; message: string } => {
  if (!Predicate.isObject(error)) {
    return { code: null, message: String(error) };
  }
  const { code, data, message } = error as Record<string, unknown>;
  // ACP errors carry the agent's own explanation in `data`; prefer it to "Internal error".
  const detail = Predicate.isObject(data)
    ? (data as Record<string, unknown>).message
    : undefined;
  let text = String(error);
  if (Predicate.isString(detail)) {
    text = detail;
  } else if (Predicate.isString(message)) {
    text = message;
  }
  return { code: Predicate.isNumber(code) ? code : null, message: text };
};

const nextMacrotask = Effect.callback<void>((resume) => {
  const handle = setImmediate(() => resume(Effect.void));
  return Effect.sync(() => clearImmediate(handle));
});

/**
 * How long a process asked to stop (SIGTERM, to its whole group) is given before it is killed:
 * an agent and the terminals it asks for alike.
 */
export const KILL_AFTER = "3 seconds";

/** `Process interrupted due to receipt of signal: 'SIGTERM'`, as the spawner says it. */
const SIGNAL_RE = /signal: '(\w+)'/;

/**
 * The signal a process the spawner says was interrupted was stopped by: an agent's, and a
 * terminal's command alike.
 */
export const signalOf = (error: { readonly cause?: unknown }): string => {
  const match: RegExpExecArray | null = Predicate.isError(error.cause)
    ? SIGNAL_RE.exec(error.cause.message)
    : null;
  return match?.[1] ?? "SIGKILL";
};

/**
 * A response the editor wrote to the agent, by the id of the request it answers: what the stream
 * the SDK writes to tells, once the write went through.
 */
const responseId = (message: AnyMessage) =>
  "method" in message ? undefined : message.id;

/**
 * The editor's side of ACP over `stream`, the agent's messages in and the editor's out, for as
 * long as the scope: a process's stdio (`spawnAcpAgent`), or an agent in memory a test plays.
 * `exited` completes when the agent is gone, which fails the calls in flight.
 */
export const connectAcpAgent = (options: {
  readonly clientVersion: string;
  readonly exited: Deferred.Deferred<AcpExit>;
  readonly handlers: AcpHandlers;
  readonly pid: number | undefined;
  readonly stream: AcpStream;
}): Effect.Effect<AcpAgent, never, Scope.Scope> =>
  Effect.gen(function* () {
    const { handlers, exited: exitSignal } = options;
    const context = yield* Effect.context<never>();
    const run = Effect.runPromiseWith(context);
    // The SDK answers a request synchronously but dispatches notifications through an async
    // handler chain, so updates sent before a response can reach us a few microtasks after it.
    // One macrotask later they have all been received.
    const updates = yield* makeUpdates(handlers.onUpdate, nextMacrotask);
    let initialized = BASELINE;

    /*
     * The responses a handler waits to hear were written, by the id of the request they answer
     * (ADR 0003). Settled true once the SDK's write went through, false when it failed, or when
     * the agent or the connection is gone before it was made.
     */
    const acks = new Map<string | number | null, Deferred.Deferred<boolean>>();
    const settle = (id: string | number | null, written: boolean) => {
      const ack = acks.get(id);
      if (ack !== undefined) {
        acks.delete(id);
        Deferred.doneUnsafe(ack, Exit.succeed(written));
      }
    };
    const settleAll = () => {
      for (const id of [...acks.keys()]) {
        settle(id, false);
      }
    };
    yield* Effect.forkScoped(
      Effect.andThen(Deferred.await(exitSignal), Effect.sync(settleAll))
    );
    let gone = false;
    const writer = options.stream.writable.getWriter();
    const stream: AcpStream = {
      readable: options.stream.readable,
      writable: new WritableStream<AnyMessage>({
        abort: (reason) => writer.abort(reason),
        close: () => writer.close(),
        // A stream's callbacks report a failed write by rejecting: the SDK closes the
        // connection on it, as it does when the agent's own stream fails.
        write: async (message) => {
          const id = responseId(message);
          try {
            await writer.write(message);
          } catch (error) {
            if (id !== undefined) {
              settle(id, false);
            }
            throw error;
          }
          if (id !== undefined) {
            settle(id, true);
          }
        },
      }),
    };
    /** What a handler is given to hear its response was written, for the request `id`. */
    const writtenFor = (id: string | number | null): Written => {
      const ack = Deferred.makeUnsafe<boolean>();
      if (gone || Deferred.isDoneUnsafe(exitSignal)) {
        Deferred.doneUnsafe(ack, Exit.succeed(false));
      } else {
        acks.set(id, ack);
      }
      return Deferred.await(ack);
    };

    /**
     * Runs a handler for the SDK; a typed failure becomes the rejection the agent sees, with its
     * reason: a plain error reaches the agent as "Internal error" and nothing else, and a write
     * refused outside the designs directory has to say why for the agent to do otherwise.
     *
     * Given the request's `signal`, the handler is interrupted when the agent withdraws the
     * request (`$/cancel_request`): Claude Code withdraws a permission or a question it no longer
     * waits on, and stops listening for the reply.
     */
    const serve = async <A>(
      effect: Effect.Effect<A, AcpHostError | ResourceNotFound>,
      signal?: AbortSignal
    ): Promise<A> => {
      const result = await run(Effect.result(effect), { signal });
      if (Result.isSuccess(result)) {
        return result.success;
      }
      const { failure } = result;
      // A file that is not there is the agent's to handle, as ACP names it; anything else failed.
      if (failure._tag === "ResourceNotFound") {
        throw RequestError.resourceNotFound(pathToFileURL(failure.path).href);
      }
      throw RequestError.internalError(undefined, failure.message);
    };

    const app = client({ name: "ultrapaint" })
      .onNotification("session/update", (ctx) => {
        updates.receive(ctx.params);
      })
      .onRequest("session/request_permission", (ctx) =>
        serve(
          handlers.onPermission(ctx.params, writtenFor(ctx.requestId)),
          ctx.signal
        )
      )
      .onRequest("elicitation/create", (ctx) =>
        serve(
          handlers.onElicitation(ctx.params, writtenFor(ctx.requestId)),
          ctx.signal
        )
      )
      .onRequest("fs/read_text_file", (ctx) =>
        serve(handlers.readTextFile(ctx.params))
      )
      .onRequest("fs/write_text_file", (ctx) =>
        serve(Effect.as(handlers.writeTextFile(ctx.params), {}))
      )
      .onRequest("terminal/create", (ctx) =>
        serve(handlers.terminal.create(ctx.params))
      )
      .onRequest("terminal/output", (ctx) =>
        serve(handlers.terminal.output(ctx.params))
      )
      .onRequest("terminal/wait_for_exit", (ctx) =>
        serve(handlers.terminal.waitForExit(ctx.params))
      )
      .onRequest("terminal/kill", (ctx) =>
        serve(Effect.as(handlers.terminal.kill(ctx.params), {}))
      )
      .onRequest("terminal/release", (ctx) =>
        serve(Effect.as(handlers.terminal.release(ctx.params), {}))
      );

    const connection = yield* Effect.acquireRelease(
      Effect.sync(() => {
        const open = app.connect(stream);
        // A response not written by the time the connection closes never will be.
        open.signal.addEventListener("abort", () => {
          gone = true;
          settleAll();
        });
        return open;
      }),
      (open) => Effect.sync(() => open.close())
    );

    const processExited = Effect.flatMap(
      Deferred.await(exitSignal),
      ({ code, signal }) =>
        Effect.fail(
          new AcpProcessExited({
            code,
            message: `agent exited (${signal ?? code})`,
            signal,
          })
        )
    );

    /**
     * One SDK call with a typed failure. When the process dies the SDK rejects the pending
     * call slightly before Node reports the exit, so a failure waits a moment for the exit and
     * reports that instead: "agent exited" is the truth, "connection closed" a symptom.
     */
    const call = <A>(method: string, send: () => Promise<A>) =>
      Effect.tryPromise({
        catch: (error) => new AcpRequestError({ method, ...describe(error) }),
        try: send,
      }).pipe(
        Effect.catch((error) =>
          Deferred.await(exitSignal).pipe(
            Effect.timeoutOption("250 millis"),
            Effect.flatMap(
              (exit): Effect.Effect<never, AcpError> =>
                exit._tag === "Some" ? processExited : Effect.fail(error)
            )
          )
        ),
        Effect.raceFirst(processExited),
        Effect.withSpan(`AcpAgent.${method}`)
      );

    const { agent } = connection;

    return {
      authenticate: (methodId) =>
        Effect.asVoid(
          call("authenticate", () =>
            agent.request("authenticate", { methodId })
          )
        ),
      cancel: (sessionId) =>
        call("session/cancel", () =>
          agent.notify("session/cancel", { sessionId })
        ),
      exited: Deferred.await(exitSignal),
      initialize: call("initialize", () =>
        agent.request("initialize", initializeRequest(options.clientVersion))
      ).pipe(
        Effect.tap((response) =>
          Effect.sync(() => {
            initialized = negotiated(response);
          })
        )
      ),
      newSession: (cwd, session) =>
        call("session/new", () =>
          agent.request("session/new", {
            cwd,
            mcpServers: [...(session?.mcpServers ?? [])],
            ...withMeta(session?.meta),
          })
        ),
      pid: options.pid,
      prompt: (sessionId, blocks) =>
        call("session/prompt", () =>
          agent.request("session/prompt", { prompt: blocks, sessionId })
        ).pipe(settling(updates)),
      reopen: (sessionId, cwd, session) =>
        Effect.suspend(() => {
          const request = {
            cwd,
            mcpServers: [...(session?.mcpServers ?? [])],
            sessionId,
            ...withMeta(session?.meta),
          };
          switch (initialized.reopen) {
            case "resume":
              return Effect.map(
                call("session/resume", () =>
                  agent.request("session/resume", request)
                ),
                (resumed): SessionState => resumed ?? {}
              );
            case "load":
              return Effect.map(
                updates.dropping(
                  call("session/load", () =>
                    agent.request("session/load", request)
                  )
                ),
                (loaded): SessionState => loaded ?? {}
              );
            default:
              return Effect.succeed(null);
          }
        }),
      setConfigOption: (sessionId, configId, value) =>
        call("session/set_config_option", () =>
          agent.request(
            "session/set_config_option",
            typeof value === "boolean"
              ? { configId, sessionId, type: "boolean" as const, value }
              : { configId, sessionId, value }
          )
        ),
      setMode: (sessionId, modeId) =>
        Effect.asVoid(
          call("session/set_mode", () =>
            agent.request("session/set_mode", { modeId, sessionId })
          )
        ),
      // Asked to say when no turn runs rather than start one: the host's queue decides that.
      // Answered once the updates the agent sent before it are handled, as a prompt is: what it
      // was doing meanwhile is known when the steer is.
      steer: (sessionId, blocks) =>
        Effect.map(
          call(STEERING_METHOD, () =>
            agent.request<unknown>(STEERING_METHOD, {
              _meta: { steering: { idleBehavior: "promptRequired" } },
              prompt: blocks,
              sessionId,
            })
          ).pipe(settling(updates)),
          steeredOf
        ),
    } satisfies AcpAgent;
  });

/**
 * Starts the agent described by a launch: command, args and env, already wrapped in whatever
 * confines it. The process and the connection end with the surrounding scope.
 */
export const spawnAcpAgent = (
  launch: AgentLaunch,
  options: {
    /** The editor's own version, which `initialize` tells the agent. */
    readonly clientVersion: string;
    readonly cwd: string;
    /**
     * The environment the agent starts from, under the launch's own variables: the server's
     * (`ServerConfig`), not whatever the process happens to have.
     */
    readonly env: Readonly<Record<string, string>>;
    readonly handlers: AcpHandlers;
  }
): Effect.Effect<
  AcpAgent,
  AcpSpawnError,
  Scope.Scope | ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function* () {
    const { handlers } = options;
    const context = yield* Effect.context<never>();
    const exitSignal = yield* Deferred.make<AcpExit>();

    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    // What the SDK writes, to the agent's stdin; ended when the SDK closes its side.
    const input = yield* Queue.unbounded<Uint8Array, Cause.Done>();
    const child = yield* spawner
      .spawn(
        ChildProcess.make(launch.command, launch.args, {
          cwd: options.cwd,
          // Its own process group (the spawner's default): `npx` starts the real agent as a
          // grandchild, and stopping the agent stops the group.
          env: { ...options.env, ...launch.env },
          extendEnv: false,
          forceKillAfter: KILL_AFTER,
          stdin: Stream.fromQueue(input),
        })
      )
      .pipe(
        Effect.mapError(
          (error) =>
            new AcpSpawnError({
              command: launch.command,
              message: error.message,
            })
        )
      );
    // Detached: it ends with the process, which the scope stops, and says how it ended to
    // whoever waits, the scope's own finalizers included.
    yield* child.exitCode.pipe(
      Effect.match({
        onFailure: (error): AcpExit => ({
          code: null,
          signal: signalOf(error),
        }),
        onSuccess: (code): AcpExit => ({ code, signal: null }),
      }),
      Effect.flatMap((exit) => Deferred.succeed(exitSignal, exit)),
      Effect.forkDetach
    );
    yield* child.stderr.pipe(
      Stream.decodeText(),
      Stream.runForEach((text) => handlers.onStderr(text.trimEnd())),
      Effect.ignore,
      Effect.forkScoped
    );

    const stream = ndJsonStream(
      new WritableStream<Uint8Array>({
        close: () => {
          Queue.endUnsafe(input);
        },
        write: (chunk) => {
          // Its input ended, the agent never reads what is written now: rejected, as a stream's
          // callback reports a failed write.
          if (!Queue.offerUnsafe(input, chunk)) {
            throw new Error("the agent's input is closed");
          }
        },
      }),
      Stream.toReadableStreamWith(child.stdout, context)
    );

    return yield* connectAcpAgent({
      clientVersion: options.clientVersion,
      exited: exitSignal,
      handlers,
      pid: child.pid,
      stream,
    });
  });
