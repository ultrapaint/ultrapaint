import { Context, Effect, Layer, Predicate, Schema } from "effect";
import { type DesignSkillContent, designSkillOf } from "../skills/index.ts";
import {
  checkoutSkill,
  readSkillSource,
  type SkillFolders,
} from "../skills/source.ts";

/** The design skill's files could not be read where the server looked for them. */
export class DesignSkillUnreadable extends Schema.TaggedError<DesignSkillUnreadable>()(
  "DesignSkillUnreadable",
  { message: Schema.String, path: Schema.String }
) {}

/**
 * The skill's files in `folders`, read once. A folder without its `SKILL.md`, or a reference both
 * the skill and the editor's own have, is a broken build or a wrong `ULTRAPAINT_SKILL_DIR`: the
 * error names the folder, and the server does not start without its skill.
 */
const read = Effect.fn("DesignSkill.read")(function* (folders: SkillFolders) {
  return yield* Effect.try({
    catch: (cause) =>
      new DesignSkillUnreadable({
        message: `The design skill can't be read from ${folders.skill}: ${
          Predicate.isError(cause) ? cause.message : String(cause)
        }`,
        path: folders.skill,
      }),
    try: () => designSkillOf(readSkillSource(folders)),
  });
});

/**
 * The design skill the editor tells its agents, serves over MCP and saves into a repository (ADR
 * 0022): its files as `bin.ts` found them at startup (`skillFoldersOf`), read once for the whole
 * run, and what follows from them (`designSkillOf`).
 */
export class DesignSkill extends Context.Service<
  DesignSkill,
  DesignSkillContent
>()("ultrapaint/server/DesignSkill") {
  /** The skill in `folders`, or the error that names the folder. */
  static readonly layer = (folders: SkillFolders) =>
    Layer.effect(DesignSkill, read(folders));

  /**
   * The checkout's own skill: the pinned release's (`@ultrapaint/skills`) and
   * `src/skills/editor/`, found when the layer is built.
   */
  static readonly layerTest = Layer.effect(
    DesignSkill,
    // A checkout without its skill cannot run a test of anything the skill says.
    Effect.orDie(Effect.suspend(() => read(checkoutSkill())))
  );
}
