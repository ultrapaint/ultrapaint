import { Schema } from "effect";
import { FileId, Json } from "./base.ts";
import { LookPlace } from "./components.ts";
import {
  Category,
  CheckKind,
  DecidedBy,
  formatReviewModel,
  type ReviewModel,
  ReviewSettings,
  Severity,
} from "./review.ts";

/**
 * The agents that ship built in, each declared once by its descriptor in acp's `built-in`
 * (`BUILT_IN_AGENTS`, which must name exactly these). Their ids are here, below acp, because the
 * desktop's shell bridge names them on the wire.
 */
export const BuiltInAgentId = Schema.Literals(["claude-code", "codex"]);
export type BuiltInAgentId = typeof BuiltInAgentId.Type;

export const AgentConfig = Schema.Struct({
  args: Schema.Array(Schema.String),
  authHint: Schema.optional(Schema.String),
  builtIn: Schema.Boolean,
  /** Executable; resolved through PATH or `npx` when `package` is set. */
  command: Schema.String,
  env: Schema.Record(Schema.String, Schema.String),
  id: Schema.String,
  name: Schema.String,
  /** npm package that provides the command, used for `npx` fallback and install hints. */
  package: Schema.optional(Schema.String),
  /**
   * Environment the agent needs when it runs inside the sandbox, typically to stop it from
   * starting a sandbox of its own: one cannot start inside another.
   */
  sandboxEnv: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  /** Sent as `session/new` `_meta` when the agent runs inside the sandbox, for the same reason. */
  sandboxMeta: Schema.optional(Json),
  /**
   * Where the agent keeps its own login, sessions and caches. Readable and writable inside the
   * sandbox, wherever they are. `~` is the user's home directory, `<uid>` their user id. A
   * trailing `/` says the path is a directory, which is made if it is missing: on Linux nothing
   * the agent may write can come into being inside the sandbox unless it exists beforehand.
   */
  stateDirs: Schema.optional(Schema.Array(Schema.String)),
});
export type AgentConfig = typeof AgentConfig.Type;

/**
 * Where a thread is with its agent: `idle`, `running` (from the prompt on, the agent's start
 * included), `cancelling`, `unresponsive` and `error`. A thread file read at start is idle
 * whatever it says, so one written with an older status (`starting`, `closed`) still reads.
 */
export const ThreadStatus = Schema.Literals([
  "idle",
  "running",
  /** The design's review models look at what the turn made (ADR 0020); the designer waits. */
  "reviewing",
  "cancelling",
  /**
   * The agent was asked to stop and has not confirmed it in 10 seconds (ADR 0002): the person
   * may force stop the turn, which ends the agent's process.
   */
  "unresponsive",
  "error",
]);
export type ThreadStatus = typeof ThreadStatus.Type;

/**
 * The agent was asked to stop its turn and has not ended it: `cancelling`, or `unresponsive` once
 * the stop has gone unconfirmed (ADR 0002). A turn that ends from either was stopped.
 */
export const isStopping = (status: ThreadStatus | undefined): boolean =>
  status === "cancelling" || status === "unresponsive";

/**
 * The agent is on a turn, or stopping one: a prompt sent now waits in the thread's queue, the
 * agent cannot be switched, and stopping the server would cut it off.
 */
export const isBusy = (status: ThreadStatus | undefined): boolean =>
  status === "running" || status === "reviewing" || isStopping(status);

/**
 * The agent waits on the person: a question it asked or a permission it needs is undecided (its
 * `summary` says so), whether its turn is still under way or not.
 */
export const isWaiting = (thread: {
  readonly summary?: { readonly waiting: boolean } | undefined;
}): boolean => thread.summary?.waiting === true;

/**
 * A setting the agent's session offers: its model, reasoning effort, and the like. A `boolean`
 * is on or off (its choices `true` and `false`) and is set as a boolean; a select, the kind a
 * thread written before kept without saying, is one of its choices.
 */
export const ConfigOption = Schema.Struct({
  category: Schema.optional(Schema.String),
  currentValue: Schema.String,
  id: Schema.String,
  name: Schema.String,
  options: Schema.Array(
    Schema.Struct({
      description: Schema.optional(Schema.String),
      name: Schema.String,
      value: Schema.String,
    })
  ),
  type: Schema.optional(Schema.Literals(["select", "boolean"])),
});
export type ConfigOption = typeof ConfigOption.Type;

const SessionMode = Schema.Struct({
  description: Schema.optional(Schema.String),
  id: Schema.String,
  name: Schema.String,
});
type SessionMode = typeof SessionMode.Type;

/** Whether an option chooses the model. Agents say so by category; some only by its id. */
export const isModelOption = (option: ConfigOption): boolean =>
  option.category === "model" || option.id === "model";

type Choice = ConfigOption["options"][number];

const DEFAULT_CHOICE_RE = /^default\b/i;

/** A choice that leaves the pick to the agent ("Default (recommended)"): it names nothing. */
const isUnnamed = (choice: Choice) =>
  choice.value === "default" || DEFAULT_CHOICE_RE.test(choice.name);

const EFFORT_RE = /effort|thought|thinking|reasoning/i;

/** Whether an option sets how hard the model thinks. */
export const isEffortOption = (option: ConfigOption): boolean =>
  option.category === "thought_level" || EFFORT_RE.test(option.id);

/**
 * Whether an option is Claude Code's main-thread persona (`agent`): one of the person's own
 * subagents (`~/.claude/agents`) to run the whole chat as. A chat here is the agent itself, and
 * the picker already has an Agent row, so it is never offered.
 */
export const isPersonaOption = (agentId: string, option: ConfigOption) =>
  agentId === "claude-code" && option.id === "agent";

/** The choices an option offers by name, without the agent's unnamed default. */
export const namedChoices = (option: ConfigOption): readonly Choice[] => {
  const named = option.options.filter((c) => !isUnnamed(c));
  return named.length > 0 ? named : option.options;
};

/**
 * The named choice the agent's unnamed default stands for, where it offers one: the first model
 * it names; for effort, medium, the level the Claude adapter itself recommends.
 */
