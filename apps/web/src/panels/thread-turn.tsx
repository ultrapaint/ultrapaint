/**
 * A design chat's turn as the chat draws it (ADR 0019): the person's prompt, then on the chat's own
 * ground a line that folds what the agent did, its review, the questions it asked and its latest
 * message, with what can be done with it as icons under it. While the agent works, the last line
 * says what it is doing. Every step stays one click away; "Show every step" in the chat's menu
 * draws the transcript as the agent reported it instead.
 */
import type { Thread } from "@ultrapaint/contracts/threads";
import { Crosshair, FileDiff, LocateFixed } from "lucide-react";
import { useContext, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { IconButton } from "../components/icon-button.tsx";
import { Markdown } from "../components/markdown.tsx";
import { waitsForPerson } from "../lib/answers.ts";
import { endLine, runSteps, scoreRange } from "../lib/design-run.ts";
import { useMinuteClock } from "../lib/minute-clock.ts";
import { reveal } from "../lib/reveal.ts";
import { openChat, toggleFollowing } from "../lib/thread-actions.ts";
import {
  chatsStartedIn,
  nowDoing,
  stepTitle,
  type Turn,
  type TurnParts,
  turnParts,
} from "../lib/thread-turns.ts";
import { formatTook, stopNote } from "../lib/thread-work.ts";
import { useAgents } from "../state/agents.ts";
import { showLeftPanel } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import { RowStatus } from "./chat-list.tsx";
import {
  CopyMessage,
  MessageActions,
  MessageTime,
} from "./message-actions.tsx";
import { Fold } from "./thread-fold.tsx";
import { QuestionCard } from "./thread-question-card.tsx";
import { Rounds, RunContextValue, StepRow } from "./thread-review.tsx";
import { Item } from "./thread-transcript.tsx";
import { WorkingRow } from "./thread-work.tsx";

/** The pages a turn's changed files are, in the order the agent changed them. */
const useChangedPages = (changed: readonly string[]) => {
  const pages = useProject((s) => s.pages);
  return useMemo(
    () =>
      changed.flatMap((file) => {
        const page = pages.find((p) => p.file === file);
        return page ? [page] : [];
      }),
    [changed, pages]
  );
};

/** Keeps the canvas on what the agent changes, while it works on a page. */
const FollowToggle = ({
  parts,
  thread,
}: {
  parts: TurnParts;
  thread: Thread;
}) => {
  const following = useAgents((s) => s.following === thread.id);
  const [first] = useChangedPages(parts.changed);
  const scopePage = useProject((s) =>
    s.pages.find((p) => p.file === thread.scope?.file)
  );
  const page = scopePage ?? first;
  if (!page) {
    return null;
  }
  return (
    <IconButton
      aria-pressed={following}
      className={cn(
        following ? "bg-accent text-foreground" : "text-muted-foreground"
      )}
      label="Follow"
      onClick={() => toggleFollowing(thread.id)}
      size="icon-sm"
      tooltip={following ? "Following on the canvas" : `Follow on ${page.name}`}
    >
      <Crosshair />
    </IconButton>
  );
};

/**
 * Under the agent's answer: copy it, show what it changed on the canvas, open the changes, and
 * when it came. At rest under the latest answer, on hover or focus under the ones before it.
 */
const AnswerActions = ({
  atRest,
  parts,
}: {
  atRest: boolean;
  parts: TurnParts;
}) => {
  const pages = useChangedPages(parts.changed);
  const [page] = pages;
  const [file] = parts.changed;
  const files = parts.changed.length;
  const at = parts.answer?.at ?? parts.endedAt;
  return (
    // Its first icon's drawing, not its button's box, stands on the text's edge.
    <MessageActions atRest={atRest} className="-mb-3 -ml-1.5">
      {parts.answer ? <CopyMessage text={parts.answer.text} /> : null}
      {page ? (
        <IconButton
          className="text-muted-foreground"
          label="Show on the canvas"
          onClick={() => reveal({ page: page.id })}
          size="icon-sm"
          tooltip={
            pages.length > 1
              ? `Show ${page.name} on the canvas, the first of ${pages.length}`
              : `Show ${page.name} on the canvas`
          }
        >
          <LocateFixed />
        </IconButton>
      ) : null}
      {file ? (
        <IconButton
          className="text-muted-foreground"
          onClick={() => showLeftPanel({ changes: file })}
          size="icon-sm"
          tooltip={files === 1 ? "1 file changed" : `${files} files changed`}
        >
          <FileDiff />
        </IconButton>
      ) : null}
      {at === undefined ? null : <MessageTime at={at} />}
    </MessageActions>
  );
};

/**
 * The chats the turn's agent started (ADR 0002), one row each: its title, where it stands as the
 * chat list says it, and Open, which shows it in the chat.
 */
const StartedChats = ({ chats }: { chats: readonly Thread[] }) => {
  const now = useMinuteClock();
  if (chats.length === 0) {
    return null;
  }
  return (
    <ul aria-label="Chats this turn started" className="flex flex-col">
      {chats.map((chat) => (
        <li className="flex min-h-7 items-center gap-2.5" key={chat.id}>
          <span className="min-w-0 flex-1 truncate font-body-medium">
            {chat.title}
          </span>
          {/* As a chat not opened yet: Done or Stopped stay said, not only its age. */}
          <RowStatus now={now} thread={chat} unread />
          <Button
            aria-label={`Open ${chat.title}`}
            className="-mr-2"
            onClick={() => openChat(chat.id)}
            size="sm"
            variant="ghost"
          >
            Open
          </Button>
        </li>
      ))}
    </ul>
  );
};

/** The run's steps: Outline, Build and Review, each with how far it has come. */
const useRunSteps = (parts: TurnParts, stopped: boolean, waiting: boolean) => {
  const { planned } = useContext(RunContextValue);
  return parts.plan
    ? runSteps(parts.plan, parts.rounds, planned, stopped, waiting)
    : [];
};

const RunSteps = ({ steps }: { steps: ReturnType<typeof runSteps> }) =>
  steps.length === 0 ? null : (
    <ol className="flex flex-col gap-1">
      {steps.map((step) => (
        <StepRow
          key={step.title}
          step={
            // Where the build is, said once: the section with its count.
            step.title === "Build" && step.now
              ? {
                  ...step,
                  detail: `${step.now} · ${step.detail}`,
                  now: undefined,
                }
              : step
          }
        />
      ))}
    </ol>
  );

/** Ends the turn's line says in a word: the review went as it should. */
const SETTLED_ENDS: ReadonlySet<string> = new Set(["approved", "goal"]);

/** A review that ended short of what it was for: why, in its own line, its rounds under it. */
const ReviewLine = ({ parts }: { parts: TurnParts }) => {
  const last = parts.rounds.at(-1);
  if (!last?.end || SETTLED_ENDS.has(last.end.reason)) {
    return null;
  }
  return (
    <Fold label={endLine(last, parts.rounds.length, parts.rounds.at(-2))}>
      <Rounds rounds={parts.rounds} />
      {last.end.unmet.length > 0 ? (
        <p className="mt-2 font-body-small text-muted-foreground">
          Still short: {last.end.unmet.join("; ")}
        </p>
      ) : null}
    </Fold>
  );
};

/** The agent's steps, one line each, its words between them muted. */
const StepList = ({ parts }: { parts: TurnParts }) => (
  <ol className="flex flex-col font-body-small">
    {parts.steps.map((step) =>
      step.kind === "tool" ? (
        <li className="flex min-h-6 items-center gap-2" key={step.id}>
          <span
            aria-hidden
            className={cn(
              "mx-1 size-1.5 shrink-0 rounded-full",
              step.status === "failed"
                ? "bg-destructive"
                : "bg-muted-foreground"
            )}
          />
          <span className="min-w-0 truncate">{stepTitle(step, false)}</span>
          {step.status === "failed" ? (
            <span className="shrink-0 text-destructive">Failed</span>
          ) : null}
        </li>
      ) : (
        <li
          className="select-text py-1 pl-5.5 text-muted-foreground [&_li]:font-body-small [&_p]:my-0 [&_p]:font-body-small"
          key={step.id}
        >
          <Markdown>{step.text}</Markdown>
        </li>
      )
    )}
  </ol>
);

/** How the turn's line says its review went: its scores, or that it was approved without any. */
const reviewWord = (parts: TurnParts) => {
  const last = parts.rounds.at(-1);
  if (!(last?.end && SETTLED_ENDS.has(last.end.reason))) {
    return null;
  }
  const scores = scoreRange(last);
  return scores ? `review ${scores}` : "approved";
};

/**
 * Once the turn is over, one line for all of it: how long it took, in how many steps, and
 * its review's scores. It opens the steps, then the rounds.
 */
const Worked = ({
  parts,
  since,
}: {
  parts: TurnParts;
  since: number | undefined;
}) => {
  const cancelled = parts.stopped?.stopReason === "cancelled";
  const reviewed = reviewWord(parts);
  const tools = parts.steps.filter((s) => s.kind === "tool").length;
  const inside = parts.steps.length > 0 || reviewed !== null;
  if (!(inside || cancelled)) {
    return null;
  }
  const time =
    since !== undefined && parts.endedAt !== undefined
      ? formatTook(parts.endedAt - since)
      : null;
  // What it took, the person's own time to answer included: the agent did not work all of it.
  let took = cancelled ? "Stopped" : "Done";
  if (time) {
    took = cancelled ? `Stopped after ${time}` : `Took ${time}`;
  }
  const line = [
    took,
    tools > 0 ? `${tools} ${tools === 1 ? "step" : "steps"}` : null,
    reviewed,
  ]
    .filter(Boolean)
    .join(" · ");
  if (!inside) {
    return <p className="font-body text-muted-foreground">{line}</p>;
  }
  return (
    <Fold label={line}>
      <div className="flex flex-col gap-3">
        {parts.steps.length > 0 ? <StepList parts={parts} /> : null}
        {reviewed ? <Rounds rounds={parts.rounds} /> : null}
      </div>
    </Fold>
  );
};

/** The round under way, as the working line says it. */
const reviewingLabel = (parts: TurnParts) => {
  const last = parts.rounds.at(-1);
  return last && !last.end
    ? `Reviewing, round ${last.round} of ${last.maxRounds}`
    : "Reviewing";
};

/** The bottom of the turn while the agent works: what it does now, which opens what it did. */
const Working = ({
  parts,
  since,
  steps,
  thread,
  turn,
}: {
  parts: TurnParts;
  since: number | undefined;
  steps: ReturnType<typeof runSteps>;
  thread: Thread;
  turn: Turn;
}) => {
  const waiting = waitsForPerson(turn.items);
  const label =
    thread.status === "reviewing" && !waiting
      ? reviewingLabel(parts)
      : nowDoing(turn);
  const inside =
    steps.length > 0 || parts.steps.length > 0 || parts.rounds.length > 0;
  const build = steps.find((s) => s.title === "Build");
  const place =
    build?.status === "in_progress" ? ` · Build ${build.detail}` : "";
  return (
    <WorkingRow
      label={`${label}${place}`}
      since={since}
      trail={<FollowToggle parts={parts} thread={thread} />}
      waiting={waiting}
    >
      {inside ? (
        <div className="flex flex-col gap-3">
          <RunSteps steps={steps} />
          {parts.steps.length > 0 ? <StepList parts={parts} /> : null}
          {parts.rounds.length > 0 ? <Rounds rounds={parts.rounds} /> : null}
        </div>
      ) : null}
    </WorkingRow>
  );
};

/** The prompt, and what the person sent into the turn while it ran. */
const Prompts = ({
  parts,
  thread,
  turn,
}: {
  parts: TurnParts;
  thread: Thread;
  turn: Turn;
}) => {
  const items = [...(turn.prompt ? [turn.prompt] : []), ...parts.steers];
  return items.length > 0 ? (
    <div className="flex flex-col">
      {items.map((item) => (
        <Item
          item={item}
          key={item.id}
          streaming={false}
          threadId={thread.id}
        />
      ))}
    </div>
  ) : null;
};

/** A turn: the prompt, what the agent did, what it said, and what it waits for. */
export const TurnView = ({
  last,
  running,
  thread,
  turn,
}: {
  /** The thread's last turn, the one the agent may be working on. */
  last: boolean;
  running: boolean;
  thread: Thread;
  turn: Turn;
}) => {
  const working = last && running;
  const parts = useMemo(() => turnParts(turn, !working), [turn, working]);
  const { stopped: stoppedRuns, waitingPlan } = useContext(RunContextValue);
  const since = turn.prompt?.at;
  // A turn the person stopped is said by its line; any other end the agent did not choose, here.
  const stopped =
    parts.stopped && parts.stopped.stopReason !== "cancelled" && !working
      ? stopNote(parts.stopped.stopReason)
      : null;
  const runStopped = parts.plan ? stoppedRuns.has(parts.plan.id) : false;
  const runWaiting = parts.plan !== undefined && parts.plan.id === waitingPlan;
  const steps = useRunSteps(parts, runStopped, runWaiting);
  const threads = useAgents((st) => st.threads);
  const started = useMemo(
    () => chatsStartedIn(turn, thread.id, threads),
    [turn, thread.id, threads]
  );
  return (
    <div className="flex flex-col gap-3">
      <Prompts parts={parts} thread={thread} turn={turn} />
      {working ? null : <Worked parts={parts} since={since} />}
      <ReviewLine parts={parts} />
      {/* Where the run stopped, or what its review waits for; once over, the review's line says
          it, and while it goes the working line does. */}
      {!working && (runStopped || runWaiting) ? (
        <RunSteps steps={steps} />
      ) : null}
      <StartedChats chats={started} />
      {parts.askedBefore.map((item) => (
        <QuestionCard item={item} key={item.id} last={last} thread={thread} />
      ))}
      {parts.inline.map((item) => (
        <Item
          item={item}
          key={item.id}
          streaming={false}
          threadId={thread.id}
        />
      ))}
      {parts.answer || stopped || (parts.changed.length > 0 && !working) ? (
        <div className="group/message flex flex-col gap-1">
          {parts.answer ? (
            <Item
              item={parts.answer}
              streaming={working && turn.items.at(-1) === parts.answer}
              threadId={thread.id}
            />
          ) : null}
          {stopped ? (
            <p className="font-body text-muted-foreground">{stopped}</p>
          ) : null}
          {working ? null : <AnswerActions atRest={last} parts={parts} />}
        </div>
      ) : null}
      {parts.askedAfter.map((item) => (
        <QuestionCard item={item} key={item.id} last={last} thread={thread} />
      ))}
      {working ? (
        <Working
          parts={parts}
          since={since}
          steps={steps}
          thread={thread}
          turn={turn}
        />
      ) : null}
    </div>
  );
};
