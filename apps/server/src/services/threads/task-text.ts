/**
 * What every task is written with (`tasks.ts`): what the user adds, why a request cannot be a
 * task, and the formats an agent writes without the editor's tools.
 */
import { DesignSystem } from "@ultrapaint/contracts/design-system";
import { DesignSystemEdit } from "@ultrapaint/contracts/design-system-edit";
import { type DesignNode, PageDocument } from "@ultrapaint/contracts/document";
import { outlineOf } from "@ultrapaint/design-document/tree";
import { Schema } from "effect";
import { compactSchema } from "./compact-schema.ts";

/**
 * What a token's line adds when the code declares it outside `@theme` (ADR 0152): it has no
 * utility class, and an export changes it where it is.
 */
export const variableOnlyNote = (d: { readonly variableOnly?: boolean }) =>
  d.variableOnly
    ? ", declared outside @theme, so it has no utility class (moving it into @theme is the developer's call)"
    : "";

/**
 * Why a request cannot be a task: what it names is not there, or it needs what this server or
 * project does not have. `message` reads after "but" in a sentence and on its own as a tool's
 * answer (`there is no canvas "nowhere"; the canvases are …`). `next` is what an agent the user
 * asked tells them; a failure without one (no project open) is not the user's to mend.
 */
export class TaskFailure extends Schema.TaggedError<TaskFailure>()(
  "TaskFailure",
  {
    /** The slash command the request is, without its slash: `implement`. */
    command: Schema.String,
    message: Schema.String,
    next: Schema.optional(Schema.String),
  }
) {}

/** A failure of a task's own: what the user ran cannot be done as asked, and what to tell them. */
export const taskFailure = (command: string, message: string, next: string) =>
  new TaskFailure({ command, message, next });

/** A task that works only through the editor's MCP server, on a server started without it. */
export const needsTools = (
  command: string,
  what: string,
  next = "Tell the user to start it with MCP on, and stop."
) =>
  taskFailure(
    command,
    `${what} works through the editor's MCP server, and the server was started without it`,
    next
  );

/** A text worked out the first time it is asked for, and kept: a schema is long to walk. */
const once = (make: () => string) => {
  let made: string | undefined;
  return () => {
    made ??= make();
    return made;
  };
};

/** The design system's schema, for an agent that has to write the file without the tools. */
export const designSystemSchema = once(() =>
  JSON.stringify(compactSchema(Schema.toJsonSchemaDocument(DesignSystem)))
);

/**
 * The editor's operations on the design system's tokens (ADR 0045), as `write_design_system`
 * takes them in `edits` (UP-238).
 */
export const designSystemEditsSchema = once(() =>
  JSON.stringify(
    compactSchema(Schema.toJsonSchemaDocument(Schema.Array(DesignSystemEdit)))
  )
);

/** The page format's schema, for agents. */
export const pageSchema = once(() =>
  JSON.stringify(compactSchema(Schema.toJsonSchemaDocument(PageDocument)))
);

/**
 * Past this many characters of compact JSON, a tree is given as its outline, and a part of the
 * design system as its groups (UP-238).
 */
export const WHOLE_LIMIT = 40_000;
/** How deep the outline of a tree too big to give whole goes. */
export const OUTLINE_DEPTH = 3;

/**
 * A tree of a design as an agent reads it, a task or `read_page` alike: whole while its compact
 * JSON fits, else its outline `OUTLINE_DEPTH` levels down (a node there counts its children), to
 * be read a part at a time; `depth` asks for an outline that deep. `outlined` says which it is.
 */
export const treeForAgent = (
  tree: DesignNode,
  depth?: number
): { readonly outlined: boolean; readonly tree: DesignNode } => {
  if (depth !== undefined) {
    return { outlined: true, tree: outlineOf(tree, Math.floor(depth)) };
  }
  return JSON.stringify(tree).length > WHOLE_LIMIT
    ? { outlined: true, tree: outlineOf(tree, OUTLINE_DEPTH) }
    : { outlined: false, tree };
};

/**
 * The situations most products meet on more than one screen (ADR 0194): what an agent writing a
 * product's patterns looks for, keeping those the product meets.
 */
