/**
 * The cap on a test that starts a real process: on a loaded machine starting one takes seconds,
 * and the cap catches one that hangs (docs/TESTING.md rule 7).
 */
export const PROCESSES_TIMEOUT_MS = 30_000;
