import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import {
  baseStyle,
  declarationsOf,
  makeStyleContext,
  nodeStyle,
  type ParentPlace,
  pageDefaultsStyle,
  placeOf,
  runsInRow,
  tagOf,
} from "./css.ts";

const ds = {
  ...emptyDesignSystem(),
  colors: [
    { name: "Semantic", tokens: [{ name: "color-primary", value: "#123456" }] },
  ],
  typography: {
    fonts: [],
    sizes: [{ lineHeight: "1.75rem", name: "text-lg", value: "1.125rem" }],
    styles: [
      {
        name: "Title",
        role: "heading" as const,
        size: "$text-lg",
        weight: 700,
      },
    ],
    weights: [],
  },
};

describe("nodeStyle", () => {
  it("draws tokens as their variables with the recorded value as fallback", () => {
    const node: DesignNode = {
      children: [],
      fill: "$color-primary",
      gap: "$spacing-4",
      id: "r",
      padding: { left: 8, top: 4 },
      type: "row",
    };
    expect(nodeStyle(node, makeStyleContext(ds))).toMatchObject({
      background: "var(--color-primary, #123456)",
      display: "flex",
      flexDirection: "row",
      gap: "calc(var(--spacing, 0.25rem) * 4)",
      paddingLeft: "8px",
      paddingTop: "4px",
    });
  });

  it("puts margin outside the node, side by side as padding", () => {
    const node: DesignNode = {
      children: [],
      id: "r",
      margin: { left: 8, top: "$spacing-2" },
      type: "row",
    };
    expect(nodeStyle(node, makeStyleContext(ds))).toMatchObject({
      marginLeft: "8px",
      marginTop: "calc(var(--spacing, 0.25rem) * 2)",
    });
    expect(
      nodeStyle({ ...node, margin: 12 }, makeStyleContext(ds))
    ).toMatchObject({ margin: "12px" });
  });

  it("fills along the main axis and stretches across it", () => {
    const node: DesignNode = {
      children: [],
      height: "fill",
      id: "g",
      type: "group",
      width: "fill",
    };
    expect(nodeStyle(node, makeStyleContext(ds, "row"))).toMatchObject({
      alignSelf: "stretch",
      flexGrow: "1",
      minWidth: "0",
    });
    expect(nodeStyle(node, makeStyleContext(ds, "block"))).toMatchObject({
      height: "100%",
      width: "100%",
    });
  });

  it("sets text in its style and lets the node override it", () => {
    const node: DesignNode = {
      id: "t",
      level: 2,
      role: "heading",
      text: "Hi",
      textStyle: "Title",
      type: "text",
      weight: 500,
    };
    expect(nodeStyle(node, makeStyleContext(ds))).toMatchObject({
      fontSize: "var(--text-lg, 1.125rem)",
      fontWeight: "500",
      lineHeight: "var(--text-lg--line-height, 1.75rem)",
      margin: "0",
    });
    expect(tagOf(node)).toBe("h2");
  });

  describe("a text style's steps (ADR 0013)", () => {
    const stepped = {
      ...ds,
      typography: {
        ...ds.typography,
        styles: [
          {
            at: { md: { size: 32 }, sm: { lineHeight: 1.2, size: 28 } },
            lineHeight: 1.25,
            name: "Display",
            role: "heading" as const,
            size: 24,
          },
          ...ds.typography.styles,
        ],
      },
    };
    const text = (fields: Partial<DesignNode> = {}): DesignNode =>
      ({
        id: "t",
        role: "heading",
        text: "Hi",
        textStyle: "Display",
        type: "text",
        ...fields,
      }) as DesignNode;
    const drawnAt = (node: DesignNode, holding: readonly string[]) => {
      const { fontSize, lineHeight } = nodeStyle(node, {
        ...makeStyleContext(stepped),
        holding,
      });
      return { fontSize, lineHeight };
    };

    it("draws a styled text at its style's step for the breakpoints that hold", () => {
      expect(drawnAt(text(), [])).toEqual({
        fontSize: "24px",
        lineHeight: "1.25",
      });
      expect(drawnAt(text(), ["sm"])).toEqual({
        fontSize: "28px",
        lineHeight: "1.2",
      });
      expect(drawnAt(text(), ["sm", "md"])).toEqual({
        fontSize: "32px",
        lineHeight: "1.2",
      });
    });

    it("draws the text's own size over its style's step", () => {
      expect(drawnAt(text({ size: 20 }), ["sm", "md"])).toEqual({
        fontSize: "20px",
        lineHeight: "1.2",
      });
    });

    it("draws a style without steps the same at every breakpoint", () => {
      const title = text({ textStyle: "Title" });
      expect(drawnAt(title, ["sm", "md"])).toEqual(drawnAt(title, []));
    });
  });
});

