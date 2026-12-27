/**
 * A thread's transcript: its messages, the agent's work grouped by turn, the tools it ran with
 * their output and diffs, and where each turn ended.
 */
import type {
  ChatSender,
  ThreadItem,
  ToolContent,
} from "@ultrapaint/contracts/threads";
import {
  AppWindow,
  Check,
  ChevronRight,
  Circle,
  CircleDashed,
  FileText,
  Image as ImageIcon,
  type LucideIcon,
  MessagesSquare,
  Palette,
  Square,
  SquareDashedMousePointer,
  X,
} from "lucide-react";
import { type ReactNode, useContext, useEffect, useMemo, useRef } from "react";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Marker, MarkerContent } from "@/components/ui/marker";
import { Message, MessageContent } from "@/components/ui/message";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { chipClass } from "../components/chip.tsx";
import { CutPath } from "../components/cut-path.tsx";
import { CutText } from "../components/cut-text.tsx";
import { Markdown } from "../components/markdown.tsx";
import { ShimmerText } from "../components/shimmer-text.tsx";
import { isRunPlan } from "../lib/design-run.ts";
import {
  type DiffRow,
  diffCounts,
  diffHunks,
  lineDiff,
} from "../lib/line-diff.ts";
import { type SentKind, sentAttachment } from "../lib/sent-attachment.ts";
import { openChat } from "../lib/thread-actions.ts";
import {
  formatDuration,
  hasOpenCall,
  stopNote,
  type ThreadEntry,
  workSummary,
} from "../lib/thread-work.ts";
import { terminalKey, useAgents } from "../state/agents.ts";
import { showLeftPanel } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import {
  CopyMessage,
  MessageActions,
  MessageTime,
} from "./message-actions.tsx";
import { QuestionCard } from "./thread-question-card.tsx";
import { Permission } from "./thread-questions.tsx";
import {
  inRunCard,
  ReviewRound,
  RunCard,
  RunContextValue,
} from "./thread-review.tsx";

/** A review round: inside its run's card when it has one, else a card of its own. */
const RoundItem = ({
  item,
}: {
  item: Extract<ThreadItem, { kind: "review" }>;
}) =>
  inRunCard(useContext(RunContextValue), item) ? null : (
    <ReviewRound item={item} />
  );

export const keyOfEntry = (entry: ThreadEntry) =>
  entry.kind === "work" ? entry.id : entry.item.id;

export const Entry = ({
  entry,
  last,
  running,
  threadId,
}: {
  entry: ThreadEntry;
  /** The last item of the thread, the one the agent is appending to while it runs. */
  last: ThreadItem | undefined;
  running: boolean;
  threadId: string;
}) => {
  switch (entry.kind) {
    case "work":
      return (
        <WorkGroup
          items={entry.items}
          running={running}
          streamingId={running ? last?.id : undefined}
          threadId={threadId}
        />
      );
    case "turn":
      return <TurnEnd item={entry.item} since={entry.since} />;
    default:
      return (
        <EntryItem
          item={entry.item}
          streaming={running && entry.item === last}
          threadId={threadId}
        />
      );
  }
};

/**
 * A run of tool calls and thoughts, folded into one quiet line that counts what they were. It
 * shimmers while the agent is still in it; opening it shows each call, one line each.
 */
