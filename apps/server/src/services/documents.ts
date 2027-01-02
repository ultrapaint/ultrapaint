import { APP_FROM } from "@ultrapaint/contracts/component-names";
import type { PartsMoved } from "@ultrapaint/contracts/component-parts";
import {
  type AppComponentFile,
  COMPONENT_EXTENSION,
  COMPONENTS_DIR,
  type ComponentFile,
  componentDocOf,
  componentFileOf,
  componentOfDoc,
} from "@ultrapaint/contracts/components";
import { DESIGN_SYSTEM_FILE } from "@ultrapaint/contracts/design-system";
import {
  type AppliedChanges,
  type ApplyInput,
  DesignNode,
  type DocOp,
  type DocumentChange,
  type DocumentEdit,
  type DocumentState,
} from "@ultrapaint/contracts/document";
import {
  BadRequest,
  Conflict,
  NotFound,
  Stale,
} from "@ultrapaint/contracts/errors";
import {
  ASSETS_DIR,
  type PlaceInput,
  type UploadAssetInput,
} from "@ultrapaint/contracts/pages";
import { variationsFileOf } from "@ultrapaint/contracts/variations";
import {
  type Breakpoint,
  breakpointsOf,
} from "@ultrapaint/design-document/breakpoints";
import { serialiseDocument } from "@ultrapaint/design-document/format";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import {
  findLayer,
  isInstanceLayer,
  LAYER_SEPARATOR,
  throughProperties,
} from "@ultrapaint/design-document/instance-layers";
import {
  applyOps,
  type Copy,
  cloneJson,
  DocumentOpError,
  type Found,
} from "@ultrapaint/design-document/ops";
import {
  type Follow,
  overridesFollowing,
} from "@ultrapaint/design-document/overrides-following";
import { changedNodes } from "@ultrapaint/design-document/patch";
import { withPartsMoved } from "@ultrapaint/design-document/properties-around";
import {
  canvasDocOf,
  canvasOfDoc,
  canvasRoot,
  childrenOf,
  DOCUMENT_VERSION,
  findNode,
  idsOf,
  isPageFile,
  walk,
} from "@ultrapaint/design-document/tree";
import { CANVAS_FILE, ROOT_CANVAS } from "@ultrapaint/shared/canvas";
import { slugOf } from "@ultrapaint/shared/path";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  Schema,
  Semaphore,
  Stream,
} from "effect";
import { EventBus } from "../events.ts";
import { makeExists } from "../fs-exists.ts";
import { makeWalk } from "../fs-walk.ts";
import { hashContent, toPosix } from "../hash.ts";
import { CanvasFiles } from "./canvas-files.ts";
import { CodeSide } from "./code-side.ts";
import {
  componentText,
  partDroppedBy,
  problemOf,
  readComponentFile,
  withTree,
} from "./component-files.ts";
import { DesignFiles } from "./design-files.ts";
import { readDesignSystem } from "./design-system-files.ts";
import { appFileAmong, movedIn, overridesInText } from "./detach-following.ts";
import { decodePage, messageOf, parseDocument } from "./document-file.ts";
import { DESIGN_TOKENS_FILE } from "./dtcg.ts";
import { type EditFailure, EditService, type EditTransaction } from "./edit.ts";
import { PagesService } from "./pages.ts";
import { isIgnoredDir } from "./pages-layout.ts";
import { ProjectPaths } from "./project-paths.ts";
import { refusedAt } from "./refused-at.ts";
import {
  drawnWith,
  setsFollowed,
  setsStillDrawn,
  variationsCodec,
  writeSets,
} from "./variations-file.ts";

const decodeNodes = Schema.decodeUnknownEffect(Schema.Array(DesignNode));
const decodeNode = Schema.decodeUnknownEffect(DesignNode);

const IMAGE_EXTENSIONS = new Set([
  "avif",
  "gif",
  "jpeg",
  "jpg",
  "png",
  "svg",
  "webp",
]);
/** The largest image a design takes, uploaded or, for a picture, from the web (ADR 0008). */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
/**
 * How much text's trees are kept, in characters, so the same text is parsed once: every page of a
 * large project (a hundred pages are some 3 million), which one listing reads in turn.
 */
const PARSED_CHARS_KEPT = 8_000_000;

/** What a document is on disk: its text, and the tree it holds when it holds one. */
interface Loaded {
  readonly hash: string;
  readonly problem?: string | undefined;
  readonly root: DesignNode | null;
  readonly text: string | null;
}

/** What `apply`'s `alongside` works with: the step's files, and the documents as they are in it. */
export interface ApplyStep {
  /**
   * Operations applied to `tree`, a variation not in use of a node of `doc` (ADR 0003), as an
   * edit of the document applies them, on the document drawn with `tree` in that node's place.
   * Refused when the document drawn so would not be valid. Nothing is written: the variation's
   * set keeps the tree it answers with.
   */
  readonly applyTo: (
    doc: string,
    tree: DesignNode,
    ops: readonly DocOp[]
  ) => Effect.Effect<OpsApplied, EditFailure>;
  /** The design system's breakpoints, smallest first. */
  readonly breakpoints: Effect.Effect<readonly Breakpoint[], EditFailure>;
  /**
   * Follows a change in every document the designs hold (ADR 0015): its variations not in use
   * are written, and what its tree takes is answered as the edits to add to the step. A file
   * that cannot be read is left as it is, and one the change does nothing to is not written.
   */
  readonly follow: (
    follow: Follow
  ) => Effect.Effect<readonly DocumentEdit[], EditFailure>;
  readonly get: (doc: string) => Effect.Effect<DocumentState, EditFailure>;
  readonly tx: EditTransaction;
}

