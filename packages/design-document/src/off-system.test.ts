import type { PageNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { isOffSystem, offSystemValues } from "./off-system.ts";

const page = (children: PageNode["children"], more: Partial<PageNode> = {}) =>
  ({ children, id: "root", type: "page", ...more }) as PageNode;

describe("values off the design system", () => {
  it("finds spacing off the scale's steps, and a design's own radius, colour and type where a token was due", () => {
    const found = offSystemValues(
      page(
        [
          {
            border: { color: "#e5e5e5", width: 1 },
            children: [],
            fill: "$color-card",
            gap: 11,
            id: "card",
            margin: { bottom: 10 },
            name: "Card",
            padding: { left: "$spacing-4", top: 19 },
            radius: 14,
            type: "column",
          },
          {
            color: "oklch(0.4 0 0)",
            id: "t",
            role: "paragraph",
            size: 15,
            text: "Hi",
            type: "text",
            weight: 550,
          },
        ],
        { padding: 19 }
      )
    );
    expect(found.map((f) => [f.node, f.field, f.kind, f.value])).toEqual([
      ["root", "padding", "spacing", 19],
      ["Card", "gap", "spacing", 11],
      ["Card", "radius", "radius", 14],
      ["Card", "padding.top", "spacing", 19],
      ["Card", "border.color", "color", "#e5e5e5"],
      ["t", "color", "color", "oklch(0.4 0 0)"],
      ["t", "size", "text-size", 15],
      ["t", "weight", "weight", 550],
    ]);
  });

  it("checks each side's border colour, as a border's (ADR 0170)", () => {
    const found = offSystemValues(
      page([
        {
          border: {
            bottom: { color: "#e5e5e5", width: 1 },
            top: { color: "$color-border" },
          },
          children: [],
          id: "row",
          name: "Row",
          type: "row",
        },
      ])
    );
    expect(found.map((f) => [f.node, f.field, f.value])).toEqual([
      ["Row", "border.bottom.color", "#e5e5e5"],
    ]);
  });

  it("passes a gradient built from tokens, and flags a fill with a raw stop or a raw colour layer", () => {
    expect(
      isOffSystem(
        "color",
        "linear-gradient(90deg in oklab, $color-primary, transparent 60%), radial-gradient($color-glow, $color-bg)"
      )
    ).toBe(false);
    expect(
      isOffSystem("color", "linear-gradient($color-primary, #ff0000)")
    ).toBe(true);
    expect(
      isOffSystem(
        "color",
        "linear-gradient($color-primary, transparent), #ffffff"
      )
    ).toBe(true);
    const found = offSystemValues(
      page([
        {
          children: [],
          fill: "linear-gradient($color-primary, transparent), $color-bg",
          id: "hero",
          type: "column",
        },
        {
          children: [],
          fill: "radial-gradient($color-glow, oklch(0.9 0.1 200))",
          id: "glow",
          type: "column",
        },
      ])
    );
    expect(found.map((f) => [f.node, f.field, f.kind])).toEqual([
      ["glow", "fill", "color"],
    ]);
  });

  it("reports the raw stop or colour layer of a fill in layers, not the whole fill", () => {
    const found = offSystemValues(
      page([
        {
          children: [],
          fill: "linear-gradient(180deg, $color-scrim, rgba(12, 10, 40, 0.6) 70%), radial-gradient($color-glow, transparent), url(assets/hero.png) center / cover no-repeat",
          id: "hero",
          name: "Hero",
          type: "column",
        },
        {
          children: [],
          fill: "linear-gradient($color-primary, transparent), #fafafa",
          id: "band",
          type: "column",
        },
        { children: [], fill: "#ffffff", id: "plain", type: "column" },
      ])
    );
    expect(found.map((f) => [f.node, f.field, f.value, f.layer])).toEqual([
      ["Hero", "fill", "rgba(12, 10, 40, 0.6)", "gradient"],
      ["band", "fill", "#fafafa", "colour"],
      ["plain", "fill", "#ffffff", undefined],
    ]);
  });

  it("passes an image layer, and still flags a raw colour beside it (ADR 0149)", () => {
    expect(
      isOffSystem("color", "url(assets/hero.png) center / cover no-repeat")
    ).toBe(false);
    expect(isOffSystem("color", "url(assets/hero.png)")).toBe(false);
    expect(
      isOffSystem(
        "color",
        "linear-gradient($color-scrim, transparent), url(assets/hero.png) center / cover no-repeat, $color-bg"
      )
    ).toBe(false);
    expect(
      isOffSystem(
        "color",
        "url(assets/hero.png) center / cover no-repeat, #ffffff"
      )
    ).toBe(true);
  });

  it("reads a shadow list shadow by shadow, a raw one after a token off the system", () => {
    expect(isOffSystem("shadow", "$shadow-md, $shadow-ring")).toBe(false);
    const found = offSystemValues(
      page([
        {
          children: [],
          id: "card",
          shadow: "$shadow-md, inset 0 0 0 1px rgba(0,0,0,.1)",
          type: "column",
        },
      ])
    );
    expect(found.map((f) => [f.node, f.field, f.kind, f.value])).toEqual([
      ["card", "shadow", "shadow", "inset 0 0 0 1px rgba(0,0,0,.1)"],
    ]);
  });

  it("checks a breakpoint's fields as the node's own", () => {
    const found = offSystemValues(
      page([
        {
          at: { md: { gap: 23 } },
          children: [],
          gap: "$spacing-4",
          id: "row",
          type: "row",
        },
      ])
    );
    expect(found.map((f) => [f.field, f.value])).toEqual([["at.md.gap", 23]]);
  });

  it("takes a spacing as on the scale where the editor writes it as a step: a whole one or a half", () => {
    // 10 on a 4px base is `gap-2.5`, 18 `p-4.5`; 11 has no step, and is written `gap-[11px]`.
    expect(isOffSystem("spacing", 10)).toBe(false);
    expect(isOffSystem("spacing", 18)).toBe(false);
    expect(isOffSystem("spacing", -10)).toBe(false);
    expect(isOffSystem("spacing", 11)).toBe(true);
    expect(isOffSystem("spacing", 3, 2)).toBe(false);
    expect(isOffSystem("spacing", 2.5, 2)).toBe(true);
  });

  it("leaves 0, the keywords that are no value, sizes, a round radius and an instance's props alone", () => {
    expect(isOffSystem("spacing", 0)).toBe(false);
    expect(isOffSystem("spacing", 16)).toBe(false);
    expect(isOffSystem("spacing", 19)).toBe(true);
    expect(isOffSystem("spacing", 6, 2)).toBe(false);
    expect(isOffSystem("color", "transparent")).toBe(false);
    expect(isOffSystem("color", "currentColor")).toBe(false);
    expect(isOffSystem("radius", "50%")).toBe(false);
    expect(isOffSystem("spacing", "5%")).toBe(true);
    expect(
      offSystemValues(
        page([
          {
            children: [],
            height: 320,
            id: "box",
            type: "group",
            width: 480,
          },
        ])
      )
    ).toEqual([]);
  });

  it("names each value's node by its id beside its name, with the node's fields of its kind as they are", () => {
    const card = {
      children: [],
      gap: 11,
      id: "c_card",
      name: "Card",
      padding: { left: "$spacing-4", top: 19 },
      radius: 14,
      type: "column",
    } as const;
    const found = offSystemValues(page([card]));
    expect(found.map((f) => [f.id, f.node, f.field])).toEqual([
      ["c_card", "Card", "gap"],
      ["c_card", "Card", "radius"],
      ["c_card", "Card", "padding.top"],
    ]);
    const [gap, radius, top] = found;
    // The spacing values of one node read its spacing fields alike, the token among them.
    expect(gap?.fields).toBe(top?.fields);
    expect(gap?.fields).not.toBe(radius?.fields);
    const again = (more: object) =>
      offSystemValues(page([{ ...card, ...more }]))[0]?.fields;
    // A change of a field of its kind is a change; one of another kind, or of its text, is not.
    expect(again({ padding: { left: "$spacing-4", top: 20 } })).not.toBe(
      gap?.fields
    );
    expect(again({ padding: { left: "$spacing-2", top: 19 } })).not.toBe(
      gap?.fields
    );
    expect(again({ radius: 12 })).toBe(gap?.fields);
    expect(again({ name: "Panel" })).toBe(gap?.fields);
  });
});
