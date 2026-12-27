/**
 * What an agent asks of the person: permissions to run a tool, answered on a card in the
 * transcript, and questions, answered over the composer while they are open and folded into one
 * row of the turn's card once they no longer wait (ADR 0019).
 */
import {
  answeredInTurn,
  isBusy,
  type ThreadItem,
} from "@ultrapaint/contracts/threads";
import {
  Check,
  ChevronDown,
  CircleHelp,
  type LucideIcon,
  ShieldQuestion,
  Square,
} from "lucide-react";
import {
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { composerText } from "../components/composer-style.ts";
import { IconButton } from "../components/icon-button.tsx";
import {
  type AnswerDraft,
  answeredWell,
  answerText,
  askedSummary,
  notANumber,
  openQuestionOf,
  type QuestionItem,
  type QuestionOf,
  takesTyping,
} from "../lib/answers.ts";
import { chordLabel } from "../lib/keys.ts";
import { useAgents } from "../state/agents.ts";
import {
  declineQuestions,
  draftOf,
  pick,
  sendAnswers,
  setOther,
  setStep,
  useAnswers,
} from "../state/answers.ts";
import { api } from "../state/connection.ts";
import { reportError } from "../state/project.ts";
import { isSendKey, type SendKey, useSendKey } from "../state/send-key.ts";
import { Fold } from "./thread-fold.tsx";

type PermissionItem = Extract<ThreadItem, { kind: "permission" }>;

/**
 * A card that waits on the user, as a question or a permission: neutral like every other card of
 * the thread, its icon in the colour of "your turn" while it waits.
 */
const AskCard = ({
  children,
  icon: Icon,
  open,
  title,
}: {
  children: ReactNode;
  icon: LucideIcon;
  open: boolean;
  title: string;
}) => (
  <div className="flex flex-col gap-2 rounded-lg border bg-card px-3 py-2.5 font-body">
    <span className="flex items-center gap-1.5 font-body-small text-muted-foreground">
      <Icon className={cn("size-3.5 shrink-0", open && "text-warning")} />
      {title}
    </span>
    {children}
  </div>
);

type PermissionOptionItem = PermissionItem["options"][number];

/**
 * The permission's answers, the one primary last: allowing once, or the agent's first way to
 * allow; then allowing always; refusing first, at the far end from it.
 */
const orderedOptions = (options: readonly PermissionOptionItem[]) => {
  const allows = options.filter((o) => o.kind.startsWith("allow"));
  const primary =
    allows.find((o) => o.kind === "allow_once") ?? allows[0] ?? undefined;
  const rejects = options.filter((o) => !o.kind.startsWith("allow"));
  const others = allows.filter((o) => o !== primary);
  return {
    ordered: [...rejects, ...others, ...(primary ? [primary] : [])],
    primary,
  };
};

const PermissionOption = ({
  option,
  primary,
  requestId,
  threadId,
}: {
  option: PermissionOptionItem;
  primary: boolean;
  requestId: string;
  threadId: string;
}) => {
  const onClick = () =>
    api()
      .request("threads.permission", {
        optionId: option.optionId,
        requestId,
        threadId,
      })
      .catch(reportError);
  return (
    // The name is the agent's, of any length: it wraps inside the card, and the button grows.
    <Button
      className="wrap-anywhere h-auto min-h-control max-w-full whitespace-normal py-1 text-left"
      onClick={onClick}
      variant={primary ? "default" : "outline"}
    >
      {option.name}
    </Button>
  );
};

/** What a permission card says came of it: the option picked, or why there was none. */
const decisionLabel = (item: PermissionItem) => {
  // How it was settled comes first: an option may be named `expired` or `cancelled` too.
  const how = item.settled?.how;
  if (how === "expired") {
    return "Expired";
  }
  if (how === "withdrawn" || how === "released" || how === "repeated") {
    return "No longer asked";
  }
  const picked = item.options.find((o) => o.optionId === item.decision);
  if (picked) {
    return picked.name;
  }
  if (item.decision === "expired") {
    return "Expired";
  }
  return item.decision === "cancelled" ? "No longer asked" : item.decision;
};

export const Permission = ({
  item,
  threadId,
}: {
  item: PermissionItem;
  threadId: string;
}) => {
  const open = !item.decision;
  const { ordered, primary } = orderedOptions(item.options);
  let title = open ? "Permission needed" : "Permission";
  if (item.settled?.how === "undelivered") {
    title = "Delivery not confirmed";
  }
  return (
    <AskCard icon={open ? ShieldQuestion : Check} open={open} title={title}>
      <span
        className={cn(
          "wrap-break-word",
          open ? "font-body-medium text-foreground" : "text-muted-foreground"
        )}
      >
        {item.title}
      </span>
      {item.detail && open ? (
        <pre className="max-h-24 select-text overflow-auto whitespace-pre-wrap rounded-md bg-muted px-2.5 py-1.5 font-code text-muted-foreground">
          {item.detail}
        </pre>
      ) : null}
      {open ? (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {ordered.map((o) => (
            <PermissionOption
              key={o.optionId}
              option={o}
              primary={o === primary}
              requestId={item.requestId}
              threadId={threadId}
            />
          ))}
        </div>
      ) : (
        <span className="wrap-break-word font-body-medium text-foreground">
          {decisionLabel(item)}
        </span>
      )}
    </AskCard>
  );
};

/** The options a question offers past this many have no key of their own. */
const KEYED_OPTIONS = 9;

/**
 * The choices of a question as full-width rows, each with its description under it and, on the
 * right, the key that picks it or the check that says it is picked. An answer typed in the
 * composer stands instead of them, so while there is one none shows as picked.
 */
const QuestionChoices = ({
  draft,
  itemId,
  question,
}: {
  draft: AnswerDraft;
  itemId: string;
  question: QuestionOf;
}) => {
  const typed =
    takesTyping(question) && Boolean(draft.other[question.id]?.trim());
  const chosen = typed ? [] : [draft.picked[question.id] ?? []].flat();
  return (
    <div className="-mx-1.5 flex flex-col gap-0.5">
      {question.options.map((o, i) => {
        const on = chosen.includes(o.id);
        return (
          <button
            aria-pressed={on}
            className={cn(
              "flex w-full items-start gap-3 rounded-md px-1.5 py-1.5 text-left outline-none transition-colors duration-100 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
              on && "bg-accent"
            )}
            key={o.id}
            onClick={() => pick(itemId, question, o.id)}
            type="button"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-body-medium text-foreground">
                {o.label}
              </span>
              {o.description ? (
                <span className="font-body-small text-muted-foreground">
                  {o.description}
                </span>
              ) : null}
            </span>
            <span className="flex h-5 shrink-0 items-center">
              {on ? <Check className="size-4 text-primary" /> : null}
              {!on && i < KEYED_OPTIONS ? <Kbd>{i + 1}</Kbd> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
};

/** What is said under a question: its own description, or how it is answered. */
const questionHint = (question: QuestionOf) => {
  if (question.description) {
    return question.description;
  }
  if (question.options.length === 0) {
    return "Type the answer below.";
  }
  return question.multiple ? "Pick one or more." : undefined;
};

/** Whether the thread's agent is at work, so answers that go as a prompt have to wait. */
const useRunning = (threadId: string) =>
  useAgents((s) => isBusy(s.threads.find((t) => t.id === threadId)?.status));

/** Each question asked, and under it the answer given, when there is one. */
const AskedList = ({ asked }: { asked: readonly QuestionItem[] }) => (
  <dl className="flex flex-col gap-2.5 font-body-small">
    {asked.flatMap((card) =>
      card.questions.map((q) => {
        const answer = answerText(q, card.answers?.[q.id]);
        return (
          <div className="flex flex-col gap-0.5" key={`${card.id}:${q.id}`}>
            <dt className="wrap-break-word select-text text-muted-foreground">
              {q.question}
            </dt>
            {answer === undefined ? null : (
              <dd className="wrap-break-word select-text font-body-small-medium text-foreground">
                {answer}
              </dd>
            )}
          </div>
        );
      })
    )}
  </dl>
);

const questionCount = (n: number) =>
  n === 1 ? "1 question" : `${n} questions`;

/**
 * Questions no longer waiting, folded into one row (ADR 0019): the answers given, after "You
 * answered", or how the cards ended and how many questions they held; each question with its
 * answer one click away. Answers that may not have reached the agent keep the line that says so
 * in view.
 */
export const Asked = ({ asked }: { asked: readonly QuestionItem[] }) => {
  const { answers, ends, lost, unanswered } = askedSummary(asked);
  if (asked.length === 0) {
    return null;
  }
  const answered = answers.length > 0;
  let trail: string | null = null;
  if (!answered) {
    trail = questionCount(unanswered);
  } else if (unanswered > 0) {
    trail = `${unanswered} not answered`;
  }
  return (
    <>
      <Fold
        label={
          <span className="font-body-small text-muted-foreground">
            {answered ? (
              <>
                {lost ? "Delivery not confirmed" : "You answered"}{" "}
                <span className="text-foreground">{answers.join(" · ")}</span>
              </>
            ) : (
              ends.join(", ")
            )}
          </span>
        }
        lead={<CircleHelp className="text-muted-foreground" />}
        trail={
          trail === null ? null : (
            <span className="shrink-0 font-body-small text-muted-foreground tabular-nums">
              {trail}
            </span>
          )
        }
      >
        <AskedList asked={asked} />
      </Fold>
      {lost ? (
        <p className="px-3 pb-2.5 font-body-small text-muted-foreground">
          The agent may not have these answers. Say them again in the chat.
        </p>
      ) : null}
    </>
  );
};

/** A card no longer waiting, where "Show every step" draws the transcript: its row, bordered. */
export const QuestionRecord = ({ item }: { item: QuestionItem }) => (
  <div className="overflow-hidden rounded-lg border font-body">
    <Asked asked={[item]} />
  </div>
);

/**
 * Questions put to the user, one at a time, at the top of the composer's own box so they stay in
 * sight while the thread scrolls on and read as one thing with the answer: the question and its
 * choices over a hairline, then the field for an answer of one's own, then the bar that steps to
 * the next question and sends them. When the agent
 * waits for the answers within its turn they are answered (or declined) at once; otherwise they
 * are sent as the next prompt, so they wait until the agent's turn has ended.
 */
const QuestionCard = ({
  item,
  threadId,
}: {
  item: QuestionItem;
  threadId: string;
}) => {
  const running = useRunning(threadId);
  const draft = useAnswers((s) => draftOf(s.drafts, item.id));
  const [collapsed, setCollapsed] = useState(false);
  const question = item.questions[draft.step] ?? item.questions[0];
  if (!question) {
    return null;
  }
  const count = item.questions.length;
  const waiting = answeredInTurn(item);
  const hint = questionHint(question);
  return (
    <div className="flex flex-col gap-2 border-b px-3 pt-2.5 pb-3 font-body">
      <div className="-mr-1.5 flex h-6 items-center gap-1.5 font-body-small text-muted-foreground">
        <CircleHelp className="size-3.5 shrink-0 text-warning" />
        <span className="min-w-0 flex-1 truncate">
          {item.elicitation?.message ?? "The agent asks"}
        </span>
        {count > 1 ? (
          <span className="font-body-small-medium tabular-nums">
            {draft.step + 1} of {count}
          </span>
        ) : null}
        {waiting ? (
          <Button
            className="text-muted-foreground"
            disabled={draft.busy}
            onClick={() => declineQuestions(item, threadId)}
            size="sm"
            variant="ghost"
          >
            Decline
          </Button>
        ) : null}
        <IconButton
          aria-expanded={!collapsed}
          className="text-muted-foreground aria-expanded:bg-transparent aria-expanded:text-muted-foreground hover:aria-expanded:bg-accent"
          onClick={() => setCollapsed((c) => !c)}
          size="icon-sm"
          tooltip={collapsed ? "Show the choices" : "Hide the choices"}
        >
          <ChevronDown
            className={cn(
              "transition-transform duration-150",
              collapsed && "-rotate-90"
            )}
          />
        </IconButton>
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="wrap-break-word font-body text-foreground">
          {question.question}
          {question.optional ? (
            <span className="font-body text-muted-foreground"> (optional)</span>
          ) : null}
        </span>
        {hint && !collapsed ? (
          <span className="font-body-small text-muted-foreground">{hint}</span>
        ) : null}
      </div>
      {/* Many choices scroll within the card rather than squeeze the thread above it. */}
      {collapsed ? null : (
        <div className="max-h-[40vh] overflow-y-auto px-1.5">
          <QuestionChoices draft={draft} itemId={item.id} question={question} />
        </div>
      )}
      {running && !waiting ? (
        <span className="font-body-small text-muted-foreground">
          The answers go once the agent’s turn ends.
        </span>
      ) : null}
    </div>
  );
};

/** The open question card, what has been given to it, and the question on screen. */
interface Answering {
  asking: QuestionItem;
  draft: AnswerDraft;
  question: QuestionOf;
}

/** An agent's questions waiting for answers take the composer over, one question at a time. */
export const useAnswering = (threadId: string): Answering | null => {
  const asking = useAgents((s) => openQuestionOf(s.items[threadId] ?? []));
  const draft = useAnswers((s) =>
    asking ? draftOf(s.drafts, asking.id) : null
  );
  const question = asking?.questions[draft?.step ?? 0] ?? asking?.questions[0];
  return asking && draft && question ? { asking, draft, question } : null;
};

/** The card of the questions the composer answers, over it; keyed so each card opens anew. */
export const OpenQuestion = ({
  answering,
  threadId,
}: {
  answering: Answering | null;
  threadId: string;
}) =>
  answering ? (
    <QuestionCard
      item={answering.asking}
      key={answering.asking.id}
      threadId={threadId}
    />
  ) : null;

/** The answers can go: all given, and nothing in the way of sending them. */
const canSendAnswers = ({ asking, draft }: Answering, running: boolean) =>
  !(
    draft.busy ||
    // Answers that go as a prompt wait for the agent's turn to end.
    (running && !answeredInTurn(asking))
  ) && asking.questions.every((q) => answeredWell(draft, q));

/** On to the next question, or, on the last one, the answers go. */
const advance = (answering: Answering, threadId: string, running: boolean) => {
  const { asking, draft, question } = answering;
  if (!answeredWell(draft, question)) {
    return;
  }
  if (draft.step < asking.questions.length - 1) {
    setStep(asking, draft.step + 1);
  } else if (canSendAnswers(answering, running)) {
    sendAnswers(asking, threadId);
  }
};

/**
 * The composer's keys while it answers: the send key steps on, and with nothing typed 1–9 pick
 * the question's options, as the card shows.
 */
export const onAnswerKey = (
  e: KeyboardEvent<HTMLTextAreaElement>,
  answering: Answering,
  threadId: string,
  sendKey: SendKey,
  running: boolean
) => {
  const { asking, draft, question } = answering;
  if (isSendKey(e, sendKey)) {
    e.preventDefault();
    advance(answering, threadId, running);
    return;
  }
  // A modifier pressed alone, as Shift for a capital, types nothing: the digit stays saved.
  if (MODIFIER_KEYS.has(e.key)) {
    return;
  }
  const typed = draft.other[question.id] ?? "";
  const plain = !(e.metaKey || e.ctrlKey || e.altKey);
  const justPicked = pickedByDigit.get(asking.id);
  pickedByDigit.delete(asking.id);
  if (
    justPicked &&
    !typed &&
    plain &&
    e.key.length === 1 &&
    [draft.picked[question.id] ?? []].flat().includes(justPicked.optionId)
  ) {
    // Typing on after a digit: the answer starts with it, and the digit was words (ADR 0003).
    e.preventDefault();
    setOther(asking.id, question, justPicked.digit + e.key);
    return;
  }
  const digit = Number(e.key);
  const option =
    Number.isInteger(digit) && digit >= 1
      ? question.options[digit - 1]
      : undefined;
  if (option && !typed && plain) {
    e.preventDefault();
    pick(asking.id, question, option.id);
    pickedByDigit.set(asking.id, { digit: e.key, optionId: option.id });
  }
};

const MODIFIER_KEYS = new Set(["Alt", "CapsLock", "Control", "Meta", "Shift"]);

/** The digit that just picked an option, by card: typed on, it starts an answer of one's own. */
const pickedByDigit = new Map<string, { digit: string; optionId: string }>();

const answerPlaceholder = (question: QuestionOf) => {
  if (question.options.length === 0) {
    return "Type your answer…";
  }
  return takesTyping(question)
    ? "Pick an option, or type your own answer…"
    : "Pick an option, or press its number";
};

/** The composer's box while it answers: an answer of one's own to the question on screen. */
export const AnswerField = ({
  answering: { asking, draft, question },
  onKeyDown,
}: {
  answering: Answering;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
}) => {
  const typed = draft.other[question.id] ?? "";
  return (
    <textarea
      aria-invalid={notANumber(question, typed) || undefined}
      aria-label="Your answer"
      className={cn(composerText, "aria-invalid:text-destructive")}
      inputMode={
        question.value === "number" || question.value === "integer"
          ? "decimal"
          : undefined
      }
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
        if (takesTyping(question)) {
          setOther(asking.id, question, e.target.value);
        }
      }}
      onKeyDown={onKeyDown}
      placeholder={answerPlaceholder(question)}
      readOnly={!takesTyping(question)}
      value={typed}
    />
  );
};

/** A click on a step button leaves the focus where it was, so typing goes on in the composer. */
const keepFocus = (e: ReactMouseEvent) => e.preventDefault();

/** Back a question, on to the next, and on the last one Send answers; Stop while the agent works. */
export const AnswerButtons = ({
  answering,
  onStop,
  running,
  threadId,
}: {
  answering: Answering;
  onStop: () => void;
  running: boolean;
  threadId: string;
}) => {
  const { asking, draft, question } = answering;
  const last = draft.step >= asking.questions.length - 1;
  const ready = last
    ? canSendAnswers(answering, running)
    : answeredWell(draft, question);
  return (
    <>
      {running ? <StopButton onStop={onStop} /> : null}
      {draft.step > 0 ? (
        <Button
          onClick={() => setStep(asking, draft.step - 1)}
          onMouseDown={keepFocus}
          variant="ghost"
        >
          Previous
        </Button>
      ) : null}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              disabled={!ready}
              onClick={() => advance(answering, threadId, running)}
              onMouseDown={keepFocus}
            />
          }
        >
          {last ? "Send answers" : "Next"}
        </TooltipTrigger>
        <TooltipContent>
          {last ? "Send answers" : "Next question"} <SendKeyHint />
        </TooltipContent>
      </Tooltip>
    </>
  );
};

/** The send key in force, beside what it sends in a tooltip. */
export const SendKeyHint = () => {
  const sendKey = useSendKey((s) => s.sendKey);
  return <Kbd>{chordLabel(sendKey === "enter" ? "enter" : "mod+enter")}</Kbd>;
};

/** Stops the agent's turn: a square, as a media player's, in a control the send button's shape. */
export const StopButton = ({ onStop }: { onStop: () => void }) => (
  <IconButton
    className="bg-foreground text-background hover:bg-foreground/85 hover:text-background"
    onClick={onStop}
    onMouseDown={keepFocus}
    tooltip="Stop"
  >
    <Square className="size-2.5 fill-current" />
  </IconButton>
);
