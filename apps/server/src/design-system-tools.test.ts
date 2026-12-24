/**
 * `read_design_system` a part at a time, and `write_design_system` saving DESIGN.md or a few
 * tokens alone (UP-238): what an agent reads of a big design system fits any client's result, and
 * a one-line change does not send the whole design system back.
 */
import path from "node:path";
import { assert, describe } from "@effect/vitest";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import { tokenOf } from "@ultrapaint/contracts/token-table";
import { colorTemplate } from "@ultrapaint/design-document/color-system";
import { parse } from "@ultrapaint/design-md/parse";
import {
  type Context,
  Effect,
  FileSystem,
  type Layer,
  type Scope,
} from "effect";
import { OpenProject, type ProjectServices } from "./project.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { EditService } from "./services/edit.ts";
import { EditorTools } from "./services/mcp/route.ts";
import {
  callTool,
  ProjectFixture,
  type ProjectTest,
  withProject,
} from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/** A test of the tools, on a project of its own. */
const toolTest = <A, E>(
  name: string,
  body: () => Effect.Effect<
    A,
    E,
    Layer.Success<ReturnType<typeof ProjectTest>> | Scope.Scope
  >
) => it.effect(name, () => withProject()(body()));

const tool = <Name extends keyof typeof EditorTools.tools & string>(
  name: Name,
  parameters: Parameters<typeof callTool<typeof EditorTools.tools, Name>>[2]
) => callTool(EditorTools, name, parameters);

/** Why a tool refused, in the words the agent reads. */
const refusal = <Name extends keyof typeof EditorTools.tools & string>(
  name: Name,
  parameters: Parameters<typeof callTool<typeof EditorTools.tools, Name>>[2]
) => Effect.map(Effect.flip(tool(name, parameters)), (f) => f.message);

const inProject = <I extends ProjectServices, S, A, E>(
  key: Context.Key<I, S>,
  f: (service: S) => Effect.Effect<A, E>
) => Effect.flatMap(OpenProject, (p) => p.use(Effect.flatMap(key, f)));

const designSystemNow = inProject(DesignSystemService, (d) =>
  Effect.map(d.get, (state) => state.designSystem as DesignSystem)
);

const designMdNow = Effect.gen(function* () {
  const { repo } = yield* ProjectFixture;
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.readFileString(path.join(repo, "DESIGN.md"));
});

const journal = inProject(EditService, (e) => e.state);

const PALETTES = ["Brand", "Gray", "Red", "Green", "Blue", "Amber", "Violet"];

const PRIMARY = {
  description: "The one action a screen asks for",
  name: "color-primary",
  value: "#2563eb",
  values: { dark: "#60a5fa", dim: "#3b82f6" },
};

/**
 * A real product's size: a semantic group and seven palettes of fifty steps, each in three
 * themes, a few hundred tokens whose whole is past what one result takes.
 */
const bigSystem = {
  colors: [
    { name: "Semantic", tokens: [PRIMARY] },
    ...PALETTES.map((palette) => ({
      name: palette,
      tokens: Array.from({ length: 50 }, (_, i) => ({
        description: `${palette} step ${i}, for surfaces and lines of its hue`,
        name: `color-${palette.toLowerCase()}-${i}`,
        value: `oklch(0.${50 + i} 0.12 ${i * 7})`,
        values: {
          dark: `oklch(0.${20 + i} 0.1 ${i * 7})`,
          dim: `oklch(0.${30 + i} 0.11 ${i * 7})`,
        },
      })),
    })),
  ],
  radius: [
    { name: "radius-sm", value: "0.25rem" },
    { name: "radius-lg", value: "0.75rem" },
  ],
  shadows: [{ name: "shadow-sm", value: "0 1px 2px rgb(0 0 0 / 0.05)" }],
  spacing: { base: "0.25rem" },
  themes: ["light", "dark", "dim"],
  typography: {
    fonts: [{ name: "font-sans", value: "Inter, sans-serif" }],
    sizes: [
      { name: "text-base", value: "1rem" },
      { name: "text-2xl", value: "1.5rem" },
    ],
    styles: [
      { name: "Heading xl", role: "heading", size: "$text-2xl" },
      { name: "Body", role: "paragraph", size: "$text-base" },
    ],
    weights: [{ name: "font-weight-bold", value: "700" }],
  },
  version: 1,
};

const DESIGN_MD = `---
version: alpha
name: Acme
description: A shop for plants
---

## Overview

Acme sells plants. Calm, green, never loud.

## Colors

The primary colour is for one action per screen.
`;

const imported = tool("write_design_system", {
  designMd: DESIGN_MD,
  designSystem: bigSystem,
});