export const defaultChoice = (option: ConfigOption): string | undefined => {
  if (!option.options.some(isUnnamed)) {
    return undefined;
  }
  const named = namedChoices(option);
  const medium = isEffortOption(option)
    ? named.find((c) => c.value === "medium")
    : undefined;
  return (medium ?? named[0])?.value;
};

/**
 * The options with named choices for the model and the effort: where the agent's own default is
 * current, the choice it stands for. A thread always says what it answers with.
 */
export const withNamedChoices = (
  options: readonly ConfigOption[]
): readonly ConfigOption[] =>
  options.map((o) => {
    if (!(isModelOption(o) || isEffortOption(o))) {
      return o;
    }
    const fallback = defaultChoice(o);
    return fallback === undefined ||
      namedChoices(o).some((c) => c.value === o.currentValue)
      ? o
      : { ...o, currentValue: fallback };
  });

/**
 * The value `offered` has now for `value`, chosen among the choices of `before`; undefined where
 * it offers it no more. A model is the one its name says ("Opus 5.5"), as the person read it when
 * they chose it: an agent's update may give its value (`opus`) to a newer model, or the model
 * another value. Where no model goes by that name any more, the value stands, whatever it means.
 */
export const offeredChoice = (
  offered: ConfigOption,
  before: Pick<ConfigOption, "options"> | undefined,
  value: string
): string | undefined => {
  const same = offered.options.find((c) => c.value === value);
  const name = isModelOption(offered)
    ? before?.options.find((c) => c.value === value)?.name
    : undefined;
  return name === undefined || same?.name === name
    ? same?.value
    : (offered.options.find((c) => c.name === name) ?? same)?.value;
};

/** The model a thread answers with, by the name its agent gives it; undefined when none says. */
export const modelNameOf = (
  options: readonly ConfigOption[] | undefined
): string | undefined => {
  const model = withNamedChoices(options ?? []).find(isModelOption);
  return model?.options.find((c) => c.value === model.currentValue)?.name;
};

const AUTO_MODE_RE = /^auto\b/i;

/** The mode a thread starts in: the agent's automatic one where it has it, else its current one. */
export const startingMode = (
  modes: readonly SessionMode[] | undefined,
  current: string | undefined
) =>
  modes?.find((m) => m.id === "auto" || AUTO_MODE_RE.test(m.name))?.id ??
  current;

/** What a board's pick stands for (ADR 0016, B6). */
export const BoardPickKind = Schema.Literals([
  "token",
  "group",
  "textStyle",
  "foundation",
  "guideline",
  "pattern",
  "systemComponent",
  "appComponent",
]);
export type BoardPickKind = typeof BoardPickKind.Type;

/**
 * The most a text file attached to a prompt holds (ADR 0019): 100 KB, about 25,000 tokens of the
 * agent's context. The editor measures a file in bytes, the wire its text in characters, which
 * are never more.
 */
export const TEXT_ATTACHMENT_LIMIT = 100_000;

export const PromptAttachment = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("file"), path: Schema.String }),
  /** A node of a design document the user has selected on the canvas. */
  Schema.Struct({
    /** Whether the node is an instance of a component (ADR 0015). */
    component: Schema.optional(Schema.Boolean),
    /** The page's file, or the canvas's `canvas.json` for a node beside the pages. */
    file: Schema.String,
    kind: Schema.Literal("selection"),
    name: Schema.String,
    nodeId: Schema.String,
  }),
  Schema.Struct({
    dataUrl: Schema.String,
    kind: Schema.Literal("image"),
    name: Schema.String,
  }),
  /**
   * A text file from the person's disk, read into the prompt (ADR 0019): its name and its text,
   * at most `TEXT_ATTACHMENT_LIMIT` characters.
   */
  Schema.Struct({
    kind: Schema.Literal("text"),
    name: Schema.String,
    text: Schema.String.check(Schema.isMaxLength(TEXT_ATTACHMENT_LIMIT)),
  }),
  /**
   * What the user has picked on a board of Design system or the Library (ADR 0016, B11): a
   * token, a colour group, a text style, a foundation, a guideline, a component, a system
   * component's look at a variant and a state, an app component's variant.
   */
  Schema.Struct({
    /** What it is now, as the editor shows it: a token's value in each theme, a text style's fields. */
    detail: Schema.optional(Schema.String),
    /**
     * The file it is kept in: `design-system.json`, DESIGN.md, the component's file (which a
     * system component in its default look does not have yet).
     */
    file: Schema.String,
    kind: Schema.Literal("board"),
    /** The token's, the group's, the style's, the foundation's, the section's or the component's. */
    name: Schema.String,
    pick: BoardPickKind,
    /**
     * Where in a component the pick is (ADR 0015): a system component's look at a variant's
     * member, a state or a state in a member; an app component's choice at a member, its `axis`
     * the property. Absent for the component as a whole.
     */
    place: Schema.optional(LookPlace),
  }),
]);
export type PromptAttachment = typeof PromptAttachment.Type;
export type BoardAttachment = Extract<PromptAttachment, { kind: "board" }>;

/** A prompt waiting for the agent's turn to end, in the order the person keeps (ADR 0019). */
/**
 * The chat a started chat's prompt came from, or that started it (ADR 0002): its id, and its title
 * as it was then, kept for when that chat is deleted.
 */
export const ChatSender = Schema.Struct({
  threadId: Schema.String,
  title: Schema.String,
});
export type ChatSender = typeof ChatSender.Type;

export const QueuedPrompt = Schema.Struct({
  at: Schema.Number,
  attachments: Schema.Array(PromptAttachment),
  /** Being edited in the composer: nothing in the queue is sent until it is saved or let go. */
  editing: Schema.optional(Schema.Boolean),
  /** Sent by another chat, which started this one (ADR 0002), not typed by the person. */
  from: Schema.optional(ChatSender),
  id: Schema.String,
  /**
   * Sent now, into the turn under way: it goes once the agent's running step ends, and back to
   * waiting its turn if the turn ends first.
   */
  steering: Schema.optional(Schema.Boolean),
  text: Schema.String,
});
export type QueuedPrompt = typeof QueuedPrompt.Type;

/**
 * What the person does to a queued prompt they edit in the composer (ADR 0019): `start` holds
 * the queue, `save` gives it its new words and attachments, and `save` or `cancel` lets the
 * queue go on.
 */