describe("a fill in layers", () => {
  it("draws each token of a gradient as its variable, the declaration keeping it by name", () => {
    const node: DesignNode = {
      children: [],
      fill: "linear-gradient(90deg in oklab, $color-primary, $color-accent 40%), $color-primary",
      id: "hero",
      type: "column",
    };
    expect(nodeStyle(node, makeStyleContext(ds)).background).toBe(
      "linear-gradient(90deg in oklab, var(--color-primary, #123456), var(--color-accent) 40%), var(--color-primary, #123456)"
    );
    expect(declarationsOf(node, makeStyleContext(ds)).background).toBe(
      node.fill
    );
  });
});

describe("a box's shadows", () => {
  const shadowDs = {
    ...ds,
    shadows: [{ name: "shadow-md", value: "0 4px 8px #0002" }],
  };
  const card = (shadow: string): DesignNode => ({
    children: [],
    id: "card",
    shadow,
    type: "column",
  });

  it("draws each token of a list as its variable and each raw shadow as written, the declaration keeping it by name", () => {
    const node = card("$shadow-md, inset 0 0 0 1px rgba(0,0,0,.1)");
    expect(nodeStyle(node, makeStyleContext(shadowDs)).boxShadow).toBe(
      "var(--shadow-md, 0 4px 8px #0002), inset 0 0 0 1px rgba(0,0,0,.1)"
    );
    expect(declarationsOf(node, makeStyleContext(shadowDs)).boxShadow).toBe(
      node.shadow
    );
  });

  it("draws one shadow, a token or CSS, as it always has", () => {
    const style = (shadow: string) =>
      nodeStyle(card(shadow), makeStyleContext(shadowDs)).boxShadow;
    expect(style("$shadow-md")).toBe("var(--shadow-md, 0 4px 8px #0002)");
    expect(style("0 1px 2px rgba(0, 0, 0, 0.1)")).toBe(
      "0 1px 2px rgba(0, 0, 0, 0.1)"
    );
  });
});

describe("a box turned, scaled and clipped", () => {
  const box = (fields: Partial<DesignNode>): DesignNode =>
    ({ children: [], id: "box", type: "group", ...fields }) as DesignNode;

  it("draws its designed turn and scale about its origin, as Tailwind writes the origin", () => {
    const drawn = declarationsOf(
      box({ origin: "top right", rotate: -6, scale: 1.1 }),
      makeStyleContext(ds)
    );
    expect(drawn).toMatchObject({
      rotate: "-6deg",
      scale: "1.1",
      transformOrigin: "100% 0",
    });
  });

  it("clips what is inside it to its box", () => {
    expect(
      declarationsOf(box({ clip: true }), makeStyleContext(ds)).overflow
    ).toBe("hidden");
    expect(
      declarationsOf(box({}), makeStyleContext(ds)).overflow
    ).toBeUndefined();
  });
});

