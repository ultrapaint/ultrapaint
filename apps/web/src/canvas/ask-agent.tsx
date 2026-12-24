/**
 * The agent's button on the selection (ADR 0024): on its top-left edge, shown while the pointer is
 * over what is selected, an icon until the pointer is on it. Pressed, it opens a popover to ask
 * for a change, which starts a chat of its own with the selection attached; the person typed and
 * sent the prompt, so it runs (ADR 0002). Under its field, the Variations control asks for 2, 3
 * or 4 takes on one element instead of One change, the field then saying what should vary, and
 * Start from (with Keep at Fresh) where they start, for a page, a container or an instance
 * (ADR 0021). For one element a chat was started on, the popover opens that chat; adding the
 * selection to the open chat is the chat button's beside it (ADR 0019).
 */
import { ArrowUp, MessageSquareText, Sparkles } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { ringOffClass } from "@/components/ui/looks";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { composerBox, composerText } from "../components/composer-style.ts";
import { StartFromControls } from "../components/start-from-controls.tsx";
import { OptionSelect } from "../components/ui/select.tsx";
import {
  askForVariations,
  askTaken,
  chooseStart,
  chooseTakes,
  freshAsk,
  ONE_CHANGE,
  type StartFrom,
  THIS_DESIGN,
  useAsk,
} from "../lib/ask-variations.ts";
import { chatLinkOf } from "../lib/chat-link.ts";
import { reopenActions } from "../state/actions.ts";
import { useAgents } from "../state/agents.ts";
import {
  attachmentsOf,
  type Chip,
  chipOfSelection,
  fileOfFrame,
  useAttachments,
} from "../state/attachments.ts";
import { api } from "../state/connection.ts";
import type { Selection } from "../state/editor.ts";
import { showLeftPanel } from "../state/panels.ts";
import { reportError } from "../state/project.ts";
import { giveBack } from "../state/queued-edit.ts";
import { isComposing } from "../state/send-key.ts";
import { useUnsent } from "../state/unsent-forms.ts";
import { targetOf } from "../state/variations.ts";

/**
 * Sends `text` in a new chat with the selection attached, and opens the chat. The chat is named
 * from its first prompt, as one started in the Agents panel is.
 */
export const askInNewChat = (targets: readonly Selection[], text: string) =>
  askWithChips(
    targets.flatMap((t) => chipOfSelection(t) ?? []),
    text
  );

/**
 * Sends `text` with `chips` attached in the chat `threadId`, or a new one, and opens the chat. A
 * chat at work takes it when its turn is over. A prompt that fails is given back, never lost: in
 * the chat's composer with its chips when there is a chat, else in the Actions bar, opened again
 * holding it, for the person to send once the editor reaches the server.
 */
export const askWithChips = async (
  chips: readonly Chip[],
  text: string,
  threadId?: string
) => {
  let chat = threadId;
  try {
    const thread = threadId ?? (await api().request("threads.create", {}));
    chat = typeof thread === "string" ? thread : thread.id;
    await showLeftPanel({ chat: thread });
    await api().request("threads.prompt", {
      attachments: attachmentsOf(chips),
      text: text.trim(),
      threadId: chat,
    });
  } catch (error) {
    reportError(error);
    if (chat === undefined) {
      reopenActions(text.trim());
      return;
    }
    giveBack(chat, text.trim(), chips);
  }
};

/** A row of the popover under the prompt: an action on a chat. */
const ChatRow = ({
  children,
  icon,
  onClick,
}: {
  children: ReactNode;
  icon: ReactNode;
  onClick: () => void;
}) => (
  <button
    className="flex h-row w-full min-w-0 items-center gap-2 rounded-md px-2 text-left font-body-medium outline-none transition-colors duration-100 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
    onClick={onClick}
    type="button"
  >
    {icon}
    <span className="min-w-0 truncate">{children}</span>
  </button>
);

/**
 * What the popover offers on a chat: for one element a chat was started on, other than the one
 * open, that chat (ADR 0019).
 */
const ChatRows = ({
  close,
  targets,
}: {
  close: () => void;
  targets: readonly Selection[];
}) => {
  const threads = useAgents((s) => s.threads);
  const current = useAgents((s) => s.current);
  const byThread = useAttachments((s) => s.byThread);
  const [only] = targets;
  const link =
    only && targets.length === 1
      ? chatLinkOf(threads, byThread, current, only, fileOfFrame(only.frame))
      : null;
  const started = link !== null && !link.attached ? link.thread : null;
  if (!started || started.id === current) {
    return null;
  }
  return (
    <div className="-mx-1 flex flex-col gap-0.5">
      <ChatRow
        icon={<MessageSquareText />}
        onClick={() => {
          showLeftPanel({ chat: started.id });
          close();
        }}
      >
        Open “{started.title}”
      </ChatRow>
    </div>
  );
};

const TAKES = [ONE_CHANGE, 2, 3, 4].map((n) => ({
  label: n === ONE_CHANGE ? "One change" : String(n),
  value: String(n),
}));

/** Under the field: One change, or how many variations to make (ADR 0021). */
const VariationsControl = ({
  field,
  onChange,
  takes,
}: {
  /** The field the menu gives the focus back to, to say what should vary. */
  field: RefObject<HTMLTextAreaElement | null>;
  onChange: (takes: number) => void;
  takes: number;
}) => (
  <OptionSelect
    finalFocus={() => field.current}
    look="tray"
    name="Variations"
    onChange={(n) => onChange(Number(n))}
    options={TAKES}
    value={String(takes)}
  />
);

