/** How a process the editor started for an agent is stopped, and how it ended: apart from the
 * agent's connection, which brings ACP's SDK. */
import { Predicate } from "effect";

/**
 * How long a process asked to stop (SIGTERM, to its whole group) is given before it is killed:
 * an agent and the terminals it asks for alike.
 */
export const KILL_AFTER = "3 seconds";

/** `Process interrupted due to receipt of signal: 'SIGTERM'`, as the spawner says it. */
const SIGNAL_RE = /signal: '(\w+)'/;

/**
 * The signal a process the spawner says was interrupted was stopped by: an agent's, and a
 * terminal's command alike.
 */
export const signalOf = (error: { readonly cause?: unknown }): string => {
  const match: RegExpExecArray | null = Predicate.isError(error.cause)
    ? SIGNAL_RE.exec(error.cause.message)
    : null;
  return match?.[1] ?? "SIGKILL";
};
