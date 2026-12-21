import path from "node:path";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { CORE_FILE, FIGMA_REFERENCE } from "../skills/index.ts";
import {
  CHECKOUT_SKILL,
  type SkillFolders,
  skillFoldersOf,
} from "../skills/source.ts";
import { DesignSkill, DesignSkillUnreadable } from "./design-skill.ts";

/** Where a bundle and its checkout would be: `/up/apps/server/dist/bin.mjs`. */
const BUNDLE = "/up/apps/server/dist";
const SOURCES = "/up/apps/server/src";
const bundled = (given?: string): SkillFolders =>
  skillFoldersOf(BUNDLE, { cwd: "/work", fromSources: false, given });

describe("where the server finds the design skill (ADR 0022)", () => {
  it("reads the skill beside its bundle, where the build copies it", () => {
    assert.deepStrictEqual(bundled(), {
      editor: "/up/apps/server/dist/skills/editor",
      skill: "/up/apps/server/dist/skills/ultrapaint",
    });
  });

  it("reads the checkout's when it runs from its sources", () => {
    assert.deepStrictEqual(
      skillFoldersOf(SOURCES, {
        cwd: "/work",
        fromSources: true,
        given: undefined,
      }),
      {
        editor: "/up/apps/server/src/skills/editor",
        skill: "/up/skills/ultrapaint",
      }
    );
  });

  it("reads the folder ULTRAPAINT_SKILL_DIR names over its own", () => {
    assert.strictEqual(bundled("/mine/skill").skill, "/mine/skill");
  });

  it("reads a relative ULTRAPAINT_SKILL_DIR from where it was started", () => {
    assert.strictEqual(bundled("mine").skill, "/work/mine");
  });

  it("keeps its own editor's references under ULTRAPAINT_SKILL_DIR", () => {
    assert.strictEqual(
      bundled("/mine/skill").editor,
      "/up/apps/server/dist/skills/editor"
    );
  });

  it("reads its own skill when ULTRAPAINT_SKILL_DIR is empty", () => {
    assert.strictEqual(
      bundled("").skill,
      "/up/apps/server/dist/skills/ultrapaint"
    );
  });
});

/** The skill read from `folders`, or why it could not be. */
const readFrom = (at: SkillFolders) =>
  Effect.flip(
    Effect.service(DesignSkill).pipe(Effect.provide(DesignSkill.layer(at)))
  );

describe("the design skill as the server reads it (ADR 0022)", () => {
  it.effect(
    "is the checkout's skill, its core first and the editor's references in it",
    () =>
      Effect.gen(function* () {
        const skill = yield* DesignSkill;
        assert.strictEqual(Object.keys(skill.files)[0], CORE_FILE);
        assert.isDefined(skill.files[FIGMA_REFERENCE]);
        assert.isNotEmpty(skill.description);
      }).pipe(Effect.provide(DesignSkill.layerTest))
  );

  it.effect("stops, naming the folder, when the folder has no SKILL.md", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const empty = yield* fs.makeTempDirectoryScoped();
      const failure = yield* readFrom({
        editor: CHECKOUT_SKILL.editor,
        skill: empty,
      });
      assert.instanceOf(failure, DesignSkillUnreadable);
      assert.strictEqual(failure.path, empty);
      assert.include(failure.message, empty);
      assert.include(failure.message, path.join(empty, CORE_FILE));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect(
    "reads a skill that is its SKILL.md alone, with no references",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const dir = yield* fs.makeTempDirectoryScoped();
        yield* fs.writeFileString(
          path.join(dir, CORE_FILE),
          '---\nname: ultrapaint\ndescription: "Design rules."\n---\n\n# Rules\n'
        );
        const skill = yield* Effect.service(DesignSkill).pipe(
          Effect.provide(
            DesignSkill.layer({ editor: CHECKOUT_SKILL.editor, skill: dir })
          )
        );
        assert.strictEqual(skill.description, "Design rules.");
        assert.deepStrictEqual(
          skill.references.filter((file) => file !== FIGMA_REFERENCE),
          []
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect(
    "stops when SKILL.md's description is longer than agents are shown",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const dir = yield* fs.makeTempDirectoryScoped();
        yield* fs.writeFileString(
          path.join(dir, CORE_FILE),
          `---\nname: ultrapaint\ndescription: "${"a".repeat(1025)}"\n---\n\n# Rules\n`
        );
        const failure = yield* readFrom({
          editor: CHECKOUT_SKILL.editor,
          skill: dir,
        });
        assert.instanceOf(failure, DesignSkillUnreadable);
        assert.include(failure.message, "description");
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("stops when a reference is both the skill's and the editor's", () =>
    Effect.gen(function* () {
      const failure = yield* readFrom({
        editor: path.join(CHECKOUT_SKILL.skill, "references"),
        skill: CHECKOUT_SKILL.skill,
      });
      assert.instanceOf(failure, DesignSkillUnreadable);
      assert.strictEqual(failure.path, CHECKOUT_SKILL.skill);
      assert.include(failure.message, "both in the skill and the editor's");
    })
  );
});
