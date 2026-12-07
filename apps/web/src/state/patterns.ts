/**
 * The product's patterns (ADR 0014): how it handles a situation it meets on more than one screen,
 * one file each. Design system's list and a pattern's boards read them from here, kept up to
 * date from the server whoever changes a file; a pattern's example pages are read as its boards
 * draw them (`useExamples`), from whichever canvas holds them.
 */
import {
  type Pattern,
  type PatternEntry,
  type PatternList,
  patternSlug,
} from "@ultrapaint/contracts/patterns";
import { useEffect, useState } from "react";
import { create } from "zustand";
import type { DrawnExample } from "../boards/pattern-boards.ts";
import { api } from "./connection.ts";
import { reportError, useProject } from "./project.ts";
import { follow } from "./server-data.ts";

interface PatternsStore {
  /** Every pattern's file, read or with its problem, in its name's order. */
  entries: readonly PatternEntry[];
  /** The list could not be read: the panel offers to read it again. */
  failed: boolean;
  load: () => Promise<void>;
  loaded: boolean;
}

export const usePatterns = create<PatternsStore>(() => ({
  entries: [],
  failed: false,
  load: () =>
    patternsData.read().catch((error: unknown) => {
      usePatterns.setState({ failed: true });
      reportError(error);
    }),
  loaded: false,
}));

const take = (list: PatternList) =>
  usePatterns.setState({ entries: list.patterns, failed: false, loaded: true });

const patternsData = follow({
  apply: take,
  on: { patterns: take },
  read: () => api().request("patterns.list", undefined),
  whole: ["patterns"],
});

/** The pattern of a slug, among those that read. */
export const patternOfSlug = (
  entries: readonly PatternEntry[],
  slug: string
): Pattern | undefined =>
  entries.find((e) => e.pattern && patternSlug(e.pattern.name) === slug)
    ?.pattern;

/** A page's frame when its canvas does not say: a desktop's. */
const DEFAULT_FRAME = { height: 900, width: 1440 };

/** An example page read: its root, its frame's size, its canvas's look; null when it is no page. */
const readExample = async (
  id: string,
  page: { canvas: string; path: string } | undefined
): Promise<DrawnExample> => {
  if (!page) {
    return { page: id, root: null, ...DEFAULT_FRAME };
  }
  const [doc, layout] = await Promise.all([
    api().request("documents.get", { doc: id }),
    api().request("canvas.get", { canvas: page.canvas }),
  ]);
  const frame = layout.frames[page.path];
  const theme = frame?.theme ?? layout.defaults?.theme;
  return {
    ...(layout.defaults && { defaults: layout.defaults }),
    height: frame?.height ?? DEFAULT_FRAME.height,
    page: id,
    root: doc.root,
    ...(theme && { theme }),
    width: frame?.width ?? DEFAULT_FRAME.width,
  };
};

/**
 * A pattern's example pages, read from the canvases that hold them, in its order; each is there
 * as soon as the pages are listed, its root once read. Each is read on its own, so one that fails
 * leaves the others drawn; read again when the pattern or the pages change, or when one of its
 * pages' documents does, whoever changed it.
 */
export const useExamples = (pattern: Pattern | undefined) => {
  const pages = useProject((s) => s.pages);
  const [examples, setExamples] = useState<readonly DrawnExample[]>([]);
  const wanted = pattern?.examples?.map((e) => e.page).join("\n") ?? "";
  useEffect(() => {
    const ids = wanted === "" ? [] : wanted.split("\n");
    let live = true;
    Promise.allSettled(
      ids.map((id) =>
        readExample(
          id,
          pages.find((p) => p.id === id)
        )
      )
    ).then((results) => {
      if (!live) {
        return;
      }
      const read: DrawnExample[] = [];
      for (const result of results) {
        if (result.status === "fulfilled") {
          read.push(result.value);
        } else {
          reportError(result.reason);
        }
      }
      setExamples(read);
    });
    // A page of the examples changed, whoever changed it: that one is read again.
    const off = api().on("document", (change) => {
      if (!ids.includes(change.doc)) {
        return;
      }
      const page = useProject.getState().pages.find((p) => p.id === change.doc);
      readExample(change.doc, page)
        .then((example) => {
          if (live) {
            setExamples((now) =>
              now.map((e) => (e.page === example.page ? example : e))
            );
          }
        })
        .catch(reportError);
    });
    return () => {
      live = false;
      off();
    };
  }, [wanted, pages]);
  return examples;
};
