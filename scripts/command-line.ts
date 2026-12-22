/**
 * What the two `ultrapaint` commands, a checkout's (`command.ts`) and the package's (`packed.ts`),
 * read in their arguments alike. It imports nothing: the package's command loads no code of its own.
 */

/** Subcommands that answer and end, with no server: their output is the answer. */
export const ANSWERS: ReadonlySet<string> = new Set([
  "inspect",
  "login",
  "new",
]);

/** Subcommands that talk to the project's server, and start it should none be running. */
export const ASKS_SERVER: ReadonlySet<string> = new Set(["check", "mcp"]);

/** Flags that answer and end, wherever they are given. */
export const INFORMATIONAL: ReadonlySet<string> = new Set([
  "--help",
  "-h",
  "--version",
  "-v",
]);

/** How `ultrapaint mcp` and `ultrapaint check` start that server: as this command does (ADR 0003). */
export const serveEnvironment = () => ({
  ULTRAPAINT_SERVE: JSON.stringify([
    process.execPath,
    ...process.execArgv,
    process.argv[1] ?? "",
  ]),
});