export const QueuedEdit = Schema.Union([
  Schema.Struct({ action: Schema.Literal("start") }),
  Schema.Struct({ action: Schema.Literal("cancel") }),
  Schema.Struct({
    action: Schema.Literal("save"),
    attachments: Schema.Array(PromptAttachment),
    text: Schema.String,
  }),
]);
export type QueuedEdit = typeof QueuedEdit.Type;

/**
 * Where a prompt sent while the agent works goes: `queue` waits for the turn to end, `steer`
 * goes into the turn (ADR 0019).
 */
export const FollowUp = Schema.Literals(["queue", "steer"]);
export type FollowUp = typeof FollowUp.Type;

/**
 * What a thread works on, from its first prompt: the node attached to it, or the page when no node
 * was: what the chats' list finds a page's threads by.
 */
export const ThreadScope = Schema.Struct({
  /** Whether the node is an instance of a component, which gives it the component colour. */
  component: Schema.optional(Schema.Boolean),
  /** How many nodes the first prompt attached, when more than one. */
  count: Schema.optional(Schema.Number),
  /** The page's file, or the canvas's `canvas.json` for a node beside the pages. */
  file: Schema.String,
  name: Schema.String,
  /** Absent when the scope is a whole page. */
  nodeId: Schema.optional(Schema.String),
});
export type ThreadScope = typeof ThreadScope.Type;

/**
 * What a thread is for (ADR 0017): `design` makes the designs, `implement` turns them into the
 * application's code. Both write the repository (ADR 0002); the purpose decides the briefing and
 * whether the review looks at its turns. Threads written before there was a purpose are design
 * threads.
 */
export const ThreadPurpose = Schema.Literals(["design", "implement"]);
export type ThreadPurpose = typeof ThreadPurpose.Type;

/** How full the agent's context is, as it last said (ACP's `usage_update`), and what it cost. */
export const ContextUsage = Schema.Struct({
  /** What the session has cost so far. */
  cost: Schema.optional(
    Schema.Struct({ amount: Schema.Number, currency: Schema.String })
  ),
  /** The context window, in tokens. */
  size: Schema.Number,
  /** The tokens in it now. */
  used: Schema.Number,
});
export type ContextUsage = typeof ContextUsage.Type;

/** A command a prompt may start with; the server expands it into the task it stands for. */
export const SlashCommand = Schema.Struct({
  /** What goes after the command, for the composer's hint: `<route>`. */
  argument: Schema.optional(Schema.String),
  description: Schema.String,
  /** Without the slash: `init`. */
  name: Schema.String,
});
export type SlashCommand = typeof SlashCommand.Type;

/**
 * A thread is not tied to an agent: `agentId` is the one its next prompt goes to, and the user
 * can switch it between prompts. Its session starts with the first prompt that needs it, so a
 * thread exists before any agent does.
 */
export const Thread = Schema.Struct({
  /**
   * The commands the agent's own session offers after a `/` (ACP's available commands), as it
   * last said: the composer offers them after the editor's, and they go to the agent as typed.
   */
  agentCommands: Schema.optional(Schema.Array(SlashCommand)),
  agentId: Schema.String,
  /**
   * When anything of the thread last changed, news or not (ADR 0019): what tells an editor which
   * of two copies of a thread is the later, where `updatedAt` stays put for a change that is no
   * news (a rename, a settling). Absent on a thread not changed since it was made.
   */
  changedAt: Schema.optional(Schema.Number),
  /**
   * The session's options. Before the session exists these are the agent's options as a
   * previous session reported them, and what is chosen here is applied when it starts.
   */
  configOptions: Schema.optional(Schema.Array(ConfigOption)),
  /** How full the agent's context is, as it last said; the session's, gone with it. */
  context: Schema.optional(ContextUsage),
  createdAt: Schema.Number,
  currentModeId: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
  id: Schema.String,
  /** Advertised session modes, generic. */
  modes: Schema.optional(Schema.Array(SessionMode)),
  /**
   * The title was given when the thread was made (the setup chat's, ADR 0007): the titles the
   * agent's session suggests leave it as it is.
   */
  named: Schema.optional(Schema.Boolean),
  /** `design` when absent. */
  purpose: Schema.optional(ThreadPurpose),
  /**
   * Prompts sent while the agent was working, oldest first: each is sent when a turn ends, and
   * waits after a turn that was stopped or failed until the user sends it.
   */
  queued: Schema.optional(Schema.Array(QueuedPrompt)),
  /**
   * This design's own review settings (ADR 0020), from the composer's Review chip: over the
   * project's, field by field. Absent, the project's hold.
   */
  review: Schema.optional(ReviewSettings),
  /** Whether the agent process is confined to the repository by the operating system. */
  sandboxed: Schema.optional(Schema.Boolean),
  scope: Schema.optional(ThreadScope),
  sessionId: Schema.optional(Schema.String),
  /**
   * When the designer settled the chat (ADR 0019): put aside, in the list's closed Settled group.
   * Cleared by them, and by the thread itself when a prompt starts a turn, its agent asks
   * something or its turn fails, so what needs them never stays hidden.
   */
  settledAt: Schema.optional(Schema.Number),
  /**
   * The design skills this chat is told, from the composer's Skill picker (ADR 0019): `ultrapaint`
   * for the design skill, a project's own skill by its file's repo-relative path. Empty, the chat
   * is told no design skill and works as a plain agent. Absent, the project's defaults hold.
   */
  skills: Schema.optional(Schema.Array(Schema.String)),
  /**
   * The chat whose agent started this one through the editor's `chats` tool (ADR 0002): only that
   * chat drives it, and it starts no chats of its own. Absent on a chat the person started.
   */
  startedBy: Schema.optional(ChatSender),
  status: ThreadStatus,
  /**
   * The thread's last line, whether it waits on the user and when its last turn began (the
   * person's last prompt), for the list of threads: a working row says for how long (ADR 0019).
   * Derived from the transcript when the list is read; not stored.
   */
  summary: Schema.optional(
    Schema.Struct({
      since: Schema.optional(Schema.Number),
      text: Schema.String,
      waiting: Schema.Boolean,
    })
  ),
  title: Schema.String,
  /**
   * The server's record of the design skills this chat's agent was last told, by the names
   * `skills` uses: by its session's briefing, then by the note a later prompt leads with when the
   * chat's skills changed. Absent when its session was told nothing of them (an implement thread,
   * a task that draws nothing, no briefing).
   */
  toldSkills: Schema.optional(Schema.Array(Schema.String)),
  updatedAt: Schema.Number,
  /**
   * The documents this chat's tools do not read (ADR 0021): the original of each Fresh round made
   * in it, its page with the page's states, or the canvas's nodes or component tree it is in. A
   * chat with any is a Fresh chat, for as long as it lives.
   */
  withheld: Schema.optional(Schema.Array(Schema.String)),
});
export type Thread = typeof Thread.Type;

