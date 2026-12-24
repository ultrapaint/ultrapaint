/**
 * A canvas with hundreds of pages: what `pnpm bench:canvas` zooms and undoes on. Each page is a
 * list with a header, some forty nodes, and hundreds of them fit on screen at once: there are as
 * many side by side as one above another.
 */
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";

const PAGE = { height: 600, width: 800 };
const GAP = 80;
const ROWS = 9;

const text = (id: string, words: string, size: number): DesignNode => ({
  id,
  role: "paragraph",
  size,
  text: words,
  type: "text",
});

/** The node the bench duplicates: the button in each page's header. */
export const DUPLICATED = "r_new";

/** One page of the canvas, its rows told apart by its number. */
const listPage = (number: number): NonNullable<DocumentState["root"]> => ({
  children: [
    {
      align: "between",
      children: [
        text("t_title", `List ${number}`, 24),
        {
          children: [text("t_new", "New item", 13)],
          fill: "#dbeafe",
          id: DUPLICATED,
          name: "New item",
          padding: 8,
          radius: 6,
          type: "row",
        },
      ],
      id: "r_header",
      name: "Header",
      type: "row",
      width: "fill",
    },
    ...Array.from(
      { length: ROWS },
      (_, r): DesignNode => ({
        align: "between",
        border: { color: "#e4e4e7", style: "solid", width: 1 },
        children: [
          text(`t_${r}_name`, `Item ${number}.${r + 1}`, 14),
          text(`t_${r}_note`, "Waiting for an answer", 13),
          text(`t_${r}_date`, `${r + 1} March`, 13),
        ],
        id: `r_${r}`,
        name: `Item ${r + 1}`,
        padding: 12,
        radius: 8,
        type: "row",
        width: "fill",
      })
    ),
  ],
  fill: "#ffffff",
  gap: 12,
  id: "root",
  padding: 24,
  type: "page",
});

/** The files of a canvas with this many pages, by name, laid out in a square. */
export const manyPages = (count: number): Record<string, unknown> => {
  const columns = Math.ceil(Math.sqrt(count));
  const files: Record<string, unknown> = {};
  const frames: Record<string, unknown> = {};
  for (let i = 0; i < count; i += 1) {
    const file =
      i === 0
        ? "index.page.json"
        : `list-${String(i + 1).padStart(3, "0")}.page.json`;
    files[file] = { root: listPage(i + 1), version: 1 };
    frames[file] = {
      ...PAGE,
      preset: "custom",
      x: (i % columns) * (PAGE.width + GAP),
      y: Math.floor(i / columns) * (PAGE.height + GAP),
    };
  }
  files["canvas.json"] = { frames, name: "Bench", version: 1 };
  return files;
};