const COMMON_SITUATIONS = `removing something; making something new from a list; editing a
   record (in place, in a panel, in a dialog, on its own page); a form that saves (on Save or as it
   changes, when it checks what was typed, where an error shows); telling a result (a toast, a line
   in place, a banner); something loading, or failing to load; an empty list (nothing yet, nothing
   found); a long job; picking the surface a task opens in (a menu, a popover, a dialog, a sheet, a
   page); a row's actions; several things selected and acted on; leaving with changes not saved.`;

/**
 * How an agent writes a product's patterns (ADR 0194), for `/patterns` and `/init`: the
 * situations to look for, the decision read from what the product does, the forks asked.
 */
export const patternsSteps = ({
  askUser,
  read,
  save,
}: {
  readonly askUser: string;
  readonly read: string;
  readonly save: string;
}) => `a. Read the design system and the patterns there are already (${read}), the pages of the designs,
   and how the application's screens behave in the code.
b. Find the situations this product meets on more than one screen. Look for these, and keep only
   those it meets: ${COMMON_SITUATIONS}
c. For each, the decision the product takes, read from what its screens and code already do: the
   cases in order, each keyed on what about the task decides (can it be undone, how much attention
   it needs, how long it takes, how many things). Where its screens disagree, or you cannot tell,
   ask the user ${askUser}, a few at a time: which of the two ways the product takes. Never ask
   what the design skill already decides for any product.
d. Write each as the product does it: its components as the Library names them, its own words
   (the labels and messages it says), a few Do and Don't lines, and as examples the pages that
   show it, in the order its flow goes. A rule that holds for any product needs no pattern of its
   own unless the product applies it with its own parts.
e. Save them ${save}. Move out of DESIGN.md what only says how the product behaves in one of
   these situations: it keeps the values and what each variant is for.`;

/** What the user typed after the command's argument, passed on as it is. */
export const userAdds = (extra: string | undefined) =>
  extra ? `\nThe user adds:\n${extra}\n` : "";

/**
 * How an agent writes DESIGN.md (ADR 0027): the open format's sections in its order, with Content
 * added (ADR 0067), and what goes in each. Every task that has an agent write the document says this, in these words.
 */
export const DESIGN_MD_GUIDE = `DESIGN.md is the design system in the open format (github.com/google-labs-code/design.md), at the
root of the repository, where every agent and person reads it, in the editor or not. Its front
matter's token groups (colors, typography, rounded, spacing) are filled in from the design system:
what you write is the prose. The body is these \`##\` sections, in this order (Content is this tool's,
added to the format's eight); leave one out only when there is nothing to say:
   - Overview: what the product is and for whom, its voice and tone, and its look as a specific
     reference rather than adjectives ("a printed lecture handout", not "clean and modern"): its
     character, in the user's words where they gave them, and its dials in one line (temperature,
     density, shape, accent).
   - Colors: what each colour is for, named as its token ({colors.primary}), and how dark mode
     differs.
   - Typography: the families, which text style ({typography.heading-xl}) is for what, and the
     size and line height each steps to at a breakpoint (the front matter holds its own alone).
   - Layout: the grid, the spacing scale, how much room things get, the breakpoints.
   - Elevation & Depth: how layers are told apart: surfaces, shadows, borders.
   - Shapes: the radii ({rounded.md}) and where each goes.
   - Components: which component to use for what, and what each variant is for. How the product
     behaves in a situation it meets on several screens (what asks before acting, where a result
     is said, how a form saves) is a pattern's, kept apart, not this section's.
   - Content: what the product chose for its words, taken from the copy it already has: how they
     sound beyond the tone in Overview, the one name of each thing and the words never used for
     it, its formats (dates, numbers, money).
   - Do's and Don'ts: the rules, short and specific, what to avoid among them.
   Short and specific: a named reference carries more than a list of adjectives. It holds what this
   product chose (its values, which variant, which of two allowed ways, and why), never a rule that
   holds for any product (one primary action, a tooltip on an icon button, what an empty state
   says): that rule is the design skill's, and copied here it loses its condition and outranks it.`;
