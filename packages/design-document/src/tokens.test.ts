import {
  APP_FROM,
  type AppComponentFile,
  SYSTEM_FROM,
} from "@ultrapaint/contracts/components";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type {
  DesignNode,
  InstanceNode,
  PageNode,
  TextNode,
} from "@ultrapaint/contracts/document";
import { emptySystemComponent } from "@ultrapaint/contracts/testing/components";
import { describe, expect, it } from "vitest";
import {
  designTokenCss,
  makeTokenResolver,
  tokensIn,
  tokensUsed,
} from "./tokens.ts";

describe("the tokens a design relies on", () => {
  it("finds every token a value names, however deep, and the spacing behind a step", () => {
    expect([
      ...tokensIn({
        border: { color: "$color-border", width: 1 },
        fill: "$color-primary",
        gap: "$spacing-4",
        text: "costs $5",
      }),
    ]).toEqual(["color-border", "color-primary", "spacing-4", "spacing"]);
  });

  it("reads a fill's tokens wherever in it, and a text's only where the text starts with one", () => {
    expect([
      ...tokensIn({
        at: { md: { fill: "radial-gradient($color-glow, transparent)" } },
        fill: "linear-gradient(in oklab, $color-primary 10%, $color-accent), $color-bg",
        text: "Save $20",
      }),
    ]).toEqual(["color-glow", "color-primary", "color-accent", "color-bg"]);
    const page: PageNode = {
      children: [
        {
          fill: "linear-gradient($color-brand, transparent)",
          id: "hero",
          role: "paragraph",
          text: "Save $20 today",
          type: "text",
        },
      ],
      id: "root",
      type: "page",
    };
    expect([...tokensUsed(page, emptyDesignSystem())]).toEqual([
      "color-brand",
      "font-sans",
    ]);
  });

  it("reads the token of every shadow in a shadow list, and none from a text saying one after a comma", () => {
    const page: PageNode = {
      children: [
        {
          children: [],
          id: "card",
          shadow: "inset 0 1px 0 #fff, $shadow-md, $shadow-ring",
          type: "column",
        },
        { id: "t", role: "paragraph", text: "Hi, $name", type: "text" },
      ],
      id: "root",
      type: "page",
    };
    expect([...tokensUsed(page, emptyDesignSystem())]).toEqual([
      "shadow-md",
      "shadow-ring",
      "font-sans",
    ]);
  });

  it("reads an instance's property named fill as any property, not as a fill", () => {
    expect([
      ...tokensIn({
        fill: "linear-gradient($color-a, transparent)",
        props: { fill: "Save $20" },
      }),
    ]).toEqual(["color-a"]);
  });

  it("reads a field named as an object's own member as any other", () => {
    expect([
      ...tokensIn({
        props: { constructor: "$color-a", hasOwnProperty: "y", valueOf: "x" },
      }),
    ]).toEqual(["color-a"]);
  });

  it("takes a named spacing for itself, not for a step of the base", () => {
    expect([
      ...tokensIn({ gap: "$spacing-4x", padding: "$spacing-gutter" }),
    ]).toEqual(["spacing-4x", "spacing-gutter"]);
    expect([...tokensIn("$spacing-2.5")]).toEqual(["spacing-2.5", "spacing"]);
  });

  it("takes in the text styles its texts are set in, the looks it owns and its app components' trees", () => {
    const page: PageNode = {
      children: [
        {
          id: "t",
          role: "heading",
          text: "Hi",
          textStyle: "Title",
          type: "text",
        },
        { component: "Button", from: SYSTEM_FROM, id: "b", type: "instance" },
        { component: "Badge", from: SYSTEM_FROM, id: "c", type: "instance" },
        { component: "Plan", from: APP_FROM, id: "p", type: "instance" },
      ],
      fill: "$color-surface",
      id: "root",
      type: "page",
    };
    const ds = {
      ...emptyDesignSystem(),
      typography: {
        ...emptyDesignSystem().typography,
        styles: [
          {
            name: "Title",
            role: "heading" as const,
            size: "$text-2xl",
            weight: "$font-weight-bold",
          },
        ],
      },
    };
    const button = {
      ...emptySystemComponent("Button"),
      base: { root: { fill: "$color-brand" } },
    };
    // An app component's tree, and the looks of what it places.
    const plan: AppComponentFile = {
      name: "Plan",
      origin: "app",
      properties: [],
      slots: [],
      tree: {
        children: [
          { component: "Card", from: SYSTEM_FROM, id: "k", type: "instance" },
        ],
        gap: "$spacing-gap",
        id: "r",
        type: "row",
      },
      version: 1,
    };
    const card = {
      ...emptySystemComponent("Card"),
      base: { root: { radius: "$radius-xl" } },
    };
    expect([...tokensUsed(page, ds, [button, plan, card])].sort()).toEqual([
      "color-brand",
      "color-surface",
      "font-sans",
      "font-weight-bold",
      "radius-xl",
      "spacing-gap",
      "text-2xl",
    ]);
  });
});

