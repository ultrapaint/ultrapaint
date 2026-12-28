/**
 * What a page's PNG says of itself (ADR 0009), in text chunks no viewer shows: that Ultrapaint
 * drew it and from what (its key), by which drawing, in which weights, and where its layers are.
 * So the file alone tells whether it is still the page, wherever it is kept.
 *
 * Pure.
 */
import { LAYERS_CHUNK } from "./layer-map.ts";
import { readPngText, withPngText } from "./png-text.ts";

/** The chunk of the key: what the PNG was drawn from. A PNG without it is not Ultrapaint's. */
const KEY_CHUNK = "ultrapaint";

/**
 * The chunk of the drawing that made it: how a page was drawn then. One of a version before it
 * was said has none, and is older than any that says one.
 */
const DRAWING_CHUNK = "ultrapaint-drawing";

/**
 * Bumped when the same page is drawn otherwise than before: every PNG is then from an earlier
 * version, which a repository keeps until its page changes or the person asks for all of them to
 * be drawn again.
 */
export const DRAWING = 4;

/**
 * The chunk of the weights it was drawn in: the ids of the rules its faces had then from the
 * repository's stylesheets (`FaceRule`), empty for none. It is no part of the key, since what to
 * do when the two differ depends on which rules are there now.
 */
const RULES_CHUNK = "ultrapaint-rules";
/** Between two ids in it. */
const RULES_SEPARATOR = " ";

/** What a PNG carries. */
export interface PngMarks {
  /** The drawing that made it, 0 where it does not say. */
  readonly drawing: number;
  /** Null for a file Ultrapaint did not save, or that is not there. */
  readonly key: string | null;
  /** Whether it says where its layers are, which `ultrapaint inspect` answers from. */
  readonly layers: boolean;
  /** The rules it was drawn in, null where it does not say. */
  readonly rules: readonly string[] | null;
}

/** What the PNG carries; none of it for a file that is not there. */
export const marksOf = (bytes: Uint8Array | null): PngMarks => {
  const textOf = (keyword: string) =>
    bytes === null ? null : readPngText(bytes, keyword);
  const drawing = Number(textOf(DRAWING_CHUNK) ?? 0);
  return {
    drawing: Number.isFinite(drawing) ? drawing : 0,
    key: textOf(KEY_CHUNK),
    layers: textOf(LAYERS_CHUNK) !== null,
    rules: textOf(RULES_CHUNK)?.split(RULES_SEPARATOR) ?? null,
  };
};

/** The picture with what it says of itself, drawn by this version. */
export const withMarks = (
  png: Uint8Array,
  {
    key,
    layerMap,
    rules,
  }: {
    readonly key: string;
    /** Absent when the editor that drew it did not say where its layers are. */
    readonly layerMap?: string | undefined;
    readonly rules: readonly string[];
  }
): Uint8Array => {
  const chunks: readonly (readonly [string, string])[] = [
    [RULES_CHUNK, rules.join(RULES_SEPARATOR)],
    [DRAWING_CHUNK, String(DRAWING)],
    [KEY_CHUNK, key],
    ...(layerMap === undefined ? [] : [[LAYERS_CHUNK, layerMap] as const]),
  ];
  return chunks.reduce(
    (bytes, [keyword, value]) => withPngText(bytes, keyword, value),
    png
  );
};

/** Whether an earlier drawing made it. One of a later version is not drawn back. */
export const isOlderDrawing = ({ drawing, key }: PngMarks) =>
  key !== null && drawing < DRAWING;

/** Whether it is from an earlier version: an earlier drawing's, or without its layer map. */
export const isFromEarlier = (marks: PngMarks) =>
  marks.key !== null && (isOlderDrawing(marks) || !marks.layers);

export const sameRules = (a: readonly string[], b: readonly string[]) =>
  a.join(RULES_SEPARATOR) === b.join(RULES_SEPARATOR);
