/**
 * `/variations` (ADR 0021): takes on a thing of the canvas, made in working copies the server
 * prepares before the turn (`variation-rounds.ts`), each handed in by renaming it. The task
 * names the thing, its copies, what should vary, and the takes it has already, so a new round
 * makes takes unlike those. It plans the takes' directions first, and says how far each starts
 * from the thing: this design, a different layout, or a fresh start drawn from its content brief.
 */
import { componentOfDoc } from "@ultrapaint/contracts/components";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import {
  VARIATIONS_COMMAND,
  type VariationsTask,
} from "@ultrapaint/contracts/tasks";
import {
  TAKE_NAME_SEPARATOR,
  targetOfRef,
  type VariationSet,
  type VariationTarget,
} from "@ultrapaint/contracts/variations";
import { nodeLabel } from "@ultrapaint/design-document/tree";
import { plural } from "@ultrapaint/shared/text";
import { Effect } from "effect";
import { OpenProject } from "../../project.ts";
import { type RoundStart, VariationRounds } from "../variation-rounds.ts";
import { VariationsService } from "../variations.ts";
import type { AgentWays, ToolNames } from "./agent-ways.ts";
import { needsTools, taskFailure } from "./task-text.ts";

const COMMAND = VARIATIONS_COMMAND;

/** What a take of the thing is, by its kind (ADR 0021). */
const takeOfKind = (thing: DesignNode) => {
  switch (thing.type) {
    case "text":
      return "A take of a text is its words: change what it says, and nothing else of it.";
    case "image":
      return "A take of an image is another picture: one of the project's own (its assets), or one you can reach; change its src, and its alt to match.";
    default:
      return "A take is its subtree drawn another way, with the design system's components and tokens. Keep the ids of the nodes you keep.";
  }
};

/** The takes it has already, so that the new ones are unlike them. */
const madeBefore = (set: VariationSet | undefined) => {
  if (set === undefined) {
    return "";
  }
  const inUse = set.variations.find((v) => v.id === set.inUse);
  const others = set.variations.filter((v) => v.id !== set.inUse);
  const line = (v: { readonly name: string; readonly varied?: string }) =>
    `- ${v.name}${v.varied ? `: ${v.varied}` : ""}`;
  return `
It has variations already. ${inUse ? `In use: ${inUse.name}.` : "None is in use."} Made before:
${others.map(line).join("\n") || "- none"}
Make takes unlike these.
`;
};

/** The task's words that change with where the round starts from. */
interface StartWords {
  /** What a direction must differ in, from the others. */
  readonly directions: string;
  /** Step 1: what to do in a copy. */
  readonly edit: string;
  /** Where the takes start, with the brief; empty at this design. */
  readonly start: string;
  /** What a take is. */
  readonly take: string;
}

/** What a Fresh take keeps, when the brand alone is kept. */
const BRAND_ONLY = `Keep the brand: its colour tokens, its typeface and its logo. Spacing, radius, sizes and
density are free, values outside the design system allowed, and a control may be drawn from parts
instead of a component.
`;

/** The task's words at the round's distance and keep (ADR 0021). */
const startWords = (
  request: VariationsTask,
  started: RoundStart,
  node: string
): StartWords => {
  const brief = started.brief === null ? "" : `\n${started.brief}\n`;
  const layouts = "a different layout or a different thing leading it";
  switch (request.distance) {
    case "different":
      return {
        directions: layouts,
        edit: `Change node ${node} and what is inside it`,
        start: `
Start from: a different layout. Each take changes the layout and what leads it, what the eye
meets first, away from today's; one that only restyles today's design is not a take. The content
stays: every text, image, component and link below, the words as they are.
${brief}`,
        take: takeOfKind(started.thing),
      };
    case "fresh":
      return {
        directions: layouts,
        edit: `Draw what goes inside node ${node}`,
        start: `
Start from: a fresh start. Each copy holds node ${node} emptied: draw each take from empty, from
the content brief below, not from today's design. Do not read the original by any tool or file,
nor the picture (.page.png) and the brief (.page.md), wherever they are kept; the content brief is
all of it you need.
${brief}
Before the first take, write in the chat, in a line each, what the thing is for and who uses it.
Check each take against the brief: every text, image, component, link and state in it is there.
${request.keep === "brand" ? BRAND_ONLY : ""}`,
        take: `A take is the thing drawn from empty, inside node ${node}, whose id stays.`,
      };
    default:
      return {
        directions: "a different answer to what should vary",
        edit: `Change node ${node} and what is inside it`,
        start: "",
        take: takeOfKind(started.thing),
      };
  }
};

