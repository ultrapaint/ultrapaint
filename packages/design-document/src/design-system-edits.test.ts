import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import { tokenOf } from "@ultrapaint/contracts/token-table";
import { describe, expect, it } from "vitest";
import { colorTemplate } from "./color-system.ts";
import {
  applyEdits,
  type Edited,
  editLabel,
  editsOf,
} from "./design-system-edits.ts";

const ds: DesignSystem = {
  ...emptyDesignSystem(),
  colors: [
    {
      name: "primary",
      tokens: [
        { name: "color-primary-500", value: "#3b82f6" },
        {
          description: "Buttons",
          name: "color-primary-600",
          value: "#2563eb",
          values: { dark: "#60a5fa" },
        },
      ],
    },
    { name: "Semantic", tokens: [{ name: "color-ink", value: "#111111" }] },
  ],
  radius: [{ name: "radius-md", value: "0.5rem" }],
  themes: ["light", "dark"],
  typography: {
    fonts: [],
    sizes: [{ name: "text-sm", value: "0.875rem" }],
    styles: [{ name: "Body", role: "paragraph", size: "$text-sm" }],
    weights: [],
  },
};

const ok = (edited: Edited): DesignSystem => {
  if ("problem" in edited) {
    throw new Error(edited.problem);
  }
  return edited;
};

