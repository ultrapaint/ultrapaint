/**
 * `chats`: a chat's agent lists and reads every chat of the project (ADR 0187), and starts and
 * drives other chats when the person's prompt asks it to (ADR 0186). Each is an ordinary chat of
 * the editor, which the person opens and carries on; what the agent sends it is marked as sent by
 * the chat that started it. One tool with an action, as `handoff` is: every agent reads every
 * tool's schema, every session.
 */
import {
  type ChatSender,
  isBusy,
  isModelOption,
  isStopping,
  isWaiting,
  summarise,
  type Thread,
  type ThreadItem,
} from "@ultrapaint/contracts/threads";
import { Effect, Queue, Schema, Semaphore, Stream } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { EventBus } from "../../events.ts";
import { AgentConfigs } from "../threads/agent-configs.ts";
import { ThreadSessions } from "../threads/thread-session.ts";
import { ThreadStore } from "../threads/thread-store.ts";
import { CallingThread } from "./access.ts";
import { doing, missing, opt, reported, ToolFailure } from "./tool-helpers.ts";

/** At most this many chats a chat started work at once: a loop gone wrong opens no more. */
const MAX_RUNNING_CHATS = 4;

/**
 * How long one `wait` waits before it answers "working", by the calling chat's agent: Claude Code
 * is started with its MCP calls' limit lifted (`MCP_TOOL_TIMEOUT`, acp's `built-in/claude-code`);
 * any other agent gives up on a call at its own limit, Codex's a minute, so it waits again.
 */
const waitCapFor = (agentId: string) =>
  agentId === "claude-code" ? "10 minutes" : "50 seconds";

/** How long a model named waits for a new chat's agent to tell its models. */
const MODELS_WAIT = "20 seconds";

/** How many chats `list` gives, the most recently updated: the rest it counts. */
const MAX_LISTED = 20;

const CHATS_ACTIONS = [
  "list",
  "read",
  "start",
  "send",
  "wait",
  "stop",
] as const;

/** Where a chat stands, in the words the agent passes on. */
const ChatState = Schema.Literals([
  "working",
  "waiting on the user",
  "done",
  "stopped",
  "failed",
]);

const ChatReport = Schema.Struct({
  /** Its last message, once its turn ended: what it answered. */
  answer: opt(Schema.String),
  /** Its last turn's prompt. */
  asked: opt(Schema.String),
  chat: Schema.String,
  /** The files its last turn changed. */
  files: opt(Schema.Array(Schema.String)),
  /** What it waits on the user for: a question or a permission. */
  question: opt(Schema.String),
  state: ChatState,
  title: Schema.String,
});
type ChatReport = typeof ChatReport.Type;

/** A chat's row in `list`. */
const ChatRow = Schema.Struct({
  agent: Schema.String,
  chat: Schema.String,
  /** The person put it aside (ADR 0141). */
  settled: opt(Schema.Literal(true)),
  /** The id of the chat that started it (ADR 0186). */
  startedBy: opt(Schema.String),
  state: ChatState,
  title: Schema.String,
});
type ChatRow = typeof ChatRow.Type;

/**
 * What `chats` answers: one chat's report, or for `list` the chats and how many more there are.
 * One object either way, as MCP asks of a tool's output schema.
 */
const ChatsAnswer = Schema.Struct({
  ...ChatReport.fields,
  chat: opt(Schema.String),
  chats: opt(Schema.Array(ChatRow)),
  more: opt(Schema.Number),
  state: opt(ChatState),
  title: opt(Schema.String),
});

export const Chats = Tool.make("chats", {
  description:
    "List or read any chat. Start other chats only when the user asks: start (prompt; title, agent, model), then send, wait (for its turn's end) or stop one you started.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    action: Schema.Literals(CHATS_ACTIONS),
    agent: opt(Schema.String),
    chat: opt(Schema.String),
    model: opt(Schema.String),
    prompt: opt(Schema.String),
    title: opt(Schema.String),
  }),
  success: ChatsAnswer,
}).annotateMerge(doing("edit"));

export const ChatTools = Toolkit.make(Chats);

/** Where a chat stands: waiting on the user first, as its row in the list says. */
const stateOf = (
  thread: Thread,
  items: readonly ThreadItem[]
): ChatReport["state"] => {
  if (isWaiting({ summary: summarise(items) })) {
    return "waiting on the user";
  }
  if (isBusy(thread.status)) {
    return "working";
  }
  if (thread.status === "error") {
    return "failed";
  }
  const end = items.findLast((i) => i.kind === "turn_end");
  return end?.kind === "turn_end" && end.stopReason === "cancelled"
    ? "stopped"
    : "done";
};

