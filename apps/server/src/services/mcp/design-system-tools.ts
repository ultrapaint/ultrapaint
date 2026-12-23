/**
 * The tools of the design system and the components: the design system as recorded, read from
 * the stylesheets or written, and the catalogue's components with an instance to start from.
 */
import { Json } from "@ultrapaint/contracts/base";
import { componentLine, typeText } from "@ultrapaint/contracts/catalogue";
import {
  ComponentUsage,
  SYSTEM_FROM,
  type SystemComponentFile,
  systemComponentsIn,
} from "@ultrapaint/contracts/components";
import type { DesignFinding } from "@ultrapaint/contracts/design-system";
import { DesignSystemEdit } from "@ultrapaint/contracts/design-system-edit";
import { Pattern } from "@ultrapaint/contracts/patterns";
import { newInstance } from "@ultrapaint/design-document/factories";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import { systemComponentOf } from "@ultrapaint/system-components/catalogue";
import { defaultLookOf, lookOf } from "@ultrapaint/system-components/defaults";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { CodeSide } from "../code-side.ts";
import { ComponentService } from "../components.ts";
import { DesignSystemService } from "../design-system.ts";
import { PatternService } from "../patterns.ts";
import { lookParts, memberLines } from "../threads/agent-docs.ts";
import { TOOLS } from "../threads/agent-ways.ts";
import { partNamed, summaryOf } from "./design-system-parts.ts";
import { makeLookup } from "./lookup.ts";
import {
  AnyJson,
  AnyObject,
  asJson,
  doing,
  missing,
  opt,
  reported,
  ToolFailure,
} from "./tool-helpers.ts";

/**
 * What an item is in a component that lists items, and how it shows a picture: the renderer gives the item
 * template's image node the item's image and keeps the node's other fields (UP-227).
 */
const ITEMS =
  "An item of items is a label or { label, image }, with a shortcut, an href or a description where its component draws one. Its image is drawn in the image node of the look's item template (setItem: { tree, label, image }), keeping that node's tint: an icon in the product's colour.";

/**
 * A look's style places, and the role each of its colour variables reads, the default look's for
 * those the file does not point: what an agent reads before it changes one.
 */
const drawnLook = (look: SystemComponentFile | undefined) =>
  look && {
    base: look.base,
    colors: lookOf(look)?.colors,
    states: look.states,
    variants: look.variants,
    ...(look.variantStates && { variantStates: look.variantStates }),
  };

/** An agent's `edits`, typed loosely in the tool's schema, which the budget counts. */
const decodeEdits = Schema.decodeUnknownEffect(Schema.Array(DesignSystemEdit));

/** An agent's `patterns`, typed loosely in the tool's schema as `edits` are (ADR 0014). */
const decodePatterns = Schema.decodeUnknownEffect(Schema.Array(Pattern));

/** A finding of the DESIGN.md linter as one line an agent reads. */
const findingLine = (f: DesignFinding) =>
  `${f.severity}: ${f.path ? `${f.path}: ` : ""}${f.message}`;

const ScanDesignSystem = Tool.make("scan_design_system", {
  description:
    "A first design-system.json read from the code's tokens, with the files read and what it could not place; saves nothing. /init starts here; read_design_system reads the saved one.",
  failure: ToolFailure,
  success: Schema.Struct({
    designSystem: Json,
    files: Schema.Array(Schema.String),
    notes: Schema.Array(Schema.String),
  }),
}).annotateMerge(doing("read"));

const ReadDesignSystem = Tool.make("read_design_system", {
  description:
    "Read before styling anything: a summary of the design system and DESIGN.md naming its parts; part (colors, colors:Brand, designMd:Colors) reads one, each value in every theme.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    /**
     * A key of design-system.json (`colors`), one of its groups (`colors:Brand`,
     * `typography:styles`), `designMd`, one of its sections (`designMd:Colors`) or `findings`, as
     * the summary lists them (UP-238). Left out, the summary.
     */
    part: opt(Schema.String),
  }),
  success: Schema.Struct({
    /** DESIGN.md, or the section asked for. */
    designMd: Schema.optional(Schema.String),
    /** The part asked for: the keys of design-system.json it is, every theme's value in it. */
    designSystem: Schema.optional(Json),
    /** What the format's linter says about DESIGN.md: the first ones in the summary. */
    findings: Schema.optional(Schema.Array(Schema.String)),
    /**
     * The summary's parts, each as it is asked for, with what it holds; or the groups of a part
     * too big for one answer, to ask for instead.
     */
    parts: Schema.optional(Schema.Array(Schema.String)),
    /** The patterns asked for (ADR 0014): every one, or the one named. */
    patterns: Schema.optional(Json),
    problem: Schema.optional(Schema.String),
    /** The themes each token's values are given in, the default first. */
    themes: Schema.optional(Schema.Array(Schema.String)),
  }),
}).annotateMerge(doing("read"));