describe("a box's blur behind it", () => {
  const bar = (backdropBlur: string | number): DesignNode => ({
    backdropBlur,
    children: [],
    id: "bar",
    type: "row",
  });

  it("says a token's blur by name and draws it as its variable", () => {
    const blurDs = { ...ds, blurs: [{ name: "blur-md", value: "10px" }] };
    const node = bar("$blur-md");
    expect(declarationsOf(node, makeStyleContext(blurDs)).backdropFilter).toBe(
      "blur($blur-md)"
    );
    expect(nodeStyle(node, makeStyleContext(blurDs)).backdropFilter).toBe(
      "blur(var(--blur-md, 10px))"
    );
  });

  it("draws Tailwind's blurs with their values where the design system lists none of that name", () => {
    const node = bar("$blur-md");
    expect(nodeStyle(node, makeStyleContext(ds)).backdropFilter).toBe(
      "blur(var(--blur-md, 12px))"
    );
    expect(nodeStyle(node, makeStyleContext(null)).backdropFilter).toBe(
      "blur(var(--blur-md, 12px))"
    );
    const ownBlur = { ...ds, blurs: [{ name: "blur-glass", value: "6px" }] };
    expect(nodeStyle(node, makeStyleContext(ownBlur)).backdropFilter).toBe(
      "blur(var(--blur-md, 12px))"
    );
  });

  it("says a length as pixels, and no blur as none", () => {
    const declared = (value: string | number) =>
      declarationsOf(bar(value), makeStyleContext(ds)).backdropFilter;
    expect(declared(10)).toBe("blur(10px)");
    expect(declared("0.5rem")).toBe("blur(0.5rem)");
    expect(declared(0)).toBe("none");
    expect(declared("none")).toBe("none");
    const drawn = nodeStyle(bar(10), makeStyleContext(ds));
    expect(drawn.backdropFilter).toBe("blur(10px)");
    expect(drawn.WebkitBackdropFilter).toBe("blur(10px)");
  });
});

describe("declarationsOf", () => {
  it("says a node's look as CSS, tokens kept by name and pixels as numbers", () => {
    const node: DesignNode = {
      children: [],
      fill: "$color-primary",
      gap: "$spacing-4",
      id: "r",
      padding: { left: 8, top: 4 },
      type: "row",
      width: "hug",
    };
    expect(declarationsOf(node, makeStyleContext(ds, "row"))).toEqual({
      background: "$color-primary",
      display: "flex",
      flexDirection: "row",
      flexGrow: "0",
      flexShrink: "0",
      gap: "$spacing-4",
      paddingLeft: 8,
      paddingTop: 4,
      width: "fit-content",
    });
  });

  it("sets a text in its style, a token's size with the line height it is paired with", () => {
    const node: DesignNode = {
      id: "t",
      role: "heading",
      text: "Two\nlines",
      textStyle: "Title",
      type: "text",
    };
    expect(declarationsOf(node, makeStyleContext(ds))).toEqual({
      fontSize: "$text-lg",
      fontWeight: "700",
      lineHeight: "$text-lg--line-height",
      whiteSpace: "pre-wrap",
    });
  });

  it("keeps a node's own minimum over the one a fill sets", () => {
    const node: DesignNode = {
      children: [],
      id: "g",
      minWidth: 26,
      type: "group",
      width: "fill",
    };
    expect(declarationsOf(node, makeStyleContext(ds, "row"))).toMatchObject({
      flexGrow: "1",
      minWidth: 26,
    });
  });

  it("is what the canvas draws, over what it draws besides", () => {
    const page: DesignNode = { children: [], id: "p", type: "page" };
    const ctx = makeStyleContext(ds);
    expect(declarationsOf(page, ctx).minHeight).toBe("100vh");
    // In its frame, the screen is the frame.
    expect(nodeStyle(page, { ...ctx, screen: "100cqh" })).toEqual({
      ...baseStyle(page),
      display: "flex",
      flexDirection: "column",
      minHeight: "100cqh",
    });
  });
});