/**
 * Whether this computer can run agents in the operating system's sandbox (ADR 0002), as
 * the server found when it started: what Settings › Agents says beside the person's switch.
 */
export const SandboxStatus = Schema.Struct({
  available: Schema.Boolean,
  /** The server's platform (`linux`, `darwin`, `win32`), which says what would give it one. */
  platform: Schema.String,
  /** Why the sandbox it has would not start: bubblewrap refused by the kernel, say. */
  problem: Schema.optional(Schema.String),
});
export type SandboxStatus = typeof SandboxStatus.Type;

/** What an agent's sessions offer, as the last one it started reported it. */
export const AgentOptions = Schema.Struct({
  agentId: Schema.String,
  configOptions: Schema.Array(ConfigOption),
  currentModeId: Schema.optional(Schema.String),
  modes: Schema.optional(Schema.Array(SessionMode)),
});
export type AgentOptions = typeof AgentOptions.Type;

/**
 * The review model by the value its agent's `options` have for it now: the one its name says, as
 * a chat's model is found (`offeredChoice`), else its value as it is, listed or not (ADR 0020).
 */
export const offeredReviewModel = (
  model: ReviewModel,
  options: readonly ConfigOption[]
): ReviewModel => {
  const offered = options.find(isModelOption);
  const before =
    model.name === undefined
      ? undefined
      : { options: [{ name: model.name, value: model.model }] };
  const value = offered && offeredChoice(offered, before, model.model);
  return value === undefined ? model : { ...model, model: value };
};

const optionsOf = (agentId: string, known: readonly AgentOptions[]) =>
  known.find((a) => a.agentId === agentId)?.configOptions ?? [];

/**
 * The review models by the values their agents have for them now, in order, as Settings › Review
 * lists them. Two that are now one model are listed once, as the first of them. A review names
 * its models by the value saved, the same all through its rounds, and its agent's session is set
 * to the one of now (`offeredReviewModel`).
 */
export const offeredReviewModels = (
  models: readonly ReviewModel[],
  known: readonly AgentOptions[]
): readonly ReviewModel[] => {
  const offered = new Map<string, ReviewModel>();
  for (const chosen of models) {
    const model = offeredReviewModel(chosen, optionsOf(chosen.agentId, known));
    const key = formatReviewModel(model);
    if (!offered.has(key)) {
      offered.set(key, model);
    }
  }
  return [...offered.values()];
};

/**
 * What a review model is called: as its agent lists it now, else, where the agent doesn't list it
 * or hasn't said what it offers, as it was when chosen, else its value.
 */
export const reviewModelName = (
  model: ReviewModel,
  known: readonly AgentOptions[]
): string => {
  const options = optionsOf(model.agentId, known);
  const { model: value } = offeredReviewModel(model, options);
  return (
    options.find(isModelOption)?.options.find((c) => c.value === value)?.name ??
    model.name ??
    model.model
  );
};

/** What a new thread starts with. Each is optional: absent is the first agent, its own model. */
export const ChatDefaults = Schema.Struct({
  agentId: Schema.optional(Schema.String),
  /** A value of the default agent's effort option. */
  effort: Schema.optional(Schema.String),
  /** One of the default agent's session modes: what it may do without asking. */
  modeId: Schema.optional(Schema.String),
  /** A value of the default agent's model option. */
  model: Schema.optional(Schema.String),
});
export type ChatDefaults = typeof ChatDefaults.Type;

/**
 * What the chat remembers across projects (`~/.ultrapaint/chat/preferences.json`): the options
 * each agent's sessions offered last, and what a new thread starts with. The desktop app's start
 * screen reads it to offer a model before any server runs (ADR 0007).
 */
export const ChatPreferencesFile = Schema.Struct({
  agents: Schema.Array(AgentOptions),
  defaults: ChatDefaults,
});
export type ChatPreferencesFile = typeof ChatPreferencesFile.Type;

/**
 * What a tool call produced. The agent sends text, a diff of a file it is changing, or the id of
 * a terminal whose output arrives on its own; the editor shows each of them differently, so none
 * of it is flattened into a string.
 */
export const ToolContent = Schema.Union([
  Schema.Struct({ text: Schema.String, type: Schema.Literal("text") }),
  Schema.Struct({
    newText: Schema.String,
    oldText: Schema.optional(Schema.String),
    path: Schema.String,
    type: Schema.Literal("diff"),
  }),
  Schema.Struct({
    /** The tail of what it printed, once it ended; while it runs, its output streams apart. */
    output: Schema.optional(Schema.String),
    terminalId: Schema.String,
    type: Schema.Literal("terminal"),
  }),
]);

/** How much of a terminal's output the editor keeps: its last characters. */
export const TERMINAL_TAIL = 8000;
export type ToolContent = typeof ToolContent.Type;

/** Where in the repository a tool call is working, to the line when the agent says so. */
export const ToolLocation = Schema.Struct({
  line: Schema.optional(Schema.Number),
  path: Schema.String,
});
export type ToolLocation = typeof ToolLocation.Type;

/**
 * What a turn spent, in the agent's own accounting, as ACP's `Usage` says it. Absent when it
 * keeps none. A turn written before had `cachedInputTokens`, read as `cachedReadTokens`.
 */
