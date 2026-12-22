/**
 * The tasks agents are given: a typed request (contracts' `TaskRequest`) in, the task's text and
 * the purpose of the thread that runs it out (ADR 0017), or a `TaskFailure` that says why the
 * request cannot be one. A slash command is one way in (`commands.ts`, which reads what the user
 * typed); the handoff tool asks for a design's task directly, and the setup's steps name theirs
 * (`setup-steps.ts`). The texts are written in `page-tasks.ts`, `setup-tasks.ts` and
 * `sync-tasks.ts` and `folder-setup.ts`, with what an agent does with and without the editor's
 * tools in `agent-ways.ts`, and `/init`'s here.
 */

import {
  codeStylesheetsOf,
  componentDirsOf,
} from "@ultrapaint/contracts/sources";
import {
  commandNameOf,
  type TaskRequest,
  taskPurpose,
} from "@ultrapaint/contracts/tasks";
import type { ThreadPurpose } from "@ultrapaint/contracts/threads";
import { DETAILED_ROLES } from "@ultrapaint/contracts/token-presets";
import { SYSTEM_ROLES } from "@ultrapaint/system-components/default-look";
import { Context, Effect, Layer } from "effect";
import { ServerConfig } from "../../config.ts";
import { OpenProject } from "../../project.ts";
import { DesignSystemService } from "../design-system.ts";
import { ProjectPaths } from "../project-paths.ts";
import { type AgentWays, agentWays } from "./agent-ways.ts";
import { makeFolderSetup } from "./folder-setup.ts";
import { makePageTasks } from "./page-tasks.ts";
import { makeSetupTasks } from "./setup-tasks.ts";
import { makeSyncTasks } from "./sync-tasks.ts";
import {
  DESIGN_MD_GUIDE,
  flowSteps,
  needsTools,
  patternsSteps,
  TaskFailure,
  usageSteps,
  userAdds,
} from "./task-text.ts";
import { makeVariationTasks } from "./variation-tasks.ts";

/** A role as a step lists it: its name, and what it is for where the default look says. */
const roleOf = ({ description, name }: (typeof SYSTEM_ROLES)[number]) =>
  description
    ? `${name} (${description.charAt(0).toLowerCase()}${description.slice(1)})`
    : name;

const COLOR_ROLES = SYSTEM_ROLES.filter((r) => r.name.startsWith("color-"));
const RADIUS_ROLES = SYSTEM_ROLES.filter((r) => r.name.startsWith("radius-"));

/**
 * What the roles the system components draw with are to be given (UP-226): each the product's
 * token that plays it, or the designer's answer. A detailed system's colour roles are its
 * detailed tokens already (ADR 0007), so only those are checked.
 */
const rolesStep = (ways: AgentWays, detailed: boolean, before: boolean) => {
  const colors = detailed
    ? `Its colours are named by property and meaning (the detailed preset), and
   each colour role is one of its detailed tokens already: ${[...new Set(Object.values(DETAILED_ROLES))].join(", ")}.
   Check that each is a token of the design system, and give one it lacks as below. The radii:
   ${RADIUS_ROLES.map(roleOf).join(", ")}.`
    : `The colours: ${COLOR_ROLES.map(roleOf).join(", ")}.
   The radii: ${RADIUS_ROLES.map(roleOf).join(", ")}.`;
  return `The system components (Button, Input, Select, Badge and the others the designs place) draw
   with roles: give each the product's token that plays it, so they draw in the product's look.
   ${colors}
   - A role the theme declares under its own name (--color-primary, --radius-md) is mapped already:
     there is nothing to do for it.
   - One that a token of the product plays under another name is added to the design system as a
     token whose value is a var() of it (color-primary: var(--color-brand-ink)), never the value
     copied, so a change of that token follows into the components in every theme. Say in its
     description what it is for and which of the product's tokens it stands for.
   - Those the code leaves open, put to the user ${ways.askUser}, ${ways.tools ? "in one call" : "all at once"}, one question per role,
     your pick its first option and the product's other candidate tokens after it. A role they
     decline keeps the default look's value.
   Write no stylesheet: a role reaches the code when the user exports it through Sync.${
     before
       ? `
   Keep a role set before: ask only about one the code changed or did not have.`
       : ""
   }`;
};