describe("a page as its own container", () => {
  it("runs as a row when its direction says so, and as a column otherwise (ADR 0011)", () => {
    const page: DesignNode = { children: [], id: "p", type: "page" };
    const row: DesignNode = { ...page, direction: "row" };
    const ctx = makeStyleContext(ds);
    expect(declarationsOf(row, ctx)).toMatchObject({
      display: "flex",
      flexDirection: "row",
      minHeight: "100vh",
    });
    expect(declarationsOf(page, ctx).flexDirection).toBe("column");
    expect(runsInRow(row, [])).toBe(true);
    expect(runsInRow(page, [])).toBe(false);
  });

  it("is at least as tall as the screen, its own minimum taller only (ADR 0011)", () => {
    const page: DesignNode = {
      children: [],
      id: "p",
      minHeight: 1024,
      type: "page",
    };
    const ctx = makeStyleContext(ds);
    expect(declarationsOf(page, ctx).minHeight).toBe("max(1024px, 100vh)");
    expect(declarationsOf(page, { ...ctx, screen: "100cqh" }).minHeight).toBe(
      "max(1024px, 100cqh)"
    );
    // Any other node's minimum is its own.
    const column: DesignNode = { ...page, type: "column" };
    expect(declarationsOf(column, ctx).minHeight).toBe(1024);
  });

  it("ends at its frame where its own minimum is the window's height (ADR 0008)", () => {
    const page: DesignNode = {
      children: [],
      id: "p",
      minHeight: "50svh",
      type: "page",
    };
    const ctx = makeStyleContext(ds);
    expect(declarationsOf(page, ctx).minHeight).toBe("max(50svh, 100vh)");
    expect(
      declarationsOf(page, { ...ctx, screen: "100cqh", viewport: "frame" })
        .minHeight
    ).toBe("max(50cqh, 100cqh)");
  });

  it("is as tall as the screen when its height fills it, which the code leaves to its parent", () => {
    const page: DesignNode = {
      children: [],
      height: "fill",
      id: "p",
      type: "page",
    };
    const ctx = makeStyleContext(ds);
    expect(declarationsOf(page, ctx).height).toBe("100%");
    expect(declarationsOf(page, { ...ctx, screen: "100cqh" }).height).toBe(
      "100cqh"
    );
  });
});

describe("a viewport length", () => {
  const sidebar: DesignNode = {
    children: [],
    id: "s",
    margin: { top: "$space-10vh" },
    maxHeight: "calc(100dvh - 64px)",
    minHeight: "100vh",
    minWidth: "25vw",
    padding: { top: "2lvh" },
    type: "column",
  };

  it("is the window's in the code, as written", () => {
    expect(declarationsOf(sidebar, makeStyleContext(ds, "row"))).toMatchObject({
      maxHeight: "calc(100dvh - 64px)",
      minHeight: "100vh",
      minWidth: "25vw",
      paddingTop: "2lvh",
    });
  });

  it("is the frame's where the frame is the window, a node's viewport its container (ADR 0008)", () => {
    const ctx = { ...makeStyleContext(ds, "row"), viewport: "frame" } as const;
    expect(declarationsOf(sidebar, ctx)).toMatchObject({
      // A token's name is not a length.
      marginTop: "$space-10vh",
      maxHeight: "calc(100cqh - 64px)",
      minHeight: "100cqh",
      minWidth: "25cqw",
      paddingTop: "2cqh",
    });
  });

  it("is read in any case, `100VH` as `100vh`", () => {
    const shout: DesignNode = {
      children: [],
      id: "s",
      minHeight: "100VH",
      type: "column",
    };
    expect(
      declarationsOf(shout, { ...makeStyleContext(ds), viewport: "frame" })
        .minHeight
    ).toBe("100cqh");
  });

  it("is not read inside a token's name, a dotted one included", () => {
    const spaced: DesignNode = {
      children: [],
      id: "s",
      margin: { top: "$spacing-1.5vh" },
      type: "column",
    };
    expect(
      declarationsOf(spaced, { ...makeStyleContext(ds), viewport: "frame" })
        .marginTop
    ).toBe("$spacing-1.5vh");
  });

  it("leaves a quoted file's path as it is, parentheses and all", () => {
    const hero: DesignNode = {
      children: [],
      fill: 'url("assets/(hero)/100vh.png") center / cover no-repeat',
      id: "h",
      type: "column",
    };
    expect(
      declarationsOf(hero, { ...makeStyleContext(ds), viewport: "frame" })
        .background
    ).toBe('url("assets/(hero)/100vh.png") center / cover no-repeat');
  });

  it("leaves a file's path as it is, an image fill's included", () => {
    const hero: DesignNode = {
      children: [],
      fill: "url(assets/100vh.png) center / cover no-repeat",
      id: "h",
      type: "column",
    };
    expect(
      declarationsOf(hero, { ...makeStyleContext(ds), viewport: "frame" })
        .background
    ).toBe("url(assets/100vh.png) center / cover no-repeat");
  });
});

