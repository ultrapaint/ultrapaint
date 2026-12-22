/**
 * `ultrapaint mcp` (ADR 0003): the editor's MCP server for an agent outside the editor, over
 * stdio. The command is the relay's program (`apps/relay`), which this process becomes; the
 * server's entry does so before it loads anything (`entry.ts`), and what is left for here is the
 * command's `--help`, a server run from its sources, a skill of the person's own to answer about,
 * and a system the build has no relay for.
 */
import { Config, Console, Effect } from "effect";
import { Command, Flag } from "effect/cli";
import { relayFacts } from "./relay-facts.ts";
import { becomeRelay } from "./relay-program.ts";
import { DesignSkill } from "./services/design-skill.ts";
import { userDirFlag } from "./storage-resolve.ts";

/**
 * How to start the project's server when none runs, as a JSON array of the program and its
 * arguments. The `ultrapaint` command says it, as it runs the server itself, in the environment;
 * it is absent when the server's entry was run directly.
 */
export const serveFlag = Flag.String("serve").pipe(
  Flag.withDescription(
    "How to start the project's server when none runs, as a JSON array of the program and its arguments; the ultrapaint command gives it"
  ),
  Flag.withFallbackConfig(Config.String("ULTRAPAINT_SERVE")),
  Flag.optional
);

export const mcpCommand = Command.make(
  "mcp",
  { serve: serveFlag, userDir: userDirFlag },
  Effect.fnUntraced(function* () {
    const skill = yield* DesignSkill;
    // The flags as they were given: the relay reads them, and the environment, itself.
    const args = process.argv.slice(process.argv.indexOf("mcp") + 1);
    const { missing } = yield* Effect.sync(() =>
      // As the skill reads now, which may be one of the person's own.
      becomeRelay(args, JSON.stringify(relayFacts(skill)))
    );
    yield* Console.error(`[ultrapaint] ${missing}`);
    yield* Effect.sync(() => {
      process.exitCode = 1;
    });
  })
).pipe(
  Command.withDescription(
    "The editor's MCP server over stdio, for an agent outside the editor: register it once, and it serves the project of the folder the agent works in (ADR 0003)"
  )
);
