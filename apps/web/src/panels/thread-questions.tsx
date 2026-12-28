/**
 * The permission an agent asks for to run a tool, answered on a card in the transcript, and two
 * controls the chat's cards and its composer share: the send key's hint, and Stop.
 */
import type { ThreadItem } from "@ultrapaint/contracts/threads";
import { Square } from "lucide-react";
import {
  type MouseEvent as ReactMouseEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/cn";
import { IconButton } from "../components/icon-button.tsx";
import { focusComposer } from "../lib/focus-composer.ts";
import { chordLabel } from "../lib/keys.ts";
import { api } from "../state/connection.ts";
import { reportError } from "../state/project.ts";
import { useSendKey } from "../state/send-key.ts";

type PermissionItem = Extract<ThreadItem, { kind: "permission" }>;

type PermissionOptionItem = PermissionItem["options"][number];

/**
 * The permission's answers, the one primary last: allowing once, or the agent's first way to
 * allow. Refusing is beside it, so in a narrow card the two share the last line and the longer
 * ways to allow take the lines above.
 */
const orderedOptions = (options: readonly PermissionOptionItem[]) => {
  const allows = options.filter((o) => o.kind.startsWith("allow"));
  const primary =
    allows.find((o) => o.kind === "allow_once") ?? allows[0] ?? undefined;
  const rejects = options.filter((o) => !o.kind.startsWith("allow"));
  const others = allows.filter((o) => o !== primary);
  return {
    ordered: [...others, ...rejects, ...(primary ? [primary] : [])],
    primary,
  };
};

const PermissionOption = ({
  disabled,
  onAnswer,
  option,
  primary,
}: {
  /** Another answer is on its way. */
  disabled: boolean;
  onAnswer: () => Promise<void>;
  option: PermissionOptionItem;
  primary: boolean;
}) => (
  // The name is the agent's, of any length: it wraps inside the card, and the button grows.
  <Button
    className="wrap-anywhere h-auto min-h-control max-w-full flex-auto whitespace-normal py-1"
    disabled={disabled}
    onClick={onAnswer}
    pendingAnnouncement="Sending your answer"
    variant={primary ? "default" : "outline"}
  >
    {option.name}
  </Button>
);

/**
 * What the tool would run, whole up to twelve lines. A longer one is cut there and says so: Show
 * all opens it in place, so nothing is allowed that could not be read.
 */
const PermissionInput = ({ input }: { input: string }) => {
  const pre = useRef<HTMLPreElement>(null);
  const [all, setAll] = useState(false);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = pre.current;
    if (!el || all) {
      return;
    }
    // The panel's width decides how many lines it takes.
    const measure = () => setCut(el.scrollHeight > el.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [all]);
  return (
    <div className="flex flex-col items-start gap-1">
      <pre
        className={cn(
          "wrap-anywhere w-full select-text whitespace-pre-wrap font-code text-muted-foreground",
          !all && "max-h-48 overflow-hidden",
          cut &&
            !all &&
            "[mask-image:linear-gradient(to_top,transparent,#000_2rem)]"
        )}
        ref={pre}
      >
        {input}
      </pre>
      {cut ? (
        <Button
          aria-expanded={all}
          className="-ml-1.5 px-1.5 text-muted-foreground"
          onClick={() => setAll((a) => !a)}
          size="sm"
          variant="ghost"
        >
          {all ? "Show less" : "Show all"}
        </Button>
      ) : null}
    </div>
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

/** An input's value as a line of the card: words as they are, anything else as JSON. */
const inputValue = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value);

/**
 * What the tool would do, as a person reads it: why, in the agent's own sentence, then the command
 * alone and every other input named on its own line. An input that cannot be read (it was cut)
 * stays as it came.
 */
export const permissionDetail = (
  detail: string,
  title: string
): { input: string; reason?: string } => {
  const at = detail.lastIndexOf("\n{") + 1;
  try {
    const read: unknown = JSON.parse(detail.slice(at));
    if (typeof read !== "object" || read === null || Array.isArray(read)) {
      return { input: detail };
    }
    const { command, description, ...rest } = read as Record<string, unknown>;
    const input = [
      detail.slice(0, at).trimEnd(),
      // The card's title is often the command itself.
      command === undefined || command === title ? "" : inputValue(command),
      ...Object.entries(rest).map(([k, v]) => `${k}: ${inputValue(v)}`),
    ]
      .filter(Boolean)
      .join("\n");
    return description === undefined || description === title
      ? { input }
      : { input, reason: inputValue(description) };
  } catch {
    return { input: detail };
  }
};

/** A permission that is settled: what was asked, then what came of it, with no card left. */
const PermissionRecord = ({ item }: { item: PermissionItem }) => (
  <p className="wrap-break-word font-body text-muted-foreground">
    {item.title} ·{" "}
    <span className="text-foreground">{decisionLabel(item)}</span>
    {item.settled?.how === "undelivered" ? (
      <span className="block font-body-small text-warning">
        Delivery not confirmed.
      </span>
    ) : null}
  </p>
);

/**
 * A permission the agent waits for, in the question's frame: what it wants to do, how, and its
 * answers. One press answers it.
 */
export const Permission = ({
  item,
  threadId,
}: {
  item: PermissionItem;
  threadId: string;
}) => {
  const titleId = useId();
  const card = useRef<HTMLElement>(null);
  /** The answer on its way, by its option. */
  const [sending, setSending] = useState<string | null>(null);
  if (item.decision) {
    return <PermissionRecord item={item} />;
  }
  const answer = async (optionId: string) => {
    setSending(optionId);
    try {
      await api().request("threads.permission", {
        optionId,
        requestId: item.requestId,
        threadId,
      });
      // The card is about to go, or has gone: the focus it held goes to the composer.
      const { activeElement } = document;
      if (
        activeElement === document.body ||
        card.current?.contains(activeElement)
      ) {
        focusComposer();
      }
    } catch (error) {
      setSending(null);
      reportError(error);
    }
  };
  const { ordered, primary } = orderedOptions(item.options);
  const { input, reason } = permissionDetail(item.detail ?? "", item.title);
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-lg border p-3 font-body"
      ref={card}
    >
      <div className="wrap-break-word flex flex-col gap-0.5">
        <p className="font-body-semibold text-foreground" id={titleId}>
          {item.title}
        </p>
        {reason ? <p className="text-muted-foreground">{reason}</p> : null}
      </div>
      {input ? <PermissionInput input={input} /> : null}
      <div className="flex flex-wrap gap-2">
        {ordered.map((o) => (
          <PermissionOption
            disabled={sending !== null && sending !== o.optionId}
            key={o.optionId}
            onAnswer={() => answer(o.optionId)}
            option={o}
            primary={o === primary}
          />
        ))}
      </div>
    </section>
  );
};

/** A click on it leaves the focus where it was, so typing goes on in the composer. */
const keepFocus = (e: ReactMouseEvent) => e.preventDefault();

/** The send key in force, beside what it sends. */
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
