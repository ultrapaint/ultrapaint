/**
 * The tools that read and change design documents: a page, the loose nodes beside the pages or
 * an app component's tree (UP-230), the format they are written in, the operations that change
 * them as the editor does, one undo step at a time, and the focus that shows the user where an
 * agent works.
 */
import { Json } from "@ultrapaint/contracts/base";
import { frameThemeOf } from "@ultrapaint/contracts/canvas-layout";
import { type Catalogue, metaOf } from "@ultrapaint/contracts/catalogue";
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import { type DesignNode, DocOp } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import { themesOf } from "@ultrapaint/contracts/themes";
import { breakpointsOf } from "@ultrapaint/design-document/breakpoints";
import { fillIds } from "@ultrapaint/design-document/ids";
import { inertFields } from "@ultrapaint/design-document/inert-fields";
import { drawnLayerOf } from "@ultrapaint/design-document/instance-layers";
import { type Found, touchedBy } from "@ultrapaint/design-document/ops";
import { outlineText } from "@ultrapaint/design-document/outline";
import { wrapperWarning } from "@ultrapaint/design-document/page-root";
import { fillWarnings } from "@ultrapaint/design-document/sizing";
import { runsDropped } from "@ultrapaint/design-document/text-runs";
import { styleOverrides } from "@ultrapaint/design-document/text-styles";
import {
  canvasDocOf,
  childrenOf,
  findNode,
  walk,
} from "@ultrapaint/design-document/tree";
import { valueMatcher } from "@ultrapaint/design-document/value-matches";
import { formatNodeRef } from "@ultrapaint/shared/node-ref";
import { Effect, Predicate, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { EventBus } from "../../events.ts";
import { ComponentService } from "../components.ts";
import { DesignSystemService } from "../design-system.ts";
import { DocumentService } from "../documents.ts";
import { PagesService } from "../pages.ts";
import { refusedAt } from "../refused-at.ts";
import { ProjectStyleSystem } from "../style-system.ts";
import {
  OUTLINE_DEPTH,
  treeForAgent,
  WHOLE_LIMIT,
} from "../threads/task-text.ts";
import { VariationsService } from "../variations.ts";
import { variationHash } from "../variations-file.ts";
import { CallingThread } from "./access.ts";
import { type FilterInput, makeDesignFilter } from "./design-filter.ts";
import { formatIndex, formatParts } from "./document-format.ts";
import {
  componentRefOf,
  type Given,
  makeLookup,
  nodeIdOf,
  type VariationAt,
  type Where,
} from "./lookup.ts";
import { makeSourcePageLookup } from "./source-page-lookup.ts";
import {
  AnyObject,
  asJson,
  doing,
  missing,
  opt,
  reported,
  ToolFailure,
  within,
} from "./tool-helpers.ts";
import { headingOf, headingRoom, roomForResults } from "./tool-text.ts";

const decodeOps = Schema.decodeUnknownEffect(Schema.Array(DocOp));

/**
 * Sibling nodes of a page made an app component, an instance of it in their place, as the
 * editor's Make component does (UP-230): a call of its own, which is its own undo step.
 */
const MakeComponent = Schema.Struct({
  ids: Schema.NonEmptyArray(Schema.String),
  name: Schema.String,
  op: Schema.Literal("makeComponent"),
});
const decodeMake = Schema.decodeUnknownEffect(MakeComponent);

/** The operations' refusal, each placed by the operation's place in `ops` and its node's id. */
const refusedOps = (raw: readonly unknown[]) => (error: Schema.SchemaError) =>
  new ToolFailure({
    message: `the operations are not valid: ${refusedAt(error, raw, "ops")}`,
  });

/** A field that names a node: a reference read as its node's id, anything else as it is. */
const idIn = (value: unknown): unknown =>
  typeof value === "string" ? nodeIdOf(value) : value;

/**
 * An operation with the node references in the fields that name a node (`id`, `parent`, `ids`)
 * read as their ids. Only those: a link, a text or a prop may hold a `#` that is the user's
 * content, `https://example.com/docs#intro` or `/pricing#faq`, and is kept as it is.
 */
const nodeRefsToIds = (op: unknown): unknown => {
  if (!Predicate.isObject(op)) {
    return op;
  }
  const fields = { ...op };
  for (const key of ["id", "parent"] as const) {
    if (key in fields) {
      fields[key] = idIn(fields[key]);
    }
  }
  if (Array.isArray(fields.ids)) {
    fields.ids = fields.ids.map(idIn);
  }
  return fields;
};

/** Past this many, `apply_operations` says how many more warnings, or ignored fields, there are. */
const MAX_WARNINGS = 12;

/** The first `MAX_WARNINGS` of a list, and a line saying how many more there are. */
const capped = <A>(items: readonly A[]): (A | string)[] =>
  items.length > MAX_WARNINGS
    ? [
        ...items.slice(0, MAX_WARNINGS),
        `and ${items.length - MAX_WARNINGS} more`,
      ]
    : [...items];

/**
 * The system components' instances the call touched that it set in a variant member their look
 * does not offer (ADR 0015): one it takes out, or one the product has that the look has not added
 * yet, which an agent adds to the look rather than placing by hand.
 */
const memberWarnings = (
  root: DesignNode,
  catalogue: Catalogue,
  touched: readonly string[]
): string[] =>
  touched.flatMap((id) => {
    const node = findNode(root, id);
    if (node?.type !== "instance" || node.from !== SYSTEM_FROM) {
      return [];
    }
    const meta = metaOf(catalogue, node);
    return Object.entries(meta?.variants ?? {}).flatMap(([axis, members]) => {
      const value = node.props?.[axis];
      return typeof value === "string" && !members.includes(value)
        ? [
            `${id}: ${node.component}'s ${axis} offers no ${value}; its members are ${members.join(", ")}. A member of the product's own is added to its look first, through handoff's change: {op:"addMember", axis:${JSON.stringify(axis)}, member:${JSON.stringify(value)}}`,
          ]
        : [];
    });
  });

/**
 * What an agent is told of a page after its edit: a wrapper the page does not need, fills with
 * no room, the styled texts the call gave a size or line height of their own (ADR 0013), then
 * the instances it set in a member their look does not offer (ADR 0015).
 */
const warningsOf = (
  root: DesignNode,
  catalogue: Catalogue,
  found: readonly Found[],
  touched: readonly string[]
): string[] => {
  const wrapper = wrapperWarning(root);
  return [
    ...(wrapper === null ? [] : [wrapper]),
    ...[
      ...fillWarnings(root, catalogue),
      ...styleOverrides(found, root),
      ...runsDropped(found, root),
    ].map((w) => `${w.nodeId}: ${w.message}`),
    ...memberWarnings(root, catalogue, touched),
  ];
};

/** A field of a node holding the value `read_page` matched. */
const Match = Schema.Struct({
  field: Schema.String,
  /** A near hit: the value of the token matched, which the field's own is near. */
  near: Schema.optional(Schema.String),
  /** Its reference: page and node (`/orders#c_1`, `canvas#c_1` beside the pages). */
  node: Schema.String,
  /** For a value that names a token: what it comes to in the default theme. */
  resolves: Schema.optional(Schema.String),
  value: Schema.Union([Schema.String, Schema.Number]),
});

export const ReadPage = Tool.make("read_page", {
  description:
    'A page\'s outline, a line a node (id, type or component, name, words), and hash for apply_operations. With every field: node (it and all inside), full (the page), depth (levels). /orders#c_8x2k1q names page and node. variation: an unused one. match ($token, CSS or px): the nodes holding it. filter: what a jq program gives of {file, route, name, root}: .root|..|objects|select(.component=="Button").id. Without route, both read every page.',
  failure: ToolFailure,
  parameters: Schema.Struct({
    /** Needed only when the URL is a page in more than one canvas. */
    canvas: opt(Schema.String),
    /** Levels below the node or the root shown; a node at the last keeps a count of its children. */
    depth: opt(within(0, 50)),
    /** A jq program run on the page, or on every page `match` searches without `route`. */
    filter: opt(Schema.String),
    /** The whole tree with every field, rather than its outline. */
    full: opt(Schema.Boolean),
    /** A value: the nodes holding it rather than a tree, on every page and beside them without `route`. */
    match: opt(Schema.String),
    /** Only this node and what is inside it: a big page costs less to read in parts. */
    node: opt(Schema.String),
    /** Needed without `match` and `filter`. */
    route: opt(Schema.String),
    /** A variation not in use, read instead of the page (ADR 0003): by name, `<node>/<name>` for one of two. */
    variation: opt(Schema.String),
  }),
  success: Schema.Struct({
    /** What an outline leaves out, or a tree too big to give whole. */
    cut: Schema.optional(Schema.String),
    document: Schema.optional(Json),
    file: Schema.optional(Schema.String),
    /** What `filter` gave of each page it found something on, as compact JSON; `more` did not fit. */
    filtered: Schema.optional(
      Schema.Array(
        Schema.Struct({
          file: Schema.String,
          hash: Schema.String,
          outputs: Schema.Array(Schema.String),
          variation: Schema.optional(Schema.String),
        })
      )
    ),
    hash: Schema.optional(Schema.String),
    /** The nodes holding the value matched, page by page; past twelve, `more` counts the rest. */
    matches: Schema.optional(Schema.Array(Match)),
    more: Schema.optional(Schema.Number),
    /** The tree a line a node (`outlineText`), unless a node, `full` or `depth` was asked for. */
    outline: Schema.optional(Schema.String),
    /** What `filter` ran on, in words. */
    searched: Schema.optional(Schema.String),
    /**
     * The files of the canvas's pages a match or a filter could not read, or may not (a Fresh
     * round's original, in its chat), and so did not search.
     */
    skipped: Schema.optional(Schema.Array(Schema.String)),
    /** The theme the page is drawn in (ADR 0011): its own, else its canvas's; absent for none. */
    theme: Schema.optional(Schema.String),
    /** The name of the variation not in use the tree is of. */
    variation: Schema.optional(Schema.String),
    /** The page's views, each with the theme it is drawn in when one is named. */
    views: Schema.optional(
      Schema.Array(
        Schema.Struct({
          id: Schema.String,
          theme: Schema.optional(Schema.String),
          width: Schema.Number,
        })
      )
    ),
  }),
}).annotateMerge(doing("read"));

const ReadCanvas = Tool.make("read_canvas", {
  description:
    "The loose nodes of a canvas, beside its pages, not in one, with x and y; change them with apply_operations, loose: true.",
  failure: ToolFailure,
  parameters: Schema.Struct({ canvas: opt(Schema.String) }),
  success: Schema.Struct({ hash: Schema.String, nodes: Json }),
}).annotateMerge(doing("read"));

export const GetDocumentFormat = Tool.make("get_document_format", {
  description:
    'How a page, or with kind "design-system" design-system.json, is written and maps to code, by parts; part: their JSON Schema.',
  failure: ToolFailure,
  parameters: Schema.Struct({
    kind: opt(Schema.Literals(["page", "design-system"])),
    /** A part by the name the index gives it, or several with commas. */
    part: opt(Schema.String),
  }),
  success: Schema.Struct({
    /** The parts and the fields of each, when none was asked for. */
    index: Schema.optional(Schema.String),
    rules: Schema.optional(Schema.String),
    /** Each part asked for, by its name. */
    schemas: Schema.optional(Schema.Record(Schema.String, Json)),
  }),
}).annotateMerge(doing("read"));

const ApplyOperations = Tool.make("apply_operations", {
  description: `Change a page (loose: true the nodes beside it; component:<Name> an app component's tree; variation: one not in use) as one undo step. ops in order, by id or reference:
{op:"insert", parent, index?, node}: parent null at the top; node may leave out ids
{op:"remove", id}
{op:"move", id, parent, index?}: index among siblings without it
{op:"update", id, set:{field: value}}: null removes; a group, row or column may change "type"
{op:"setProps", id, props:{name: value}}: null removes
(both take at:"md": that breakpoint up)
{op:"wrap", ids, type:"row"|"column"|"group"}, {op:"unwrap", id}, {op:"duplicate", id}
{op:"replace", ids, node}
{op:"makeComponent", ids, name}, alone: siblings made an app component
{op:"combine", ids, operation}: sibling vectors by union, subtract, intersect or exclude; {op:"flatten"|"cornersFromCurves", id}
"inst/layer" is a layer of an app instance: update, setProps, remove (hides) override that instance alone
Inserting into an instance showing "text" puts that text first. Numbers are pixels, "$name" a token, else CSS. Size an instance with width, height, padding, never className. expectedHash (read_page's) refuses a changed page. "copies": ids it had to change.`,
  failure: ToolFailure,
  parameters: Schema.Struct({
    /** Needed only when the project has several canvases. */
    canvas: opt(Schema.String),
    /** The hash read_page answered with; the call is refused if the page changed since. */
    expectedHash: opt(Schema.String),
    /** What the undo menu calls it. */
    label: opt(Schema.String),
    /** Work on the loose nodes placed on the canvas beside the pages, instead of a page. */
    loose: opt(Schema.Boolean),
    /** Checked once the ids a new node leaves out are filled in. */
    ops: Schema.Array(AnyObject),
    /** URL or file of the page; leave out with `loose: true`. */
    route: opt(Schema.String),
    /** A variation not in use, changed instead of the page, the one in use left in use (ADR 0003). */
    variation: opt(Schema.String),
  }),
  success: Schema.Struct({
    /** Each node an operation gave a new id, by the id it had, in the order they were made. */
    copies: Schema.optional(
      Schema.Array(Schema.Struct({ from: Schema.String, to: Schema.String }))
    ),
    created: Schema.Array(Schema.String),
    hash: Schema.String,
    /** Fields the operations set that did nothing, and why; past twelve, how many more. */
    ignored: Schema.optional(
      Schema.Array(
        Schema.Union([
          Schema.Struct({
            field: Schema.String,
            id: Schema.String,
            why: Schema.String,
          }),
          Schema.String,
        ])
      )
    ),
    /** Nodes of the document whose fill has no room to take, and styled texts the call overrode, and why. */
    warnings: Schema.optional(Schema.Array(Schema.String)),
  }),
}).annotateMerge(doing("edit"));

export const Focus = Tool.make("focus", {
  description:
    'Show the user the page you are on and, before changing nodes, their ids and what you do (action: "formatting the dates").',
  failure: ToolFailure,
  parameters: Schema.Struct({
    /** A few words on what you are doing to the nodes. */
    action: opt(Schema.String),
    /** Needed only when the URL is a page in more than one canvas. */
    canvas: opt(Schema.String),
    /** Ids of the nodes of the page you are about to change. */
    nodes: opt(Schema.Array(Schema.String)),
    route: Schema.String,
  }),
  success: Schema.Struct({ file: Schema.String }),
}).annotateMerge(doing("read"));

export const DocumentTools = Toolkit.make(
  ReadPage,
  ReadCanvas,
  GetDocumentFormat,
  ApplyOperations,
  Focus
);

/** The breakpoints one operation writes at: its `at`, and the `at` of every node it puts in. */
const breakpointsOf1 = (op: DocOp): string[] => {
  switch (op.op) {
    case "setProps":
      return op.at === undefined ? [] : [op.at];
    case "update": {
      const set = op.set.at;
      const whole = set && typeof set === "object" ? Object.keys(set) : [];
      return op.at === undefined ? whole : [op.at, ...whole];
    }
    case "insert":
    case "replace":
      return Array.from(walk(op.node)).flatMap((n) => Object.keys(n.at ?? {}));
    default:
      return [];
  }
};

/**
 * The operations with each node put in as the agent wrote it, any field its type lacks kept: the
 * schema has checked it, the page drops that field when it is written, and the answer names it
 * (`inertFields`).
 */
const asWritten = (
  decoded: readonly DocOp[],
  raw: readonly unknown[]
): DocOp[] =>
  decoded.map((op, i) =>
    op.op === "insert" || op.op === "replace"
      ? { ...op, node: (raw[i] as { node: DesignNode }).node }
      : op
  );

/** The breakpoints operations write at. */
const breakpointsNamedIn = (ops: readonly DocOp[]): string[] => [
  ...new Set(ops.flatMap(breakpointsOf1)),
];

/** The tree a tool works on, as a refusal names it. */
const treeName = ({ file, variation }: Where) =>
  variation === undefined ? file : `the variation ${variation.name}`;

/** A tree as `read_page` gives it unasked for more: a line a node. */
const pageOutline = (tree: DesignNode) => {
  const { cut, text } = outlineText(tree, WHOLE_LIMIT);
  return { outline: text, ...(cut !== undefined && { cut }) };
};

/** A tree with every field, or its first levels when it is too big or `depth` of them were asked. */
const fieldsOf = (tree: DesignNode, depth: number | undefined) => {
  const read = treeForAgent(tree, depth);
  return {
    document: asJson(read.tree),
    ...(read.outlined &&
      depth === undefined && {
        cut: `too big to give whole: ${OUTLINE_DEPTH} levels down, a node there counting its children; read a part with node`,
      }),
  };
};

/** Why `read_page` takes no filter with what else it was asked: a part of no page, or a tree. */
const filterWrongWith = ({
  depth,
  full,
  match,
  node,
  route,
  variation,
}: Omit<Tool.Parameters<typeof ReadPage>, "canvas" | "filter">) => {
  if ((match ?? depth ?? full) !== undefined) {
    return "filter answers with what it outputs, not with a tree or a match: leave out match, depth and full";
  }
  return route === undefined && (node ?? variation) !== undefined
    ? "say which page the node or the variation is on with `route`"
    : undefined;
};

/** What a filter reads as the name of the nodes beside the pages. */
const BESIDE_PAGES = "beside the pages";

/** A tree a filter is run on: where it is from, as the answer heads it, and what the filter reads. */
const filterPlaceOf = (
  about: Pick<FilterInput, "canvas" | "name" | "route">,
  from: { readonly file: string; readonly hash: string },
  root: DesignNode
) => ({
  from,
  input: {
    ...about,
    file: from.file,
    hash: from.hash,
    root,
  } satisfies FilterInput,
});

export const DocumentToolsLive = DocumentTools.toLayer(
  Effect.gen(function* () {
    const events = yield* EventBus;
    const {
      canvasOf,
      documents,
      pagesOf,
      project,
      readable,
      treeWhere,
      where,
      withheld,
    } = yield* makeLookup;
    const sources = yield* makeSourcePageLookup;
    const runFilter = yield* makeDesignFilter;

    /** Shows the calling thread's work on the nodes it changed; a take's on its thing (ADR 0021). */
    const showEdited = Effect.fnUntraced(function* (
      { doc, takeOf }: Where,
      nodeIds: readonly string[],
      label: string | undefined
    ) {
      const threadId = yield* Effect.service(CallingThread);
      if (threadId) {
        yield* events.publish("agent.edited", {
          ...(takeOf === undefined
            ? { doc, nodeIds }
            : { doc: takeOf.doc, nodeIds: [takeOf.node] }),
          threadId,
          ...(label !== undefined && { label }),
        });
      }
    });

    /**
     * `makeComponent`: the page's sibling nodes made an app component through the editor's own
     * Make component (`makeApp`), in a call of its own. Answers with the instance put in their
     * place.
     */
    const makeComponent = Effect.fnUntraced(function* (
      at: Where,
      raw: readonly unknown[],
      expectedHash: string | undefined
    ) {
      if (raw.length !== 1) {
        return yield* missing(
          "makeComponent is its own undo step: send it alone, and the other operations in another call"
        );
      }
      const made = yield* decodeMake(raw[0]).pipe(
        Effect.mapError(
          (error) =>
            new ToolFailure({
              message: `the operations are not valid: ${error.message}`,
            })
        )
      );
      if (at.page === null) {
        return yield* missing(
          "makeComponent makes a component of a page's nodes: name the page with route"
        );
      }
      // A take's working copy may be thrown away: the component it made would stay, placed nowhere.
      if (at.takeOf !== undefined) {
        return yield* missing(
          "makeComponent works on a page, not a take's working copy: make the component once the take is in"
        );
      }
      // It changes the page in use and the component's every place: never a variation alone.
      if (at.variation !== undefined) {
        return yield* missing(
          `makeComponent works on the page as its variations in use draw it, not on ${at.variation.name}: leave out variation`
        );
      }
      const { instance } = yield* reported(
        project.use(
          Effect.flatMap(ComponentService, (c) =>
            c.makeApp(at.doc, made.ids, made.name, expectedHash)
          )
        )
      );
      const after = yield* documents((d) => d.get(at.doc));
      const created = [instance];
      yield* showEdited(at, created, undefined);
      return { created, hash: after.hash };
    });

    /**
     * Refuses a breakpoint the design system does not have: the code has no prefix for it.
     * Answers with its breakpoints, smallest first.
     */
    const knownBreakpoints = Effect.fnUntraced(function* (
      ops: readonly DocOp[]
    ) {
      const { designSystem } = yield* reported(
        project.use(Effect.flatMap(DesignSystemService, (d) => d.get))
      );
      const known = breakpointsOf(designSystem).map((b) => b.name);
      const unknown = breakpointsNamedIn(ops).filter(
        (name) => !known.includes(name)
      );
      if (unknown.length > 0) {
        return yield* new ToolFailure({
          message: `${unknown.join(", ")} is not a breakpoint of the design system: ${known.join(", ")}`,
        });
      }
      return known;
    });

    /** What a design can place: how an instance's slots lay out what they hold (ADR 0001). */
    const catalogue = reported(
      project.use(Effect.flatMap(ComponentService, (c) => c.catalogue))
    );

    const variations = <A, E extends { readonly message: string }>(
      f: (service: VariationsService["Service"]) => Effect.Effect<A, E>
    ) => reported(project.use(Effect.flatMap(VariationsService, f)));

    /**
     * The tree a tool reads where it works, and its hash: the document's, or a variation's not in
     * use, its thing's id at its root (ADR 0003).
     */
    const stateOf = Effect.fnUntraced(function* (at: Where) {
      if (at.variation === undefined) {
        return yield* documents((d) => d.get(at.doc));
      }
      const { id, name, node } = at.variation;
      const sets = yield* variations((v) => v.sets(at.doc));
      const tree = sets[node]?.variations.find((v) => v.id === id)?.tree;
      if (tree === undefined) {
        return yield* missing(`the variation ${name} has nothing to draw`);
      }
      return { hash: variationHash(tree), problem: undefined, root: tree };
    });

    /**
     * `apply_operations` on a variation not in use (ADR 0003): changed in its set as one undo
     * step, the one in use left in use, and answered as an edit of the page is, of its tree.
     */
    const editVariation = Effect.fnUntraced(function* (
      at: Where,
      { id, name, node }: VariationAt,
      {
        breakpoints,
        decoded,
        expectedHash,
        given,
        label,
      }: {
        readonly breakpoints: readonly string[];
        readonly decoded: readonly DocOp[];
        readonly expectedHash: string | undefined;
        readonly given: readonly DocOp[];
        readonly label: string | undefined;
      }
    ) {
      const edited = yield* variations((v) =>
        v.edit(
          { doc: at.doc, node },
          id,
          {
            expectedHash,
            label: label ?? `Change the variation ${name}`,
            ops: given,
          },
          { keepParts: true }
        )
      );
      const { tree } = edited;
      const touched = touchedBy(decoded, edited.created, tree);
      // The canvas shows the work on the thing, whose variations are laid out beside it.
      yield* showEdited(
        { ...at, takeOf: { doc: at.doc, node } },
        touched,
        label
      );
      const ignored = inertFields(
        edited.found,
        tree,
        breakpoints,
        drawnLayerOf(tree, (component) => edited.appFiles.get(component))
      );
      const warnings = warningsOf(
        tree,
        yield* catalogue,
        edited.found,
        touched
      );
      return {
        ...(edited.copies.length > 0 && { copies: edited.copies }),
        created: edited.created,
        hash: edited.hash,
        ...(ignored.length > 0 && { ignored: capped(ignored) }),
        ...(warnings.length > 0 && { warnings: capped(warnings) }),
      };
    });

    /**
     * The theme a page is drawn in and its views', as the editor draws them (`frameThemeOf`,
     * ADR 0011); nothing of a page that names none and has no views.
     */
    const themesOfPage = Effect.fnUntraced(function* (page: Page) {
      const layout = yield* reported(
        project.use(
          Effect.flatMap(PagesService, (pages) => pages.readCanvas(page.canvas))
        )
      );
      const { designSystem } = yield* reported(
        project.use(Effect.flatMap(DesignSystemService, (d) => d.get))
      );
      const themes = designSystem ? themesOf(designSystem) : undefined;
      const frame = layout.frames[page.path];
      const canvasTheme = layout.defaults?.theme;
      const theme = frameThemeOf(frame, null, canvasTheme, themes);
      const views = (frame?.views ?? []).map((v) => {
        const drawn = frameThemeOf(frame, v.id, canvasTheme, themes);
        return {
          id: v.id,
          ...(drawn !== undefined && { theme: drawn }),
          width: v.width,
        };
      });
      return {
        ...(theme !== undefined && { theme }),
        ...(views.length > 0 && { views }),
      };
    });

    /** The tree `read_page` works on: the page's, a node of it (`part`), or a variation's not in use. */
    const treeAt = Effect.fnUntraced(function* (at: Where) {
      const { file, nodeId } = at;
      const state = yield* stateOf(at);
      if (state.problem !== undefined) {
        return yield* missing(`${file} is not a valid page: ${state.problem}`);
      }
      // A variation is its thing's tree, read as a node of the page is.
      const part =
        nodeId ?? (at.variation === undefined ? undefined : state.root?.id);
      const found =
        part === undefined ? state.root : findNode(state.root, part);
      if (found === null && part !== undefined) {
        return yield* missing(
          `no node ${part} in ${treeName(at)}; read it without a node to see its ids`
        );
      }
      const from = {
        file,
        hash: state.hash,
        ...(at.variation !== undefined && { variation: at.variation.name }),
      };
      return { found, from, part };
    });

    /**
     * `read_page`'s tree where it works (`treeAt`). A tree is its outline, a line a node; a node,
     * `full` and `depth` give every field, whole or its first levels when it is too big or the
     * agent asked for `depth` of them.
     */
    const treeRead = Effect.fnUntraced(function* (
      at: Where,
      { depth, full }: { readonly depth?: number; readonly full?: boolean }
    ) {
      const { found, from, part } = yield* treeAt(at);
      if (found === null) {
        return { ...from, document: asJson({ root: null, version: 1 }) };
      }
      if (at.nodeId === undefined && depth === undefined && !full) {
        return { ...from, ...pageOutline(found) };
      }
      const { document, ...cut } = fieldsOf(found, depth);
      return {
        ...from,
        ...cut,
        document:
          part === undefined
            ? asJson({ root: document, version: 1 })
            : document,
      };
    });

    /**
     * What a search of a canvas reads: its pages as their variations in use draw them, and the
     * nodes beside them. A page that cannot be read is skipped and named, and so is a Fresh
     * round's original in its chat (ADR 0021).
     */
    const searchable = Effect.fnUntraced(function* (
      canvas: string | undefined
    ) {
      const { pages } = yield* reported(pagesOf);
      const id = yield* canvasOf(canvas);
      const beside = yield* where({ canvas: id, loose: true });
      const withheldDocs = yield* withheld;
      const inCanvas = [
        ...pages
          .filter((page) => page.canvas === id)
          .map((page) => ({ doc: page.id, file: page.file, page })),
        { doc: beside.doc, file: beside.file, page: null },
      ];
      const skipped = inCanvas.flatMap(({ doc, file }) =>
        withheldDocs.has(doc) ? [file] : []
      );
      const read: {
        readonly file: string;
        /** Null for the nodes beside the pages. */
        readonly page: Page | null;
        readonly state: Effect.Success<ReturnType<typeof stateOf>>;
      }[] = [];
      for (const { doc, file, page } of inCanvas) {
        if (withheldDocs.has(doc)) {
          continue;
        }
        // A page that is not valid, or whose file went since the pages were listed, is passed by
        // and named, as list_pages passes one by; a failure to read the storage fails the call.
        const state = yield* reported(
          project.use(
            Effect.flatMap(DocumentService, (d) => d.get(doc)).pipe(
              Effect.catchTag("NotFound", () => Effect.succeed(null))
            )
          )
        );
        if (state === null || state.problem !== undefined) {
          skipped.push(file);
        } else {
          read.push({ file, page, state });
        }
      }
      return { id, read, skipped };
    });

    /**
     * The nodes holding a value (`valueMatcher`): on the page `route` names, or on every page of
     * the canvas as its variations in use draw it and among the nodes beside them. A page of the
     * canvas that cannot be read is skipped and named, as `list_pages` passes one by; named by
     * `route`, it fails as `read_page` does. Past `MAX_WARNINGS`, `more` counts the rest.
     */
    const matching = Effect.fnUntraced(function* (
      match: string,
      canvas: string | undefined,
      route: string | undefined
    ) {
      const { designSystem } = yield* reported(
        project.use(Effect.flatMap(DesignSystemService, (d) => d.get))
      );
      // A project with no design system matches its values as they are written.
      const find = valueMatcher(designSystem ?? emptyDesignSystem(), match);
      const { canvases } = yield* reported(pagesOf);
      const several = canvases.length > 1;
      /** The hits in a page's tree, or among the nodes beside the pages, by their references. */
      const hitsIn = (
        root: DesignNode | null,
        at: { readonly canvas: string; readonly page: string | null }
      ) => {
        if (root === null) {
          return [];
        }
        // The nodes beside the pages are each a tree of their own.
        const trees = at.page === null ? childrenOf(root) : [root];
        return trees
          .flatMap((tree) => find(tree))
          .map(({ node, ...hit }) => ({
            ...hit,
            node: formatNodeRef({
              ...(several && { canvas: at.canvas }),
              nodeId: node,
              page: at.page,
            }),
          }));
      };
      /** A page as a node reference names it: its URL, else its file inside the canvas. */
      const pageName = (page: Page | null) =>
        page === null ? null : (page.route ?? page.path);
      const answer = (hits: ReturnType<typeof hitsIn>) => ({
        matches: hits.slice(0, MAX_WARNINGS),
        ...(hits.length > MAX_WARNINGS && {
          more: hits.length - MAX_WARNINGS,
        }),
      });
      if (route !== undefined) {
        const at = yield* readable(yield* where({ canvas, route }));
        const state = yield* documents((d) => d.get(at.doc));
        if (state.problem !== undefined) {
          return yield* missing(
            `${at.file} is not a valid page: ${state.problem}`
          );
        }
        return {
          file: at.file,
          hash: state.hash,
          ...answer(
            hitsIn(state.root, { canvas: at.canvas, page: pageName(at.page) })
          ),
        };
      }
      const { id, read, skipped } = yield* searchable(canvas);
      const found = read.flatMap(({ page, state }) =>
        hitsIn(state.root, { canvas: id, page: pageName(page) })
      );
      return {
        ...answer(found),
        ...(skipped.length > 0 && { skipped }),
      };
    });

    /** What a filter is run on where a call says one place to read. */
    const filterPlace = Effect.fnUntraced(function* (given: Given) {
      const at = yield* readable(yield* treeWhere(given));
      yield* sources.worked(at);
      const { found, from } = yield* treeAt(at);
      return {
        places:
          found === null
            ? []
            : [
                filterPlaceOf(
                  {
                    canvas: at.canvas,
                    name:
                      at.page?.name ??
                      componentRefOf(at.doc)?.name ??
                      BESIDE_PAGES,
                    route: at.page?.route ?? null,
                  },
                  from,
                  found
                ),
              ],
        searched: headingOf(from),
        skipped: [],
      };
    });

    /** What it is run on without one: all that a search of the canvas reads. */
    const filterCanvas = Effect.fnUntraced(function* (
      canvas: string | undefined
    ) {
      const { id, read, skipped } = yield* searchable(canvas);
      const pages = read.filter(({ page }) => page !== null).length;
      return {
        places: read.flatMap(({ file, page, state }) =>
          state.root === null
            ? []
            : [
                filterPlaceOf(
                  {
                    canvas: id,
                    name: page?.name ?? BESIDE_PAGES,
                    route: page?.route ?? null,
                  },
                  { file, hash: state.hash },
                  state.root
                ),
              ]
        ),
        searched: `${pages} ${pages === 1 ? "page" : "pages"} and the nodes beside them`,
        skipped,
      };
    });

    /**
     * What a filter gives (`design-filter.ts`), run on the page, component, variation or node
     * named as for a read, or without `route` on every page a match searches. The answer keeps to
     * `FILTER_LIMIT` with everything it says.
     */
    const filtering = Effect.fnUntraced(function* (
      filter: string,
      given: Given
    ) {
      const { places, searched, skipped } =
        given.route === undefined
          ? yield* filterCanvas(given.canvas)
          : yield* filterPlace(given);
      const about = {
        searched,
        ...(skipped.length > 0 && { skipped: capped(skipped) }),
      };
      const { more, outputs } = yield* reported(
        runFilter(
          filter,
          places.map(({ from, input }) => ({
            heading: headingRoom(from),
            input,
          })),
          roomForResults(about)
        )
      );
      return {
        ...about,
        filtered: places.flatMap(({ from }, index) => {
          const found = outputs[index] ?? [];
          return found.length === 0 ? [] : [{ ...from, outputs: found }];
        }),
        ...(more > 0 && { more }),
      };
    });

    /** How the design maps to code, in the open project's style system. */
    const codeRulesOf = reported(
      project.use(Effect.map(ProjectStyleSystem, (s) => s.codeRules))
    );

    return DocumentTools.of({
      apply_operations: Effect.fn("EditorTools.apply_operations")(function* ({
        canvas,
        expectedHash,
        label,
        loose,
        ops,
        route,
        variation,
      }) {
        const at = yield* treeWhere({ canvas, loose, route, variation });
        yield* sources.worked(at);
        const { doc } = at;
        // A node an agent writes may leave its ids out; they are made before the ops are read.
        // Node references the user pasted stand for their node ids.
        const raw = (JSON.parse(JSON.stringify(ops)) as unknown[]).map(
          nodeRefsToIds
        );
        if (
          raw.some((op) => Predicate.isObject(op) && op.op === "makeComponent")
        ) {
          return yield* makeComponent(at, raw, expectedHash);
        }
        for (const op of raw) {
          if (op && typeof op === "object" && "node" in op) {
            fillIds({ nodes: [(op as { node: unknown }).node] });
          }
        }
        const decoded = yield* decodeOps(raw).pipe(
          Effect.mapError(refusedOps(raw))
        );
        const breakpoints = yield* knownBreakpoints(decoded);
        const given = asWritten(decoded, raw);
        if (at.variation !== undefined) {
          return yield* editVariation(at, at.variation, {
            breakpoints,
            decoded,
            expectedHash,
            given,
            label,
          });
        }
        // An agent's edit of a component keeps its slots and the nodes its properties set:
        // taking one out is handoff's change's, which follows into every instance.
        const result = yield* documents((d) =>
          d.apply(
            {
              edits: [
                {
                  doc,
                  ops: given,
                  ...(expectedHash !== undefined && { expectedHash }),
                },
              ],
              ...(label !== undefined && { label }),
            },
            undefined,
            { keepParts: true }
          )
        );
        const after = yield* documents((d) => d.get(doc));
        const touched = after.root
          ? touchedBy(decoded, result.created, after.root)
          : [];
        // The work is the calling thread's: the canvas shows it on the nodes it changed.
        if (after.root) {
          yield* showEdited(at, touched, label);
        }
        // What the call set that did nothing, then the fills on the page with no room.
        const { ignored, warnings } = after.root
          ? {
              ignored: inertFields(
                result.found,
                after.root,
                breakpoints,
                drawnLayerOf(after.root, (component) =>
                  result.appFiles.get(component)
                )
              ),
              warnings: warningsOf(
                after.root,
                yield* catalogue,
                result.found,
                touched
              ),
            }
          : { ignored: [], warnings: [] };
        return {
          ...(result.copies.length > 0 && { copies: result.copies }),
          created: result.created,
          hash: result.documents[0]?.hash ?? "",
          ...(ignored.length > 0 && { ignored: capped(ignored) }),
          ...(warnings.length > 0 && { warnings: capped(warnings) }),
        };
      }),

      focus: Effect.fn("EditorTools.focus")(function* ({
        action,
        nodes,
        route,
        canvas,
      }) {
        const { doc, file, nodeId, page, takeOf } = yield* where({
          canvas,
          route,
        });
        // A reference names its node: the route's, or each of the nodes'. A take's work shows
        // on its thing (ADR 0021).
        const nodeIds = takeOf
          ? [takeOf.node]
          : (nodes?.map(nodeIdOf) ??
            (nodeId === undefined ? undefined : [nodeId]));
        const threadId = yield* Effect.service(CallingThread);
        if (threadId) {
          // The page, not the route: the same route can be a page in two canvases.
          yield* events.publish("agent.focus", {
            pageId: takeOf?.doc ?? doc,
            threadId,
            ...(page?.route !== undefined && { route: page.route }),
            ...(nodeIds !== undefined && { nodeIds }),
            ...(action !== undefined && { action }),
          });
        }
        return { file };
      }),

      get_document_format: Effect.fn("EditorTools.get_document_format")(
        function* ({ kind = "page", part }) {
          if (part === undefined) {
            return { index: formatIndex(kind), rules: yield* codeRulesOf };
          }
          const parts = formatParts(kind, part);
          return "refused" in parts ? yield* missing(parts.refused) : parts;
        }
      ),

      read_canvas: Effect.fn("EditorTools.read_canvas")(function* ({ canvas }) {
        const id = yield* canvasOf(canvas);
        const state = yield* documents((d) => d.get(canvasDocOf(id)));
        if (state.problem !== undefined) {
          return yield* missing(state.problem);
        }
        return {
          hash: state.hash,
          nodes: asJson(
            state.root && "children" in state.root
              ? (state.root.children ?? [])
              : []
          ),
        };
      }),

      read_page: Effect.fn("EditorTools.read_page")(function* ({
        route,
        canvas,
        depth,
        filter,
        full,
        match,
        node,
        variation,
      }) {
        if (filter !== undefined) {
          const wrong = filterWrongWith({
            depth,
            full,
            match,
            node,
            route,
            variation,
          });
          return wrong === undefined
            ? yield* filtering(filter, { canvas, node, route, variation })
            : yield* missing(wrong);
        }
        if (match !== undefined) {
          return node === undefined &&
            depth === undefined &&
            full === undefined &&
            variation === undefined
            ? yield* matching(match, canvas, route)
            : yield* missing(
                "match searches for the nodes holding a value and reads no tree, in the variations in use: leave out node, depth, full and variation"
              );
        }
        if (route === undefined) {
          return yield* missing(
            "say which page with `route`, or pass `filter` or `match` to search the canvas"
          );
        }
        const at = yield* readable(
          yield* treeWhere({ canvas, node, route, variation })
        );
        yield* sources.worked(at);
        const read = yield* treeRead(at, { depth, full });
        return at.page === null
          ? read
          : { ...read, ...(yield* themesOfPage(at.page)) };
      }),
    });
  })
);