const WriteDesignSystem = Tool.make("write_design_system", {
  description:
    'Save designSystem whole or token edits (get_document_format "design-system", part edits), designMd (DESIGN.md) and patterns, each whole. $color-primary references token color-primary.',
  failure: ToolFailure,
  parameters: Schema.Struct({
    /** The whole of DESIGN.md; the front-matter keys it leaves out are kept. */
    designMd: opt(Schema.String),
    /** The whole design system; its sync baselines are the tool's, and any given are ignored. */
    designSystem: opt(AnyJson),
    /** The editor's operations on the tokens (`DesignSystemEdit`), made as one undo step. */
    edits: opt(Schema.Array(AnyObject)),
    /** Patterns (`Pattern`, ADR 0014), each saved whole over the one of its name. */
    patterns: opt(Schema.Array(AnyObject)),
  }),
  success: Schema.Struct({
    /** What the format's linter says, and values put back to the design system's. */
    findings: Schema.Array(Schema.String),
    /** What a pattern's examples name that is not a page. */
    notes: Schema.optional(Schema.Array(Schema.String)),
    saved: Schema.Boolean,
  }),
}).annotateMerge(doing("destructive", { idempotent: true }));

const ListComponents = Tool.make("list_components", {
  description:
    "Every component, one line each: variants, props, slots (* the default). match narrows. Prefer them to plain HTML.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    /** Narrows the list; leave empty for all of them. */
    match: opt(Schema.String),
  }),
  success: Schema.Struct({
    /** One line each (`componentLine`): `Dialog — size: md|sm|lg; slots: trigger, dialog-content*`. */
    components: Schema.Array(Schema.String),
    /**
     * The components' files that do not read, each with why (UP-227): such a component is left
     * out, or drawn in its default look, until its file is fixed.
     */
    problems: Schema.optional(Schema.Array(Schema.String)),
  }),
}).annotateMerge(doing("read"));

const GetComponent = Tool.make("get_component", {
  description:
    "One component: its purpose, usage, props with types, variants, slots and an instance to start from.",
  failure: ToolFailure,
  parameters: Schema.Struct({ name: Schema.String }),
  success: Schema.Struct({
    description: Schema.optional(Schema.String),
    /** An instance node that uses it, ready for apply_operations: its `from` says its origin. */
    example: Json,
    /** Of one that lists items: what an item is, and how it shows a picture. */
    items: Schema.optional(Schema.String),
    /**
     * A system component's look, its file's or the default when it has none (a field a file
     * leaves out keeps the default's): its parts' style at the base, per variant member, per
     * state and per state in a member. A setStyle's style is the part's whole style at its place.
     */
    look: Schema.optional(Json),
    /**
     * The variant members a system component's look adds and takes out, an axis a line (ADR
     * 0161); none when it keeps the editor's own.
     */
    members: Schema.optional(Schema.Array(Schema.String)),
    name: Schema.String,
    /**
     * A system component's parts a look styles (`root`, or a `data-slot`), `?` after those it may
     * leave out.
     */
    parts: Schema.optional(Schema.Array(Schema.String)),
    /** Each prop with its type: `size: "md" | "sm"`. */
    props: Schema.Array(Schema.String),
    /** The parts its children fill, by name (`*` the default), and how each lays them out. */
    slots: Schema.Array(Schema.String),
    /** The states a system component's look can be given for. */
    states: Schema.optional(Schema.Array(Schema.String)),
    /** How the product uses it (ADR 0015): when, when not and what instead, its defaults. */
    usage: Schema.optional(ComponentUsage),
    variants: Schema.Record(Schema.String, Schema.Array(Schema.String)),
  }),
}).annotateMerge(doing("read"));

export const DesignSystemTools = Toolkit.make(
  ScanDesignSystem,
  ReadDesignSystem,
  WriteDesignSystem,
  ListComponents,
  GetComponent
);

