/**
 * What a review round looks at (ADR 0020): of the pages the turns it covers changed, those whose
 * tree changed. A page's tree is compared with its before (`turn-befores.ts`), its tree before the
 * first of those turns that changed it: a page they left as it was is not looked at, and on one
 * they changed the round names the nodes they touched. A page they made is looked at whole,
 * unless its tree, ids aside, is one a page had before them: it was moved, renamed or copied. A
 * page with no before is looked at whole.
 */
import { type DesignNode, PageDocument } from "@ultrapaint/contracts/document";
import {
  diffTrees,
  isEmptyDiff,
  sameTreeAsideIds,
  type TouchedNode,
  touchedNodes,
} from "@ultrapaint/design-document/diff";
import { isPageFile } from "@ultrapaint/design-document/tree";
import { Effect, FileSystem, Path, Schema } from "effect";
import { makeWalk } from "../../fs-walk.ts";
import type { ProjectPaths } from "../project-paths.ts";
import { type Befores, makeTurnBefores } from "./turn-befores.ts";

/** A page a round looks at: the nodes the turns touched on it, or none to look at it whole. */
export interface LookedPage {
  readonly file: string;
  readonly touched?: readonly TouchedNode[];
}

/** Past this many touched nodes, a page is looked at whole: the list would say no less. */
export const MAX_TOUCHED = 40;

/**
 * Each page as a round looks at it, from its tree now (`undefined` when it is gone, `null` when
 * it doesn't read as a page), its before (`null` for a page the turns made), and the trees a
 * page the turns made may have been moved, renamed or copied from: each page's before, and the
 * pages they left as they were.
 */
export const scopedPages = (
  pages: readonly {
    readonly file: string;
    readonly now: DesignNode | null | undefined;
  }[],
  befores: Befores,
  sources: readonly DesignNode[]
): readonly LookedPage[] =>
  pages.flatMap(({ file, now }): LookedPage[] => {
    if (now === undefined) {
      return [];
    }
    const before = befores.get(file);
    if (now === null || before === undefined) {
      return [{ file }];
    }
    if (before === null) {
      return sources.some((source) => sameTreeAsideIds(source, now))
        ? []
        : [{ file }];
    }
    const diff = diffTrees(before, now);
    if (isEmptyDiff(diff)) {
      return [];
    }
    const touched = touchedNodes(diff);
    return touched.length > MAX_TOUCHED ? [{ file }] : [{ file, touched }];
  });

const decodePage = Schema.decodeUnknownEffect(
  Schema.fromJsonString(PageDocument)
);

export const makeRoundScope = Effect.fnUntraced(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const walk = makeWalk(fs, path);
  const beforesOf = yield* makeTurnBefores();

  /** A page's tree as its file holds it: undefined when it is gone, null when it isn't a page. */
  const treeOf = (abs: string) =>
    fs.readFileString(abs).pipe(
      Effect.flatMap(decodePage),
      Effect.map((doc): DesignNode | null | undefined => doc.root),
      // A page gone, as the old file of a move, is not looked at.
      Effect.catchReason("PlatformError", "NotFound", () =>
        Effect.succeed(undefined)
      ),
      // One that can't be read, or doesn't read as a page, is looked at whole, as before.
      Effect.catchTags({
        PlatformError: () => Effect.succeed(null),
        SchemaError: () => Effect.succeed(null),
      })
    );

  /**
   * The trees a page the turns made may come from: each page's before, and every other page of
   * the designs as it is, which the turns left as it was.
   */
  const sourcesOf = Effect.fnUntraced(function* (
    paths: ProjectPaths["Service"],
    befores: Befores
  ) {
    const files = yield* walk(paths.designsDir, {
      includeFile: isPageFile,
      skipDir: (name) => name === "node_modules" || name.startsWith("."),
    });
    const unchanged = yield* Effect.forEach(
      files.filter((abs) => !befores.has(paths.relative(abs))),
      treeOf
    );
    return [
      ...[...befores.values()].filter((t): t is DesignNode => t !== null),
      ...unchanged.filter(
        (t): t is DesignNode => t !== null && t !== undefined
      ),
    ];
  });

  /**
   * What the round looks at of `files`, the pages the thread's turns changed since `since`, when
   * its last round started.
   */
  return Effect.fn("ReviewLoop.scope")(function* (
    paths: ProjectPaths["Service"],
    threadId: string,
    since: number,
    files: readonly string[]
  ) {
    const befores = yield* beforesOf(threadId, since, files);
    const pages = yield* Effect.forEach(files, (file) =>
      Effect.map(treeOf(path.join(paths.root, file)), (now) => ({ file, now }))
    );
    // Only a page the turns made can be a move or a copy: the rest needs no other page.
    const made = pages.some(
      (p) => p.now !== undefined && befores.get(p.file) === null
    );
    const sources = made ? yield* sourcesOf(paths, befores) : [];
    return scopedPages(pages, befores, sources);
  });
});
