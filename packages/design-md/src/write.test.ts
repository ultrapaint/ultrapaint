import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { emptyGroups, type TokenGroups } from "./format.ts";
import { parse } from "./parse.ts";
import { groupsOf } from "./tokens.ts";
import {
  create,
  renameRefs,
  type WriteResult,
  withKeysOf,
  withMirror,
  withSection,
} from "./write.ts";

const upstream = (name: string) =>
  readFileSync(
    new URL(`../fixtures/upstream/${name}.md`, import.meta.url),
    "utf8"
  );

const UPSTREAM = ["atmospheric-glass", "paws-and-paths", "totality-festival"];

const textOf = (result: WriteResult): string => {
  if ("problem" in result) {
    throw new Error(result.problem);
  }
  return result.text;
};

/** The lines of `after` that are not in `before`, and the other way round. */
const changedLines = (before: string, after: string) => {
  const a = before.split("\n");
  const b = after.split("\n");
  return {
    added: b.filter((line) => !a.includes(line)),
    removed: a.filter((line) => !b.includes(line)),
  };
};

describe("withMirror", () => {
  it.each(UPSTREAM)(
    "leaves %s byte for byte when the code agrees with it",
    (name) => {
      const text = upstream(name);
      const result = withMirror(text, groupsOf(parse(text)).groups);
      expect(result).toEqual({ changed: false, text });
    }
  );

  it("changes only the line of the token whose value changed", () => {
    const text = upstream("paws-and-paths");
    const { groups } = groupsOf(parse(text));
    const after = textOf(
      withMirror(text, {
        ...groups,
        colors: { ...groups.colors, primary: "#123456" },
      })
    );
    expect(changedLines(text, after)).toEqual({
      added: ['  primary: "#123456"'],
      removed: ['  primary: "#855300"'],
    });
  });

  it("adds a token at the end of its group and takes out one the code no longer has", () => {
    const text = upstream("totality-festival");
    const { groups } = groupsOf(parse(text));
    const [first, ...rest] = Object.keys(groups.rounded);
    const rounded = Object.fromEntries(
      rest.map((k) => [k, groups.rounded[k] ?? ""])
    );
    const after = parse(
      textOf(
        withMirror(text, { ...groups, rounded: { ...rounded, huge: "48px" } })
      )
    );
    const keys = Object.keys(after.values.rounded as object);
    expect(keys).not.toContain(first);
    expect(keys.at(-1)).toBe("huge");
    expect(after.sections).toHaveLength(parse(text).sections.length);
  });

  it("keeps a reference that comes to the code's value", () => {
    const text =
      "---\ncolors:\n  blue: '#2563eb'\n  primary: '{colors.blue}'\n---\n## Colors\n";
    const groups: TokenGroups = {
      ...emptyGroups(),
      colors: { blue: "#2563eb", primary: "#2563eb" },
    };
    expect(withMirror(text, groups)).toEqual({ changed: false, text });
  });

  it("keeps the authors' keys, comments and body as they are", () => {
    const text = [
      "---",
      "version: alpha",
      "name: Heritage # the brand's own name",
      "x-figma: abc123",
      "colors:",
      "  # The ink",
      "  primary: '#1A1C1E'",
      "---",
      "",
      "## Overview",
      "",
      "Architectural minimalism. Uses {colors.primary}.",
      "",
    ].join("\n");
    const groups: TokenGroups = {
      ...emptyGroups(),
      colors: { primary: "#1A1C1E" },
      rounded: { sm: "4px" },
    };
    const after = textOf(withMirror(text, groups));
    expect(changedLines(text, after)).toEqual({
      added: ["rounded:", "  sm: 4px"],
      removed: [],
    });
    expect(after.indexOf("rounded:")).toBeGreaterThan(
      after.indexOf("# The ink")
    );
  });

  it("rewrites a group in the yaml fence that holds it", () => {
    const text = [
      "## Colors",
      "",
      "```yaml",
      "colors:",
      "  paper: '#F4F0E4'",
      "```",
      "",
      "Paper is the canvas.",
      "",
    ].join("\n");
    const after = textOf(
      withMirror(text, { ...emptyGroups(), colors: { paper: "#FFFFFF" } })
    );
    expect(after).toBe(text.replace("'#F4F0E4'", '"#FFFFFF"'));
  });

  it("gives a file without front matter one, above the body", () => {
    const text = "# Handout\n\n## Overview\n\nAusterity.\n";
    const after = textOf(
      withMirror(text, { ...emptyGroups(), colors: { ink: "#1E1A14" } })
    );
    expect(after).toBe(`---\ncolors:\n  ink: "#1E1A14"\n---\n\n${text}`);
  });

  it("changes and takes out a token whose key YAML reads as a number", () => {
    const text = "---\nspacing:\n  1: 4px\n  2: 8px\n---\n";
    expect(
      withMirror(text, {
        ...emptyGroups(),
        spacing: { "1": "4px", "2": "10px" },
      })
    ).toEqual({ changed: true, text: text.replace("8px", "10px") });
    expect(
      withMirror(text, { ...emptyGroups(), spacing: { "1": "4px" } })
    ).toEqual({ changed: true, text: "---\nspacing:\n  1: 4px\n---\n" });
  });

  it("refuses to rewrite YAML that does not read", () => {
    const result = withMirror("---\ncolors: [\n---\n", {
      ...emptyGroups(),
      colors: { a: "#000" },
    });
    expect("problem" in result).toBe(true);
  });

  it("refuses to add a front matter above one that never closes", () => {
    const result = withMirror("---\nname: x\n## Colors\n", {
      ...emptyGroups(),
      colors: { a: "#000" },
    });
    expect(result).toEqual({
      problem:
        "The front matter opens with --- and is never closed, so colors cannot be written in it.",
    });
  });

  it("refuses to write in a front matter that is not a map", () => {
    const result = withMirror("---\n- a\n---\n", {
      ...emptyGroups(),
      colors: { a: "#000" },
    });
    expect(result).toEqual({
      problem:
        "The front matter is not a map of keys to tokens, so colors cannot be written in it.",
    });
  });

  it("writes a block with the line ending its file has", () => {
    const text =
      "---\r\nname: x\r\ncolors:\r\n  # ink\r\n  a: '#111'\r\n---\r\n\r\n## Colors\r\n";
    expect(
      withMirror(text, { ...emptyGroups(), colors: { a: "#000" } })
    ).toEqual({ changed: true, text: text.replace("'#111'", '"#000"') });
    const bare = "# Handout\r\n\r\n## Overview\r\n";
    expect(
      withMirror(bare, { ...emptyGroups(), colors: { a: "#000" } })
    ).toEqual({
      changed: true,
      text: `---\r\ncolors:\r\n  a: "#000"\r\n---\r\n\r\n${bare}`,
    });
  });

  it("leaves a block whose only group was taken out empty", () => {
    const text = "---\ncolors:\n  a: '#111'\n---\n## Colors\n";
    const after = textOf(withMirror(text, emptyGroups()));
    expect(after).toBe("---\n---\n## Colors\n");
    expect(parse(after).problems).toEqual([]);
  });
});