describe("runsInRow", () => {
  const group: DesignNode = { children: [], id: "g", type: "group" };
  const box = (x: number, y: number) => ({ height: 20, width: 40, x, y });

  it("takes a row's and a column's word for it", () => {
    expect(runsInRow({ ...group, type: "row" }, [])).toBe(true);
    expect(
      runsInRow({ ...group, type: "column" }, [box(0, 0), box(50, 0)])
    ).toBe(false);
  });

  it("reads the rest off where the children are drawn", () => {
    expect(runsInRow(group, [box(0, 0), box(50, 0)])).toBe(true);
    expect(runsInRow(group, [box(0, 0), box(0, 30)])).toBe(false);
    expect(runsInRow(group, [null, box(0, 0), box(50, 2)])).toBe(true);
  });

  it("stacks what it cannot tell", () => {
    expect(runsInRow(group, [box(0, 0)])).toBe(false);
  });
});

describe("pageDefaultsStyle", () => {
  it("draws a canvas's pages in its fill, colour and type, tokens as variables", () => {
    expect(
      pageDefaultsStyle(
        {
          color: "$color-foreground",
          fill: "$color-background",
          font: "$font-sans",
          size: "$text-sm",
        },
        makeStyleContext(null)
      )
    ).toEqual({
      background: "var(--color-background)",
      color: "var(--color-foreground)",
      fontFamily: "var(--font-sans)",
      fontSize: "var(--text-sm)",
      // A Tailwind size brings the line height it is paired with.
      lineHeight: "var(--text-sm--line-height)",
    });
  });

  it("leaves to the stylesheet what the canvas does not say", () => {
    expect(
      pageDefaultsStyle({ theme: "dark" }, makeStyleContext(null))
    ).toEqual({});
  });
});

describe("a box's image fill (ADR 0009)", () => {
  it("is its background, the picture centred and drawn once at its fit, its tokens as variables", () => {
    const fill =
      "linear-gradient(in oklab, $color-scrim, transparent), url(assets/hero.png) center / contain no-repeat";
    const box: DesignNode = { children: [], fill, id: "b", type: "column" };
    expect(declarationsOf(box, makeStyleContext(null)).background).toBe(fill);
    expect(nodeStyle(box, makeStyleContext(null)).background).toBe(
      "linear-gradient(in oklab, var(--color-scrim), transparent), url(assets/hero.png) center / contain no-repeat"
    );
  });
});

describe("a tinted image", () => {
  it("is its file's shape filled with the tint", () => {
    const style = nodeStyle(
      {
        height: 16,
        id: "i",
        src: "assets/icons/check.svg",
        tint: "$color-muted",
        type: "image",
        width: 16,
      },
      makeStyleContext(null)
    );
    expect(style.background).toBe("var(--color-muted)");
    expect(style.maskSize).toBe("contain");
    expect(style.objectFit).toBeUndefined();
    expect(tagOf({ id: "i", src: "x.svg", tint: "red", type: "image" })).toBe(
      "span"
    );
    expect(tagOf({ id: "i", src: "x.png", type: "image" })).toBe("img");
  });
});

