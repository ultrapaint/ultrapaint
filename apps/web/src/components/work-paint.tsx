/**
 * How the editor shows an agent at work, wherever it does (ADR 0019): paint in the person's own
 * accent, laid by a brush. `WorkPaint` covers what it lies in, an element on the canvas or the
 * message box: a stroke crosses it while the agent works, wet at its front and drying behind, and
 * one more as something is sent or lands. `WorkingMark` is a stroke at an icon's size. Nothing moves
 * at rest, and under Calm or reduced motion (`useAgentSweeps`) the paint lies still.
 *
 * The bristles' streaks are a mask that never moves; the paint that passes behind it does, by
 * transforms alone, so a whole page of it is not painted again each frame (ADR 0008).
 */
import { cn } from "@/lib/cn";
import { useAgentSweeps } from "../state/preferences.ts";

/** What is happening: the agent works, its change has landed, or a message goes to it. */
export type WorkMoment = "work" | "land" | "send";

const STROKES: Record<WorkMoment, string> = {
  land: "work-stroke-land",
  send: "work-stroke-send",
  work: "work-stroke",
};

export const WorkPaint = ({
  className,
  moment,
}: {
  className?: string;
  moment: WorkMoment;
}) => {
  const moves = useAgentSweeps();
  // Sending is only its stroke: still, there is nothing to show.
  if (moment === "send" && !moves) {
    return null;
  }
  return (
    <span
      aria-hidden="true"
      className={cn("work-paint", className)}
      data-work-paint={moves ? moment : "still"}
    >
      {moment === "send" ? null : (
        <span
          className={cn(
            "absolute inset-0 bg-current opacity-20",
            moves && moment === "land" && "work-paint-dry"
          )}
        />
      )}
      {moves ? <span className={STROKES[moment]} /> : null}
    </span>
  );
};

/** One stroke of the brush, up and down across its 16 px. */
const SQUIGGLE = "M2 11.25 5.25 4.5l2 7L10.5 4.5l1.75 7L14 7.75";

const Squiggle = ({ className }: { className?: string }) => (
  <svg
    aria-hidden="true"
    className={cn("block size-full", className)}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={2.25}
    viewBox="0 0 16 16"
  >
    <path d={SQUIGGLE} />
  </svg>
);

/**
 * An agent at work, as an icon: a squiggle the brush paints from its start to its end and that dries
 * the same way. A window passes over the painted one, which moves against it and so stays in place.
 */
export const WorkingMark = ({
  className,
  label,
}: {
  className?: string;
  /** What it says to a screen reader, where no words stand beside it. */
  label?: string;
}) => (
  <span
    className={cn(
      "relative inline-block size-4 shrink-0 overflow-hidden text-working",
      className
    )}
    data-working-mark=""
  >
    <Squiggle className="opacity-35" />
    <span className="absolute inset-0 overflow-hidden motion-safe:animate-mark-window">
      <Squiggle className="motion-safe:animate-mark-paint" />
    </span>
    {label ? <span className="sr-only">{label}</span> : null}
  </span>
);