describe("create", () => {
  it("writes a file that reads back as it was given, every section in order", () => {
    const groups: TokenGroups = {
      colors: { primary: "#1A1C1E" },
      components: {},
      rounded: { md: "8px" },
      spacing: { base: "0.25rem" },
      typography: {
        body: { fontFamily: "Public Sans", fontSize: "1rem", lineHeight: 1.5 },
      },
    };
    const text = create(groups, { name: "Heritage" });
    const doc = parse(text);
    expect(doc.problems).toEqual([]);
    expect(Object.keys(doc.values)).toEqual([
      "version",
      "name",
      "colors",
      "typography",
      "rounded",
      "spacing",
    ]);
    expect(doc.values.version).toBe("alpha");
    expect(doc.values.name).toBe("Heritage");
    expect(groupsOf(doc).groups).toEqual(groups);
    expect(doc.sections.map((s) => s.heading)).toEqual([
      "Overview",
      "Colors",
      "Typography",
      "Layout",
      "Elevation & Depth",
      "Shapes",
      "Components",
      "Content",
      "Do's and Don'ts",
    ]);
    expect(withMirror(text, groups)).toEqual({ changed: false, text });
  });
});

describe("renameRefs", () => {
  it("renames references in the front matter and the body alike", () => {
    const text =
      "---\ncomponents:\n  button:\n    backgroundColor: '{colors.tertiary}'\n---\nClay {colors.tertiary} is the sole accent; {colors.ink} carries the text.\n";
    expect(
      renameRefs(text, new Map([["colors.tertiary", "colors.accent"]]))
    ).toBe(text.replaceAll("{colors.tertiary}", "{colors.accent}"));
  });
});