const WorkGroup = ({
  items,
  running,
  streamingId,
  threadId,
}: {
  items: readonly ThreadItem[];
  running: boolean;
  /** The item the agent is still appending to, if it is in this run. */
  streamingId: string | undefined;
  threadId: string;
}) => {
  const active =
    running && (hasOpenCall(items) || items.some((i) => i.id === streamingId));
  const { failed, text } = workSummary(items, active);
  return (
    <Collapsible>
      <Disclosure>
        <ChevronRight className={disclosureChevron} />
        {/* The working line under the thread spins for the turn; the group only shimmers. */}
        <ShimmerText className="truncate" on={active}>
          {text}
        </ShimmerText>
        {failed > 0 && (
          <span className="shrink-0 text-destructive">· {failed} failed</span>
        )}
      </Disclosure>
      <CollapsiblePanel className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-(--ease-enter) data-ending-style:h-0 data-starting-style:h-0">
        <div className="mt-0.5 ml-[7px] flex flex-col gap-0.5 border-l pl-2.5">
          {items.map((item) => (
            <Item
              item={item}
              key={item.id}
              streaming={item.id === streamingId}
              threadId={threadId}
            />
          ))}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
};

/** An item on its own: a message of the agent's has its actions and its time under it once it is whole. */
const EntryItem = ({
  item,
  streaming,
  threadId,
}: {
  item: ThreadItem;
  streaming: boolean;
  threadId: string;
}) => {
  const shown = <Item item={item} streaming={streaming} threadId={threadId} />;
  return item.kind === "agent" && !streaming ? (
    <div className="group/message flex flex-col gap-1.5">
      {shown}
      <MessageActions className="-ml-1.5">
        <CopyMessage text={item.text} />
        <MessageTime at={item.at} />
      </MessageActions>
    </div>
  ) : (
    shown
  );
};

/** A quiet line that folds what is under it: muted small text, filled only under the pointer. */
const Disclosure = ({
  className,
  disabled,
  children,
}: {
  className?: string;
  disabled?: boolean;
  children: ReactNode;
}) => (
  <CollapsibleTrigger
    className={cn(
      "group/button -mx-1.5 flex h-row w-[calc(100%+0.75rem)] min-w-0 items-center gap-1.5 rounded-md px-1.5 text-left font-body-small text-muted-foreground outline-none transition-colors duration-100 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0",
      className
    )}
    disabled={disabled}
  >
    {children}
  </CollapsibleTrigger>
);

const disclosureChevron =
  "transition-transform duration-150 group-data-open/button:rotate-90";

/** Keys plan entries by content, numbering repeats so keys stay unique. */
const keyedEntries = <T extends { content: string }>(entries: readonly T[]) => {
  const seen = new Map<string, number>();
  return entries.map((entry) => {
    const n = seen.get(entry.content) ?? 0;
    seen.set(entry.content, n + 1);
    return { entry, key: `${entry.content}-${n}` };
  });
};

/** Opens the changes panel on the first of the files, where all of them are listed. */
const openChanges = (files: readonly string[]) => {
  const [first] = files;
  showLeftPanel(first ? { changes: first } : "changes");
};

/**
 * The end of a turn, in a quiet line: how long it took and, when it changed files, a way to the
 * changes panel where they are listed. Files changed during the turn by someone else while the
 * agent worked (another thread, the user) are counted apart, as changed during it rather than by
 * the agent. It speaks up only when the agent did not finish on its own.
 */
const TurnEnd = ({
  item,
  since,
}: {
  item: Extract<ThreadItem, { kind: "turn_end" }>;
  since: number | undefined;
}) => {
  const note = stopNote(item.stopReason);
  const count = item.changedFiles.length;
  const during = item.changedDuring ?? [];
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 font-body-small text-muted-foreground">
      {note ? (
        <span className="flex items-center gap-1.5">
          <Square className="size-2.5 fill-warning text-warning" />
          {note}
        </span>
      ) : (
        <span className="flex items-center gap-1.5">
          <Check className="size-3.5" />
          {since === undefined
            ? "Done"
            : `Done in ${formatDuration(item.at - since)}`}
        </span>
      )}
      {count > 0 && (
        <>
          <span aria-hidden>·</span>
          <button
            className={quietLink}
            onClick={() => openChanges(item.changedFiles)}
            type="button"
          >
            {count === 1 ? "1 file changed" : `${count} files changed`}
          </button>
        </>
      )}
      {during.length > 0 && (
        <>
          <span aria-hidden>·</span>
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  className={quietLink}
                  onClick={() => openChanges(during)}
                  type="button"
                />
              }
            >
              {during.length === 1
                ? "1 other changed meanwhile"
                : `${during.length} others changed meanwhile`}
            </TooltipTrigger>
            <TooltipContent className="max-w-80">
              {during.join(", ")}
            </TooltipContent>
          </Tooltip>
        </>
      )}
    </div>
  );
};

/** A link in a line of metadata: muted like the line, underlined, the foreground under the pointer. */
const quietLink =
  "rounded-sm underline decoration-muted-foreground/40 underline-offset-3 outline-none transition-colors duration-100 hover:text-foreground hover:decoration-foreground/60 focus-visible:ring-2 focus-visible:ring-ring";

