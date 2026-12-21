/**
 * The design skills over MCP, read from the same list the briefing tells (`SkillsService.list`).
 * A design thread is told them in its briefing; any other agent, in the editor or outside it,
 * reads what it needs here.
 *
 * The design skill is offered through MCP's Skills extension (ADR 0003): `skills/list` names it
 * with its description, `skills/get` lists its files with each one's digest and size, and each
 * file is a resource, under `skill://ultrapaint/`:
 *
 * - `skill://ultrapaint/SKILL.md`: the design skill's core, with its front matter;
 * - `skill://ultrapaint/references/<path>`: each of its references by its path in the skill
 *   (`skill://ultrapaint/references/kinds/dialog.md`);
 * - `skill://ultrapaint/<name>`: a project's own skill turned on, its folder's `SKILL.md` (ADR 0022),
 *   read through a template by its name, which has no `/`. A project's skills are not listed
 *   through the extension: an agent outside the editor reads them in the repository already.
 *
 * The files are worded with these URIs, never the cache's paths: an MCP client may be on another
 * machine. An editor thread's session lists no skill, since its briefing tells it the design
 * skill already, and reads the files its briefing names; a project that turned the design skill
 * off has it neither listed nor read.
 */
import { NotFound } from "@ultrapaint/contracts/errors";
import { DESIGN_SKILL, skillUri } from "@ultrapaint/contracts/skills";
import { Effect, Layer, Schema } from "effect";
import { McpSchema, McpServer } from "effect/ai";
import { OpenProject } from "../../project.ts";
import { CORE_FILE } from "../../skills/index.ts";
import { DesignSkill } from "../design-skill.ts";
import { SkillsService } from "../skills.ts";
import { CallingThread } from "./access.ts";
import { MARKDOWN } from "./skill-manifest.ts";

/** Where a skill is found rather than read: what an editor thread's session is not shown. */
const FINDING_METHODS = new Set<McpServer.MiddlewareMethod>([
  "resources/directory/read",
  "skills/get",
  "skills/list",
]);

export const SkillResources = Layer.effectDiscard(
  Effect.gen(function* () {
    const project = yield* OpenProject;
    const { servedFiles } = yield* DesignSkill;

    /** A skill as the open project has it, refused when there is none or it is off. */
    const skillOf = (name: string) =>
      project.use(
        Effect.gen(function* () {
          const { skills } = yield* (yield* SkillsService).list;
          const skill = skills.find((s) => s.name === name);
          if (skill === undefined) {
            return yield* new NotFound({
              message: `no skill named ${name}; the skills are ${skills.map((s) => s.name).join(", ")}`,
            });
          }
          if (!skill.enabled) {
            return yield* new NotFound({
              message: `the ${skill.title} skill is turned off in the settings`,
            });
          }
          return skill;
        })
      );

    /**
     * Whether the design skill is shown for this request: an editor thread does not find it, and
     * a project that turned it off neither finds it nor reads it, a read told why. With no
     * project set up yet it is on, as the settings have it by default.
     */
    const designSkillShown = McpServer.visibility(({ method }) =>
      Effect.gen(function* () {
        if (
          FINDING_METHODS.has(method) &&
          (yield* CallingThread) !== undefined
        ) {
          return false;
        }
        return yield* skillOf(DESIGN_SKILL).pipe(
          Effect.as(true),
          Effect.catchTags({
            NotConfigured: () => Effect.succeed(true),
            NotFound: (error) =>
              method === "resources/read"
                ? Effect.fail(
                    new McpSchema.InvalidParams({ message: error.message })
                  )
                : Effect.succeed(false),
          })
        );
      })
    );

    // The skill was checked when it was read (`readSkillSource`): one the extension still refuses
    // is a defect of the editor's, not of the skill folder it was given.
    yield* McpServer.registerSkill({
      files: servedFiles,
      uri: skillUri(CORE_FILE),
    }).pipe(Effect.provide(designSkillShown.layer), Effect.orDie);

    // A project's own skill by its name; the design skill's name reads its core as served.
    yield* McpServer.registerResource`skill://ultrapaint/${Schema.String}`({
      content: (_uri: string, name: string) =>
        Effect.map(skillOf(name), (skill) =>
          skill.source === "built-in" ? servedFiles[CORE_FILE] : skill.text
        ),
      description: "A project's own skill by its folder's name.",
      mimeType: MARKDOWN,
      name: "skill",
    });
  })
);