describe("withSection", () => {
  const text =
    "---\nname: Acme\n---\n\n## Overview\n\nOld.\n\n## Shapes\n\nSharp.\n";

  it("replaces a section's text, the alias's heading kept", () => {
    expect(withSection(text, "Overview", "New, calm.")).toBe(
      "---\nname: Acme\n---\n\n## Overview\n\nNew, calm.\n\n## Shapes\n\nSharp.\n"
    );
    expect(withSection("## Brand & Style\n\nOld.\n", "Overview", "New.")).toBe(
      "## Brand & Style\n\nNew.\n"
    );
    expect(withSection(text, "Shapes", "Round.")).toBe(
      "---\nname: Acme\n---\n\n## Overview\n\nOld.\n\n## Shapes\n\nRound.\n"
    );
  });

  it("replaces the text of a section whose heading ends the file, the rest kept", () => {
    const ending = "---\nname: Acme\n---\n\n## Overview\n\nOld.\n\n## Content";
    expect(withSection(ending, "Content", "Terse.")).toBe(
      `${ending}\n\nTerse.\n`
    );
  });

  it("adds a section where the format orders it, or at the end", () => {
    expect(withSection(text, "Colors", "Ink.")).toBe(
      "---\nname: Acme\n---\n\n## Overview\n\nOld.\n\n## Colors\n\nInk.\n\n## Shapes\n\nSharp.\n"
    );
    expect(withSection(text, "Do's and Don'ts", "- Don't glow.")).toBe(
      `${text}\n## Do's and Don'ts\n\n- Don't glow.\n`
    );
    expect(parse(withSection(text, "Iconography", "Lucide.")).problems).toEqual(
      []
    );
  });

  it("adds Content, the product's words, before Do's and Don'ts, and reads a Voice heading as it", () => {
    const rules = `${text}\n## Do's and Don'ts\n\n- Don't glow.\n`;
    expect(withSection(rules, "Content", "Terse.")).toBe(
      `${text}\n## Content\n\nTerse.\n\n## Do's and Don'ts\n\n- Don't glow.\n`
    );
    expect(
      parse("## Voice\n\nPlain.\n").sections.map((s) => s.section)
    ).toEqual(["Content"]);
  });
});

describe("withKeysOf", () => {
  const BEFORE = `---
version: alpha
name: Acme
description: A shop for plants
colors:
  primary: "#000000"
rounded:
  sm: 4px
x-brand: green
---

## Overview

Acme.
`;

  it("keeps the front-matter keys the new text leaves out, in the format's order", () => {
    const text = `---
colors:
  primary: "#000000"
---

## Overview

Acme sells plants.
`;
    expect(textOf(withKeysOf(text, BEFORE))).toBe(`---
version: alpha
name: Acme
description: A shop for plants
colors:
  primary: "#000000"
x-brand: green
---

## Overview

Acme sells plants.
`);
  });

  it("gives a text without front matter one with the keys it left out", () => {
    const text = "## Overview\n\nAcme sells plants.\n";
    const after = parse(textOf(withKeysOf(text, BEFORE)));
    expect(after.values).toEqual({
      description: "A shop for plants",
      name: "Acme",
      version: "alpha",
      "x-brand": "green",
    });
    expect(after.sections.map((s) => s.text.trim())).toEqual([
      "Acme sells plants.",
    ]);
  });

  it("keeps the new text's own value of a key, and leaves the mirrored groups to the design system", () => {
    const text = `---
name: Acme Plants
---

\`\`\`yaml
description: Plants, delivered
\`\`\`
`;
    const after = parse(textOf(withKeysOf(text, BEFORE)));
    expect(after.values).toEqual({
      description: "Plants, delivered",
      name: "Acme Plants",
      version: "alpha",
      "x-brand": "green",
    });
  });

  it("leaves the text as it is when it has every key, or there was no front matter before", () => {
    expect(withKeysOf(BEFORE, BEFORE)).toEqual({
      changed: false,
      text: BEFORE,
    });
    const text = "## Overview\n\nAcme.\n";
    expect(withKeysOf(text, text)).toEqual({ changed: false, text });
  });

  it("refuses to add the keys to a front matter that never closes", () => {
    expect(withKeysOf("---\nname: Acme\n## Overview\n", BEFORE)).toHaveProperty(
      "problem"
    );
  });
});