const DIFF_SIGNS = { added: "+", removed: "-", same: " " } as const;

const keyOfContent = (content: ToolContent, index: number) =>
  content.type === "diff"
    ? `diff:${content.path}:${index}`
    : `${content.type}:${index}`;

/**
 * A terminal the agent is running: its output arrives while the command is still going, and its
 * tail is kept with the tool call once the agent is done with it, for a page opened later.
 */
const TerminalView = ({
  kept,
  terminalId,
  threadId,
}: {
  kept: string | undefined;
  terminalId: string;
  threadId: string;
}) => {
  const live = useAgents((s) => s.terminals[terminalKey(threadId, terminalId)]);
  const output = live ?? kept;
  const end = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: follow the tail as it grows
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [output]);
  return (
    <pre className="max-h-48 select-text overflow-auto whitespace-pre-wrap px-2.5 font-code text-muted-foreground">
      {output ?? "…"}
      <div ref={end} />
    </pre>
  );
};

/** Rows repeat in a diff (a closing brace, a blank line): the count makes each key its own. */
const withKeys = (rows: readonly DiffRow[]) => {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const base = `${row.kind}:${row.text}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...row, key: `${base}:${n}` };
  });
};

/** What an agent's edit changes, worked out from the file before and after. */
const DiffContentView = ({
  content,
}: {
  content: Extract<ToolContent, { type: "diff" }>;
}) => {
  const { added, removed, rows } = useMemo(() => {
    const all = lineDiff(content.oldText ?? "", content.newText);
    return { ...diffCounts(all), rows: withKeys(diffHunks(all)) };
  }, [content.oldText, content.newText]);
  return (
    <div>
      <div className="flex items-center gap-2 px-2.5 font-body-small text-muted-foreground">
        <CutPath path={content.path} />
        <span className="ml-auto shrink-0 text-foreground tabular-nums">
          +{added}
        </span>
        <span className="shrink-0 text-destructive tabular-nums">
          −{removed}
        </span>
      </div>
      <pre className="max-h-48 select-text overflow-auto py-1 font-code">
        {rows.map((row) => (
          <div
            className={cn(
              "px-2.5",
              row.kind === "added" && "bg-accent text-foreground",
              row.kind === "removed" && "bg-destructive/10 text-destructive",
              row.kind === "same" && "text-muted-foreground"
            )}
            key={row.key}
          >
            {`${DIFF_SIGNS[row.kind]}${row.text || " "}`}
          </div>
        ))}
      </pre>
    </div>
  );
};

const ToolContentView = ({
  content,
  threadId,
}: {
  content: ToolContent;
  threadId: string;
}) => {
  if (content.type === "diff") {
    return <DiffContentView content={content} />;
  }
  if (content.type === "terminal") {
    return (
      <TerminalView
        kept={content.output}
        terminalId={content.terminalId}
        threadId={threadId}
      />
    );
  }
  return (
    <pre className="max-h-48 select-text overflow-auto whitespace-pre-wrap px-2.5 font-code text-muted-foreground">
      {content.text}
    </pre>
  );
};

/** A tool call's state, beside its title: done, failed, under way, waiting to start. */
const ToolStatus = ({ status }: { status: ToolItem["status"] }) => {
  switch (status) {
    case "completed":
      return <Check aria-label="Done" />;
    case "failed":
      return <X aria-label="Failed" className="text-destructive" />;
    case "in_progress":
      return <Spinner aria-label="Running" className="text-muted-foreground" />;
    default:
      return <CircleDashed aria-label="Waiting" />;
  }
};

type ToolItem = Extract<ThreadItem, { kind: "tool" }>;

/** One tool call, as a line; opening it shows where it worked and what it produced. */
const ToolCall = ({ item, threadId }: { item: ToolItem; threadId: string }) => {
  const hasDetails = item.locations.length + item.content.length > 0;
  return (
    <Collapsible>
      <Disclosure disabled={!hasDetails}>
        <ToolStatus status={item.status} />
        <span className="min-w-0 flex-1 truncate">{item.title}</span>
        {hasDetails ? (
          <ChevronRight
            className={cn(
              disclosureChevron,
              "opacity-0 group-hover/button:opacity-100 group-focus-visible/button:opacity-100 group-data-open/button:opacity-100"
            )}
          />
        ) : null}
      </Disclosure>
      <CollapsiblePanel>
        <div className="my-1 flex flex-col gap-1 overflow-hidden rounded-md bg-muted py-1">
          {item.locations.length > 0 && (
            <div className="px-2.5 font-body-small text-muted-foreground">
              {item.locations.map((l) => (
                <CutPath
                  key={`${l.path}:${l.line ?? ""}`}
                  path={l.line === undefined ? l.path : `${l.path}:${l.line}`}
                />
              ))}
            </div>
          )}
          {item.content.map((c, index) => (
            <ToolContentView
              content={c}
              key={keyOfContent(c, index)}
              threadId={threadId}
            />
          ))}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
};

type PlanItem = Extract<ThreadItem, { kind: "plan" }>;

/** A plan step's state: done, the one under way, to come. */
const PlanMark = ({
  status,
}: {
  status: PlanItem["entries"][number]["status"];
}) => {
  if (status === "completed") {
    return <Check className="size-3.5 text-muted-foreground" />;
  }
  return status === "in_progress" ? (
    <span className="flex size-3.5 items-center justify-center">
      <span className="size-1.5 rounded-full bg-foreground" />
    </span>
  ) : (
    <Circle className="size-3.5 text-faint-foreground" />
  );
};

/** The agent's plan, its steps ticked off as it goes. */
const Plan = ({ item }: { item: PlanItem }) => (
  <div className="flex flex-col gap-1 rounded-lg border px-3 py-2.5">
    <span className="font-body-small text-muted-foreground">Plan</span>
    <ol className="flex flex-col gap-1">
      {keyedEntries(item.entries).map(({ entry, key }) => (
        <li
          className={cn(
            "flex items-start gap-2",
            entry.status === "completed" && "text-muted-foreground"
          )}
          key={key}
        >
          <span className="flex h-5 shrink-0 items-center">
            <PlanMark status={entry.status} />
          </span>
          <span className="min-w-0">{entry.content}</span>
        </li>
      ))}
    </ol>
  </div>
);

/**
 * A line across the thread: an agent switched to, or a chat started from this one (a Fresh
 * round's, ADR 0021), which the line opens while the chat is there.
 */
const StatusLine = ({ chat, text }: { chat?: string; text: string }) => {
  const known = useAgents((s) => s.threads.some((t) => t.id === chat));
  return (
    <Marker className="py-1" variant="separator">
      <MarkerContent>
        {chat !== undefined && known ? (
          <button
            className="rounded-sm underline decoration-muted-foreground/40 underline-offset-3 outline-none transition-colors duration-100 hover:text-foreground hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => openChat(chat)}
            type="button"
          >
            {text}
          </button>
        ) : (
          text
        )}
      </MarkerContent>
    </Marker>
  );
};

/**
 * Which chat sent a prompt (ADR 0002), at the prompt's right: its title opens it, or, when that
 * chat was deleted, says the title it had.
 */
const SentBy = ({ from }: { from: ChatSender }) => {
  const known = useAgents((s) => s.threads.some((t) => t.id === from.threadId));
  return (
    <span className="flex min-w-0 items-center justify-end gap-1 self-end font-body-small text-muted-foreground">
      <MessagesSquare aria-hidden className="size-3 shrink-0" />
      <span className="shrink-0">From</span>
      {known ? (
        <button
          className="min-w-0 truncate rounded-sm text-foreground underline decoration-muted-foreground/40 underline-offset-3 outline-none transition-colors duration-100 hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => openChat(from.threadId)}
          type="button"
        >
          {from.title}
        </button>
      ) : (
        <CutText className="truncate">{from.title}</CutText>
      )}
    </span>
  );
};

const ATTACHED: Record<SentKind, LucideIcon> = {
  file: FileText,
  image: ImageIcon,
  layer: SquareDashedMousePointer,
  page: AppWindow,
  pick: Palette,
};

/** What a prompt had attached, over its words: a chip each, what it is in full in its tooltip. */
const SentAttachments = ({ labels }: { labels: readonly string[] }) => {
  const pages = useProject((s) => s.pages);
  if (labels.length === 0) {
    return null;
  }
  return (
    <ul
      aria-label="Attached"
      className="flex max-w-full flex-wrap justify-end gap-1 self-end"
    >
      {labels.map((label, i) => {
        const { kind, name } = sentAttachment(label);
        const Icon = ATTACHED[kind];
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a sent prompt's labels never change, and two may be alike.
          <li className="min-w-0" key={`${label}:${i}`}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <span
                    className={cn(
                      chipClass,
                      "border pr-2 text-muted-foreground"
                    )}
                  />
                }
              >
                <Icon aria-hidden />
                <span className="truncate">
                  {pages.find((p) => p.file === label)?.name ?? name}
                </span>
              </TooltipTrigger>
              <TooltipContent>{label}</TooltipContent>
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );
};

/** A question where it was asked: the card to answer it in while it waits, then what came of it. */
const Question = ({
  item,
  threadId,
}: {
  item: Extract<ThreadItem, { kind: "question" }>;
  threadId: string;
}) => {
  const thread = useAgents((s) => s.threads.find((t) => t.id === threadId));
  // Nothing of the person's came after it: they have not gone on without answering.
  const last = useAgents(
    (s) =>
      s.items[threadId]?.findLast(
        (i) => i.id === item.id || (i.kind === "user" && i.steer !== true)
      )?.id === item.id
  );
  return thread ? (
    <QuestionCard item={item} last={last} thread={thread} />
  ) : null;
};

export const Item = ({
  item,
  streaming,
  threadId,
}: {
  item: ThreadItem;
  /** The agent is still appending to this item, so its markdown may be cut mid-token. */
  streaming: boolean;
  threadId: string;
}) => {
  switch (item.kind) {
    case "user":
      // A round's findings sent to the designer: the round shows them.
      if (item.review !== undefined) {
        return null;
      }
      // The person's own words: filled and set in from the left, the agent's run the full width.
      // Words another chat sent (ADR 0002) are outlined, under the name of the chat they came
      // from, so the person never takes them for their own.
      return (
        <Message align="end" className="pl-8">
          <MessageContent className="gap-1">
            {item.from ? <SentBy from={item.from} /> : null}
            <SentAttachments labels={item.attachments} />
            <Bubble
              align="end"
              className="max-w-full"
              variant={item.from ? "outline" : "secondary"}
            >
              <BubbleContent className="select-text whitespace-pre-wrap px-3 py-2">
                {item.text}
              </BubbleContent>
            </Bubble>
            <MessageActions className="-mb-3 self-end">
              {/* Sent into the turn under way rather than starting one (ADR 0019). */}
              {item.steer ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span className="px-1 font-body-small text-muted-foreground" />
                    }
                  >
                    Steer
                  </TooltipTrigger>
                  <TooltipContent>Sent into the running turn</TooltipContent>
                </Tooltip>
              ) : null}
              <MessageTime at={item.at} />
              <CopyMessage text={item.text} />
            </MessageActions>
          </MessageContent>
        </Message>
      );
    case "agent":
      return (
        <Message>
          <MessageContent>
            <Bubble variant="ghost">
              <BubbleContent className="select-text text-base-foreground">
                <Markdown streaming={streaming}>{item.text}</Markdown>
              </BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
      );
    case "thought":
      return (
        <Collapsible>
          <Disclosure>
            <ChevronRight className={disclosureChevron} />
            <ShimmerText on={streaming}>Thinking</ShimmerText>
          </Disclosure>
          <CollapsiblePanel className="mt-0.5 mb-1 ml-[7px] select-text border-l pl-2.5 text-muted-foreground">
            <Markdown streaming={streaming}>{item.text}</Markdown>
          </CollapsiblePanel>
        </Collapsible>
      );
    case "tool":
      return <ToolCall item={item} threadId={threadId} />;
    case "plan":
      return isRunPlan(item) ? <RunCard plan={item} /> : <Plan item={item} />;
    case "review":
      return <RoundItem item={item} />;
    case "permission":
      return <Permission item={item} threadId={threadId} />;
    case "question":
      return <Question item={item} threadId={threadId} />;
    case "status":
      return <StatusLine chat={item.chat} text={item.text} />;
    // The end of a turn is laid out by the thread, which knows when the turn began.
    case "turn_end":
      return null;
    default:
      return null;
  }
};
