import { describe, expect, it } from "@effect/vitest";
import type { DesignNode, TextNode } from "@ultrapaint/contracts/document";
import { MAX_TOUCHED, scopedPages } from "./review-scope.ts";

const text = (id: string, value: string): TextNode => ({
  id,
  role: "paragraph",
  text: value,
  type: "text",
});

const page = (...children: DesignNode[]): DesignNode => ({
  children,
  id: "c_1",
  type: "page",
});

const HOME = "designs/home.page.json";
const MOVED = "designs/archive/home.page.json";
const COPY = "designs/home-copy.page.json";

const home = page(text("t", "Title"), text("b", "Body"));

describe("what a round looks at on each page (ADR 0171)", () => {
  it("names the nodes the turns changed on a page they changed, and drops one they left as it was", () => {
    const changed = page(text("t", "A new title"), text("b", "Body"));
    const scoped = scopedPages(
      [
        { file: HOME, now: changed },
        { file: "designs/same.page.json", now: home },
      ],
      new Map([
        [HOME, home],
        ["designs/same.page.json", home],
      ]),
      []
    );
    expect(
      scoped.map((p) => [p.file, p.touched?.map((t) => [t.how, t.id])])
    ).toEqual([[HOME, [["changed", "t"]]]]);
  });

  it("drops a new page whose tree, ids aside, is one the turns moved, renamed or copied", () => {
    const reId = page(text("x", "Title"), text("y", "Body"));
    expect(
      scopedPages(
        [
          { file: MOVED, now: reId },
          { file: COPY, now: home },
        ],
        new Map<string, DesignNode | null>([
          [HOME, home],
          [MOVED, null],
          [COPY, null],
        ]),
        [home]
      )
    ).toEqual([]);
  });

  it("looks at the whole of a page the turns made, one copied then changed, and one with no before", () => {
    const changedCopy = page(text("t", "Title"), text("b", "Other"));
    const scoped = scopedPages(
      [
        { file: COPY, now: changedCopy },
        { file: HOME, now: home },
      ],
      new Map<string, DesignNode | null>([[COPY, null]]),
      [home]
    );
    expect(scoped).toEqual([{ file: COPY }, { file: HOME }]);
  });

  it("looks at the whole of a page past the touched nodes it names", () => {
    const many = page(
      ...Array.from({ length: MAX_TOUCHED + 1 }, (_, i) =>
        text(`n${i}`, `${i}`)
      )
    );
    expect(
      scopedPages([{ file: HOME, now: many }], new Map([[HOME, page()]]), [])
    ).toEqual([{ file: HOME }]);
  });

  it("drops a page that is gone, and looks whole at one that doesn't read as a page", () => {
    expect(
      scopedPages(
        [
          { file: HOME, now: undefined },
          { file: COPY, now: null },
        ],
        new Map([[HOME, home]]),
        []
      )
    ).toEqual([{ file: COPY }]);
  });
});
