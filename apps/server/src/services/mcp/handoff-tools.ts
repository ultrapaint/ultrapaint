/**
 * The link between the designs and their code (ADR 0017), for agents in the editor and outside
 * it: what there is to implement, drafts and explorations last (ADR 0017), the task that
 * implements one, marking it implemented or kept as an exploration, writing down behaviour the
 * design cannot show or where the code departs from it, changing a component as its code now
 * draws it (ADR 0017), and bringing the code's tokens up to the design's (ADR 0013). One tool: every agent carries every tool's schema on every turn.
 */

import { ComponentChange } from "@ultrapaint/contracts/components";
import {
  componentNameOf,
  type ImplementationItem,
  isComponentTarget,
} from "@ultrapaint/contracts/implementation";
import type { PageList } from "@ultrapaint/contracts/pages";
import { baselineKey, conflictsByCase } from "@ultrapaint/contracts/sync";
import type { TokenWrite } from "@ultrapaint/contracts/tokens";
import { plural } from "@ultrapaint/shared/text";
import { systemComponentOf } from "@ultrapaint/system-components/catalogue";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { OpenProject } from "../../project.ts";
import { notAStyle } from "../component-files.ts";
import { ComponentService } from "../components.ts";
import { DesignSystemSyncService } from "../design-system-sync.ts";
import {
  type DesignTarget,
  DesignTargets,
  targetId,
} from "../design-targets.ts";
import { ImplementationService } from "../implementation.ts";
import { PagesService } from "../pages.ts";
import { codeDirection } from "../sync-readings.ts";
import { HANDOFF_ACTIONS, TOOLS } from "../threads/agent-ways.ts";
import { AgentTasks } from "../threads/tasks.ts";
import { makeBuildCheck } from "./build-check.ts";
import { makeLookup } from "./lookup.ts";
import {
  AnyObject,
  doing,
  missing,
  opt,
  reported,
  ToolFailure,
} from "./tool-helpers.ts";

const decodeChange = Schema.decodeUnknownEffect(ComponentChange);

/** The component a target names, `component:Button` or `Button`. */
const componentNamed = (target: string) => {
  const where = target.trim();
  return isComponentTarget(where) ? componentNameOf(where) : where;
};

const Handoff = Tool.make("handoff", {
  description:
    '"list": all; "read": target\'s task; "mark": target implemented by files ([]: no code draws it); "note": text on target (node), behaviour designs can\'t show, or plain where code departs; "change": component target by change {op,…}; "export"/"import": tokens to code/design, named or all changed; "check": page target vs build at url (or PNG).',
  failure: ToolFailure,
  parameters: Schema.Struct({
    action: Schema.Literals(HANDOFF_ACTIONS),
    canvas: opt(Schema.String),
    /** One change to a component's file (`ComponentChange`), which the task says the ops of. */
    change: opt(AnyObject),
    files: opt(Schema.Array(Schema.String)),
    /** A page's node, or a component's part. */
    node: opt(Schema.String),
    /** A note written as a plain comment, where the code departs from the design (UP-235). */
    plain: opt(Schema.Boolean),
    /** A page (URL or file), or a component as component:Button. */
    target: opt(Schema.String),
    text: opt(Schema.String),
    /** A theme the check reads the page in; every one of its views' by default. */
    theme: opt(Schema.String),
    /** Token names, `color-primary` or `color-primary@dark` for one theme. */
    tokens: opt(Schema.Array(Schema.String)),
    /** Where the build runs, or a PNG file of it (a check of pictures only). */
    url: opt(Schema.String),
    /** One of the page's widths the check reads it at; every one by default. */
    width: opt(Schema.Finite),
  }),
  success: Schema.Struct({
    /** A task's pictures of its design, or a check's side by side, each answered as an image (`route.ts`). */
    pictures: opt(Schema.Array(Schema.Uint8Array)),
    text: Schema.String,
  }),
}).annotateMerge(doing("destructive"));

/** A design's line in the list: what it is, where it stands, and what implements it. */
const lineOf = (item: ImplementationItem) => {
  const changed = [
    item.designChanged ? "the design changed" : null,
    item.codeChanged
      ? `the code changed (${item.changedFiles.join(", ")})`
      : null,
  ].filter(Boolean);
  const status =
    item.status === "changed" ? `changed: ${changed.join(", ")}` : item.status;
  const files = item.files.length > 0 ? ` → ${item.files.join(", ")}` : "";
  const tokens = item.tokens
    ? `; tokens waiting for the code: ${item.tokens.join(", ")}`
    : "";
  return `- ${item.target} (${item.name}): ${status}${files}${tokens}`;
};

