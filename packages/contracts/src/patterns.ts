/**
 * Patterns (ADR 0014): how the product handles a situation it meets on more than one screen, a
 * part of the design system of its own. Each is a file of the designs directory,
 * `patterns/<slug>.pattern.json`: its situation (`when`), its decision as cases in order, the
 * components and words it uses, Do and Don't, and the pages that show it.
 */
import { Schema } from "effect";

/** The directory of the designs the patterns are kept in. */
export const PATTERNS_DIR = "patterns";

/** A pattern file's extension. */
export const PATTERN_EXTENSION = ".pattern.json";

const Line = Schema.String.check(Schema.isNonEmpty());

/** One case of a decision: when it holds (none for the otherwise) and what the product does. */
export const PatternCase = Schema.Struct({
  /** What the product does when it holds: its answer. */
  answer: Line,
  /** The condition, as a question or a statement ("It can be undone"); absent for the otherwise. */
  if: Schema.optional(Line),
});
export type PatternCase = typeof PatternCase.Type;

/** A page of the designs that shows the pattern, a step of its flow. */
export const PatternExample = Schema.Struct({
  /** What the page shows of the pattern. */
  caption: Line,
  /**
   * The page shows what not to do (ADR 0014, its Don't drawn): a page made for it, on a canvas of
   * its own, never one of the product's screens.
   */
  dont: Schema.optional(Schema.Boolean),
  /** Designs-relative, as the pages are listed: `chat/5-question.page.json`. */
  page: Line,
});
export type PatternExample = typeof PatternExample.Type;

export const Pattern = Schema.Struct({
  /** Cases in order: the first whose `if` holds is taken; one without `if` is the otherwise. */
  decision: Schema.Array(PatternCase).check(Schema.isMinLength(1)),
  do: Schema.optional(Schema.Array(Line)),
  dont: Schema.optional(Schema.Array(Line)),
  /** The pages that show it, in the order its flow goes. */
  examples: Schema.optional(Schema.Array(PatternExample)),
  /** "Remove something": a situation, named as the person would. */
  name: Line,
  /** The components it is made of, as the Library names them, a variant after a colon. */
  uses: Schema.optional(Schema.Array(Line)),
  /** The situation, in one sentence: what a task is matched against. */
  when: Line,
  /** The labels and messages it says, as the product writes them. */
  words: Schema.optional(Schema.Array(Line)),
});
export type Pattern = typeof Pattern.Type;

/** A pattern's file as the editor lists it: where it is, and the pattern when it reads. */
export const PatternEntry = Schema.Struct({
  /** Designs-relative, posix: `patterns/remove-something.pattern.json`. */
  file: Schema.String,
  pattern: Schema.optional(Pattern),
  /** Why the file does not read, when it does not. */
  problem: Schema.optional(Schema.String),
});
export type PatternEntry = typeof PatternEntry.Type;

export const PatternList = Schema.Struct({
  patterns: Schema.Array(PatternEntry),
});
export type PatternList = typeof PatternList.Type;

const NOT_WORD = /[^a-z0-9]+/g;
const EDGE_DASHES = /^-+|-+$/g;

/** A pattern's slug, from its name: `Remove something` is `remove-something`. */
export const patternSlug = (name: string) =>
  name.toLowerCase().replace(NOT_WORD, "-").replace(EDGE_DASHES, "") ||
  "pattern";

/** The file a pattern is kept in, inside the designs directory. */
export const patternFileOf = (name: string) =>
  `${PATTERNS_DIR}/${patternSlug(name)}${PATTERN_EXTENSION}`;

/** The patterns of a list that read. */
export const patternsIn = (entries: readonly PatternEntry[]): Pattern[] =>
  entries.flatMap((e) => (e.pattern ? [e.pattern] : []));

/** Whether two names are one pattern's: the same slug. */
export const samePattern = (a: string, b: string) =>
  patternSlug(a) === patternSlug(b);

/** A pattern's decision as lines an agent or a reviewer reads: `If …: …`, then `Otherwise: …`. */
export const decisionLines = (pattern: Pattern): string[] =>
  pattern.decision.map((c) =>
    c.if === undefined
      ? `${pattern.decision.length > 1 ? "Otherwise" : "Always"}: ${c.answer}`
      : `If ${c.if}: ${c.answer}`
  );

/** A pattern as plain text: its name and situation, its decision, what it uses and says. */
export const patternText = (pattern: Pattern): string =>
  [
    `${pattern.name}: ${pattern.when}`,
    ...decisionLines(pattern).map((l) => `- ${l}`),
    ...(pattern.uses?.length ? [`- Uses: ${pattern.uses.join(", ")}`] : []),
    ...(pattern.words?.length
      ? [`- Words: ${pattern.words.map((w) => `“${w}”`).join(", ")}`]
      : []),
    ...(pattern.do ?? []).map((l) => `- Do: ${l}`),
    ...(pattern.dont ?? []).map((l) => `- Don't: ${l}`),
    ...(pattern.examples ?? []).map(
      (e) =>
        `- ${e.dont ? "Don't, pictured" : "Example"}: ${e.page} (${e.caption})`
    ),
  ].join("\n");

const decodePattern = Schema.decodeUnknownResult(Pattern);

/** What a pattern given as JSON is: the pattern, or why it is not one. */
export const patternOf = (
  json: unknown
): { readonly pattern: Pattern } | { readonly problem: string } => {
  const result = decodePattern(json);
  return result._tag === "Success"
    ? { pattern: result.success }
    : { problem: result.failure.message };
};

/**
 * A pattern file's text read: the pattern, or why it is not one. Given its file (designs-relative),
 * a pattern kept under another name's file is one too: its name says where it belongs.
 */
export const readPatternText = (
  text: string,
  file?: string
): { readonly pattern: Pattern } | { readonly problem: string } => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return { problem: `not JSON: ${String(error)}` };
  }
  const read = patternOf(json);
  if ("pattern" in read && file !== undefined) {
    const own = patternFileOf(read.pattern.name);
    if (own !== file) {
      return { problem: `the file of “${read.pattern.name}” is ${own}` };
    }
  }
  return read;
};

/** A pattern's keys in the order a person reads its file. */
const FILE_ORDER = [
  "name",
  "when",
  "decision",
  "uses",
  "words",
  "do",
  "dont",
  "examples",
] as const satisfies readonly (keyof Pattern)[];

/** A pattern's file text: its keys in the order a person reads them, two-space JSON. */
export const patternFileText = (pattern: Pattern): string =>
  `${JSON.stringify(
    Object.fromEntries(
      FILE_ORDER.flatMap((key) =>
        pattern[key] === undefined ? [] : [[key, pattern[key]]]
      )
    ),
    null,
    2
  )}\n`;