/**
 * What operations did to a tree: it as they left it, and what they created, copied and found;
 * with the app components read for them (`appFiles`), by name, which draw the layers they name
 * and those of the instances they put in.
 */
export type OpsApplied = ReturnType<typeof applyOps> & {
  readonly appFiles: ReadonlyMap<string, AppComponentFile>;
};

/** A step's transaction that reads as it does and writes nothing: to check what would be written. */
const readOnly = (tx: EditTransaction): EditTransaction => ({
  ...tx,
  create: () => Effect.void,
  move: () => Effect.void,
  remove: () => Effect.void,
  write: () => Effect.void,
});

/** What `alongside` adds to the step: more edits, or nothing but its files. */
type Alongside = readonly DocumentEdit[] | undefined;

/** How `apply` takes what its edits do to an app component's file. */
export interface ApplyOptions {
  /**
   * Its slots and the nodes its properties set are kept: an edit that takes one's node out is
   * refused, where the editor's own lets them go with their node (`withTree`). An agent's edit
   * through the tools (UP-230): taking one out is `handoff`'s change's, which follows into
   * every instance.
   */
  readonly keepParts?: boolean;
}

/**
 * What applying edits gives: the ids the operations created, each document touched as it is now
 * and as the editors were told it (ADR 0015).
 */
export interface Applied extends AppliedChanges {
  /** The app components read for the request's own edits, by name (`OpsApplied`). */
  readonly appFiles: ReadonlyMap<string, AppComponentFile>;
  /** Each node the request's operations gave a new id, by the id it had, in their order. */
  readonly copies: readonly Copy[];
  readonly documents: readonly DocumentState[];
  /** The request's own updates, inserts and replaces with what they found (`inertFields`). */
  readonly found: readonly Found[];
}

/**
 * The design documents of the open project: every page (`<route>.page.json`) and every canvas's
 * canvas (the nodes of `canvas.json`). Reads them, applies operations to them as one undo step
 * per request, and tells the editor whenever one changes — from an edit, an undo, an agent or a
 * checkout. A file that cannot be read as a document is reported, never overwritten.
 */
export class DocumentService extends Context.Service<
  DocumentService,
  {
    /**
     * Applies the edits as one undo step; `alongside` changes other files of the designs in the
     * same step (a component's file written as an instance of it takes a node's place), and may
     * give edits of its own, made of the documents as they are under the journal (`step.get`,
     * `step.follow`), so no edit made meanwhile fails or is lost. An app component's tree edited
     * is refused when it would leave its file wrong among the others (`problemOf`): placing
     * itself, say. Answers with each document touched and its change as the editors were told it.
     */
    readonly apply: (
      input: ApplyInput,
      alongside?: (step: ApplyStep) => Effect.Effect<Alongside, EditFailure>,
      options?: ApplyOptions
    ) => Effect.Effect<Applied, EditFailure | Conflict>;
    /** The document a file of the designs is (repo-relative), or null when it is none. */
    readonly documentOf: (file: string) => string | null;
    /** The file behind a document, repo-relative. */
    readonly fileOf: (doc: string) => Effect.Effect<string, EditFailure>;
    readonly get: (
      doc: string
    ) => Effect.Effect<DocumentState, NotFound | EditFailure>;
    readonly list: (
      canvas: string
    ) => Effect.Effect<readonly DocumentState[], EditFailure>;
    /**
     * Saves pages' frames and nodes of their canvas placed together, all of them or none, as one
     * undo step (ADR 0024), over what is saved when it runs. A page or a node deleted since is
     * left out, where `apply` refuses an operation on a node that is not there; with nothing left
     * there is no step.
     */
    readonly place: (
      input: PlaceInput
    ) => Effect.Effect<Applied, EditFailure | Conflict>;
    /** Saves an image into the shared assets; answers with the path a node shows it by. */
    readonly upload: (
      input: UploadAssetInput
    ) => Effect.Effect<{ readonly src: string }, EditFailure>;
  }
