/** A release's notes (ADR 0006), as the release workflow checks and writes them. Run with Node's own runner. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { INSTALL_MARK } from "../packages/contracts/src/release-notes.ts";
import {
  type Commit,
  draftOf,
  highlightsOf,
  lineOf,
  releaseNotes,
} from "./release-notes.ts";

const CHANGELOG = `# Changelog

## v1.2.0

- **Pictures on the start screen.** Paste, drop or pick pictures and files for the first prompt.
- **Variations of anything.** Ask for three takes on a card, a section or a page.

## v1.1.0

The release before the highlights: its notes stay as they were published.
`;

const app = (subject: string): Commit => ({
  files: ["apps/web/src/welcome.tsx"],
  subject,
});
const elsewhere = (subject: string): Commit => ({
  files: ["docs/x.md"],
  subject,
});

const SPECIAL_RE = /[.*+?^${}()|[\]\\]/g;

/** A pattern that finds `part` as it is written. */
const literally = (part: string) =>
  new RegExp(part.replace(SPECIAL_RE, "\\$&"));

/** The problems `highlightsOf` finds in a section of v1.2.0 holding `body`. */
const problemsWith = (body: string) =>
  highlightsOf(`# Changelog\n\n## v1.2.0\n\n${body}\n`, "1.2.0").problems;

test("a commit's line is its behaviour up to its first colon, its ADRs left out", () => {
  assert.equal(
    lineOf(
      "feat: the start screen's prompt takes pictures and text files (ADR 0007, ADR 0019): the desktop app keeps it"
    ),
    "The start screen's prompt takes pictures and text files."
  );
  assert.equal(
    lineOf("fix(web): a menu stays where the ⋮ was (ADR 0011)"),
    "A menu stays where the ⋮ was."
  );
  assert.equal(
    lineOf("docs: the glossary names the canvas's parts"),
    undefined
  );
});

test("the draft lists what changes the app, features then fixes", () => {
  const draft = draftOf([
    app("feat: pictures on the start screen"),
    {
      files: ["scripts/bench-canvas.ts"],
      subject: "feat: pnpm bench:canvas reports the slowest frame",
    },
    { files: ["apps/web/src/x.test.tsx"], subject: "fix: a test waits" },
    {
      files: ["apps/desktop/src/main.ts"],
      subject: "fix: the menu stays put (ADR 0011)",
    },
  ]);
  assert.equal(
    draft,
    "## What’s new\n\n- Pictures on the start screen.\n\n## Fixes\n\n- The menu stays put.\n"
  );
  assert.equal(draftOf([elsewhere("feat: docs")]), "");
});

test("a version's highlights are its section's, whatever an earlier section holds", () => {
  assert.deepEqual(highlightsOf(CHANGELOG, "1.2.0"), {
    highlights: [
      "- **Pictures on the start screen.** Paste, drop or pick pictures and files for the first prompt.",
      "- **Variations of anything.** Ask for three takes on a card, a section or a page.",
    ],
    problems: [],
  });
});

test("a version with no section is refused, saying where to add it", () => {
  const [missing = ""] = highlightsOf(CHANGELOG, "1.3.0").problems;
  assert.match(missing, literally("no section for v1.3.0"));
  assert.match(missing, literally("release pull request"));
  assert.match(
    highlightsOf("", "1.3.0").problems.join("\n"),
    literally("no section")
  );
});

test("a version whose section is empty is refused", () => {
  assert.match(problemsWith("").join("\n"), literally("no highlights"));
});

test("a section of more than five highlights is refused", () => {
  const six = Array.from(
    { length: 6 },
    (_, i) => `- **Change ${i}.** It does a thing.`
  ).join("\n");
  assert.match(
    problemsWith(six).join("\n"),
    literally("6 highlights, and holds one to five")
  );
});

