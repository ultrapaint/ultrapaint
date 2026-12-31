/**
 * How a chat shows its agent at work (ADR 0019): one line on the chat's own ground, with a mark
 * of dots a wave crosses, what the agent is doing now with a light passing through the words, and for how
 * long. The line opens what it did so far. While a question waits for the person the mark gives
 * way to a question's, and nothing moves.
 */

import { ChevronRight, MessageCircleQuestionMark } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ShimmerText } from "../components/shimmer-text.tsx";
import { WorkingMark } from "../components/work-dots.tsx";
import { formatDuration } from "../lib/thread-work.ts";

const useElapsed = (since: number | undefined) => {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return since === undefined ? null : formatDuration(now - since);
};

/**
 * What the agent does and for how long, the light passing over both: its own component, so the
 * second's tick draws nothing else.
 */
const WorkingText = ({
  label,
  since,
  waiting,
}: {
  label: string;
  since: number | undefined;
  waiting: boolean;
}) => {
  const elapsed = useElapsed(since);
  const line = elapsed ? `${label} · ${elapsed}` : label;
  return (
    <ShimmerText
      className="min-w-0 truncate font-body tabular-nums"
      on={!waiting}
    >
      {line}
    </ShimmerText>
  );
};

/**
 * The bottom of a chat whose agent is at work. `children` is what it did so far, which the line
 * opens; `trail` stands at the line's right end, outside of what opens it.
 */
export const WorkingRow = ({
  children,
  label,
  since,
  trail,
  waiting = false,
}: {
  children?: ReactNode;
  /** What the agent is doing: "Editing a page", "Reviewing", "Waiting for your answer". */
  label: string;
  /** When the prompt that started the turn was sent, or the round began. */
  since: number | undefined;
  trail?: ReactNode;
  /** The agent waits for the person: nothing moves. */
  waiting?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const line = (
    <>
      {waiting ? (
        <MessageCircleQuestionMark
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
      ) : (
        <WorkingMark />
      )}
      <WorkingText label={label} since={since} waiting={waiting} />
    </>
  );
  return (
    <Collapsible
      className="motion-safe:fade-in motion-safe:animate-in"
      onOpenChange={setOpen}
      open={open}
    >
      {/* Said when it changes, without the seconds, and outside the button it would rename. */}
      <span className="sr-only" role="status">
        {label}
      </span>
      <div className="flex h-8 min-w-0 items-center gap-2">
        {children ? (
          <CollapsibleTrigger className="group/work -ml-2 flex h-8 min-w-0 items-center gap-2 rounded-lg px-2 text-left outline-none transition-colors duration-100 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring">
            {line}
            <ChevronRight className="size-3.5 shrink-0 text-faint-foreground transition-transform duration-150 group-data-open/work:rotate-90" />
          </CollapsibleTrigger>
        ) : (
          line
        )}
        {trail ? <span className="ml-auto shrink-0">{trail}</span> : null}
      </div>
      {children ? (
        <CollapsiblePanel className="pt-1 pl-6">{children}</CollapsiblePanel>
      ) : null}
    </Collapsible>
  );
};