export const DesignSystemToolsLive = DesignSystemTools.toLayer(
  Effect.gen(function* () {
    const { project } = yield* makeLookup;
    const components = <A>(
      f: (service: ComponentService["Service"]) => Effect.Effect<A>
    ) => reported(project.use(Effect.flatMap(ComponentService, f)));
    const catalogue = components((c) => c.catalogue);

    const designSystem = <A, E extends { readonly message: string }>(
      f: (service: DesignSystemService["Service"]) => Effect.Effect<A, E>
    ) => reported(project.use(Effect.flatMap(DesignSystemService, f)));
    const patternsDo = <A, E extends { readonly message: string }>(
      f: (service: PatternService["Service"]) => Effect.Effect<A, E>
    ) => reported(project.use(Effect.flatMap(PatternService, f)));

    return DesignSystemTools.of({
      get_component: Effect.fn("EditorTools.get_component")(function* ({
        name,
      }) {
        const component = (yield* catalogue).find((c) => c.name === name);
        if (!component) {
          return yield* missing(
            `no component named ${name}; call ${TOOLS.list_components} to see what there is`
          );
        }
        const example = newInstance(component, makeIdGenerator());
        const system =
          component.importFrom === SYSTEM_FROM
            ? systemComponentOf(component.name)
            : undefined;
        const files = yield* components((c) => c.components);
        const file = system
          ? systemComponentsIn(files).find((c) => c.name === name)
          : undefined;
        const usage = files.find((c) => c.name === name)?.usage;
        const members = system ? memberLines(system, file) : [];
        return {
          ...(component.description !== undefined && {
            description: component.description,
          }),
          example: asJson(example),
          ...(system?.templatedItems && { items: ITEMS }),
          ...(system && {
            look: asJson(drawnLook(file ?? defaultLookOf(name))),
            parts: lookParts(system),
            states: system.states,
          }),
          ...(members.length > 0 && { members }),
          name: component.name,
          props: component.props.map(
            (prop) => `${prop.name}: ${typeText(prop.type)}`
          ),
          slots: component.slots.flatMap((slot) =>
            slot.holds === undefined
              ? []
              : [
                  `${slot.name}${slot.holds === "default" ? "*" : ""} (${slot.layout ?? "block"})`,
                ]
          ),
          ...(usage && { usage }),
          variants: component.variants,
        };
      }),

      list_components: Effect.fn("EditorTools.list_components")(function* ({
        match,
      }) {
        const needle = match?.toLowerCase();
        const matches = (name: string) =>
          !needle || name.toLowerCase().includes(needle);
        // What does not read is said beside the list, never left for the editor alone (UP-227).
        const problems = (yield* components((c) => c.list)).components
          .filter((e) => e.problem !== undefined && matches(e.file))
          .map((e) => `${e.file}: ${e.problem}`);
        return {
          components: (yield* catalogue)
            .filter((component) => matches(component.name))
            .map((component) => componentLine(component, { props: true })),
          ...(problems.length > 0 && { problems }),
        };
      }),

      read_design_system: Effect.fn("EditorTools.read_design_system")(
        function* ({ part }) {
          const state = yield* designSystem((d) => d.get);
          const patterns = yield* patternsDo((p) => p.patterns);
          // The sync's baselines are the tool's, and a write keeps them: an agent needs none.
          const read = {
            designMd: state.document?.text ?? null,
            designSystem: state.designSystem,
            findings: (state.document?.findings ?? [])
              .filter((f) => f.severity !== "info")
              .map(findingLine),
            patterns,
          };
          const problem = state.problem !== undefined && {
            problem: state.problem,
          };
          if (part === undefined) {
            return { ...summaryOf(read), ...problem };
          }
          const answer = partNamed(read, part);
          if ("refused" in answer) {
            return yield* missing(answer.refused);
          }
          const { designSystem: given, patterns: found, ...rest } = answer;
          return {
            ...rest,
            ...(given !== undefined && { designSystem: asJson(given) }),
            ...(found !== undefined && { patterns: asJson(found) }),
            ...(!rest.problem && problem),
          };
        }
      ),

      scan_design_system: Effect.fn("EditorTools.scan_design_system")(
        function* () {
          const found = yield* reported(
            project.use(Effect.flatMap(CodeSide, (c) => c.scan))
          );
          return {
            designSystem: asJson(found.designSystem),
            files: found.files,
            notes: found.notes,
          };
        }
      ),

      write_design_system: Effect.fn("EditorTools.write_design_system")(
        function* ({
          designMd,
          designSystem: input,
          edits: given,
          patterns: patternsGiven,
        }) {
          if (input !== undefined && given !== undefined) {
            return yield* missing(
              "give the whole design system or edits to it, not both"
            );
          }
          if (
            input === undefined &&
            given === undefined &&
            !designMd &&
            !patternsGiven?.length
          ) {
            return yield* missing(
              "nothing to save: give designSystem whole, edits to its tokens, designMd or patterns"
            );
          }
          const patterns =
            patternsGiven === undefined
              ? []
              : yield* decodePatterns(patternsGiven).pipe(
                  Effect.mapError(
                    (error) =>
                      new ToolFailure({
                        message: `a pattern is { name, when, decision: [{ if?, answer }], uses?, words?, do?, dont?, examples?: [{ page, caption }] }: ${error.message}`,
                      })
                  )
                );
          const edits =
            given === undefined
              ? undefined
              : yield* decodeEdits(given).pipe(
                  Effect.mapError(
                    (error) =>
                      new ToolFailure({
                        message: `edits are the editor's operations, as ${TOOLS.get_document_format} "design-system" gives them in part "edits": ${error.message}`,
                      })
                  )
                );
          const { findings } =
            input === undefined && edits === undefined && !designMd
              ? { findings: [] }
              : yield* designSystem((d) =>
                  input === undefined
                    ? d.change({ document: designMd, edits })
                    : d.write(input, designMd)
                );
          const { notes } =
            patterns.length === 0
              ? { notes: [] }
              : yield* patternsDo((p) => p.save(patterns));
          return {
            findings: findings.map(findingLine),
            ...(notes.length > 0 && { notes }),
            saved: true,
          };
        }
      ),
    });
  })
);
