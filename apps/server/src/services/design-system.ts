import {
  type AppComponentFile,
  type ComponentChange,
  systemComponentsIn,
} from "@ultrapaint/contracts/components";
import {
  DESIGN_SYSTEM_FILE,
  type DesignFinding,
  type DesignSystem,
  type DesignSystemState,
} from "@ultrapaint/contracts/design-system";
import type { DesignSystemEdit } from "@ultrapaint/contracts/design-system-edit";
import type {
  DesignNode,
  DocumentChange,
  DocumentEdit,
} from "@ultrapaint/contracts/document";
import { BadRequest } from "@ultrapaint/contracts/errors";
import type { Page } from "@ultrapaint/contracts/pages";
import type { CodeFormat } from "@ultrapaint/contracts/rpc";
import { tokenChangesBetween } from "@ultrapaint/contracts/token-table";
import type { SourceToken } from "@ultrapaint/contracts/tokens";
import { breakpointsOf } from "@ultrapaint/design-document/breakpoints";
import {
  type CodeOptions,
  componentsImportBase,
  toCode,
  toHtml,
} from "@ultrapaint/design-document/code";
import {
  applyEdits,
  editLabel,
} from "@ultrapaint/design-document/design-system-edits";
import { linkTargetOf, pageOfLink } from "@ultrapaint/shared/link";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  Semaphore,
  Stream,
} from "effect";
import { EventBus } from "../events.ts";
import { makeStampedCache } from "../file-stamp.ts";
import { systemMarkup } from "../late-code.ts";
import { CodeSide } from "./code-side.ts";
import { ComponentService } from "./components.ts";
import { DesignFiles } from "./design-files.ts";
import { DesignMd } from "./design-md.ts";
import {
  type BaselineMove,
  type BaselineSide,
  type Baselines,
  baselineMover,
  type DesignSystemRead,
  type DesignSystemTexts,
  keepBaselines,
  readDesignSystem,
  readGivenDesignSystem,
  writeDesignSystem,
} from "./design-system-files.ts";
import { type ApplyStep, DocumentService } from "./documents.ts";
import { DESIGN_TOKENS_FILE } from "./dtcg.ts";
import { type EditFailure, EditService, type EditTransaction } from "./edit.ts";
import { FigmaBaseline } from "./figma-baseline.ts";
import { type FacesFound, FontFaces } from "./font-faces.ts";
import { PagesService } from "./pages.ts";
import { ProjectPaths } from "./project-paths.ts";
import { ProjectStyleSystem } from "./style-system.ts";

/**
 * The `href` a link is written with among its canvas's pages: a page named by its file is the URL
 * it serves. A page that serves none, a file no page has and every other link stay as written.
 */
const hrefOf = (pages: readonly Page[], link: string): string =>
  linkTargetOf(link)?.kind === "page"
    ? (pageOfLink(pages, link)?.route ?? link)
    : link;

/** What `change` saves: the editor's operations on the tokens, `DESIGN.md` whole, or both. */
export interface DesignSystemChange {
  readonly document?: string | undefined;
  readonly edits?: readonly DesignSystemEdit[] | undefined;
}

/** What the undo history calls a step of `change`: the operations', DESIGN.md's, or both. */
const changeLabel = (
  edits: readonly DesignSystemEdit[],
  document: string | undefined
): string => {
  if (document === undefined) {
    return editLabel(edits);
  }
  return edits.length === 0 ? "Update DESIGN.md" : "Update the design system";
};

/**
 * What a design system edit carries into its undo step, a field set to the token it makes (ADR
 * 0136): the documents' edits, or one system component's look changed.
 */
export interface CarriedEdits {
  readonly component?:
    | { readonly change: ComponentChange; readonly name: string }
    | undefined;
  readonly edits?: readonly DocumentEdit[] | undefined;
}

