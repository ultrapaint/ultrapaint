/**
 * The link between a design and the code that implements it (ADR 0017). `implementation.json` in
 * the designs directory says, per page and per component (ADR 0015), whether it is ready and which
 * files implement it, with the hashes of both sides when it was implemented; the design as it was
 * then is kept in `_implemented/`, so the next implementation is told what changed. The status is
 * worked out when it is asked for: the design's hash against the binding's, each file's against
 * its own. Code that changed is a flag, never read back into the design.
 */

import type { Comment } from "@ultrapaint/contracts/comments";
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import {
  type ComponentFile,
  type ComponentNote,
  componentsIn,
} from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  BadRequest,
  type ForbiddenPath,
  NotFound,
} from "@ultrapaint/contracts/errors";
import {
  type Binding,
  COMPONENT_TARGET_PREFIX,
  componentTarget,
  IMPLEMENTATION_FILE,
  type ImplementationChanges,
  type ImplementationEntry,
  type ImplementationItem,
  type ImplementationList,
  implementedFileOf,
  isComponentTarget,
} from "@ultrapaint/contracts/implementation";
import type { Page } from "@ultrapaint/contracts/pages";
import type { TokenDiff } from "@ultrapaint/contracts/sync";
import { describeDiff, diffTrees } from "@ultrapaint/design-document/diff";
import { newInstance, serialise } from "@ultrapaint/design-document/factories";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import {
  componentTokensIn,
  tokensUsed,
} from "@ultrapaint/design-document/tokens";
import { plural } from "@ultrapaint/shared/text";
import {
  drawsWords,
  systemComponentOf,
} from "@ultrapaint/system-components/catalogue";
import {
  Clock,
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  Stream,
} from "effect";
import { EventBus } from "../events.ts";
import { makeStamp } from "../file-stamp.ts";
import { componentHash, hashContent, stableJson } from "../hash.ts";
import { CodeSide } from "./code-side.ts";
import { CommentsService } from "./comments.ts";
import { readComponents } from "./components.ts";
import { DesignFiles } from "./design-files.ts";
import { DesignSystemService } from "./design-system.ts";
import { DocumentService } from "./documents.ts";
import { type EditFailure, EditService, type EditTransaction } from "./edit.ts";
import {
  type EntryEdit,
  emptyFile,
  implementationCodec,
  withEdits,
} from "./implementation-files.ts";
import { PagesService } from "./pages.ts";
import { ProjectPaths } from "./project-paths.ts";
import { handoffCall } from "./threads/agent-ways.ts";

/**
 * A comment pinned on a design as an implementation task carries it: a behaviour note, which the
 * design's hash takes in, or a page's plain comment (UP-235).
 */
export interface Note {
  readonly element: string | null;
  readonly id: string;
  readonly nodeId: string | null;
  readonly text: string;
}

/** A comment pinned on a page, as a task carries it (ADR 0017). */
export const commentNote = (c: Comment): Note => ({
  element: c.element,
  id: c.id,
  nodeId: c.nodeId,
  text: c.text,
});

/** The open comments of a kind of a canvas's that are pinned on a page, a resolved one done. */
const openOnPage =
  (kind: Comment["kind"]) =>
  (page: Page, comments: readonly Comment[]): Note[] =>
    comments
      .filter((c) => c.page === page.path && c.kind === kind && !c.resolved)
      .map(commentNote);

/** A page's open behaviour notes. */
export const pageNotes = openOnPage("behaviour");

/**
 * A page's open plain comments (UP-235): what the designer asked or said on it, which an
 * implementation answers in their threads. Not part of the design's hash: talk, not what the code
 * must do.
 */
export const pageComments = openOnPage("comment");

/** A component's behaviour note as a page's reads: its part where a node's name would be. */
export const componentNote = (n: ComponentNote): Note => ({
  element: n.slot ?? null,
  id: n.id,
  nodeId: null,
  text: n.text,
});

