/**
 * The questions an agent asks, answered where they stand in the transcript (ADR 0019): one at a
 * time in a card, its options numbered, the last row for an answer in the person's own words, and
 * Skip, Previous and Next or Send at its foot. The composer stays free under it. What was answered
 * stays in the card's place.
 */
import {
  answeredInTurn,
  isBusy,
  type Thread,
} from "@ultrapaint/contracts/threads";
import {
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  type AnswerDraft,
  answeredWell,
  answerText,
  endOf,
  isOpenQuestion,
  notANumber,
  type QuestionItem,
  type QuestionOf,
  takesTyping,
} from "../lib/answers.ts";
import { focusComposer } from "../lib/focus-composer.ts";
import { rowOfKey } from "../lib/pick-by-number.ts";
import {
  declineQuestions,
  draftOf,
  pick,
  sendAnswers,
  setOther,
  setStep,
  useAnswers,
} from "../state/answers.ts";
import { isComposing, isSendKey, useSendKey } from "../state/send-key.ts";
import { SendKeyHint } from "./thread-questions.tsx";

/** A choice's number, the key that picks it up to nine, in its circle, a rounded square where several may be picked; filled once picked. */
const Mark = ({
  index,
  multiple,
  on,
}: {
  index: number;
  multiple: boolean;
  on: boolean;
}) => (
  <span
    aria-hidden
    className={cn(
      "flex size-5 shrink-0 items-center justify-center border font-body-small-medium transition-colors duration-100",
      multiple ? "rounded-md" : "rounded-full",
      on
        ? "border-transparent bg-primary text-primary-foreground"
        : "text-muted-foreground"
    )}
  >
    {index + 1}
  </span>
);

const choiceRow =
  "flex w-full min-w-0 items-start gap-2.5 rounded-md px-2 py-1.5 text-left";

/** Goes on from anywhere in the card, whatever the send key is. */
const isModEnter = (e: KeyboardEvent) =>
  e.key === "Enter" && (e.metaKey || e.ctrlKey) && !isComposing(e);

const STEPS: Partial<Record<string, number>> = {
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -1,
};

/**
 * The options, one Tab stop: the arrows move between them, a number picks one (the last
 * row's puts the caret in it), and Enter on one already picked goes on. An answer typed in the row under them stands instead, so
 * while there is one none shows as picked.
 */
