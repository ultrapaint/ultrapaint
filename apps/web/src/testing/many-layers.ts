/**
 * A page with thousands of layers: what `pnpm bench:layers` scrolls and the Layers panel's tests
 * list. Its layers are in sections of rows of texts, the shape a long page has, three levels deep.
 */
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";

/** The texts in a row, and the rows in a section. */
const TEXTS = 4;
const ROWS = 5;
/** A section, its rows and their texts. */
const SECTION = 1 + ROWS * (1 + TEXTS);

/** The root of a page with this many layers under it, the last section cut short to fit. */
export const manyLayers = (
  count: number
): NonNullable<DocumentState["root"]> => {
  let left = count;
  const take = (wanted: number, make: (index: number) => DesignNode) => {
    const made: DesignNode[] = [];
    for (let i = 0; i < wanted && left > 0; i += 1) {
      left -= 1;
      made.push(make(i));
    }
    return made;
  };
  const children = take(Math.ceil(count / SECTION), (s) => ({
    children: take(ROWS, (r) => ({
      children: take(TEXTS, (t) => ({
        id: `t_${s}_${r}_${t}`,
        name: `Text ${s + 1}.${r + 1}.${t + 1}`,
        role: "paragraph",
        text: "Label",
        type: "text",
      })),
      id: `r_${s}_${r}`,
      name: `Row ${s + 1}.${r + 1}`,
      type: "row",
    })),
    id: `s_${s}`,
    name: `Section ${s + 1}`,
    type: "column",
  }));
  return { children, id: "root", type: "page" };
};