>()("ultrapaint/server/DocumentService") {
  static readonly layer = Layer.effect(
    DocumentService,
    Effect.gen(function* () {
      const paths = yield* ProjectPaths;
      const edit = yield* EditService;
      const pages = yield* PagesService;
      const canvasFiles = yield* CanvasFiles;
      const events = yield* EventBus;
      const designFiles = yield* DesignFiles;
      const code = yield* CodeSide;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = paths.designsDir;
      // Two uploads at once would choose the same free name.
      const naming = yield* Semaphore.make(1);

      const exists = makeExists(fs);
      const walkFiles = makeWalk(fs, path);

      /** The file behind a document, repo-relative. */
      const fileOf = Effect.fnUntraced(function* (doc: string) {
        const canvas = canvasOfDoc(doc);
        if (canvas !== null) {
          return yield* pages.canvasFile(canvas);
        }
        const component = componentOfDoc(doc);
        if (component !== null) {
          return paths.relative(
            yield* paths.resolve(path.join(root, componentFileOf(component)))
          );
        }
        if (!isPageFile(doc)) {
          return yield* new BadRequest({
            message: `${doc} is not a page or a canvas`,
          });
        }
        return paths.relative(yield* paths.resolve(path.join(root, doc)));
      });

      /** An app component's file as the document of its tree (ADR 0015), or why it is not one. */
      const componentLoaded = (text: string): Loaded => {
        const read = readComponentFile(text);
        if ("component" in read && read.component.origin === "app") {
          return { hash: hashContent(text), root: read.component.tree, text };
        }
        return {
          hash: hashContent(text),
          problem: `not an app component: ${"problem" in read ? read.problem : `${read.component.name} is a system component's look`}`,
          root: null,
          text,
        };
      };

      /**
       * The latest documents read, by their text's hash: an edit reads its document before the
       * step, in it, and again to tell the editor, and the text is the same each time but the last,
       * which the step wrote and knows the tree of. The least recently read go first.
       */
      const parsedByHash = new Map<
        string,
        {
          readonly length: number;
          readonly parsed: Effect.Success<ReturnType<typeof parseDocument>>;
        }
      >();
      let parsedLength = 0;
      const dropParsed = (key: string) => {
        parsedLength -= parsedByHash.get(key)?.length ?? 0;
        parsedByHash.delete(key);
      };
      const keepParsed = (
        key: string,
        length: number,
        parsed: Effect.Success<ReturnType<typeof parseDocument>>
      ) => {
        dropParsed(key);
        parsedByHash.set(key, { length, parsed });
        parsedLength += length;
        for (const oldest of parsedByHash.keys()) {
          if (parsedLength <= PARSED_CHARS_KEPT || oldest === key) {
            break;
          }
          dropParsed(oldest);
        }
      };

      /**
       * What a document's text is as a document, or why it is not one. `canvas` is the file of
       * the canvas whose text it is, null for a page's.
       */
      const loadedFrom = Effect.fnUntraced(function* (
        text: string,
        canvas: string | null
      ) {
        const hash = hashContent(text);
        const key = `${canvas === null ? "page" : "canvas"}:${hash}`;
        const parsed =
          parsedByHash.get(key)?.parsed ??
          (yield* canvas === null
            ? parseDocument(text)
            : parseDocument(text, (t) => canvasFiles.read(canvas, t)));
        keepParsed(key, text.length, parsed);
        const loaded: Loaded =
          "problem" in parsed
            ? { hash, problem: parsed.problem, root: null, text }
            : { hash, root: parsed.root, text };
        return { filled: "filled" in parsed && parsed.filled, loaded };
      });

      /**
       * Reads a document. Ids a hand-written file leaves out are filled in and written back,
       * outside the undo history: the file then says what the editor and agents call its nodes.
       * The write goes through the journal, so it is atomic, made one writer at a time, and the
       * steps that recorded the file see it. Inside a transaction, which holds the journal,
       * `persist` is false: the ids are filled in what is read, and the action writes them.
       */
      const load = Effect.fnUntraced(function* (
        doc: string,
        persist = true
      ): Effect.fn.Return<Loaded, EditFailure> {
        const rel = yield* fileOf(doc);
        const abs = yield* paths.resolve(rel);
        const text = yield* fs.readFileString(abs).pipe(
          // A document deleted, or deleted while it was read, is one that is not there.
          Effect.catchReason("PlatformError", "NotFound", () =>
            Effect.succeed(null)
          ),
          Effect.mapError(
            (error) =>
              new Conflict({
                message: `${rel} cannot be read: ${error.message}`,
              })
          )
        );
        const canvas = canvasOfDoc(doc) === null ? null : rel;
        if (text !== null && componentOfDoc(doc) !== null) {
          return componentLoaded(text);
        }
        if (text === null) {
          const missing: Loaded = {
            hash: "",
            root: canvas === null ? null : canvasRoot([]),
            text,
          };
          return missing;
        }
        const read = yield* loadedFrom(text, canvas);
        if (!(read.filled && persist)) {
          return read.loaded;
        }
        const written = yield* edit
          .amend(rel, (content) =>
            content === null
              ? Effect.fail(new NotFound({ message: `${rel} is gone` }))
              : Effect.map(withIds(content, canvas), (next) => {
                  const kept = next ?? content;
                  return [kept, kept] as const;
                })
          )
          .pipe(Effect.catchTag("NotFound", () => Effect.succeed(null)));
        if (written === null) {
          return read.loaded;
        }
        return (yield* loadedFrom(written, canvas)).loaded;
      });

      /**
       * The text a document should have, with the ids it leaves out filled in; null when none
       * are missing, or it is not a document.
       */
      const withIds = (text: string, canvas: string | null) =>
        canvas === null
          ? Effect.map(parseDocument(text), (parsed) =>
              "problem" in parsed || !parsed.filled
                ? null
                : serialiseDocument({
                    root: parsed.root,
                    version: DOCUMENT_VERSION,
                  })
            )
          : canvasFiles.read(canvas, text).pipe(
              Effect.map(({ filled, layout }) =>
                filled ? canvasFiles.codec(canvas).encode(layout) : null
              ),
              Effect.orElseSucceed(() => null)
            );

      const stateOf = (doc: string, loaded: Loaded): DocumentState => ({
        doc,
        hash: loaded.hash,
        ...(loaded.problem !== undefined && { problem: loaded.problem }),
        root: loaded.root,
      });

      const get = Effect.fn("DocumentService.get")(function* (doc: string) {
        const loaded = yield* load(doc);
        if (loaded.text === null && canvasOfDoc(doc) === null) {
          return yield* new NotFound({ message: `no page ${doc}` });
        }
        return stateOf(doc, loaded);
      });

      /** The documents of a canvas, read and their ids written. */
      const list = Effect.fn("DocumentService.list")(function* (
        canvas: string
      ) {
        const { pages: all } = yield* pages.list;
        const docs = [
          ...all.filter((p) => p.canvas === canvas).map((p) => p.id),
          canvasDocOf(canvas),
        ];
        return yield* Effect.forEach(
          docs,
          (doc) => Effect.map(load(doc), (loaded) => stateOf(doc, loaded)),
          { concurrency: 8 }
        );
      });

      // Inside a step, which holds the journal: nothing is written but by the step.
      const stateIn = (doc: string) =>
        Effect.map(load(doc, false), (loaded) => stateOf(doc, loaded));

      /**
       * Every published state and the change it was told as, so an event is sent once per change
       * whoever caused it, and says what changed since the state published before.
       */
      const published = new Map<
        string,
        { readonly change: DocumentChange; readonly state: DocumentState }
      >();
      const changeSince = (
        before: DocumentState | undefined,
        state: DocumentState
      ): DocumentChange => {
        if (
          before?.root &&
          state.root &&
          before.problem === undefined &&
          state.problem === undefined
        ) {
          const nodes = changedNodes(before.root, state.root);
          if (nodes) {
            return {
              doc: state.doc,
              from: before.hash,
              hash: state.hash,
              nodes,
              rootId: state.root.id,
            };
          }
        }
        return state;
      };
      /** Tells the editors of a state they were not told yet; answers with it as they were told. */
      const publish = (state: DocumentState) =>
        Effect.suspend((): Effect.Effect<DocumentChange> => {
          const before = published.get(state.doc);
          if (before?.state.hash === state.hash) {
            return Effect.succeed(before.change);
          }
          const change = changeSince(before?.state, state);
          published.set(state.doc, { change, state });
          return Effect.as(events.publish("document", change), change);
        });

      /** The components' files as the step has them: what one edited is checked among. */
      const componentFilesIn = Effect.fnUntraced(function* (
        tx: EditTransaction
      ) {
        const dir = path.join(root, COMPONENTS_DIR);
        const names = yield* fs.readDirectory(dir).pipe(
          // No components yet: the directory comes with the first.
          Effect.catchReason("PlatformError", "NotFound", () =>
            Effect.succeed<string[]>([])
          ),
          Effect.mapError(
            (error) =>
              new Conflict({
                message: `${COMPONENTS_DIR} cannot be read: ${error.message}`,
              })
          )
        );
        const texts = yield* Effect.forEach(
          names.filter((n) => n.endsWith(COMPONENT_EXTENSION)),
          (n) => tx.read(paths.relative(path.join(dir, n)))
        );
        return texts.flatMap((text): ComponentFile[] => {
          const read = text === null ? null : readComponentFile(text);
          return read && "component" in read ? [read.component] : [];
        });
      });

      /**
       * An app component's file with its tree edited, or why it cannot be: wrong among the others
       * where it was not before (`problemOf`), or, with `keepParts`, a slot or a property's node
       * taken out. `moved` says what its slots and properties name of an instance detached.
       */
      const componentEdited = Effect.fnUntraced(function* (
        tx: EditTransaction,
        file: AppComponentFile,
        tree: DesignNode,
        options: ApplyOptions,
        moved: readonly PartsMoved[]
      ) {
        const placed = withPartsMoved(file, moved, tree);
        const next = withTree(placed, tree);
        const others = yield* componentFilesIn(tx);
        const problem =
          (options.keepParts ? partDroppedBy(tree, placed) : undefined) ??
          (problemOf(file, others) === undefined
            ? problemOf(next, others)
            : undefined);
        if (problem !== undefined) {
          return yield* new BadRequest({
            message: `${file.name} cannot be changed so: ${problem}`,
          });
        }
        return next;
      });

      /** A document's edited tree written to its file: a page's, a canvas's, a component's. */
      const writeDocument = Effect.fnUntraced(function* (
        tx: EditTransaction,
        doc: string,
        loaded: Loaded,
        edited: DesignNode,
        options: ApplyOptions,
        moved: readonly PartsMoved[] = []
      ) {
        const invalid = (error: { message: string }) =>
          new BadRequest({
            message: `the result is not a valid document: ${error.message}`,
          });
        /** A decode's refusal of `input`, placed by node id and field as the agent wrote them. */
        const refused = (input: unknown) => (error: Schema.SchemaError) =>
          invalid({ message: refusedAt(error, input) });
        const canvas = canvasOfDoc(doc);
        if (componentOfDoc(doc) !== null) {
          const tree = yield* decodeNode(edited).pipe(
            Effect.mapError(refused(edited))
          );
          const read = readComponentFile(loaded.text ?? "");
          if (!("component" in read && read.component.origin === "app")) {
            return yield* invalid({
              message:
                "problem" in read ? read.problem : "not an app component",
            });
          }
          yield* tx.write(
            yield* fileOf(doc),
            componentText(
              yield* componentEdited(tx, read.component, tree, options, moved)
            )
          );
        } else if (canvas === null) {
          const page = { root: edited, version: DOCUMENT_VERSION };
          const document = yield* decodePage(page).pipe(
            Effect.mapError(refused(page))
          );
          const text = serialiseDocument(document);
          keepParsed(`page:${hashContent(text)}`, text.length, {
            filled: false,
            root: document.root,
          });
          yield* tx.write(yield* fileOf(doc), text);
        } else {
          const loose = childrenOf(edited);
          const nodes = yield* decodeNodes(loose).pipe(
            Effect.mapError(refused(loose))
          );
          yield* pages.updateCanvas(tx, canvas, (layout) => ({
            ...layout,
            nodes,
          }));
        }
      });

      /**
       * The variations of things an edit took out of a document go with them, in its step
       * (ADR 0021); a set whose thing a variation not in use still draws stays.
       */
      const dropSetsGone = Effect.fnUntraced(function* (
        tx: EditTransaction,
        doc: string,
        tree: DesignNode
      ) {
        const file = variationsFileOf(yield* fileOf(doc));
        const text = yield* tx.read(file);
        if (text === null) {
          return;
        }
        // A file that does not read (a merge left half done) is left as it is, for the person to
        // mend: an edit of the page is no reason to refuse.
        const sets = yield* variationsCodec(file)
          .decode(text)
          .pipe(Effect.catchTag("Conflict", () => Effect.succeed(null)));
        const kept = sets === null ? null : setsStillDrawn(sets, tree);
        if (kept !== null && kept !== sets) {
          yield* writeSets(tx, file, kept);
        }
      });

      /**
       * The app components the layers these operations name are drawn through (ADR 0015), by
       * name: what tells a field a property sets from an instance override of it. Those of the
       * layers an instance put in overrides too, which draw what its overrides set (`inertFields`).
       */
      const layerFiles = Effect.fnUntraced(function* (
        tree: DesignNode,
        ops: readonly DocOp[]
      ) {
        const files = new Map<string, AppComponentFile>();
        const read = Effect.fnUntraced(function* (name: string) {
          const known = files.get(name);
          if (known) {
            return known;
          }
          const { text } = yield* load(componentDocOf(name), false);
          const found = text === null ? null : readComponentFile(text);
          const file =
            found && "component" in found && found.component.origin === "app"
              ? found.component
              : undefined;
          if (file) {
            files.set(name, file);
          }
          return file;
        });
        // An instance the batch inserts is looked for among what it inserts too.
        const inserted = ops.flatMap((op) =>
          op.op === "insert" || op.op === "replace" ? [op.node] : []
        );
        // The instance a layer's way starts at: the tree's, and any the batch puts in its place.
        const namedIn = (id: string) =>
          [tree, ...inserted].flatMap((n) => findNode(n, id) ?? []);
        /** Reads the component of each instance on the way from `start`, layer by layer. */
        const readAlong = Effect.fnUntraced(function* (
          start: DesignNode,
          way: readonly string[]
        ) {
          let node: DesignNode | null = start;
          for (const id of way) {
            if (node?.type !== "instance") {
              return;
            }
            const file: AppComponentFile | undefined = yield* read(
              node.component
            );
            node = file ? findNode(file.tree, id) : null;
          }
        });
        for (const op of ops) {
          if ("id" in op && isInstanceLayer(op.id)) {
            const [first = "", ...rest] = op.id.split(LAYER_SEPARATOR);
            for (const start of namedIn(first)) {
              yield* readAlong(start, rest);
            }
          }
        }
        // The layers an app component's instance put in overrides, each read along its way.
        const overridden = inserted.flatMap((put) =>
          Array.from(walk(put)).flatMap((node) =>
            node.type === "instance" && node.from === APP_FROM
              ? Object.keys(node.overrides ?? {}).map((layer) => ({
                  node,
                  way: layer.split(LAYER_SEPARATOR),
                }))
              : []
          )
        );
        for (const { node, way } of overridden) {
          // Read only to tell what the overrides set that did nothing (`inertFields`): a
          // component that cannot be read leaves its layers unjudged, never the edit refused.
          yield* readAlong(node, way).pipe(
            Effect.catchTag("Conflict", () => Effect.void)
          );
        }
        return files;
      });

      /** Operations applied to a document's tree, as every edit of one applies them. */
      const opsApplied = Effect.fnUntraced(function* (
        doc: string,
        tree: DesignNode,
        ops: readonly DocOp[]
      ) {
        const appFiles = yield* layerFiles(tree, ops);
        const fileOfLayer = (name: string) => appFiles.get(name);
        const applied = yield* Effect.try({
          catch: (error) =>
            new BadRequest({
              message:
                error instanceof DocumentOpError
                  ? error.message
                  : `the operations could not be applied: ${messageOf(error)}`,
            }),
          try: () =>
            applyOps(tree, ops, {
              canvas: canvasOfDoc(doc) !== null,
              // What a layer of an instance may be turned into is its own kind's to say, on
              // the tree as the batch has it, copied: an edit made in place is no cache's.
              kindOf: (layer, now) =>
                findLayer(cloneJson(now), layer, fileOfLayer)?.type,
              next: makeIdGenerator(idsOf(tree)),
              // A field of an instance's layer that a property sets is set as the property,
              // an instance the batch inserted before it included.
              route: (op, now) =>
                "id" in op && isInstanceLayer(op.id)
                  ? throughProperties([op], cloneJson(now), fileOfLayer)
                  : [op],
            }),
        });
        return { ...applied, appFiles } satisfies OpsApplied;
      });

      /**
       * `ApplyStep.applyTo`: operations applied to a variation's tree on the document drawn with
       * it in its node's place, so its ids are the document's and the result is checked as the
       * document would be written with it in use; answers with the variation's tree after.
       */
      const applyToIn =
        (tx: EditTransaction, options: ApplyOptions) =>
        (doc: string, tree: DesignNode, ops: readonly DocOp[]) =>
          Effect.gen(function* () {
            const loaded = yield* load(doc, false);
            if (loaded.problem !== undefined || loaded.root === null) {
              return yield* new BadRequest({
                message: `${doc} cannot be edited: ${loaded.problem ?? "it does not exist"}`,
              });
            }
            const drawn = drawnWith(loaded.root, tree);
            if (drawn === null) {
              return yield* new BadRequest({
                message: `${tree.id} is drawn only in another variation not in use: put that one in use first`,
              });
            }
            const result = yield* opsApplied(doc, drawn, ops);
            const after = findNode(result.root, tree.id);
            if (after === null) {
              return yield* new BadRequest({
                message: `the operations take out ${tree.id}, which the variation draws`,
              });
            }
            // Checked as it would be written, and written nowhere.
            yield* writeDocument(
              readOnly(tx),
              doc,
              loaded,
              result.root,
              options
            );
            return { ...result, root: after } satisfies OpsApplied;
          });

      /**
       * Every document the designs hold, whether the editor lists it or not: pages, in a state
       * and the page variants from before ADR 0021 too, canvases and app components.
       */
      const everyDoc = Effect.map(
        walkFiles(root, {
          includeFile: (name) =>
            name === CANVAS_FILE ||
            name.endsWith(COMPONENT_EXTENSION) ||
            isPageFile(name),
          skipDir: isIgnoredDir,
        }),
        (files) => files.flatMap((file) => docOfFile(file) ?? [])
      );

      /** The refusal of a detach whose instance overrides could not follow, as a file does not read. */
      const undetached = (file: string, problem: string) =>
        new BadRequest({
          message: `nothing was detached: ${file} cannot be read, and what the documents change in this instance would be lost. Mend it and detach again (${problem})`,
        });

      /** A document's tree; refused where it does not read and has such an instance override. */
      const followableRoot = Effect.fnUntraced(function* (
        doc: string,
        gone: readonly PartsMoved[]
      ) {
        const { problem, root: tree, text } = yield* load(doc, false);
        return problem !== undefined && overridesInText(text ?? "", gone)
          ? yield* undetached(yield* fileOf(doc), problem)
          : tree;
      });

      /** A document's variations, none where they do not read and have no such instance override. */
      const followableSets = (
        file: string,
        text: string,
        gone: readonly PartsMoved[]
      ) =>
        variationsCodec(file)
          .decode(text)
          .pipe(
            Effect.catchTag("Conflict", (error) =>
              overridesInText(text, gone)
                ? Effect.fail(undetached(file, error.message))
                : Effect.succeed({})
            )
          );

      /** The edits of the documents whose trees take something of a change. */
      const editsOf = (
        followed: readonly {
          readonly doc: string;
          readonly ops: readonly DocOp[];
        }[]
      ): DocumentEdit[] =>
        followed.flatMap(({ doc, ops }) =>
          ops.length > 0 ? [{ doc, ops }] : []
        );

      /**
       * Follows a change in one document: its variations as they are written, its tree as
       * operations. A file that cannot be read or changed is left as it is, or the change refused
       * where what `gone` names would be lost.
       */
      const followIn = (
        tx: EditTransaction,
        gone: readonly PartsMoved[],
        follow: Follow
      ) =>
        Effect.fnUntraced(function* (doc: string) {
          const tree = yield* followableRoot(doc, gone);
          const own = tree === null ? null : follow(tree);
          const beside = variationsFileOf(yield* fileOf(doc));
          const text = yield* tx
            .read(beside)
            .pipe(
              Effect.catchTag("Conflict", (error) =>
                gone.length > 0 ? Effect.fail(error) : Effect.succeed(null)
              )
            );
          const sets =
            text === null ? {} : yield* followableSets(beside, text, gone);
          const followed = yield* Effect.try({
            catch: (error) => undetached(beside, messageOf(error)),
            try: () => setsFollowed(sets, tree, follow),
          }).pipe(
            Effect.catchTag("BadRequest", (error) =>
              gone.length > 0
                ? Effect.fail(error)
                : Effect.succeed({ sets, unread: [] })
            )
          );
          const wrote = followed.sets !== sets;
          if (wrote) {
            yield* writeSets(tx, beside, followed.sets);
          }
          return {
            doc,
            ops: own?.ops ?? [],
            unread: [...(own?.unread ?? []), ...followed.unread],
            wrote,
          };
        });

      /** `ApplyStep.follow`. */
      const follows =
        (tx: EditTransaction): ApplyStep["follow"] =>
        (follow) =>
          Effect.map(
            Effect.flatMap(everyDoc, (docs) =>
              Effect.forEach(docs, followIn(tx, [], follow))
            ),
            editsOf
          );

      /** Refuses a detach where a component that instance overrides are reached through does not read. */
      const reachedComponentsRead = (
        tx: EditTransaction,
        names: ReadonlySet<string>
      ) =>
        Effect.forEach(
          names,
          Effect.fnUntraced(function* (name) {
            const file = yield* fileOf(componentDocOf(name));
            const text = yield* tx.read(file);
            // An instance override reached through a component that was deleted draws nothing, and is left.
            const read = text === null ? null : readComponentFile(text);
            if (read && "problem" in read) {
              return yield* undetached(file, read.problem);
            }
          }),
          { discard: true }
        );

      /** The design system's files as they are in the step. */
      const designSystemIn = Effect.fnUntraced(function* (tx: EditTransaction) {
        return readDesignSystem(
          {
            system: yield* tx.read(
              paths.relative(path.join(root, DESIGN_SYSTEM_FILE))
            ),
            tokens: yield* tx.read(
              paths.relative(path.join(root, DESIGN_TOKENS_FILE))
            ),
          },
          (yield* code.tokens).byName
        );
      });

      /**
       * What an edit that detached instances inside app components (`moved`) takes of every other
       * document (ADR 0015): the instance overrides that reached into them go on with the layers
       * they became, in the documents' trees, which it answers with the edits of, and in their
       * variations not in use, which it writes. `before` are the components' files as they were.
       * Refused where one could not follow, and would be lost: its own file does not read, or one
       * it is drawn with, a component it is reached through or the design system's breakpoints.
       */
      const followingEdits = Effect.fnUntraced(function* (
        tx: EditTransaction,
        edits: readonly DocumentEdit[],
        before: readonly ComponentFile[]
      ) {
        const moved = movedIn(edits);
        const gone = [...moved.values()].flat();
        const system = yield* designSystemIn(tx);
        const follow = overridesFollowing({
          after: appFileAmong(yield* componentFilesIn(tx)),
          before: appFileAmong(before),
          breakpoints: breakpointsOf(system.designSystem),
          catalogue: catalogueOf(before),
          moved,
        });
        const followed = yield* Effect.forEach(
          yield* everyDoc,
          followIn(tx, gone, follow)
        );
        yield* reachedComponentsRead(
          tx,
          new Set(followed.flatMap(({ unread }) => unread))
        );
        // With no breakpoints known, what an instance override says at one could not be told.
        if (followed.some(({ ops, wrote }) => wrote || ops.length > 0)) {
          if (system.problem !== null) {
            return yield* undetached(DESIGN_SYSTEM_FILE, system.problem);
          }
          if (system.tokensProblem !== null) {
            return yield* undetached(DESIGN_TOKENS_FILE, system.tokensProblem);
          }
        }
        return editsOf(followed);
      });

      const apply = Effect.fn("DocumentService.apply")(function* (
        input: ApplyInput,
        alongside?: (step: ApplyStep) => Effect.Effect<Alongside, EditFailure>,
        options: ApplyOptions = {}
      ) {
        const created: string[] = [];
        const copies: Copy[] = [];
        const found: Found[] = [];
        const appFiles = new Map<string, AppComponentFile>();
        const touched: string[] = [];
        const label =
          input.label ??
          (input.edits.length === 1 && input.edits[0]?.ops.length === 1
            ? `Edit ${input.edits[0]?.ops[0]?.op ?? "document"}`
            : "Edit the design");
        // Ids a document leaves out are written before the action, which holds the journal.
        yield* Effect.forEach(input.edits, (change) => load(change.doc), {
          discard: true,
        });
        // Each document's tree once all its edits are made: what its variations are kept against.
        const finalRoots = new Map<
          string,
          { readonly doc: string; readonly tree: DesignNode }
        >();
        const requested = new Set<DocumentEdit>(input.edits);
        const editIn = (tx: EditTransaction) =>
          Effect.fnUntraced(function* (change: DocumentEdit) {
            const loaded = yield* load(change.doc, false);
            if (loaded.problem !== undefined || loaded.root === null) {
              return yield* new BadRequest({
                message: `${change.doc} cannot be edited: ${loaded.problem ?? "it does not exist"}`,
              });
            }
            if (
              change.expectedHash !== undefined &&
              change.expectedHash !== loaded.hash
            ) {
              return yield* new Stale({
                message: `${change.doc} changed since you last saw it; reloading`,
              });
            }
            const result = yield* opsApplied(
              change.doc,
              loaded.root,
              change.ops
            );
            yield* writeDocument(
              tx,
              change.doc,
              loaded,
              result.root,
              options,
              change.moved
            );
            // By its file: two spellings of one page are one document.
            finalRoots.set(yield* fileOf(change.doc), {
              doc: change.doc,
              tree: result.root,
            });
            created.push(...result.created);
            // What the request's own edits did, not what `alongside` added.
            if (requested.has(change)) {
              copies.push(...result.copies);
              found.push(...result.found);
              for (const [name, file] of result.appFiles) {
                appFiles.set(name, file);
              }
            }
            touched.push(change.doc);
          });
        yield* edit.transaction(label, (tx) =>
          Effect.gen(function* () {
            const more = alongside
              ? yield* alongside({
                  applyTo: applyToIn(tx, options),
                  breakpoints: Effect.map(designSystemIn(tx), (system) =>
                    breakpointsOf(system.designSystem)
                  ),
                  follow: follows(tx),
                  get: stateIn,
                  tx,
                })
              : undefined;
            const edits = [...input.edits, ...(more ?? [])];
            const before = edits.some((change) => change.moved?.length)
              ? yield* componentFilesIn(tx)
              : null;
            yield* Effect.forEach(edits, editIn(tx), { discard: true });
            if (before) {
              yield* Effect.forEach(
                yield* followingEdits(tx, edits, before),
                editIn(tx),
                { discard: true }
              );
            }
            // A node taken out and put back by a later edit of the request keeps its set.
            for (const { doc, tree } of finalRoots.values()) {
              yield* dropSetsGone(tx, doc, tree);
            }
          })
        );
        const documents = yield* Effect.forEach(touched, (doc) =>
          Effect.map(load(doc), (loaded) => stateOf(doc, loaded))
        );
        const changes = yield* Effect.forEach(documents, publish);
        return {
          appFiles,
          changes,
          copies,
          created,
          documents,
          found,
        } satisfies Applied;
      });

      const place = Effect.fn("DocumentService.place")(function* (
        input: PlaceInput
      ) {
        const doc = canvasDocOf(input.canvas);
        return yield* apply(
          { edits: [], label: input.label },
          Effect.fnUntraced(function* (step) {
            yield* pages.placeFramesIn(step.tx, input.canvas, input.frames);
            const { root: tree } = yield* step.get(doc);
            // A canvas that cannot be read has its nodes refused, not left out.
            const ops = input.nodes.filter(
              ({ id }) => tree === null || findNode(tree, id) !== null
            );
            return ops.length > 0 ? [{ doc, ops }] : undefined;
          })
        );
      });

      const upload = Effect.fn("DocumentService.upload")(function* (
        input: UploadAssetInput
      ) {
        const extension = path.extname(input.name).slice(1).toLowerCase();
        if (!IMAGE_EXTENSIONS.has(extension)) {
          return yield* new BadRequest({
            message: `${input.name} is not an image the canvas can show`,
          });
        }
        const bytes = Buffer.from(input.data, "base64");
        if (bytes.byteLength > MAX_IMAGE_BYTES) {
          return yield* new BadRequest({
            message: `${input.name} is larger than 20 MB`,
          });
        }
        // Into the shared assets, which every canvas can show; a canvas's own are for images
        // it draws differently from the others, and come with it when it is duplicated.
        const dir = yield* paths.resolve(path.join(root, ASSETS_DIR));
        const base = slugOf(
          path.basename(input.name, path.extname(input.name))
        );
        return yield* naming.withPermits(1)(
          Effect.gen(function* () {
            let name = `${base}.${extension}`;
            for (let n = 2; yield* exists(path.join(dir, name)); n += 1) {
              name = `${base}-${n}.${extension}`;
            }
            // Assets stay out of the undo journal, which holds text: an undone image node
            // leaves its file, as a deleted one does.
            yield* Effect.andThen(
              fs.makeDirectory(dir, { recursive: true }),
              fs.writeFile(path.join(dir, name), new Uint8Array(bytes))
            ).pipe(
              Effect.mapError(
                (error) =>
                  new Conflict({
                    message: `${input.name} could not be saved: ${error.message}`,
                  })
              )
            );
            return { src: `${ASSETS_DIR}/${name}` };
          })
        );
      });

      // ---- changes from anywhere ----
      /** The document a changed file is, or null when it is not one. */
      const docOfFile = (file: string): string | null => {
        const abs = path.resolve(paths.root, file);
        const rel = toPosix(path.relative(root, abs));
        if (rel.startsWith("..")) {
          return null;
        }
        if (path.basename(abs) === CANVAS_FILE) {
          const dir = toPosix(path.dirname(rel));
          return canvasDocOf(dir === "." ? ROOT_CANVAS : dir);
        }
        // An app component's tree is a document too: one edited in place follows its file.
        if (
          toPosix(path.dirname(rel)) === COMPONENTS_DIR &&
          rel.endsWith(COMPONENT_EXTENSION)
        ) {
          return componentDocOf(path.basename(rel, COMPONENT_EXTENSION));
        }
        return isPageFile(rel) ? rel : null;
      };

      yield* designFiles.changes(["page", "canvas", "component"]).pipe(
        Stream.mapEffect(({ file }) => {
          const doc = docOfFile(file);
          if (doc === null) {
            return Effect.void;
          }
          // A page that is gone is published with no root: the editor drops it. Whatever goes
          // wrong with one file is logged, and the next change is still heard.
          return load(doc).pipe(
            Effect.flatMap((loaded) => publish(stateOf(doc, loaded))),
            Effect.catchCause((cause) =>
              Effect.logWarning(`${file} changed and could not be read`, cause)
            )
          );
        }),
        Stream.runDrain,
        Effect.forkScoped
      );

      return DocumentService.of({
        apply,
        documentOf: docOfFile,
        fileOf,
        get,
        list,
        place,
        upload,
      });
    })
  );
}