/** Where the thing is, as the task says it. */
const whereOf = (page: Page | null, doc: string) => {
  if (page !== null) {
    return `${page.route ?? page.file} (the page ${page.name}, canvas ${JSON.stringify(page.canvas)})`;
  }
  const component = componentOfDoc(doc);
  return component === null
    ? "the canvas, beside the pages"
    : `the component ${component}'s main tree`;
};

/** The task's text: the thing, what should vary, the takes it has, and its working copies. */
const taskText = ({
  request,
  set,
  started,
  target,
  tools,
}: {
  readonly request: VariationsTask;
  readonly set: VariationSet | undefined;
  readonly started: RoundStart;
  readonly target: VariationTarget;
  readonly tools: ToolNames;
}) => {
  const { copies, page, thing, whole } = started;
  const what = whole
    ? "the whole page"
    : `${nodeLabel(thing)} (node ${target.node})`;
  const named = `“Editorial${TAKE_NAME_SEPARATOR}Tone of the copy”`;
  const words = startWords(request, started, target.node);
  const within =
    request.keep === "brand" ? "in the brand" : "within the design system";
  return `<ultrapaint-task command="${COMMAND}">
Make ${plural(copies.length, "take")} on ${what}, in ${whereOf(page, target.doc)}: clearly
different takes, ${within}, for the user to choose from. They are kept as its
variations; the one in use stays as it is.
What should vary: ${request.vary || "you choose: what would make the most difference here"}
${madeBefore(set)}${words.start}
${words.take}

First plan ${plural(copies.length, "direction")}, one per take, each ${words.directions}, and name
each in a word or two; say them in the chat in a line each, then make the takes.

Each take has a working copy, ${page === null ? "a page holding it alone" : "a copy of the page"}, which the canvas does not show:
${copies.map((c, i) => `${i + 1}. ${c.file}`).join("\n")}

For each copy, one at a time, so the user can look at the first while you make the others:
1. ${words.edit}, in the copy, with ${tools.read_page} and ${tools.apply_operations},
   route the copy's file. Change nothing else of the copy, and nothing outside it: not the page
   itself.
2. Look at it with ${tools.get_screenshot} (route the copy's file, node ${target.node}) and fix what is off.
3. Hand it in: ${tools.rename_page} with route the copy's file and name its direction's name and
   what it varied, ${named}. That saves it as a variation and removes the copy.
End with one line per take: its name and what it varied.
</ultrapaint-task>`;
};

export const makeVariationTasks = Effect.fnUntraced(function* ({
  ways,
}: {
  readonly ways: AgentWays;
}) {
  const project = yield* OpenProject;

  const variations = (request: VariationsTask, thread: string | undefined) =>
    Effect.gen(function* () {
      const { tools } = ways;
      if (tools === null) {
        return yield* needsTools(COMMAND, "Making variations");
      }
      const target = targetOfRef(request.target);
      if (target === null) {
        return yield* taskFailure(
          COMMAND,
          `${request.target} names no node`,
          "Ask which element to vary."
        );
      }
      if (thread === undefined) {
        return yield* taskFailure(
          COMMAND,
          "variations are made in a chat of the editor's",
          "Tell the user to ask for them from the canvas."
        );
      }
      const started = yield* project.use(
        Effect.flatMap(VariationRounds, (rounds) =>
          rounds.start({
            count: request.count,
            distance: request.distance,
            keep: request.keep,
            target,
            thread,
            vary: request.vary,
          })
        )
      );
      const sets = yield* project.use(
        Effect.flatMap(VariationsService, (v) => v.sets(target.doc))
      );
      return taskText({
        request,
        set: sets[target.node],
        started,
        target,
        tools,
      });
    });

  return { variations };
});