describe("applyEdits", () => {
  it("sets a value in the default theme and in another, and takes another's out", () => {
    const set = ok(
      applyEdits(ds, [
        { name: "color-primary-600", op: "setValue", value: "#1d4ed8" },
        {
          name: "color-primary-600",
          op: "setValue",
          theme: "dark",
          value: "#93c5fd",
        },
        {
          name: "color-primary-500",
          op: "setValue",
          theme: "light",
          value: " #2563eb ",
        },
      ])
    );
    expect(tokenOf(set, "color-primary-600")).toEqual({
      description: "Buttons",
      name: "color-primary-600",
      value: "#1d4ed8",
      values: { dark: "#93c5fd" },
    });
    // The default theme named is the plain value.
    expect(tokenOf(set, "color-primary-500")?.value).toBe("#2563eb");
    const out = ok(
      applyEdits(set, [
        {
          name: "color-primary-600",
          op: "setValue",
          theme: "dark",
          value: null,
        },
      ])
    );
    expect(tokenOf(out, "color-primary-600")?.values).toEqual({});
  });

  it("refuses a token it does not have, a theme it does not have, and an empty value", () => {
    expect(
      applyEdits(ds, [{ name: "color-nope", op: "setValue", value: "red" }])
    ).toEqual({
      problem: "setValue color-nope: the design system has no such token",
    });
    expect(
      applyEdits(ds, [
        { name: "color-ink", op: "setValue", theme: "dim", value: "red" },
      ])
    ).toEqual({
      problem: "setValue color-ink in dim: the design system has no theme dim",
    });
    expect(
      "problem" in
        applyEdits(ds, [{ name: "color-ink", op: "setValue", value: " " }])
    ).toBe(true);
    expect(
      "problem" in
        applyEdits(ds, [{ name: "color-ink", op: "setValue", value: null }])
    ).toBe(true);
  });

  it("applies nothing when one operation of the list does not fit", () => {
    const edited = applyEdits(ds, [
      { name: "color-ink", op: "setValue", value: "#000000" },
      { name: "color-nope", op: "removeToken" },
    ]);
    expect(edited).toEqual({
      problem: "removeToken color-nope: the design system has no such token",
    });
  });

  it("describes a token and takes the description out", () => {
    const described = ok(
      applyEdits(ds, [
        { description: "Body text", name: "color-ink", op: "setDescription" },
        { description: "", name: "color-primary-600", op: "setDescription" },
      ])
    );
    expect(tokenOf(described, "color-ink")?.description).toBe("Body text");
    expect(tokenOf(described, "color-primary-600")).not.toHaveProperty(
      "description"
    );
  });

  it("adds a token where its kind goes, a colour in the group named, with its themes", () => {
    const added = ok(
      applyEdits(ds, [
        {
          group: "primary",
          name: "color-primary-700",
          op: "addToken",
          value: "#1d4ed8",
          values: { dark: "#3b82f6", light: "#000000" },
        },
        { name: "color-line", op: "addToken", value: "#e5e5e5" },
        { name: "radius-xl", op: "addToken", value: "1rem" },
      ])
    );
    expect(added.colors[0]?.tokens.map((t) => t.name)).toEqual([
      "color-primary-500",
      "color-primary-600",
      "color-primary-700",
    ]);
    // The default theme's value is the plain one, never one of the others.
    expect(tokenOf(added, "color-primary-700")).toEqual({
      name: "color-primary-700",
      value: "#1d4ed8",
      values: { dark: "#3b82f6" },
    });
    expect(added.colors[1]?.tokens.map((t) => t.name)).toEqual([
      "color-ink",
      "color-line",
    ]);
    expect(added.radius.map((t) => t.name)).toEqual(["radius-md", "radius-xl"]);
  });

  it("refuses a duplicate, a name of no kind and a group it does not have", () => {
    expect(
      applyEdits(ds, [{ name: "radius-md", op: "addToken", value: "1px" }])
    ).toEqual({
      problem:
        "addToken radius-md: the design system has a token of that name already",
    });
    expect(
      "problem" in
        applyEdits(ds, [{ name: "banana", op: "addToken", value: "1px" }])
    ).toBe(true);
    expect(
      "problem" in
        applyEdits(ds, [
          { group: "nope", name: "color-x", op: "addToken", value: "red" },
        ])
    ).toBe(true);
    expect(
      "problem" in
        applyEdits(ds, [
          { group: "primary", name: "radius-x", op: "addToken", value: "1px" },
        ])
    ).toBe(true);
  });

  it("refuses a name no stylesheet could declare as one token", () => {
    for (const name of ["color-a.b", "spacing-1_5", "color-a--b", "color-"]) {
      expect(
        applyEdits(ds, [{ name, op: "addToken", value: "red" }]),
        name
      ).toEqual({
        problem: `addToken ${name}: a token's name is letters, digits and _ in words joined by one dash, a dot only between digits (color-primary, spacing-1.5)`,
      });
    }
    const added = ok(
      applyEdits(ds, [{ name: "color-Brand_1", op: "addToken", value: "red" }])
    );
    expect(tokenOf(added, "color-Brand_1")?.value).toBe("red");
    const step = ok(
      applyEdits(ds, [{ name: "spacing-1.5", op: "addToken", value: "6px" }])
    );
    expect(tokenOf(step, "spacing-1.5")?.value).toBe("6px");
  });

  it("takes a token out, never the spacing base", () => {
    const removed = ok(
      applyEdits(ds, [{ name: "color-primary-500", op: "removeToken" }])
    );
    expect(tokenOf(removed, "color-primary-500")).toBeUndefined();
    expect(
      "problem" in applyEdits(ds, [{ name: "spacing", op: "removeToken" }])
    ).toBe(true);
  });

  it("moves a colour between groups, at a place or at the end", () => {
    const moved = ok(
      applyEdits(ds, [
        {
          group: "Semantic",
          index: 0,
          name: "color-primary-500",
          op: "moveToken",
        },
      ])
    );
    expect(moved.colors.map((g) => g.tokens.map((t) => t.name))).toEqual([
      ["color-primary-600"],
      ["color-primary-500", "color-ink"],
    ]);
    expect(
      "problem" in
        applyEdits(ds, [
          { group: "primary", name: "radius-md", op: "moveToken" },
        ])
    ).toBe(true);
  });

  it("adds a group and renames one with its tokens", () => {
    const grouped = ok(
      applyEdits(ds, [
        { name: "accent", op: "addGroup" },
        { name: "primary", op: "renameGroup", to: "brand" },
      ])
    );
    expect(grouped.colors.map((g) => [g.name, g.tokens.length])).toEqual([
      ["brand", 2],
      ["Semantic", 1],
      ["accent", 0],
    ]);
    expect(
      "problem" in applyEdits(ds, [{ name: "primary", op: "addGroup" }])
    ).toBe(true);
    expect(
      "problem" in
        applyEdits(ds, [{ name: "primary", op: "renameGroup", to: "Semantic" }])
    ).toBe(true);
  });

  it("sets a text style in its place or after the others, and takes one out", () => {
    const styled = ok(
      applyEdits(ds, [
        {
          op: "setTextStyle",
          style: {
            name: "Body",
            role: "paragraph",
            size: "$text-sm",
            weight: 500,
          },
        },
        { op: "setTextStyle", style: { name: "Title", role: "heading" } },
      ])
    );
    expect(styled.typography.styles).toEqual([
      { name: "Body", role: "paragraph", size: "$text-sm", weight: 500 },
      { name: "Title", role: "heading" },
    ]);
    const removed = ok(
      applyEdits(styled, [{ name: "Body", op: "removeTextStyle" }])
    );
    expect(removed.typography.styles.map((s) => s.name)).toEqual(["Title"]);
    expect(
      "problem" in applyEdits(ds, [{ name: "Nope", op: "removeTextStyle" }])
    ).toBe(true);
  });
});

