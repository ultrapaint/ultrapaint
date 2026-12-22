import { readFileSync } from "node:fs";
import path from "node:path";
import { assert, describe, it } from "@effect/vitest";
import { DESIGN_SKILL, skillFrontMatter } from "@ultrapaint/contracts/skills";
import { AskUser } from "../services/mcp/ask-user.ts";
import { EditorTools } from "../services/mcp/route.ts";
import { GetScreenshot } from "../services/mcp/screenshot.ts";
import { MCP_INSTRUCTIONS } from "../services/mcp/server-info.ts";
import { agentWays, SKILL_TOOL_TERMS } from "../services/threads/agent-ways.ts";
import { reviewAnswered, skillTerms } from "../services/threads/skill-terms.ts";
import {
  AGENTS_OWN,
  capabilitiesOf,
  compatibilityOf,
  FILES_RELIED_ON,
} from "./compatibility.ts";
import {
  CORE_FILE,
  designSkillOf,
  FIGMA_REFERENCE,
  naming,
  REFERENCES_MENTION,
} from "./index.ts";
import { checkoutSkill, markdownUnder, readSkillSource } from "./source.ts";

/** The pinned design skill, read once: what the server reads when it starts from its sources. */
const pinned = checkoutSkill();
const source = readSkillSource(pinned);
const skill = designSkillOf(source);
const coreText = skill.core;
const skillFiles = skill.files;

