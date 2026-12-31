/**
 * How the editor shows an agent at work, wherever it does (ADR 0019): watercolour in the person's
 * own accent. `WorkPaint` covers what it lies in, an element on the canvas or the message box: drops
 * fall on it one after another while the agent works, spread and dry, and one floods it as something
 * is sent or lands. `WorkingMark` is a drop at an icon's size, filling. Nothing moves at rest, and under Calm
 * or reduced motion (`useAgentSweeps`) the paint lies still.
 *
 * A drop moves by scale and opacity alone, so a whole page of them is not painted again each frame
 * (ADR 0008).
 */
import { cn } from "@/lib/cn";
import { useAgentSweeps } from "../state/preferences.ts";

/** What is happening: the agent works, its change has landed, or a message goes to it. */
export type WorkMoment = "work" | "land" | "send";

/** Where the drops fall and when, each turned its own way, so that no two look the same. */
const DROPS = [
  { animationDelay: "0s", left: "24%", rotate: "10deg", top: "34%" },
  { animationDelay: "1.8s", left: "76%", rotate: "130deg", top: "62%" },
  { animationDelay: "3.6s", left: "42%", rotate: "250deg", top: "86%" },
  { animationDelay: "5.4s", left: "86%", rotate: "70deg", top: "14%" },
] as const;

/** Where the one that floods falls: in the middle, or on Send, at the message box's end. */
const FLOODS = {
  land: { left: "50%", top: "50%" },
  send: { left: "calc(100% - 1.5rem)", top: "calc(100% - 1.5rem)" },
} as const;

const Drops = ({ moment }: { moment: WorkMoment }) =>
  moment === "work" ? (
    DROPS.map((drop) => (
      <span
        className="work-drop work-drop-falls"
        key={drop.animationDelay}
        style={drop}
      />
    ))
  ) : (
    <span className="work-drop work-drop-floods" style={FLOODS[moment]} />
  );

export const WorkPaint = ({
  className,
  moment,
}: {
  className?: string;
  moment: WorkMoment;
}) => {
  const moves = useAgentSweeps();
  // Sending is only its drop: still, there is nothing to show.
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
            "absolute inset-0 bg-current opacity-15",
            moves && moment === "land" && "work-paint-dry"
          )}
        />
      )}
      {moves ? <Drops moment={moment} /> : null}
    </span>
  );
};

/** A drop, its point up, in its 16 px. */
const DROP = "M8 1.25C8 1.25 3 6.4 3 9.9a5 5 0 0 0 10 0C13 6.4 8 1.25 8 1.25Z";

const Drop = ({ className }: { className?: string }) => (
  <svg
    aria-hidden="true"
    className={cn("block size-full", className)}
    fill="currentColor"
    viewBox="0 0 16 16"
  >
    <path d={DROP} />
  </svg>
);

/**
 * An agent at work, as an icon: a drop that fills with paint from its foot and dries. A window rises
 * over the full one, which moves against it and so stays in place.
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
    <Drop className="opacity-35" />
    <span className="absolute inset-0 overflow-hidden motion-safe:animate-mark-level">
      <Drop className="motion-safe:animate-mark-fill" />
    </span>
    {label ? <span className="sr-only">{label}</span> : null}
  </span>
);
