/**
 * What the read tools answer in words (ADR 0003): a page's outline, what a filter gives, the list
 * of pages and the index of the document format, each plain text sent once, with no structured copy
 * beside it. An answer that is JSON (a node with every field, a part's schema) is compact JSON, once
 * too.
 */
import type { Tool } from "effect/ai";
import type { GetDocumentFormat, ReadPage } from "./document-tools.ts";
import type { ListPages } from "./page-tools.ts";

type Read = Tool.Success<typeof ReadPage>;
type Pages = Tool.Success<typeof ListPages>;
type Format = Tool.Success<typeof GetDocumentFormat>;

/** The first line of what is read of a tree: what a call that changes it names it by. */
export const headingOf = ({
  file,
  hash,
  variation,
}: Pick<Read, "file" | "hash" | "variation">) =>
  `${file}${variation === undefined ? "" : `, variation ${variation}`} hash ${hash}`;

/** The most characters a filter answers with, all it says counted. */
const FILTER_LIMIT = 20_000;

/** What a filter's answer ends with: what it ran on, what it passed by, and what did not fit. */
const filterEnd = ({
  found,
  more,
  searched,
  skipped,
}: Pick<Read, "more" | "searched" | "skipped"> & { readonly found: boolean }) =>
  [
    `${found ? "Searched" : "Nothing in"} ${searched}.`,
    ...(more === undefined
      ? []
      : [
          `${more} more ${more === 1 ? "result" : "results"} past ${FILTER_LIMIT} characters: ask for less of each node, for a count, or of one page with route.`,
        ]),
    ...(skipped === undefined ? [] : [`Not searched: ${skipped.join(", ")}.`]),
  ].join("\n");

/** The characters a page's heading takes in `filteredText`: its line break and the empty line too. */
export const headingRoom = (from: Parameters<typeof headingOf>[0]) =>
  headingOf(from).length + 2;

/** The characters left for what a filter outputs, under each page's heading. */
export const roomForResults = (about: Pick<Read, "searched" | "skipped">) =>
  FILTER_LIMIT -
  filterEnd({ ...about, found: true, more: Number.MAX_SAFE_INTEGER }).length;

/** What a filter found, by page under its file and hash, a result a line. */
const filteredText = (
  filtered: NonNullable<Read["filtered"]>,
  { more, searched, skipped }: Read
) =>
  [
    ...filtered.map((page) => [headingOf(page), ...page.outputs].join("\n")),
    filterEnd({
      found: filtered.length > 0 || more !== undefined,
      more,
      searched,
      skipped,
    }),
  ].join("\n\n");

/** A page's outline under what a call that changes it needs: its file, hash, theme and views. */
const readPageText = (read: Read) => {
  if (read.filtered !== undefined) {
    return filteredText(read.filtered, read);
  }
  if (read.outline === undefined) {
    return JSON.stringify(read);
  }
  const views = (read.views ?? [])
    .map(
      (v) => `${v.id} ${v.width}${v.theme === undefined ? "" : ` ${v.theme}`}`
    )
    .join(", ");
  return [
    headingOf(read),
    ...(read.theme === undefined ? [] : [`theme: ${read.theme}`]),
    ...(views === "" ? [] : [`views: ${views}`]),
    ...(read.cut === undefined ? [] : [read.cut]),
    "",
    read.outline,
    "",
    // Said of a change too, or an agent reads each node it is about to change, a turn of its own.
    'Change a node by its id with the hash above, words as {"op":"update","id":"…","set":{"text":"…"}}. For its other fields, read it with node.',
  ].join("\n");
};

type Box = NonNullable<Pages["pages"][number]["frame"]>;

const boxText = ({ height, width, x, y }: Box) =>
  `${width}x${height} at ${x},${y}`;

/** Whether a page's views reach past its frame. */
const reachesPast = (bounds: Box, frame: Box) =>
  bounds.height !== frame.height ||
  bounds.width !== frame.width ||
  bounds.x !== frame.x ||
  bounds.y !== frame.y;

const pageLine = (page: Pages["pages"][number], folder: string) => {
  const { bounds, frame } = page;
  return [
    `  ${page.name}: ${page.file.startsWith(folder) ? page.file.slice(folder.length) : page.file}`,
    ...(page.route === undefined ? [] : [page.route]),
    ...(page.variations === undefined
      ? []
      : [`variations ${page.variations.join(", ")}`]),
    ...(frame === undefined ? [] : [`frame ${boxText(frame)}`]),
    ...(frame === undefined ||
    bounds === undefined ||
    !reachesPast(bounds, frame)
      ? []
      : [`with its views ${boxText(bounds)}`]),
  ].join("; ");
};

/** The pages by canvas, a line each, its file inside the folder its canvas's line names. */
const listPagesText = ({ canvases, pages }: Pages) =>
  canvases
    .map((canvas) =>
      [
        `canvas ${JSON.stringify(canvas.id)} (${canvas.name}), files in ${canvas.folder}`,
        ...pages
          .filter((page) => page.canvas === canvas.id)
          .map((page) => pageLine(page, canvas.folder)),
      ].join("\n")
    )
    .join("\n");

const formatText = ({ index, rules, schemas }: Format) =>
  schemas === undefined ? `${rules}\n\n${index}` : JSON.stringify(schemas);

const asText = (text: string) => [{ text, type: "text" as const }];

/** The tools that answer in words, each by its name: the text an agent gets for what it answered. */
export const TOOL_TEXT = {
  get_document_format: (format: Format) => asText(formatText(format)),
  list_pages: (pages: Pages) => asText(listPagesText(pages)),
  read_page: (read: Read) => asText(readPageText(read)),
};
