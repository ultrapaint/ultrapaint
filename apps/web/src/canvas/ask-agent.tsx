/**
 * The agent's button on the selection (ADR 0024): on its top-left edge, shown while the pointer is
 * over what is selected, an icon until the pointer is on it. Pressed, it opens a popover to ask
 * for a change, which starts a chat of its own with the selection attached; the person typed and
 * sent the prompt, so it runs (ADR 0002). Under its field, the Variations control asks for 2, 3
 * or 4 takes on one element instead of One change, the field then saying what should vary
 * (ADR 0021). For one element a chat was started on, the popover opens that chat; adding the
 * selection to the open chat is the chat button's beside it (ADR 0019).
 */
import {
  ArrowUp,
  ChevronDown,
  MessageSquareText,
  Sparkles,
} from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import {
  composerBox,
  composerText,
  trayTrigger,
} from "../components/composer-style.ts";
import {
  askForVariations,
  askTaken,
  chooseTakes,
  freshAsk,
  ONE_CHANGE,
  useAsk,
} from "../lib/ask-variations.ts";
import { chatLinkOf } from "../lib/chat-link.ts";
import { reopenActions } from "../state/actions.ts";
import { useAgents } from "../state/agents.ts";
import {
  addChip,
  attachmentsOf,
  type Chip,
  chipOfSelection,
  fileOfFrame,
  useAttachments,
} from "../state/attachments.ts";
import { api } from "../state/connection.ts";
import { setDraft } from "../state/drafts.ts";
import type { Selection } from "../state/editor.ts";
import { showLeftPanel } from "../state/panels.ts";
import { reportError } from "../state/project.ts";
import { isComposing } from "../state/send-key.ts";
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
    const id = chat;
    // Ahead of what the composer held: the person sends the prompt they meant, then the rest.
    setDraft(id, (current) =>
      current === "" ? text.trim() : `${text.trim()}\n\n${current}`
    );
    for (const chip of chips) {
      addChip(id, chip);
    }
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
    className="flex h-7 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left font-body-medium outline-none transition-colors duration-100 hover:bg-accent focus-visible:bg-accent [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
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

const TAKES = [ONE_CHANGE, 2, 3, 4] as const;

const takesLabel = (takes: number) =>
  takes === ONE_CHANGE ? "One change" : String(takes);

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
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          aria-label={`Variations: ${takesLabel(takes)}`}
          className={trayTrigger}
          variant="ghost"
        />
      }
    >
      Variations
      <span className="truncate text-foreground">{takesLabel(takes)}</span>
      <ChevronDown
        className="size-3.5 shrink-0 opacity-70"
        data-icon="inline-end"
      />
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="start"
      className="w-auto min-w-32"
      finalFocus={field}
    >
      <DropdownMenuRadioGroup
        onValueChange={(value: string) => onChange(Number(value))}
        value={String(takes)}
      >
        {TAKES.map((n) => (
          <DropdownMenuRadioItem closeOnClick key={n} value={String(n)}>
            {takesLabel(n)}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
);

/**
 * The prompt: Enter sends, Shift+Enter breaks the line, Escape closes. With Variations set, Enter
 * asks for that many takes, the field saying what should vary or, empty, leaving it to the agent.
 */
const AskField = ({
  close,
  subject,
  targets,
}: {
  close: () => void;
  /** What the change is to, as the placeholder says it: an element's name, "3 elements". */
  subject: string;
  targets: readonly Selection[];
}) => {
  const [text, setText] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // Opened by Make variations… or Make more…, at their count; else at the one chosen last.
  const [takes, setTakes] = useState(
    () => freshAsk()?.takes ?? useAsk.getState().takes
  );
  // The ask is taken once its popover has its count: a chrome drawn later opens nothing.
  useEffect(() => askTaken(), []);
  const [only] = targets;
  const varying = targets.length === 1 && takes > ONE_CHANGE;
  const canSend = varying || text.trim() !== "";
  const send = () => {
    if (!canSend) {
      return;
    }
    if (varying && only) {
      askForVariations(targetOf(only), takes, text, subject);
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
  const sendLabel = varying
    ? `Make ${takes} variations in a new chat`
    : "Send in a new chat";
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
      <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
        {targets.length === 1 ? (
          <VariationsControl
            field={fieldRef}
            onChange={(n) => {
              setTakes(n);
              chooseTakes(n);
            }}
            takes={takes}
          />
        ) : (
          <span />
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                aria-label={sendLabel}
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-ring/25",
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
  onOpenChange,
  open,
  subject,
  targets,
}: {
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
                    "flex size-6 items-center justify-center rounded-md text-selection outline-none transition-colors duration-100 hover:bg-selection hover:text-white focus-visible:ring-2 focus-visible:ring-ring",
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
        <AskField close={close} subject={subject} targets={targets} />
        <ChatRows close={close} targets={targets} />
      </PopoverContent>
    </Popover>
  );
};