export const TurnUsage = Schema.Struct({
  /** Split by model, where the agent says (Codex, Claude Code, in their `_meta`). */
  byModel: Schema.optional(
    Schema.Array(Schema.Struct({ model: Schema.String, tokens: Schema.Number }))
  ),
  cachedReadTokens: Schema.optional(Schema.Number),
  cachedWriteTokens: Schema.optional(Schema.Number),
  inputTokens: Schema.Number,
  outputTokens: Schema.Number,
  thoughtTokens: Schema.optional(Schema.Number),
  totalTokens: Schema.Number,
});
export type TurnUsage = typeof TurnUsage.Type;

export const QuestionOption = Schema.Struct({
  description: Schema.optional(Schema.String),
  id: Schema.String,
  label: Schema.String,
});
export type QuestionOption = typeof QuestionOption.Type;

/** One question an agent puts to the user, with the answers it offers. */
export const Question = Schema.Struct({
  /**
   * The user may type an answer of their own, unless `false`: every question the editor asks
   * now takes one (ADR 0003), and a card saved before may say `true`.
   */
  allowOther: Schema.optional(Schema.Boolean),
  /** More on what is asked, shown under the question. */
  description: Schema.optional(Schema.String),
  id: Schema.String,
  /** Several options may be picked; the answer is all of them. */
  multiple: Schema.optional(Schema.Boolean),
  /** The question may be left unanswered. */
  optional: Schema.optional(Schema.Boolean),
  options: Schema.Array(QuestionOption),
  question: Schema.String,
  /**
   * With no options, the answer is typed; this says what it must be. The user picks yes or no
   * for a `boolean`, which comes with its two options.
   */
  value: Schema.optional(
    Schema.Literals(["text", "number", "integer", "boolean"])
  ),
});
export type Question = typeof Question.Type;

/** An answer: the option picked or the text typed, or every option picked of a `multiple` one. */
export const Answer = Schema.Union([
  Schema.String,
  Schema.Array(Schema.String),
]);
export type Answer = typeof Answer.Type;

/** The answers to a card, by question id. */
export const Answers = Schema.Record(Schema.String, Answer);
export type Answers = typeof Answers.Type;

/** What kind of thing a tool call does, as ACP names it, for its icon. */
export const ToolKind = Schema.Literals([
  "read",
  "edit",
  "delete",
  "move",
  "search",
  "execute",
  "think",
  "fetch",
  "switch_mode",
  "other",
]);
export type ToolKind = typeof ToolKind.Type;

/** Why the agent ended a turn, as ACP says it. */
export const StopReason = Schema.Literals([
  "end_turn",
  "max_tokens",
  "max_turn_requests",
  "refusal",
  "cancelled",
]);
export type StopReason = typeof StopReason.Type;

const ToolCallStatus = Schema.Literals([
  "pending",
  "in_progress",
  "completed",
  "failed",
]);

/** How a review model's look at a round went. */
const ReviewerStatus = Schema.Literals(["looking", "done", "no-score"]);

/** One review model in one round of a design's review (ADR 0020). */
export const RoundReviewer = Schema.Struct({
  /** Whether it approved the design as it is. */
  approved: Schema.optional(Schema.Boolean),
  /** How many findings it gave. */
  findings: Schema.Number,
  /** Its short name (`opus`, `gpt-6.1-sol`): the goal's and the log's key for it. */
  key: Schema.String,
  /** The model as the agent names it, for the round's line. */
  name: Schema.String,
  /** Why it has no score, when it has none: "It didn't answer in 5 minutes." */
  reason: Schema.optional(Schema.String),
  /** Its overall out of 100, once it has one. */
  score: Schema.optional(Schema.Number),
  status: ReviewerStatus,
  /**
   * The pages of the parts of its review that gave no answer, and why, as an error is said
   * ("Didn't review /pricing: It didn't answer in 5 minutes."): a review of more than five pages
   * is given in parts (UP-249).
   */
  unreviewed: Schema.optional(Schema.String),
});
export type RoundReviewer = typeof RoundReviewer.Type;

/**
 * One place a check's finding is about (ADR 0020): a page, a node on it, and the node's fields the
 * check read, as one string. A decline of the finding holds for the place while all three read
 * the same.
 */
export const CheckPlace = Schema.Struct({
  /** The node's fields of the finding's kind; for a rendered check, what it measured. */
  fields: Schema.String,
  /** The node's id; for a rendered check, the labels of the blocks it measured. */
  node: Schema.String,
  /** The page's file, repository-relative. */
  page: Schema.String,
});
export type CheckPlace = typeof CheckPlace.Type;

/** A finding as the transcript shows it, with the designer's answer once it has one. */
export const RoundFinding = Schema.Struct({
  /**
   * A check's finding the designer declined in an earlier round, which held back what the checks
   * measured again in this one: listed, never sent (ADR 0020).
   */
  carried: Schema.optional(Schema.Boolean),
  category: Category,
  /**
   * The check that measured it (ADR 0020), sent to the designer beside the reviewers' and never
   * shown to them; none for a reviewer's.
   */
  check: Schema.optional(CheckKind),
  /**
   * Who decided a decline (ADR 0020): the person, when the designer asked them and they kept it.
   * Absent, the designer alone, as every decline stored before.
   */
  decidedBy: Schema.optional(DecidedBy),
  /** The reason a decline was given, by the designer or by the person it asked. */
  declined: Schema.optional(Schema.String),
  fix: Schema.String,
  /**
   * A review model's finding: the pages it is on, repository-relative, so that a later round on
   * them is told it was fixed (ADR 0020). None on one stored before.
   */
  pages: Schema.optional(Schema.Array(Schema.String)),
  /** A check's finding: what it is about, so that a decline of it is remembered (ADR 0020). */
  places: Schema.optional(Schema.Array(CheckPlace)),
  problem: Schema.String,
  /** Who found it, by `RoundReviewer.key`; `check` for a check's. */
  reviewer: Schema.String,
  severity: Severity,
  title: Schema.String,
  where: Schema.String,
});
export type RoundFinding = typeof RoundFinding.Type;

/** A page a review round judged from its document alone, and why no picture of it was drawn. */
export const PageWithoutPicture = Schema.Struct({
  /** Repository-relative, as the round's `pages`. */
  file: Schema.String,
  /** Why: what the editor, or the server's browser with no editor open, said when it couldn't. */
  why: Schema.String,
});
export type PageWithoutPicture = typeof PageWithoutPicture.Type;

