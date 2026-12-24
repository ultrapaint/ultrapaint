/**
 * Patterns (ADR 0014): saved whole by name through `write_design_system`, one file each, read a
 * part at a time through `read_design_system`, removed and brought back as one undo step each,
 * and told to a designing agent by name and situation, and to the review models whole.
 */
import path from "node:path";
import { assert, describe } from "@effect/vitest";
import type { Pattern } from "@ultrapaint/contracts/patterns";
import { type Context, Effect, FileSystem } from "effect";
import { OpenProject, type ProjectServices } from "./project.ts";
import { EditService } from "./services/edit.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { PatternService } from "./services/patterns.ts";
import { forReviewOf, ProjectBriefing } from "./services/threads/briefing.ts";
import { callTool, ProjectFixture, withProject } from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

const tool = <Name extends keyof typeof EditorTools.tools & string>(
  name: Name,
  parameters: Parameters<typeof callTool<typeof EditorTools.tools, Name>>[2]
) => callTool(EditorTools, name, parameters);

const inProject = <I extends ProjectServices, S, A, E>(
  key: Context.Key<I, S>,
  f: (service: S) => Effect.Effect<A, E>
) => Effect.flatMap(OpenProject, (p) => p.use(Effect.flatMap(key, f)));

const REMOVE: Pattern = {
  decision: [
    {
      answer: "It goes at once; a toast says what went, with Undo.",
      if: "It can be undone",
    },
    { answer: "A dialog asks first, naming what is lost." },
  ],
  examples: [
    { caption: "The page a delete starts on", page: "home.page.json" },
  ],
  name: "Remove something",
  uses: ["Toast", "Dialog"],
  when: "The person deletes something.",
};

const SAVE: Pattern = {
  decision: [
    { answer: "A form saves on its Save button, never as it is typed." },
  ],
  name: "A form that saves",
  when: "The person edits fields of a record.",
};

/** A design system of one token, so the briefing tells the product's choices. */
const imported = tool("write_design_system", {
  designMd: "## Overview\n\nAcme sells plants.\n",
  designSystem: {
    colors: [
      {
        name: "Semantic",
        tokens: [{ name: "color-primary", value: "#2563eb" }],
      },
    ],
    radius: [{ name: "radius-sm", value: "0.25rem" }],
    shadows: [],
    spacing: { base: "0.25rem" },
    typography: {
      fonts: [{ name: "font-sans", value: "Inter, sans-serif" }],
      sizes: [{ name: "text-base", value: "1rem" }],
      styles: [{ name: "Body", role: "paragraph", size: "$text-base" }],
      weights: [],
    },
    version: 1,
  },
});

const fileOf = (name: string) =>
  Effect.gen(function* () {
    const { repo, settings } = yield* ProjectFixture;
    const fs = yield* FileSystem.FileSystem;
    const file = path.join(repo, settings.designsDir, "patterns", name);
    return (yield* fs.exists(file)) ? yield* fs.readFileString(file) : null;
  });

const listed = inProject(PatternService, (p) => p.list);

