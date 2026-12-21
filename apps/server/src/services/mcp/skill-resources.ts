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
 *
 * What the extension serves is the tool's own skill, registered once for the server: its files
 * and their digests are fixed when it is. A project whose settings chose its own copy of the
 * skill (`skills.designSkill`) has the tool's neither listed nor read, but for the editor's own
 * references, which go with the copy too. The copy is read under `skill://ultrapaint/ultrapaint`
 * instead, worked out on each read: `skill://ultrapaint/ultrapaint` its core, naming its
 * references there (`skill://ultrapaint/ultrapaint/references/kinds/dialog.md`), the editor's own
 * among them; a read of one of the tool's files is told the copy's URI of it.
 */
import { NotFound } from "@ultrapaint/contracts/errors";
import {
  DESIGN_SKILL,
  SKILL_ROOT_URI,
  skillUri,
} from "@ultrapaint/contracts/skills";
import { Effect, Layer, Schema } from "effect";
import { McpSchema, McpServer } from "effect/ai";
import { OpenProject } from "../../project.ts";
import { CORE_FILE, naming } from "../../skills/index.ts";
import { DesignSkill } from "../design-skill.ts";
import { SkillsService, toldDesignSkillIn } from "../skills.ts";
import { CallingThread } from "./access.ts";
import { MARKDOWN } from "./skill-manifest.ts";

/** Where a project's copy of the design skill is read: its core, and its files under it. */
const COPY_URI = skillUri(DESIGN_SKILL);

/** Where a skill is found rather than read: what an editor thread's session is not shown. */
const FINDING_METHODS = new Set<McpServer.MiddlewareMethod>([
  "resources/directory/read",
  "skills/get",
  "skills/list",
]);

export const SkillResources = Layer.effectDiscard(
  Effect.gen(function* () {
    const project = yield* OpenProject;
    const { editorReferences, servedFiles } = yield* DesignSkill;
    /** The editor's own references, served with a project's copy as with the tool's skill. */
    const editorOwn = new Set(
      Object.keys(editorReferences).map((file) =>
        skillUri(`references/${file}`)
      )
    );

    /** The design skill the open project's agents are told; none with no project. */
    const toldNow = toldDesignSkillIn(project);

    /** Where the project's copy has the file a URI of the tool's skill names. */
    const copyUriOf = (target: string) =>
      target === skillUri(CORE_FILE)
        ? COPY_URI
        : `${COPY_URI}${target.slice(SKILL_ROOT_URI.length)}`;

    /**
     * A file of the project's copy by its path in it, named where it is read; refused when the
     * project uses the tool's skill, or the copy has no such file.
     */
    const copyFile = (file: string) =>
      Effect.gen(function* () {
        const told = yield* toldNow;
        if (told?.copy === undefined) {
          return yield* new NotFound({
            message: `This project uses Ultrapaint's design skill: read ${skillUri(file)}`,
          });
        }
        const text = told.skill.files[file];
        if (text === undefined) {
          return yield* new NotFound({
            message: `The project's copy of the design skill, in ${told.copy}, has no ${file}`,
          });
        }
        return naming(text, COPY_URI);
      });

    /** The copy's files are listed while the project uses it. */
    const copyShown = McpServer.visibility(() =>
      Effect.map(toldNow, (told) => told?.copy !== undefined)
    );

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
     * a project that turned it off neither finds it nor reads it, a read told why. A project that
     * chose its own copy finds it neither, and reads only the editor's own references of it, a
     * read of another file told where the copy is. With no project set up yet it is on, as the
     * settings have it by default.
     */
    const designSkillShown = McpServer.visibility(({ method, target }) =>
      Effect.gen(function* () {
        if (
          FINDING_METHODS.has(method) &&
          (yield* CallingThread) !== undefined
        ) {
          return false;
        }
        const copy = (yield* toldNow)?.copy;
        if (copy !== undefined && !editorOwn.has(target)) {
          return method === "resources/read"
            ? yield* new McpSchema.InvalidParams({
                message: `This project uses its own copy of the design skill: read ${copyUriOf(target)}`,
              })
            : false;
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
        Effect.gen(function* () {
          const skill = yield* skillOf(name);
          if (skill.source !== "built-in") {
            return skill.text;
          }
          const told = yield* toldNow;
          return told?.copy === undefined
            ? servedFiles[CORE_FILE]
            : naming(told.skill.core, COPY_URI);
        }),
      description: "A project's own skill by its folder's name.",
      mimeType: MARKDOWN,
      name: "skill",
    });

    // The project's copy's references, by their path under `references/`, one level of folder
    // or none, as the skill keeps them.
    yield* McpServer.registerResource`skill://ultrapaint/ultrapaint/references/${Schema.String}`(
      {
        content: (_uri: string, file: string) => copyFile(`references/${file}`),
        description: "A reference of the project's copy of the design skill.",
        mimeType: MARKDOWN,
        name: "copy-reference",
      }
    ).pipe(Effect.provide(copyShown.layer));
    yield* McpServer.registerResource`skill://ultrapaint/ultrapaint/references/${Schema.String}/${Schema.String}`(
      {
        content: (_uri: string, folder: string, file: string) =>
          copyFile(`references/${folder}/${file}`),
        description: "A reference of the project's copy of the design skill.",
        mimeType: MARKDOWN,
        name: "copy-reference-in-folder",
      }
    ).pipe(Effect.provide(copyShown.layer));
  })
);
