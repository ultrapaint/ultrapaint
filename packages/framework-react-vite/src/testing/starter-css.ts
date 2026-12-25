/**
 * The stylesheet a new application is drawn with, as Tailwind makes it from the starter's sources
 * (`scaffold.ts`). For the tests and for `pnpm measure:components`.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { compile } from "tailwindcss";
import { scaffold } from "../scaffold.ts";

const { resolve } = createRequire(import.meta.url);
/** The starter's sources, by their place in the application. */
export const STARTER_FILES = scaffold({
  dir: ".",
  name: "starter",
  tokens: {},
}).files;

/** What may be a class among a source's words: Tailwind leaves out the ones that are none. */
const WORD_RE = /[^\s"'`]+/g;

const loadStylesheet = (id: string, base: string) => {
  const file = resolve(id === "tailwindcss" ? "tailwindcss/index.css" : id, {
    paths: [base],
  });
  return Promise.resolve({
    base: path.dirname(file),
    content: readFileSync(file, "utf8"),
    path: file,
  });
};

export const starterCss = async (): Promise<string> => {
  const { build } = await compile(String(STARTER_FILES["src/index.css"]), {
    base: import.meta.dirname,
    loadStylesheet,
  });
  const words = Object.entries(STARTER_FILES).flatMap(([file, text]) =>
    file.endsWith(".tsx") ? (text.match(WORD_RE) ?? []) : []
  );
  return build([...new Set(words)]);
};