/** What the agent hears of a chat: where it stands and, once its turn ended, what it said. */
const reportOf = (thread: Thread, items: readonly ThreadItem[]): ChatReport => {
  const state = stateOf(thread, items);
  // As the turn card counts them: a review round's findings and a prompt sent into the turn under
  // way started no turn.
  const asked = items.findLast(
    (i) => i.kind === "user" && i.review === undefined && i.steer !== true
  );
  const base = {
    ...(asked?.kind === "user" && { asked: asked.text }),
    chat: thread.id,
    state,
    title: thread.title,
  };
  if (state === "waiting on the user") {
    return { ...base, question: summarise(items).text };
  }
  if (state === "working") {
    return base;
  }
  const end = items.findLast((i) => i.kind === "turn_end");
  // Its last turn's own words: a turn stopped before it said anything has no answer.
  const prompted = items.findLastIndex((i) => i.kind === "user");
  const answer = items.slice(prompted + 1).findLast((i) => i.kind === "agent");
  return {
    ...base,
    ...(answer?.kind === "agent" && { answer: answer.text }),
    ...(end?.kind === "turn_end" &&
      end.changedFiles.length > 0 && { files: end.changedFiles }),
  };
};

const rowOf = (thread: Thread, items: readonly ThreadItem[]): ChatRow => ({
  agent: thread.agentId,
  chat: thread.id,
  ...(thread.settledAt !== undefined && { settled: true }),
  ...(thread.startedBy !== undefined && {
    startedBy: thread.startedBy.threadId,
  }),
  state: stateOf(thread, items),
  title: thread.title,
});

/** The model option of a new chat and the value `named` is in it, by its value or its name. */
const modelOf = (chat: Thread, named: string) => {
  const wanted = named.toLowerCase();
  const option = chat.configOptions?.find(isModelOption);
  const choice = option?.options.find(
    (c) => c.value.toLowerCase() === wanted || c.name.toLowerCase() === wanted
  );
  return option && choice && { option: option.id, value: choice.value };
};

/** Why a new chat cannot take model `named`: its agent's models unread yet, or not among them. */
const noModel = (agent: string, chat: Thread, named: string) => {
  const option = chat.configOptions?.find(isModelOption);
  return option === undefined
    ? `${agent}'s models are not known yet: start it without a model`
    : `${agent} has no model ${named}; it has ${option.options.map((c) => c.value).join(", ")}`;
};

