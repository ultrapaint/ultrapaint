/**
 * A release's notes (ADR 0006): its highlights, from the version's section of `CHANGELOG.md`,
 * then how many more changes it holds and a link to them all, then the install mark, after which
 * the release workflow writes how to install it. The desktop app shows what comes before the mark.
 *
 * A section holds one to five highlights, each `- **Name.** One sentence.`, under `## v<version>`.
 * The agent that raises the version drafts it in the release pull request from `draft`: the
 * `feat:` and `fix:` commits since the previous release that change the app (a file under `apps/`
 * or `packages/` other than a test), each commit's behaviour up to its first colon.
 *
 *   node scripts/release-notes.ts draft <previous tag> [<to>]   what the section is drafted from
 *   node scripts/release-notes.ts check <version>               refuses a missing or malformed section
 *   node scripts/release-notes.ts notes <previous tag or ""> <tag>
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { INSTALL_MARK } from "../packages/contracts/src/release-notes.ts";

export interface Commit {
  readonly files: readonly string[];
  readonly subject: string;
}

const TYPE_RE = /^(feat|fix)(\([^)]*\))?!?: (.+)$/;
const ADR_RE = /\s*\(ADRs?\s[^)]*\)/g;
const APP_FILE_RE = /^(apps|packages)\//;
const TEST_FILE_RE = /\.test\.tsx?$/;
const END_RE = /[.:]$/;
const MOST_HIGHLIGHTS = 5;
const HIGHLIGHT_RE = /^- \*\*(.*?)\*\*(.*)$/;
/** A sentence ends at its last character, and nowhere before it with another sentence after. */
const SENTENCE_RE = /^[^\s].*\.$/;
const HEADING_RE = /^#{1,2} /;
/** A sentence's end, then another's start, past any Markdown or quote that opens it. */
const SECOND_SENTENCE_RE = /[.!?]["”’)*_`]*\s+[*_`["“‘(]*[A-Z0-9]/;
/** Abbreviations whose full stop ends no sentence: "e.g. Auto layout" is one. */
const ABBREVIATION_RE = /\b(e\.g|i\.e|etc|vs)\./g;
const FIX_IT = "add or fix it in the release pull request";

/** Whether a commit changes what the app does: a file of it that is not a test. */
const changesTheApp = (commit: Commit) =>
  commit.files.some(
    (file) => APP_FILE_RE.test(file) && !TEST_FILE_RE.test(file)
  );

/** A `feat:` or `fix:` commit that changes the app: what "Plus N more" counts. */
const isAppChange = (commit: Commit) =>
  TYPE_RE.test(commit.subject) && changesTheApp(commit);

/** A commit's line in the draft: its behaviour up to its first colon, as a sentence. */
export const lineOf = (subject: string) => {
  const match: RegExpExecArray | null = TYPE_RE.exec(subject);
  const said = match?.[3]?.replace(ADR_RE, "");
  if (!said) {
    return;
  }
  const behaviour = (said.split(": ")[0] ?? said).trim().replace(END_RE, "");
  return `${behaviour.charAt(0).toUpperCase()}${behaviour.slice(1)}.`;
};

/** What the highlights are drafted from: the commits that change the app, features then fixes. */
export const draftOf = (commits: readonly Commit[]) => {
  const section = (type: "feat" | "fix") =>
    commits
      .filter((c) => c.subject.startsWith(type) && changesTheApp(c))
      .map((c) => lineOf(c.subject))
      .filter((line): line is string => line !== undefined)
      .map((line) => `- ${line}`);
  const parts = [
    ["## What’s new", section("feat")],
    ["## Fixes", section("fix")],
  ] as const;
  const draft = parts
    .filter(([, lines]) => lines.length > 0)
    .map(([title, lines]) => `${title}\n\n${lines.join("\n")}`)
    .join("\n\n");
  return draft ? `${draft}\n` : "";
};

/** What is wrong with one line of a section, if anything. */
const problemOf = (line: string, version: string) => {
  const match: RegExpExecArray | null = HIGHLIGHT_RE.exec(line);
  const where = `"${line}" in v${version}'s section`;
  if (line.includes(INSTALL_MARK)) {
    return `${where}: a highlight never holds ${INSTALL_MARK}, where the update card cuts the notes`;
  }
  if (!match) {
    return `"${line}" is not a highlight: each is a list item of a bold name and one sentence, "- **Name.** One sentence."`;
  }
  const [, name = "", rest = ""] = match;
  if (!(name.endsWith(".") && name.length > 1)) {
    return `${where}: a highlight's bold name ends in a full stop, "**Name.**"`;
  }
  const sentence = rest.trim();
  if (
    !(
      rest.startsWith(" ") &&
      SENTENCE_RE.test(sentence) &&
      !SECOND_SENTENCE_RE.test(sentence.replace(ABBREVIATION_RE, "$1"))
    )
  ) {
    return `${where}: a highlight has one sentence after its name, ending in a full stop`;
  }
};

/**
 * The highlights of `version` in a changelog, and what is wrong with its section: missing, empty,
 * longer than five highlights, or holding a line that is not one. Only that section is read.
 */
export const highlightsOf = (changelog: string, version: string) => {
  const lines = changelog.split("\n").map((line) => line.trimEnd());
  const start = lines.indexOf(`## v${version}`);
  if (start === -1) {
    return {
      highlights: [],
      problems: [
        `CHANGELOG.md has no section for v${version}: ${FIX_IT}, under "## v${version}"`,
      ],
    };
  }
  const end = lines.findIndex((line, i) => i > start && HEADING_RE.test(line));
  const body = lines
    .slice(start + 1, end === -1 ? undefined : end)
    .filter((line) => line !== "");
  const problems = body
    .map((line) => problemOf(line, version))
    .filter((problem): problem is string => problem !== undefined);
  if (body.length === 0) {
    problems.push(`v${version}'s section has no highlights: ${FIX_IT}`);
  } else if (body.length > MOST_HIGHLIGHTS) {
    problems.push(
      `v${version}'s section has ${body.length} highlights, and holds one to five: ${FIX_IT}`
    );
  }
  return {
    highlights: problems.length === 0 ? body : [],
    problems,
  };
};

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * The notes: the highlights; "Plus N more fixes and improvements.", the changes to the app they
 * leave unnamed, when there are any; every commit of the release, linked to GitHub; the mark.
 */
export const releaseNotes = ({
  commits,
  highlights,
  previous,
  repository,
  tag,
}: {
  readonly commits: readonly Commit[];
  readonly highlights: readonly string[];
  /** The previous release's tag, empty for the first release. */
  readonly previous: string;
  /** `owner/name` on GitHub. */
  readonly repository: string;
  readonly tag: string;
}) => {
  const more = commits.filter(isAppChange).length - highlights.length;
  const changes = count(commits.length, "change", "changes");
  const all = previous
    ? `[${changes} since ${previous}](https://github.com/${repository}/compare/${previous}...${tag})`
    : `[${changes}](https://github.com/${repository}/commits/${tag})`;
  return [
    highlights.join("\n"),
    ...(more > 0
      ? [
          `Plus ${count(more, "more fix or improvement", "more fixes and improvements")}.`,
        ]
      : []),
    all,
    INSTALL_MARK,
  ]
    .join("\n\n")
    .concat("\n");
};

/** The commits after `from` up to `to`, each with the files it changed. */
const commitsBetween = (from: string, to: string): Commit[] =>
  execFileSync(
    "git",
    [
      "log",
      "--no-merges",
      "--format=%x00%s",
      "--name-only",
      from ? `${from}..${to}` : to,
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  )
    .split("\0")
    .filter((entry) => entry.trim() !== "")
    .map((entry) => {
      const [subject = "", ...files] = entry.split("\n");
      return { files: files.filter((f) => f !== ""), subject };
    });

const CHANGELOG = new URL("../CHANGELOG.md", import.meta.url);

/** The changelog's highlights of `version`, or its problems on stderr and a failed exit. */
const highlightsOrExit = (version: string) => {
  const changelog = existsSync(CHANGELOG)
    ? readFileSync(CHANGELOG, "utf8")
    : "";
  const { highlights, problems } = highlightsOf(changelog, version);
  if (problems.length > 0) {
    process.stderr.write(`${problems.join("\n")}\n`);
    process.exit(1);
  }
  return highlights;
};

if (import.meta.main) {
  const [command, first = "", second = ""] = process.argv.slice(2);
  if (command === "draft") {
    process.stdout.write(draftOf(commitsBetween(first, second || "HEAD")));
  } else if (command === "check") {
    highlightsOrExit(first);
  } else if (command === "notes" && second) {
    process.stdout.write(
      releaseNotes({
        commits: commitsBetween(first, second),
        highlights: highlightsOrExit(
          second.startsWith("v") ? second.slice(1) : second
        ),
        previous: first,
        repository: process.env.GITHUB_REPOSITORY ?? "ultrapaint/ultrapaint",
        tag: second,
      })
    );
  } else {
    process.stderr.write(
      'usage: release-notes.ts draft <previous tag> [<to>] | check <version> | notes <previous tag or ""> <tag>\n'
    );
    process.exit(2);
  }
}
