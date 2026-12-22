import { familyOf } from "@ultrapaint/contracts/canvas-layout";
import type { Comment } from "@ultrapaint/contracts/comments";
import { componentFileOf } from "@ultrapaint/contracts/components";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { ForbiddenPath } from "@ultrapaint/contracts/errors";
import type { CanvasLayout, Page } from "@ultrapaint/contracts/pages";
import { themesOf } from "@ultrapaint/contracts/themes";
import { componentsPlaced } from "@ultrapaint/design-document/app-components";
import { serialiseDocument } from "@ultrapaint/design-document/format";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Stream,
} from "effect";
import { makeWriteAtomic } from "../atomic-write.ts";
import { EventBus } from "../events.ts";
import { briefOf, isBrief } from "../page-brief.ts";
import { CommentsService } from "./comments.ts";
import { ComponentService } from "./components.ts";
import { linksOf, themesDrawnOf, widthsOf } from "./design-facts.ts";
import { DesignSystemService } from "./design-system.ts";
import { pageComments, pageNotes } from "./implementation.ts";
import {
  BRIEF_SUFFIX,
  type CompanionsRemoved,
  companionOf,
  followDesigns,
  makeCompanions,
  makePageReads,
} from "./page-companions.ts";
import { PagesService } from "./pages.ts";
import { ProjectPaths } from "./project-paths.ts";
import { OUTLINE_DEPTH, treeForAgent } from "./threads/task-text.ts";

/** What one pass did. */
interface BriefRefresh {
  readonly removed: readonly string[];
  readonly written: readonly string[];
}

const NOTHING: BriefRefresh = { removed: [], written: [] };

/**
 * A brief of every page beside its file, when the project's `pageBriefs` setting says so: what
 * an agent with only a shell and the repository builds the page from (ADR 0017).
 *
 * A brief is written again only when its text changes, so it shows up as a change only when the
 * page, its notes, its comments, its states or its components did. While a file it says something
 * of does not read (a comments file mid-merge), it keeps the text it had: a brief never leaves out
 * a note without saying so. The brief of a page gone is removed; a `.page.md` this service did not
 * write is never touched.
 */
export class PageBriefs extends Context.Service<
  PageBriefs,
  {
    /** Writes the briefs missing or out of date, and removes those of pages gone. */
    readonly refresh: Effect.Effect<BriefRefresh, ForbiddenPath>;
    /** Removes every brief this service wrote: what is asked once the setting is off. */
    readonly remove: Effect.Effect<CompanionsRemoved, ForbiddenPath>;
    /** The briefs this service wrote, whatever the setting says now. */
    readonly written: Effect.Effect<readonly string[], ForbiddenPath>;
  }
>()("ultrapaint/server/PageBriefs") {
  static readonly layer = Layer.effect(
    PageBriefs,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const paths = yield* ProjectPaths;
      const pages = yield* PagesService;
      const componentFiles = yield* ComponentService;
      const designSystem = yield* DesignSystemService;
      const comments = yield* CommentsService;
      const events = yield* EventBus;
      const writeAtomic = makeWriteAtomic(fs, path);
      const { settings } = paths;

      const reads = yield* makePageReads(({ root }) => ({
        links: linksOf(root),
        outline: serialiseDocument({
          root: treeForAgent(root, OUTLINE_DEPTH).tree,
        }),
        placed: componentsPlaced(root),
      }));

      const textOf = (abs: string) =>
        Effect.orElseSucceed(fs.readFileString(abs), () => null);

      const briefs = yield* makeCompanions(BRIEF_SUFFIX, (abs) =>
        Effect.map(textOf(abs), (text) => text !== null && isBrief(text))
      );

      const refresh = Effect.fn("PageBriefs.refresh")(function* () {
        if (!settings.pageBriefs) {
          return NOTHING;
        }
        const { designSystem: system, problem } = yield* designSystem.get;
        if (system === null && problem !== undefined) {
          return NOTHING;
        }
        const { pages: all } = yield* pages.list;
        const { components } = yield* componentFiles.list;
        const files = new Map(
          components.flatMap(({ component }) =>
            component ? [[component.name, component] as const] : []
          )
        );
        const unread = new Set(
          components.flatMap((entry) => (entry.component ? [] : [entry.file]))
        );
        const themes = themesOf(system ?? emptyDesignSystem());
        /** Each canvas's layout and comments; none for one with a file that does not read. */
        const canvases = new Map<
          string,
          Option.Option<{
            readonly comments: readonly Comment[];
            readonly layout: CanvasLayout;
          }>
        >();
        for (const canvas of new Set(all.map((page) => page.canvas))) {
          canvases.set(
            canvas,
            yield* Effect.option(
              Effect.all({
                comments: Effect.map(comments.list(canvas), (l) => l.comments),
                layout: pages.readCanvas(canvas),
              })
            )
          );
        }

        /** The page's brief as it should read; null when a file it is made from does not. */
        const textFor = Effect.fnUntraced(function* (page: Page) {
          const read = yield* reads.read(page);
          const canvas = Option.flatten(
            Option.fromUndefinedOr(canvases.get(page.canvas))
          );
          if (
            read === null ||
            Option.isNone(canvas) ||
            [...read.placed].some((name) => unread.has(componentFileOf(name)))
          ) {
            return null;
          }
          const { comments: said, layout } = canvas.value;
          const frame = layout.frames[page.path];
          const family = familyOf(all, page);
          return briefOf({
            base: family.find((p) => p.state === undefined),
            comments: pageComments(page, said),
            components: [...read.placed]
              .sort()
              .map((name) => ({ file: files.get(name), name })),
            designsDir: settings.designsDir,
            links: read.links,
            notes: pageNotes(page, said),
            outline: read.outline,
            page,
            picture: settings.pagePngs === true,
            states:
              page.state === undefined
                ? family.filter((p) => p.state !== undefined)
                : [],
            themes: themesDrawnOf(frame, layout.defaults?.theme, themes),
            tokens: system !== null,
            widths: widthsOf(frame),
          });
        });

        reads.keep(all);
        const wanted = new Set<string>();
        const written: string[] = [];
        for (const page of all) {
          const file = companionOf(page.file, BRIEF_SUFFIX);
          const abs = yield* paths.resolve(file);
          wanted.add(abs);
          const text = yield* textFor(page);
          if (
            text === null ||
            text === (yield* textOf(abs)) ||
            (yield* briefs.isTheirs(abs))
          ) {
            continue;
          }
          // One that cannot be written waits for the next pass, and the others go on.
          yield* writeAtomic(abs, text).pipe(
            Effect.andThen(Effect.sync(() => written.push(file))),
            Effect.catch((error) =>
              Effect.logWarning(`${file} was not written: ${error.message}`)
            )
          );
        }
        const { removed } = yield* briefs.removeBut(wanted);
        return { removed, written } satisfies BriefRefresh;
      });

      if (settings.pageBriefs) {
        yield* followDesigns({
          // The project opening too: the designs may have changed while it was closed.
          also: [Stream.make(true), events.subscribe("comments")],
          name: "page briefs",
          pass: refresh(),
        });
      }

      return PageBriefs.of({
        refresh: refresh(),
        remove: briefs.remove,
        written: briefs.written,
      });
    })
  );
}
