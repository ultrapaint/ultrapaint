/**
 * Under a message of a chat (ADR 0019): what can be done with it, as icons, and when it was sent
 * or received. Shown with the pointer or the focus on the message, and always where `atRest` or
 * where there is no pointer to hover; its room is kept, so nothing moves when it shows.
 */
import { Check, Copy } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { IconButton } from "../components/icon-button.tsx";
import { fullMessageTime, messageTime } from "../lib/message-time.ts";
import { useMinuteClock } from "../lib/minute-clock.ts";
import { reportError } from "../state/project.ts";

/** Copies a message's text, and says it did for a moment. */
export const CopyMessage = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      className="text-muted-foreground"
      label="Copy message"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch (error) {
          reportError(error);
        }
      }}
      size="icon-sm"
      tooltip={copied ? "Copied" : "Copy"}
    >
      {copied ? <Check /> : <Copy />}
    </IconButton>
  );
};

/** When the message was sent or received: the hour, the whole date in its tooltip. */
export const MessageTime = ({ at }: { at: number }) => {
  const now = useMinuteClock();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <time
            className="shrink-0 px-1 font-body-small text-faint-foreground tabular-nums"
            dateTime={new Date(at).toISOString()}
          />
        }
      >
        {messageTime(at, now)}
      </TooltipTrigger>
      <TooltipContent>{fullMessageTime(at)}</TooltipContent>
    </Tooltip>
  );
};

/** The row itself: put it in a `group/message` box, whose hover and focus show it. */
export const MessageActions = ({
  atRest = false,
  children,
  className,
}: {
  atRest?: boolean;
  children: ReactNode;
  className?: string;
}) => (
  <div
    className={cn(
      "flex h-6 items-center gap-0.5",
      atRest
        ? null
        : "opacity-0 pointer-coarse:opacity-100 transition-opacity duration-100 focus-within:opacity-100 group-focus-within/message:opacity-100 group-hover/message:opacity-100",
      className
    )}
  >
    {children}
  </div>
);