/**
 * The design system as the project records it: `design-system.json` at the root of the designs
 * directory, and `design.tokens.json` beside it with every value, in the Design Tokens format
 * (ADR 0013). `/init` has an agent write it through `write`, which validates; `detect` writes
 * what the fixed-rule scan finds, for a project without an agent. Each change is one undo step,
 * and the editor hears of every change once, whoever made it: the tool, an undo, an agent
 * writing the files by hand, a checkout, the code.
 *
 * Every write goes one way (`save`): the files are read inside the step, under the journal's
 * lock, so an edit, an undo or a sync made meanwhile lands before it or after it; what the step
 * changed in the tokens' values is what the code is told, with `codeTokens: auto`, whichever of
 * `edit`, `write` or `replace` made it; and the sides' baselines are the file's, moved only by
 * `moveBaseline`, outside the undo history.
 *
 * A token's value is the design's (ADR 0013): another tool's change to the tokens file is the
 * design's value as soon as it is read, and a value neither file has is read from the code. A
 * `design-system.json` written before ADR 0013 still holds its values, which the tokens file's
 * win over. The sides own what they know: the code's tokens, its stylesheets and what it agrees
 * on are `CodeSide`'s; DESIGN.md, its mirror of the tokens and its baseline are `DesignMd`'s,
 * which `write` and `replace` write beside the design system; Figma's baseline waiting for a
 * design system is `FigmaBaseline`'s.
 */
export class DesignSystemService extends Context.Service<
  DesignSystemService,
  {
    /**
     * The editor's operations on the tokens (`edit`'s) and `DESIGN.md`, either or both, saved as
     * one undo step: what an agent sends to change a few tokens or a line of `DESIGN.md` without
     * the rest of the design system (UP-238). `DESIGN.md` is written as `write` writes it;
     * `findings` are what its linter says and what was put back.
     */
    readonly change: (
      change: DesignSystemChange
    ) => Effect.Effect<
      { readonly findings: readonly DesignFinding[] },
      EditFailure
    >;
    readonly detect: Effect.Effect<DesignSystem, EditFailure>;
    /**
     * The editor's operations made in order (ADR 0016, `applyEdits`) and saved as one undo step,
     * with what they carry made after them in the same step: documents' edits, or a component's
     * look changed (ADR 0013). Nothing is written when one does not fit. Returns the files written,
     * the code's with `codeTokens: auto`, and what changed in each document edited.
     */
    readonly edit: (
      ops: readonly DesignSystemEdit[],
      label?: string,
      carried?: CarriedEdits
    ) => Effect.Effect<
      {
        readonly changes?: readonly DocumentChange[];
        readonly files: readonly string[];
      },
      BadRequest
    >;
    readonly get: Effect.Effect<DesignSystemState>;
    /**
     * The design system as its two files alone have it, nothing read from the code: a value
     * neither has is empty, where `get` gives the code's.
     */
    readonly inFiles: Effect.Effect<DesignSystemRead>;
    /**
     * The state read again, the stylesheets and the components from scratch: after a change to
     * them that the files read last time would not show, such as a stylesheet that was not there.
     */
    readonly refresh: Effect.Effect<DesignSystemState>;
    /**
     * A node of the designs as the application's code writes it: the markup the design
     * document's, the classes the style system's (ADR 0013), at the design system's breakpoints.
     * As JSX with the application's components, or as HTML (`format`), each system component's
     * instance drawn by its view at rest (ADR 0010). A link to a page of `canvas`, the one the
     * node is in, is the URL that page serves (ADR 0011); a page that serves none keeps its file,
     * and so does every link without a canvas.
     */
    readonly codeOf: (
      node: DesignNode,
      options: Omit<CodeOptions, "breakpoints" | "catalogue" | "hrefOf"> & {
        readonly canvas?: string | undefined;
        readonly format?: CodeFormat | undefined;
      }
    ) => Effect.Effect<string>;
    /**
     * One side's baseline in `design-system.json` moved, outside the undo history (ADR 0013,
     * 0027, 0028): what the code, DESIGN.md or Figma and the design system agree on, and the
     * matches each keeps.
     */
    readonly moveBaseline: <S extends BaselineSide>(
      side: S,
      move: BaselineMove<S>
    ) => Effect.Effect<void, BadRequest>;
    /** `DESIGN.md` written where it is looked for, from the design system as it is now. */
    readonly placeDocument: Effect.Effect<
      { readonly path: string },
      EditFailure
    >;
    /**
     * Saves the design system and `DESIGN.md` as given, in one undo step: for Sync, which has
     * merged them itself (ADR 0014). The baselines it gives are moved, outside the undo history.
     * Returns the files written.
     */
    readonly replace: (
      designSystem: DesignSystem,
      document: string,
      label: string
    ) => Effect.Effect<{ readonly files: readonly string[] }, EditFailure>;
    /**
     * Validates and saves; `document` replaces `DESIGN.md` when given, at the root. Its mirrored
     * token groups are the design system's, filled in whatever it says, and the front-matter keys
     * it leaves out are the document's before; `findings` are what the format's linter says and
     * what was put back. A linter error refuses the whole write. The baselines are the tool's, not
     * the writer's: the ones there are stay.
     */
    readonly write: (
      designSystem: unknown,
      document?: string
    ) => Effect.Effect<
      {
        readonly designSystem: DesignSystem;
        readonly findings: readonly DesignFinding[];
      },
      EditFailure
    >;
  }