/**
 * A component's behaviour notes (ADR 0015), kept in its file. Deleted rather than resolved, so
 * every one is open.
 */
export const componentNotes = (component: ComponentFile): Note[] =>
  (component.notes ?? []).map(componentNote);

/** What a page was when it was implemented, or a component. */
export type Implemented =
  | {
      readonly kind: "page";
      readonly notes: readonly Note[];
      readonly root: DesignNode;
    }
  | { readonly kind: "component"; readonly component: ComponentFile };

/** A design as it is now: what it is, what it hashes to, and what is kept of it once implemented. */
export interface Current {
  /** The font its text inherits: the page's canvas's (`PageDefaults`), where it gives one. */
  readonly font?: string | undefined;
  readonly hash: string;
  readonly name: string;
  readonly page?: Page | undefined;
  readonly snapshot: Implemented;
  readonly target: string;
}

/** What a canvas gives its pages, as one reading of the designs has it. */
interface CanvasGives {
  readonly comments: readonly Comment[];
  /** The font a page's text inherits, where the canvas gives one. */
  readonly font: string | undefined;
}
type ReadCanvas = (canvas: string) => Effect.Effect<CanvasGives>;

/** A page as it was last read: its tree, and what the tree and its notes hash to. */
interface PageRead {
  readonly hash: string;
  /** The notes hashed, as JSON. */
  readonly notes: string;
  readonly root: DesignNode;
  /** The stamp of the page's file before it was read (`makeStamp`). */
  readonly stamp: string;
}

/** What telling which tokens a design waits on needs, read once for a whole list. */
interface TokenContext {
  readonly components: readonly ComponentFile[];
  readonly designSystem: DesignSystem | null;
  /** The code comparison's tokens whose design value has not reached the code, by name. */
  readonly waiting: ReadonlyMap<string, readonly TokenDiff[]>;
}

/** A system component as its board places it: with the props and the text a new one starts with. */
const placedOnBoard = (name: string) => {
  const meta = systemComponentOf(name);
  return newInstance(
    {
      example: meta?.example,
      importFrom: SYSTEM_FROM,
      name,
      text: meta?.text,
    },
    makeIdGenerator()
  );
};

/**
 * The tokens a design relies on (ADR 0013): a page's, with its text styles, the components it
 * places and the font its text inherits, or a component's, the components its tree places
 * included.
 */
const usesOf = (
  { font, snapshot }: Pick<Current, "font" | "snapshot">,
  ctx: TokenContext
): Set<string> => {
  const uses = (root: DesignNode) =>
    tokensUsed(root, ctx.designSystem, ctx.components, { drawsWords, font });
  if (snapshot.kind === "page") {
    return uses(snapshot.root);
  }
  const { component } = snapshot;
  return component.origin === "app"
    ? uses(component.tree)
    : new Set([
        ...componentTokensIn(component),
        ...uses(placedOnBoard(component.name)),
      ]);
};

/** The tokens a design relies on that wait for the code, sorted. */
const waitingOf = (found: Current, ctx: TokenContext): string[] =>
  [...usesOf(found, ctx)].filter((name) => ctx.waiting.has(name)).sort();

/** What changed between a design as it was implemented and as it is, a line each. */
const changedLines = (before: Implemented, now: Implemented): string[] => {
  if (before.kind === "page" && now.kind === "page") {
    const diff = describeDiff(diffTrees(before.root, now.root));
    return [
      ...(diff === "No changes." ? [] : diff.split("\n")),
      ...describeNoteChanges(before.notes, now.notes),
    ];
  }
  if (before.kind === "component" && now.kind === "component") {
    const { notes: _was, ...look } = before.component;
    const { notes: _is, ...after } = now.component;
    return [
      ...describeComponentChanges(look, after),
      ...describeNoteChanges(
        componentNotes(before.component),
        componentNotes(now.component)
      ),
    ];
  }
  return [];
};

