import {
  COMPONENT_DOC_PREFIX,
  componentDocOf,
  componentFileOf,
} from "@ultrapaint/contracts/components";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { Page } from "@ultrapaint/contracts/pages";
import { themesOf } from "@ultrapaint/contracts/themes";
import {
  pageVariantId,
  targetOfRef,
  type Variation,
  type VariationSet,
  type VariationSets,
  type VariationTarget,
} from "@ultrapaint/contracts/variations";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { parseEditorLink, parseNodeRef } from "@ultrapaint/shared/node-ref";
import { humanise } from "@ultrapaint/shared/path";
import { suffixOf } from "@ultrapaint/shared/route";
import { systemComponentOf } from "@ultrapaint/system-components/catalogue";
import { Effect } from "effect";
import { OpenProject } from "../../project.ts";
import { ComponentService } from "../components.ts";
import { DesignSystemService } from "../design-system.ts";
import { DocumentService } from "../documents.ts";
import { IN_CANVAS_RE, pageMissed, pageTargetNamed } from "../page-names.ts";
import { PagesService } from "../pages.ts";
import { ProjectPaths } from "../project-paths.ts";
import { ThreadStore } from "../threads/thread-store.ts";
import { VariationRounds } from "../variation-rounds.ts";
import { VariationsService } from "../variations.ts";
import { CallingThread } from "./access.ts";
import { missing, reported } from "./tool-helpers.ts";

/**
 * Where a tool works: a page, or the nodes beside a canvas's pages, maybe one node of either; for
 * the tools that edit a tree, an app component's too (UP-230).
 */
export interface Where {
  /** The canvas; `""` for an app component's tree, which is no canvas's. */
  readonly canvas: string;
  /** The document: the page's id, the canvas's own (`canvasDocOf`), or `component:<Name>`. */
  readonly doc: string;
  /** Its file, repository-relative: the page's, the canvas's `canvas.json`, the component's. */
  readonly file: string;
  /** A node id, never a reference: the one `node` or the name's reference says. */
  readonly nodeId?: string;
  /** Null for the nodes beside the pages. */
  readonly page: Page | null;
  /**
   * The thing whose take this is, when the page is an agent's working copy (ADR 0021): the
   * canvas shows the work on the thing, and renaming the copy hands the take in.
   */
  readonly takeOf?: VariationTarget;
  /** A variation not in use of a thing of the document, worked on instead of its tree (ADR 0003). */
  readonly variation?: VariationAt;
}

/** A variation not in use: its id and name, and the node of the document it is a variation of. */
export interface VariationAt {
  readonly id: string;
  readonly name: string;
  readonly node: string;
}

/** Where to work, as the parameters of every tool that takes it say it. */
export interface Given {
  readonly canvas?: string | undefined;
  /** The nodes beside the pages, rather than a page. */
  readonly loose?: boolean | undefined;
  /** A node id, or a node reference, which names its page as well. */
  readonly node?: string | undefined;
  /** A page's URL or file, a node reference, or `canvas#id` for a node beside the pages. */
  readonly route?: string | undefined;
  /** A variation by its name or id, `<node id>/<name>` when two things have one of that name. */
  readonly variation?: string | undefined;
}

/**
 * An app component's tree as a tool names it, maybe one node of it: `component:AppShell#nav`. The
 * name as a component's is written, so a page of a canvas named "component" (`component:/home`,
 * `component:home.page.json`) is still that page.
 */
const COMPONENT_REF_RE = new RegExp(
  String.raw`^${COMPONENT_DOC_PREFIX}([A-Za-z][A-Za-z0-9]*)(?:#([\w-]+))?$`
);

/** The app component and maybe the node `component:<Name>` or `component:<Name>#id` names. */
export const componentRefOf = (text: string) => {
  // Typed by hand: the linter otherwise takes the match for non-null.
  const found: RegExpExecArray | null = COMPONENT_REF_RE.exec(text.trim());
  if (found === null) {
    return null;
  }
  const [, name = "", nodeId] = found;
  return { name, nodeId };
};

/** A variation of a document's, with its thing's id and the set it is in. */
export interface Entry {
  readonly node: string;
  readonly set: VariationSet;
  readonly variation: Variation;
}

