/**
 * A design chat as turns (ADR 0019): each prompt of the person's, then what the agent did for it,
 * up to their next prompt. The chat draws a turn as its prompt, a line that folds what the agent
 * did, the agent's latest message, and the question that waits for the person, where it was asked.
 * Pure, so the grouping is tested without the stores.
 */
import {
  editorToolOf,
  isEditorMcpCall,
  type Thread,
  type ThreadItem,
} from "@ultrapaint/contracts/threads";
import { holdingQuestionOf, type QuestionItem } from "./answers.ts";
import { isRunPlan, type ReviewItem } from "./design-run.ts";

type ToolItem = Extract<ThreadItem, { kind: "tool" }>;
type AgentItem = Extract<ThreadItem, { kind: "agent" }>;
type PlanItem = Extract<ThreadItem, { kind: "plan" }>;
type TurnEndItem = Extract<ThreadItem, { kind: "turn_end" }>;
type UserItem = Extract<ThreadItem, { kind: "user" }>;

/** A prompt and all that came of it, or what came before any prompt. */
export interface Turn {
  /** The prompt's id, or the first item's when the turn has no prompt. */
  readonly id: string;
  readonly items: readonly ThreadItem[];
  readonly prompt: UserItem | undefined;
}

/**
 * A prompt of the person's own that opens a turn: a round's findings sent to the designer are the
 * review's, and a prompt sent into the turn under way is that turn's (ADR 0019).
 */
const isPrompt = (item: ThreadItem): item is UserItem =>
  item.kind === "user" && item.review === undefined && item.steer !== true;

export const splitTurns = (items: readonly ThreadItem[]): readonly Turn[] => {
  const turns: { items: ThreadItem[]; prompt: UserItem | undefined }[] = [];
  for (const item of items) {
    const last = turns.at(-1);
    if (isPrompt(item)) {
      turns.push({ items: [], prompt: item });
    } else if (last) {
      last.items.push(item);
    } else {
      turns.push({ items: [item], prompt: undefined });
    }
  }
  return turns.map((t) => ({
    id: (t.prompt ?? t.items[0])?.id ?? "",
    items: t.items,
    prompt: t.prompt,
  }));
};

/** The editor's own tools, by what the person would call what they do. */
const EDITOR_STEPS: Partial<Record<string, readonly [string, string]>> = {
  apply_operations: ["Editing a page", "Edited a page"],
  ask_user: ["Asking you", "Asked you"],
  chats: ["Working with another chat", "Worked with another chat"],
  create_canvas: ["Making a canvas", "Made a canvas"],
  create_page: ["Making a page", "Made a page"],
  delete_page: ["Deleting a page", "Deleted a page"],
  duplicate_page: ["Copying a page", "Copied a page"],
  focus: ["Choosing what to change", "Chose what to change"],
  get_component: ["Reading a component", "Read a component"],
  get_context: ["Reading your selection", "Read your selection"],
  get_document_format: ["Reading the page format", "Read the page format"],
  get_screenshot: ["Taking a screenshot", "Took a screenshot"],
  list_comments: ["Reading the comments", "Read the comments"],
  list_components: ["Reading the components", "Read the components"],
  list_pages: ["Listing the pages", "Listed the pages"],
  read_canvas: ["Reading the canvas", "Read the canvas"],
  read_design_system: ["Reading the design system", "Read the design system"],
  read_page: ["Reading a page", "Read a page"],
  rename_page: ["Renaming a page", "Renamed a page"],
  reply_to_comment: ["Replying to a comment", "Replied to a comment"],
  resolve_comment: ["Resolving a comment", "Resolved a comment"],
  set_frame: ["Sizing a page", "Sized a page"],
  write_design_system: [
    "Changing the design system",
    "Changed the design system",
  ],
};

/** `set_frame` when the call moves a frame. */
const ARRANGING = ["Arranging the canvas", "Arranged the canvas"] as const;

/**
 * A tool call in words: an editor tool by what it does ("Edited a page"), any other by the title
 * its agent gave it ("Read DESIGN.md"), as it happens and once it is done.
 */
export const stepTitle = (tool: ToolItem, active: boolean): string => {
  if (isEditorMcpCall(tool.title)) {
    const name = editorToolOf(tool.title) ?? "";
    const words = tool.arranges ? ARRANGING : EDITOR_STEPS[name];
    if (words) {
      return words[active ? 0 : 1];
    }
    const said = name.replaceAll("_", " ");
    return said.charAt(0).toUpperCase() + said.slice(1);
  }
  return tool.title;
};

