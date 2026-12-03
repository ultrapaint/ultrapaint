import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Pattern, PatternEntry } from "@ultrapaint/contracts/patterns";
import { describe, expect, it } from "vitest";
import {
  type DrawnExample,
  isPatternItem,
  patternBoards,
  patternItemId,
  patternOfItem,
  patternsOf,
} from "./pattern-boards.ts";
import { systemItemName } from "./system-boards.ts";

const REMOVE: Pattern = {
  decision: [
    { answer: "At once, with Undo in a toast.", if: "It can be undone" },
    { answer: "A dialog asks first." },
  ],
  dont: ["Ask before what Undo takes back."],
  examples: [
    { caption: "The menu", page: "chat/8-header-menu.page.json" },
    { caption: "The dialog", page: "projects/5-close.page.json" },
    {
      caption: "Asking before a delete Undo takes back",
      dont: true,
      page: "patterns/1-ask-first.page.json",
    },
  ],
  name: "Remove something",
  uses: ["Menu", "Toast"],
  when: "The person deletes something.",
};

const ENTRIES: PatternEntry[] = [
  { file: "patterns/broken.pattern.json", problem: "not JSON" },
  { file: "patterns/remove-something.pattern.json", pattern: REMOVE },
];

const texts = (node: DesignNode): string[] => [
  ...(node.type === "text" ? [node.text] : []),
  ...("children" in node && Array.isArray(node.children)
    ? (node.children as DesignNode[]).flatMap(texts)
    : []),
];

describe("a pattern's place in Design system (ADR 0194)", () => {
  it("lists the patterns that read, by name, a search finding one by its words", () => {
    expect(patternsOf(ENTRIES)).toEqual([
      { count: 3, id: "pattern-remove-something", name: "Remove something" },
    ]);
    expect(patternsOf(ENTRIES, "undo")).toHaveLength(1);
    expect(patternsOf(ENTRIES, "toast")).toHaveLength(1);
    expect(patternsOf(ENTRIES, "colour")).toEqual([]);
    expect(isPatternItem(patternItemId("Remove something"))).toBe(true);
    expect(patternOfItem(ENTRIES, "pattern-remove-something")).toBe(REMOVE);
    expect(systemItemName("pattern-remove-something", null, ENTRIES)).toBe(
      "Remove something"
    );
  });

  it("draws the decision as a tree: each question's Yes, a No down to the next, then the otherwise", () => {
    const [sheet] = patternBoards(REMOVE, []).boards;
    expect(texts(sheet?.root as DesignNode)).toEqual([
      "Remove something",
      "The person deletes something.",
      "Decision",
      "It can be undone",
      "Yes →",
      "At once, with Undo in a toast.",
      "No ↓",
      "Otherwise",
      "→",
      "A dialog asks first.",
      "Uses",
      "Menu",
      "Toast",
      "Don’t",
      "✕  Ask before what Undo takes back.",
    ]);
  });

  it("draws each example read at its frame's size and in its page's theme, numbered, a pictured Don't saying so, and says which names no page", () => {
    const root: DesignNode = { children: [], id: "root", type: "page" };
    const examples: DrawnExample[] = [
      {
        defaults: { theme: "dark" },
        height: 900,
        page: "chat/8-header-menu.page.json",
        root,
        theme: "dark",
        width: 380,
      },
      {
        height: 900,
        page: "projects/5-close.page.json",
        root: null,
        width: 1440,
      },
      {
        height: 900,
        page: "patterns/1-ask-first.page.json",
        root,
        width: 1440,
      },
    ];
    const { boards } = patternBoards(REMOVE, examples);
    expect(boards.map((b) => b.title)).toEqual([
      "Pattern",
      "1 · The menu",
      "2 · The dialog",
      "3 · ✕ Don’t: Asking before a delete Undo takes back",
    ]);
    expect(boards[1]).toMatchObject({
      defaults: { theme: "dark" },
      root: { height: 900, id: "root", width: 380 },
      theme: "dark",
    });
    expect(texts(boards[2]?.root as DesignNode)[0]).toBe(
      "projects/5-close.page.json"
    );
    // Not read yet: drawn once it is.
    expect(patternBoards(REMOVE, []).boards).toHaveLength(1);
  });
});