/** What setting the system components' looks to the product's own components is (UP-226). */
const looksStep = (ways: AgentWays, designsDir: string, before: boolean) =>
  `Set the system components' looks to the product's, on the roles above.
   Read its own Button, Input, Select and Badge in the code (their classes, variants and sizes),
   and any other component of it that one of the system components stands for, and set each one's
   look to match: height, radius, fill, border, font size and weight, per size and variant where
   the code has them, ${ways.setLooks(designsDir)}.
   A variant member or axis the product's component declares (its cva variants) that the system
   component lacks, or a member it offers that the product's does not have: ask the user
   ${ways.askUser}, one question per component, whether to make it the product's own, then add it
   or take it out ${ways.changeMembers}, before you set its look. A member is the component's
   appearance alone: one with props, slots or behaviour of its own is an app component built on it.${
     before
       ? `
   Keep a look set before: change it only where the product's code changed.`
       : ""
   }
   Say in your summary which roles and looks you set, and which you left at the default and why.`;

/** A task: what the agent is told, and what the thread that runs it is for. */
export interface AgentTask {
  /** PNGs the agent is given after the text, which says what each shows; most tasks have none. */
  readonly pictures?: readonly Uint8Array[];
  readonly purpose: ThreadPurpose;
  readonly text: string;
}

/**
 * Who a task is written for: an agent that has the editor's tools, or not (the server's MCP
 * setting when it is not said), and the chat it runs in, which a round of variations belongs to.
 * `withheld` are the pages that chat is not given (ADR 0021): an Implement task leaves out a state
 * among them.
 */
export interface TaskOptions {
  readonly thread?: string | undefined;
  readonly tools?: boolean | undefined;
  readonly withheld?: ReadonlySet<string> | undefined;
}

export class AgentTasks extends Context.Service<
  AgentTasks,
  {
    /**
     * The task a request stands for, with what the project knows filled in, for an agent that has
     * the editor's tools (`tools`), or not; the server's MCP setting when it is not said.
     */
    readonly task: (
      request: TaskRequest,
      options?: TaskOptions
    ) => Effect.Effect<AgentTask, TaskFailure>;
  }
>()("ultrapaint/server/AgentTasks") {
  static readonly layer = Layer.effect(
    AgentTasks,
    Effect.gen(function* () {
      const project = yield* OpenProject;
      const { mcp } = yield* ServerConfig;

      /** The texts, worded for an agent with the editor's tools or without them. */
      const writtenFor = Effect.fnUntraced(function* (ways: AgentWays) {
        /**
         * What `/init` asks for, which Define asks for too when it adopts the theme, with what
         * `alsoInDesignMd` adds to DESIGN.md.
         */
        const importSteps = (alsoInDesignMd = "") =>
          project.use(
            Effect.gen(function* () {
              const paths = yield* ProjectPaths;
              const { designSystem, document } =
                yield* (yield* DesignSystemService).get;
              const { settings } = paths;
              const libraries =
                componentDirsOf(settings).join(", ") || "the component library";
              const before = `${
                designSystem
                  ? `
   A design system was imported before: ${ways.readDesignSystem(settings.designsDir)}. Update
   it rather than start over, and ask only about what changed.`
                  : ""
              }${
                document && !designSystem
                  ? `
   The repository has a DESIGN.md (${document.path}): it says what the product is meant to
   look like. Start from it, keep what it says, and keep its sections; its tokens are compared
   with the design system's in Sync afterwards.`
                  : ""
              }`;
              return `1. ${ways.readTheme(codeStylesheetsOf(settings).join(", ") || "none configured yet", before)}