export const ChatToolsLive = ChatTools.toLayer(
  Effect.gen(function* () {
    const sessions = yield* ThreadSessions;
    const store = yield* ThreadStore;
    const agents = yield* AgentConfigs;
    const events = yield* EventBus;
    // One start at a time: an agent's calls made side by side each count the chats at work.
    const starting = yield* Semaphore.make(1);

    /** The chat calling: an agent outside the editor has its own harness's chats. */
    const caller = Effect.gen(function* () {
      const threadId = yield* Effect.service(CallingThread);
      const thread =
        threadId === undefined ? undefined : yield* store.get(threadId);
      return (
        thread ??
        (yield* missing(
          "chats are the editor's chats' own: outside the editor, start one in your own harness"
        ))
      );
    });

    const startedBy = (thread: Thread): ChatSender => ({
      threadId: thread.id,
      title: thread.title,
    });

    /** The chats `parent` started, newest first. */
    const childrenOf = (parent: Thread) =>
      Effect.map(store.list, (all) =>
        all.filter((t) => t.startedBy?.threadId === parent.id)
      );

    /**
     * The chat `chat` names among `among`, by its id or its title; refused with `refusal` when
     * none is, and with their ids when two share the title.
     */
    const pick = Effect.fnUntraced(function* (
      among: readonly Thread[],
      chat: string,
      refusal: string
    ) {
      const byId = among.find((t) => t.id === chat);
      if (byId !== undefined) {
        return byId;
      }
      const titled = among.filter((t) => t.title === chat);
      if (titled.length > 1) {
        return yield* missing(
          `${titled.length} chats are titled ${chat}: name one by its id, ${titled.map((t) => t.id).join(" or ")}`
        );
      }
      return titled[0] ?? (yield* missing(refusal));
    });

    /** Any chat of the project, by its id or its title. */
    const chatNamed = Effect.fnUntraced(function* (chat: string | undefined) {
      if (chat === undefined) {
        return yield* missing(
          "name the chat, by its id or its title: list gives them"
        );
      }
      return yield* pick(
        yield* store.list,
        chat,
        `no chat ${chat}: list gives the chats there are`
      );
    });

    /** A chat `parent` started, by its id or its title. */
    const childNamed = Effect.fnUntraced(function* (
      parent: Thread,
      chat: string | undefined
    ) {
      const children = yield* childrenOf(parent);
      const yours =
        children.length === 0
          ? "you started none"
          : `yours: ${children.map((t) => `${t.id} (${t.title})`).join(", ")}`;
      if (chat === undefined) {
        return yield* missing(`name the chat, by the id start gave; ${yours}`);
      }
      return yield* pick(
        children,
        chat,
        `${chat} is no chat you started: you can read it, as any chat; ${yours}`
      );
    });

    /** The chats most recently updated, and how many more there are. */
    const list = Effect.gen(function* () {
      const all = yield* store.list;
      const chats = yield* Effect.forEach(all.slice(0, MAX_LISTED), (t) =>
        Effect.map(store.items(t.id), (items) => rowOf(t, items))
      );
      return {
        chats,
        ...(all.length > MAX_LISTED && { more: all.length - MAX_LISTED }),
      };
    });

    const report = Effect.fnUntraced(function* (threadId: string) {
      const thread = yield* store.get(threadId);
      if (thread === undefined) {
        return yield* missing(`chat ${threadId} was deleted`);
      }
      return reportOf(thread, yield* store.items(threadId));
    });

    /** A prompt to a chat `parent` started, marked as `parent`'s: queued while the chat works. */
    const sendFrom = Effect.fnUntraced(function* (
      parent: Thread,
      chatId: string,
      text: string | undefined
    ) {
      if (text === undefined || text.trim() === "") {
        return yield* missing("say the prompt to send, in `prompt`");
      }
      const session = yield* sessions.of(chatId);
      yield* reported(
        session.prompt({
          attachments: [],
          from: startedBy(parent),
          text,
          threadId: chatId,
        })
      );
    });

    const stopChat = (chatId: string) =>
      Effect.flatMap(sessions.of(chatId), (s) => s.stop);

    /**
     * Once `done` holds of the threads, looked at again each time one changes: subscribed before
     * the first look, so no change slips between the two.
     */
    const until = (done: Effect.Effect<boolean>) =>
      Effect.scoped(
        Effect.gen(function* () {
          const changed = yield* Queue.sliding<void>(1);
          yield* Effect.forkScoped(
            Stream.runForEach(events.subscribe("agent"), () =>
              Queue.offer(changed, undefined)
            ),
            { startImmediately: true }
          );
          while (!(yield* done)) {
            yield* Queue.take(changed);
          }
        })
      );

    /** The chat is no longer working, or waits on the user. */
    const settled = (threadId: string) =>
      Effect.gen(function* () {
        const thread = yield* store.get(threadId);
        if (thread === undefined) {
          return true;
        }
        const items = yield* store.items(threadId);
        return (
          !isBusy(thread.status) || isWaiting({ summary: summarise(items) })
        );
      });

    /** The calling chat's turn is being stopped, or is over: what it waits on goes with it. */
    const callerStopped = (threadId: string) =>
      Effect.map(
        store.get(threadId),
        (thread) =>
          thread === undefined ||
          isStopping(thread.status) ||
          !isBusy(thread.status)
      );

    /** The agent `start` names, by its id or its name; the calling chat's when it names none. */
    const agentFor = Effect.fnUntraced(function* (
      parent: Thread,
      named: string | undefined
    ) {
      const known = yield* agents.list;
      const wanted = named?.toLowerCase();
      const agent =
        wanted === undefined
          ? known.find((a) => a.id === parent.agentId)
          : known.find(
              (a) =>
                a.id.toLowerCase() === wanted || a.name.toLowerCase() === wanted
            );
      return (
        agent ??
        (yield* missing(
          `no agent ${named ?? parent.agentId}; there are ${known.map((a) => `${a.id} (${a.name})`).join(", ")}`
        ))
      );
    });

    /** A chat once its agent told its models, or as it is after `MODELS_WAIT`. */
    const modelsRead = (chatId: string) =>
      Effect.gen(function* () {
        const told = Effect.map(store.get(chatId), (t) =>
          Boolean(t?.configOptions?.some(isModelOption))
        );
        yield* Effect.raceAll([until(told), Effect.sleep(MODELS_WAIT)]);
        return (
          (yield* store.get(chatId)) ??
          (yield* missing(`chat ${chatId} was deleted`))
        );
      });

    /**
     * A chat just started: its model (the one named, or on the caller's own agent the caller's, so
     * delegating never moves the work to a costlier model than the person chose), then its prompt.
     */
    const configureAndSend = Effect.fnUntraced(function* (
      parent: Thread,
      child: Thread,
      agentName: string,
      params: typeof Chats.parametersSchema.Type
    ) {
      const session = yield* sessions.of(child.id);
      const named = params.model;
      // A new chat's agent may still be telling its models: a model named waits for them a while.
      const models =
        named === undefined || child.configOptions?.some(isModelOption)
          ? child
          : yield* modelsRead(child.id);
      const wanted =
        named ??
        (child.agentId === parent.agentId
          ? parent.configOptions?.find(isModelOption)?.currentValue
          : undefined);
      const model = wanted === undefined ? undefined : modelOf(models, wanted);
      if (named !== undefined && model === undefined) {
        return yield* missing(noModel(agentName, models, named));
      }
      if (model !== undefined) {
        yield* reported(session.setConfigOption(model.option, model.value));
      }
      yield* sendFrom(parent, child.id, params.prompt);
    });

    const start = Effect.fnUntraced(function* (
      parent: Thread,
      params: typeof Chats.parametersSchema.Type
    ) {
      if (parent.startedBy !== undefined) {
        return yield* missing(
          "a chat another chat started starts none: ask the chat that started you, or the user"
        );
      }
      if (params.prompt === undefined || params.prompt.trim() === "") {
        return yield* missing("start takes the prompt the new chat is sent");
      }
      const running = (yield* childrenOf(parent)).filter((t) =>
        isBusy(t.status)
      );
      if (running.length >= MAX_RUNNING_CHATS) {
        return yield* missing(
          `${MAX_RUNNING_CHATS} chats you started are working: wait for one, or stop one`
        );
      }
      const agent = yield* agentFor(parent, params.agent);
      const child = yield* reported(
        sessions.create({
          agentId: agent.id,
          startedBy: startedBy(parent),
          title: params.title,
        })
      );
      // Whatever fails once the chat is made takes it away again: no chat is left behind.
      yield* configureAndSend(parent, child, agent.name, params).pipe(
        Effect.onError(() => Effect.ignore(sessions.delete(child.id)))
      );
      return yield* report(child.id);
    });

    const wait = Effect.fnUntraced(function* (parent: Thread, child: Thread) {
      // The caller's stop may end this call before the race sees it: the chat stops all the same.
      const stopWithCaller = Effect.flatMap(
        callerStopped(parent.id),
        (stopping) => (stopping ? stopChat(child.id) : Effect.void)
      );
      const outcome = yield* Effect.raceAll([
        Effect.as(until(settled(child.id)), "settled" as const),
        Effect.as(until(callerStopped(parent.id)), "stopped" as const),
        Effect.as(Effect.sleep(waitCapFor(parent.agentId)), "cap" as const),
      ]).pipe(Effect.onInterrupt(() => Effect.ignore(stopWithCaller)));
      if (outcome === "stopped") {
        yield* stopChat(child.id);
      }
      return yield* report(child.id);
    });

    return ChatTools.of({
      chats: Effect.fn("ChatTools.chats")(function* (params) {
        const parent = yield* caller;
        if (params.action === "list") {
          return yield* list;
        }
        if (params.action === "read") {
          return yield* report((yield* chatNamed(params.chat)).id);
        }
        if (params.action === "start") {
          return yield* starting.withPermits(1)(start(parent, params));
        }
        // The rest act on a chat: only on one the caller started.
        const child = yield* childNamed(parent, params.chat);
        switch (params.action) {
          case "wait":
            return yield* wait(parent, child);
          case "stop": {
            yield* stopChat(child.id);
            return yield* report(child.id);
          }
          default: {
            // send: the one action left.
            yield* sendFrom(parent, child.id, params.prompt);
            return yield* report(child.id);
          }
        }
      }),
    });
  })
);