/** The send button's words: a change, or how many takes from where, in which chat. */
const sendLabelOf = (
  varying: boolean,
  takes: number,
  { distance }: StartFrom,
  inRoundChat: boolean
) => {
  if (!varying) {
    return "Send in a new chat";
  }
  const kind = distance === "this" ? "" : `${distance} `;
  const takesWord = takes === ONE_CHANGE ? "variation" : "variations";
  const where = inRoundChat ? "in the round's chat" : "in a new chat";
  return `Make ${takes} ${kind}${takesWord} ${where}`;
};

/**
 * The prompt: Enter sends, Shift+Enter breaks the line, Escape closes. With Variations set, or
 * Start from past this design, Enter asks for that many takes, the field saying what should vary
 * or, empty, leaving it to the agent. A Make more on a Fresh round asks in that round's chat while
 * it is still Fresh.
 */
const AskField = ({
  close,
  further,
  subject,
  targets,
}: {
  close: () => void;
  /** Whether a round on the selection can start further than this design: one page, container or instance. */
  further: boolean;
  /** What the change is to, as the placeholder says it: an element's name, "3 elements". */
  subject: string;
  targets: readonly Selection[];
}) => {
  const [text, setText] = useState("");
  useUnsent(text.trim() !== "");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // Opened by Make variations… or Make more…, at their count and start; else as left last.
  const [ask] = useState(() => freshAsk());
  const [takes, setTakes] = useState(
    () => ask?.takes ?? useAsk.getState().takes
  );
  const [chosen, setStart] = useState(
    () => ask?.start ?? useAsk.getState().start
  );
  // The ask is taken once its popover has its count: a chrome drawn later opens nothing.
  useEffect(() => askTaken(), []);
  const [only] = targets;
  const start = further ? chosen : THIS_DESIGN;
  const varying =
    targets.length === 1 &&
    (takes > ONE_CHANGE || start.distance !== THIS_DESIGN.distance);
  const roundChat = start.distance === "fresh" ? ask?.thread : undefined;
  const canSend = varying || text.trim() !== "";
  const send = () => {
    if (!canSend) {
      return;
    }
    if (varying && only) {
      askForVariations(targetOf(only), takes, text, subject, start, roundChat);
    } else {
      askInNewChat(targets, text);
    }
    close();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !isComposing(e)) {
      e.preventDefault();
      send();
    }
  };
  const label = varying
    ? `What should vary in ${subject}, or leave it to the agent`
    : `Ask for a change to ${subject}`;
  const sendLabel = sendLabelOf(varying, takes, start, roundChat !== undefined);
  return (
    <div className={composerBox}>
      <textarea
        aria-label={label}
        autoFocus
        className={cn(composerText, "min-h-10")}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={label}
        ref={fieldRef}
        rows={1}
        value={text}
      />
      <div className="flex items-end justify-between gap-2 px-1.5 pb-1.5">
        {targets.length === 1 ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-0.5 gap-y-0.5">
            <VariationsControl
              field={fieldRef}
              onChange={(n) => {
                setTakes(n);
                chooseTakes(n);
              }}
              takes={takes}
            />
            {further ? (
              <StartFromControls
                field={fieldRef}
                onChange={(next) => {
                  setStart(next);
                  chooseStart(next);
                }}
                start={chosen}
              />
            ) : null}
          </div>
        ) : (
          <span />
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                aria-label={sendLabel}
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full transition-colors duration-100",
                  ringOffClass,
                  canSend
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "bg-foreground/10 text-muted-foreground"
                )}
                onClick={send}
                type="button"
              />
            }
          >
            <ArrowUp className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>{sendLabel}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
};

/**
 * The button and its popover. `open` is the parent's, which keeps the button shown while the
 * popover is up.
 */
export const AskAgent = ({
  further = false,
  onOpenChange,
  open,
  subject,
  targets,
}: {
  /** Whether a round on the selection can start further than this design (`startsFurther`). */
  further?: boolean;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  subject: string;
  targets: readonly Selection[];
}) => {
  const close = () => onOpenChange(false);
  return (
    <Popover onOpenChange={onOpenChange} open={open}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <button
                  aria-label="Ask an agent"
                  className={cn(
                    ringOffClass,
                    "flex size-6 items-center justify-center rounded-md text-selection transition-colors duration-100 hover:bg-selection hover:text-white",
                    open && "bg-selection text-white"
                  )}
                  // A press here is not a press on the canvas or the frame under it.
                  onPointerDown={(e) => e.stopPropagation()}
                  type="button"
                />
              }
            />
          }
        >
          <Sparkles className="size-4" strokeWidth={1.75} />
        </TooltipTrigger>
        <TooltipContent>Ask an agent</TooltipContent>
      </Tooltip>
      <PopoverContent
        align="start"
        className="w-80 gap-1.5 p-1.5"
        // The canvas must not take the popover's presses, nor its wheel.
        data-canvas-scroll
        onPointerDown={(e) => e.stopPropagation()}
        // Away from the selection, which the button sits left of: the element stays in view.
        side="left"
      >
        <AskField
          close={close}
          further={further}
          subject={subject}
          targets={targets}
        />
        <ChatRows close={close} targets={targets} />
      </PopoverContent>
    </Popover>
  );
};