2. Look at what the scan cannot see, in the repository: the design system's packages (${libraries}),
   their READMEs, AGENTS.md and docs, its Storybook stories and style guides, and how the
   application's own screens use the tokens.
3. Ask the user, here in the thread, what you cannot find out yourself, a few questions at a
   time, and wait for the answers: what the application is and who uses it, which colours are
   the brand and which are semantic, which text styles the product uses, what to always or never
   do, and what it believes where two good choices pull apart (Undo over asking first, dense over
   airy): propose its beliefs from what you read, each with your recommendation, for the user to
   keep, change or drop. Skip what you already know.
4. ${rolesStep(ways, designSystem?.tokenPreset === "detailed", designSystem !== null)}
5. ${ways.saveDesignSystem(settings.designsDir)}
   - colors: groups of tokens, the semantic colours first ("Semantic"), then one group per
     palette. Keep only what the product uses; say in \`description\` what a colour is for.
   - typography.styles: the named text styles the product uses, each one a size, a weight and
     a line height (and a font and tracking when it sets them) that a text is set in as one
     thing, in three groups: \`group\` heading (Heading xxl… Heading xs, with role heading and
     a level), body (Body lg, Body, Body sm, role paragraph) and other (Caption, Label, Code).
     Use tokens such as "$text-4xl", "$font-weight-bold" and "$leading-tight". The scan starts
     you off with a scale built from the theme: keep what the product uses, rename and fix the
     rest, drop what it does not have. Where the code steps a style at a breakpoint (text-2xl
     sm:text-3xl on its headings), the style holds the step in \`at\`, its size and line
     height from that breakpoint up, in the same tokens as its own:
     "at": { "sm": { "size": "$text-3xl", "lineHeight": "$leading-tight" } }. A text in the
     style then needs no size of its own.
   - elevation: the levels, lowest first (Sunken, Default, Raised, Overlay), each a \`surface\`
     colour token, the \`shadow\` that goes with it, and the z-index \`layer\` of those that
     overlap. The scan starts you off from the semantic surfaces; fix it from how the product's
     cards, menus and dialogs are styled.
   - borderWidths, blurs, layout (breakpoints, containers) and motion (easings, durations,
     animations): the scan reads them from the theme; keep what the product uses and say in
     \`description\` what each is for. A project that hard-codes durations or border widths in
     its components has them read from there.
   - icons: the package the product's icons come from, the sizes it uses, and in
     \`description\` how they are used (stroke width, with or without labels).
   - DESIGN.md: ${DESIGN_MD_GUIDE}${alsoInDesignMd}
6. ${looksStep(ways, settings.designsDir, designSystem !== null)}`;
            })
          );

        /** How the patterns are written, in this agent's ways (ADR 0014). */
        const patternsOf = () =>
          project.use(
            Effect.map(ProjectPaths, ({ settings }) =>
              patternsSteps({
                askUser: ways.askUser,
                read: ways.readPattern(settings.designsDir),
                save: ways.savePattern(settings.designsDir),
              })
            )
          );

        /** How the components' usage is written, in this agent's ways (ADR 0015). */
        const usageOf = usageSteps({
          askUser: ways.askUser,
          save: ways.saveUsage,
        });

        /** `/init`: the repository's design system imported, in the steps above. */
        const init = (extra: string | undefined) =>
          Effect.map(
            Effect.all([importSteps(), patternsOf()]),
            ([steps, patternSteps]) => `<ultrapaint-task command="init">
Import this repository's design system into Ultrapaint, so that designs are drawn with its
tokens and every agent knows its conventions. Only Tailwind v4 is supported.

${steps}
7. Write the product's patterns: how it handles a situation it meets on more than one screen.
${patternSteps}
8. Write how the product uses its components: when to reach for each, and when not.
${usageOf}
9. End with a short summary: what you wrote, and what you were unsure of.
${userAdds(extra)}</ultrapaint-task>`
          );

        /** `/usage`: how the product uses its components written, or the one named (ADR 0015). */
        const usage = (extra: string | undefined) =>
          Effect.succeed(`<ultrapaint-task command="usage">
Write how this product uses its components, so every screen designed from now on picks the same
one for the same job.${extra ? " Where the user names a component, write that one alone." : ""}

${usageOf}
e. End with a short summary: the components whose usage you saved, and what you were unsure of.
${userAdds(extra)}</ultrapaint-task>`);

        /** `/flow`: pages walked in order as one journey, what breaks it fixed (ADR 0022). */
        const flow = (extra: string | undefined) =>
          project.use(
            Effect.map(
              ProjectPaths,
              ({ settings }) => `<ultrapaint-task command="flow">
Walk these pages in order, as the person using the product would go through them, and fix what
breaks the journey between them: each page can pass its own review and the flow still fail.

${flowSteps({
  askUser: ways.askUser,
  drawState: ways.drawState,
  readPattern: ways.readPattern(settings.designsDir),
})}
e. End with a short summary: the journey, a line a step; what you changed and where; and what you
   left for the user to decide.
${userAdds(extra)}</ultrapaint-task>`
            )
          );

        /** `/patterns`: the product's patterns written, or the one the user names (ADR 0014). */
        const patterns = (extra: string | undefined) =>
          Effect.map(
            patternsOf(),
            (steps) => `<ultrapaint-task command="patterns">
Write this product's patterns: how it handles a situation it meets on more than one screen, so
every screen designed from now on handles it the same way.${extra ? " Where the user names one situation, write that one alone." : ""}

${steps}
f. End with a short summary: the patterns you saved, and what you were unsure of.
${userAdds(extra)}</ultrapaint-task>`
          );

        const folderSetup = yield* makeFolderSetup;
        const pageTasks = yield* makePageTasks({ ways });
        const { setupStep } = yield* makeSetupTasks({ importSteps, ways });
        const { sync } = yield* makeSyncTasks({ ways });
        const { variations } = yield* makeVariationTasks({ ways });

        return Effect.fnUntraced(function* (
          request: TaskRequest,
          { thread, withheld }: TaskOptions
        ) {
          switch (request._tag) {
            case "Setup":
              return ways.tools === null
                ? yield* needsTools("setup", "Saving the setup")
                : yield* folderSetup(request.extra);
            case "Init":
              return yield* init(request.extra);
            case "Patterns":
              return yield* patterns(request.extra);
            case "Usage":
              return yield* usage(request.extra);
            case "Flow":
              return yield* flow(request.extra);
            case "Implement":
              return yield* pageTasks.implement(request, withheld);
            case "Adopt":
              return yield* pageTasks.adopt(request.targets);
            case "UpdateFromCode":
              return yield* pageTasks.updateFromCode(request.targets);
            case "ImportFigma":
              return yield* pageTasks.importFigma(request);
            case "Redraw":
              return yield* pageTasks.redraw(request);
            case "SetupStep":
              return yield* setupStep(request);
            case "Sync":
              return yield* sync(request);
            case "Variations":
              return yield* variations(request, thread);
            default:
              return request satisfies never;
          }
        });
      });
      const withTools = yield* writtenFor(agentWays(true));
      const withoutTools = yield* writtenFor(agentWays(false));

      const task = (request: TaskRequest, options: TaskOptions = {}) =>
        ((options.tools ?? mcp) ? withTools : withoutTools)(
          request,
          options
        ).pipe(
          Effect.map((written) => ({
            purpose: taskPurpose(request),
            ...(typeof written === "string" ? { text: written } : written),
          })),
          // What the project or a service could not give: the reason is the error's own.
          Effect.mapError((error) =>
            error._tag === "TaskFailure"
              ? error
              : new TaskFailure({
                  command: commandNameOf(request),
                  message: error.message,
                })
          ),
          Effect.withSpan("AgentTasks.task", {
            attributes: { task: request._tag },
          })
        );

      return AgentTasks.of({ task });
    })
  );
}
