/**
 * The repository's tests wait for signals, not time (docs/TESTING.md rules 2 and 6): a test
 * file that sleeps, runs on the live clock or retries says why, in a `// real clock:` comment
 * (the real clock is the behaviour under test: a real watcher, a process, a socket) or a
 * `// fake clock:` one (a timer `vi.useFakeTimers` fakes), on the line itself or in the comment
 * just above it. A server test that builds a world has the cap of a slow test (rule 7). And no
 * package depends on a library ui-sdk took the place of (ADR 0023). Run by the root's `pnpm test`,
 * with Node's own test runner.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");
/** What waits on time, or hides why a test failed. */
const TIMED_RE =
  /setTimeout\(|Effect\.sleep\(|it\.live\(|\.retry\(|\bretry:\s*\d/;
const REASON_RE = /\/\/ (real|fake) clock:/;
const COMMENT_RE = /^\s*\/\//;
const SELF = path.relative(ROOT, import.meta.filename);

/** An import of what builds a server's world in a test's body. */
const WORLD_RE = /from "[./]+\/testing\/(harness|project|threads)\.ts"/;
/** The runner's own `it`, and the name a file gives it. */
const RUNNER_IT_RE =
  /import \{[^}]*\bit\b(?: as (\w+))?[^}]*\} from "@effect\/vitest"/;

/** The libraries ui-sdk took the place of (ADR 0023): Biome refuses their import, this file their install. */
const REPLACED_RE = /^(@base-ui\/|@floating-ui\/|sonner$)/;
/** Each list of refused imports `biome.json` holds: an override's stands in place of the one above it. */
const REFUSED_IMPORTS_RE =
  /"noRestrictedImports": \{[^\]]*?"group": (\[[^\]]*\])/g;

/**
 * The files git has that match `patterns`: tracked, or new and not ignored. A checkout inside this
 * one (a worktree, a clone kept for reference) is not the repository's, and git does not list into it.
 */
const filesOf = (root: string, ...patterns: string[]): string[] =>
  execFileSync(
    "git",
    [
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      ...patterns,
    ],
    { cwd: root, encoding: "utf8" }
  )
    .split("\0")
    .filter((file) => file !== "" && existsSync(path.join(root, file)))
    .map((file) => path.join(root, file));

/** Whether the line, or the comment just above it, says why it waits on time. */
const explained = (lines: readonly string[], at: number) => {
  if (REASON_RE.test(lines[at] ?? "")) {
    return true;
  }
  for (let i = at - 1; i >= 0 && COMMENT_RE.test(lines[i] ?? ""); i -= 1) {
    if (REASON_RE.test(lines[i] ?? "")) {
      return true;
    }
  }
  return false;
};

/** Every line of the repository's tests that waits on time without saying why, as `file:line`. */
const unexplainedWaits = (root: string): string[] =>
  filesOf(root, "*.test.ts", "*.test.tsx").flatMap((file) => {
    const rel = path.relative(root, file);
    if (rel === SELF) {
      return [];
    }
    const lines = readFileSync(file, "utf8").split("\n");
    return lines.flatMap((line, i) =>
      TIMED_RE.test(line) && !explained(lines, i)
        ? [`${rel}:${i + 1}: ${line.trim()}`]
        : []
    );
  });

/**
 * Whether a server test file builds worlds and writes its Effect tests with the runner's `it`,
 * whose cap is 5 s, not with `slowIt`, whose cap is a slow test's (docs/TESTING.md rule 7).
 */
const worldsUncapped = (source: string): boolean => {
  const runner = source.match(RUNNER_IT_RE);
  if (runner === null || !WORLD_RE.test(source)) {
    return false;
  }
  const [, name = "it"] = runner;
  return new RegExp(`\\b${name}\\.(effect|live)\\b`).test(source);
};

/** The replaced libraries a `package.json` asks for, in any of its lists. */
const replacedIn = (manifest: Record<string, unknown>): string[] =>
  Object.entries(manifest)
    .filter(([list]) => list.endsWith("ependencies"))
    .flatMap(([, names]) => Object.keys(names as object))
    .filter((name) => REPLACED_RE.test(name));

test("no package depends on a library ui-sdk took the place of", () => {
  const manifests = filesOf(ROOT, "package.json", "*/package.json");
  assert.ok(manifests.length > 1);
  assert.deepEqual(
    manifests.flatMap((file) =>
      replacedIn(JSON.parse(readFileSync(file, "utf8"))).map(
        (name) => `${path.relative(ROOT, file)}: ${name}`
      )
    ),
    []
  );
});

test("Biome refuses them in each of its lists of refused imports", () => {
  const config = readFileSync(path.join(ROOT, "biome.json"), "utf8");
  const refused = [...config.matchAll(REFUSED_IMPORTS_RE)].map(([, group]) =>
    JSON.parse(group ?? "[]")
  );
  assert.equal(
    refused.length,
    config.split('"noRestrictedImports"').length - 1
  );
  for (const group of refused) {
    assert.deepEqual(group, ["@base-ui/**", "@floating-ui/**", "sonner"]);
  }
});

test("the guard finds a replaced library in any list of dependencies", () => {
  assert.deepEqual(
    replacedIn({
      dependencies: { "@base-ui/react": "1", react: "19" },
      devDependencies: { "@floating-ui/dom": "1", "sonner-like": "1" },
      name: "sonner",
      peerDependencies: { sonner: "2" },
    }),
    ["@base-ui/react", "@floating-ui/dom", "sonner"]
  );
});

test("no test waits on time without saying why the real clock is what it tests", () => {
  assert.deepEqual(unexplainedWaits(ROOT), []);
});

test("the guard finds a wait with no reason, and passes one that gives it", () => {
  const lines = [
    "await new Promise((r) => setTimeout(r, 10));",
    "// real clock: a real watcher",
    "yield* Effect.sleep(10);",
    "// fake clock: a frame is a timer vi.useFakeTimers fakes",
    "// and the test moves it",
    "setTimeout(cb, 16);",
    'it.live("x", () => body);',
  ];
  assert.deepEqual(
    lines.flatMap((line, i) =>
      TIMED_RE.test(line) && !explained(lines, i) ? [i + 1] : []
    ),
    [1, 7]
  );
});

test("a server test that builds a world takes its `it` from slow-it.ts", () => {
  const files = filesOf(ROOT, "apps/server/src/*.test.ts");
  assert.ok(files.some((file) => WORLD_RE.test(readFileSync(file, "utf8"))));
  assert.deepEqual(
    files
      .filter((file) => worldsUncapped(readFileSync(file, "utf8")))
      .map((file) => path.relative(ROOT, file)),
    []
  );
});

test("the guard finds a world under the runner's own cap, whatever its `it` is called", () => {
  const world = 'import { withProject } from "./testing/project.ts";';
  const slow = 'import { slowIt as it } from "./testing/slow-it.ts";';
  const effect = 'it.effect("x", () => body);';
  assert.deepEqual(
    [
      ['import { assert, it } from "@effect/vitest";', world, effect],
      [
        'import { it as check } from "@effect/vitest";',
        'import { ThreadTest } from "../../testing/threads.ts";',
        'check.live("x", () => body);',
      ],
      ['import { assert } from "@effect/vitest";', world, slow, effect],
      ['import { it as plain } from "@effect/vitest";', world, slow, effect],
      ['import { assert, it } from "@effect/vitest";', effect],
    ].map((lines) => worldsUncapped(lines.join("\n"))),
    [true, true, false, false, false]
  );
});