const Choices = ({
  draft,
  itemId,
  labelledBy,
  onAdvance,
  question,
}: {
  draft: AnswerDraft;
  itemId: string;
  labelledBy: string;
  onAdvance: () => void;
  question: QuestionOf;
}) => {
  const typed =
    takesTyping(question) && Boolean(draft.other[question.id]?.trim());
  const chosen = typed ? [] : [draft.picked[question.id] ?? []].flat();
  const [at, setAt] = useState(() =>
    Math.max(
      0,
      question.options.findIndex((o) => chosen.includes(o.id))
    )
  );
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const goTo = (index: number) => {
    setAt(index);
    buttons.current[index]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (isModEnter(e)) {
      e.preventDefault();
      onAdvance();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }
    const count = question.options.length;
    const step = STEPS[e.key];
    if (step !== undefined) {
      e.preventDefault();
      goTo((at + step + count) % count);
      return;
    }
    if (e.key === "Enter" && chosen.includes(question.options[at]?.id ?? "")) {
      e.preventDefault();
      onAdvance();
      return;
    }
    const named = rowOfKey(e.key);
    if (named === count && takesTyping(question)) {
      e.preventDefault();
      e.currentTarget
        .closest("section")
        ?.querySelector<HTMLElement>("textarea")
        ?.focus();
      return;
    }
    const option = question.options[named];
    if (option) {
      e.preventDefault();
      goTo(named);
      pick(itemId, question, option.id);
    }
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset can't be labelled by the question above it.
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the keys of the options in it, which hold the focus.
    <div
      aria-labelledby={labelledBy}
      className="flex flex-col"
      onKeyDown={onKeyDown}
      role="group"
    >
      {question.options.map((o, i) => {
        const on = chosen.includes(o.id);
        return (
          <button
            aria-pressed={on}
            className={cn(
              choiceRow,
              "outline-none transition-colors duration-100 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            )}
            key={o.id}
            onClick={() => pick(itemId, question, o.id)}
            onFocus={() => setAt(i)}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            tabIndex={i === at ? 0 : -1}
            type="button"
          >
            <Mark index={i} multiple={question.multiple === true} on={on} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span
                className={cn(
                  "wrap-break-word",
                  on
                    ? "font-body-medium text-foreground"
                    : "font-body text-base-foreground"
                )}
              >
                {o.label}
              </span>
              {o.description ? (
                <span className="wrap-break-word font-body-small text-muted-foreground">
                  {o.description}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
};

/** An answer in the person's own words: the last numbered row, or a field where there are no options. */
const OwnAnswer = ({
  draft,
  itemId,
  onAdvance,
  question,
}: {
  draft: AnswerDraft;
  itemId: string;
  onAdvance: () => void;
  question: QuestionOf;
}) => {
  const sendKey = useSendKey((s) => s.sendKey);
  const typed = draft.other[question.id] ?? "";
  const alone = question.options.length === 0;
  const id = useId();
  const field = (
    <textarea
      aria-invalid={notANumber(question, typed) || undefined}
      aria-label="Your answer"
      className={cn(
        "field-sizing-content max-h-40 w-full min-w-0 resize-none bg-transparent font-body outline-none placeholder:text-faint-foreground aria-invalid:text-destructive",
        alone &&
          "min-h-16 rounded-md border bg-muted px-2.5 py-2 transition-colors duration-100 hover:border-input-hover focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring"
      )}
      id={id}
      inputMode={
        question.value === "number" || question.value === "integer"
          ? "decimal"
          : undefined
      }
      onChange={(e) => setOther(itemId, question, e.target.value)}
      onKeyDown={(e) => {
        if (isSendKey(e, sendKey) || isModEnter(e)) {
          e.preventDefault();
          onAdvance();
        }
      }}
      placeholder={alone ? "Type your answer…" : "Something else…"}
      rows={1}
      value={typed}
    />
  );
  return alone ? (
    field
  ) : (
    // The row is the field's: a press anywhere on it puts the caret there.
    <label
      className={cn(
        choiceRow,
        "cursor-text transition-colors duration-100 hover:bg-accent has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-ring"
      )}
      htmlFor={id}
    >
      <Mark
        index={question.options.length}
        multiple={question.multiple === true}
        on={typed.trim() !== ""}
      />
      {field}
    </label>
  );
};

/** What is said under a question: its own description, or that several may be picked. */
const hintOf = (question: QuestionOf) =>
  question.description ??
  (question.multiple && question.options.length > 0
    ? "Pick one or more."
    : undefined);

/** What the agent said of its questions as a whole, when it says more than that it asks. */
const introOf = (item: QuestionItem, question: QuestionOf) => {
  const said = item.elicitation?.message?.trim();
  return said && said !== "The agent asks" && said !== question.question
    ? said
    : null;
};

const OpenCard = ({ item, thread }: { item: QuestionItem; thread: Thread }) => {
  const draft = useAnswers((s) => draftOf(s.drafts, item.id));
  const card = useRef<HTMLElement>(null);
  const question = item.questions[draft.step] ?? item.questions[0];
  if (!question) {
    return null;
  }
  const count = item.questions.length;
  const last = draft.step >= count - 1;
  const inTurn = answeredInTurn(item);
  // Answers that go as a prompt wait for the agent's turn to end.
  const held = isBusy(thread.status) && !inTurn;
  const ready = last
    ? !held && item.questions.every((q) => answeredWell(draft, q))
    : answeredWell(draft, question);
  const intro = introOf(item, question);
  const hint = hintOf(question);
  const labelId = `question-${item.id}-${question.id}`;

  /** Once the card's answers went, the focus it held goes to the composer rather than nowhere. */
  const leave = async (request: Promise<unknown>) => {
    await request;
    const { activeElement } = document;
    if (
      activeElement === document.body ||
      card.current?.contains(activeElement)
    ) {
      focusComposer();
    }
  };
  const step = (to: number) => {
    setStep(item, to);
    // The question changed under the focus: it starts at the new one's first control.
    requestAnimationFrame(() =>
      card.current
        ?.querySelector<HTMLElement>("button[tabindex='0'],textarea")
        ?.focus()
    );
  };
  const advance = () => {
    if (!ready || draft.busy) {
      return;
    }
    if (last) {
      leave(sendAnswers(item, thread.id));
    } else {
      step(draft.step + 1);
    }
  };
  return (
    <section
      aria-label="The agent asks"
      className="flex flex-col gap-3 rounded-lg border p-3 font-body"
      data-question={item.id}
      ref={card}
    >
      <div className="flex flex-col gap-0.5">
        {intro ? (
          <span className="wrap-break-word pb-1.5 text-muted-foreground">
            {intro}
          </span>
        ) : null}
        <span
          className="wrap-break-word select-text font-body-semibold text-foreground"
          id={labelId}
        >
          {question.question}
          {question.optional ? (
            <span className="font-body text-muted-foreground"> (optional)</span>
          ) : null}
        </span>
        {hint ? (
          <span className="font-body-small text-muted-foreground">{hint}</span>
        ) : null}
      </div>
      <div className="-mx-2 flex flex-col" key={question.id}>
        {question.options.length > 0 ? (
          <Choices
            draft={draft}
            itemId={item.id}
            labelledBy={labelId}
            onAdvance={advance}
            question={question}
          />
        ) : null}
        {takesTyping(question) ? (
          <div className={cn(question.options.length === 0 && "px-2")}>
            <OwnAnswer
              draft={draft}
              itemId={item.id}
              onAdvance={advance}
              question={question}
            />
          </div>
        ) : null}
      </div>
      {held ? (
        <span className="font-body-small text-muted-foreground">
          The answers go once the agent’s turn ends.
        </span>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {inTurn ? (
          <Button
            className="mr-auto -ml-2 text-muted-foreground"
            disabled={draft.busy}
            onClick={() => leave(declineQuestions(item, thread.id))}
            size="sm"
            variant="ghost"
          >
            {count > 1 ? "Skip all" : "Skip"}
          </Button>
        ) : null}
        {count > 1 ? (
          <span
            className="font-body-small text-faint-foreground tabular-nums"
            role="status"
          >
            {draft.step + 1} of {count}
          </span>
        ) : null}
        {draft.step > 0 ? (
          <Button
            onClick={() => step(draft.step - 1)}
            size="sm"
            variant="outline"
          >
            Previous
          </Button>
        ) : null}
        <Button disabled={!ready} onClick={advance} size="sm">
          {last ? "Send" : "Next"}
          <SendKeyHint />
        </Button>
      </div>
    </section>
  );
};

/**
 * An agent's questions, in the place they were asked from the asking on: the card that takes the
 * answers while they wait, then what came of them. The person may have gone on without answering:
 * then they are a line with Answer, which opens the card again.
 */
export const QuestionCard = ({
  item,
  last,
  thread,
}: {
  item: QuestionItem;
  /** It is in the thread's last turn: nothing was said since. */
  last: boolean;
  thread: Thread;
}) => {
  const [open, setOpen] = useState(false);
  const [first] = item.questions;
  if (!first) {
    return null;
  }
  if (!isOpenQuestion(item)) {
    return <QuestionRecord item={item} />;
  }
  if (last || open || answeredInTurn(item)) {
    return <OpenCard item={item} thread={thread} />;
  }
  return (
    <div className="flex min-h-7 items-center gap-2.5">
      <span className="min-w-0 flex-1 truncate font-body text-muted-foreground">
        {first.question}
      </span>
      <Button
        className="-mr-2"
        onClick={() => setOpen(true)}
        size="sm"
        variant="ghost"
      >
        Answer
      </Button>
    </div>
  );
};

const Line = ({ children, end }: { children: ReactNode; end: string }) => (
  <p className="flex min-w-0 gap-1.5 font-body text-muted-foreground">
    <span className="shrink-0">{end}</span>
    <span className="min-w-0 truncate text-faint-foreground">{children}</span>
  </p>
);

/**
 * Questions no longer waiting, where they were asked: each question with the answer given under
 * it. Those that got no answer at all are one line that says how they ended. Answers that may not
 * have reached the agent say so, and what to do.
 */
export const QuestionRecord = ({ item }: { item: QuestionItem }) => {
  const given = item.questions.map((question) => ({
    answer: answerText(question, item.answers?.[question.id]),
    question,
  }));
  if (given.every((g) => g.answer === undefined)) {
    return (
      <Line end={endOf(item)}>
        {item.questions.length === 1
          ? item.questions[0]?.question
          : `${item.questions.length} questions`}
      </Line>
    );
  }
  const lost = item.outcome === "undelivered";
  return (
    <div className="flex flex-col gap-3 rounded-lg border px-3 py-2.5 font-body">
      <dl className="flex flex-col gap-2.5">
        {given.map(({ answer, question }) => (
          <div className="flex flex-col gap-0.5" key={question.id}>
            <dt className="wrap-break-word select-text text-muted-foreground">
              {question.question}
            </dt>
            <dd
              className={cn(
                "wrap-break-word select-text",
                answer === undefined
                  ? "text-faint-foreground"
                  : "text-foreground"
              )}
            >
              {answer ?? "Skipped"}
            </dd>
          </div>
        ))}
      </dl>
      {lost ? (
        <p className="font-body-small text-warning">
          Delivery not confirmed.{" "}
          <span className="text-muted-foreground">
            The agent may not have these answers. Say them again in the chat.
          </span>
        </p>
      ) : null}
    </div>
  );
};
