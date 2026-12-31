/**
 * A chat's row in the list (ADR 0019), two lines: its title with how long ago it changed, then
 * the words its state turns on with the page it works on. A question to the person is whole and
 * read first; a turn under way says what it does and for how long; a failure its error; a chat
 * with something typed and not sent, those words; any other the agent's last line. A settled
 * chat is its title alone. Also the state in a word (`RowStatus`), for a row of one line.
 */
import type { Thread } from "@ultrapaint/contracts/threads";
import {
  Check,
  CircleAlert,
  CircleCheck,
  Hourglass,
  MessageCircleQuestion,
  Undo2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { WorkingMark } from "../components/work-paint.tsx";
import { type RowState, rowState } from "../lib/thread-view.ts";
import { lineOf, useAgents } from "../state/agents.ts";
import { useChatRename } from "../state/chat-rename.ts";
import { api } from "../state/connection.ts";
import { openMenuAt } from "../state/context-menu.ts";
import { setDraft, useDraft } from "../state/drafts.ts";
import { usePreferences } from "../state/preferences.ts";
import { reportError, useProject } from "../state/project.ts";
import { isComposing } from "../state/send-key.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long ago, in the fewest characters: now, 12m, 3h, 2d, 3w, 4mo. */
const ago = (at: number, now: number): string => {
  const d = Math.max(0, now - at);
  if (d < MINUTE) {
    return "now";
  }
  if (d < HOUR) {
    return `${Math.floor(d / MINUTE)}m`;
  }
  if (d < DAY) {
    return `${Math.floor(d / HOUR)}h`;
  }
  if (d < 7 * DAY) {
    return `${Math.floor(d / DAY)}d`;
  }
  if (d < 30 * DAY) {
    return `${Math.floor(d / (7 * DAY))}w`;
  }
  return `${Math.floor(d / (30 * DAY))}mo`;
};

/** What ends a title cut from a long first prompt. */
const CUT_END = /…$/;

const ICON = "size-3.5 shrink-0";

/**
 * The mark of a state. Only what needs the person takes a colour: a question the warning, a
 * failure the destructive one. An agent at work is the painted squiggle, in the person's accent.
 */
const StateMark = ({ kind }: { kind: RowState["kind"] }) => {
  switch (kind) {
    case "working":
      return <WorkingMark className={ICON} />;
    case "asks":
      return (
        <MessageCircleQuestion
          aria-hidden
          className={cn(ICON, "text-warning")}
        />
      );
    case "unresponsive":
      return <Hourglass aria-hidden className={ICON} />;
    case "stopped":
      return (
        <CircleAlert aria-hidden className={cn(ICON, "text-destructive")} />
      );
    default:
      return <CircleCheck aria-hidden className={ICON} />;
  }
};

/** How long a turn has run, past its first minute. */
const runTime = (state: RowState, now: number) => {
  const since =
    state.kind === "working" && state.since !== undefined
      ? ago(state.since, now)
      : "now";
  return since === "now" ? "" : since;
};

/** Where a thread stands, in a word with its mark, or its age when there is nothing to say. */
export const RowStatus = ({
  now,
  thread,
  unread,
}: {
  now: number;
  thread: Thread;
  unread: boolean;
}) => {
  const state = rowState(thread, unread);
  if (state === null) {
    return (
      <span className="shrink-0 font-body-small text-faint-foreground tabular-nums">
        {ago(thread.updatedAt, now)}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5 font-body-small tabular-nums",
        state.kind === "working" ? "text-muted-foreground" : "text-foreground"
      )}
    >
      <StateMark kind={state.kind} />
      {`${state.label} ${runTime(state, now)}`.trim()}
    </span>
  );
};

/** Settles a chat from the list, or brings it back (ADR 0019). */
const settle = (threadId: string, settled: boolean) =>
  api().request("threads.settle", { settled, threadId }).catch(reportError);

/** Throws a chat's draft away, with Undo in a toast that puts it back. */
const discardDraft = (threadId: string, draft: string) => {
  setDraft(threadId, "");
  toast("Draft discarded", {
    // Back only into an empty composer: a draft written since is not thrown away for it.
    action: {
      label: "Undo",
      onAction: () =>
        setDraft(threadId, (current) => (current === "" ? draft : current)),
    },
  });
};

const ACTION =
  "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 font-body-small text-muted-foreground outline-none transition-colors duration-100 hover:bg-foreground/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/**
 * What a row offers on hover, or once the keyboard reaches it, on its title's line, in place of its state and time:
 * Discard draft while its composer holds one, then Settle, or Un-settle on a settled chat.
 */