/** Values by path, nested objects flattened: what a component's comparison goes through. */
const flatten = (
  value: unknown,
  prefix = "",
  into: Record<string, unknown> = {}
): Record<string, unknown> => {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    for (const [key, v] of Object.entries(value)) {
      flatten(v, prefix ? `${prefix}.${key}` : key, into);
    }
  } else {
    into[prefix] = value;
  }
  return into;
};

/** What changed in a component's file, a line per field. */
const describeComponentChanges = (
  before: Omit<ComponentFile, "notes">,
  after: Omit<ComponentFile, "notes">
): string[] => {
  const a = flatten(before);
  const b = flatten(after);
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const shown = (v: unknown) =>
    v === undefined ? "(none)" : JSON.stringify(v);
  return keys
    .filter((k) => stableJson(a[k]) !== stableJson(b[k]))
    .map((k) => `- ${k}: ${shown(a[k])} → ${shown(b[k])}`);
};

/** What changed in the behaviour notes, a line per note. */
const describeNoteChanges = (
  before: readonly Note[],
  after: readonly Note[]
): string[] => {
  const was = new Map(before.map((n) => [n.id, n]));
  const now = new Map(after.map((n) => [n.id, n]));
  const where = (n: Note) =>
    n.element ? ` on ${n.element}${n.nodeId ? ` (${n.nodeId})` : ""}` : "";
  return [
    ...after.flatMap((n) => {
      const old = was.get(n.id);
      if (!old) {
        return [`- new behaviour note${where(n)}: ${n.text}`];
      }
      return old.text === n.text
        ? []
        : [`- behaviour note${where(n)} now says: ${n.text}`];
    }),
    ...before
      .filter((n) => !now.has(n.id))
      .map((n) => `- behaviour note${where(n)} taken away: ${n.text}`),
  ];
};

export class ImplementationService extends Context.Service<
  ImplementationService,
  {
    readonly list: Effect.Effect<ImplementationList>;
    readonly item: (
      target: string
    ) => Effect.Effect<ImplementationItem, NotFound>;
    /**
     * A design as it is now, for an implementation task, by its canonical target: a page's id
     * or `component:<Name>`. A name an agent or a user wrote is `DesignTargets.resolve`'s.
     */
    readonly current: (target: string) => Effect.Effect<Current, NotFound>;
    readonly changes: (
      target: string
    ) => Effect.Effect<ImplementationChanges, NotFound>;
    /**
     * The design system's tokens whose value has not reached the code (ADR 0013): those the
     * design relies on, each with its comparison per theme, and how many others wait.
     */
    readonly tokens: (target: string) => Effect.Effect<
      {
        readonly others: number;
        readonly used: readonly TokenDiff[];
      },
      NotFound
    >;
    readonly setReady: (
      target: string,
      ready: boolean
    ) => Effect.Effect<ImplementationItem, NotFound | EditFailure>;
    /**
     * The design marked implemented by these files. `faithful` refuses while tokens the design
     * relies on wait for the code (ADR 0013): what an agent marks has to draw as designed.
     */
    readonly mark: (
      target: string,
      files: readonly string[],
      faithful?: boolean
    ) => Effect.Effect<
      ImplementationItem,
      NotFound | EditFailure | ForbiddenPath
    >;
    /** Several designs marked ready, or not, in one undo step; one implemented already is left. */
    readonly setReadyAll: (
      targets: readonly string[],
      ready: boolean
    ) => Effect.Effect<number, NotFound | EditFailure>;
    /**
     * A page kept as an exploration, which an agent judged no code draws (ADR 0017), or taken
     * back to a draft. Kept, its link to the code is dropped: that judgement replaces it. A
     * component is never one.
     */
    readonly setExploration: (
      target: string,
      exploration: boolean
    ) => Effect.Effect<ImplementationItem, NotFound | EditFailure>;
    readonly unbind: (
      target: string
    ) => Effect.Effect<void, NotFound | EditFailure>;
  }