/**
 * Why a design's review stopped (contracts' `review` `StopReason`), that the designer declined
 * every finding sent and changed no page (ADR 0020), or that it couldn't start.
 */
export const ReviewEnd = Schema.Literals([
  "approved",
  "declined",
  "goal",
  "max-rounds",
  "plateau",
  "budget",
  "no-scores",
  "stopped",
  "failed",
]);
export type ReviewEnd = typeof ReviewEnd.Type;

/**
 * How a card stopped waiting (ADR 0003): answered (a question's answers written to the agent, a
 * permission's pick), declined by the person, withdrawn by the agent (`$/cancel_request`),
 * released when its turn was stopped or its session ended, repeated (the agent asked the same
 * questions again), expired (a permission open when the server restarted), or undelivered (the
 * answers could not be written to the agent).
 */
export const CardEnd = Schema.Literals([
  "answered",
  "declined",
  "withdrawn",
  "released",
  "repeated",
  "expired",
  "undelivered",
]);
export type CardEnd = typeof CardEnd.Type;

/**
 * When and how a card stopped waiting, kept in the thread to explain a stuck chat afterwards
 * (ADR 0003); it was opened at its `at`. Absent while it waits, and on cards stored before.
 */
const CardSettled = Schema.Struct({ at: Schema.Number, how: CardEnd });

/** `GET /api/sent-picture?thread=&file=`: a picture sent with a prompt (ADR 0019). */
export const SENT_PICTURE_ROUTE = "/api/sent-picture";

/** A picture sent with a prompt, kept to be shown with it (ADR 0019). */
export const SentPicture = Schema.Struct({
  /** Which of the prompt's attachments it is, by its place among them. */
  attachment: Schema.Number,
  /** Its file among the chat's pictures, which `SENT_PICTURE_ROUTE` answers with. */
  file: Schema.String,
});
export type SentPicture = typeof SentPicture.Type;

export const ThreadItem = Schema.Union([
  Schema.Struct({
    at: Schema.Number,
    attachments: Schema.Array(Schema.String),
    /** Sent by another chat, which started this one (ADR 0002), not typed by the person. */
    from: Schema.optional(ChatSender),
    id: Schema.String,
    kind: Schema.Literal("user"),
    /**
     * The pictures among the attachments that were kept; a prompt sent before pictures were kept
     * only names them.
     */
    pictures: Schema.optional(Schema.Array(SentPicture)),
    /**
     * The prompt carries a review round's findings to the designer, sent by the editor (ADR 0020):
     * the id of that round's item, which shows them, so the transcript doesn't.
     */
    review: Schema.optional(Schema.String),
    /** The prompt went into the turn under way rather than starting one (ADR 0019). */
    steer: Schema.optional(Schema.Boolean),
    text: Schema.String,
  }),
  Schema.Struct({
    at: Schema.Number,
    id: Schema.String,
    kind: Schema.Literal("agent"),
    text: Schema.String,
  }),
  Schema.Struct({
    at: Schema.Number,
    id: Schema.String,
    kind: Schema.Literal("thought"),
    text: Schema.String,
  }),
  Schema.Struct({
    /**
     * The call is the editor's `set_frame` moving a frame, read from its input: the chat
     * says it arranges the canvas, not that it sizes a page. Absent or false for any other call.
     */
    arranges: Schema.optional(Schema.Boolean),
    at: Schema.Number,
    content: Schema.Array(ToolContent),
    id: Schema.String,
    kind: Schema.Literal("tool"),
    locations: Schema.Array(ToolLocation),
    status: ToolCallStatus,
    title: Schema.String,
    toolCallId: Schema.String,
    toolKind: Schema.optional(ToolKind),
  }),
  Schema.Struct({
    at: Schema.Number,
    entries: Schema.Array(
      Schema.Struct({
        content: Schema.String,
        priority: Schema.optional(Schema.Literals(["high", "medium", "low"])),
        status: Schema.Literals(["pending", "in_progress", "completed"]),
      })
    ),
    id: Schema.String,
    kind: Schema.Literal("plan"),
  }),
  Schema.Struct({
    at: Schema.Number,
    /**
     * The option picked, `cancelled` when the agent stopped asking, or `expired` when the server
     * restarted while it asked (ADR 0003). Null while undecided.
     */
    decision: Schema.NullOr(Schema.String),
    detail: Schema.optional(Schema.String),
    id: Schema.String,
    kind: Schema.Literal("permission"),
    options: Schema.Array(
      Schema.Struct({
        kind: Schema.Literals([
          "allow_once",
          "allow_always",
          "reject_once",
          "reject_always",
        ]),
        name: Schema.String,
        optionId: Schema.String,
      })
    ),
    requestId: Schema.String,
    settled: Schema.optional(CardSettled),
    title: Schema.String,
    toolCallId: Schema.optional(Schema.String),
  }),
  /**
   * Questions put to the user. Two ways they come:
   * - The agent waits for the answers within its turn (`elicitation`): an MCP server, the
   *   editor's `ask_user` among them, asked through the agent, and the answers go back the same
   *   way. The user may also decline.
   * - The agent asked with `ask_user` and ended its turn, because it cannot wait: the answers
   *   are sent as the next prompt.
   */
  Schema.Struct({
    /** Question id → the answer. Null while unanswered. */
    answers: Schema.NullOr(Answers),
    at: Schema.Number,
    /** Present when the agent waits for the answers: what it says it needs them for. */
    elicitation: Schema.optional(Schema.Struct({ message: Schema.String })),
    id: Schema.String,
    kind: Schema.Literal("question"),
    /**
     * Why there are no answers: the user declined, or the agent stopped waiting; or, with the
     * answers kept, that they could not be written to the agent (ADR 0003).
     */
    outcome: Schema.optional(
      Schema.Literals(["declined", "cancelled", "undelivered"])
    ),
    questions: Schema.Array(Question),
    /**
     * When the server restarted while the agent waited on the answers: no agent waits on them
     * since, and the next prompt carries them (ADR 0003).
     */
    restartedAt: Schema.optional(Schema.Number),
    settled: Schema.optional(CardSettled),
  }),
  Schema.Struct({
    at: Schema.Number,
    /** The chat the line links to: one started from this chat, as a Fresh round's (ADR 0021). */
    chat: Schema.optional(Schema.String),
    id: Schema.String,
    kind: Schema.Literal("status"),
    /** The agent the thread was switched to, when that is what the line says. */
    switchedTo: Schema.optional(Schema.String),
    text: Schema.String,
  }),
  Schema.Struct({
    at: Schema.Number,
    /**
     * Files changed during the turn that the agent was not seen writing, while something else
     * changed files too (another thread's turn, the user in the editor): changed during the turn,
     * not known to be by its agent. Absent when there were none, and in older stored turns.
     */
    changedDuring: Schema.optional(Schema.Array(Schema.String)),
    /** The files the turn changed, the agent's: all of them unless something else wrote meanwhile. */
    changedFiles: Schema.Array(Schema.String),
    id: Schema.String,
    kind: Schema.Literal("turn_end"),
    stopReason: StopReason,
    /** What the turn spent, as the agent accounts for it, split by model. */
    usage: Schema.optional(TurnUsage),
  }),
  /**
   * One round of a design's review (ADR 0020): who looked, what they scored and found, and what
   * the designer did with it. Updated in place as reviewers answer and the designer replies; the
   * round that ends the review carries why.
   */
  Schema.Struct({
    at: Schema.Number,
    /** The whole set of review models looking at the page as it stands, before the end. */
    closing: Schema.optional(Schema.Boolean),
    /** Why the review ended after this round, and who was still short. */
    end: Schema.optional(
      Schema.Struct({
        /** The round kept, from 1: not always the last. */
        best: Schema.optional(Schema.Number),
        /** What went wrong, when it failed: "Codex isn't signed in." */
        problem: Schema.optional(Schema.String),
        reason: ReviewEnd,
        unmet: Schema.Array(Schema.String),
      })
    ),
    findings: Schema.Array(RoundFinding),
    /** How many findings the designer fixed, once it answered the round. */
    fixed: Schema.optional(Schema.Number),
    id: Schema.String,
    kind: Schema.Literal("review"),
    maxRounds: Schema.Number,
    /**
     * The pages the round looked at, repository-relative (ADR 0020): what the turns it covers
     * changed. None on a round stored before.
     */
    pages: Schema.optional(Schema.Array(Schema.String)),
    reviewers: Schema.Array(RoundReviewer),
    /** From 1. */
    round: Schema.Number,
    /**
     * The pages it reviewed from their document alone, the editor having drawn no picture of
     * them, each with why (UP-221): what they said of how a page looks counts as minor at most.
     * None when every page had its picture.
     */
    withoutPictures: Schema.optional(Schema.Array(PageWithoutPicture)),
  }),
]);
export type ThreadItem = typeof ThreadItem.Type;