/** A file of the references a text names: `` `references/kinds/dialog.md` ``. */
const MENTION_RE = /`(references\/[^`\s]+)`/g;
/** `references/…` written anywhere, named or not. */
const ANY_MENTION_RE = /references\/[\w./-]+\.md/g;
const CORE_HEADING_RE = /^# Ultrapaint\n/;
const REFERENCE_PATH_RE = /^references\/[\w/-]+\.md$/;
const FIGMA_RE = /`([^`]+\/system\/figma\.md)`/;
const FIGMA_WORD_RE = /figma/i;
/** A release's number: `0.1.0`. */
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
/** A word written the way the editor's tools are named. */
const TOOL_NAME_RE = /\b[a-z]+(?:_[a-z]+)+\b/g;

const TOOLS = new Set([
  ...Object.keys(EditorTools.tools),
  AskUser.name,
  GetScreenshot.name,
]);

/**
 * The editor's words, which the skill leaves to the briefing (`skillTerms`): the page model's
 * fields, an operation, and the old markers.
 */
const EDITOR_TERMS = [
  "textStyle",
  "crossAlign",
  "{op:",
  "[with the editor's tools",
  "| without:",
];

/** A token as the page format writes it, `"$container-3xl"`; never an amount, `"$31,217`. */
const TOKEN_RE = /"\$[a-z][\w.-]*/gi;

/** The editor, named: the skill names nothing of it but its own name, in its title. */
const EDITOR_NAMED_RE =
  /\bUltrapaint\b|\bthe editor\b|\breview loop\b|\btoken presets?\b/gi;

/** The capabilities the core's "Where you work" names, each in bold at the head of its line. */
const capabilities = () => capabilitiesOf(coreText);

describe("the design skill", () => {
  it("as published, never names Figma (ADR 0022)", () => {
    const published = markdownUnder(pinned.skill);
    assert.isNotEmpty(published);
    const mentions = published
      .filter(([, text]) => FIGMA_WORD_RE.test(text))
      .map(([file]) => file);
    assert.deepStrictEqual(mentions, []);
  });

  it("as the editor has it, holds the Figma reference as one of the editor's own", () => {
    assert.isDefined(skillFiles[FIGMA_REFERENCE]);
    assert.isDefined(source.editorReferences["system/figma.md"]);
  });

  it("installs into a repository without the editor's own references", () => {
    const installed = skill.installedFiles.map(([file]) => file);
    assert.include(installed, CORE_FILE);
    assert.notInclude(installed, FIGMA_REFERENCE);
  });

  it("is a core and its references, the core headed as the skill", () => {
    assert.strictEqual(skillFiles[CORE_FILE], coreText);
    assert.match(coreText, CORE_HEADING_RE);
    const others = Object.keys(skillFiles).filter((f) => f !== CORE_FILE);
    assert.isNotEmpty(others);
    for (const file of others) {
      assert.match(file, REFERENCE_PATH_RE);
    }
  });

  it("names none of the editor's tools, fields or markers anywhere", () => {
    const found = Object.entries(skillFiles).flatMap(([file, text]) => [
      ...EDITOR_TERMS.filter((term) => text.includes(term)).map(
        (term) => `${file} says ${term}`
      ),
      ...(text.match(TOKEN_RE) ?? []).map(
        (token) => `${file} writes the token ${token}`
      ),
      ...(text.match(TOOL_NAME_RE) ?? [])
        .filter((word) => TOOLS.has(word))
        .map((tool) => `${file} names ${tool}`),
    ]);
    assert.deepStrictEqual(found, []);
  });

  it("names nothing of the editor but its own name, in its title", () => {
    const found = Object.entries(skillFiles).flatMap(([file, text]) =>
      (text.replace(CORE_HEADING_RE, "").match(EDITOR_NAMED_RE) ?? []).map(
        (word) => `${file} says ${word}`
      )
    );
    assert.deepStrictEqual(found, []);
  });

  it("names what an agent may have once, in its Where you work, and uses it in those words", () => {
    const named = capabilities();
    assert.includeMembers(named, [
      "a question tool",
      "a reviewer that sends you findings",
      "a view at a width",
      "the design system's store",
      "a component's documentation",
    ]);
    const used = [
      coreText.slice(coreText.indexOf("## Designing a screen")),
      ...skill.references.map((file) => skillFiles[file] ?? ""),
    ].join("\n");
    for (const capability of named) {
      assert.include(
        used,
        capability,
        `"${capability}" is named and no step uses it`
      );
    }
  });

  it("names every file of its references in backticks, and each is there", () => {
    const missing = Object.entries(skillFiles).flatMap(([file, text]) => {
      const named = [...text.matchAll(MENTION_RE)].map((m) => m[1] ?? "");
      const written = text.match(ANY_MENTION_RE) ?? [];
      return [
        ...named
          .filter((ref) => skillFiles[ref] === undefined)
          .map((ref) => `${file} names ${ref}, which is not there`),
        ...written
          .filter((ref) => !named.includes(ref))
          .map((ref) => `${file} writes ${ref} outside backticks`),
      ];
    });
    assert.deepStrictEqual(missing, []);
  });

  it("names its references where they are read", () => {
    assert.strictEqual(
      naming("Open `references/kinds/dialog.md` now.", "skill://ultrapaint"),
      "Open `skill://ultrapaint/references/kinds/dialog.md` now."
    );
    for (const [, text] of skill.filesAt("/cache/abc")) {
      assert.notInclude(text, REFERENCES_MENTION);
    }
  });
});

/** The capability the editor's review loop answers (`reviewAnswered`). */
const THE_REVIEWER = "a reviewer that sends you findings";

/**
 * What the editor relies on in the skill it pins (ADR 0022), checked against every release a pin
 * pull request moves to: the capability names (above, and `skillTerms` below), each review
 * category's file, and the front matter.
 */
describe("the pinned skill, by the contract the editor relies on (ADR 0022)", () => {
  it("has every file the editor reads in it: each review category's rules and the review table", () => {
    assert.include(FILES_RELIED_ON, "references/review.md");
    assert.include(FILES_RELIED_ON, "references/words/interface.md");
    assert.deepStrictEqual(compatibilityOf(skill).missing, []);
  });

  it("names no capability the briefing says nothing of", () => {
    assert.deepStrictEqual(compatibilityOf(skill).unsupported, []);
  });

  it("names the reviewer, which the review loop answers in the briefing", () => {
    assert.include(capabilitiesOf(coreText), THE_REVIEWER);
    assert.include(reviewAnswered(agentWays(true)), THE_REVIEWER);
  });

  it("says its name, when to use it, its licence and its release in its front matter", () => {
    const front = skillFrontMatter(
      readFileSync(path.join(pinned.skill, CORE_FILE), "utf8")
    );
    assert.strictEqual(front.name, DESIGN_SKILL);
    assert.isNotEmpty(front.description);
    assert.isNotEmpty(front.license);
    assert.match(front.version ?? "", SEMVER_RE);
    assert.strictEqual(skill.version, front.version);
  });
});

describe("the design skill over MCP (ADR 0003)", () => {
  it("tells an outside agent the skill's tool lines the editor's briefing tells, write_design_system among them (ADR 0022)", () => {
    const terms = skillTerms(agentWays(true), "designs", "/cache/abc");
    for (const line of SKILL_TOOL_TERMS) {
      assert.include(MCP_INSTRUCTIONS, line);
      assert.include(terms, line);
    }
    assert.include(
      MCP_INSTRUCTIONS,
      "Save what changed with write_design_system: DESIGN.md, edits to a few tokens, or the whole."
    );
  });

  /** Claude Code's limits for a skill from an MCP server: it drops one that passes either. */
  const FILE_LIMIT = 100 * 1024;
  const SKILL_LIMIT = 400 * 1024;

  it("stays within what Claude Code loads, each file and the whole skill", () => {
    const sizes = Object.entries(skill.servedFiles).map(
      ([file, text]) =>
        [file, new TextEncoder().encode(text).byteLength] as const
    );
    for (const [file, size] of sizes) {
      assert.isBelow(size, FILE_LIMIT, file);
    }
    assert.isBelow(
      sizes.reduce((sum, [, size]) => sum + size, 0),
      SKILL_LIMIT
    );
  });
});

describe("the design skill's terms in the editor", () => {
  it("map the skill's words onto the page model and the tools", () => {
    const terms = skillTerms(agentWays(true), "designs", "/cache/abc");
    assert.include(terms, "textStyle");
    assert.include(terms, '"$name"');
    // A container width is a length field's: width takes pixels, "fill" or "hug" only (UP-242).
    assert.include(terms, 'maxWidth: "$container-3xl"');
    // A transition the page plays is drawn as the moving node's animation (ADR 0012).
    assert.include(terms, "the moving node's animation");
    // One a press or the page leaving plays is a track's on, not a note (ADR 0012).
    assert.include(terms, 'its on "leave" or {"press":');
    assert.notInclude(terms, "a menu opening) is a text node");
    for (const tool of ["read_design_system", "get_component", "ask_user"]) {
      assert.include(terms, tool);
    }
    // Typed by hand: the linter otherwise takes the match for non-null.
    const figma: RegExpExecArray | null = FIGMA_RE.exec(terms);
    assert.strictEqual(figma?.[1], `/cache/abc/${FIGMA_REFERENCE}`);
  });

  it("tell a capability the editor does not give as one it cannot use, and the agent's own as known", () => {
    const named = (names: readonly string[]) =>
      `# A skill\n\n## Where you work\n\n${names.map((n) => `- **${n}**, a thing;`).join("\n")}\n\n## Next\n\n- **not one**\n`;
    const core = named(["a question tool", ...AGENTS_OWN, "a sketchpad"]);
    assert.deepStrictEqual(capabilitiesOf(core), [
      "a question tool",
      ...AGENTS_OWN,
      "a sketchpad",
    ]);
    assert.deepStrictEqual(
      compatibilityOf({ core, files: skillFiles }).unsupported,
      ["a sketchpad"]
    );
    assert.deepStrictEqual(
      compatibilityOf({ core, files: { [CORE_FILE]: core } }).missing,
      FILES_RELIED_ON.filter((file) => file !== CORE_FILE)
    );
  });

  it("without the tools, still say where the design system's store and each component's documentation are", () => {
    const terms = skillTerms(agentWays(false), "designs", "/cache/abc");
    assert.include(terms.toLowerCase(), "the design system's store");
    assert.include(terms.toLowerCase(), "a component's documentation");
  });

  it("without the tools, name none and say where the tokens' values are", () => {
    const terms = skillTerms(agentWays(false), "designs", "/cache/abc");
    assert.include(terms, "textStyle");
    assert.include(terms, "designs/design.tokens.json");
    assert.deepStrictEqual(
      (terms.match(TOOL_NAME_RE) ?? []).filter((word) => TOOLS.has(word)),
      []
    );
  });
});
