/**
 * A tree's outline as an agent reads it (`read_page`, ADR 0003): one line a node, indented in its
 * parent, with its id, what it is, its name and the start of its words. A tree too big for its room
 * is given its upper levels, each node at the last one counting what is inside it.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import { childrenOf } from "./tree.ts";

/** An id a line shows as it is: one with a space or a quote in it is quoted, as words are. */
const PLAIN_ID_RE = /^[^\s"]+$/;

/** How much of a node's words its line starts with. */
const WORDS_SHOWN = 60;

const SPACES_RE = /\s+/g;

/** The start of some words, on one line. */
const startOf = (words: string) => {
  const line = words.replace(SPACES_RE, " ").trim();
  return line.length > WORDS_SHOWN
    ? `${line.slice(0, WORDS_SHOWN - 1).trimEnd()}…`
    : line;
};

/** The words a node shows: a text's, an instance's own or its title or label, an image's alt. */
const wordsOf = (node: DesignNode): string => {
  if (node.type === "text") {
    return node.text;
  }
  if (node.type === "image") {
    return node.alt ?? "";
  }
  if (node.type !== "instance") {
    return "";
  }
  const said = node.text ?? node.props?.title ?? node.props?.label;
  return typeof said === "string" ? said : "";
};

/** A node's line of the outline, how deep it is and how many nodes are inside it. */
interface OutlineLine {
  readonly depth: number;
  readonly inside: number;
  readonly text: string;
}

const lineOf = (node: DesignNode, depth: number) => {
  const words = startOf(wordsOf(node));
  return [
    `${" ".repeat(depth)}${PLAIN_ID_RE.test(node.id) ? node.id : JSON.stringify(node.id)}`,
    node.type === "instance" ? node.component : node.type,
    ...(node.name ? [`[${startOf(node.name)}]`] : []),
    ...(words === "" ? [] : [JSON.stringify(words)]),
    ...(node.hidden ? ["(hidden)"] : []),
  ].join(" ");
};

/** A node's line and those inside it, in the order they are drawn. */
const linesOf = (node: DesignNode, depth: number): OutlineLine[] => {
  const inside = childrenOf(node).flatMap((child) => linesOf(child, depth + 1));
  return [
    { depth, inside: inside.length, text: lineOf(node, depth) },
    ...inside,
  ];
};

/** The lines down to a level, a node there counting what is inside it. */
const linesTo = (all: readonly OutlineLine[], depth: number) =>
  all
    .filter((line) => line.depth <= depth)
    .map((line) =>
      line.depth === depth && line.inside > 0
        ? `${line.text} (+${line.inside} inside)`
        : line.text
    );

/** What an outline says of itself when it leaves nodes out. */
const cutTo = (shown: string) =>
  `too long to give whole: ${shown}, (+n inside) counting what is below a node`;

const lengthOf = (lines: readonly string[]) =>
  lines.reduce((sum, line) => sum + line.length + 1, 0);

/**
 * A tree's outline in at most `limit` characters. `cut` says what it leaves out, when it does:
 * the levels below the last one shown, or, where the first alone is too long, the nodes that did
 * not fit.
 */
export const outlineText = (
  root: DesignNode,
  limit: number
): { readonly cut?: string; readonly text: string } => {
  const all = linesOf(root, 0);
  const deepest = Math.max(...new Set(all.map((line) => line.depth)));
  for (let depth = deepest; depth > 0; depth -= 1) {
    const lines = linesTo(all, depth);
    if (lengthOf(lines) <= limit) {
      return {
        text: lines.join("\n"),
        ...(depth < deepest && {
          cut: cutTo(`${depth} level${depth === 1 ? "" : "s"} down`),
        }),
      };
    }
  }
  const lines = linesTo(all, Math.min(deepest, 1));
  const shown: string[] = [];
  let length = 0;
  for (const line of lines) {
    length += line.length + 1;
    if (length > limit) {
      break;
    }
    shown.push(line);
  }
  return {
    text: shown.join("\n"),
    ...(shown.length < lines.length && {
      cut: cutTo(`the first ${shown.length} lines of ${lines.length}`),
    }),
  };
};