describe("read_design_system, a part at a time", () => {
  toolTest(
    "answers with a short summary that names every part as it is asked for",
    () =>
      Effect.gen(function* () {
        yield* imported;
        const summary = yield* tool("read_design_system", {});
        assert.isBelow(JSON.stringify(summary).length, 10_000);
        assert.isUndefined(summary.designSystem);
        assert.isUndefined(summary.designMd);
        assert.deepStrictEqual(summary.themes, ["light", "dark", "dim"]);
        const parts = (summary.parts ?? []).join("\n");
        for (const part of [
          "colors:Semantic",
          "colors:Violet",
          "textStyles",
          "radius",
          "designMd:Overview",
          "designMd:Colors",
        ]) {
          assert.include(parts, part);
        }
        // The text styles by name, which a design reaches for first.
        assert.include(parts, "Heading xl");
      })
  );

  toolTest(
    "keeps the summary short for a design system of very many groups, naming them by part",
    () =>
      Effect.gen(function* () {
        yield* tool("write_design_system", {
          designSystem: {
            ...bigSystem,
            colors: Array.from({ length: 400 }, (_, i) => ({
              name: `Palette number ${i}`,
              tokens: [{ name: `color-palette-${i}`, value: "#000000" }],
            })),
          },
        });
        const summary = yield* tool("read_design_system", {});
        assert.isBelow(JSON.stringify(summary).length, 10_000);
        assert.include((summary.parts ?? []).join("\n"), "400 groups");
      })
  );

  toolTest(
    "gives a part's tokens alone, each with its value in every theme",
    () =>
      Effect.gen(function* () {
        yield* imported;
        const { designSystem } = yield* tool("read_design_system", {
          part: "color:Semantic",
        });
        assert.deepStrictEqual(designSystem as unknown, {
          colors: bigSystem.colors.slice(0, 1),
        });
        const radius = yield* tool("read_design_system", { part: "radius" });
        assert.deepStrictEqual(radius.designSystem, {
          radius: bigSystem.radius,
        });
        const styles = yield* tool("read_design_system", {
          part: "textStyles",
        });
        assert.deepStrictEqual(styles.designSystem, {
          typography: { styles: bigSystem.typography.styles },
        });
      })
  );

  toolTest(
    "names a part's groups instead when the part is too big for one answer",
    () =>
      Effect.gen(function* () {
        yield* imported;
        const colors = yield* tool("read_design_system", { part: "colors" });
        assert.isUndefined(colors.designSystem);
        assert.isDefined(colors.problem);
        assert.includeMembers(
          [...(colors.parts ?? [])],
          ["colors:Semantic", "colors:Brand", "colors:Violet"]
        );
        assert.isBelow(JSON.stringify(colors).length, 40_000);
      })
  );

  toolTest("gives DESIGN.md whole", () =>
    Effect.gen(function* () {
      yield* imported;
      const whole = yield* tool("read_design_system", { part: "designMd" });
      assert.strictEqual(whole.designMd, yield* designMdNow);
    })
  );

  toolTest("gives one section of DESIGN.md alone", () =>
    Effect.gen(function* () {
      yield* imported;
      const colors = yield* tool("read_design_system", {
        part: "designMd:Colors",
      });
      assert.strictEqual(
        colors.designMd,
        // The design system's three themes are said first (ADR 0011), the authors' prose after.
        "## Colors\n\nThemes: light, dark and dim. Every screen is designed for each.\n\nThe primary colour is for one action per screen.\n"
      );
    })
  );

  toolTest(
    "gives a DESIGN.md too big for one answer without its front matter, which mirrors the tokens",
    () =>
      Effect.gen(function* () {
        yield* tool("write_design_system", {
          designMd: DESIGN_MD,
          designSystem: {
            ...bigSystem,
            colors: PALETTES.map((palette) => ({
              name: palette,
              tokens: Array.from({ length: 250 }, (_, i) => ({
                name: `color-${palette.toLowerCase()}-${i}`,
                value: `oklch(0.5 0.12 ${i})`,
              })),
            })),
          },
        });
        assert.isAbove((yield* designMdNow).length, 40_000);
        const answer = yield* tool("read_design_system", { part: "designMd" });
        assert.isDefined(answer.problem);
        assert.isTrue(answer.designMd?.startsWith("## Overview"));
        assert.include(answer.designMd, "never loud");
      })
  );

  toolTest(
    "names DESIGN.md's sections when its prose alone is too big for one answer",
    () =>
      Effect.gen(function* () {
        yield* tool("write_design_system", {
          designMd: `${DESIGN_MD}\n## Do's and Don'ts\n\n${"Keep it calm. ".repeat(3500)}\n`,
          designSystem: bigSystem,
        });
        const answer = yield* tool("read_design_system", { part: "designMd" });
        assert.isUndefined(answer.designMd);
        assert.includeMembers(
          [...(answer.parts ?? [])],
          ["designMd:Overview", "designMd:Do's and Don'ts"]
        );
      })
  );

  toolTest("refuses a part there is not, naming the parts there are", () =>
    Effect.gen(function* () {
      yield* imported;
      const why = yield* refusal("read_design_system", { part: "colours" });
      assert.include(why, "colors");
      assert.include(why, "designMd");
    })
  );
});

