/**
 * What the read tools answer in words (ADR 0003): a page's outline, the list of pages and the
 * index of the document format, each plain text sent once, with no structured copy beside it. An
 * answer that is JSON (a node with every field, a part's schema) is compact JSON, once too.
 */
import type { Tool } from "effect/ai";
import type { GetDocumentFormat, ReadPage } from "./document-tools.ts";
import type { ListPages } from "./page-tools.ts";

type Read = Tool.Success<typeof ReadPage>;
type Pages = Tool.Success<typeof ListPages>;
type Format = Tool.Success<typeof GetDocumentFormat>;

/** A page's outline under what a call that changes it needs: its file, hash, theme and views. */
const readPageText = (read: Read) => {
  if (read.outline === undefined) {
    return JSON.stringify(read);
  }
  const views = (read.views ?? [])
    .map(
      (v) => `${v.id} ${v.width}${v.theme === undefined ? "" : ` ${v.theme}`}`
    )
    .join(", ");
  return [
    `${read.file}${read.variation === undefined ? "" : `, variation ${read.variation}`} hash ${read.hash}`,
    ...(read.theme === undefined ? [] : [`theme: ${read.theme}`]),
    ...(views === "" ? [] : [`views: ${views}`]),
    ...(read.cut === undefined ? [] : [read.cut]),
    "",
    read.outline,
    "",
    "Read a node by its id with node: its fields and all inside it.",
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