describe("a text's case, text wrap and lines", () => {
  const ctx = makeStyleContext(null);
  const text = (fields: Partial<Extract<DesignNode, { type: "text" }>>) =>
    declarationsOf(
      { id: "t", role: "paragraph", text: "A name", type: "text", ...fields },
      ctx
    );

  it("lays capitals or lower case over the words as typed", () => {
    expect(text({ case: "upper" })).toEqual({ textTransform: "uppercase" });
    expect(text({ case: "lower" })).toEqual({ textTransform: "lowercase" });
  });

  it("balances its lines, or keeps them from breaking", () => {
    expect(text({ textWrap: "balance" })).toEqual({ textWrap: "balance" });
    expect(text({ textWrap: "none" })).toEqual({ textWrap: "nowrap" });
    // Its line breaks kept without wrapping: `pre`, which agrees with `nowrap`.
    expect(text({ text: "Two\nlines", textWrap: "none" })).toEqual({
      textWrap: "nowrap",
      whiteSpace: "pre",
    });
    // The spaces the canvas keeps of every text, kept without wrapping too.
    const drawn = nodeStyle(
      { id: "t", role: "paragraph", text: "A", textWrap: "none", type: "text" },
      ctx
    );
    expect(drawn.whiteSpace).toBe("pre");
  });

  it("cuts to one line with an ellipsis, a line break of its words included", () => {
    const oneLine = {
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    };
    expect(text({ lines: 1 })).toEqual(oneLine);
    expect(text({ lines: 1, text: "Two\nlines" })).toEqual(oneLine);
    // One line wins over a text wrap, which would say otherwise.
    expect(text({ lines: 1, textWrap: "balance" })).toEqual(oneLine);
    // And over the spaces the canvas keeps.
    const drawn = nodeStyle(
      { id: "t", lines: 1, role: "paragraph", text: "A", type: "text" },
      ctx
    );
    expect(drawn.whiteSpace).toBe("nowrap");
  });

  it("clamps to two lines or more", () => {
    expect(text({ lines: 3 })).toEqual({
      display: "-webkit-box",
      overflow: "hidden",
      WebkitBoxOrient: "vertical",
      WebkitLineClamp: "3",
    });
  });

  it("stays hidden when clamped: nothing is clamped of a text not shown", () => {
    expect(text({ hidden: true, lines: 2 })).toEqual({ display: "none" });
    expect(text({ hidden: true, lines: 1 }).display).toBe("none");
  });

  it("takes away at a breakpoint what a base sets, each default by what undoes it", () => {
    expect(text({ case: "none" })).toEqual({ textTransform: "none" });
    expect(text({ textWrap: "wrap" })).toEqual({ textWrap: "wrap" });
    const allLines = {
      display: "block",
      overflow: "visible",
      textOverflow: "clip",
      WebkitBoxOrient: "horizontal",
      WebkitLineClamp: "unset",
    };
    expect(text({ lines: "all" })).toEqual({
      ...allLines,
      whiteSpace: "normal",
    });
    // White space back to the text's own: its line breaks kept.
    expect(text({ lines: "all", text: "Two\nlines" })).toEqual({
      ...allLines,
      whiteSpace: "pre-wrap",
    });
    expect(text({ lines: "all", textWrap: "none" })).toEqual({
      ...allLines,
      textWrap: "nowrap",
      whiteSpace: "nowrap",
    });
  });
});

describe("a border side by side (ADR 0009)", () => {
  const ctx = makeStyleContext(ds);
  const box = (border: DesignNode["border"]): DesignNode => ({
    border,
    children: [],
    id: "r",
    type: "row",
  });

  it("draws a border on the sides it names only, each in its own width and colour", () => {
    expect(
      declarationsOf(
        box({
          bottom: { color: "$color-primary", width: 2 },
          style: "dashed",
          top: {},
        }),
        ctx
      )
    ).toMatchObject({
      borderBottomColor: "$color-primary",
      borderBottomStyle: "dashed",
      borderBottomWidth: 2,
      borderTopColor: "currentColor",
      borderTopStyle: "dashed",
      borderTopWidth: 1,
    });
    const drawn = Object.keys(declarationsOf(box({ bottom: {} }), ctx));
    expect(drawn.filter((p) => p.startsWith("border"))).toEqual([
      "borderBottomWidth",
      "borderBottomStyle",
      "borderBottomColor",
    ]);
  });

  it("draws a border on every side as one, as it always has", () => {
    expect(
      declarationsOf(box({ color: "$color-primary", width: 2 }), ctx)
    ).toMatchObject({
      borderColor: "$color-primary",
      borderStyle: "solid",
      borderWidth: 2,
    });
  });
});

describe("a group's placed children (ADR 0009)", () => {
  const badge: DesignNode = {
    id: "badge",
    role: "paragraph",
    text: "New",
    type: "text",
    width: 40,
    x: 120,
    y: -8,
  };
  const title: DesignNode = {
    id: "title",
    role: "paragraph",
    text: "Card",
    type: "text",
  };
  const card: DesignNode = {
    children: [badge, title],
    height: 200,
    id: "card",
    type: "group",
    width: 320,
  };

  it("draws a child with x and y at that point from its group's top left, the group placed relatively at the size it is given", () => {
    expect(declarationsOf(badge, makeStyleContext(ds, "group"))).toEqual({
      left: 120,
      position: "absolute",
      top: -8,
      width: 40,
    });
    expect(declarationsOf(card, makeStyleContext(ds, "column"))).toEqual({
      flexShrink: "0",
      height: 200,
      position: "relative",
      width: 320,
    });
    expect(nodeStyle(badge, makeStyleContext(ds, "group"))).toMatchObject({
      left: "120px",
      position: "absolute",
      top: "-8px",
    });
  });

  it("stacks a child without a position, and leaves a group with none placed as it was", () => {
    expect(declarationsOf(title, makeStyleContext(ds, "group"))).toEqual({});
    const plain = { ...card, children: [title] };
    expect(declarationsOf(plain, makeStyleContext(ds, "column"))).toEqual({
      flexShrink: "0",
      height: 200,
      width: 320,
    });
  });

  it("places a child only in a group: a row, a column, an instance or the canvas lays it out", () => {
    for (const parent of ["row", "column", "block", "free"] as const) {
      expect(
        declarationsOf(badge, makeStyleContext(ds, parent))
      ).not.toHaveProperty("position");
    }
  });
});

