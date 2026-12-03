import { describe, expect, it } from "vitest";
import {
  decisionLines,
  type Pattern,
  patternFileOf,
  patternFileText,
  patternText,
  readPatternText,
} from "./patterns.ts";

const remove: Pattern = {
  decision: [
    {
      answer: "It goes at once, with Undo in a toast.",
      if: "It can be undone",
    },
    { answer: "A dialog asks first." },
  ],
  examples: [{ caption: "The menu", page: "chat/8-header-menu.page.json" }],
  name: "Remove something",
  uses: ["Toast", "Dialog"],
  when: "The person deletes something.",
};

describe("patterns", () => {
  it("keeps a pattern in the file its name gives", () => {
    expect(patternFileOf("Remove something")).toBe(
      "patterns/remove-something.pattern.json"
    );
    expect(patternFileOf("A row's actions")).toBe(
      "patterns/a-row-s-actions.pattern.json"
    );
  });

  it("says a decision as cases, the last without a condition its otherwise", () => {
    expect(decisionLines(remove)).toEqual([
      "If It can be undone: It goes at once, with Undo in a toast.",
      "Otherwise: A dialog asks first.",
    ]);
    expect(
      decisionLines({ ...remove, decision: [{ answer: "Undo in a toast." }] })
    ).toEqual(["Always: Undo in a toast."]);
  });

  it("tells a pattern as text, its situation first", () => {
    expect(patternText(remove).split("\n")).toEqual([
      "Remove something: The person deletes something.",
      "- If It can be undone: It goes at once, with Undo in a toast.",
      "- Otherwise: A dialog asks first.",
      "- Uses: Toast, Dialog",
      "- Example: chat/8-header-menu.page.json (The menu)",
    ]);
  });

  it("reads back the file it writes, its keys in a reader's order", () => {
    const text = patternFileText(remove);
    expect(Object.keys(JSON.parse(text))).toEqual([
      "name",
      "when",
      "decision",
      "uses",
      "examples",
    ]);
    expect(
      readPatternText(text, "patterns/remove-something.pattern.json")
    ).toEqual({ pattern: remove });
  });

  it("says why a file is not a pattern", () => {
    expect(readPatternText("{")).toHaveProperty("problem");
    expect(
      readPatternText(JSON.stringify({ ...remove, decision: [] }))
    ).toHaveProperty("problem");
    expect(
      readPatternText(patternFileText(remove), "patterns/delete.pattern.json")
    ).toEqual({
      problem:
        "the file of “Remove something” is patterns/remove-something.pattern.json",
    });
  });
});
