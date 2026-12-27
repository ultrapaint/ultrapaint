/**
 * The permission an agent asks for to run a tool, answered on a card in the transcript, and two
 * controls the chat's cards and its composer share: the send key's hint, and Stop.
 */
import type { ThreadItem } from "@ultrapaint/contracts/threads";
import { Check, type LucideIcon, ShieldQuestion, Square } from "lucide-react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/cn";
import { IconButton } from "../components/icon-button.tsx";
import { chordLabel } from "../lib/keys.ts";
import { api } from "../state/connection.ts";
import { reportError } from "../state/project.ts";
import { useSendKey } from "../state/send-key.ts";

type PermissionItem = Extract<ThreadItem, { kind: "permission" }>;

/**
 * A card that waits on the user: neutral like every other card of the thread, its icon in the colour of "your turn" while it waits.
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
  <div className="flex flex-col gap-2 rounded-lg border px-3 py-2.5 font-body">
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