describe("the font a design's text inherits (ADR 0013)", () => {
  const pageOf = (...children: DesignNode[]): PageNode => ({
    children,
    id: "root",
    type: "page",
  });
  const system = {
    ...emptyDesignSystem(),
    typography: {
      ...emptyDesignSystem().typography,
      styles: [
        { name: "Body", role: "paragraph" as const, size: 16 },
        { font: "$font-mono", name: "Figure", role: "paragraph" as const },
      ],
    },
  };
  const text = (fields: Partial<TextNode>): TextNode => ({
    id: "t",
    role: "paragraph",
    text: "Hi",
    type: "text",
    ...fields,
  });
  const used = (node: DesignNode, inherited = {}) => [
    ...tokensUsed(pageOf(node), system, [], inherited),
  ];

  it("is among them for a text that names no font, nor does its style", () => {
    expect(used(text({}))).toEqual(["font-sans"]);
    expect(used(text({ textStyle: "Body" }))).toEqual(["font-sans"]);
  });

  it("is not for a text in a font of its own or its style's", () => {
    expect(used(text({ font: "$font-serif" }))).toEqual(["font-serif"]);
    expect(used(text({ textStyle: "Figure" }))).toEqual(["font-mono"]);
  });

  it("is not for a page without text", () => {
    expect(used({ children: [], id: "box", type: "column" })).toEqual([]);
  });

  it("is the canvas's own where its pages are drawn in one", () => {
    expect(used(text({}), { font: "$font-display" })).toEqual(["font-display"]);
    expect(used(text({}), { font: "Georgia, serif" })).toEqual([]);
  });

  it("is among them for a system component that draws words", () => {
    const button: DesignNode = {
      component: "Button",
      from: SYSTEM_FROM,
      id: "b",
      type: "instance",
    };
    const drawsWords = (node: InstanceNode) => node.text !== undefined;
    expect(used({ ...button, text: "Save" }, { drawsWords })).toEqual([
      "font-sans",
    ]);
    expect(used(button, { drawsWords })).toEqual([]);
  });
});

describe("the design's tokens as CSS", () => {
  it("gives every colour in every theme, the default's where a theme has none of its own", () => {
    const css = designTokenCss({
      ...emptyDesignSystem(),
      colors: [
        {
          name: "Semantic",
          tokens: [
            { name: "color-primary", value: "#2563eb" },
            { name: "color-bg", value: "#fff", values: { dark: "#000" } },
          ],
        },
      ],
      radius: [{ name: "radius-md", value: "0.5rem" }],
      themes: ["light", "dark"],
    });
    expect(css).toBe(
      [
        ":host {\n  --spacing: 0.25rem;\n  --color-primary: #2563eb;\n  --color-bg: #fff;\n  --radius-md: 0.5rem;\n}",
        '.dark, [data-theme~="dark"] {\n  --color-primary: #2563eb;\n  --color-bg: #000;\n}',
      ].join("\n\n")
    );
  });

  it("gives a dark default its own colours under its name too, over the default look's for dark", () => {
    const css = designTokenCss({
      ...emptyDesignSystem(),
      colors: [
        {
          name: "Semantic",
          tokens: [
            {
              name: "color-background",
              value: "#123456",
              values: { light: "#fff" },
            },
          ],
        },
      ],
      radius: [{ name: "radius-md", value: "0.5rem" }],
      themes: ["dark", "light"],
    });
    expect(css).toBe(
      [
        ":host {\n  --spacing: 0.25rem;\n  --color-background: #123456;\n  --radius-md: 0.5rem;\n}",
        '.dark, [data-theme~="dark"] {\n  --color-background: #123456;\n}',
        '.light, [data-theme~="light"] {\n  --color-background: #fff;\n}',
      ].join("\n\n")
    );
  });

  it("gives a default no colours but its plain ones, whatever it was given while it was not the default", () => {
    const css = designTokenCss({
      ...emptyDesignSystem(),
      colors: [
        {
          name: "Semantic",
          tokens: [
            {
              name: "color-background",
              value: "#123456",
              values: { day: "#fff", night: "#000" },
            },
          ],
        },
      ],
      themes: ["night", "day"],
    });
    expect(css).toBe(
      [
        ":host {\n  --spacing: 0.25rem;\n  --color-background: #123456;\n}",
        '.day, [data-theme~="day"] {\n  --color-background: #fff;\n}',
      ].join("\n\n")
    );
  });

  it("gives a dark default the roles of a detailed system under its name too", () => {
    const css = designTokenCss({
      ...emptyDesignSystem(),
      colors: [
        {
          name: "Background",
          tokens: [{ name: "background-color-default", value: "#123456" }],
        },
      ],
      themes: ["dark"],
      tokenPreset: "detailed",
    });
    expect(css.split("\n\n")[1]).toBe(
      '.dark, [data-theme~="dark"] {\n  --background-color-default: #123456;\n  --color-background: var(--background-color-default);\n}'
    );
  });

  it("draws a step named with a dot as the variable Tailwind declares for it", () => {
    const ds = {
      ...emptyDesignSystem(),
      spacing: {
        base: "0.25rem",
        tokens: [{ name: "spacing-1.5", value: "0.375rem" }],
      },
    };
    expect(designTokenCss(ds)).toContain("  --spacing-1_5: 0.375rem;");
    expect(makeTokenResolver(ds).css("$spacing-1.5")).toBe(
      "var(--spacing-1_5, 0.375rem)"
    );
  });

  it("draws a step of the spacing scale as Tailwind's where a project has no design system", () => {
    expect(makeTokenResolver(null).css("$spacing-4")).toBe(
      "calc(var(--spacing, 0.25rem) * 4)"
    );
  });
});
