/**
 * The product's patterns (ADR 0194): how it handles a situation it meets on more than one screen,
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
  load: () => Promise<void>;
  loaded: boolean;
}

export const usePatterns = create<PatternsStore>(() => ({
  entries: [],
  load: () => patternsData.read().catch(reportError),
  loaded: false,
}));

const take = (list: PatternList) =>
  usePatterns.setState({ entries: list.patterns, loaded: true });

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

/**
 * A pattern's example pages, read from the canvases that hold them, in its order; each is there
 * as soon as the pages are listed, its root once read. Read again when the pattern changes.
 */
export const useExamples = (pattern: Pattern | undefined) => {
  const pages = useProject((s) => s.pages);
  const [examples, setExamples] = useState<readonly DrawnExample[]>([]);
  const wanted = pattern?.examples?.map((e) => e.page).join("\n") ?? "";
  useEffect(() => {
    const ids = wanted === "" ? [] : wanted.split("\n");
    let live = true;
    Promise.all(
      ids.map(async (id): Promise<DrawnExample> => {
        const page = pages.find((p) => p.id === id);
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
      })
    )
      .then((read) => {
        if (live) {
          setExamples(read);
        }
      })
      .catch(reportError);
    return () => {
      live = false;
    };
  }, [wanted, pages]);
  return examples;
};
