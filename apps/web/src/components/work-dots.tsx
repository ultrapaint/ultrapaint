/**
 * How the editor shows an agent at work, wherever it does (ADR 0019): dots in the person's own
 * accent. `WorkDots` fills what it lies in, an element on the canvas or the message box; its dots
 * swell in a wave while the agent works, and one ring passes through them as something is sent or
 * lands. `WorkingMark` is the same dots at an icon's size. Nothing moves at rest, and under Calm or
 * reduced motion (`useAgentSweeps`) the field stands still.
 *
 * The dots are a mask that never moves; what passes behind it does, by transforms alone, so a
 * whole page of dots is not painted again each frame (ADR 0008).
 */
import { cn } from "@/lib/cn";
import { useAgentSweeps } from "../state/preferences.ts";

/** What is happening: the agent works, its change has landed, or a message goes to it. */
export type WorkMoment = "work" | "land" | "send";

export const WorkDots = ({
  className,
  moment,
}: {
  className?: string;
  moment: WorkMoment;
}) => {
  const moves = useAgentSweeps();
  // Sending is only its ring: still, there is nothing to show.
  if (moment === "send" && !moves) {
    return null;
  }
  return (
    <span
      aria-hidden="true"
      className={cn("work-dots", className)}
      data-work-dots={moves ? moment : "still"}
    >
      {moment === "send" ? null : (
        <span
          className={cn(
            "absolute inset-0 bg-current opacity-25",
            moves && moment === "land" && "work-dots-dry"
          )}
        />
      )}
      {moves && moment === "work" ? (
        <>
          <span className="work-dots-wave" />
          <span className="work-dots-swell" />
        </>
      ) : null}
      {moves && moment !== "work" ? <span className="work-dots-ring" /> : null}
    </span>
  );
};

/** The mark's dots, by column and row, in its 16 px. */
const MARK = [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => ({ col, row })));

/** An agent at work, as an icon: nine dots a wave crosses from corner to corner. */
export const WorkingMark = ({
  className,
  label,
}: {
  className?: string;
  /** What it says to a screen reader, where no words stand beside it. */
  label?: string;
}) => (
  <svg
    aria-hidden={label ? undefined : true}
    aria-label={label}
    className={cn("size-4 shrink-0 text-working", className)}
    data-working-mark=""
    fill="currentColor"
    role={label ? "img" : undefined}
    viewBox="0 0 16 16"
  >
    {MARK.map(({ col, row }) => (
      <circle
        className="origin-center opacity-40 [transform-box:fill-box] motion-safe:animate-mark-dot"
        cx={3 + col * 5}
        cy={3 + row * 5}
        key={`${col} ${row}`}
        r={1.75}
        style={{ animationDelay: `${(col + row) * 130 - 1400}ms` }}
      />
    ))}
  </svg>
);