describe("patterns", () => {
  it.effect(
    "saves patterns whole, one file each, and says what an example names that is no page",
    () =>
      withProject()(
        Effect.gen(function* () {
          const { designsDir } = (yield* ProjectFixture).settings;
          const answer = yield* tool("write_design_system", {
            patterns: [
              {
                ...REMOVE,
                // As the pages are listed to agents: kept designs-relative.
                examples: [
                  {
                    caption: "The page a delete starts on",
                    page: `${designsDir}/home.page.json`,
                  },
                ],
              },
              {
                ...SAVE,
                examples: [{ caption: "Gone", page: "gone.page.json" }],
              },
            ],
          });
          assert.deepStrictEqual(answer.notes, [
            "“A form that saves”: no page gone.page.json; an example is a page as the pages are listed",
          ]);
          const text = yield* fileOf("remove-something.pattern.json");
          assert.deepStrictEqual(JSON.parse(text ?? "{}"), REMOVE);
          assert.strictEqual(
            (yield* inProject(EditService, (e) => e.state)).undoLabel,
            "Save 2 patterns"
          );
          const { patterns } = yield* listed;
          assert.deepStrictEqual(
            patterns.map((e) => e.pattern?.name),
            ["A form that saves", "Remove something"]
          );
        })
      )
  );

  it.effect("refuses a pattern that is not one, saying its shape", () =>
    withProject()(
      Effect.gen(function* () {
        const message = yield* Effect.flip(
          tool("write_design_system", {
            patterns: [{ name: "Half", when: "Something." }],
          })
        ).pipe(Effect.map((f) => f.message));
        assert.include(message, "decision: [{ if?, answer }]");
        assert.isNull(yield* fileOf("half.pattern.json"));
      })
    )
  );

  it.effect("names the patterns in the summary and reads one as its part", () =>
    withProject()(
      Effect.gen(function* () {
        yield* imported;
        const before = yield* tool("read_design_system", {});
        assert.include((before.parts ?? []).join("\n"), "no patterns yet");
        yield* tool("write_design_system", { patterns: [REMOVE, SAVE] });
        const summary = yield* tool("read_design_system", {});
        assert.include(
          (summary.parts ?? []).join("\n"),
          "patterns:Remove something (The person deletes something.)"
        );
        const one = yield* tool("read_design_system", {
          part: "patterns:remove-something",
        });
        assert.deepStrictEqual(one.patterns, [REMOVE]);
        const refused = yield* Effect.flip(
          tool("read_design_system", { part: "patterns:Nothing" })
        );
        assert.include(refused.message, "Remove something");
      })
    )
  );

  it.effect("deletes a pattern in one undo step that brings it back", () =>
    withProject()(
      Effect.gen(function* () {
        yield* tool("write_design_system", { patterns: [REMOVE] });
        yield* inProject(PatternService, (p) => p.remove("Remove something"));
        assert.isNull(yield* fileOf("remove-something.pattern.json"));
        yield* inProject(EditService, (e) => e.undo);
        assert.isNotNull(yield* fileOf("remove-something.pattern.json"));
        const missing = yield* Effect.flip(
          inProject(PatternService, (p) => p.remove("Never saved"))
        );
        assert.strictEqual(missing._tag, "NotFound");
      })
    )
  );

  it.effect(
    "lists a file that is not a pattern with why, and tells agents only those that read",
    () =>
      withProject({
        files: {
          "designs/patterns/broken.pattern.json": "{",
          "designs/patterns/elsewhere.pattern.json": `${JSON.stringify(SAVE)}\n`,
        },
      })(
        Effect.gen(function* () {
          const { patterns } = yield* listed;
          assert.deepStrictEqual(
            patterns.map((e) => [e.file, e.problem?.split(":")[0]]),
            [
              ["patterns/broken.pattern.json", "not JSON"],
              [
                "patterns/elsewhere.pattern.json",
                "the file of “A form that saves” is patterns/a-form-that-saves.pattern.json",
              ],
            ]
          );
          assert.deepStrictEqual(
            yield* inProject(PatternService, (p) => p.patterns),
            []
          );
        })
      )
  );

  it.effect(
    "tells a designing agent each pattern by name and situation, and the review models each whole",
    () =>
      withProject({ mcp: true })(
        Effect.gen(function* () {
          yield* imported;
          const briefing = yield* ProjectBriefing;
          const none = (yield* briefing.text("design", { tools: true })) ?? "";
          assert.include(none, "This product has no patterns yet");
          yield* tool("write_design_system", { patterns: [REMOVE, SAVE] });
          const told = (yield* briefing.text("design", { tools: true })) ?? "";
          assert.include(
            told,
            "- Remove something: The person deletes something."
          );
          assert.include(told, 'part "patterns:<its name>"');
          const review = yield* Effect.flatMap(OpenProject, (p) =>
            p.use(forReviewOf)
          );
          assert.include(
            review,
            "- If It can be undone: It goes at once; a toast says what went, with Undo."
          );
        })
      )
  );

  it.effect(
    "tells the patterns saved even with no design system or DESIGN.md, and invites none then",
    () =>
      withProject({ mcp: true })(
        Effect.gen(function* () {
          const briefing = yield* ProjectBriefing;
          const none = (yield* briefing.text("design", { tools: true })) ?? "";
          assert.notInclude(none, "This product has no patterns yet");
          yield* tool("write_design_system", { patterns: [REMOVE] });
          const told = (yield* briefing.text("design", { tools: true })) ?? "";
          assert.include(
            told,
            "- Remove something: The person deletes something."
          );
          const review = yield* Effect.flatMap(OpenProject, (p) =>
            p.use(forReviewOf)
          );
          assert.include(review, "<patterns>");
          assert.notInclude(review, "<design-md>");
        })
      )
  );
});