>()("ultrapaint/server/ImplementationService") {
  static readonly layer = Layer.effect(
    ImplementationService,
    Effect.gen(function* () {
      const paths = yield* ProjectPaths;
      const edit = yield* EditService;
      const events = yield* EventBus;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const pages = yield* PagesService;
      const documents = yield* DocumentService;
      const comments = yield* CommentsService;
      const designSystems = yield* DesignSystemService;
      const code = yield* CodeSide;
      const fileAbs = path.join(paths.designsDir, IMPLEMENTATION_FILE);
      const fileRel = paths.relative(fileAbs);
      // The components as their files have them; read here, below `ComponentService`.
      const componentsNow = readComponents(paths.designsDir).pipe(
        Effect.map((l) => componentsIn(l.components)),
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, path)
      );

      const readFile = fs.readFileString(fileAbs).pipe(
        Effect.flatMap(implementationCodec.decode),
        // None yet, or one that does not read: nothing is bound. A broken file is not
        // overwritten until something is marked, which writes it whole.
        Effect.orElseSucceed(emptyFile)
      );

      /** Where the design as it was implemented is kept, repository-relative. */
      const snapshotRel = (target: string) =>
        paths.relative(path.join(paths.designsDir, implementedFileOf(target)));

      /**
       * What each canvas gives its pages, read once for however many of them one reading of the
       * designs asks about.
       */
      const canvasesOnce = (): ReadCanvas => {
        const read = new Map<string, CanvasGives>();
        return Effect.fnUntraced(function* (canvas: string) {
          const known = read.get(canvas);
          if (known !== undefined) {
            return known;
          }
          const found: CanvasGives = {
            comments: yield* comments.list(canvas).pipe(
              Effect.map((pinned) => pinned.comments),
              Effect.orElseSucceed((): readonly Comment[] => [])
            ),
            // A layout that does not read gives its pages nothing: they draw in their own font.
            font: yield* pages.readCanvas(canvas).pipe(
              Effect.map((layout) => layout.defaults?.font),
              Effect.orElseSucceed(() => undefined)
            ),
          };
          read.set(canvas, found);
          return found;
        });
      };

      /**
       * Every page as it was last read. A list is asked for after every change to the designs,
       * and a page's hash is the cost of its whole tree: a page whose file was not written since
       * is neither read nor hashed again, which costs a `stat` of it.
       */
      const stampOf = makeStamp(fs);
      const pagesRead = new Map<string, PageRead>();

      const pageName = (page: Page) =>
        [page.name, page.state].filter(Boolean).join(" · ");

      const pageCurrent = Effect.fnUntraced(function* (
        page: Page,
        canvases: ReadCanvas
      ): Effect.fn.Return<Current | null> {
        // Stamped before it is read: a write made meanwhile is seen by the next reading.
        const stamp = yield* stampOf([path.resolve(paths.root, page.file)]);
        const before = pagesRead.get(page.id);
        const root =
          before?.stamp === stamp
            ? before.root
            : ((yield* documents
                .get(page.id)
                .pipe(Effect.orElseSucceed(() => null)))?.root ?? null);
        if (!root) {
          // One that does not read is read again the next time: nothing says when it will.
          pagesRead.delete(page.id);
          return null;
        }
        const canvas = yield* canvases(page.canvas);
        const open = pageNotes(page, canvas.comments);
        const notes = stableJson(open);
        const hash =
          before?.root === root && before.notes === notes
            ? before.hash
            : hashContent(stableJson({ notes: open, root }));
        pagesRead.set(page.id, { hash, notes, root, stamp });
        const snapshot: Implemented = { kind: "page", notes: open, root };
        const found: Current = {
          font: canvas.font,
          hash,
          name: pageName(page),
          page,
          snapshot,
          target: page.id,
        };
        return found;
      });

      const componentCurrent = (component: ComponentFile): Current => ({
        hash: componentHash(component),
        name: component.name,
        snapshot: { component, kind: "component" },
        target: componentTarget(component.name),
      });

      /** Every design there is to implement, as it is now. */
      const everything = Effect.fnUntraced(function* (
        components: readonly ComponentFile[]
      ) {
        const { pages: all } = yield* pages.list;
        const canvases = canvasesOnce();
        const fromPages = yield* Effect.forEach(all, (page) =>
          pageCurrent(page, canvases)
        );
        const there = new Set(all.map((page) => page.id));
        for (const id of pagesRead.keys()) {
          if (!there.has(id)) {
            pagesRead.delete(id);
          }
        }
        return [
          ...fromPages.filter((c): c is Current => c !== null),
          ...components.map(componentCurrent),
        ];
      });

      const current = Effect.fn("ImplementationService.current")(function* (
        target: string
      ) {
        if (isComponentTarget(target)) {
          const name = target.slice(COMPONENT_TARGET_PREFIX.length);
          const component = (yield* componentsNow).find((c) => c.name === name);
          if (!component) {
            return yield* new NotFound({ message: `no component ${name}` });
          }
          return componentCurrent(component);
        }
        const { pages: all } = yield* pages.list;
        const page = all.find((p) => p.id === target);
        const found = page ? yield* pageCurrent(page, canvasesOnce()) : null;
        if (!found) {
          return yield* new NotFound({
            message: `no page ${target}: name a page by its id, or a component as component:<Name>`,
          });
        }
        return found;
      });

      const hashFiles = (files: readonly string[]) =>
        Effect.forEach(files, (file) =>
          fs.readFileString(paths.absolute(file)).pipe(
            Effect.map((text) => [file, hashContent(text)] as const),
            Effect.orElseSucceed(() => [file, null] as const)
          )
        );

      /** The design system, the components and what waits for the code, for a list of designs. */
      const tokenContextOf = Effect.fnUntraced(function* (
        components: readonly ComponentFile[]
      ): Effect.fn.Return<TokenContext> {
        const { designSystem } = yield* designSystems.get;
        const comparison = designSystem
          ? yield* code.comparison(designSystem)
          : null;
        const waiting = new Map<string, TokenDiff[]>();
        // No stylesheet read: nothing can be said to be missing from it.
        for (const d of comparison?.read ? comparison.diffs : []) {
          if (d.outcome === "source-behind" || d.outcome === "conflict") {
            waiting.set(d.name, [...(waiting.get(d.name) ?? []), d]);
          }
        }
        return { components, designSystem, waiting };
      });
      const tokenContext = Effect.flatMap(componentsNow, tokenContextOf);

      /** Where a design not bound stands: kept as an exploration, ready, or a draft (ADR 0017). */
      const unboundStatus = (entry: ImplementationEntry | undefined) => {
        if (entry?.exploration) {
          return "exploration";
        }
        return entry?.ready ? "ready" : "draft";
      };

      const itemOf = Effect.fnUntraced(function* (
        found: Current,
        entry: ImplementationEntry | undefined,
        ctx: TokenContext
      ) {
        const binding = entry?.implemented;
        const ready = entry?.ready ?? false;
        const kind = isComponentTarget(found.target) ? "component" : "page";
        const waiting = waitingOf(found, ctx);
        const tokens = waiting.length > 0 ? { tokens: waiting } : {};
        if (!binding) {
          return {
            changedFiles: [],
            codeChanged: false,
            designChanged: false,
            files: [],
            kind,
            name: found.name,
            ready,
            status: unboundStatus(entry),
            target: found.target,
            ...tokens,
          } satisfies ImplementationItem;
        }
        const hashes = yield* hashFiles(binding.files);
        const changedFiles = hashes
          .filter(
            ([file, hash]) => hash === null || binding.code[file] !== hash
          )
          .map(([file]) => file);
        const designChanged = binding.design !== found.hash;
        const codeChanged = changedFiles.length > 0;
        return {
          at: binding.at,
          changedFiles,
          codeChanged,
          designChanged,
          files: [...binding.files],
          kind,
          name: found.name,
          ready,
          status: designChanged || codeChanged ? "changed" : "implemented",
          target: found.target,
          ...tokens,
        } satisfies ImplementationItem;
      });

      const listNow: Effect.Effect<ImplementationList> = Effect.gen(
        function* () {
          const file = yield* readFile;
          const components = yield* componentsNow;
          const all = yield* everything(components);
          const ctx = yield* tokenContextOf(components);
          const items = yield* Effect.forEach(all, (found) =>
            itemOf(found, file.items[found.target], ctx)
          );
          return { items };
        }
      ).pipe(Effect.withSpan("ImplementationService.list"));

      /**
       * The list as the editors that follow it were last told, and whether one was given since
       * that is not it: an editor that read a list nobody was told is told the next, even where
       * that is the one told before.
       */
      let told: string | null = null;
      let readOther = false;

      const list = Effect.tap(listNow, (l) =>
        Effect.sync(() => {
          readOther ||= JSON.stringify(l) !== told;
        })
      );

      const item = Effect.fn("ImplementationService.item")(function* (
        target: string
      ) {
        const found = yield* current(target);
        const file = yield* readFile;
        return yield* itemOf(
          found,
          file.items[found.target],
          yield* tokenContext
        );
      });

      const tokens = Effect.fn("ImplementationService.tokens")(function* (
        target: string
      ) {
        const found = yield* current(target);
        const ctx = yield* tokenContext;
        const used = new Set(waitingOf(found, ctx));
        return {
          others: [...ctx.waiting.keys()].filter((name) => !used.has(name))
            .length,
          used: [...used].flatMap((name) => ctx.waiting.get(name) ?? []),
        };
      });

      /** Tells the editors the list, unless it is the one they have. */
      const publish = Effect.flatMap(listNow, (l) =>
        Effect.suspend(() => {
          const text = JSON.stringify(l);
          if (text === told && !readOther) {
            return Effect.void;
          }
          told = text;
          readOther = false;
          return events.publish("implementation", l);
        })
      );

      /** `implementation.json` with entries changed inside an action, read in it. */
      const editIn = Effect.fnUntraced(function* (
        tx: EditTransaction,
        editsOf: (
          items: Readonly<Record<string, ImplementationEntry>>
        ) => readonly EntryEdit[]
      ) {
        // Read in the action, so a change made meanwhile is kept. One that does not read is
        // written whole by the first mark.
        const file = yield* tx
          .readDocument(fileRel, implementationCodec)
          .pipe(Effect.catchTag("Conflict", () => Effect.succeed(emptyFile())));
        const edits = editsOf(file.items);
        if (edits.length === 0) {
          return;
        }
        yield* tx.write(
          fileRel,
          implementationCodec.encode({
            items: withEdits(file.items, edits),
            version: 1,
          })
        );
        for (const { snapshot } of edits) {
          if (snapshot) {
            yield* snapshot.text === null
              ? tx.remove(snapshot.rel)
              : tx.write(snapshot.rel, snapshot.text);
          }
        }
      });

      /** `implementation.json` with entries changed, and the files to write with them: one undo step. */
      const writeEntries = Effect.fnUntraced(function* (
        label: string,
        edits: readonly EntryEdit[]
      ) {
        yield* edit.transaction(label, (tx) => editIn(tx, () => edits));
        yield* publish;
      });

      /** `implementation.json` with one entry changed, and the files to write with it. */
      const writeEntry = (
        target: string,
        label: string,
        update: (entry: ImplementationEntry) => ImplementationEntry | null,
        snapshot?: { readonly rel: string; readonly text: string | null }
      ) =>
        writeEntries(label, [
          { target, update, ...(snapshot !== undefined && { snapshot }) },
        ]);

      /** A design ready, or not, as an entry has it: ready, it is no exploration (ADR 0017). */
      const readyIn =
        (ready: boolean) =>
        (entry: ImplementationEntry): ImplementationEntry | null => {
          const { exploration, ready: _ready, ...rest } = entry;
          const next = ready
            ? { ...rest, ready: true }
            : { ...rest, ...(exploration && { exploration }) };
          return Object.keys(next).length === 0 ? null : next;
        };

      const setReady = Effect.fn("ImplementationService.setReady")(function* (
        target: string,
        ready: boolean
      ) {
        const found = yield* current(target);
        yield* writeEntry(
          found.target,
          ready
            ? `Mark ${found.name} ready to implement`
            : `Mark ${found.name} not ready`,
          readyIn(ready)
        );
        return yield* item(found.target);
      });

      const setReadyAll = Effect.fn("ImplementationService.setReadyAll")(
        function* (targets: readonly string[], ready: boolean) {
          const found = yield* Effect.forEach(targets, current);
          const file = yield* readFile;
          // A design implemented already is past being ready.
          const open = found.filter(
            (f) => file.items[f.target]?.implemented === undefined
          );
          if (open.length === 0) {
            return 0;
          }
          yield* writeEntries(
            ready
              ? `Mark ${plural(open.length, "design")} ready to implement`
              : `Mark ${plural(open.length, "design")} not ready`,
            open.map((f) => ({ target: f.target, update: readyIn(ready) }))
          );
          return open.length;
        }
      );

      /** A design's binding to these files as it is now, checked: the files are there. */
      const bindingFor = Effect.fnUntraced(function* (
        found: Current,
        files: readonly string[],
        faithful: boolean,
        ctx: TokenContext | null
      ) {
        if (files.length === 0) {
          return yield* new BadRequest({
            message:
              "name the files that implement it, repository-relative or name:path in another code source: src/routes/orders.tsx, api:src/orders.ts",
          });
        }
        const waiting = faithful && ctx ? waitingOf(found, ctx) : [];
        if (waiting.length > 0) {
          return yield* new BadRequest({
            message: `${found.name} uses tokens whose design value has not reached the code: ${waiting.join(", ")}. Bring them over first (${handoffCall("export", "tokens, their names")}; where both sides changed one or never agreed on it, ask the user which value to keep), then mark it.`,
          });
        }
        const checked = yield* Effect.forEach(files, (file) =>
          Effect.map(paths.resolve(file), (abs) => paths.relative(abs))
        );
        const unique = [...new Set(checked)].sort();
        const hashes = yield* hashFiles(unique);
        const missing = hashes.filter(([, h]) => h === null).map(([f]) => f);
        if (missing.length > 0) {
          return yield* new BadRequest({
            message: `not in the project's code: ${missing.join(", ")}`,
          });
        }
        const binding: Binding = {
          at: yield* Clock.currentTimeMillis,
          code: Object.fromEntries(
            hashes.flatMap(([f, h]) => (h === null ? [] : [[f, h] as const]))
          ),
          design: found.hash,
          files: unique,
        };
        return {
          snapshot: {
            rel: snapshotRel(found.target),
            text: serialise(found.snapshot),
          },
          target: found.target,
          update: (entry: ImplementationEntry): ImplementationEntry => {
            const { exploration: _exploration, ready: _ready, ...rest } = entry;
            return { ...rest, implemented: binding };
          },
        };
      });

      const mark = Effect.fn("ImplementationService.mark")(function* (
        target: string,
        files: readonly string[],
        faithful = false
      ) {
        const found = yield* current(target);
        const change = yield* bindingFor(
          found,
          files,
          faithful,
          faithful ? yield* tokenContext : null
        );
        yield* writeEntries(`Mark ${found.name} implemented`, [change]);
        return yield* item(found.target);
      });

      /** The design as it was implemented, removed with its link where it is kept. */
      const snapshotRemoval = Effect.fnUntraced(function* (target: string) {
        const rel = snapshotRel(target);
        const kept = yield* fs
          .exists(path.resolve(paths.root, rel))
          .pipe(Effect.orElseSucceed(() => false));
        return kept ? { rel, text: null } : undefined;
      });

      const setExploration = Effect.fn("ImplementationService.setExploration")(
        function* (target: string, exploration: boolean) {
          const found = yield* current(target);
          if (isComponentTarget(found.target)) {
            return yield* new BadRequest({
              message: `a component is no exploration: ${found.name} is drawn by code, or not implemented yet`,
            });
          }
          if (exploration) {
            yield* writeEntry(
              found.target,
              `Keep ${found.name} as an exploration`,
              () => ({ exploration: true }),
              yield* snapshotRemoval(found.target)
            );
          } else {
            yield* writeEntry(
              found.target,
              `Mark ${found.name} not an exploration`,
              ({ exploration: _exploration, ...rest }) =>
                Object.keys(rest).length === 0 ? null : rest
            );
          }
          return yield* item(found.target);
        }
      );

      const unbind = Effect.fn("ImplementationService.unbind")(function* (
        target: string
      ) {
        const found = yield* current(target);
        const file = yield* readFile;
        if (!file.items[found.target]) {
          return;
        }
        yield* writeEntry(
          found.target,
          `Unlink ${found.name} from its code`,
          () => null,
          yield* snapshotRemoval(found.target)
        );
      });

      /** The design as it was implemented, and the binding, when it was. */
      const implemented = (target: string) =>
        Effect.gen(function* () {
          const file = yield* readFile;
          const binding = file.items[target]?.implemented;
          if (!binding) {
            return null;
          }
          const snapshot = yield* fs
            .readFileString(path.resolve(paths.root, snapshotRel(target)))
            .pipe(
              Effect.flatMap((text) =>
                Effect.try(() => JSON.parse(text) as Implemented)
              ),
              // A snapshot taken away or not readable: the binding still holds, the diff not.
              Effect.orElseSucceed(() => null)
            );
          return { binding, snapshot };
        });

      const changes = Effect.fn("ImplementationService.changes")(function* (
        target: string
      ) {
        const found = yield* current(target);
        const was = yield* implemented(found.target);
        if (!was) {
          return {
            empty: false,
            implemented: false,
            text: `${found.name} has not been implemented yet.`,
          } satisfies ImplementationChanges;
        }
        if (was.binding.design === found.hash) {
          return {
            empty: true,
            implemented: true,
            text: "No changes.",
          } satisfies ImplementationChanges;
        }
        const now = found.snapshot;
        const before = was.snapshot;
        if (!before || before.kind !== now.kind) {
          return {
            empty: false,
            implemented: true,
            text: "The design changed, and how it was when it was implemented is not kept: implement it as it is now.",
          } satisfies ImplementationChanges;
        }
        const lines = changedLines(before, now);
        return {
          empty: lines.length === 0,
          implemented: true,
          text: lines.length === 0 ? "No changes." : lines.join("\n"),
        } satisfies ImplementationChanges;
      });

      // What the status reads changed: the file, a page, a component, a comment.
      const poke = <A, E, R>(stream: Stream.Stream<A, E, R>) =>
        Stream.map(stream, () => undefined);
      yield* Stream.mergeAll(
        [
          poke((yield* DesignFiles).changes(["implementation"])),
          // A canvas too, whose font its pages' text inherits: its file is a document.
          poke(events.subscribe("document")),
          poke(events.subscribe("pages")),
          poke(events.subscribe("components")),
          poke(events.subscribe("comments")),
          // A token exported, or changed in the design: what waits for the code moved.
          poke(events.subscribe("designSystem")),
        ],
        { concurrency: "unbounded" }
      ).pipe(
        Stream.debounce("300 millis"),
        Stream.runForEach(() => Effect.ignore(publish, { log: true })),
        Effect.forkScoped
      );

      return ImplementationService.of({
        changes,
        current,
        item,
        list,
        mark,
        setExploration,
        setReady,
        setReadyAll,
        tokens,
        unbind,
      });
    })
  );
}
