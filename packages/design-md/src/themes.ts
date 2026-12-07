/**
 * DESIGN.md's themes line (ADR 0011): the line of its Colors section that says which themes the
 * product ships, so agents design every screen for each and know when a view in another theme is
 * expected. The themes a design system can draw stay its own (`design-system.json`); which of them
 * the product ships, and for which screens, is the product's choice (ADR 0014). So the line is a
 * first draft: added once, the first time DESIGN.md is written with a design system of two themes
 * or more and has no themes line, and the authors' from then on, never written over — a product
 * that keeps a dark theme in its system but ships light only says so there, and it stays. This is
 * the one line of the body the package writes; the rest is the authors' (`write.ts`).
 */
import { parse } from "./parse.ts";
import { withSection } from "./write.ts";

/** A themes line, whatever it says: the authors' once it is there. */
const LINE_RE = /^Themes: ([^.\n]+)\./m;
const LIST_RE = /, | and /;
const ONLY_RE = / only$/;

/** A list in words, the last after "and": `light and dark`, `light, dark and dim`. */
export const inWords = (items: readonly string[]): string =>
  items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** The themes line the editor drafts for the themes a design system has, the default first. */
export const themesLine = (themes: readonly string[]): string =>
  `Themes: ${inWords(themes)}. Every screen is designed for each.`;

const colorsOf = (text: string) =>
  parse(text).sections.find((s) => s.section === "Colors");

/**
 * The themes the file's themes line says the product ships (`light and dark`, `light only`); none
 * without one.
 */
export const shippedThemes = (text: string): readonly string[] => {
  const line: RegExpExecArray | null = LINE_RE.exec(colorsOf(text)?.text ?? "");
  const said = line?.[1];
  return said ? said.replace(ONLY_RE, "").split(LIST_RE) : [];
};

/**
 * The file with a themes line drafted first in its Colors section (the section added where the
 * format orders it when there is none), for a design system of two themes or more; the file as it
 * is when it already has one, whatever it says, or with fewer themes.
 */
export const withThemes = (text: string, themes: readonly string[]): string => {
  if (themes.length < 2) {
    return text;
  }
  const colors = colorsOf(text);
  if (!colors) {
    return withSection(text, "Colors", themesLine(themes));
  }
  if (LINE_RE.test(colors.text)) {
    return text;
  }
  const prose = colors.text.trim();
  return withSection(
    text,
    colors.heading,
    prose === "" ? themesLine(themes) : `${themesLine(themes)}\n\n${prose}`
  );
};