describe("setColorSystem", () => {
  const custom = colorTemplate("custom").system;
  const groupNames = (d: DesignSystem) => d.colors.map((g) => g.name);
  const names = (d: DesignSystem) =>
    d.colors.flatMap((g) => g.tokens.map((t) => t.name));

  it("makes the colours and keeps the system, the made groups first and the hand-made after", () => {
    const made = ok(applyEdits(ds, [{ op: "setColorSystem", system: custom }]));
    expect(made.colorSystem).toEqual(custom);
    expect(groupNames(made)).toEqual([
      "Neutral",
      "Primary",
      "Semantic",
      "primary",
    ]);
    // A hand-made group of a made group's name keeps its own tokens, after the made ones.
    expect(
      made.colors.find((g) => g.name === "Semantic")?.tokens.at(-1)?.name
    ).toBe("color-ink");
    expect(tokenOf(made, "color-primary")?.value).toBe(
      "var(--color-primary-700)"
    );
  });

  it("puts the dark colours in the theme named dark, and adds one when there is none", () => {
    const light: DesignSystem = { ...ds, themes: ["light"] };
    const made = ok(
      applyEdits(light, [{ op: "setColorSystem", system: custom }])
    );
    expect(made.themes).toEqual(["light", "dark"]);
    const background = tokenOf(made, "color-neutral-0");
    expect(background?.values?.dark).toBeDefined();
    expect(background?.values?.dark).not.toBe(background?.value);
  });

  it("puts the dark colours in the default theme when the default is dark", () => {
    const darkFirst: DesignSystem = { ...ds, themes: ["dark", "light"] };
    const made = ok(
      applyEdits(darkFirst, [{ op: "setColorSystem", system: custom }])
    );
    const lightFirst = ok(
      applyEdits(ds, [{ op: "setColorSystem", system: custom }])
    );
    const token = tokenOf(made, "color-neutral-0");
    const other = tokenOf(lightFirst, "color-neutral-0");
    expect(token?.value).toBe(other?.values?.dark);
    expect(token?.values?.light).toBe(other?.value);
  });

  it("takes out what the system before made when it makes the colours again", () => {
    const epicparty = colorTemplate("epicparty").system;
    const first = ok(
      applyEdits(ds, [{ op: "setColorSystem", system: epicparty }])
    );
    expect(names(first)).toContain("color-danger-700");
    const again = ok(
      applyEdits(first, [{ op: "setColorSystem", system: custom }])
    );
    expect(names(again)).not.toContain("color-danger-700");
    expect(groupNames(again)).not.toContain("Danger");
    expect(names(again)).toContain("color-ink");
    expect(names(again)).toContain("color-primary-500");
  });

  it("names the roles in the preset given, and keeps it", () => {
    const made = ok(
      applyEdits(ds, [
        { op: "setColorSystem", system: custom, tokenPreset: "detailed" },
      ])
    );
    expect(made.tokenPreset).toBe("detailed");
    expect(names(made)).toContain("background-color-brand-bold");
    expect(names(made)).not.toContain("color-primary");
  });

  it("forgets the system and keeps its colours with null", () => {
    const made = ok(applyEdits(ds, [{ op: "setColorSystem", system: custom }]));
    const kept = ok(applyEdits(made, [{ op: "setColorSystem", system: null }]));
    expect(kept.colorSystem).toBeUndefined();
    expect(kept.colors).toEqual(made.colors);
  });

  it("refuses a family named twice, a second primary and a colour that does not read", () => {
    const [neutral, primary] = custom.families;
    if (!(neutral && primary)) {
      throw new Error("custom has a neutral and a primary");
    }
    for (const families of [
      [neutral, primary, { ...primary, kind: "status" as const }],
      [neutral, primary, { ...primary, name: "brand" }],
      [neutral, { ...primary, color: "var(--brand)" }],
      [neutral, { ...primary, name: "Brand" }],
    ]) {
      const edited = applyEdits(ds, [
        { op: "setColorSystem", system: { ...custom, families } },
      ]);
      expect("problem" in edited, JSON.stringify(families.at(-1))).toBe(true);
    }
  });
});