const RowActions = ({ thread }: { thread: Thread }) => {
  const draft = useDraft(thread.id);
  const settled = thread.settledAt !== undefined;
  return (
    <span
      className={cn(
        "absolute right-0.5 hidden items-center gap-0.5 group-focus-within/row:flex group-hover/row:flex",
        settled ? "top-1" : "top-1.5"
      )}
    >
      {draft ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                aria-label="Discard draft"
                className={cn(ACTION, "w-7 justify-center px-0")}
                onClick={() => discardDraft(thread.id, draft)}
                type="button"
              />
            }
          >
            <X className={ICON} />
          </TooltipTrigger>
          <TooltipContent>Discard draft</TooltipContent>
        </Tooltip>
      ) : null}
      <button
        className={ACTION}
        onClick={() => settle(thread.id, !settled)}
        type="button"
      >
        {settled ? <Undo2 className={ICON} /> : <Check className={ICON} />}
        {settled ? "Un-settle" : "Settle"}
      </button>
    </span>
  );
};

/** The title edited in place, from Rename… in the row's menu: Enter sends it, Escape keeps it. */
const TitleField = ({ thread }: { thread: Thread }) => {
  const done = useChatRename((s) => s.done);
  const [title, setTitle] = useState(thread.title);
  // Ended by Enter or Escape: the blur as the field goes is not a second ending.
  const ended = useRef<boolean>(false);
  const end = (byKey: boolean) => {
    ended.current = true;
    done(byKey);
  };
  const send = (byKey: boolean) => {
    if (ended.current) {
      return;
    }
    const given = title.trim();
    end(byKey);
    if (given && given !== thread.title) {
      api()
        .request("threads.rename", { threadId: thread.id, title: given })
        .catch(reportError);
    }
  };
  return (
    <input
      aria-label="Chat title"
      autoFocus
      className="-mx-1 min-w-0 flex-1 rounded-sm bg-background px-1 font-body-medium text-foreground outline-none ring-2 ring-ring"
      onBlur={() => send(false)}
      onChange={(e) => setTitle(e.target.value)}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        // Enter confirming a word an input method composes is not the title's.
        if (isComposing(e)) {
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          send(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          end(true);
        }
      }}
      value={title}
    />
  );
};

/** The width a row's actions take from its title while they stand on its line. */
const actionsWidth = (settled: boolean, draft: boolean) => {
  if (settled) {
    return "group-focus-within/row:min-w-22 group-hover/row:min-w-22";
  }
  return draft
    ? "group-focus-within/row:min-w-24 group-hover/row:min-w-24"
    : "group-focus-within/row:min-w-17 group-hover/row:min-w-17";
};

/** Where a chat works: its page's address or name, with the layer when it was begun on one. */
const usePlace = (thread: Thread) => {
  const byPage = usePreferences((s) => s.chatGrouping === "page");
  const page = useProject((s) => {
    const found = s.pages.find((p) => p.file === thread.scope?.file);
    return found ? (found.route ?? found.name) : "Canvas";
  });
  const { scope } = thread;
  if (!scope) {
    return null;
  }
  const layer = scope.nodeId === undefined ? null : scope.name;
  const whole = layer === null ? page : `${layer} · ${page}`;
  // Under its page's heading a row has only its layer left to say.
  const shown = byPage ? layer : page;
  return shown === null ? null : { shown, whole };
};

/**
 * What a chat with no question, failure or draft says: the change its agent is making while it
 * works, else its last line. Nothing when that only says the title again, as a first prompt does.
 */
const useSaid = (thread: Thread, working: boolean) =>
  useAgents((s) => {
    const action = working ? s.working[thread.id]?.action : undefined;
    const said = action ?? lineOf(thread, s.items[thread.id]);
    const title = thread.title.replace(CUT_END, "").toLowerCase();
    return said.toLowerCase().startsWith(title) ? "" : said;
  });