/** What a turn holds, as the chat draws it. */
export interface TurnParts {
  /** The agent's latest message: its answer once the turn is over, how it goes until then. */
  readonly answer: AgentItem | undefined;
  /**
   * The questions asked before the answer, and after it: open or no longer waiting, each keeps the
   * place it was asked in (ADR 0019).
   */
  readonly askedAfter: readonly QuestionItem[];
  readonly askedBefore: readonly QuestionItem[];
  /** Files the turn's agent changed, each once. */
  readonly changed: readonly string[];
  /** When the turn's last part ended, once it is over. */
  readonly endedAt: number | undefined;
  /** Shown in the transcript as they are: a permission, a notice. */
  readonly inline: readonly ThreadItem[];
  /** The run's plan (Outline, Build), when the agent kept one. */
  readonly plan: PlanItem | undefined;
  readonly rounds: readonly ReviewItem[];
  /** The prompts the person sent into the turn while it ran, under its own (ADR 0019). */
  readonly steers: readonly UserItem[];
  /** The steps the turn's line opens: tool calls, and the agent's words between them. */
  readonly steps: readonly (ToolItem | AgentItem)[];
  /** How the last turn of the agent's ended, when it did not finish on its own. */
  readonly stopped: TurnEndItem | undefined;
}

export const turnParts = (turn: Turn, over: boolean): TurnParts => {
  const agents = turn.items.filter(
    (i): i is AgentItem => i.kind === "agent" && i.text.trim() !== ""
  );
  const answer = agents.at(-1);
  const answeredAt = answer ? turn.items.indexOf(answer) : turn.items.length;
  const questionsIn = (items: readonly ThreadItem[]) =>
    items.filter((i): i is QuestionItem => i.kind === "question");
  const ends = turn.items.filter(
    (i): i is TurnEndItem => i.kind === "turn_end"
  );
  const lastEnd = ends.at(-1);
  const changed = [...new Set(ends.flatMap((e) => e.changedFiles))];
  const plans = turn.items.filter(
    (i): i is PlanItem => i.kind === "plan" && isRunPlan(i)
  );
  return {
    answer,
    askedAfter: questionsIn(turn.items.slice(answeredAt)),
    askedBefore: questionsIn(turn.items.slice(0, answeredAt)),
    changed,
    endedAt: over ? (turn.items.at(-1)?.at ?? lastEnd?.at) : undefined,
    inline: turn.items.filter(
      (i) => i.kind === "permission" || i.kind === "status"
    ),
    plan: plans.at(-1),
    rounds: turn.items.filter((i): i is ReviewItem => i.kind === "review"),
    steers: turn.items.filter(
      (i): i is UserItem => i.kind === "user" && i.steer === true
    ),
    steps: turn.items.filter(
      (i): i is ToolItem | AgentItem =>
        i.kind === "tool" || (i.kind === "agent" && i !== answer)
    ),
    stopped: lastEnd && lastEnd.stopReason !== "end_turn" ? lastEnd : undefined,
  };
};

/** What the agent is doing now, in a few words, from the last thing it did. */
export const nowDoing = (turn: Turn): string => {
  if (holdingQuestionOf(turn.items)) {
    return "Waiting for your answer";
  }
  const last = turn.items.findLast(
    (i) => i.kind === "tool" || i.kind === "thought" || i.kind === "agent"
  );
  if (last?.kind === "tool") {
    const open = last.status === "pending" || last.status === "in_progress";
    return open ? stepTitle(last, true) : "Working";
  }
  if (last?.kind === "thought") {
    return "Thinking";
  }
  return last?.kind === "agent" ? "Writing" : "Starting";
};

/**
 * The chats a turn's agent started (ADR 0002): those `thread` started from the turn's prompt to
 * its end, oldest first. A chat the agent starts remembers who started it (`startedBy`), so the
 * chat finds it whichever agent made the call.
 */
export const chatsStartedIn = (
  turn: Turn,
  threadId: string,
  threads: readonly Thread[]
): readonly Thread[] => {
  const from = turn.prompt?.at ?? turn.items[0]?.at;
  if (from === undefined) {
    return [];
  }
  const ended = turn.items.findLast((i) => i.kind === "turn_end")?.at;
  return threads
    .filter(
      (t) =>
        t.startedBy?.threadId === threadId &&
        t.createdAt >= from &&
        (ended === undefined || t.createdAt <= ended)
    )
    .sort((a, b) => a.createdAt - b.createdAt);
};