describe("write_design_system, DESIGN.md or a few tokens alone", () => {
  toolTest(
    "saves DESIGN.md alone, its front matter's keys kept and its tokens the design system's",
    () =>
      Effect.gen(function* () {
        yield* imported;
        yield* tool("write_design_system", {
          designMd: "## Overview\n\nAcme sells plants, delivered.\n",
        });
        const doc = parse(yield* designMdNow);
        assert.deepInclude(doc.values, {
          description: "A shop for plants",
          name: "Acme",
          version: "alpha",
        });
        assert.include(
          Object.keys(doc.values.colors as object),
          "primary",
          "the mirrored tokens put back"
        );
        // The Overview as written, and a Colors section saying the themes (ADR 0011).
        assert.deepStrictEqual(
          doc.sections.map((s) => s.text.trim()),
          [
            "Acme sells plants, delivered.",
            "Themes: light, dark and dim. Every screen is designed for each.",
          ]
        );
        assert.strictEqual((yield* journal).undoLabel, "Update DESIGN.md");
      })
  );

  toolTest(
    "changes a few tokens with the editor's operations, in one undo step",
    () =>
      Effect.gen(function* () {
        yield* imported;
        // The operations' shapes are the format's, not the tool's schema, which the budget counts.
        const { schemas } = yield* tool("get_document_format", {
          kind: "design-system",
          part: "edits",
        });
        assert.include(JSON.stringify(schemas), "setDescription");
        yield* tool("write_design_system", {
          edits: [
            {
              name: "color-primary",
              op: "setValue",
              theme: "dark",
              value: "#93c5fd",
            },
            {
              description: "Links and the one action a screen asks for",
              name: "color-primary",
              op: "setDescription",
            },
          ],
        });
        const after = yield* designSystemNow;
        assert.deepStrictEqual(tokenOf(after, "color-primary"), {
          description: "Links and the one action a screen asks for",
          name: "color-primary",
          value: "#2563eb",
          values: { dark: "#93c5fd", dim: "#3b82f6" },
        });
        assert.strictEqual(
          tokenOf(after, "color-red-3")?.value,
          "oklch(0.53 0.12 21)"
        );
        yield* inProject(EditService, (e) => e.undo);
        assert.deepStrictEqual(
          tokenOf(yield* designSystemNow, "color-primary"),
          PRIMARY
        );
      })
  );

  toolTest(
    "makes the colours from a colour system, and gives the system as a part of its own",
    () =>
      Effect.gen(function* () {
        yield* imported;
        const { schemas } = yield* tool("get_document_format", {
          kind: "design-system",
          part: "edits",
        });
        assert.include(JSON.stringify(schemas), "setColorSystem");
        const { system } = colorTemplate("custom");
        yield* tool("write_design_system", {
          edits: [{ op: "setColorSystem", system }],
        });
        const after = yield* designSystemNow;
        assert.strictEqual(
          tokenOf(after, "color-primary")?.value,
          "var(--color-primary-700)"
        );
        const { designSystem } = yield* tool("read_design_system", {
          part: "colorSystem",
        });
        assert.deepStrictEqual(designSystem as unknown, {
          colorSystem: system,
        });
        assert.strictEqual(
          (yield* journal).undoLabel,
          "Make the colours from the colour system"
        );
      })
  );

  toolTest("refuses a colour system whose colour does not read", () =>
    Effect.gen(function* () {
      const { system } = colorTemplate("custom");
      const why = yield* refusedLeavesUndo(
        refusal("write_design_system", {
          edits: [
            {
              op: "setColorSystem",
              system: {
                ...system,
                families: system.families.map((f) => ({
                  ...f,
                  color: "var(--nope)",
                })),
              },
            },
          ],
        })
      );
      assert.include(why, "is no colour");
    })
  );

  /** The undo journal's label, unchanged by a refused write. */
  const refusedLeavesUndo = <A, E, R>(refused: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      yield* imported;
      const label = (yield* journal).undoLabel;
      const why = yield* refused;
      assert.strictEqual((yield* journal).undoLabel, label);
      return why;
    });

  toolTest(
    "refuses an operation that does not read, with the operation's error",
    () =>
      Effect.gen(function* () {
        const why = yield* refusedLeavesUndo(
          refusal("write_design_system", {
            edits: [{ name: "color-primary", op: "paint" }],
          })
        );
        // The operation's own error: the operations it could have been.
        assert.include(why, "setValue");
      })
  );

  toolTest("refuses the whole design system and edits together", () =>
    Effect.gen(function* () {
      const why = yield* refusedLeavesUndo(
        refusal("write_design_system", {
          designSystem: bigSystem,
          edits: [{ name: "color-primary", op: "setValue", value: "#000000" }],
        })
      );
      assert.include(why, "not both");
    })
  );

  toolTest("refuses a write with nothing to save", () =>
    Effect.gen(function* () {
      const why = yield* refusedLeavesUndo(refusal("write_design_system", {}));
      assert.include(why, "nothing to save");
    })
  );
});