export const PromptInput = Schema.Struct({
  attachments: Schema.Array(PromptAttachment),
  /** While the agent works: queued unless it says `steer`. */
  followUp: Schema.optional(FollowUp),
  text: Schema.String,
  threadId: FileId,
});
export type PromptInput = typeof PromptInput.Type;

/** The name the editor's MCP server goes by, to agents and in the tool calls they report. */
export const EDITOR_MCP_SERVER = "ultrapaint";

/**
 * An editor call's title, and in it the tool's name after the server's (`list_pages`). Each agent
 * names a tool of a server its own way: Claude Code's adapter `ultrapaint: list_pages`, and
 * `mcp__ultrapaint__list_pages` before 0.109.1, as chats kept from then still say; Codex
 * `mcp.ultrapaint.list_pages`. Other agents may use any of them, so all are recognised.
 */
const EDITOR_TOOL_RE = new RegExp(
  `(?:(?:^|_)mcp__${EDITOR_MCP_SERVER}__|^mcp\\.${EDITOR_MCP_SERVER}\\.|^${EDITOR_MCP_SERVER}: (?=[\\w-]+$))([\\w-]+)`
);

/** The editor tool a call's title names (`list_pages`); undefined for a call of any other tool. */
export const editorToolOf = (title: string | undefined): string | undefined => {
  const found = title === undefined ? null : EDITOR_TOOL_RE.exec(title);
  return found === null ? undefined : found[1];
};

/**
 * Whether a tool call's title is the agent asking the editor. The call's kind cannot say: Claude
 * Code reports these as `other` and Codex as `execute`.
 */
export const isEditorMcpCall = (title: string | undefined): boolean =>
  editorToolOf(title) !== undefined;

/** What an agent outside the editor needs to reach its MCP server. */
export const McpConnection = Schema.Struct({
  /** Off when the server was started with `--no-mcp`. */
  enabled: Schema.Boolean,
  header: Schema.String,
  token: Schema.String,
  url: Schema.String,
});
export type McpConnection = typeof McpConnection.Type;

/**
 * An agent saying which page it is working on, so the canvas can show and follow it, and which of
 * its nodes it is about to change and how, so they show its work while it is under way.
 */
export const AgentFocus = Schema.Struct({
  /** What the agent is doing to them, in a few words: "formatting the dates". */
  action: Schema.optional(Schema.String),
  /** The nodes of the page it is about to change; none means the page as a whole. */
  nodeIds: Schema.optional(Schema.Array(Schema.String)),
  /**
   * The document it works on: a page's id (a route alone can be a page in more than one canvas),
   * or a canvas's for a node beside the pages, as `AgentEdited.doc` says it.
   */
  pageId: Schema.String,
  route: Schema.optional(Schema.String),
  threadId: Schema.String,
});
export type AgentFocus = typeof AgentFocus.Type;

/** Nodes an agent's operations changed, and in which document: its work, shown where it lands. */
export const AgentEdited = Schema.Struct({
  /** The page's id, or the document of the canvas's loose nodes. */
  doc: Schema.String,
  label: Schema.optional(Schema.String),
  nodeIds: Schema.Array(Schema.String),
  threadId: Schema.String,
});
export type AgentEdited = typeof AgentEdited.Type;

/** Output of a terminal the agent is running, as it arrives. */
export const AgentTerminalOutput = Schema.Struct({
  chunk: Schema.String,
  terminalId: Schema.String,
  threadId: Schema.String,
});
export type AgentTerminalOutput = typeof AgentTerminalOutput.Type;