describe("where a parent places a child across it", () => {
  const LIMIT = { height: "maxHeight", width: "maxWidth" } as const;
  /** What says the child's size across its parent, and its place there. */
  const across = (
    child: Record<string, unknown>,
    place: ParentPlace,
    axis: "width" | "height" = place.parent === "row" ? "height" : "width"
  ) => {
    const node = { children: [], id: "c", type: "column", ...child };
    const said = declarationsOf(node as unknown as DesignNode, {
      ...makeStyleContext(ds),
      ...place,
    });
    return [said[axis], said.alignSelf, said[LIMIT[axis]]];
  };

  it.each([
    [undefined, "flex-start"],
    ["stretch", "flex-start"],
    ["start", undefined],
    ["center", undefined],
    ["end", undefined],
    ["baseline", undefined],
  ] as const)(
    "leaves a hugging child to a parent whose alignment is %s",
    (set, self) => {
      const column = { across: set, parent: "column" } as const;
      const row = { across: set, parent: "row" } as const;
      expect(across({ width: "hug" }, column)).toEqual([
        "fit-content",
        self,
        undefined,
      ]);
      expect(across({ height: "hug" }, row)).toEqual([
        "fit-content",
        self,
        undefined,
      ]);
    }
  );

  it.each([
    undefined,
    "stretch",
    "start",
    "center",
    "end",
    "baseline",
  ] as const)("stretches a filling child without a maximum under %s", (set) => {
    expect(
      across({ width: "fill" }, { across: set, parent: "column" })
    ).toEqual([undefined, "stretch", undefined]);
    expect(
      across({ height: "fill" }, { across: set, parent: "row", tall: true })
    ).toEqual([undefined, "stretch", undefined]);
    // A maximum along the other axis is not one across the parent.
    expect(
      across(
        { maxHeight: 80, width: "fill" },
        { across: set, parent: "column" }
      )
    ).toEqual([undefined, "stretch", undefined]);
  });

  it.each([
    [undefined, undefined, "stretch"],
    ["stretch", undefined, "stretch"],
    ["start", undefined, "stretch"],
    ["baseline", undefined, "stretch"],
    ["center", "100%", undefined],
    ["end", "100%", undefined],
  ] as const)(
    "has a filling child with a maximum placed by a parent whose alignment is %s",
    (set, size, self) => {
      expect(
        across(
          { maxWidth: 768, width: "fill" },
          { across: set, parent: "column" }
        )
      ).toEqual([size, self, 768]);
      expect(
        across(
          { height: "fill", maxHeight: 80 },
          { across: set, parent: "row", tall: true }
        )
      ).toEqual([size, self, 80]);
    }
  );

  it("takes a filling child's margins off the width its maximum bounds", () => {
    const parent = { across: "center", parent: "column" } as const;
    const width = (margin: unknown) =>
      across({ margin, maxWidth: 768, width: "fill" }, parent)[0];
    expect(width(16)).toBe("calc(100% - 32px)");
    expect(width({ left: 16, right: 8, top: 40 })).toBe("calc(100% - 24px)");
    expect(width({ top: 40 })).toBe("100%");
    expect(width({ left: "$spacing-4", right: 8 })).toBe(
      "calc(100% - 8px - calc(var(--spacing, 0.25rem) * 4))"
    );
    // Written as CSS writes several sides at once.
    expect(width("8px 16px")).toBe("calc(100% - 16px - 16px)");
    expect(width("1px 2px 3px 4px")).toBe("calc(100% - 4px - 2px)");
    // A zero needs no unit as a margin, and is no length in a sum.
    expect(width("8px 0")).toBe("100%");
    expect(width({ left: "0", right: 8 })).toBe("calc(100% - 8px)");
    expect(width({ left: "10%" })).toBe("calc(100% - 10%)");
    // One that takes the free room places the child itself.
    expect(width({ left: "auto" })).toBeUndefined();
    expect(width("0 auto")).toBeUndefined();
  });

  it("stretches a filling child whose margin above or below is a share of its parent's width", () => {
    const height = (margin: unknown) =>
      across(
        { height: "fill", margin, maxHeight: 80 },
        { across: "center", parent: "row", tall: true }
      ).slice(0, 2);
    expect(height({ top: "10%" })).toEqual([undefined, "stretch"]);
    expect(height("calc(10% + 4px) 0")).toEqual([undefined, "stretch"]);
    expect(height({ left: "10%", top: 8 })).toEqual([
      "calc(100% - 8px)",
      undefined,
    ]);
  });

  it("stretches a filling child with a maximum where a share of the parent is not the room it has", () => {
    const child = {
      height: "fill",
      maxHeight: 80,
      maxWidth: 80,
      width: "fill",
    };
    // A row whose height follows its content, and the lines of a parent that wraps.
    expect(across(child, { across: "center", parent: "row" })).toEqual([
      undefined,
      "stretch",
      80,
    ]);
    for (const parent of ["row", "column"] as const) {
      expect(
        across(child, { across: "center", parent, tall: true, wraps: true })
      ).toEqual([undefined, "stretch", 80]);
    }
  });
});