describe("editsOf", () => {
  it("makes another side's changes the editor's operations, a token not listed added", () => {
    expect(
      editsOf(ds, [
        { name: "color-ink", value: "#000" },
        { name: "color-primary-600", remove: true, theme: "dark" },
        { name: "radius-xl", value: "1rem" },
        { name: "radius-xl", theme: "dark", value: "2rem" },
        { name: "radius-md", remove: true },
      ])
    ).toEqual([
      { name: "color-ink", op: "setValue", value: "#000" },
      {
        name: "color-primary-600",
        op: "setValue",
        theme: "dark",
        value: null,
      },
      {
        name: "radius-xl",
        op: "addToken",
        value: "1rem",
        values: { dark: "2rem" },
      },
      { name: "radius-md", op: "removeToken" },
    ]);
  });

  it("is checked as an edit is: a name of no kind, or a theme there is not, is a problem", () => {
    const kindless = applyEdits(
      ds,
      editsOf(ds, [{ name: "z-modal", value: "4px" }])
    );
    expect("problem" in kindless && kindless.problem).toContain("z-modal");
    const theme = applyEdits(
      ds,
      editsOf(ds, [{ name: "color-ink", theme: "sepia", value: "#000" }])
    );
    expect("problem" in theme && theme.problem).toContain("sepia");
  });
});

describe("editLabel", () => {
  it("says what one operation does, and counts several", () => {
    expect(
      editLabel([
        { name: "color-ink", op: "setValue", theme: "dark", value: "#000" },
      ])
    ).toBe("Change color-ink in dark");
    expect(editLabel([{ name: "radius-md", op: "removeToken" }])).toBe(
      "Remove radius-md"
    );
    expect(
      editLabel([
        { name: "a", op: "setValue", value: "1" },
        { name: "b", op: "setValue", value: "2" },
      ])
    ).toBe("Change 2 tokens");
    const { system } = colorTemplate("custom");
    expect(editLabel([{ op: "setColorSystem", system }])).toBe(
      "Make the colours from the colour system"
    );
    expect(editLabel([{ op: "setColorSystem", system: null }])).toBe(
      "Edit the colours by hand"
    );
  });
});