/**
 * Designs' lines, under the canvas of each page when the project has several (UP-234): the
 * heading is what an agent passes as `canvas` with the target, which a page of another canvas
 * may answer to as well (`home.page.json`). The components, which are no canvas's, come last.
 */
const linesOf = (items: readonly ImplementationItem[], pageList: PageList) => {
  if (pageList.canvases.length <= 1) {
    return items.map(lineOf);
  }
  const canvasOfPage = new Map(pageList.pages.map((p) => [p.id, p.canvas]));
  const groups = [
    ...pageList.canvases.map((c) => ({
      heading: `Canvas ${JSON.stringify(c.id)} (${c.name}):`,
      items: items.filter(
        (i) => i.kind === "page" && canvasOfPage.get(i.target) === c.id
      ),
    })),
    {
      heading: "Components:",
      items: items.filter((i) => i.kind === "component"),
    },
  ];
  return groups.flatMap(({ heading, items: inGroup }) =>
    inGroup.length === 0 ? [] : [heading, ...inGroup.map(lineOf)]
  );
};

/** How many designs are drafts, as the list's last line counts them: `2 pages and 1 component`. */
const draftsCounted = (drafts: readonly ImplementationItem[]) => {
  const pages = drafts.filter((i) => i.kind === "page").length;
  const components = drafts.length - pages;
  return [
    pages > 0 ? plural(pages, "page") : null,
    components > 0 ? plural(components, "component") : null,
  ]
    .filter(Boolean)
    .join(" and ");
};

/**
 * What there is to implement (UP-234): the designs marked ready, implemented or changed, then
 * the drafts nobody marked ready, which `read` gives the task of all the same, then the pages
 * kept as explorations, which no code is meant to draw (ADR 0017), and how to read one. A
 * project with no pages says so, rather than an empty list an agent takes for a failure.
 */
const listText = (items: readonly ImplementationItem[], pageList: PageList) => {
  if (items.length === 0) {
    return "Nothing to implement yet: the project has no pages.";
  }
  const listedLast = new Set(["draft", "exploration"]);
  const shown = items.filter((i) => !listedLast.has(i.status));
  const drafts = items.filter((i) => i.status === "draft");
  const explorations = items.filter((i) => i.status === "exploration");
  const read =
    pageList.canvases.length > 1
      ? 'with action "read", its target and its canvas.'
      : 'with action "read" and its target.';
  const last = [
    drafts.length > 0
      ? `${draftsCounted(drafts)} ${drafts.length === 1 ? "is a draft" : "are drafts"}, ${shown.length === 0 ? "none" : "not"} marked ready`
      : null,
    explorations.length > 0
      ? `${explorations.length === 1 ? "1 page is an exploration" : `${explorations.length} pages are explorations`}, which no code is meant to draw`
      : null,
    `read one ${read}`,
  ]
    .filter((part) => part !== null)
    .join("; ");
  const groups = [shown, drafts, explorations].filter((g) => g.length > 0);
  return [
    ...groups.flatMap((group, i) => [
      ...(i > 0 ? [""] : []),
      ...linesOf(group, pageList),
    ]),
    last.charAt(0).toUpperCase() + last.slice(1),
  ].join("\n");
};

/**
 * Every change an export made, file by file, so that an agent can check it and undo it from git
 * (ADR 0013): `styles/app.css: color-panel var(--gray-200) → var(--gray-300), text-hero 2rem →
 * 3rem.`, and the tokens it left as they were.
 */
const writtenLines = (writes: readonly TokenWrite[]): string[] => {
  const byFile = new Map<string, string[]>();
  const kept: string[] = [];
  const nowhere: string[] = [];
  for (const w of writes) {
    const token = baselineKey(w.name, w.theme);
    if (w.file === undefined) {
      nowhere.push(token);
      continue;
    }
    if (w.does === "none") {
      kept.push(token);
      continue;
    }
    const entry = {
      add: `${token} added as ${w.to}`,
      change: `${token} ${w.from} → ${w.to}`,
      remove: `${token} taken out (was ${w.from})`,
    }[w.does];
    byFile.set(w.file, [...(byFile.get(w.file) ?? []), entry]);
  }
  return [
    ...[...byFile].map(([file, entries]) => `${file}: ${entries.join(", ")}.`),
    ...(kept.length > 0
      ? [`Already the design's value, nothing written: ${kept.join(", ")}.`]
      : []),
    ...(nowhere.length > 0
      ? [
          `Not written, as no stylesheet of the repository is read for the preview to take them: ${nowhere.join(", ")}.`,
        ]
      : []),
  ];
};