describe("placeOf", () => {
  const stack = (fields: Record<string, unknown>) =>
    ({
      children: [],
      id: "p",
      type: "row",
      ...fields,
    }) as unknown as DesignNode;
  const free: ParentPlace = { parent: "free" };
  const tall = (fields: Record<string, unknown>, own: ParentPlace) =>
    placeOf(stack(fields), own).tall === true;

  it("says how a parent lays out, aligns and wraps its children", () => {
    expect(
      placeOf(stack({ crossAlign: "center", height: 80, wrap: true }), free)
    ).toEqual({ across: "center", parent: "row", tall: true, wraps: true });
    expect(placeOf(stack({ type: "column" }), free)).toEqual({
      parent: "column",
    });
  });

  it("knows a height set, a page's that fills its screen, and one a parent gives", () => {
    expect(tall({ height: 80 }, free)).toBe(true);
    expect(tall({ height: "fill", type: "page" }, free)).toBe(true);
    // Stretched across a row, set to or not; grown in a column, or whole in a group, of a
    // height of its own.
    expect(tall({ height: "fill" }, { parent: "row" })).toBe(true);
    expect(tall({}, { parent: "row" })).toBe(true);
    expect(tall({}, { across: "stretch", parent: "row" })).toBe(true);
    expect(tall({ height: "fill" }, { parent: "column", tall: true })).toBe(
      true
    );
    expect(tall({ height: "fill" }, { parent: "group", tall: true })).toBe(
      true
    );
  });

  it("knows none where the height follows the content", () => {
    expect(tall({ height: "hug" }, { parent: "row", tall: true })).toBe(false);
    expect(tall({ minHeight: 80, type: "page" }, free)).toBe(false);
    expect(tall({}, { parent: "column", tall: true })).toBe(false);
    expect(tall({}, { across: "center", parent: "row", tall: true })).toBe(
      false
    );
    expect(tall({}, { parent: "row", wraps: true })).toBe(false);
    expect(tall({ height: "fill" }, { parent: "row", wraps: true })).toBe(
      false
    );
    expect(tall({ height: "fill" }, { parent: "column" })).toBe(false);
    expect(tall({ height: "fill" }, { parent: "group" })).toBe(false);
    expect(tall({ height: "fill" }, { parent: "block" })).toBe(false);
  });

  it("knows none in a row where a margin above or below takes the room", () => {
    expect(tall({ margin: { top: "auto" } }, { parent: "row" })).toBe(false);
    expect(tall({ margin: { left: "auto", top: 8 } }, { parent: "row" })).toBe(
      true
    );
  });
});