/**
 * A change to one thread: itself, an item added or updated, or a streamed chunk. Numbered by the
 * thread's sequence on its own stream (`ThreadStreamItem`, ADR 0019).
 */
export const ThreadEvent = Schema.Union([
  Schema.Struct({ thread: Thread, type: Schema.Literal("thread") }),
  Schema.Struct({
    item: ThreadItem,
    threadId: Schema.String,
    type: Schema.Literal("item"),
  }),
  Schema.Struct({
    item: ThreadItem,
    threadId: Schema.String,
    type: Schema.Literal("itemUpdate"),
  }),
  /**
   * A streamed chunk, sent without the rest of its item: `text` goes at `offset` of the item's
   * own, which is where that text ended when the chunk was added to it (a string's length). The
   * offset orders a chunk with what the editor holds of its message, which may hold it already
   * (`withChunk`).
   */
  Schema.Struct({
    itemId: Schema.String,
    offset: Schema.Int,
    text: Schema.String,
    threadId: Schema.String,
    type: Schema.Literal("itemText"),
  }),
]);
export type ThreadEvent = typeof ThreadEvent.Type;

/** Every thread's news, as the `agent` event tells it: a thread's change, or a thread gone. */
export const AgentEvent = Schema.Union([
  ...ThreadEvent.members,
  Schema.Struct({ threadId: Schema.String, type: Schema.Literal("removed") }),
]);
export type AgentEvent = typeof AgentEvent.Type;

/**
 * What a thread's stream (`threads.follow`) sends, each change numbered by the thread's
 * `sequence` (ADR 0019): a `snapshot` of the thread and its items at a sequence, or the
 * `event`s after the sequence it was asked to follow from; then `synchronized` once it has told
 * everything up to now, and every later change as an `event` as it happens. `run` names the
 * server's run the numbers are of: a server killed outright may reuse the numbers of changes it
 * lost, so an editor resuming from another run is sent a snapshot.
 */
export const ThreadStreamItem = Schema.Union([
  Schema.Struct({
    items: Schema.Array(ThreadItem),
    kind: Schema.Literal("snapshot"),
    run: Schema.String,
    sequence: Schema.Int,
    thread: Thread,
  }),
  Schema.Struct({
    event: ThreadEvent,
    kind: Schema.Literal("event"),
    sequence: Schema.Int,
  }),
  Schema.Struct({
    kind: Schema.Literal("synchronized"),
    run: Schema.String,
    sequence: Schema.Int,
  }),
]);
export type ThreadStreamItem = typeof ThreadStreamItem.Type;

/**
 * A message's text with a streamed chunk taken: what the chunk says past the end of the text
 * held, so a chunk told twice, or one a read of the transcript already held, changes nothing.
 * Null for a chunk that starts past the end: one before it was missed, and the text is right
 * again only once the transcript is read.
 */
export const withChunk = (
  held: string,
  chunk: { readonly offset: number; readonly text: string }
): string | null => {
  const known = held.length - chunk.offset;
  if (known < 0) {
    return null;
  }
  return known >= chunk.text.length ? held : held + chunk.text.slice(known);
};

const MARKDOWN_RE = /[*_`#>[\]]+/g;
const SPACES_RE = /\s+/g;

/** What an item says, as the list of threads quotes it. */
const textOf = (item: ThreadItem | undefined): string => {
  switch (item?.kind) {
    case "question":
      return item.questions[0]?.question ?? "";
    case "permission":
      return item.title;
    case "agent":
    case "user":
      return item.text;
    default:
      return "";
  }
};

/**
 * Whether the agent waits on a question's answers within its turn (`elicitation`), so that they
 * go back to it there and the person may decline: not once a restart let the wait go.
 */
export const answeredInTurn = (
  item: Extract<ThreadItem, { kind: "question" }>
) => item.elicitation !== undefined && item.restartedAt === undefined;

/**
 * Whether a thread's turns are reviewed at all: a design thread whose review, with `settings`
 * its own over the project's, is on. A chat that chose no design skill (ADR 0019) is reviewed
 * only when its own review settings turn the review on. What the review loop holds a round for,
 * and what the run card says waits for the answers (ADR 0020).
 */
export const isReviewed = (thread: Thread, settings: ReviewSettings) =>
  (thread.purpose ?? "design") === "design" &&
  settings.on !== false &&
  (thread.skills?.length !== 0 || thread.review?.on === true);

/** Whether an item is a question that waits on the user: neither answered, declined nor withdrawn. */
export const isOpenQuestion = (item: ThreadItem): boolean =>
  item.kind === "question" &&
  item.answers === null &&
  item.outcome === undefined;

/**
 * Whether the thread's last turn ended on a question of its own that still waits for the answers
 * (ADR 0020): one asked since the last prompt, the person's, a review round's findings or a steer
 * into the turn. What holds the design's review round, and what the run card's Review step says
 * it waits for. A question holds nothing once the person has prompted since, a steer included:
 * they moved on instead of answering.
 */
export const waitsForAnswers = (items: readonly ThreadItem[]): boolean => {
  const turn = items.slice(items.findLastIndex((i) => i.kind === "user") + 1);
  return turn.some((i) => i.kind === "turn_end") && turn.some(isOpenQuestion);
};

/**
 * A thread's last line, whether it waits on the user (a question neither answered, declined nor
 * withdrawn, or a permission undecided) and when its last turn began: the person's last prompt,
 * a review round's findings sent on staying in its turn (ADR 0019). What the list of threads
 * reads of each.
 */
export const summarise = (
  items: readonly ThreadItem[]
): { since?: number; text: string; waiting: boolean } => {
  const pending = items.findLast(
    (i) => isOpenQuestion(i) || (i.kind === "permission" && i.decision === null)
  );
  const said = items.findLast((i) => i.kind === "agent" || i.kind === "user");
  const text = textOf(pending ?? said);
  const line =
    text
      .split("\n")
      .map((l) => l.replace(MARKDOWN_RE, "").replace(SPACES_RE, " ").trim())
      .find(Boolean) ?? "";
  const prompt = items.findLast(
    (i) => i.kind === "user" && i.review === undefined
  );
  return {
    ...(prompt && { since: prompt.at }),
    text: line,
    waiting: pending !== undefined,
  };
};
