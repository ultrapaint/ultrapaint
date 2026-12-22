import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const SRC = new URL("..", import.meta.url).pathname;

const SOURCE = /\.tsx?$/;
const TEST = /\.test\.tsx?$/;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sources(path);
    }
    return SOURCE.test(entry.name) && !TEST.test(entry.name) ? [path] : [];
  });

/** Where the editor's source, its tests aside, has a line that matches: `file:line`. */
export const linesMatching = (
  pattern: RegExp,
  skipped: readonly string[] = []
) =>
  sources(SRC)
    .map((file) => relative(SRC, file))
    .filter((file) => !skipped.some((dir) => file.startsWith(dir)))
    .flatMap((file) =>
      readFileSync(join(SRC, file), "utf8")
        .split("\n")
        .flatMap((line, i) => (pattern.test(line) ? [`${file}:${i + 1}`] : []))
    );