>()("ultrapaint/server/DesignSystemService") {
  static readonly layer = Layer.effect(
    DesignSystemService,
    Effect.gen(function* () {
      const paths = yield* ProjectPaths;
      const journal = yield* EditService;
      const code = yield* CodeSide;
      const designMd = yield* DesignMd;
      const figma = yield* FigmaBaseline;
      const fonts = yield* FontFaces;
      const styleSystem = yield* ProjectStyleSystem;
      // The Code tab lays an instance's children out as the components' slots do (ADR 0001).
      const {
        catalogue,
        change: changeComponent,
        components: componentFiles,
      } = yield* ComponentService;
      const documents = yield* DocumentService;
      const pages = yield* PagesService;
      const events = yield* EventBus;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const systemFile = path.join(paths.designsDir, DESIGN_SYSTEM_FILE);
      const systemRel = paths.relative(systemFile);
      const tokensFile = path.join(paths.designsDir, DESIGN_TOKENS_FILE);
      const tokensRel = paths.relative(tokensFile);
      const moveBaseline = baselineMover(journal, systemRel);

      const readOptional = (file: string) =>
        Effect.orElseSucceed(
          Effect.map(fs.readFileString(file), (text): string | null => text),
          () => null
        );

      /** The two files' texts as they read: kept until one of them changes. */
      const filesCache = makeStampedCache(
        fs,
        Effect.map(
          Effect.all([readOptional(systemFile), readOptional(tokensFile)]),
          ([system, tokens]) => ({
            files: [systemFile, tokensFile],
            value: { system, tokens } satisfies DesignSystemTexts,
          })
        )
      );

      /**
       * The design system the files come to with the code's values (`design-system-files.ts`):
       * the last one kept while the texts and the code are the same.
       */
      let lastRead: {
        readonly code: ReadonlyMap<string, SourceToken>;
        readonly read: DesignSystemRead;
        readonly texts: DesignSystemTexts;
      } | null = null;
      const designSystemOf = Effect.fnUntraced(function* (
        texts: DesignSystemTexts
      ) {
        const { byName } = yield* code.tokens;
        if (
          !(
            lastRead?.code === byName &&
            lastRead.texts.system === texts.system &&
            lastRead.texts.tokens === texts.tokens
          )
        ) {
          lastRead = {
            code: byName,
            read: readDesignSystem(texts, byName),
            texts,
          };
        }
        return lastRead.read;
      });
      const filesRead = Effect.flatMap(filesCache.get, designSystemOf);

      /** The files' own, the last one kept while their texts are the same. */
      let lastInFiles: {
        readonly read: DesignSystemRead;
        readonly texts: DesignSystemTexts;
      } | null = null;
      const inFiles = Effect.map(filesCache.get, (texts) => {
        if (lastInFiles?.texts !== texts) {
          lastInFiles = { read: readDesignSystem(texts, new Map()), texts };
        }
        return lastInFiles.read;
      });

      /** The design system as a step finds it: its own writes included, under the journal's lock. */
      const readIn = Effect.fnUntraced(function* (tx: EditTransaction) {
        return yield* designSystemOf({
          system: yield* tx.read(systemRel),
          tokens: yield* tx.read(tokensRel),
        });
      });

      /**
       * DESIGN.md's front matter brought up to the design system as the files read when its
       * turn comes, after whatever wrote them.
       */
      const mirror = designMd.follow(
        Effect.map(filesRead, ({ designSystem }) => designSystem)
      );

      /** The design system now, with what is had of its faces as `facesOf` gives it. */
      const stateWith = Effect.fnUntraced(function* (
        facesOf: (
          designSystem: DesignSystem | null
        ) => Effect.Effect<FacesFound>
      ): Effect.fn.Return<DesignSystemState> {
        const { designSystem, problem, tokensNotes, tokensProblem } =
          yield* filesRead;
        const document = yield* designMd.document(designSystem);
        // A face it names that cannot be loaded is drawn in a fallback: the page says so.
        const { problems: faces, rules: faceRules } = yield* facesOf(
          problem === null ? designSystem : null
        );
        if (problem !== null) {
          return { designSystem: null, document, problem };
        }
        return {
          designSystem,
          document,
          ...(faceRules.length > 0 && { faceRules }),
          ...(faces.length > 0 && { faces }),
          ...(tokensProblem !== null && {
            problem: `${tokensProblem}: the values are design-system.json's and the code's until it reads`,
          }),
          ...(tokensNotes.length > 0 && {
            notes: tokensNotes.map((n) => `${DESIGN_TOKENS_FILE}: ${n}`),
          }),
        };
      });
      const get = stateWith((designSystem) =>
        designSystem === null
          ? Effect.succeed({ problems: [], rules: [] })
          : fonts.found(designSystem)
      ).pipe(Effect.withSpan("DesignSystemService.get"));

      /** What a step saves: the design system, DESIGN.md beside it, the baselines it moves. */
      interface Saving<R> {
        readonly baselines?: Partial<Baselines>;
        readonly designSystem: DesignSystem;
        readonly document?: {
          readonly text: string;
          /** The designs directory's DESIGN.md, replaced by the root's. */
          readonly replaces?: string;
        };
        /** What the write answers besides. */
        readonly result: R;
      }

      /** What `writeIn` wrote, for `settle` to follow once its step is over. */
      interface Written<R> {
        readonly before: DesignSystem | null;
        readonly saved: DesignSystem;
        readonly saving: Saving<R>;
      }

      /** The files of a step of `save` written in `tx`, the step `save`'s own or another's. */
      const writeIn = <R, E>(
        tx: EditTransaction,
        make: (read: DesignSystemRead) => Effect.Effect<Saving<R>, E>
      ) =>
        Effect.gen(function* () {
          const read = yield* readIn(tx);
          if (read.tokensProblem !== null) {
            return yield* new BadRequest({
              message: `${read.tokensProblem}. The design system is written again once it reads.`,
            });
          }
          const made = yield* make(read);
          const kept = keepBaselines(made.designSystem, read.designSystem);
          const texts = writeDesignSystem(kept);
          yield* tx.write(systemRel, texts.system);
          yield* tx.write(tokensRel, texts.tokens);
          if (made.document) {
            yield* tx.write(designMd.file, made.document.text);
            if (made.document.replaces) {
              yield* tx.remove(made.document.replaces);
            }
          }
          return {
            before: read.designSystem,
            saved: kept,
            saving: made,
          } satisfies Written<R>;
        });

      /**
       * What follows a step that wrote the design system, outside the undo history: the baselines
       * `make` gave are moved, the code is told what changed in the tokens' values (`codeTokens:
       * auto`; nothing when there was no design system before, which the code is where it came
       * from), what the code and the design system agree on is moved, and DESIGN.md's front matter
       * follows. All of it is done before the write returns: whoever reads the files next reads
       * them current.
       */
      const settle = <R>({ before, saved, saving }: Written<R>) =>
        Effect.gen(function* () {
          for (const [side, baseline] of Object.entries(
            saving.baselines ?? {}
          ) as [BaselineSide, Baselines[BaselineSide]][]) {
            yield* moveBaseline(side, () => baseline);
          }
          const followed = before
            ? yield* code.follow(tokenChangesBetween(before, saved), saved)
            : { files: [] };
          if (followed.files.length === 0) {
            yield* code.settle(saved, before);
          }
          yield* mirror;
          return {
            files: [
              systemRel,
              tokensRel,
              ...(saving.document ? [designMd.file] : []),
              ...followed.files,
            ],
            result: saving.result,
            saved,
          };
        });

      /**
       * The one way the design system is written. `make` is given the design system as the step
       * finds it, under the journal's lock, and says what to save; the files are written in one
       * undo step, the baselines as the file has them (`writeIn`), and what follows is `settle`'s.
       */
      const save = <R, E>(
        label: string,
        make: (read: DesignSystemRead) => Effect.Effect<Saving<R>, E>
      ) =>
        Effect.flatMap(
          journal.transaction(label, (tx) => writeIn(tx, make)),
          settle
        );

      const noDesignSystem = new BadRequest({
        message:
          "There is no design system yet to change a token in: Sync makes one.",
      });

      const edit = Effect.fn("DesignSystemService.edit")(
        function* (
          ops: readonly DesignSystemEdit[],
          label?: string,
          carried: CarriedEdits = {}
        ) {
          const named = label ?? editLabel(ops);
          const make = (read: DesignSystemRead) => {
            if (!read.designSystem) {
              return Effect.fail(noDesignSystem);
            }
            const next = applyEdits(read.designSystem, ops);
            return "problem" in next
              ? Effect.fail(new BadRequest({ message: next.problem }))
              : Effect.succeed({ designSystem: next, result: null });
          };
          const { component, edits = [] } = carried;
          if (component && edits.length > 0) {
            return yield* new BadRequest({
              message:
                "a design system edit carries documents' edits or a component's look change, not both",
            });
          }
          if (!component && edits.length === 0) {
            const { files } = yield* save(named, make);
            return { files };
          }
          // The design system is written first in the step that writes what it carries, under
          // the step's name, and followed once the step is over.
          let written: Written<null> | undefined;
          const alongside = (step: ApplyStep) =>
            Effect.gen(function* () {
              yield* step.tx.name(named);
              written = yield* writeIn(step.tx, make);
            });
          const changes = component
            ? yield* Effect.as(
                changeComponent(component.name, component.change, alongside),
                undefined
              )
            : (yield* documents.apply({ edits, label: named }, (step) =>
                Effect.as(alongside(step), undefined)
              )).changes;
          const { files } = written ? yield* settle(written) : { files: [] };
          return { files, ...(changes && { changes }) };
        },
        Effect.mapError((error) =>
          error._tag === "BadRequest"
            ? error
            : new BadRequest({
                message: `the design system could not be written: ${error.message}`,
              })
        )
      );

      /**
       * What a step saves of the `DESIGN.md` a writer gives beside `ds` (`DesignMd.toWrite`), the
       * document it replaces read for the keys it leaves out: the document, the baseline it
       * moves and the findings; nothing without one.
       */
      const documentSaving = Effect.fnUntraced(function* (
        document: string | undefined,
        ds: DesignSystem
      ) {
        if (document === undefined) {
          return { baselines: {}, findings: [] };
        }
        const found = yield* designMd.document(null);
        const written = yield* designMd.toWrite(document, ds, found?.text);
        return {
          baselines: { designMd: written.designMd },
          document: {
            text: written.text,
            // The designs directory's DESIGN.md, replaced by the root's.
            ...(found?.legacy && { replaces: found.path }),
          },
          findings: written.findings,
        };
      });

      const change = Effect.fn("DesignSystemService.change")(function* ({
        document,
        edits = [],
      }: DesignSystemChange) {
        const { result } = yield* save(changeLabel(edits, document), (read) =>
          Effect.gen(function* () {
            if (!read.designSystem) {
              return yield* new BadRequest({
                message:
                  "There is no design system yet to change: write it whole first.",
              });
            }
            const next =
              edits.length === 0
                ? read.designSystem
                : applyEdits(read.designSystem, edits);
            if ("problem" in next) {
              return yield* new BadRequest({ message: next.problem });
            }
            const written = yield* documentSaving(document, next);
            return {
              baselines: written.baselines,
              designSystem: next,
              ...(written.document && { document: written.document }),
              result: written.findings,
            } satisfies Saving<readonly DesignFinding[]>;
          })
        );
        return { findings: result };
      });

      const write = Effect.fn("DesignSystemService.write")(function* (
        input: unknown,
        document?: string
      ) {
        const pending = yield* figma.pending;
        const { result, saved } = yield* save(
          "Update the design system",
          (read) =>
            Effect.gen(function* () {
              const given = readGivenDesignSystem(input, {
                code: (yield* code.tokens).byName,
                current: read.designSystem,
              });
              if ("problem" in given) {
                return yield* new BadRequest({ message: given.problem });
              }
              const current = keepBaselines(
                given.designSystem,
                read.designSystem
              );
              const written = yield* documentSaving(document, current);
              return {
                baselines: {
                  ...written.baselines,
                  // A sync with Figma waiting for a design system is kept in it.
                  ...(!current.sync && pending && { sync: pending }),
                },
                designSystem: current,
                ...(written.document && { document: written.document }),
                result: {
                  findings: written.findings,
                  pendingTaken: !current.sync && pending !== null,
                },
              } satisfies Saving<{
                readonly findings: readonly DesignFinding[];
                readonly pendingTaken: boolean;
              }>;
            })
        );
        if (result.pendingTaken) {
          yield* figma.clear;
        }
        return { designSystem: saved, findings: result.findings };
      });

      const replace = Effect.fn("DesignSystemService.replace")(function* (
        designSystem: DesignSystem,
        document: string,
        label: string
      ) {
        const { files } = yield* save(label, () =>
          Effect.succeed({
            baselines: {
              ...(designSystem.codeSync && { codeSync: designSystem.codeSync }),
              ...(designSystem.designMd && { designMd: designSystem.designMd }),
              ...(designSystem.sync && { sync: designSystem.sync }),
            },
            designSystem,
            document: { text: document },
            result: null,
          })
        );
        return { files };
      });

      const detect = Effect.flatMap(code.scan, (found) =>
        Effect.map(write(found.designSystem), (w) => w.designSystem)
      );

      const reading = yield* Semaphore.make(1);
      /** The design system to tell the editors of, its faces followed from here; one at a time. */
      const getFollowed = stateWith(fonts.follow).pipe(reading.withPermits(1));
      yield* Effect.forkScoped(getFollowed);

      let lastTold: string | null = null;
      // The one place the editor hears of a change, whoever made it: the tool's own writes, an
      // undo, an agent writing the files by hand, a checkout (the files), DESIGN.md, the code.
      yield* Stream.mergeAll(
        [
          // A system component's look is DESIGN.md's component tokens (ADRs 0014 and 0015).
          (yield* DesignFiles)
            .changes(["designSystem", "tokens", "component"])
            .pipe(Stream.as(undefined)),
          designMd.changes,
          code.changes,
          // A package or a file its fonts name their faces from (ADR 0013).
          fonts.changes,
        ],
        { concurrency: "unbounded" }
      ).pipe(
        Stream.debounce("50 millis"),
        Stream.runForEach(() =>
          Effect.gen(function* () {
            yield* mirror;
            // Told once per state: a component's file changing DESIGN.md's component tokens and
            // nothing else of the design system, or a change seen twice, is told once.
            const state = yield* getFollowed;
            const told = JSON.stringify(state);
            if (told !== lastTold) {
              lastTold = told;
              yield* events.publish("designSystem", state);
            }
          })
        ),
        Effect.forkScoped
      );

      return DesignSystemService.of({
        change,
        codeOf: (node, { canvas, format, ...options }) =>
          Effect.map(
            Effect.all([
              // React draws the system components' layers, for HTML alone.
              format === "html" ? systemMarkup : Effect.succeed(null),
              get,
              catalogue,
              componentFiles,
              canvas === undefined
                ? Effect.succeed([])
                : Effect.map(pages.list, (all) =>
                    all.pages.filter((p) => p.canvas === canvas)
                  ),
            ]),
            ([markup, { designSystem: ds }, components, files, inCanvas]) => {
              const written = {
                breakpoints: breakpointsOf(ds),
                catalogue: components,
                designSystem: ds,
                // An instance override is written as a prop named for its layer (ADR 0015); in
                // HTML, an instance is its layers.
                fileOf: (name: string) =>
                  files.find(
                    (f): f is AppComponentFile =>
                      f.origin === "app" && f.name === name
                  ),
                hrefOf: (link: string) => hrefOf(inCanvas, link),
              };
              const classes = styleSystem.nodeClasses(ds);
              return markup
                ? toHtml(node, classes, {
                    ...written,
                    parent: options.parent,
                    systemDrawing: markup.systemDrawingOf(
                      systemComponentsIn(files)
                    ),
                  })
                : toCode(node, classes, {
                    componentsFrom: componentsImportBase(paths.settings),
                    ...options,
                    ...written,
                  });
            }
          ),
        detect,
        edit,
        get,
        inFiles,
        moveBaseline: (side, move) =>
          moveBaseline(side, move).pipe(
            Effect.withSpan("DesignSystemService.moveBaseline")
          ),
        placeDocument: Effect.flatMap(get, ({ designSystem: ds }) =>
          designMd.place(ds)
        ),
        refresh: code.refresh.pipe(Effect.andThen(mirror), Effect.andThen(get)),
        replace,
        write,
      });
    })
  );
}
