/**
 * How a chat shows its agent at work (ADR 0019): one line on the chat's own ground, with a mark
 * that turns, what the agent is doing now with a light passing through the words, and for how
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
import { cn } from "@/lib/cn";
import { ShimmerText } from "../components/shimmer-text.tsx";
import { formatDuration } from "../lib/thread-work.ts";

/** Where a selected layer's four handles sit, in the mark's 16 px. */
const HANDLES = [
  [1.5, 1.5],
  [11.5, 1.5],
  [1.5, 11.5],
  [11.5, 11.5],
] as const;

/**
 * A layer held by its four handles: the handles turn a quarter at a time around it, and it draws
 * in and out as they go. Only transforms move, and it stands still under reduced motion.
 */
const WorkingMark = ({ className }: { className?: string }) => (
  <svg
    aria-hidden="true"
    className={cn("size-4 shrink-0 text-muted-foreground", className)}
    fill="currentColor"
    viewBox="0 0 16 16"
  >
    <g className="origin-center motion-safe:animate-mark-turn">
      {HANDLES.map(([x, y]) => (
        <rect height={3} key={`${x} ${y}`} rx={0.75} width={3} x={x} y={y} />
      ))}
    </g>
    <rect
      className="origin-center motion-safe:animate-mark-breathe"
      height={5}
      rx={1.25}
      width={5}
      x={5.5}
      y={5.5}
    />
  </svg>
);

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
      <div className="flex h-7 min-w-0 items-center gap-2">
        {children ? (
          <CollapsibleTrigger className="group/work -ml-1 flex h-7 min-w-0 items-center gap-2 rounded-md px-1 text-left outline-none transition-colors duration-100 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring">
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