/** The words of a row's second line, and how loud they are. */
const RowWords = ({
  state,
  thread,
}: {
  state: RowState | null;
  thread: Thread;
}) => {
  const working = state?.kind === "working";
  const said = useSaid(thread, working);
  const draft = useDraft(thread.id).trim();
  const line = "min-w-0 flex-1 truncate";
  if (state?.kind === "asks") {
    return (
      <span className="line-clamp-3 min-w-0 flex-1 text-foreground">
        {said || state.label}
      </span>
    );
  }
  if (state?.kind === "stopped" || state?.kind === "unresponsive") {
    return (
      <span className={cn(line, "text-foreground")}>
        {(state.kind === "stopped" && thread.error?.trim()) || state.label}
      </span>
    );
  }
  if (draft) {
    return (
      <span className={cn(line, "text-muted-foreground")}>
        <span className="text-foreground">Draft</span> {draft}
      </span>
    );
  }
  const words =
    working && (thread.status === "reviewing" || !said) ? state.label : said;
  return words ? (
    <span
      className={cn(
        line,
        state === null ? "text-muted-foreground" : "text-base-foreground"
      )}
    >
      {words}
    </span>
  ) : null;
};

/** Under the title: the words, then the page, which a question takes the room of. */
const RowDetail = ({
  state,
  thread,
}: {
  state: RowState | null;
  thread: Thread;
}) => {
  const place = usePlace(thread);
  return (
    <span className="flex min-w-0 items-baseline gap-3 empty:hidden">
      <RowWords state={state} thread={thread} />
      {place && state?.kind !== "asks" ? (
        <CutText
          className="ml-auto max-w-2/5 shrink-0 truncate font-body-small text-muted-foreground"
          tip={place.whole}
        >
          {place.shown}
        </CutText>
      ) : null}
    </span>
  );
};

/**
 * At the title's right: the state's mark, or a dot on news not opened yet, and the time. Unseen
 * while the row's actions take its place.
 */
const RowTime = ({
  now,
  state,
  thread,
}: {
  now: number;
  state: RowState | null;
  thread: Thread;
}) => {
  const draft = useDraft(thread.id) !== "";
  return (
    <span
      className={cn(
        "flex shrink-0 items-center self-center font-body-small text-faint-foreground tabular-nums",
        actionsWidth(thread.settledAt !== undefined, draft)
      )}
    >
      {/* Read with the row while its mark is unseen. */}
      {state === null ? null : <span className="sr-only">{state.label}</span>}
      <span className="flex items-center gap-1.5 group-focus-within/row:invisible group-hover/row:invisible">
        {state === null || state.kind === "done" ? null : (
          <StateMark kind={state.kind} />
        )}
        {state?.kind === "done" ? (
          <span aria-hidden className="size-2 rounded-full bg-working" />
        ) : null}
        {state?.kind === "working"
          ? runTime(state, now)
          : ago(thread.updatedAt, now)}
      </span>
    </span>
  );
};

const titleColour = (state: RowState | null, settled: boolean) => {
  if (settled) {
    return "text-muted-foreground";
  }
  return state === null ? "text-base-foreground" : "text-foreground";
};

export const ThreadRow = ({
  now,
  thread,
  unread,
}: {
  now: number;
  thread: Thread;
  unread: boolean;
}) => {
  const renaming = useChatRename((s) => s.threadId === thread.id);
  const refocus = useChatRename((s) => s.refocus === thread.id);
  const button = useRef<HTMLButtonElement>(null);
  // Back from its title by Enter or Escape: the keyboard is on the row again.
  useEffect(() => {
    if (refocus && button.current) {
      button.current.focus();
      useChatRename.setState({ refocus: null });
    }
  }, [refocus]);
  const state = rowState(thread, unread);
  const settled = thread.settledAt !== undefined;
  const box = cn(
    "flex w-full min-w-0 flex-col gap-1 rounded-lg px-2 text-left font-body",
    settled ? "py-2" : "py-2.5"
  );
  const detail = settled ? null : <RowDetail state={state} thread={thread} />;
  if (renaming) {
    return (
      <div className={box}>
        <span className="flex min-w-0 items-center gap-3">
          <TitleField thread={thread} />
        </span>
        {detail}
      </div>
    );
  }
  return (
    <div className="group/row relative">
      <button
        className={cn(
          box,
          "outline-none transition-colors duration-100 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring group-hover/row:bg-accent"
        )}
        onClick={() => useAgents.getState().open(thread.id)}
        onContextMenu={(e) =>
          openMenuAt(e, { inList: true, kind: "thread", threadId: thread.id })
        }
        ref={button}
        type="button"
      >
        <span className="flex min-w-0 items-baseline gap-3">
          <CutText
            className={cn(
              "min-w-0 flex-1 truncate",
              settled ? "font-body" : "font-body-medium",
              titleColour(state, settled)
            )}
          >
            {thread.title}
          </CutText>
          <RowTime now={now} state={state} thread={thread} />
        </span>
        {detail}
      </button>
      <RowActions thread={thread} />
    </div>
  );
};