export const HandoffTools = Toolkit.make(Handoff);

export const HandoffToolsLive = HandoffTools.toLayer(
  Effect.gen(function* () {
    const project = yield* OpenProject;
    const implementation = project.service(ImplementationService);
    const designTargets = project.service(DesignTargets);
    const components = project.service(ComponentService);
    const pages = project.service(PagesService);
    const tasks = yield* AgentTasks;
    const sync = yield* DesignSystemSyncService;
    const check = yield* makeBuildCheck;
    const { readable, withheld } = yield* makeLookup;

    /** The design an agent named, by the one rule for design targets. */
    const targetOf = Effect.fnUntraced(function* (
      target: string | undefined,
      canvas: string | undefined
    ) {
      if (!target) {
        return yield* missing("say which design with target");
      }
      return yield* reported(designTargets((d) => d.resolve(target, canvas)));
    });

    const list = Effect.gen(function* () {
      const { items } = yield* reported(implementation((s) => s.list));
      const pageList = yield* reported(pages((p) => p.list));
      return { text: listText(items, pageList) };
    });

    /**
     * The task that implements a design, or why there is none, in the failure's own words. A
     * page's canvas goes with its id: a page of another canvas may answer to it (UP-234).
     */
    const read = Effect.fnUntraced(function* (design: DesignTarget) {
      // Its task carries the design's tree and pictures: a Fresh round's chat gets neither (ADR 0021).
      if (design._tag === "Page") {
        yield* readable({ doc: design.page.id, file: design.page.file });
      }
      return yield* tasks
        .task(
          {
            _tag: "Implement",
            target: targetId(design),
            ...(design._tag === "Page" && { canvas: design.page.canvas }),
          },
          // Asked over MCP: the agent has the tools.
          { tools: true, withheld: yield* withheld }
        )
        .pipe(
          Effect.map(({ pictures, text }) => ({ pictures, text })),
          Effect.catchTag("TaskFailure", (failure) => missing(failure.message))
        );
    });

    /**
     * A design marked implemented by the files that draw it, or, with no files, a page kept as an
     * exploration, which no code draws (ADR 0017). Files left out are refused: no judgement was
     * said.
     */
    const mark = Effect.fnUntraced(function* (
      id: string,
      files: readonly string[] | undefined
    ) {
      if (!files) {
        return yield* missing(
          "name the files that implement it in files, repository-relative or name:path in another code source, or files [] where no code draws it"
        );
      }
      const item = yield* reported(
        files.length === 0
          ? implementation((s) => s.setExploration(id, true))
          : // What an agent marks has to draw as designed: no token of it waiting for the code.
            implementation((s) => s.mark(id, files, true))
      );
      return { text: lineOf(item) };
    });

    /**
     * A behaviour note on a page or one of its nodes, or on a component (a part of it, named as
     * the node): what the code must do that a design cannot show. `plain` writes a plain comment
     * on a page instead, where the code departs from the design (UP-235).
     */
    const note = Effect.fnUntraced(function* (
      target: DesignTarget,
      node: string | undefined,
      text: string | undefined,
      plain: boolean | undefined
    ) {
      if (!text) {
        return yield* missing(
          plain
            ? "say in text what the code does instead, and why"
            : "say in text what the code must do"
        );
      }
      const added = yield* reported(
        designTargets((d) =>
          d.addNote(target, text, {
            ...(node !== undefined && { node }),
            ...(plain !== undefined && { plain }),
          })
        )
      );
      const on =
        target._tag === "Component" ? target.component.name : target.page.file;
      const where = added.nodeId ?? added.element;
      return {
        text: `${plain ? "Commented" : "Noted"} on ${on}${where ? ` (${where})` : ""}.`,
      };
    });

    /**
     * The component a change names: a system component whether it has a file or not, its first
     * change starting it (UP-227), else one with a file.
     */
    const changedName = Effect.fnUntraced(function* (
      target: string | undefined,
      canvas: string | undefined
    ) {
      const system = target && systemComponentOf(componentNamed(target));
      if (system) {
        return system.name;
      }
      const named = yield* targetOf(target, canvas);
      if (named._tag !== "Component") {
        return yield* missing(
          `a page changes through ${TOOLS.apply_operations}: change takes a component (target component:<Name>)`
        );
      }
      return named.component.name;
    });

    /**
     * One change to a component's file (ADR 0017), made through `ComponentService.change` as the
     * editor makes it: a property or a member renamed or taken out follows into every
     * instance's props, in one undo step; a system component with no file has it started from
     * its default look in that step (UP-227). A page changes through its own tool.
     */
    const change = Effect.fnUntraced(function* (
      target: string | undefined,
      canvas: string | undefined,
      given: unknown
    ) {
      const name = yield* changedName(target, canvas);
      if (given === undefined) {
        return yield* missing(
          "say the change in change: one {op, …} of the component"
        );
      }
      // A style read as a change drops a field it does not know: say so instead (ADR 0015).
      const { op, style } = (
        typeof given === "object" && given !== null ? given : {}
      ) as { op?: unknown; style?: unknown };
      const refused = op === "setStyle" ? notAStyle(name, style) : undefined;
      if (refused !== undefined) {
        return yield* new ToolFailure({ message: `style: ${refused}` });
      }
      const made = yield* decodeChange(given).pipe(
        Effect.mapError(
          (error) =>
            new ToolFailure({
              message: `change is no component change: ${error.message}`,
            })
        )
      );
      const { file } = yield* reported(components((c) => c.change(name, made)));
      // A look whose file did not read takes a change that adds no problem: say what is left.
      const { components: entries } = yield* reported(
        components((c) => c.list)
      );
      const left = entries.find((e) => e.file === file)?.problem;
      return {
        text: left
          ? `Changed ${name}; its file still does not read: ${left}`
          : `Changed ${name}.`,
      };
    });

    /**
     * The code's token values brought up to the design's, or the code's taken into the design (ADR
     * 0028): the tokens named, conflicts among them included, or what changed on one side alone.
     */
    const tokensTo = Effect.fnUntraced(function* (
      direction: "export" | "import",
      names: readonly string[]
    ) {
      const comparison = yield* reported(sync.tokens("code"));
      if (!comparison) {
        return yield* missing(
          "there is no design system yet to compare the code with: Sync makes one"
        );
      }
      const { decisions, left, unknown } = codeDirection(
        comparison.diffs,
        direction,
        names
      );
      if (unknown.length > 0) {
        return yield* missing(
          `neither the design system nor the code has ${unknown.join(", ")}`
        );
      }
      const { files, writes, written } = yield* reported(
        sync.apply("code", decisions, direction, names)
      );
      const done = direction === "export" ? "to the code" : "into the design";
      const lines = [
        written === 0
          ? `Nothing to bring ${done}.`
          : `${plural(written, "token value")} brought ${done}${files.length > 0 ? `: ${files.join(", ")}` : ""}.`,
        ...writtenLines(writes ?? []),
      ];
      // What the reading noted of a token brought over, such as its being declared twice
      // (ADR 0013): a note about one token starts with its name (`TokenSource.notes`).
      const moved = new Set(
        comparison.diffs
          .filter((d) =>
            names.length > 0
              ? names.includes(d.name) ||
                names.includes(baselineKey(d.name, d.theme))
              : d.outcome === "source-behind"
          )
          .map((d) => d.name)
      );
      const noted = comparison.notes.filter((line) =>
        [...moved].some((token) => line.startsWith(`${token} `))
      );
      if (direction === "export" && written > 0 && noted.length > 0) {
        lines.push(...noted);
      }
      if (left.length > 0) {
        lines.push(
          `Left for the user: ${conflictsByCase(left)
            .map(
              ({ conflicts, said }) =>
                `${conflicts
                  .map(
                    (d) =>
                      `${baselineKey(d.name, d.theme)} (code ${d.source ?? "none"}, design ${d.design ?? "none"})`
                  )
                  .join(", ")} ${said}`
            )
            .join(
              "; "
            )}. Ask which value to keep, then export or import them by name.`
        );
      }
      return { text: lines.join(" ") };
    });

    return HandoffTools.of({
      handoff: Effect.fn("EditorTools.handoff")(function* ({
        action,
        canvas,
        change: given,
        files,
        node,
        plain,
        target,
        text,
        theme,
        tokens,
        url,
        width,
      }) {
        if (action === "list") {
          return yield* list;
        }
        if (action === "check") {
          return yield* check({ canvas, target, theme, url, width });
        }
        if (action === "export" || action === "import") {
          return yield* tokensTo(action, tokens ?? []);
        }
        if (action === "change") {
          return yield* change(target, canvas, given);
        }
        const named = yield* targetOf(target, canvas);
        if (action === "read") {
          return yield* read(named);
        }
        if (action === "mark") {
          return yield* mark(targetId(named), files);
        }
        return yield* note(named, node, text, plain);
      }),
    });
  })
);
