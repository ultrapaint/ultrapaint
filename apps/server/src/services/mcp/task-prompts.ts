/**
 * The editor's tasks as MCP prompts: each slash command (contracts' `slashCommands`) is a prompt
 * of the same name whose message is the task `AgentTasks` writes, as a thread's command is
 * (`SlashCommands.expand`), worded for an agent with the tools, its pictures the messages after.
 * Its one argument is what follows the command, completed from what the project has: pages,
 * components and canvases. Claude Code offers an MCP server's prompts as slash commands of its own;
 * prompts cost no tool definition.
 */
import { SETUP_STEPS } from "@ultrapaint/contracts/design-system-setup";
import { componentTarget } from "@ultrapaint/contracts/implementation";
import { skillUri } from "@ultrapaint/contracts/skills";
import {
  parseCommand,
  SyncSource,
  slashCommands,
  VARIATIONS_COMMAND,
} from "@ultrapaint/contracts/tasks";
import { Effect, Layer, Schema } from "effect";
import { McpServer } from "effect/ai";
import { OpenProject } from "../../project.ts";
import { FIGMA_REFERENCE } from "../../skills/index.ts";
import { ComponentService } from "../components.ts";
import { FigmaImportService } from "../figma-import.ts";
import { PagesService } from "../pages.ts";
import { SlashCommands } from "../threads/commands.ts";

/** MCP's most values to one completion. */
const MOST = 100;

/**
 * Whether a command matches a Figma file's pieces to the design system's (`/import-figma`,
 * `/sync figma`), which the design skill's Figma reference decides. An editor thread's briefing
 * names it; an agent outside the editor is told it with the task.
 */
const matchesFigma = (command: string) => {
  const parsed = parseCommand(command);
  if (parsed?._tag !== "Request") {
    return false;
  }
  const { request } = parsed;
  return (
    request._tag === "ImportFigma" ||
    (request._tag === "Sync" && request.source === "figma")
  );
};

/** Where an agent outside the editor reads how each Figma match is decided. */
const FIGMA_RULES = `How each match is decided is the design skill's \`${skillUri(FIGMA_REFERENCE)}\`: read it before the first.`;

/** A canvas as a command writes it: `""` for the designs directory's own. */
const canvasWord = (id: string) => (id === "" ? '""' : id);

export const TaskPrompts = Layer.effectDiscard(
  Effect.gen(function* () {
    const commands = yield* SlashCommands;
    const project = yield* OpenProject;

    /** The words a command's argument may be, from what the open project has. */
    const wordsOf = (command: string): Effect.Effect<readonly string[]> => {
      switch (command) {
        case "implement":
          return project
            .use(
              Effect.gen(function* () {
                const { pages } = yield* (yield* PagesService).list;
                const files = yield* (yield* ComponentService).components;
                return [
                  ...pages.map((p) => p.route ?? p.file),
                  ...files.map((c) => componentTarget(c.name)),
                  "--adopt",
                ];
              })
            )
            .pipe(Effect.orElseSucceed(() => []));
        case "update-from-code":
          return project
            .use(
              Effect.gen(function* () {
                const list = yield* (yield* PagesService).list;
                const files = yield* (yield* ComponentService).components;
                return [
                  ...list.canvases.map((c) => canvasWord(c.id)),
                  ...list.pages.map((p) => p.id),
                  ...files.map((c) => componentTarget(c.name)),
                ];
              })
            )
            .pipe(
              // A completion that can't list the pages offers none; the prompt still takes any name.
              Effect.orElseSucceed(() => [])
            );
        case "redraw":
          return project
            .use(Effect.flatMap(PagesService, (pages) => pages.list))
            .pipe(
              Effect.map((list) => list.canvases.map((c) => canvasWord(c.id))),
              Effect.orElseSucceed(() => [])
            );
        case "import-figma":
          return project
            .use(
              Effect.flatMap(FigmaImportService, (figma) =>
                Effect.map(figma.list, (all) => all.map((i) => i.name))
              )
            )
            .pipe(Effect.orElseSucceed(() => []));
        case "design-system":
          return Effect.succeed(
            SETUP_STEPS.filter((s) => s.agent).map((s) => s.id)
          );
        case "sync":
          return Effect.succeed(SyncSource.literals);
        default:
          return Effect.succeed([]);
      }
    };

    // Variations are made in the editor's own chats: their working copies are a turn's (ADR 0021).
    const offered = slashCommands.filter((c) => c.name !== VARIATIONS_COMMAND);
    for (const { argument, description, name } of offered) {
      yield* McpServer.registerPrompt({
        completion: {
          argument: (input: string) =>
            Effect.map(wordsOf(name), (words) =>
              [...new Set(words)]
                .filter((word) =>
                  word.toLowerCase().startsWith(input.trim().toLowerCase())
                )
                .slice(0, MOST)
            ),
        },
        content: ({ argument: given }) => {
          const command = `/${name} ${given ?? ""}`.trim();
          return Effect.map(
            commands.expand(command, { tools: true }),
            (task) => {
              const text = task?.text ?? command;
              return [
                {
                  content: {
                    text: matchesFigma(command)
                      ? `${text}\n\n${FIGMA_RULES}`
                      : text,
                    type: "text" as const,
                  },
                  role: "user" as const,
                },
                ...(task?.pictures ?? []).map((data) => ({
                  content: {
                    data,
                    mimeType: "image/png",
                    type: "image" as const,
                  },
                  role: "user" as const,
                })),
              ];
            }
          );
        },
        description,
        name,
        parameters: {
          argument: Schema.optional(Schema.String).annotate({
            description: argument ?? "what to add to the task",
          }),
        },
      });
    }
  })
);
