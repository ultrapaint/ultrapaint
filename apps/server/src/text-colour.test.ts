import { APP_FROM, SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { ComponentFile } from "@ultrapaint/contracts/components";
import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import type {
  DesignNode,
  InstanceNode,
  VectorNode,
} from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { textColourMoved } from "./text-colour.ts";

const title = (color?: string): DesignNode => ({
  id: "title",
  role: "heading",
  text: "Moorings",
  type: "text",
  ...(color !== undefined && { color }),
});
const mark = (more: Partial<VectorNode> = {}): DesignNode => ({
  height: 16,
  id: "mark",
  paths: [{ d: "M0 0H16V16Z" }],
  type: "vector",
  width: 16,
  ...more,
});
const placed = (
  component: string,
  children: readonly DesignNode[] = [],
  from: InstanceNode["from"] = SYSTEM_FROM
): DesignNode => ({
  children,
  component,
  from,
  id: "placed",
  type: "instance",
});

const page = (
  children: readonly DesignNode[],
  more: { color?: string; designSystem?: DesignSystem | null } = {}
) => ({
  components: [
    {
      name: "BerthCard",
      origin: "app",
      properties: [],
      slots: [],
      tree: { children: [title()], id: "card", type: "column" },
      version: 1,
    } satisfies ComponentFile,
  ],
  defaults: more.color === undefined ? undefined : { color: more.color },
  designSystem: more.designSystem ?? null,
  root: { children, id: "home", type: "page" } satisfies DesignNode,
  width: 1440,
});

/** Whether a page is drawn in other colours in the dark theme of a system that gives none. */
const movedInDark = (children: readonly DesignNode[], color?: string) =>
  textColourMoved(page(children, { color }), "dark");

describe("what a page draws in the colour of a text that names none (ADR 0011)", () => {
  it.each<[string, DesignNode]>([
    ["a text", title()],
    ["a text in an application's component", placed("BerthCard", [], APP_FROM)],
    ["a system component drawn in it", placed("Spinner")],
    ["one whose mark alone is", placed("Switch")],
    [
      "a border with no colour",
      { border: { width: 1 }, children: [], id: "box", type: "row" },
    ],
    ["a vector with no fill", mark()],
    ["a text in the colour around it", title("currentColor")],
    ["a text that inherits it", title("inherit")],
    ["a vector filled with it by name", mark({ fill: "currentColor" })],
    [
      "a vector whose stroke is in it",
      mark({ fill: "none", stroke: "currentColor" }),
    ],
    [
      "a vector with one path in it",
      mark({
        fill: "#222222",
        paths: [{ d: "M0 0H16V16Z", fill: "currentColor" }],
      }),
    ],
  ])("is %s", (_, node) => {
    expect(movedInDark([node])).toBe(true);
  });

  it.each<[string, DesignNode]>([
    ["a text with a colour", title("$color-primary")],
    ["a hidden text", { ...title(), hidden: true }],
    ["a text in a component whose look sets it", placed("Card", [title()])],
    ["a line between two parts", placed("Separator")],
    ["a vector with a fill", mark({ fill: "#222222" })],
    [
      "a vector whose every path has a fill",
      mark({ paths: [{ d: "M0 0H16V16Z", fill: "#222222" }] }),
    ],
    [
      "a text in the colour around it, in a component whose look sets one",
      placed("Card", [title("currentColor")]),
    ],
    ["a component whose looks give each part its own", placed("Input")],
    ["one with parts to choose from", placed("SegmentedControl")],
    [
      "a text that has the word for it",
      { ...title("$color-primary"), text: "currentColor" } as DesignNode,
    ],
    [
      "a box with a fill",
      { children: [], fill: "#222222", id: "box", type: "row" },
    ],
  ])("is not %s", (_, node) => {
    expect(movedInDark([node])).toBe(false);
  });

  it("is nothing on a canvas that gives its pages a text colour", () => {
    expect(movedInDark([title()], "#334155")).toBe(false);
  });
});

describe("a page whose text is in another colour than version 1.0.0 drew it in", () => {
  const inked = (
    themes: readonly string[],
    light: string,
    dark: string
  ): DesignSystem => ({
    ...emptyDesignSystem(),
    colors: [
      {
        name: "Colours",
        tokens: [
          themes[0] === "dark"
            ? { name: "color-foreground", value: dark, values: { light } }
            : { name: "color-foreground", value: light, values: { dark } },
        ],
      },
    ],
    themes,
  });
  const moved = (theme: string, designSystem: DesignSystem | null) =>
    textColourMoved(page([title()], { designSystem }), theme);

  it("is one in another theme than the design system's default", () => {
    const lightFirst = inked(["light", "dark"], "#1f2430", "#e8e2d0");
    expect(moved("dark", lightFirst)).toBe(true);
    expect(moved("light", lightFirst)).toBe(false);
    const darkFirst = inked(["dark", "light"], "#1f2430", "#e8e2d0");
    expect(moved("light", darkFirst)).toBe(true);
    expect(moved("dark", darkFirst)).toBe(false);
  });

  it("is one in a dark theme where the design system has no text colour, its default or not", () => {
    for (const themes of [["dark"], ["light", "dark"]]) {
      expect(moved("dark", { ...emptyDesignSystem(), themes })).toBe(true);
    }
    expect(moved("light", emptyDesignSystem())).toBe(false);
  });
});