export const entriesOf = (sets: VariationSets): Entry[] =>
  Object.entries(sets).flatMap(([node, set]) =>
    set.variations.map((variation) => ({ node, set, variation }))
  );

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A variation's name as the tools take it: `<node>/<name>` where two things have one of that name. */
export const variationNameOf = (
  sets: VariationSets,
  { node, variation: { name } }: Entry
) =>
  entriesOf(sets).filter((e) => sameName(e.variation.name, name)).length > 1
    ? `${node}/${name}`
    : name;

/**
 * A document's variations as a miss lists them, by name, by `<node>/<name>` where two things
 * have the name, the one in use marked; null when it has none.
 */
const variationsListed = (sets: VariationSets): string | null => {
  const entries = entriesOf(sets);
  const named = (entry: Entry) =>
    `${variationNameOf(sets, entry)}${entry.variation.id === entry.set.inUse ? " (in use)" : ""}`;
  return entries.length === 0
    ? null
    : `its variations are ${entries.map(named).join(", ")}`;
};

/**
 * The variation a name picks among a document's: its id or its name, `<node>/<name>` for the
 * one of that node; or why none is picked.
 */
const namePicked = (sets: VariationSets, given: string): Entry | string => {
  const text = given.trim();
  const cut = text.indexOf("/");
  const scope = cut > 0 ? text.slice(0, cut) : undefined;
  const [node, name] =
    scope !== undefined && sets[scope] !== undefined
      ? [scope, text.slice(cut + 1)]
      : [undefined, text];
  const found = entriesOf(sets).filter(
    (e) =>
      (node === undefined || e.node === node) &&
      (e.variation.id === name || sameName(e.variation.name, name))
  );
  const [only] = found;
  if (found.length > 1) {
    return `${name} is a variation of ${found.length} things: name one, as ${found.map((e) => `${e.node}/${e.variation.name}`).join(" or ")}`;
  }
  return only ?? `no variation ${name}`;
};

/** The variation of a page's root a page variant from before ADR 0021 is, or why there is none. */
const variantPicked = (
  sets: VariationSets,
  rootId: string | undefined,
  variant: { readonly named: string; readonly name: string }
): Entry | string => {
  const id = pageVariantId(variant.name);
  return (
    entriesOf(sets).find((e) => e.node === rootId && e.variation.id === id) ??
    `${variant.named} names ${humanise(variant.name)}, a variation its page has not got`
  );
};

/** What a tool's `route` names, or else its `node` when that is a reference. */
const namedBy = ({ node, route }: Given) =>
  route ??
  (node !== undefined && (parseNodeRef(node) ?? componentRefOf(node))
    ? node
    : undefined);

/** The node id a reference such as `/home#c_1` or `component:Nav#c_1` stands for; any other text as it is. */
export const nodeIdOf = (text: string) =>
  parseNodeRef(text)?.nodeId ?? componentRefOf(text)?.nodeId ?? text;

/**
 * How a tool finds what an agent names: a canvas, where to work (`where`: a page or the nodes
 * beside the pages, and a node of either), a document. Every miss is a sentence that says what
 * there is instead.
 */
