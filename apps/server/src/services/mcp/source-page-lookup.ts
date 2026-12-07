/**
 * The source page as the tools tell and read it (UP-171, ADR 0021): a tool that reads or edits
 * one page tells the calling thread's, and a new page or copy goes beside the page it gives. An
 * agent from outside the editor has no thread: its source page is the first page in the editor's
 * selection at the call.
 */
import { familyOf } from "@ultrapaint/contracts/canvas-layout";
import type { PageList } from "@ultrapaint/contracts/pages";
import { Effect, Option } from "effect";
import { EditorSelection } from "../editor-selection.ts";
import type { Beside } from "../pages.ts";
import { type SourceNow, SourcePages } from "../source-pages.ts";
import { CallingThread } from "./access.ts";
import { makeLookup, type Where } from "./lookup.ts";

/** What a tool worked on: a page, or a take, whose work is on its thing's page (ADR 0021). */
type Worked = Pick<Where, "page" | "takeOf">;

export const makeSourcePageLookup = Effect.gen(function* () {
  const sourcePages = yield* SourcePages;
  const selection = yield* EditorSelection;
  const { pagesOf, where } = yield* makeLookup;

  // Keeping the source page never fails a tool: a list that cannot be read finds no page, and
  // the new frame goes where it went before.
  const listed = Effect.orElseSucceed(
    pagesOf,
    (): PageList => ({ canvases: [], pages: [] })
  );

  /** The page `at` is on, by file. */
  const pageFileOf = Effect.fnUntraced(function* ({ page, takeOf }: Worked) {
    if (takeOf === undefined) {
      return page?.file;
    }
    return (yield* listed).pages.find((p) => p.id === takeOf.doc)?.file;
  });

  /** A tool read or edited the page of `file`. */
  const workedOn = Effect.fnUntraced(function* (file: string) {
    const threadId = yield* Effect.service(CallingThread);
    if (threadId !== undefined) {
      yield* sourcePages.worked(threadId, file);
    }
  });

  /** A tool read or edited the page `at` is on. */
  const worked = Effect.fnUntraced(function* (at: Worked) {
    const file = yield* pageFileOf(at);
    if (file !== undefined) {
      yield* workedOn(file);
    }
  });

  /** A tool made a page (a new one, a copy): the next goes after it. */
  const placed = Effect.fnUntraced(function* (file: string) {
    const threadId = yield* Effect.service(CallingThread);
    if (threadId !== undefined) {
      yield* sourcePages.placed(threadId, file);
    }
  });

  /** The first page in the editor's selection, for an agent outside the editor. */
  const selectedPage = Effect.gen(function* () {
    for (const node of yield* selection.current) {
      // A reference that names nothing any more is no page: the next one is tried.
      const at = yield* Effect.option(where({ route: node.ref }));
      const file = Option.isSome(at) ? yield* pageFileOf(at.value) : undefined;
      if (file !== undefined) {
        return file;
      }
    }
  });

  /** The calling thread's source page, or the editor's selection outside one. */
  const current = Effect.gen(function* () {
    const threadId = yield* Effect.service(CallingThread);
    return threadId === undefined
      ? ({ file: yield* selectedPage, placed: [] } satisfies SourceNow)
      : yield* sourcePages.current(threadId);
  });

  /**
   * Where a new frame in `canvas` goes: beside the source's page, after the pages the turn made
   * there and, with `states`, its states; nowhere when it is not a page of that canvas.
   */
  const besideIn = Effect.fnUntraced(function* (
    canvas: string,
    file: string | undefined,
    { placed: made }: SourceNow,
    states: "after its states" | "right after it"
  ) {
    const { pages } = yield* listed;
    const page = pages.find((p) => p.file === file);
    if (!page || page.canvas !== canvas) {
      return;
    }
    const following = [
      ...(states === "after its states"
        ? familyOf(pages, page).filter(
            (p) => p.state !== undefined && p.path !== page.path
          )
        : []),
      ...pages.filter((p) => p.canvas === canvas && made.includes(p.file)),
    ];
    return {
      after: following.map((p) => p.path),
      page: page.path,
    } satisfies Beside;
  });

  /** Where `create_page` puts a page in `canvas`: beside the source page, after its states. */
  const forNewPage = Effect.fnUntraced(function* (canvas: string) {
    const now = yield* current;
    return yield* besideIn(canvas, now.file, now, "after its states");
  });

  /** The pages a copy of `file` goes after: those the turn made after it already. */
  const forCopy = Effect.fnUntraced(function* (file: string, canvas: string) {
    const now = yield* current;
    return (yield* besideIn(canvas, file, now, "right after it"))?.after ?? [];
  });

  return { forCopy, forNewPage, placed, worked, workedOn };
});