test("a highlight without a bold name, or without one sentence, is refused, naming it", () => {
  assert.match(
    problemsWith("- Pictures on the start screen.").join("\n"),
    literally(
      '"- Pictures on the start screen." is not a highlight: each is a list item of a bold name'
    )
  );
  assert.match(
    problemsWith("- **Pictures** Paste pictures.").join("\n"),
    literally("bold name ends in a full stop")
  );
  for (const line of [
    "- **Pictures.**",
    "- **Pictures.** Paste pictures",
    "- **Pictures.** Paste pictures. Drop them too.",
    "- **Retry.** Try again. 3 retries are available.",
    "- **Pictures.** Paste pictures. **Drop files** too.",
    "- **Pictures.** Paste _pictures._ [Drop them](https://example.com) too.",
  ]) {
    assert.match(
      problemsWith(line).join("\n"),
      literally("one sentence after its name")
    );
  }
  assert.match(
    problemsWith(
      "- **Pictures.** Paste pictures.\n\nAnd a paragraph of its own."
    ).join("\n"),
    literally('"And a paragraph of its own." is not a highlight')
  );
});

test("a highlight holding the install mark is refused", () => {
  assert.match(
    problemsWith(`- **Marks.** Show ${INSTALL_MARK} in the preview.`).join(
      "\n"
    ),
    literally(`a highlight never holds ${INSTALL_MARK}`)
  );
});

test("a highlight's sentence may hold a full stop that ends no sentence", () => {
  assert.deepEqual(
    problemsWith("- **Pictures.** Paste pictures, e.g. a v1.0 logo."),
    []
  );
  assert.deepEqual(
    problemsWith("- **Figma.** Import frames, e.g. Auto layout ones."),
    []
  );
});

test("the notes are the highlights, then how many more changes there are, then the install mark", () => {
  const { highlights } = highlightsOf(CHANGELOG, "1.2.0");
  const notes = releaseNotes({
    commits: [
      app("feat: pictures on the start screen"),
      app("feat: variations of anything"),
      app("fix: a menu stays put"),
      app("fix: the tab strip keeps its tabs"),
      app("chore: a dependency"),
      elsewhere("feat: docs"),
    ],
    highlights,
    previous: "v1.1.0",
    repository: "ultrapaint/ultrapaint",
    tag: "v1.2.0",
  });
  assert.equal(
    notes,
    `${highlights.join("\n")}

Plus 2 more fixes and improvements.

[6 changes since v1.1.0](https://github.com/ultrapaint/ultrapaint/compare/v1.1.0...v1.2.0)

${INSTALL_MARK}
`
  );
});

test("“Plus N more” counts one, and is left out once the highlights name every change", () => {
  const lines = (commits: Commit[]) =>
    releaseNotes({
      commits,
      highlights: ["- **Pictures.** Paste them."],
      previous: "v1.1.0",
      repository: "ultrapaint/ultrapaint",
      tag: "v1.2.0",
    }).split("\n");
  assert.ok(
    lines([app("feat: pictures"), app("fix: a menu")]).includes(
      "Plus 1 more fix or improvement."
    )
  );
  const all = lines([app("feat: pictures")]);
  assert.ok(!all.some((line) => line.startsWith("Plus")));
  assert.ok(
    all.includes(
      "[1 change since v1.1.0](https://github.com/ultrapaint/ultrapaint/compare/v1.1.0...v1.2.0)"
    )
  );
  const none = lines([elsewhere("feat: docs")]);
  assert.ok(!none.some((line) => line.startsWith("Plus")));
});

test("the first release links its commits", () => {
  const notes = releaseNotes({
    commits: [app("feat: pictures"), app("fix: a menu")],
    highlights: ["- **Pictures.** Paste them."],
    previous: "",
    repository: "ultrapaint/ultrapaint",
    tag: "v1.0.0",
  });
  assert.ok(
    notes
      .split("\n")
      .includes(
        "[2 changes](https://github.com/ultrapaint/ultrapaint/commits/v1.0.0)"
      )
  );
});