export const makeLookup = Effect.gen(function* () {
  const project = yield* OpenProject;
  const threads = yield* ThreadStore;

  const pagesOf = project.use(Effect.flatMap(PagesService, (p) => p.list));

  /** A canvas's id as an agent would pass it back: the designs directory's own is `""`. */
  const quoted = (id: string) => JSON.stringify(id);

  /**
   * The canvas a tool was told to work in, or the only one there is. With several and none
   * named, the tool says so rather than pick one: the first is not what the agent meant.
   */
  const canvasOf = Effect.fnUntraced(function* (canvas: string | undefined) {
    const { canvases } = yield* reported(pagesOf);
    const ids = canvases.map((s) => quoted(s.id)).join(", ");
    if (canvas !== undefined) {
      return canvases.some((s) => s.id === canvas)
        ? canvas
        : yield* missing(
            `no canvas ${quoted(canvas)}; the canvases are ${ids}`
          );
    }
    if (canvases.length <= 1) {
      return canvases[0]?.id ?? "";
    }
    return yield* missing(
      `this project has several canvases (${ids}); say which with \`canvas\``
    );
  });

  /** The nodes beside a canvas's pages, maybe one of them. */
  const beside = Effect.fnUntraced(function* (
    canvas: string | undefined,
    nodeId: string | undefined
  ) {
    const id = yield* canvasOf(canvas);
    const paths = yield* reported(project.use(ProjectPaths));
    return {
      canvas: id,
      doc: canvasDocOf(id),
      file: paths.relative(
        `${paths.designsDir}/${id === "" ? "" : `${id}/`}canvas.json`
      ),
      page: null,
      ...(nodeId !== undefined && { nodeId }),
    } satisfies Where;
  });

  /**
   * An app component's tree, maybe one node of it (UP-230). A system component has no tree, and
   * a file that does not read cannot be edited: each is refused with why.
   */
  const treeOf = Effect.fnUntraced(function* (
    name: string,
    nodeId: string | undefined
  ) {
    const { components } = yield* reported(
      project.use(Effect.flatMap(ComponentService, (c) => c.list))
    );
    const file = componentFileOf(name);
    const entry = components.find((e) => e.file === file);
    // An app component made before the system one of its name keeps its tree.
    if (systemComponentOf(name) && entry?.component?.origin !== "app") {
      return yield* missing(
        `${name} is a system component, which has no tree: change its look with handoff's change, target component:${name}`
      );
    }
    if (entry?.problem !== undefined) {
      return yield* missing(`${file} does not read: ${entry.problem}`);
    }
    if (entry?.component?.origin !== "app") {
      const apps = components.flatMap((e) =>
        e.component?.origin === "app" ? [e.component.name] : []
      );
      return yield* missing(
        `no app component ${name}; ${apps.length > 0 ? `the app components are ${apps.join(", ")}` : "make one of a page's nodes with makeComponent"}`
      );
    }
    const paths = yield* reported(project.use(ProjectPaths));
    return {
      canvas: "",
      doc: componentDocOf(name),
      file: paths.relative(`${paths.designsDir}/${file}`),
      page: null,
      ...(nodeId !== undefined && { nodeId }),
    } satisfies Where;
  });

  /** A page, maybe one node of it. */
  const onPage = (page: Page, nodeId: string | undefined): Where => ({
    canvas: page.canvas,
    doc: page.id,
    file: page.file,
    page,
    ...(nodeId !== undefined && { nodeId }),
  });

  /**
   * Where a tool works when it names an agent's working copy (ADR 0021), by its file and maybe a
   * node of it (`file#c_1`); null when it names none.
   */
  const copyAt = (named: string, nodeId: string | undefined) => {
    const ref = targetOfRef(named);
    const file = ref?.doc ?? named;
    return reported(
      project.use(
        Effect.map(VariationRounds, (rounds) => rounds.copyNamed(file))
      )
    ).pipe(
      Effect.map((copy): Where | null =>
        copy === null
          ? null
          : {
              ...onPage(copy.page, nodeId ?? ref?.node),
              takeOf: copy.target,
            }
      )
    );
  };

  /**
   * The page variant from before ADR 0021 a name gives, a variation of its page's root now: a
   * link's `variant=`, or a reference to a variant's file (`home@bold.page.json#c_1`); null for
   * any other name. A state's own file is a page of its canvas, and is no variant.
   */
  const variantNamed = Effect.fnUntraced(function* (
    named: string,
    canvas: string | undefined
  ) {
    const link = parseEditorLink(named);
    const ref = link ? null : parseNodeRef(named);
    const inCanvas = link || ref ? null : IN_CANVAS_RE.exec(named.trim());
    // The file a link (`page=`) or a reference names, and the canvas it is in, when it says one
    // (`marketing:home@empty.page.json`).
    const file = link
      ? link.page
      : (ref?.page ?? inCanvas?.[2] ?? named.trim());
    const scope = canvas ?? link?.canvas ?? ref?.canvas ?? inCanvas?.[1];
    const suffix = file === null ? null : suffixOf(file);
    if (link?.variant !== undefined) {
      return link.variant;
    }
    if (file === null || suffix === null) {
      return null;
    }
    const { pages } = yield* reported(pagesOf);
    const listed = pages.some(
      (p) =>
        (scope === undefined || p.canvas === scope) &&
        (p.id === file || p.file === file || p.path === file)
    );
    return listed ? null : suffix;
  });

  /** A document's sets of variations, and the id of its root. */
  const setsOf = Effect.fnUntraced(function* (doc: string) {
    const sets = yield* reported(
      project.use(Effect.flatMap(VariationsService, (v) => v.sets(doc)))
    );
    const { root } = yield* reported(
      project.use(Effect.flatMap(DocumentService, (d) => d.get(doc)))
    );
    return { rootId: root?.id, sets };
  });

  /**
   * Where a tool works, on the variation `variation` names (by name or id, `<node>/<name>` to
   * pick between two things) or a page variant's name does (`variant`): the variation in use is
   * the document itself, at its thing; one not in use is worked on in its set (ADR 0003). A name
   * the document has not got, or that two things have, is refused naming what there is.
   */
  const withVariation = Effect.fnUntraced(function* (
    at: Where,
    variation: string | undefined,
    variant: { readonly named: string; readonly name: string } | null
  ) {
    if (variation === undefined && variant === null) {
      return at;
    }
    const { rootId, sets } = yield* setsOf(at.doc);
    const picked =
      variation === undefined && variant !== null
        ? variantPicked(sets, rootId, variant)
        : namePicked(sets, variation ?? "");
    if (typeof picked === "string") {
      return yield* missing(
        `${picked}; ${variationsListed(sets) ?? `${at.file} has no variations`}`
      );
    }
    const { node, set, variation: chosen } = picked;
    if (chosen.id !== set.inUse) {
      return {
        ...at,
        variation: { id: chosen.id, name: chosen.name, node },
      } satisfies Where;
    }
    // The variation in use is what the document draws: the tool works on it there.
    return node === rootId || at.nodeId !== undefined
      ? at
      : { ...at, nodeId: node };
  });

  /** The page a name means, or the node beside the pages its reference does; a miss says why. */
  const targetNamed = Effect.fnUntraced(function* (
    named: string,
    canvas: string | undefined
  ) {
    const { pages } = yield* reported(pagesOf);
    const found = pageTargetNamed(pages, named, canvas);
    return found._tag === "Page" || found._tag === "Loose"
      ? found
      : yield* missing(pageMissed(pages, found, named, canvas));
  });

  /**
   * Where a name places a tool before any variation is picked, and the page variant from before
   * ADR 0021 it names, if any (`variantNamed`).
   */
  const placed = Effect.fnUntraced(function* (given: Given) {
    const { canvas, loose, node } = given;
    const nodeId = node === undefined ? undefined : nodeIdOf(node);
    const named = namedBy(given);
    if (named === undefined) {
      return loose
        ? { at: yield* beside(canvas, nodeId), variant: null }
        : yield* missing(
            "say which page with `route`, or pass `loose: true` for the nodes beside the pages"
          );
    }
    if (componentRefOf(named) !== null) {
      return yield* missing(
        `${named} is an app component's tree, which read_page and apply_operations work on; to see it drawn, name a page that places it`
      );
    }
    const copy = yield* copyAt(named, nodeId);
    if (copy !== null) {
      return { at: copy, variant: null };
    }
    const name = yield* variantNamed(named, canvas);
    const variant = name === null ? null : { name, named };
    const found = yield* targetNamed(named, canvas);
    if (found._tag === "Loose") {
      return {
        at: yield* beside(canvas ?? found.canvas, nodeId ?? found.nodeId),
        variant,
      };
    }
    const { page } = found;
    const id = nodeId ?? found.nodeId;
    const at = loose ? yield* beside(page.canvas, id) : onPage(page, id);
    return { at, variant };
  });

  /**
   * Where a tool works, by one rule for every tool (ADR 0019: a node reference is taken wherever
   * a page or a node id is). `route` names a page by URL or by file, in the canvas named or in
   * the only canvas that has it (`pageTargetNamed`), a canvas written first
   * (`marketing:/pricing`); a node reference names its page and its node (`/orders#c_1`), or a
   * node beside the pages (`canvas#c_1`). `node` names a node by id or by reference, and its
   * reference names the page too when `route` does not. `loose: true` is the nodes beside the
   * pages of the canvas named, or of the page's. A miss says it as a design target's does, the
   * pages listed. `component:<Name>` (`component:Nav#c_1`) is an app component's tree, for the
   * tools that edit a tree (`treeWhere`); the others refuse it with why.
   */
  const whereIn = Effect.fnUntraced(function* (given: Given) {
    const { at, variant } = yield* placed(given);
    return yield* withVariation(at, given.variation, variant);
  });

  /**
   * Where a tool works that draws or shows the page as its variations in use draw it: a
   * variation not in use a link names is refused, saying which tools reach it.
   */
  const where = Effect.fnUntraced(function* (given: Given) {
    const at = yield* whereIn(given);
    if (at.variation !== undefined) {
      return yield* missing(
        `${namedBy(given) ?? "it"} names ${at.variation.name}, a variation not in use: read_page and apply_operations work on it, the other tools on the page as its variations in use draw it`
      );
    }
    return at;
  });

  /**
   * Where a tool works that reads or edits a tree: a page, the nodes beside the pages, an app
   * component's tree (UP-230), or a variation not in use of any of them (ADR 0003).
   */
  const treeWhere = Effect.fnUntraced(function* (given: Given) {
    const named = namedBy(given);
    const tree = named === undefined ? null : componentRefOf(named);
    const { node } = given;
    return tree === null
      ? yield* whereIn(given)
      : yield* withVariation(
          yield* treeOf(
            tree.name,
            node === undefined ? tree.nodeId : nodeIdOf(node)
          ),
          given.variation,
          null
        );
  });

  /** A page by `where`'s rule, for a tool that works on pages only, and the take it is of. */
  const pageWhere = Effect.fnUntraced(function* (
    route: string,
    canvas: string | undefined
  ) {
    const at = yield* where({ canvas, route });
    return at.page === null
      ? yield* missing(
          `${route} is a node on the canvas beside the pages, not a page`
        )
      : { page: at.page, takeOf: at.takeOf };
  });

  /** A page by `where`'s rule, for a tool that works on pages only. */
  const pageAt = (route: string, canvas: string | undefined) =>
    Effect.map(pageWhere(route, canvas), ({ page }) => page);

  const documents = <A, E extends { readonly message: string }>(
    f: (service: DocumentService["Service"]) => Effect.Effect<A, E>
  ) => reported(project.use(Effect.flatMap(DocumentService, f)));

  /**
   * The documents the calling thread is not given (ADR 0021): the originals of the Fresh rounds
   * made in it. None for an agent from outside.
   */
  const withheld = Effect.gen(function* () {
    const thread = yield* CallingThread;
    const stored =
      thread === undefined ? undefined : yield* threads.get(thread);
    return new Set(stored?.withheld);
  });

  /** Why a document is withheld from a Fresh round's chat, as its tools refuse it. */
  const withheldWhy = (file: string) =>
    `${file} is withheld from this chat: it is the original of a fresh round made here, whose takes are drawn from the content brief in its task, never from the original's tree or picture`;

  /** Where a tool reads, refused when it is withheld from the calling thread (`withheld`). */
  const readable = Effect.fnUntraced(function* <
    W extends Pick<Where, "doc" | "file">,
  >(at: W) {
    return (yield* withheld).has(at.doc)
      ? yield* missing(withheldWhy(at.file))
      : at;
  });

  const pagesService = <A, E extends { readonly message: string }>(
    f: (service: PagesService["Service"]) => Effect.Effect<A, E>
  ) => reported(project.use(Effect.flatMap(PagesService, f)));

  /**
   * The themes named, refused with the design system's own when one is not among them (ADR
   * 0178): a page or a view is set to, or drawn in, a theme the design system has.
   */
  const themesKnown = Effect.fnUntraced(function* (
    named: readonly (string | undefined)[]
  ) {
    const asked = named.filter((t): t is string => t !== undefined);
    if (asked.length === 0) {
      return;
    }
    const { designSystem } = yield* reported(
      project.use(Effect.flatMap(DesignSystemService, (d) => d.get))
    );
    const themes = themesOf(designSystem ?? emptyDesignSystem());
    const unknown = [...new Set(asked.filter((t) => !themes.includes(t)))];
    if (unknown.length > 0) {
      return yield* missing(
        `${unknown.join(", ")}: not a theme of the design system, which has ${themes.join(", ")}`
      );
    }
  });

  return {
    canvasOf,
    documents,
    pageAt,
    pagesOf,
    pagesService,
    pageWhere,
    project,
    readable,
    themesKnown,
    treeWhere,
    where,
    withheld,
    withheldWhy,
  };
});
