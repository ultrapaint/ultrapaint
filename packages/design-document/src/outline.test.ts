import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { outlineText } from "./outline.ts";

const text = (id: string, words: string): DesignNode => ({
  id,
  role: "paragraph",
  text: words,
  type: "text",
});

const tree: DesignNode = {
  children: [
    {
      children: [
        text("t_1", "One\nline"),
        {
          component: "Button",
          from: "@ultrapaint/system",
          id: "b_1",
          name: "Save button",
          text: "Save",
          type: "instance",
        },
      ],
      hidden: true,
      id: "r_1",
      type: "row",
    },
    text("t_2", "x".repeat(200)),
  ],
  id: "root",
  type: "page",
};

describe("outlineText", () => {
  it("gives each node a line: its id, what it is, its name and the start of its words", () => {
    expect(outlineText(tree, 10_000)).toStrictEqual({
      text: [
        "root page",
        " r_1 row (hidden)",
        '  t_1 text "One line"',
        '  b_1 Button [Save button] "Save"',
        ` t_2 text "${"x".repeat(59)}…"`,
      ].join("\n"),
    });
  });

  it("gives the levels that fit, counting what is inside a node at the last, and says so", () => {
    const { cut, text: shown } = outlineText(tree, 130);
    expect(shown.split("\n")).toHaveLength(3);
    expect(shown).toContain("r_1 row (hidden) (+2 inside)");
    expect(cut).toContain("1 level down");
  });

  it("quotes an id that would not read as one word", () => {
    const { text: shown } = outlineText(
      { children: [text("a b\nc", "Words")], id: "root", type: "page" },
      1000
    );
    expect(shown).toBe('root page\n "a b\\nc" text "Words"');
  });

  it("never drops a node without saying so, where the first level alone is too long", () => {
    const wide: DesignNode = {
      children: Array.from({ length: 100 }, (_, i) => text(`n_${i}`, "word")),
      id: "root",
      type: "page",
    };
    const { cut, text: shown } = outlineText(wide, 500);
    expect(shown.length).toBeLessThanOrEqual(500);
    expect(cut).toContain(`the first ${shown.split("\n").length} lines of 101`);
  });
});
