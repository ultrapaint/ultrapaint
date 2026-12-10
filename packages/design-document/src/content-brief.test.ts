import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { contentBrief, emptiedForFresh } from "./content-brief.ts";

const text = (
  id: string,
  words: string,
  fields: Record<string, unknown> = {}
): DesignNode =>
  ({
    id,
    role: "paragraph",
    text: words,
    type: "text",
    ...fields,
  }) as DesignNode;

const button = (id: string, words: string, link?: string): DesignNode => ({
  component: "Button",
  from: "@ultrapaint/system",
  id,
  props: { size: 2, tone: "$color-primary", variant: "primary" },
  text: words,
  type: "instance",
  ...(link !== undefined && { link }),
});

const card = (id: string, title: string): DesignNode => ({
  children: [
    text(`${id}-title`, title, { level: 3, role: "heading" }),
    button(`${id}-go`, "Choose"),
  ],
  id,
  type: "column",
});

const pricing: DesignNode = {
  children: [
    text("title", "Choose a plan", { level: 1, role: "heading" }),
    text("sub", "Billed yearly. Cancel any time.", {
      runs: [
        { text: "Billed yearly. " },
        { link: "/terms", text: "Cancel any time." },
      ],
    }),
    {
      alt: "A team at work",
      id: "hero",
      src: "assets/team.png",
      type: "image",
    },
    {
      children: [card("basic", "Basic"), card("pro", "Pro")],
      id: "plans",
      type: "row",
    },
    button("trial", "Start a trial", "/signup"),
  ],
  id: "root",
  type: "page",
};

const page = {
  name: "Pricing",
  route: "/pricing",
  states: ["empty", "loading"],
};

describe("contentBrief", () => {
  it("lists a page's texts in reading order, its images, components, links and states", () => {
    expect(contentBrief(pricing, page)).toBe(
      [
        "The page Pricing, at /pricing. Its states: empty, loading.",
        "Texts, in reading order:",
        '- heading 1: "Choose a plan"',
        '- "Billed yearly. Cancel any time."',
        '- heading 3: "Basic"',
        '- heading 3: "Pro"',
        "Images:",
        '- assets/team.png, alt "A team at work"',
        "Components:",
        '- Button "Choose" (variant: primary) ×2',
        '- Button "Start a trial" (variant: primary)',
        "Links:",
        '- "Cancel any time." → /terms',
        '- "Start a trial" → /signup',
        "Today's layout, to avoid: a column of heading 1, text, image, a row (column ×2), Button.",
      ].join("\n")
    );
  });

  it("gives a container's brief from its own nodes, on the page it is in", () => {
    const plans = pricing.type === "page" ? pricing.children[3] : undefined;
    expect(plans && contentBrief(plans, { name: "Pricing", states: [] })).toBe(
      [
        "On the page Pricing, which has no URL.",
        "Texts, in reading order:",
        '- heading 3: "Basic"',
        '- heading 3: "Pro"',
        "Components:",
        '- Button "Choose" (variant: primary) ×2',
        "Today's layout, to avoid: a row of a column (heading 3, Button) ×2.",
      ].join("\n")
    );
  });

  it("says where a thing with no page is, and marks what is hidden", () => {
    const thing: DesignNode = {
      children: [text("note", "Saved", { hidden: true })],
      id: "toast",
      type: "group",
    };
    expect(contentBrief(thing, null)).toBe(
      [
        "Beside the pages, on no page.",
        "Texts, in reading order:",
        '- "Saved" (hidden)',
        "Today's layout, to avoid: a group of text.",
      ].join("\n")
    );
  });

  it("says a component's main tree is where its thing is", () => {
    const thing: DesignNode = { children: [], id: "root", type: "column" };
    expect(contentBrief(thing, { component: "Card" })).toBe(
      [
        "In the component Card's main tree.",
        "Today's layout, to avoid: a column, empty.",
      ].join("\n")
    );
  });

  it("gives no brief of a text or an image, whose take is always this design", () => {
    expect(contentBrief(text("t", "Hello"), page)).toBeNull();
    expect(
      contentBrief({ id: "i", src: "assets/a.png", type: "image" }, page)
    ).toBeNull();
  });
});

describe("emptiedForFresh", () => {
  it("keeps a container's id, type, size and place, and nothing of its design", () => {
    expect(
      emptiedForFresh({
        background: "$color-surface",
        children: [text("t", "Hello")],
        gap: 16,
        height: 400,
        id: "hero",
        name: "Hero",
        type: "row",
        width: "fill",
        x: 10,
        y: 20,
      } as DesignNode)
    ).toEqual({
      children: [],
      height: 400,
      id: "hero",
      type: "row",
      width: "fill",
      x: 10,
      y: 20,
    });
    expect(emptiedForFresh(pricing)).toEqual({
      children: [],
      id: "root",
      type: "page",
    });
  });

  it("empties an instance to a column of its id and size", () => {
    expect(
      emptiedForFresh({ ...button("go", "Choose"), width: 120 } as DesignNode)
    ).toEqual({
      children: [],
      id: "go",
      type: "column",
      width: 120,
    });
  });

  it("gives a text or an image back as it is", () => {
    const words = text("t", "Hello");
    expect(emptiedForFresh(words)).toBe(words);
  });
});
