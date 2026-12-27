import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import { tailwindClassReader } from "@ultrapaint/style-tailwind-v4/class-reader";
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { convertHtml } from "./convert.ts";

/** The components whose control a page may hide, or mirror, under what it draws. */
const CONTROL_RE = /Checkbox|RadioGroup|Select|Switch/;
const base = emptyDesignSystem();
const ds: DesignSystem = {
  ...base,
  colors: [
    {
      name: "Semantic",
      tokens: [
        { name: "color-primary", value: "#2b7fff" },
        { name: "color-ink", value: "#111111" },
      ],
    },
  ],
  radius: [{ name: "radius-lg", value: "0.5rem" }],
};

/** Pasted markup as layers, ids counted from 1 so a test can name them. */
const paste = (
  html: string,
  designSystem: DesignSystem | null = ds,
  has: (component: string) => boolean = () => true
) => {
  const document = new new Window().DOMParser().parseFromString(
    html,
    "text/html"
  ) as unknown as Document;
  let n = 0;
  return convertHtml(document, {
    classes: tailwindClassReader(designSystem),
    designSystem,
    has,
    next: (prefix = "n") => {
      n += 1;
      return `${prefix}_${n}`;
    },
  });
};

/** The kinds of warnings and how many of each. */
const warned = (html: string) =>
  Object.fromEntries(paste(html).warnings.map((w) => [w.kind, w.count]));

describe("pasting HTML as layers", () => {
  it("turns a vertical flex with a heading, a paragraph and an image into a column of them", () => {
    expect(
      paste(`<div class="flex flex-col gap-4 p-6">
        <h2>Pricing</h2>
        <p>Pay as you go.</p>
        <img src="https://example.com/hero.png" alt="A hero">
      </div>`)
    ).toEqual({
      nodes: [
        {
          children: [
            {
              id: "t_1",
              level: 2,
              role: "heading",
              text: "Pricing",
              type: "text",
            },
            {
              id: "t_2",
              role: "paragraph",
              text: "Pay as you go.",
              type: "text",
            },
            {
              alt: "A hero",
              id: "img_3",
              src: "https://example.com/hero.png",
              type: "image",
            },
          ],
          gap: "$spacing-4",
          id: "c_4",
          padding: "$spacing-6",
          type: "column",
        },
      ],
      warnings: [],
    });
  });

  it("turns a horizontal flex into a row with its gap, alignment and wrap", () => {
    const [row] = paste(
      `<nav style="display: flex; gap: 12px; justify-content: space-between; align-items: center; flex-wrap: wrap"><a>Home</a><a>Docs</a></nav>`
    ).nodes;
    expect(row).toMatchObject({
      align: "between",
      children: [{ text: "Home" }, { text: "Docs" }],
      crossAlign: "center",
      gap: "$spacing-3",
      type: "row",
      wrap: true,
    });
  });

  it("reads the whole of a parent that centres, but for the child's own margins, as filling it", () => {
    const kid = (classes: string) =>
      paste(
        `<div class="flex flex-col items-center"><div class="flex max-w-192 ${classes}"><p>Hi</p></div></div>`
      );
    const gutter = (value: string, classes: string) =>
      paste(
        `<div class="flex flex-col items-center"><div class="flex max-w-192 ${classes}"><p>Hi</p></div></div>`,
        {
          ...ds,
          spacing: {
            ...ds.spacing,
            tokens: [{ name: "spacing-gutter", value }],
          },
        }
      );
    expect(kid("w-full")).toMatchObject({
      nodes: [
        {
          children: [{ maxWidth: "$spacing-192", width: "fill" }],
          crossAlign: "center",
        },
      ],
      warnings: [],
    });
    for (const classes of [
      "mx-4 w-[calc(100%_-_32px)]",
      "mr-2 ml-4 w-[calc(100%_-_8px_-_calc(var(--spacing,_0.25rem)_*_4))]",
    ]) {
      expect(kid(classes)).toMatchObject({
        nodes: [{ children: [{ width: "fill" }] }],
        warnings: [],
      });
    }
    // A margin the design system names, one side or two, whatever its length is.
    for (const value of ["18px", "clamp(8px, 2vw, 24px)"]) {
      const token = `var(--spacing-gutter,_${value.replaceAll(" ", "_")})`;
      for (const classes of [
        `mx-gutter w-[calc(100%_-_${token}_-_${token})]`,
        `ml-gutter w-[calc(100%_-_${token})]`,
      ]) {
        expect(gutter(value, classes)).toMatchObject({
          nodes: [{ children: [{ width: "fill" }] }],
          warnings: [],
        });
      }
      expect(
        gutter(value, `ml-gutter w-[calc(100%_-_${token}_-_${token})]`).warnings
      ).toEqual([expect.objectContaining({ kind: "size" })]);
    }
    // Less than the room its margins leave is not filling it.
    expect(kid("mx-4 w-[calc(100%_-_80px)]").warnings).toEqual([
      expect.objectContaining({ kind: "size" }),
    ]);
  });

  it("makes each child of a flex an item of its own, with its own look", () => {
    expect(
      paste(
        `<div class="flex gap-3"><a class="rounded-lg bg-primary px-4 py-2">Buy</a> <a class="border">Learn</a></div>`
      ).nodes
    ).toMatchObject([
      {
        children: [
          { fill: "$color-primary", radius: "$radius-lg", text: "Buy" },
          { border: { style: "solid", width: 1 }, text: "Learn" },
        ],
        type: "row",
      },
    ]);
  });

  it("puts an inline element whose display is a block on a line of its own", () => {
    expect(
      paste(
        `<div><span class="block">Title</span><span class="block">Sub</span></div>`
      ).nodes
    ).toMatchObject([{ children: [{ text: "Title" }, { text: "Sub" }] }]);
  });

  it("lays a grid's rows out as a column with its gap, and says so", () => {
    const { nodes, warnings } = paste(
      `<div class="grid gap-4"><p>One</p><p>Two</p></div>`
    );
    expect(nodes).toMatchObject([{ gap: "$spacing-4", type: "column" }]);
    expect(warnings).toEqual([expect.objectContaining({ kind: "grid" })]);
  });

  it("turns a block of blocks into a column", () => {
    expect(
      paste("<section><div>One</div><div>Two</div></section>").nodes
    ).toMatchObject([
      {
        children: [{ text: "One" }, { text: "Two" }],
        type: "column",
      },
    ]);
  });

  it("places children that are all positioned absolutely in a group at their left and top in px, in their order, the group at its size (ADR 0009)", () => {
    const { nodes, warnings } =
      paste(`<div class="relative w-[320px] h-[200px]">
      <span class="absolute left-[120px] top-[10px]">Right</span>
      <span style="position: absolute; left: 10px; top: 10px">Left</span>
      <span class="absolute left-4 top-[80px]">Below</span>
    </div>`);
    expect(nodes).toMatchObject([
      {
        children: [
          { text: "Right", x: 120, y: 10 },
          { text: "Left", x: 10, y: 10 },
          { text: "Below", x: 16, y: 80 },
        ],
        height: 200,
        type: "group",
        width: 320,
      },
    ]);
    expect(warnings).toEqual([]);
  });

  it("places a position in another unit, or from the right or the bottom, at the group's top left, and says so", () => {
    const { nodes, warnings } = paste(`<div class="relative h-[200px]">
      <span class="absolute left-[50%] top-[10px]">Half</span>
      <span class="absolute right-2 bottom-2">Corner</span>
    </div>`);
    expect(nodes).toMatchObject([
      {
        children: [
          { text: "Half", x: 0, y: 10 },
          { text: "Corner", x: 0, y: 0 },
        ],
        type: "group",
      },
    ]);
    expect(warnings).toEqual([
      expect.objectContaining({ count: 2, kind: "position" }),
    ]);
  });

  it("warns of a child positioned absolutely among others, which goes in the flow", () => {
    const { nodes, warnings } = paste(
      `<div class="relative p-4"><h3>Plan</h3><span class="absolute top-2 right-2">New</span></div>`
    );
    expect(nodes).toMatchObject([
      { children: [{ text: "Plan" }, { text: "New" }], type: "column" },
    ]);
    expect(warnings).toEqual([
      expect.objectContaining({ count: 1, kind: "inFlow" }),
    ]);
  });

  it("lets the inline style win over a class for the same field", () => {
    const [text] = paste(
      `<p class="p-4 bg-primary text-white" style="padding-left: 13px; background-color: #ff0000">Hi</p>`
    ).nodes;
    expect(text).toMatchObject({
      color: "#fff",
      fill: "#ff0000",
      padding: {
        bottom: "$spacing-4",
        left: 13,
        right: "$spacing-4",
        top: "$spacing-4",
      },
    });
  });

  it("writes a value the design system has a token for as the first token that holds it", () => {
    const [text] = paste(
      `<p style="color: rgb(43, 127, 255); background: #111; border-radius: 8px; padding: 16px; margin-top: 13px">Hi</p>`
    ).nodes;
    expect(text).toMatchObject({
      color: "$color-primary",
      fill: "$color-ink",
      margin: { top: 13 },
      padding: "$spacing-4",
      radius: "$radius-lg",
    });
  });

  it("keeps a border on some sides only, and does not warn of it (ADR 0009)", () => {
    const html = `<div style="border-bottom: 1px solid #e5e5e5"><p>Row</p></div>`;
    expect(paste(html).nodes).toMatchObject([
      { border: { bottom: { color: "#e5e5e5", width: 1 }, style: "solid" } },
    ]);
    expect(paste(html).nodes[0]?.border).not.toHaveProperty("top");
    expect(warned(html)).toEqual({});
  });

  it("reads Tailwind's border classes of a side or an axis, the colour on every side", () => {
    const [list] = paste(
      `<div><div class="border-b border-primary"><p>Row</p></div><div class="border-x-2 border-l-[#ff0000]"><p>Tab</p></div></div>`
    ).nodes;
    const [row, tab] = list && "children" in list ? (list.children ?? []) : [];
    expect(row?.border).toEqual({
      bottom: { color: "$color-primary", width: 1 },
      style: "solid",
    });
    expect(tab?.border).toEqual({
      left: { color: "#ff0000", width: 2 },
      right: { width: 2 },
      style: "solid",
    });
  });

  it("draws no border where a width is given without a line, as a browser does", () => {
    const [box] = paste(
      `<div style="border-bottom-width: 2px"><p>Row</p></div>`
    ).nodes;
    expect(box?.border).toBeUndefined();
    const [classed] = paste(`<div class="border-b-2"><p>Row</p></div>`).nodes;
    expect(classed?.border).toEqual({ bottom: { width: 2 }, style: "solid" });
  });

  it("still warns of a border whose sides have different styles", () => {
    expect(
      warned(
        `<div style="border-top: 1px dashed #ff0000; border-bottom: 1px solid #ff0000"><p>Row</p></div>`
      )
    ).toEqual({ borderSides: 1 });
  });

  it("writes a fill copied from a browser, in rgb(), as the token that holds it", () => {
    const [text] = paste(
      `<p style="background-color: rgb(43, 127, 255)">Hi</p>`
    ).nodes;
    expect(text).toMatchObject({ fill: "$color-primary" });
  });

  it("keeps a value with no token as it is", () => {
    const [text] = paste(
      `<p style="color: #abcdef; border-radius: 3px">Hi</p>`
    ).nodes;
    expect(text).toMatchObject({ color: "#abcdef", radius: 3 });
  });

  it("gives a text the settings it inherits, a heading its level", () => {
    expect(
      paste(
        `<div class="text-primary font-bold text-center"><h3>Title</h3><span>Note</span></div>`
      ).nodes
    ).toMatchObject([
      {
        children: [
          {
            align: "center",
            color: "$color-primary",
            level: 3,
            role: "heading",
            weight: 700,
          },
          { color: "$color-primary", role: "paragraph", text: "Note" },
        ],
      },
    ]);
  });

  it("keeps an inline link and an underline as runs of one text, and warns of neither (ADR 0009)", () => {
    const { nodes, warnings } = paste(
      `<p>By signing up  you accept the <a href="/terms">terms</a> and <u>rules</u>, <span style="text-decoration: underline">read</span> <span class="underline">them</span>.</p>`
    );
    expect(nodes).toEqual([
      {
        id: "t_1",
        role: "paragraph",
        runs: [
          { text: "By signing up you accept the " },
          { link: "/terms", text: "terms" },
          { text: " and " },
          { text: "rules", underline: true },
          { text: ", " },
          { text: "read", underline: true },
          { text: " " },
          { text: "them", underline: true },
          { text: "." },
        ],
        text: "By signing up you accept the terms and rules, read them.",
        type: "text",
      },
    ]);
    expect(warnings).toEqual([]);
  });

  it("keeps the underline of the text's own element as a run of all its words", () => {
    expect(
      paste(`<p class="underline">Read the terms</p>`).nodes
    ).toMatchObject([{ runs: [{ text: "Read the terms", underline: true }] }]);
  });

  it("leaves out a non-breaking space at either end of a text's words", () => {
    expect(paste("<p>&nbsp;Hi there&nbsp;</p>").nodes).toMatchObject([
      { text: "Hi there" },
    ]);
  });

  it("still flattens a bold or an italic into its text, and says so, keeping a link beside it", () => {
    const { nodes, warnings } = paste(
      "<p>Read the <a href='/docs'>docs</a>,<br> <strong>now</strong>.</p>"
    );
    expect(nodes).toMatchObject([
      {
        runs: [
          { text: "Read the " },
          { link: "/docs", text: "docs" },
          { text: ",\nnow." },
        ],
        text: "Read the docs,\nnow.",
      },
    ]);
    expect(warnings).toEqual([expect.objectContaining({ kind: "inline" })]);
  });

  it("counts the classes of an inline element flattened into a text", () => {
    const { nodes, warnings } = paste(
      `<p>Price <span style="color: #f00" class="md:text-xl foo">$9</span></p>`
    );
    expect(nodes).toMatchObject([{ text: "Price $9" }]);
    expect(Object.fromEntries(warnings.map((w) => [w.kind, w.count]))).toEqual({
      inline: 1,
      unread: 1,
      variant: 1,
    });
  });

  it("leaves out the words of an inline element not shown, or shown to screen readers alone", () => {
    expect(
      paste(
        `<p>Visible <span class="hidden">A</span><span style="display:none">B</span><span class="sr-only">C</span></p>`
      ).nodes
    ).toMatchObject([{ text: "Visible" }]);
  });

  it("keeps an image's address and alt as they are", () => {
    expect(paste(`<img src="/logo.svg" alt="Logo" width="40">`).nodes).toEqual([
      { alt: "Logo", id: "img_1", src: "/logo.svg", type: "image", width: 40 },
    ]);
  });

  it("leaves out an SVG and says so", () => {
    expect(warned("<div><svg></svg><p>x</p></div>")).toEqual({ svg: 1 });
  });

  it("leaves out an image held in the markup and says so", () => {
    expect(
      warned(`<div><img src="data:image/png;base64,AA"><p>x</p></div>`)
    ).toEqual({ dataImage: 1 });
  });

  it("counts a class with a variant as not read", () => {
    expect(warned(`<p class="md:p-4 hover:bg-primary">x</p>`)).toEqual({
      variant: 2,
    });
  });

  it("drops scripts, stylesheets, comments and what is not shown, without a word", () => {
    expect(
      paste(`<style>p { color: red }</style><script>alert(1)</script><!-- note -->
        <p hidden>Gone</p><p class="hidden">Gone</p><p style="display:none">Gone</p><p>Kept</p>`)
    ).toEqual({
      nodes: [{ id: "t_1", role: "paragraph", text: "Kept", type: "text" }],
      warnings: [],
    });
  });

  it("counts the classes it does not read, as a page's stylesheet would have set them", () => {
    expect(
      warned(`<div class="card shadow-glow"><p class="lead">x</p></div>`)
    ).toEqual({
      unread: 3,
    });
  });

  it("warns of a size it cannot hold, a percentage", () => {
    const { nodes, warnings } = paste(`<p style="width: 50%">x</p>`);
    expect(nodes).toEqual([
      { id: "t_1", role: "paragraph", text: "x", type: "text" },
    ]);
    expect(warnings).toEqual([expect.objectContaining({ kind: "size" })]);
  });

  it("pastes nothing from markup in which nothing could be carried, and says why", () => {
    expect(paste("<svg><text>Logo</text></svg>")).toEqual({
      nodes: [],
      warnings: [expect.objectContaining({ count: 1, kind: "svg" })],
    });
  });

  it("draws an inline SVG as a vector", () => {
    const { nodes, warnings } = paste(
      `<svg width="16" height="16" viewBox="0 0 16 16"><path d="M0 0H16V16Z" fill="#111"/></svg>`
    );
    expect(warnings).toEqual([]);
    expect(nodes).toMatchObject([
      {
        fill: "#111",
        height: 16,
        paths: [{ d: "M0 0L16 0L16 16Z" }],
        type: "vector",
        viewBox: "0 0 16 16",
        width: 16,
      },
    ]);
  });

  /** The vectors pasted for icons in a row of coloured text, each given its attributes. */
  const icons = (...attributes: string[]) => {
    const drawn = attributes.map(
      (said) => `<svg viewBox="0 0 16 16" ${said}><path d="M0 0H16V16Z"/></svg>`
    );
    const [row] = paste(
      `<div class="flex text-primary">${drawn.join("")}</div>`
    ).nodes;
    return row && "children" in row ? row.children : [];
  };

  it("draws an icon in the colour of the text around it, as a token where it has one", () => {
    expect(
      icons(
        'fill="none" stroke="currentColor"',
        'fill="currentColor" class="text-ink"',
        'fill="currentColor" style="color: #123456"',
        'fill="currentColor" color="#123456"',
        'fill="currentColor" class="text-current"',
        'fill="currentColor" class="text-inherit"'
      )
    ).toMatchObject([
      { fill: "none", stroke: "$color-primary" },
      { fill: "$color-ink" },
      { fill: "#123456" },
      { fill: "#123456" },
      { fill: "$color-primary" },
      { fill: "$color-primary" },
    ]);
  });

  it("leaves an icon the page's own text colour where the markup says none", () => {
    expect(
      paste(
        `<svg fill="currentColor" viewBox="0 0 16 16"><path d="M0 0H16V16Z"/></svg>`
      ).nodes
    ).toMatchObject([{ fill: "currentColor" }]);
  });

  it("fills an icon a class it cannot read may colour with the text's colour, and one with none black", () => {
    expect(icons('class="icon"', "")).toMatchObject([
      { fill: "$color-primary" },
      { fill: "#000000" },
    ]);
    expect(
      paste(
        `<svg class="logo" viewBox="0 0 16 16"><path fill="#f00" d="M0 0H16V16Z"/><path d="M0 0H8V8Z"/></svg>`
      ).nodes
    ).toMatchObject([{ paths: [{ fill: "#f00" }, { fill: "#000000" }] }]);
  });

  it("names a token by its variable where a see-through icon mixes its colour", () => {
    expect(icons('stroke="currentColor" stroke-opacity="0.5"')).toMatchObject([
      { stroke: "color-mix(in srgb, var(--color-primary) 50%, transparent)" },
    ]);
  });

  it("gives an SVG the opacity its style says once", () => {
    expect(
      icons(
        'fill="#123456" style="opacity: 0.5"',
        'fill="#123456" opacity="0.5"'
      )
    ).toMatchObject([
      { fill: "#123456", opacity: 0.5 },
      { fill: "color-mix(in srgb, #123456 50%, transparent)" },
    ]);
  });

  it("reads an SVG's classes for its paint, on it, on its shapes and around it", () => {
    expect(
      paste(
        `<svg class="fill-none stroke-primary stroke-[0.125rem]" viewBox="0 0 16 16" fill="#f00"><path d="M0 0H16V16Z"/><path class="fill-[#111111]" fill="#0f0" d="M0 0H8V8Z"/></svg>`
      )
    ).toMatchObject({
      nodes: [
        {
          paths: [{ fill: "none" }, { fill: "$color-ink" }],
          stroke: "$color-primary",
          strokeWidth: 2,
        },
      ],
      warnings: [],
    });
    expect(
      paste(
        `<div class="fill-primary"><svg viewBox="0 0 16 16"><path d="M0 0H16V16Z"/></svg></div>`
      ).nodes
    ).toMatchObject([{ children: [{ fill: "$color-primary" }] }]);
  });

  it("counts the classes of an SVG's shapes it cannot read", () => {
    expect(
      warned(
        `<svg viewBox="0 0 16 16"><path class="hover:fill-white weird" d="M0 0H16V16Z"/></svg>`
      )
    ).toEqual({ unread: 1, variant: 1 });
  });

  describe("an SVG's size", () => {
    const sized = (attributes: string, shapes = '<path d="M0 0H24V12Z"/>') =>
      paste(`<svg viewBox="0 0 24 12" ${attributes}>${shapes}</svg>`);
    const own = 'width="24" height="12"';

    it("is its style's, over its own width and height", () => {
      expect(sized(`${own} class="h-4 w-8"`).nodes).toMatchObject([
        { height: 16, width: 32 },
      ]);
      expect(sized(`${own} style="width: 48px"`).nodes).toMatchObject([
        { height: 12, width: 48 },
      ]);
    });

    it("follows on an auto axis what the other says", () => {
      const wide = [{ height: 24, width: 48 }];
      expect(sized(`${own} class="h-6 w-auto"`).nodes).toMatchObject(wide);
      expect(sized('class="h-6"').nodes).toMatchObject(wide);
      expect(sized(`${own} class="size-auto"`).nodes).toMatchObject([
        { height: 12, width: 24 },
      ]);
    });

    it("fills its room on both axes or says it does not", () => {
      expect(sized(`${own} class="size-full"`)).toMatchObject({
        nodes: [{ height: "fill", width: "fill" }],
        warnings: [],
      });
      expect(sized(`${own} class="w-full h-auto"`)).toMatchObject({
        nodes: [{ height: 12, width: 24 }],
        warnings: [{ kind: "size" }],
      });
    });

    it("scales its strokes and its parts with it", () => {
      expect(
        sized(`${own} class="h-6 w-12" stroke="#111" stroke-width="1.5"`).nodes
      ).toMatchObject([{ strokeWidth: 3 }]);
      expect(
        sized(
          `${own} class="h-6 w-12"`,
          '<g><path d="M0 0H12V12Z"/></g><g><path d="M12 0H24V12Z"/></g>'
        ).nodes
      ).toMatchObject([
        {
          children: [
            { height: 24, width: 24, x: 0 },
            { height: 24, width: 24, x: 24 },
          ],
          height: 24,
          width: 48,
        },
      ]);
    });
  });

  it("leaves an SVG's background and corners out of its paint", () => {
    const [node] = paste(
      `<svg class="rounded-lg bg-primary" viewBox="0 0 16 16"><path fill="#111" d="M0 0H16V16Z"/><path fill="#222" d="M0 0H8V8Z"/></svg>`
    ).nodes;
    expect(node).not.toHaveProperty("fill");
    expect(node).not.toHaveProperty("radius");
  });

  it("gives a text set to the current colour the one around it", () => {
    expect(
      paste(`<div class="text-primary"><p class="text-current">x</p></div>`)
        .nodes
    ).toMatchObject([{ children: [{ color: "$color-primary" }] }]);
  });

  it("keeps a button's look and says its behaviour is not carried", () => {
    const { nodes, warnings } = paste(
      `<button class="rounded-lg bg-primary px-4 py-2 text-white">Buy</button>`
    );
    expect(nodes).toMatchObject([
      { fill: "$color-primary", radius: "$radius-lg", text: "Buy" },
    ]);
    expect(warnings).toEqual([expect.objectContaining({ kind: "button" })]);
  });
});

describe("saying what was not carried", () => {
  it("says a kind once, with how often when it was met more than once", () => {
    expect(
      paste(
        `<p class="card">x</p><p class="lead tight">y</p><div class="grid"><p>z</p></div>`
      ).warnings
    ).toEqual([
      { count: 3, kind: "unread", text: "3 classes not read" },
      { count: 1, kind: "grid", text: "a grid laid out as a column" },
    ]);
  });
});

describe("markup a review found the rules misread", () => {
  it("reads a tag named after a property of every object as any unknown element", () => {
    expect(paste("<constructor>x</constructor>").nodes).toMatchObject([
      { text: "x" },
    ]);
  });

  it("drops a hidden SVG or control without a word, even as a flex's item", () => {
    expect(
      warned(
        `<div class="flex"><svg hidden></svg><input class="hidden"><p>x</p></div>`
      )
    ).toEqual({});
  });

  it("pastes nothing from a hidden body, and gives a shown one's text settings to its children", () => {
    expect(paste("<body hidden><p>x</p></body>").nodes).toEqual([]);
    expect(
      paste(`<body style="color: #abcdef"><p>x</p></body>`).nodes
    ).toMatchObject([{ color: "#abcdef" }]);
  });

  it("keeps a line height in pixels as pixels, and a multiple as a number", () => {
    expect(
      paste(
        `<p style="line-height: 24px">a</p><p style="line-height: 1.5">b</p>`
      ).nodes
    ).toMatchObject([{ lineHeight: "24px" }, { lineHeight: 1.5 }]);
  });

  it("lets an inline reset take back what a class set", () => {
    const [text] = paste(
      `<p class="p-4" style="padding-left: initial">x</p>`
    ).nodes;
    expect(text).toMatchObject({
      padding: {
        bottom: "$spacing-4",
        right: "$spacing-4",
        top: "$spacing-4",
      },
    });
    expect((text as { padding: object }).padding).not.toHaveProperty("left");
  });

  it("sets a text setting reset inline back to where it starts, not to what it inherits", () => {
    expect(
      paste(
        `<div class="font-bold"><p style="font-weight: initial">a</p><p style="font-weight: inherit">b</p><p style="font-weight: revert">c</p></div>`
      ).nodes
    ).toMatchObject([
      { children: [{ weight: 400 }, { weight: 700 }, { weight: 700 }] },
    ]);
  });

  it("keeps a multiple of the size of 4 or more as a multiple", () => {
    expect(
      paste(`<p style="line-height: 24">a</p><p style="line-height: 2">b</p>`)
        .nodes
    ).toMatchObject([{ lineHeight: "24" }, { lineHeight: 2 }]);
  });

  it("keeps a class's gradient under an inline colour, as the cascade meets them field by field", () => {
    expect(
      paste(
        `<p class="bg-[linear-gradient(90deg,red,blue)]" style="background-color: #abcdef">x</p>`
      ).nodes
    ).toMatchObject([{ fill: "linear-gradient(90deg,red,blue), #abcdef" }]);
  });

  it("keeps an explicit size across a flex row when the child stretches", () => {
    expect(
      paste(
        `<div class="flex"><p class="self-stretch h-[40px]">a</p><p class="self-stretch">b</p></div>`
      ).nodes
    ).toMatchObject([{ children: [{ height: 40 }, { height: "fill" }] }]);
  });

  it("keeps a maximum of 0", () => {
    expect(
      paste(`<p style="max-width: 0px; min-width: 0px">x</p>`).nodes
    ).toEqual([
      { id: "t_1", maxWidth: 0, role: "paragraph", text: "x", type: "text" },
    ]);
  });
});

/** The one layer some markup pastes as, its id left out. */
const layer = (html: string) => {
  const [first, ...rest] = paste(html).nodes;
  if (!first || rest.length > 0) {
    throw new Error(`not one layer: ${html}`);
  }
  const { id: _id, ...node } = first;
  return node;
};

const instance = (component: string, props: object, rest: object = {}) => ({
  component,
  from: "@ultrapaint/system",
  props,
  type: "instance",
  ...rest,
});

describe("a form control HTML names for a system component", () => {
  it.each([
    [
      "a range as a Slider",
      `<input type="range" min="10" max="50" step="5" value="20">`,
      instance("Slider", { max: 50, min: 10, step: 5, value: 20 }),
    ],
    [
      "a range without a value as one half way, on its step",
      `<input type="range" min="0" max="5">`,
      instance("Slider", { max: 5, min: 0, value: 3 }),
    ],
    [
      "a range's value within its ends",
      `<input type="range" max="5" value="9">`,
      instance("Slider", { max: 5, value: 5 }),
    ],
    [
      "a range's value on the step nearest to it",
      `<input type="range" max="10" step="4" value="5">`,
      instance("Slider", { max: 10, step: 4, value: 4 }),
    ],
    [
      "a range's value on the last step it has room for",
      `<input type="range" max="10" step="4" value="10">`,
      instance("Slider", { max: 10, step: 4, value: 8 }),
    ],
    [
      "a range's value on a step of a fraction",
      `<input type="range" max="1" step="0.1" value="0.3">`,
      instance("Slider", { max: 1, step: 0.1, value: 0.3 }),
    ],
    [
      "a range of any value as one of a hundred steps, half way without a value",
      `<input type="range" max="1" step="any">`,
      instance("Slider", { max: 1, step: 0.01, value: 0.5 }),
    ],
    [
      "a control in a disabled fieldset as a disabled one",
      `<fieldset disabled><input type="password"></fieldset>`,
      {
        children: [
          {
            ...instance("PasswordInput", { disabled: true }),
            id: expect.any(String),
          },
        ],
        type: "column",
      },
    ],
    [
      "a number as a NumberInput",
      `<input type="number" min="0" max="9" step="any" value="2" placeholder="Guests">`,
      instance("NumberInput", {
        max: 9,
        min: 0,
        placeholder: "Guests",
        value: 2,
      }),
    ],
    [
      "a file as a FileInput",
      `<input type="file" accept="image/*" multiple>`,
      instance("FileInput", { accept: "image/*", multiple: true }),
    ],
    [
      "a color as a ColorPicker",
      `<input type="color" value="#3b82f6">`,
      instance("ColorPicker", { value: "#3b82f6" }),
    ],
    [
      "a color without a value as black, as a browser shows it",
      `<input type="color">`,
      instance("ColorPicker", { value: "#000000" }),
    ],
    [
      "a date as a DatePicker, with what a form sends it as",
      `<input type="date" name="due" value="2027-02-28" min="2027-01-01" max="2027-12-31">`,
      instance("DatePicker", {
        max: "2027-12-31",
        min: "2027-01-01",
        name: "due",
        value: "2027-02-28",
      }),
    ],
    [
      "a date no calendar has as none, as a browser shows it",
      `<input type="date" value="2027-02-29" min="today">`,
      instance("DatePicker", {}),
    ],
    [
      "a time as a TimeInput, with what a form sends it as",
      `<input type="time" name="from" value="09:30:00.000" min="08:00" max="18:00" step="900">`,
      instance("TimeInput", {
        max: "18:00",
        min: "08:00",
        name: "from",
        value: "09:30:00",
      }),
    ],
    [
      "a time with seconds as one that shows them",
      `<input type="time" value="09:30:15">`,
      instance("TimeInput", { seconds: true, value: "09:30:15" }),
    ],
    [
      "a time that steps by seconds as one that shows them, and one no clock has as none",
      `<input type="time" value="9:30" step="1">`,
      instance("TimeInput", { seconds: true }),
    ],
    [
      "a disabled control with an error as one",
      `<input type="NUMBER" disabled aria-invalid="true">`,
      instance("NumberInput", { disabled: true, invalid: true }),
    ],
    [
      "a select of several as a Listbox of its options, the chosen ones its value",
      `<select multiple disabled aria-invalid="true">
        <option selected>Red</option><option label="Amber">x</option>
        <option selected>  Deep
          blue </option><option></option>
      </select>`,
      instance("Listbox", {
        disabled: true,
        items: ["Red", "Amber", "Deep blue"],
        multiple: true,
        value: ["Red", "Deep blue"],
      }),
    ],
    [
      "an input that says no type as an Input, its words as they are written",
      `<input name="city" placeholder="City  or town" value=" Bern ">`,
      instance("Input", {
        name: "city",
        placeholder: "City  or town",
        value: "Bern",
      }),
    ],
    [
      "an input of a type no browser knows as an Input for text",
      `<input type="town" value="Bern">`,
      instance("Input", { value: "Bern" }),
    ],
    [
      "an email as an Input of that type",
      `<input type="Email" placeholder="you@example.com">`,
      instance("Input", { placeholder: "you@example.com", type: "email" }),
    ],
    [
      "a search as an Input of that type",
      `<input type="search">`,
      instance("Input", { type: "search" }),
    ],
    [
      "a phone number as an Input of that type",
      `<input type="tel">`,
      instance("Input", { type: "tel" }),
    ],
    [
      "a web address as an Input of that type",
      `<input type="url">`,
      instance("Input", { type: "url" }),
    ],
    [
      "an input whose suggestions are nowhere as an Input",
      `<input list="gone">`,
      instance("Input", {}),
    ],
    [
      "a disabled input with an error as one",
      `<input disabled aria-invalid="true">`,
      instance("Input", { disabled: true, invalid: true }),
    ],
    [
      "a textarea as a Textarea of its lines",
      `<textarea name="note" rows="5" placeholder="Say more" disabled aria-invalid="true">
One

  Two
</textarea>`,
      instance("Textarea", {
        disabled: true,
        invalid: true,
        name: "note",
        placeholder: "Say more",
        rows: 5,
        value: "One\n\n  Two",
      }),
    ],
    [
      "a textarea that says no rows, or none a browser takes, as one of its own height",
      `<textarea rows="0"></textarea>`,
      instance("Textarea", {}),
    ],
    [
      "a checkbox as a Checkbox",
      `<input type="checkbox" name="terms">`,
      instance("Checkbox", { name: "terms" }),
    ],
    [
      "a ticked checkbox, disabled and with an error, as one",
      `<input type="checkbox" checked disabled aria-invalid="true">`,
      instance("Checkbox", { checked: true, disabled: true, invalid: true }),
    ],
    [
      "a checkbox that says it is a switch as a Switch",
      `<input type="checkbox" role="switch" name="news" checked disabled aria-invalid="true">`,
      instance("Switch", {
        checked: true,
        disabled: true,
        invalid: true,
        name: "news",
      }),
    ],
    [
      "a select as a Select of its options, the chosen one its value",
      `<select name="plan" disabled aria-invalid="true"><option>Starter</option><option selected>  For
        teams</option></select>`,
      instance("Select", {
        disabled: true,
        invalid: true,
        items: ["Starter", "For teams"],
        name: "plan",
        value: "For teams",
      }),
    ],
    [
      "a select that says none is chosen as one of its first option, as a browser shows it",
      "<select><option>Starter</option><option>Pro</option></select>",
      instance("Select", { items: ["Starter", "Pro"], value: "Starter" }),
    ],
    [
      "a select's first option without a value as its placeholder",
      `<select><option value="">Choose a plan</option><option>Pro</option></select>`,
      instance("Select", { items: ["Pro"], placeholder: "Choose a plan" }),
    ],
    [
      "a select's first option without a value beside a chosen one, its placeholder still",
      `<select><option value="" disabled>Choose a plan</option><option selected>Pro</option></select>`,
      instance("Select", {
        items: ["Pro"],
        placeholder: "Choose a plan",
        value: "Pro",
      }),
    ],
    [
      "a select's first option without a value that cannot be chosen, not the one shown, as its placeholder",
      `<select><option value="" disabled>Choose a plan</option><option>Pro</option></select>`,
      instance("Select", {
        items: ["Pro"],
        placeholder: "Choose a plan",
        value: "Pro",
      }),
    ],
    [
      "a select's first option that is shown and cannot be chosen as its placeholder",
      "<select><option selected disabled>Choose a plan</option><option>Pro</option></select>",
      instance("Select", { items: ["Pro"], placeholder: "Choose a plan" }),
    ],
    [
      "a select's first option hidden from its list as its placeholder",
      "<select><option hidden>Choose a plan</option><option>Pro</option></select>",
      instance("Select", { items: ["Pro"], placeholder: "Choose a plan" }),
    ],
    [
      "a select's first option without a word as a placeholder without one",
      "<select><option></option><option>Pro</option></select>",
      instance("Select", { items: ["Pro"], placeholder: "" }),
    ],
    [
      "a select without an option as an empty one",
      "<select></select>",
      instance("Select", { items: [], placeholder: "" }),
    ],
  ])("comes in: %s", (_, html, expected) => {
    expect(layer(html)).toEqual(expected);
    expect(warned(html)).toEqual({});
  });

  it("comes in: a checkbox a class calls a switch as a Checkbox, for a class is only a name", () => {
    expect(layer(`<input type="checkbox" class="switch">`)).toEqual(
      instance("Checkbox", {})
    );
  });

  it("comes in: a select of several, without its groups' names and what cannot be chosen, and says so", () => {
    const html = `<select multiple>
      <optgroup label="Warm"><option selected>Red</option></optgroup><option disabled>None</option>
      <optgroup label="Gone" disabled><option>Grey</option></optgroup>
    </select>`;
    expect(layer(html)).toEqual(
      instance("Listbox", { items: ["Red"], multiple: true, value: ["Red"] })
    );
    expect(warned(html)).toEqual({ option: 4 });
  });

  it("comes in: a select, without its groups' names and what cannot be chosen, and says so", () => {
    const html = `<select>
      <optgroup label="Warm"><option>Red</option><option disabled>Amber</option></optgroup>
      <optgroup label="Cold"><option selected>Blue</option></optgroup>
    </select>`;
    expect(layer(html)).toEqual(
      instance("Select", { items: ["Red", "Blue"], value: "Blue" })
    );
    expect(warned(html)).toEqual({ option: 3 });
  });

  it("keeps a select's chosen option that cannot be chosen again, for it is the one shown", () => {
    const html =
      "<select><option>Red</option><option selected disabled>Amber</option></select>";
    expect(layer(html)).toEqual(
      instance("Select", { items: ["Red", "Amber"], value: "Amber" })
    );
    expect(warned(html)).toEqual({ option: 1 });
  });

  it("says of a select's first option that cannot be chosen, and is not shown, that it is left out", () => {
    const html =
      "<select><option disabled>S (sold out)</option><option>M</option></select>";
    expect(layer(html)).toEqual(
      instance("Select", { items: ["M"], value: "M" })
    );
    expect(warned(html)).toEqual({ option: 1 });
  });

  it.each([
    [
      "a box under its label",
      `<label><input type="checkbox" class="hidden"> Weekly news</label>`,
      1,
    ],
    [
      "radios under theirs",
      `<div><input type="radio" name="p" id="a" style="display:none"><label for="a">Starter</label><input type="radio" name="p" id="b" style="display:none"><label for="b">Pro</label></div>`,
      2,
    ],
    [
      "the mirrors of drawn radios",
      `<div><label><input type="radio" name="p" aria-hidden="true">Starter</label><label><input type="radio" name="p" aria-hidden="true">Pro</label></div>`,
      2,
    ],
  ])("is left out, and said, for %s", (_, html, form) => {
    expect(paste(html).nodes).toHaveLength(1);
    expect(JSON.stringify(paste(html).nodes)).not.toMatch(CONTROL_RE);
    expect(warned(html).form).toBe(form);
  });

  it.each([
    [
      "a hidden field, of which nothing comes in",
      `<form><input type="hidden" name="csrf" value="s3cr3t"><input name="city"></form>`,
      ["csrf", "s3cr3t"],
    ],
    [
      "a code sent once",
      `<input autocomplete="one-time-code" value="s3cr3t">`,
      ["s3cr3t"],
    ],
    [
      "a code sent once in lines of its own",
      `<textarea autocomplete="one-time-code">s3cr3t</textarea>`,
      ["s3cr3t"],
    ],
    [
      "a password shown as text",
      `<input autocomplete="section-a current-password" value="s3cr3t">`,
      ["s3cr3t"],
    ],
    [
      "a card's number",
      `<input type="tel" autocomplete="cc-number" value="s3cr3t">`,
      ["s3cr3t"],
    ],
    [
      "a card's code with suggestions",
      `<input list="x" autocomplete="cc-csc" value="s3cr3t"><datalist id="x"><option>1</option></datalist>`,
      ["s3cr3t"],
    ],
  ])("keeps no secret of %s, and warns of nothing", (_, html, secrets) => {
    const pasted = paste(html);
    expect(pasted.nodes).toHaveLength(1);
    expect(pasted.warnings).toEqual([]);
    for (const secret of secrets) {
      expect(JSON.stringify(pasted)).not.toContain(secret);
    }
  });

  it.each([
    [
      "of its label for screen readers alone",
      `<label for="q" class="sr-only">Search the shop</label><input id="q">`,
      "Search the shop",
    ],
    [
      "of the words around it for screen readers alone",
      `<label><span class="sr-only">Amount of guests</span><input type="number"></label>`,
      "Amount of guests",
    ],
    [
      "it is given",
      `<select multiple aria-label="Colours"><option>Red</option></select>`,
      "Colours",
    ],
    [
      "of all that names it, hidden",
      `<b id="a" hidden>Card</b><b id="b" hidden>number</b><input aria-labelledby="a b" aria-label="No">`,
      "Card number",
    ],
  ])(
    "has as its layer's name the one %s, and shows nothing more",
    (_, html, name) => {
      const node = layer(html);
      expect(node).toMatchObject({ name });
      expect(node).not.toHaveProperty("props.label");
      expect(warned(html)).toEqual({});
    }
  );

  it.each([
    [
      "beside it",
      `<label for="q">Search</label><input id="q" aria-label="Search the shop">`,
    ],
    [
      "that names it",
      `<b id="a">Search</b><input aria-labelledby="a" aria-label="Search the shop">`,
    ],
    ["around it", `<label>Search <input aria-label="Search the shop"></label>`],
  ])("has no layer name where the words %s are shown", (_, html) => {
    expect(paste(html).nodes.at(-1)).toMatchObject({ component: "Input" });
    expect(paste(html).nodes.at(-1)).not.toHaveProperty("name");
  });

  it("comes in: a password as a PasswordInput, without its value or its pattern", () => {
    const html = `<input type="password" value="hunter2" pattern=".{8,}" placeholder="Your password">`;
    expect(layer(html)).toEqual(
      instance("PasswordInput", { placeholder: "Your password" })
    );
    expect(JSON.stringify(paste(html))).not.toContain("hunter2");
  });

  it("comes in: an input with a datalist as an Autocomplete of what it suggests", () => {
    const html = `<input list="cities" value="Be" placeholder="City">
      <datalist id="cities"><option value="Bern">The capital</option><option>Basel</option><option value="Bern"></datalist>`;
    expect(layer(html)).toEqual(
      instance("Autocomplete", {
        items: ["Bern", "Basel"],
        placeholder: "City",
        value: "Be",
      })
    );
    expect(warned(html)).toEqual({});
  });

  it("offers a color's datalist as the ColorPicker's swatches", () => {
    expect(
      layer(
        `<input type="color" value="#ff0000" list="brand"><datalist id="brand"><option value="#ff0000"><option value="#00ff00"></datalist>`
      )
    ).toEqual(
      instance("ColorPicker", {
        swatches: ["#ff0000", "#00ff00"],
        value: "#ff0000",
      })
    );
  });

  it("is left out, and said, for a date no system component says whole", () => {
    const html = `<input type="datetime-local"><input type="month"><input type="week">`;
    expect(paste(html).nodes).toEqual([]);
    expect(warned(html)).toEqual({ form: 3 });
  });

  it("is left out, and said, for what is pressed and for a radio alone", () => {
    const html = `<input type="submit" value="Send"><input type="reset"><input type="button" value="Go"><input type="image" src="/a.png"><input type="radio">`;
    expect(paste(html).nodes).toEqual([]);
    expect(warned(html)).toEqual({ form: 5 });
  });

  it("keeps where it stands and how wide it is, and says its own look is not carried", () => {
    const html = `<div class="flex flex-col"><input type="number" class="w-full mt-4 h-10 rounded-lg border px-3"></div>`;
    expect(paste(html).nodes).toMatchObject([
      {
        children: [
          {
            component: "NumberInput",
            margin: { top: "$spacing-4" },
            width: "fill",
          },
        ],
      },
    ]);
    const [column] = paste(html).nodes as unknown as {
      children: readonly object[];
    }[];
    expect(Object.keys(column?.children[0] ?? {}).sort()).toEqual([
      "component",
      "from",
      "id",
      "margin",
      "props",
      "type",
      "width",
    ]);
    expect(paste(html).warnings.map((w) => w.text)).toEqual([
      "a control's own look",
    ]);
  });

  it("is placed in a group where it says", () => {
    expect(
      paste(
        `<div class="relative"><input type="range" value="1" style="position: absolute; left: 8px; top: 12px"></div>`
      ).nodes
    ).toMatchObject([
      { children: [{ component: "Slider", x: 8, y: 12 }], type: "group" },
    ]);
  });
});

/** A track with its thumb, and a box with its tick, as a page draws them with utilities. */
const TRACK = `<div class="h-6 w-11 rounded-full bg-primary"><div class="h-5 w-5 rounded-full bg-white"></div></div>`;
const ICON = `<svg viewBox="0 0 1 1"><path d="M0 0h1"></path></svg>`;
const BOX = `<span class="h-4 w-4 border">${ICON}</span>`;
const hiddenBox = (rest = "") =>
  `<input type="checkbox" class="sr-only" ${rest}>`;

describe("a checkbox a page hides for the one it draws", () => {
  it.each([
    [
      "a track as wide as a switch's as a Switch, on where it is ticked",
      `<label class="flex">${hiddenBox('name="news" checked')}${TRACK}<span>Weekly news</span></label>`,
      instance("Switch", { checked: true, label: "Weekly news", name: "news" }),
    ],
    [
      "a square box as a Checkbox, its label's words its label",
      `<label class="flex">${hiddenBox('name="terms" checked')}${BOX}<span>I accept</span></label>`,
      instance("Checkbox", { checked: true, label: "I accept", name: "terms" }),
    ],
    [
      "a box in the line of its words",
      `<label>${hiddenBox()}<span class="inline-block h-4 w-4 border"></span> I accept</label>`,
      instance("Checkbox", { label: "I accept" }),
    ],
    [
      "a square box of one that says it is a switch as a Switch",
      `<label>${hiddenBox('role="switch"')}${BOX} Weekly news</label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "one that is disabled and has an error as one",
      `<label>${hiddenBox('disabled aria-invalid="true"')}${TRACK} Weekly news</label>`,
      instance("Switch", {
        disabled: true,
        invalid: true,
        label: "Weekly news",
      }),
    ],
    [
      "a box in the label for it",
      `<div>${hiddenBox('id="a"')}<label for="a">${BOX} I accept</label></div>`,
      instance("Checkbox", { label: "I accept" }),
    ],
    [
      "a label that is the track, its thumb the box in it",
      `<label class="h-6 w-11 bg-primary">${hiddenBox()}<span class="h-5 w-5 bg-white"></span></label>`,
      instance("Switch", {}),
    ],
    [
      "a box that holds what it is drawn over",
      `<label><span class="h-4 w-4 border">${hiddenBox()}</span> I accept</label>`,
      instance("Checkbox", { label: "I accept" }),
    ],
    [
      "a track half again as wide as it is tall, in em",
      `<label>${hiddenBox()}<span style="width: 3em; height: 2em; background: #2b7fff"></span> Weekly news</label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "a box a little wider than it is tall as a Checkbox",
      `<label>${hiddenBox()}<span style="width: 23px; height: 16px; border: 1px solid"></span> I accept</label>`,
      instance("Checkbox", { label: "I accept" }),
    ],
    [
      "one hidden by its opacity",
      `<label><input type="checkbox" class="absolute opacity-0" checked>${TRACK} Weekly news</label>`,
      instance("Switch", { checked: true, label: "Weekly news" }),
    ],
    [
      "one kept from screen readers",
      `<label><input type="checkbox" aria-hidden="true">${BOX} I accept</label>`,
      instance("Checkbox", { label: "I accept" }),
    ],
    [
      "a box with its tick placed over it",
      `<label class="flex relative">${hiddenBox("checked")}<span class="h-4 w-4 border"></span><svg class="absolute" viewBox="0 0 1 1"><path d="M0 0h1"></path></svg><span>I accept</span></label>`,
      instance("Checkbox", { checked: true, label: "I accept" }),
    ],
    [
      "one in a box for screen readers alone",
      `<label><span style="position: absolute; width: 1px; height: 1px"><input type="checkbox"></span>${BOX} I accept</label>`,
      instance("Checkbox", { label: "I accept" }),
    ],
  ])("comes in: %s", (_, html, expected) => {
    const pasted = paste(html);
    const [node] = pasted.nodes;
    const [found] = node?.type === "column" ? node.children : pasted.nodes;
    expect(found).toEqual({ ...expected, id: expect.any(String) });
    expect(warned(html)).toEqual({ controlLook: 1 });
  });

  it("stands where its drawing stood, not as wide", () => {
    expect(
      paste(
        `<div class="flex"><h2>News</h2><div class="relative ml-4">${hiddenBox()}${TRACK}</div></div>`
      ).nodes
    ).toMatchObject([
      {
        children: [
          { text: "News" },
          {
            children: [{ ...instance("Switch", {}), id: "i_2" }],
            margin: { left: "$spacing-4" },
          },
        ],
      },
    ]);
    expect(layer(`<div>${hiddenBox()}${TRACK}</div>`)).not.toHaveProperty(
      "children.0.width"
    );
  });

  it("has the name it is given for screen readers", () => {
    expect(
      layer(`<div>${hiddenBox('aria-label="Weekly news"')}${TRACK}</div>`)
    ).toMatchObject({
      children: [{ component: "Switch", name: "Weekly news" }],
    });
  });

  it("is as large as the box it fills, where its drawing is placed at that one's edges", () => {
    const html = `<label style="position: relative; display: inline-block; width: 60px; height: 34px"><input type="checkbox" style="opacity: 0; width: 0; height: 0" checked><span style="position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: #2b7fff"></span></label>`;
    expect(JSON.stringify(paste(html).nodes)).toContain('"component":"Switch"');
    expect(warned(html)).toEqual({ controlLook: 1 });
  });

  it("takes the tick placed over its box, beside the label for it", () => {
    const html = `<div class="flex"><div class="relative">${hiddenBox('id="x" checked')}<span class="h-4 w-4 border"></span><svg class="absolute" viewBox="0 0 1 1"><path d="M0 0h1"></path></svg></div><label for="x">I accept</label></div>`;
    expect(layer(html)).toMatchObject({
      children: [
        { children: [{ component: "Checkbox", props: { checked: true } }] },
        { component: "Label" },
      ],
    });
    expect(layer(html)).toHaveProperty("children.0.children.length", 1);
  });

  it("is each its own where several are drawn one after the other", () => {
    const html = `<div>${hiddenBox('id="a" name="a"')}${BOX}<label for="a">One</label>${hiddenBox('id="b" name="b" checked')}${TRACK}<label for="b">Two</label></div>`;
    expect(layer(html)).toMatchObject({
      children: [
        { component: "Checkbox", props: { name: "a" } },
        { component: "Label", text: "One" },
        { component: "Switch", props: { checked: true, name: "b" } },
        { component: "Label", text: "Two" },
      ],
    });
    expect(warned(html)).toEqual({ controlLook: 2 });
  });

  it("keeps the link of its words, in a text beside it", () => {
    const html = `<label class="flex">${hiddenBox()}${BOX}<span>I accept the <a href="/terms">terms</a></span></label>`;
    expect(layer(html)).toMatchObject({
      children: [
        { component: "Checkbox", props: {} },
        {
          runs: [{ text: "I accept the " }, { link: "/terms", text: "terms" }],
        },
      ],
      type: "row",
    });
  });

  it("is not as wide as its drawing in the line of such words", () => {
    const row = layer(
      `<label>${hiddenBox()}${TRACK} I accept the <a href="/terms">terms</a></label>`
    );
    expect(row).toMatchObject({
      children: [{ component: "Switch" }, { type: "text" }],
      type: "row",
    });
    expect(row).not.toHaveProperty("children.0.width");
  });

  it("is not looked for in what is not shown, whose classes are not read", () => {
    expect(
      warned(
        `<p>News</p><div class="hidden"><div class="foo"><input type="checkbox"><b role="switch" class="baz"></b></div></div>`
      )
    ).toEqual({});
  });

  it("is a Switch beside a title and a second line, which stay as they are", () => {
    const html = `<label class="flex border p-4"><div><p>Weekly news</p><p>Every Monday</p></div>${hiddenBox("checked")}${TRACK}</label>`;
    expect(layer(html)).toMatchObject({
      border: { style: "solid", width: 1 },
      children: [
        { children: [{ text: "Weekly news" }, { text: "Every Monday" }] },
        { component: "Switch", props: { checked: true } },
      ],
      type: "row",
    });
    expect(warned(html)).toEqual({ controlLook: 1 });
  });

  it.each([
    ["no drawing", `<label>${hiddenBox()} Weekly news</label>`],
    ["two drawings", `<label>${hiddenBox()}${BOX}${TRACK} Weekly news</label>`],
    [
      "one drawing for two of them",
      `<div>${hiddenBox()}${hiddenBox()}${BOX}</div>`,
      2,
    ],
    ["two drawings beside it", `<div>${hiddenBox()}${BOX}${TRACK}</div>`],
    [
      "a drawing without a height",
      `<label>${hiddenBox()}<span class="w-4 border"></span> Weekly news</label>`,
    ],
    [
      "a drawing as wide as what is around it",
      `<label>${hiddenBox()}<div class="h-1 w-full border"></div> Weekly news</label>`,
    ],
    [
      "a drawing with neither a fill nor a border",
      `<label>${hiddenBox()}<span class="h-4 w-4"></span> Weekly news</label>`,
    ],
    [
      "words in its drawing",
      `<label>${hiddenBox()}<span class="h-4 w-11 border">On</span> Weekly news</label>`,
    ],
    [
      "a field in its drawing",
      `<label>${hiddenBox()}<span class="h-4 w-4 border"><input type="week"></span> Weekly news</label>`,
      2,
    ],
    [
      "an image in its drawing",
      `<label>${hiddenBox()}<span class="h-4 w-4 border"><img src="/a.png"></span> Weekly news</label>`,
    ],
    [
      "a picture behind its drawing",
      `<label>${hiddenBox()}<span class="h-4 w-4" style="background: url(/a.png)"></span> Weekly news</label>`,
    ],
    [
      "two pictures in its drawing",
      `<label>${hiddenBox()}<span class="h-4 w-4 border"><svg viewBox="0 0 1 1"></svg><svg viewBox="0 0 1 1"></svg></span> Weekly news</label>`,
    ],
    [
      "a card's strip of colour",
      `<label class="block border p-4">${hiddenBox()}<div class="h-24 w-48 bg-red-200"></div><p>Aurora</p><p>Soft reds</p></label>`,
    ],
    [
      "a bar of how much is used beside it",
      `<div>${hiddenBox()}<p>Storage</p><div class="h-2 w-64 bg-gray-200"><div class="h-2 w-24 bg-primary"></div></div></div>`,
    ],
    [
      "two drawings for one that is see-through",
      `<div><input type="checkbox" class="absolute opacity-0">${BOX}${TRACK}</div>`,
    ],
    [
      "a button for its drawing",
      `<label>${hiddenBox()}<button class="h-4 w-4 border"></button> Weekly news</label>`,
    ],
    [
      "a card's second line",
      `<label class="flex border p-4">${hiddenBox()}${BOX}<div><p>Weekly news</p><p>Every Monday</p></div></label>`,
    ],
    [
      "a card's picture",
      `<label class="flex border p-4">${hiddenBox()}${BOX}<img src="https://example.com/news.png"><p>Weekly news</p></label>`,
    ],
    [
      "a card's icon in a wide box, over a second line",
      `<label class="border p-4">${hiddenBox()}<div class="h-6 w-11 bg-primary"><svg viewBox="0 0 1 1"></svg></div><p>Weekly news</p><p>Every Monday</p></label>`,
    ],
  ])(
    "with %s stays its boxes, and is said to be left out",
    (_, html, form = 1) => {
      const pasted = JSON.stringify(paste(html).nodes);
      expect(pasted).not.toMatch(CONTROL_RE);
      expect(warned(html).form).toBe(form);
    }
  );
});

const PLANS = `<option value="a">Starter</option><option value="b">Pro</option>`;

describe("what is drawn for one hidden control and not for another", () => {
  it("is of the innermost element that holds both", () => {
    const html = `<div class="flex"><div>${hiddenBox('name="row" checked aria-label="Row 1"')}${BOX}</div><input type="checkbox" class="hidden" name="menu"><p>Ann</p></div>`;
    expect(layer(html)).toMatchObject({
      children: [
        {
          children: [{ name: "Row 1", props: { checked: true, name: "row" } }],
        },
        { text: "Ann" },
      ],
    });
  });

  it("is a tick only beside its own box", () => {
    const tick = `<svg class="absolute h-3 w-3" viewBox="0 0 1 1"><path d="M0 0h1"></path></svg>`;
    const box = `<span class="h-4 w-4 border"></span>`;
    const html = `<div class="flex">${hiddenBox('name="a"')}${box}${tick}${hiddenBox('name="b"')}${box}${tick}</div>`;
    expect(layer(html)).toMatchObject({
      children: [{ props: { name: "a" } }, { props: { name: "b" } }],
    });
    expect(layer(html)).toHaveProperty("children.length", 2);
  });

  it("is no twin where a label of its own names the hidden one", () => {
    const html = `<div>${hiddenBox('name="terms" id="o" checked')}<label for="o">I accept</label><div role="checkbox">Weekly news</div></div>`;
    expect(layer(html)).toMatchObject({
      children: [
        { text: "I accept" },
        { component: "Checkbox", props: { label: "Weekly news" } },
      ],
    });
    expect(layer(html)).not.toHaveProperty("children.1.props.checked");
    expect(warned(html)).toMatchObject({ form: 1 });
  });

  it("is a twin where its label is the name of what is drawn", () => {
    expect(
      layer(
        `<div>${hiddenBox('name="news" id="o"')}<span role="switch" class="h-5 w-9 border"></span><label for="o">Weekly news</label></div>`
      )
    ).toMatchObject({
      children: [
        { component: "Switch", props: { name: "news" } },
        { text: "Weekly news" },
      ],
    });
  });

  it("comes in as the child of the section that opens", () => {
    const html = `<div><details open><summary>One</summary>Weekly news ${hiddenBox("checked")}${TRACK}</details><details><summary>Two</summary><p>Words</p></details></div>`;
    expect(JSON.stringify(paste(html).nodes)).toContain('"component":"Switch"');
    expect(warned(html)).not.toHaveProperty("form");
  });

  it("is told apart from the others however many are in one element", () => {
    const row = `${hiddenBox()}${BOX}`;
    const html = `<div>${row.repeat(400)}</div>`;
    expect(layer(html)).toHaveProperty("children.length", 400);
  });
});

describe("what a control could not say, in one that is drawn", () => {
  const placed = (rest: string) =>
    `<svg class="absolute ${rest}" viewBox="0 0 1 1"><path d="M0 0h1"></path></svg>`;
  const plainBox = `<span class="h-4 w-4 border"></span>`;
  const radio = (words: string, drawing: string, rest = "") =>
    `<label><input type="radio" name="p" class="sr-only" ${rest}>${drawing} ${words}</label>`;
  const sign = (d: string) =>
    `<span class="h-4 w-4 border"><svg viewBox="0 0 1 1"><path d="${d}"></path></svg></span>`;

  it.each([
    [
      "a picture placed in a card's corner",
      `<label class="relative block border p-4">${hiddenBox()}${plainBox}${placed("right-2 top-2 h-4 w-4")} Weekly news</label>`,
      1,
    ],
    [
      "a picture larger than its box",
      `<div class="relative">${hiddenBox()}${plainBox}${placed("left-0 top-0 h-40 w-40")}</div>`,
      undefined,
    ],
    [
      "a sign in a long box",
      `<label>${hiddenBox()}<span class="h-8 w-24 border">${ICON}</span> Card</label>`,
      1,
    ],
    [
      "the colours of a card with no words",
      `<div role="checkbox" aria-label="Ocean" class="flex border p-4"><div class="h-24 w-48 bg-primary"></div><div class="h-24 w-48 bg-ink"></div></div>`,
      undefined,
    ],
    ["where it goes", `<a href="/red" role="checkbox">Red</a>`, undefined],
    [
      "where what is around it goes",
      `<a href="/red">${hiddenBox()}${plainBox} Red</a>`,
      1,
    ],
    [
      "where its radios go",
      `<div role="radiogroup"><a href="/a" role="radio">One</a><a href="/b" role="radio">Two</a></div>`,
      undefined,
    ],
    [
      "a picture for each option",
      `<div>${radio("Light", sign("M0 0h1"))}${radio("Dark", sign("M0 0v1"))}${radio("Same", sign("M0 0h2"), "checked")}</div>`,
      3,
    ],
    [
      "an option with no drawing, in another box",
      `<div><div>${radio("One", plainBox)}${radio("Two", plainBox)}</div>${radio("Three", "", "checked")}</div>`,
      3,
    ],
    [
      "a hidden checkbox in a card by its role",
      `<div role="checkbox"><input type="checkbox" style="display: none"><p>One</p><p>Two</p></div>`,
      1,
    ],
  ])("keeps its picture, link or words: %s", (kind, html, form) => {
    const pasted = JSON.stringify(paste(html).nodes);
    // A picture that is not its tick stays beside the control its box is.
    if (kind === "a picture larger than its box") {
      expect(pasted).toContain('"vector"');
    } else {
      expect(pasted).not.toMatch(CONTROL_RE);
    }
    expect(warned(html).form).toBe(form);
  });

  it.each([
    [
      "a tick for its words",
      `<div><button role="checkbox" aria-checked="true" aria-label="Weekly news" class="h-4 w-4 border">\u2713</button></div>`,
      "Weekly news",
    ],
    [
      "a tick beside words for screen readers",
      `<div><button role="checkbox" class="h-4 w-4 border">\u2713<span class="sr-only">Weekly news</span></button></div>`,
      "Weekly news",
    ],
    [
      "what is chosen in a list",
      `<div><button role="combobox" aria-label="Plan">Pro</button><select aria-hidden="true">${PLANS}</select></div>`,
      "Plan",
    ],
  ])("has the name it is given where it shows %s", (_, html, name) => {
    expect(layer(html)).toMatchObject({ children: [{ name }] });
  });
});

/** A box a page draws, as large as its classes say, and one placed over it. */
const drawnBox = (classes: string, inside = "") =>
  `<span class="block border ${classes}">${inside}</span>`;
const placedBox = (classes: string, inside = "") =>
  `<span class="absolute bg-white ${classes}">${inside}</span>`;
const PAIR = `${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-4")}`;

describe("a control a page draws as two boxes, one placed over the other", () => {
  const RING = drawnBox("size-4");
  const DOT = placedBox("left-1 top-1 size-2");
  const ringed = (words: string, rest = "", drawing = `${RING}${DOT}`) =>
    `<label class="relative flex"><input type="radio" name="plan" class="sr-only" ${rest}>${drawing}<span>${words}</span></label>`;

  it.each([
    [
      "a thumb after its track, on where the hidden checkbox is ticked",
      `<label class="relative flex">${hiddenBox('name="news" checked')}${PAIR}<span>Weekly news</span></label>`,
      instance("Switch", { checked: true, label: "Weekly news", name: "news" }),
    ],
    [
      "a thumb before its track, off wherever it is drawn",
      `<label class="relative flex">${hiddenBox()}${placedBox("left-6 top-1 size-4")}${drawnBox("h-6 w-11")}<span>Weekly news</span></label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "a pair before the control it is drawn for",
      `<label class="relative flex">${PAIR}${hiddenBox()}<span>Weekly news</span></label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "the control between its two boxes",
      `<label class="relative flex">${drawnBox("h-6 w-11")}${hiddenBox("checked")}${placedBox("left-1 top-1 size-4")}<span>Weekly news</span></label>`,
      instance("Switch", { checked: true, label: "Weekly news" }),
    ],
    [
      "a thumb taller than its track",
      `<label class="relative flex">${hiddenBox()}${drawnBox("h-3 w-10")}${placedBox("left-0 -top-1 size-5")}<span>Weekly news</span></label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "a thumb no style says the left of, under the line before it",
      `<label class="relative block">${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("top-1 ml-1 size-4")} Weekly news</label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "a thumb placed from the right of a box as wide as its track",
      `<div>${hiddenBox()}<div class="relative h-6 w-11">${drawnBox("h-6 w-11")}${placedBox("right-1 top-1 size-4")}</div></div>`,
      { children: [instance("Switch", {})] },
    ],
    [
      "a thumb taller than its track, before it",
      `<label class="relative flex">${hiddenBox()}${placedBox("left-0 -top-1 size-5")}${drawnBox("h-3 w-10")}<span>Weekly news</span></label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "a mark before its box",
      `<label class="relative flex">${hiddenBox("checked")}${DOT}${RING}<span>I accept</span></label>`,
      instance("Checkbox", { checked: true, label: "I accept" }),
    ],
    [
      "a mark as large as its sides leave it",
      `<div>${hiddenBox("checked")}<div class="relative size-5">${drawnBox("size-5")}${placedBox("inset-1")}</div></div>`,
      { children: [instance("Checkbox", { checked: true })] },
    ],
    [
      "a pair with its words beside it, in a label for it",
      `<div class="relative">${hiddenBox('id="a"')}${PAIR}<label class="block" for="a">Weekly news</label></div>`,
      { component: "Switch" },
    ],
    [
      "a thumb in the middle of a row that centres its items",
      `<label class="relative flex items-center">${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("left-1 top-1/2 size-4")}<span>Weekly news</span></label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "a thumb over a track in the middle of a taller row",
      `<label class="relative flex h-20 items-center">${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("left-1 top-8 size-4")}<span>Weekly news</span></label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "a mark over its box",
      `<label class="relative flex">${hiddenBox("checked")}${drawnBox("size-4")}${placedBox("left-1 top-1 size-2")}<span>I accept</span></label>`,
      instance("Checkbox", { checked: true, label: "I accept" }),
    ],
    [
      "a pair in the label for it",
      `<div>${hiddenBox('id="a"')}<label for="a" class="relative flex">${PAIR}<span>Weekly news</span></label></div>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "both boxes placed",
      `<label class="relative block">${hiddenBox()}${placedBox("left-2 top-2 h-6 w-11")}${placedBox("left-3 top-3 size-4")} Weekly news</label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "a pair in a box with room around it",
      `<label class="relative flex p-4">${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("left-5 top-5 size-4")}<span>Weekly news</span></label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
  ])("comes in as one: %s", (_, html, expected) => {
    const pasted = paste(html);
    const [node] = pasted.nodes;
    const [found] = node?.type === "column" ? node.children : pasted.nodes;
    expect(found).toMatchObject(expected);
    expect(warned(html)).toEqual({ controlLook: 1 });
  });

  it("is one alone in its box where no style says the place of its mark", () => {
    const html = `<div class="flex"><div>${hiddenBox('id="a" checked')}${drawnBox("h-6 w-11")}${placedBox("size-4")}</div><label for="a">Weekly news</label></div>`;
    expect(layer(html)).toMatchObject({
      children: [
        { children: [{ component: "Switch", props: { checked: true } }] },
        { component: "Label", text: "Weekly news" },
      ],
    });
    expect(layer(html)).toHaveProperty("children.0.children.length", 1);
    expect(warned(html)).toEqual({ controlLook: 1 });
  });

  it.each([
    ["after it", `${RING}${DOT}`],
    ["before it", `${DOT}${RING}`],
  ])(
    "is an option of one group where it is a ring and its dot, %s",
    (_, drawing) => {
      const html = `<div>${ringed("Starter", "", drawing)}${ringed("Pro", "checked", drawing)}${ringed("Team", "", drawing)}</div>`;
      expect(layer(html)).toMatchObject({
        component: "RadioGroup",
        props: {
          items: ["Starter", "Pro", "Team"],
          name: "plan",
          value: "Pro",
        },
      });
      expect(warned(html)).toEqual({ controlLook: 1 });
    }
  );

  it.each([
    ["after its track", PAIR],
    [
      "before its track",
      `${placedBox("left-1 top-1 size-4")}${drawnBox("h-6 w-11")}`,
    ],
  ])("is a Switch by its role as it was, its thumb %s", (_, drawing) => {
    const html = `<button type="button" role="switch" aria-checked="true" class="relative">${drawing}</button>`;
    expect(paste(html).nodes).toMatchObject([
      instance("Switch", { checked: true }),
    ]);
    expect(warned(html)).toEqual({ controlLook: 1 });
  });

  it.each([
    ["after its track", (thumb: string, track: string) => track + thumb],
    ["before its track", (thumb: string, track: string) => thumb + track],
  ])(
    "is each its own where several are in one element, each thumb %s",
    (_, draw) => {
      const row = (id: string, top: number, rest = "") =>
        `${hiddenBox(`id="${id}" name="${id}" ${rest}`)}${draw(`<span class="absolute left-1 size-4 bg-white" style="top: ${top}px"></span>`, drawnBox("h-6 w-11"))}<label class="block h-6" for="${id}">Row ${id}</label>`;
      const html = `<div class="relative">${row("a", 4)}${row("b", 52, "checked")}${row("c", 100)}</div>`;
      expect(layer(html)).toMatchObject({
        children: [
          { component: "Switch", props: { name: "a" } },
          { text: "Row a" },
          { component: "Switch", props: { checked: true, name: "b" } },
          { text: "Row b" },
          { component: "Switch", props: { name: "c" } },
          { text: "Row c" },
        ],
      });
      expect(layer(html)).toHaveProperty("children.length", 6);
      expect(layer(html)).not.toHaveProperty("children.0.props.checked");
      expect(warned(html)).toEqual({ controlLook: 3 });
    }
  );

  it("is two controls where two are hidden, a box after each", () => {
    const html = `<div class="relative">${hiddenBox('name="a"')}${drawnBox("h-6 w-11")}${hiddenBox('name="b"')}<span class="absolute size-4 border"></span></div>`;
    expect(layer(html)).toMatchObject({
      children: [
        { component: "Switch", props: { name: "a" } },
        { component: "Checkbox", props: { name: "b" } },
      ],
    });
  });

  it("is two controls where one's box is placed over the other's", () => {
    const html = `<div class="relative">${hiddenBox('name="a"')}${drawnBox("size-10")}${hiddenBox('name="b"')}<span class="absolute left-1 top-1 size-4 border"></span></div>`;
    expect(layer(html)).toMatchObject({
      children: [
        { component: "Checkbox", props: { name: "a" } },
        { component: "Checkbox", props: { name: "b" } },
      ],
    });
  });

  it("is told from a dot on the picture above it", () => {
    const card = (top: number) =>
      `<label class="relative block w-64"><div class="h-32 bg-primary"></div>${hiddenBox()}${drawnBox("h-6 w-11")}<span class="absolute left-1 size-4 bg-white" style="top: ${top}px"></span><p>Pro plan</p></label>`;
    expect(JSON.stringify(paste(card(16)).nodes)).not.toMatch(CONTROL_RE);
    expect(JSON.stringify(paste(card(132)).nodes)).toMatch(CONTROL_RE);
  });

  it.each([
    [
      "a pane in its own place",
      [
        "left-0 top-0 h-10 w-4",
        "left-12 top-0 h-10 w-4",
        "left-0 top-0 h-2 w-12",
      ],
      "",
    ],
    [
      "one of two panes, the other chosen",
      ["left-0 top-0 h-10 w-4", "left-12 top-0 h-10 w-4"],
      "checked",
    ],
    [
      "a stroke of its own width",
      ["left-7 top-4 size-1", "left-7 top-4 size-2", "left-7 top-4 size-3"],
      "",
    ],
  ])("stays the boxes of each option with %s", (_, marks, rest) => {
    const html = `<div>${marks.map((mark, at) => ringed(`Layout ${at}`, at === 0 ? rest : "", `${drawnBox("h-10 w-16")}${placedBox(mark)}`)).join("")}</div>`;
    expect(JSON.stringify(paste(html).nodes)).not.toMatch(CONTROL_RE);
    expect(warned(html).form).toBe(marks.length);
  });

  const beside = (inside: string, classes = "") =>
    `<label class="relative flex ${classes}">${hiddenBox()}${inside}<span>Weekly news</span></label>`;

  it.each([
    [
      "a box only beside the other",
      beside(`${drawnBox("h-6 w-11")}${drawnBox("size-4")}`),
    ],
    [
      "one placed away from the other",
      beside(`${drawnBox("h-6 w-11")}${placedBox("left-40 top-1 size-4")}`),
    ],
    [
      "one whose centre is past the other's edge",
      beside(`${drawnBox("h-6 w-11")}${placedBox("left-10 top-1 size-4")}`),
    ],
    [
      "one placed as wide as the other",
      beside(`${drawnBox("size-4")}${placedBox("left-0 top-0 size-4")}`),
    ],
    ["a third box", beside(`${PAIR}${placedBox("left-6 top-1 size-4")}`)],
    [
      "a place no style says, beside words",
      `<label class="relative block">${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("size-4")} Weekly news</label>`,
    ],
    [
      "a place no style says, in a row with words",
      beside(`${drawnBox("h-6 w-11")}${placedBox("size-4")}`),
    ],
    [
      "one placed far below a line of words",
      `<label class="relative block"><p>Every Monday</p>${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("left-1 top-40 size-4")} Weekly news</label>`,
    ],
    [
      "a dot in the corner of a taller row that centres it",
      beside(
        `${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-2")}`,
        "h-20 items-center"
      ),
    ],
    [
      "a dot in the corner of a row as tall as what is beside it",
      beside(
        `${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-2")}<span class="block h-20 w-20">Monday</span>`,
        "items-center"
      ),
    ],
    ...[
      ["room in it", '<span class="py-6">Monday</span>'],
      [
        "a picture",
        '<img class="h-16 w-auto" src="https://example.com/a.png">',
      ],
      ["a height alone", '<span class="h-20 flex-1 border"></span>'],
    ].map(([name, tall]): [string, string] => [
      `a dot in the corner of a row made taller by ${name}`,
      beside(
        `${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-2")}${tall}`,
        "items-center"
      ),
    ]),
    ...[
      ["its own alignment", "self-end"],
      ["its own order", "order-last"],
      ["its own offset", "relative top-8"],
    ].map(([name, classes]): [string, string] => [
      `a base ${name} puts elsewhere`,
      beside(
        `${drawnBox(`h-6 w-11 ${classes}`)}${placedBox("left-1 top-1 size-4")}`,
        "h-20"
      ),
    ]),
    [
      "a dot at the left of a row that starts at the right",
      `<div dir="rtl">${beside(PAIR, "w-64")}</div>`,
    ],
    [
      "a dot at the far side of its box",
      `<div class="relative w-64">${hiddenBox()}${drawnBox("size-5")}${placedBox("right-2 top-2 size-2")}</div>`,
    ],
    [
      "a third box with words",
      beside(`${PAIR}${placedBox("left-6 top-1 size-4", "On")}`),
    ],
    [
      "a dot in the corner of what centres it",
      `<label class="relative flex justify-center">${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-4")}<span>Weekly news</span></label>`,
    ],
    [
      "a dot in the corner of a column that centres it",
      `<label class="relative flex flex-col items-center">${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-4")}<span>Weekly news</span></label>`,
    ],
    [
      "a dot in the corner of a row from its end",
      `<label class="relative flex flex-row-reverse">${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-4")}<span>Weekly news</span></label>`,
    ],
    [
      "a dot in the corner of a box with room around it",
      `<label class="relative flex p-6">${hiddenBox()}${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-4")}<span>Weekly news</span></label>`,
    ],
    [
      "a base a margin puts elsewhere",
      beside(
        `${drawnBox("mx-auto h-6 w-11")}${placedBox("left-1 top-1 size-4")}`
      ),
    ],
    [
      "words in its mark",
      beside(
        `${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-4", "On")}`
      ),
    ],
    [
      "a picture in its mark",
      beside(
        `${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-4", ICON)}`
      ),
    ],
    [
      "an image in its mark",
      beside(
        `${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-4", '<img src="https://example.com/a.png">')}`
      ),
    ],
    [
      "a field in its mark",
      beside(
        `${drawnBox("h-6 w-11")}${placedBox("left-1 top-1 size-4", '<input type="week">')}`
      ),
      2,
    ],
    [
      "a link for its mark",
      beside(
        `${drawnBox("h-6 w-11")}<a href="/news" class="absolute left-1 top-1 size-4 bg-white"></a>`
      ),
    ],
    [
      "a box taller than a control's",
      beside(`${drawnBox("h-20 w-40")}${placedBox("left-1 top-1 size-4")}`),
    ],
  ])(
    "with %s stays its boxes, and is said to be left out",
    (_, html, form = 1) => {
      expect(JSON.stringify(paste(html).nodes)).not.toMatch(CONTROL_RE);
      expect(warned(html).form).toBe(form);
    }
  );
});

const THUMB = `<span class="h-5 w-5 rounded-full bg-white"></span>`;

describe("a control a page draws and names by its role", () => {
  it.each([
    [
      "a hidden field in its label",
      `<label class="flex">${hiddenBox()}${BOX}<textarea class="hidden" autocomplete="one-time-code">4821</textarea></label>`,
    ],
    [
      "a hidden list in its label",
      `<label class="flex">${hiddenBox()}${BOX}<select class="hidden"><option>4821</option></select></label>`,
    ],
    [
      "a field in what names it for screen readers",
      `<div>${hiddenBox('aria-labelledby="a"')}${BOX}<p id="a" class="sr-only"><textarea>4821</textarea></p></div>`,
    ],
  ])("is not named by what %s holds", (_, html) => {
    expect(JSON.stringify(paste(html).nodes)).toMatch(CONTROL_RE);
    expect(JSON.stringify(paste(html).nodes)).not.toContain("4821");
  });

  it.each([
    [
      "a switch that is on",
      `<button type="button" role="switch" aria-checked="true" class="h-6 w-11 bg-primary">${THUMB}</button>`,
      instance("Switch", { checked: true }),
    ],
    [
      "a checkbox that is not ticked, its words its label",
      `<div role="checkbox" aria-checked="false" class="flex gap-2">${BOX}<span>I accept</span></div>`,
      instance("Checkbox", { label: "I accept" }),
    ],
    [
      "one in the label of its words",
      `<label class="flex"><button role="checkbox" aria-checked="true" class="h-4 w-4 border"></button> I accept</label>`,
      instance("Checkbox", { checked: true, label: "I accept" }),
    ],
    [
      "one named for screen readers alone",
      `<button role="switch" aria-label="Weekly news" class="h-6 w-11 bg-primary"></button>`,
      { ...instance("Switch", {}), name: "Weekly news" },
    ],
    [
      "one with words for screen readers alone",
      `<button role="switch" class="h-6 w-11 bg-primary"><span class="sr-only">Weekly news</span>${THUMB}</button>`,
      { ...instance("Switch", {}), name: "Weekly news" },
    ],
    [
      "one that is disabled and has an error",
      `<button role="switch" aria-disabled="true" aria-invalid="true" class="bg-primary"></button>`,
      instance("Switch", { disabled: true, invalid: true }),
    ],
    [
      "one that is disabled with its fieldset",
      `<fieldset disabled><button role="switch" class="bg-primary"></button></fieldset>`,
      instance("Switch", { disabled: true }),
    ],
    [
      "one whose words are a sign that is no tick",
      `<button role="checkbox" class="border">★</button>`,
      instance("Checkbox", { label: "★" }),
    ],
    [
      "one with the checkbox its form sends in it",
      `<div role="switch" class="bg-primary"><input type="checkbox" class="sr-only" name="news" checked>${THUMB}</div>`,
      instance("Switch", { checked: true, name: "news" }),
    ],
    [
      "one with the checkbox its form sends beside it, whose state it says itself",
      `<div><button role="checkbox" aria-checked="false" class="border"></button><input type="checkbox" aria-hidden="true" name="terms" checked disabled></div>`,
      instance("Checkbox", { disabled: true, name: "terms" }),
    ],
  ])("comes in: %s", (_, html, expected) => {
    const [node] = paste(html).nodes;
    const found = node?.type === "column" ? node.children : [node];
    expect(found).toEqual([{ ...expected, id: expect.any(String) }]);
    expect(warned(html)).toEqual({ controlLook: 1 });
  });

  it("comes in unticked where it is neither ticked nor not, and says so as a look", () => {
    const html = `<button role="checkbox" aria-checked="mixed">All</button>`;
    expect(layer(html)).toEqual(instance("Checkbox", { label: "All" }));
    expect(warned(html)).toEqual({ controlLook: 1 });
    expect(
      warned(
        `<button role="checkbox" aria-checked="mixed" class="border">All</button>`
      )
    ).toEqual({ controlLook: 1 });
  });

  it("has the checkbox that comes after it, where several are sent beside one another", () => {
    expect(
      layer(
        `<div>${["a", "b"].map((name) => `<button role="switch" class="bg-primary"></button><input type="checkbox" aria-hidden="true" name="${name}">`).join("")}</div>`
      )
    ).toMatchObject({
      children: [{ props: { name: "a" } }, { props: { name: "b" } }],
    });
  });

  it("has the checkbox in its place in turn, where all are sent after them", () => {
    const html = `<div>${`<button role="switch" class="bg-primary"></button>`.repeat(2)}<input type="checkbox" aria-hidden="true" name="a"><input type="checkbox" aria-hidden="true" name="b"></div>`;
    expect(layer(html)).toMatchObject({
      children: [{ props: { name: "a" } }, { props: { name: "b" } }],
    });
    expect(warned(html)).toEqual({ controlLook: 2 });
  });

  it("has the checkbox beside the box around it alone", () => {
    const html = `<div><div><button role="switch" class="bg-primary"></button></div><input type="checkbox" aria-hidden="true" name="news"></div>`;
    expect(layer(html)).toMatchObject({
      children: [{ children: [{ props: { name: "news" } }] }],
    });
    expect(warned(html)).toEqual({ controlLook: 1 });
  });

  it("leaves a checkbox beside it with a drawing of its own to that one", () => {
    expect(
      layer(
        `<div><button role="switch" class="bg-primary"></button>${hiddenBox('name="news" checked')}${TRACK}</div>`
      )
    ).toMatchObject({
      children: [
        { component: "Switch", props: {} },
        { component: "Switch", props: { checked: true, name: "news" } },
      ],
    });
  });

  it("says that its words lose their formatting", () => {
    expect(
      warned(`<div role="checkbox">I <b>accept</b> the terms</div>`)
    ).toEqual({ inline: 1 });
  });

  it.each([
    [
      "an alert dialog's words",
      `<div role="alertdialog"><h2>Delete it?</h2><p>For good. <span role="checkbox">Do not ask</span></p><button>Cancel</button><button>Delete</button></div>`,
      "Checkbox",
    ],
    [
      "sections that open",
      `<div><details><summary>One</summary><div role="checkbox">Do not ask</div></details><details><summary>Two</summary><p>Words</p></details></div>`,
      "Checkbox",
    ],
    [
      "what opens a section",
      `<details><summary>Alerts <span role="switch" class="h-6 w-11 bg-primary"></span></summary><p>Words</p></details>`,
      "Switch",
    ],
  ])("is not lost in %s", (_, html, component) => {
    expect(JSON.stringify(paste(html).nodes)).toContain(
      `"component":"${component}"`
    );
  });

  it.each([
    ["an icon before its words", `${ICON} Favourites`],
    ["an icon after its words", `<span>Email</span>${ICON}`],
    [
      "a tick and a colour",
      `${BOX}<span class="h-4 w-4 bg-primary"></span>Red`,
    ],
    ["a second line", "<p>Weekly news</p><p>Every Monday</p>"],
    ["an image", `<img src="https://example.com/a.png"> Weekly news`],
    ["two pictures", `${ICON}${ICON} Weekly news`],
    ["a link", `I accept the <a href="/terms">terms</a>`],
    ["a field", `Other <input type="week">`],
  ])("stays its boxes with %s", (_, inside) => {
    const html = `<div role="checkbox" class="border p-4">${inside}</div>`;
    expect(JSON.stringify(paste(html).nodes)).not.toMatch(CONTROL_RE);
  });

  it.each([
    [
      "no role",
      `<button aria-checked="true" class="h-6 w-11 bg-primary">On</button>`,
    ],
    ["another role", `<button role="tab" class="border">Plans</button>`],
  ])("stays a button with %s", (_, html) => {
    expect(JSON.stringify(paste(html).nodes)).not.toMatch(CONTROL_RE);
    expect(warned(html)).toEqual({ button: 1 });
  });

  it.each([
    [
      "the option it shows as the one chosen",
      `<button role="combobox" class="w-40 border">Pro ${ICON}</button><select aria-hidden="true" name="plan">${PLANS}</select>`,
      { items: ["Starter", "Pro"], name: "plan", value: "Pro" },
    ],
    [
      "the value its select has",
      `<button role="combobox" class="w-40 border">${ICON}</button><select class="sr-only"><option>Starter</option><option selected>Pro</option></select>`,
      { items: ["Starter", "Pro"], value: "Pro" },
    ],
    [
      "words that are none of its options as what it asks",
      `<button role="combobox" class="w-40 border">Choose a plan <span>▾</span></button><select aria-hidden="true">${PLANS}</select>`,
      { items: ["Starter", "Pro"], placeholder: "Choose a plan" },
    ],
    [
      "its state",
      `<button role="combobox" aria-invalid="true" disabled class="w-40 border">Pro</button><select aria-hidden="true">${PLANS}</select>`,
      {
        disabled: true,
        invalid: true,
        items: ["Starter", "Pro"],
        value: "Pro",
      },
    ],
  ])(
    "is a Select with the options of the select its form sends: %s",
    (_, html, props) => {
      expect(layer(`<div>${html}</div>`)).toMatchObject({
        children: [{ component: "Select", props, width: 160 }],
      });
      expect(layer(`<div>${html}</div>`)).toHaveProperty("children.length", 1);
      expect(warned(`<div>${html}</div>`)).toEqual({ controlLook: 1 });
    }
  );

  it.each([
    ["no select", `<button role="combobox">Pro</button>`, undefined],
    [
      "a select that is shown",
      `<button role="combobox">Team</button><select><option>Starter</option></select>`,
      undefined,
    ],
    [
      "other words than the option chosen",
      `<button role="combobox">Pro, 12 seats</button><select aria-hidden="true"><option>Starter</option><option selected>Pro</option></select>`,
      1,
    ],
    [
      "an icon before its words",
      `<button role="combobox">${ICON} Pro</button><select aria-hidden="true"><option>Pro</option></select>`,
      1,
    ],
  ])("is no Select with %s", (_, html, form) => {
    expect(paste(`<div>${html}</div>`).nodes).toMatchObject([
      {
        children: expect.arrayContaining([
          expect.not.objectContaining({ type: "instance" }),
        ]),
      },
    ]);
    expect(warned(`<div>${html}</div>`)).toMatchObject({ button: 1 });
    expect(warned(`<div>${html}</div>`).form).toBe(form);
  });

  it("is left to a component of the project's by its name", () => {
    const kept = paste(
      `<label>${hiddenBox()}${TRACK} Weekly news</label>`,
      ds,
      (component) => component !== "Switch"
    );
    expect(JSON.stringify(kept.nodes)).not.toMatch(CONTROL_RE);
  });
});

/** A radio a page hides, under the dot it draws for it. */
const dotted = (words: string, rest = "", dot = "h-4 w-4 border") =>
  `<label class="flex"><input type="radio" name="plan" class="sr-only" ${rest}><span class="${dot} rounded-full"></span><span>${words}</span></label>`;

describe("the radios of a question that a page draws", () => {
  it.each([
    [
      "over the radios it hides",
      `<div>${dotted("Starter")}${dotted("Pro", "checked")}</div>`,
      { items: ["Starter", "Pro"], name: "plan", value: "Pro" },
    ],
    [
      "over ones kept from screen readers, with a tick",
      `<div>${["Starter", "Pro"].map((words) => `<label><input type="radio" name="plan" aria-hidden="true">${BOX} ${words}</label>`).join("")}</div>`,
      { items: ["Starter", "Pro"], name: "plan" },
    ],
    [
      "beside the labels for them",
      `<div class="flex">${["Starter", "Pro"].map((words) => `<div><input type="radio" name="plan" id="${words}" class="opacity-0"><span class="h-4 w-4 border"></span><label for="${words}">${words}</label></div>`).join("")}</div>`,
      {
        items: ["Starter", "Pro"],
        name: "plan",
        orientation: "horizontal",
      },
    ],
    [
      "in a fieldset, with its question",
      `<fieldset><legend>Plan</legend>${dotted("Starter")}${dotted("Pro")}</fieldset>`,
      { items: ["Starter", "Pro"], label: "Plan", name: "plan" },
    ],
    [
      "with an error, disabled",
      `<div role="radiogroup" aria-invalid="true">${dotted("Starter", "disabled")}${dotted("Pro", "disabled")}</div>`,
      {
        disabled: true,
        invalid: true,
        items: ["Starter", "Pro"],
        name: "plan",
      },
    ],
    [
      "with the chosen one's dot filled",
      `<div>${dotted("Starter", "checked", "h-4 w-4 bg-primary")}${dotted("Pro")}</div>`,
      { items: ["Starter", "Pro"], name: "plan", value: "Starter" },
    ],
    [
      "by their role",
      `<div role="radiogroup"><button role="radio" aria-checked="false">Starter</button><button role="radio" aria-checked="true">Pro</button></div>`,
      { items: ["Starter", "Pro"], value: "Pro" },
    ],
    [
      "by their role, each a dot in its label",
      `<div role="radiogroup" aria-orientation="horizontal">${["Starter", "Pro"].map((words) => `<label><button role="radio" aria-checked="${words === "Pro"}" class="h-4 w-4 border"></button> ${words}</label>`).join("")}</div>`,
      {
        items: ["Starter", "Pro"],
        orientation: "horizontal",
        value: "Pro",
      },
    ],
    [
      "by their role, beside the radios their form sends",
      `<div role="radiogroup">${["Starter", "Pro"].map((words) => `<div><button role="radio" id="${words}" class="h-4 w-4 border"></button><input type="radio" name="plan" aria-hidden="true" ${words === "Pro" ? "checked" : ""}><label for="${words}">${words}</label></div>`).join("")}</div>`,
      { items: ["Starter", "Pro"], name: "plan", value: "Pro" },
    ],
  ])("come in as one RadioGroup: %s", (_, html, props) => {
    expect(layer(html)).toEqual(instance("RadioGroup", props));
    expect(warned(html).form).toBeUndefined();
  });

  it("are one group under the question their group is called by, which stays its text", () => {
    const html = `<div role="radiogroup" aria-labelledby="q"><p id="q">Plan</p><div><button role="radio">Starter</button><button role="radio">Pro</button></div></div>`;
    expect(layer(html)).toMatchObject({
      children: [
        { text: "Plan" },
        { component: "RadioGroup", props: { items: ["Starter", "Pro"] } },
      ],
    });
  });

  it("are named by their group, for screen readers alone", () => {
    expect(
      layer(
        `<div role="radiogroup" aria-label="Plan"><button role="radio">Starter</button><button role="radio">Pro</button></div>`
      )
    ).toMatchObject({ component: "RadioGroup", name: "Plan" });
  });

  it.each([
    [
      "cards with a second line",
      `<div>${dotted("<p>Starter</p><p>For one</p>")}${dotted("<p>Pro</p><p>For all</p>")}</div>`,
      2,
    ],
    [
      "cards with a picture",
      `<div>${dotted(`Starter ${ICON}`)}${dotted(`Pro ${ICON}`)}</div>`,
      2,
    ],
    [
      "colours to choose from",
      `<div>${dotted("Red", "checked", "h-8 w-8 bg-red-500")}${dotted("Blue", "", "h-8 w-8 bg-blue-500")}${dotted("Lime", "", "h-8 w-8 bg-lime-500")}</div>`,
      3,
    ],
    [
      "one of two colours, the other chosen",
      `<div>${dotted("Red", "checked", "h-6 w-6 bg-red-500")}${dotted("Blue", "", "h-6 w-6 bg-blue-500")}</div>`,
      2,
    ],
    [
      "colours by their role",
      `<div role="radiogroup">${["red", "blue", "lime"].map((color) => `<div role="radio" class="flex border"><span class="h-8 w-8 bg-${color}-500"></span>${color}</div>`).join("")}</div>`,
      undefined,
    ],
    [
      "icons by their role",
      `<div role="radiogroup"><button role="radio" class="border">${ICON} Light</button><button role="radio" class="border">${ICON} Dark</button></div>`,
      undefined,
    ],
    [
      "two drawings for one",
      `<div>${dotted("Starter")}${dotted(`${BOX}Pro`)}</div>`,
      2,
    ],
    [
      "cards by their role",
      `<div role="radiogroup"><button role="radio"><p>Starter</p><p>For one</p></button><button role="radio"><p>Pro</p><p>For all</p></button></div>`,
      undefined,
    ],
    [
      "words among them",
      `<div role="radiogroup"><button role="radio">Starter</button><p>For one</p><button role="radio">Pro</button></div>`,
      undefined,
    ],
    [
      "one by its role",
      `<div role="radiogroup"><button role="radio">Starter</button></div>`,
      undefined,
    ],
    [
      "no group of theirs",
      `<div><button role="radio">Starter</button><button role="radio">Pro</button></div>`,
      undefined,
    ],
  ])("stay their boxes: %s", (_, html, form) => {
    expect(JSON.stringify(paste(html).nodes)).not.toContain("RadioGroup");
    expect(warned(html).form).toBe(form);
  });
});

describe("a dialog, a menu or a bar HTML names for a system component", () => {
  it.each<
    [
      name: string,
      html: string,
      expected: unknown,
      left?: Record<string, number>,
    ]
  >([
    [
      "an alert dialog as an AlertDialog, open, its two answers what cancels and what goes on",
      `<div role="alertdialog" aria-labelledby="t" aria-describedby="d">
        <h2 id="t">Delete the project?</h2>
        <p id="d">Its pages go with it.</p>
        <div><button>Keep it</button><button>Delete</button></div>
      </div>`,
      instance("AlertDialog", {
        action: "Delete",
        cancel: "Keep it",
        description: "Its pages go with it.",
        open: true,
        title: "Delete the project?",
      }),
    ],
    [
      "an alert dialog with one answer as one that has nothing to cancel, named by its label",
      `<dialog role="alertdialog" aria-label="Signed out"><button>Sign in</button></dialog>`,
      instance("AlertDialog", {
        action: "Sign in",
        cancel: "",
        open: true,
        title: "Signed out",
      }),
    ],
    [
      "a list of pages as a Pagination, on the page it marks",
      `<nav aria-label="Pagination"><ul>
        <li><a href="?p=1">Previous</a></li><li><a href="?p=1">1</a></li>
        <li><a href="?p=2" aria-current="page">2</a></li><li><span>…</span></li>
        <li><a href="?p=9">9</a></li><li><a href="?p=3">Next</a></li>
      </ul></nav>`,
      instance("Pagination", { page: 2, pageCount: 9 }),
    ],
    [
      "a step beside the pages with its own words, or with none when it is an arrow",
      `<nav aria-label="Blog pagination"><a><span class="sr-only">Previous</span><span>‹</span></a><a>1</a><span aria-current="page">2</span><a>Older posts</a></nav>`,
      instance("Pagination", {
        next: "Older posts",
        page: 2,
        pageCount: 2,
        previous: "",
      }),
    ],
    [
      "a menubar as a Menubar, its closed menus with their keys and separators",
      `<ul role="menubar">
        <li role="none"><a role="menuitem" aria-haspopup="true">File</a>
          <ul role="menu" hidden>
            <li role="menuitem">New <kbd>⌘N</kbd></li>
            <li role="menuitem">Open… <span>Ctrl+O</span></li>
            <li role="separator"></li>
            <li role="menuitem">Print</li>
          </ul></li>
        <li role="none"><a role="menuitem" aria-controls="edit">Edit</a></li>
        <li role="none"><a role="menuitem">Help</a></li>
      </ul>`,
      instance("Menubar", {
        items: [
          "File:",
          { label: "New", shortcut: "⌘N" },
          { label: "Open…", shortcut: "Ctrl+O" },
          "-",
          "Print",
          "Edit:",
          "Help:",
        ],
      }),
    ],
    [
      "a toolbar as a Toolbar of its buttons, links and lines",
      `<div role="toolbar" aria-orientation="vertical">
        <div role="group"><button>Undo</button><button aria-label="Redo">↷</button></div>
        <div style="width: 1px; background: #111111"></div>
        <a href="/help">Help</a><hr>
      </div>`,
      instance("Toolbar", {
        items: ["Undo", "Redo", "-", { href: "/help", label: "Help" }],
        orientation: "vertical",
      }),
      { controlLook: 1 },
    ],
    [
      "a site's menu whose lists open as a NavigationMenu of links and panels",
      `<nav><ul>
        <li><button aria-haspopup="true">Products</button><ul>
          <li><a href="/analytics"><strong>Analytics</strong><span>What people do</span></a></li>
          <li><a href="/reports" aria-current="page">Reports</a></li></ul></li>
        <li><a href="/pricing">Pricing</a></li>
        <li><a href="#">Docs</a></li>
      </ul></nav>`,
      instance("NavigationMenu", {
        current: "Reports",
        items: [
          "Products:",
          { href: "/analytics", label: "Analytics" },
          { href: "/reports", label: "Reports" },
          "-",
          { href: "/pricing", label: "Pricing" },
          "Docs",
        ],
      }),
      { itemDetail: 1 },
    ],
  ])("comes in: %s", (_, html, expected, left = {}) => {
    expect(layer(html)).toEqual(expected);
    expect(warned(html)).toEqual(left);
  });

  it.each([
    [
      "its answers the other way round",
      "<button>Delete</button><button>Cancel</button>",
      { action: "Delete", cancel: "Cancel" },
    ],
    [
      "its answers in a reversed row",
      `<div class="flex flex-row-reverse"><button>Elimina</button><button>Annulla</button></div>`,
      { action: "Elimina", cancel: "Annulla" },
    ],
    [
      "each answer in a box of its own",
      "<div><span><button>Cancel</button></span><span><button>Delete</button></span></div>",
      { action: "Delete", cancel: "Cancel" },
    ],
    [
      "an input as an answer",
      `<button>Cancel</button><input type="submit" value="Delete">`,
      { action: "Delete", cancel: "Cancel" },
    ],
    [
      "a cross beside its two answers",
      `<button aria-label="Close"><span aria-hidden="true">×</span></button><p>Gone.</p><div><button>Cancel</button><button>Delete</button></div>`,
      { action: "Delete", cancel: "Cancel" },
    ],
    [
      "a button that answers nothing",
      "<button>Show details</button><p>Your session ended.</p><button>Sign in</button>",
      { action: "Sign in", cancel: "" },
    ],
    [
      "an answer with a line break that does not show",
      "<button>Can<br hidden>cel</button><button>Delete</button>",
      { action: "Delete", cancel: "Cancel" },
    ],
    [
      "a bar of tools",
      `<div role="toolbar"><button>Bold</button></div><button>Sign in</button>`,
      { action: "Sign in", cancel: "" },
    ],
  ])("reads an alert dialog's answers: %s", (_, inside, props) => {
    expect(
      layer(`<div role="alertdialog"><h2>Sure?</h2>${inside}</div>`)
    ).toMatchObject({ component: "AlertDialog", props });
  });

  it("describes an alert dialog with its first line of words, and keeps what stands beside it", () => {
    expect(
      layer(`<div role="alertdialog" aria-describedby="d"><h2>Delete the project?</h2>
        <div id="d"><p>Type its name.</p><input type="password"><ul><li>Pages</li></ul></div>
        <button>Delete</button></div>`)
    ).toMatchObject({
      children: [
        { children: [{ component: "PasswordInput" }, { type: "column" }] },
      ],
      props: { description: "Type its name." },
    });
  });

  it.each([
    [
      "by a class, with words for screen readers",
      `<li class="active"><span>2 <span class="sr-only">(current)</span></span></li>`,
    ],
    ["as true", `<li><a href="?p=2" aria-current="true">2</a></li>`],
    ["as the one that is no link", "<li><span>2</span></li>"],
    [
      "as the one that is filled",
      `<li><a href="?p=2" class="bg-primary">2</a></li>`,
    ],
  ])("finds the page a list of pages marks %s", (_, second) => {
    const html = `<nav aria-label="pagination"><ul><li><a href="?p=1">1</a></li>${second}<li><a href="?p=3">3</a></li></ul></nav>`;
    expect(layer(html)).toMatchObject({ props: { page: 2, pageCount: 3 } });
    expect(warned(html)).not.toHaveProperty("currentPage");
  });

  it("numbers pages as they are written, and says when none is marked", () => {
    const html = `<nav aria-label="pagination"><a>« Previous</a><a>1</a><a>2</a><span>…</span>
      <a><span class="sr-only">Last page, </span>1,024</a><a>Next »</a></nav>`;
    expect(layer(html)).toEqual(instance("Pagination", { pageCount: 1024 }));
    expect(warned(html)).toEqual({ currentPage: 1 });
  });

  it("takes a list that is a menubar for one, in a nav of its own", () => {
    expect(
      paste(
        `<nav><ul role="menubar" class="flex"><li role="none"><a role="menuitem">File</a><ul role="menu" class="hidden"><li role="menuitem">New</li></ul></li></ul></nav>`
      ).nodes
    ).toMatchObject([
      {
        children: [
          { component: "Menubar", props: { items: ["File:", "New"] } },
        ],
      },
    ]);
  });

  it("comes in: a menu bar's menu that stands elsewhere, by the id its item controls", () => {
    const html = `<div role="menubar"><button role="menuitem" aria-controls="m">View</button></div>
      <div role="menu" id="m" hidden><div role="menuitem">Zoom in</div></div>`;
    expect(layer(html)).toEqual(
      instance("Menubar", { items: ["View:", "Zoom in"] })
    );
  });

  it.each([
    ["its list placed over the page", "<ul>", `<ul class="absolute">`],
    [
      "its list hidden in a bar laid out in a row",
      `<ul class="flex">`,
      `<ul class="hidden">`,
    ],
  ])("takes a site's list for a menu by %s", (_, bar, list) => {
    expect(
      layer(
        `<nav>${bar}<li>Products ▾${list}<li><a href="/a">Analytics</a></li></ul></li></ul></nav>`
      )
    ).toMatchObject({
      component: "NavigationMenu",
      props: { items: ["Products:", { href: "/a", label: "Analytics" }] },
    });
  });

  it("puts the menu of a header that holds more in its place, the rest as they are", () => {
    const [header] = paste(`<nav class="flex gap-4 bg-primary">
      <a href="/">Acme</a>
      <ul class="flex"><li><a href="#">Products</a><ul class="hidden"><li><a href="/a">Analytics</a></li></ul></li></ul>
      <a href="/login">Sign in</a>
    </nav>`).nodes;
    expect(header).toMatchObject({
      children: [
        { text: "Acme" },
        { component: "NavigationMenu" },
        { text: "Sign in" },
      ],
      fill: "$color-primary",
      type: "row",
    });
  });

  it("holds what an alert dialog has besides its words and its answers", () => {
    const [dialog] = paste(`<div role="alertdialog">
      <header><h2>Delete the project?</h2></header>
      <p>Its pages go with it.</p>
      <label>Its name <input type="password"></label>
      <footer class="flex p-4"><button>Cancel</button><button>Delete</button></footer>
    </div>`).nodes;
    expect(dialog).toMatchObject({
      children: [{ component: "PasswordInput", props: { label: "Its name" } }],
      component: "AlertDialog",
    });
    expect(dialog).toHaveProperty("children.length", 1);
  });

  it.each([
    [
      "a plain dialog",
      "<dialog open><h2>Rename</h2><button>Save</button></dialog>",
    ],
    [
      "an alert dialog of three answers",
      `<div role="alertdialog"><h2>Save?</h2><button>Yes</button><button>No</button><button>Later</button></div>`,
    ],
    [
      "an alert dialog without a title",
      `<div role="alertdialog"><button>OK</button></div>`,
    ],
    [
      "a header's links",
      `<nav><ul class="flex gap-4"><li><a href="/a">A</a></li><li><a href="/b">B</a></li></ul></nav>`,
    ],
    [
      "a sidebar's lists in lists",
      `<nav><ul><li>Guides<ul><li><a href="/a">Install</a></li></ul></li></ul></nav>`,
    ],
    [
      "a sidebar's list that is folded away",
      `<nav><ul class="flex flex-col"><li><button aria-expanded="false">Guides</button><ul class="hidden"><li><a href="/a">Install</a></li></ul></li></ul></nav>`,
    ],
    [
      "a sidebar whose items have a menu of their own beside the list",
      `<nav><ul><li><a href="/g">Guides</a><button aria-haspopup="menu">…</button><ul><li><a href="/a">Install</a></li></ul></li></ul></nav>`,
    ],
    [
      "a footer's columns",
      `<nav class="flex"><div><h3>Company</h3><ul><li><a href="/a">About</a></li></ul></div></nav>`,
    ],
    [
      "pages that are not numbered",
      `<nav aria-label="Pagination"><a>Newer</a><a>Older</a></nav>`,
    ],
    [
      "a toolbar with a field in it",
      `<div role="toolbar"><button>Undo</button><input type="number"></div>`,
    ],
    [
      "a toolbar with words in it",
      `<div role="toolbar"><button>Undo</button><p>Saved</p></div>`,
    ],
    [
      "a toolbar with a picture on a button",
      `<div role="toolbar"><button>Pen<img src="https://example.com/pen.png"></button></div>`,
    ],
    [
      "a toolbar whose button is called as a separator is",
      `<div role="toolbar"><button>-</button><button>+</button></div>`,
    ],
    [
      "a toolbar's button no one named",
      `<div role="toolbar"><button><svg viewBox="0 0 1 1"></svg></button></div>`,
    ],
    [
      "a menubar with a field in it",
      `<div role="menubar"><button role="menuitem">File</button><input type="search"></div>`,
    ],
    [
      "a menubar with a button of its own",
      `<div role="menubar"><button role="menuitem">File</button><button>Share</button></div>`,
    ],
    [
      "a menubar with a menu in a menu",
      `<ul role="menubar"><li><a role="menuitem">File</a><ul role="menu" hidden><li role="none"><a role="menuitem" aria-haspopup="true">Share</a><ul role="menu"><li role="menuitem">Email</li></ul></li></ul></li></ul>`,
    ],
    [
      "a menubar whose menu says nothing of its items",
      `<ul role="menubar"><li><a role="menuitem">File</a><ul hidden><li>New</li></ul></li></ul>`,
    ],
    [
      "pages with a line about them",
      `<nav aria-label="Pagination"><p>Showing 1 to 10 of 97</p><a>1</a><a>2</a></nav>`,
    ],
    [
      "pages with links to the first and the last",
      `<nav aria-label="Pagination"><a>First</a><a>Previous</a><a>1</a><a>2</a><a>Next</a><a>Last</a></nav>`,
    ],
    [
      "pages with a choice of rows",
      `<nav aria-label="Pagination"><a>1</a><a>2</a><a>Next</a><span>Rows:</span><button>10</button><button>50</button></nav>`,
    ],
    [
      "pages whose last is not said",
      `<nav aria-label="Pagination"><a>1</a><a>2</a><span>…</span></nav>`,
    ],
    [
      "pages whose last is not said, by an icon",
      `<nav aria-label="Pagination"><a>1</a><a>2</a><span><svg viewBox="0 0 1 1"></svg></span><a>Next</a></nav>`,
    ],
    [
      "a sidebar's section with a menu of its own",
      `<nav><ul><li><span>Projects</span><button aria-haspopup="menu" aria-label="Project options"><svg viewBox="0 0 1 1"></svg></button><ul><li><a href="/a">Alpha</a></li></ul></li></ul></nav>`,
    ],
    [
      "a sidebar's list that is unfolded",
      `<nav><ul><li><button aria-haspopup="true" aria-expanded="true">Guides</button><ul><li><a href="/a">Install</a></li></ul></li></ul></nav>`,
    ],
    [
      "a footer whose lists a wider page shows",
      `<nav><ul class="flex"><li><h3>Company</h3><ul class="hidden md:block"><li><a href="/a">About</a></li></ul></li></ul></nav>`,
    ],
    [
      "a site's menu whose panel holds more than links",
      `<nav><ul><li><a aria-haspopup="true">Products</a><div class="absolute"><h3>By team</h3><ul><li><a href="/a">Design</a></li></ul><button>Contact sales</button></div></li></ul></nav>`,
    ],
    [
      "a site's menu with a logo in it",
      `<nav><ul><li><a href="/"><img src="https://example.com/logo.png"></a></li><li><a aria-haspopup="true">Products</a><ul><li><a href="/a">Design</a></li></ul></li></ul></nav>`,
    ],
    ["an empty menubar", `<div role="menubar"><p>Soon</p></div>`],
  ])("stays the boxes it is: %s", (_, html) => {
    const named = [
      "AlertDialog",
      "Dialog",
      "Menubar",
      "NavigationMenu",
      "Pagination",
      "Toolbar",
    ];
    const text = JSON.stringify(paste(html).nodes);
    expect(named.filter((name) => text.includes(`"${name}"`))).toEqual([]);
  });

  it.each([
    [
      "its own look, and its icons",
      `<div role="toolbar"><button class="bg-primary" aria-label="Bold"><svg viewBox="0 0 1 1"></svg></button></div>`,
      { controlLook: 1, svg: 1 },
    ],
    [
      "which of its tools are pressed or off",
      `<div role="toolbar"><button aria-pressed="true">Bold</button><button disabled>Undo</button><button aria-pressed="false">Italic</button></div>`,
      { itemDetail: 2 },
    ],
    [
      "a tick in a menu, and where its item goes",
      `<div role="menubar"><button role="menuitem" aria-controls="m">View</button><div role="menu" id="m" hidden><div role="menuitemcheckbox" aria-checked="true">Grid</div><a role="menuitem" href="/zoom">Zoom</a></div></div>`,
      { itemDetail: 2 },
    ],
    [
      "where a site's menu's item goes itself, and a link's second line",
      `<nav><ul><li><a href="/products" aria-haspopup="true">Products</a><ul><li><a href="/a"><span>Analytics</span><span>What people do</span></a></li></ul></li></ul></nav>`,
      { itemDetail: 2 },
    ],
  ])("says what it does not carry: %s", (_, html, kinds) => {
    expect(warned(html)).toEqual(kinds);
  });
});

describe("a label", () => {
  it("comes in as a Label beside the control it is for", () => {
    const html = `<div><label for="pw">Password</label><input id="pw" type="password"></div>`;
    expect(paste(html).nodes).toMatchObject([
      {
        children: [
          { component: "Label", from: "@ultrapaint/system", text: "Password" },
          { component: "PasswordInput", props: {} },
        ],
      },
    ]);
    expect(warned(html)).toEqual({});
  });

  it("keeps the look and the links of its words in a text of its own", () => {
    expect(
      layer(
        `<label style="color: #111111; font-weight: 600">I accept the <a href="/terms">terms</a></label>`
      )
    ).toMatchObject({
      children: [
        {
          color: "$color-ink",
          runs: [{ text: "I accept the " }, { link: "/terms", text: "terms" }],
          text: "I accept the terms",
          type: "text",
          weight: 600,
        },
      ],
      component: "Label",
    });
  });

  it.each([
    ["before it", `<label>Password <input type="password"></label>`],
    ["after it", `<label><input type="password"> Password</label>`],
    [
      "in blocks of their own",
      `<label class="flex flex-col"><div>Password</div><div class="relative"><input type="password"></div></label>`,
    ],
  ])(
    "around a control and its words, %s, is that control with its label",
    (_, html) => {
      expect(layer(html)).toEqual(
        instance("PasswordInput", { label: "Password" })
      );
    }
  );

  it("around a control stands where it stood, as wide as itself or else as the control", () => {
    expect(
      layer(
        `<label class="mb-4">Guests <input type="number" class="w-full mt-1"></label>`
      )
    ).toEqual(
      instance(
        "NumberInput",
        { label: "Guests" },
        { margin: { bottom: "$spacing-4" }, width: "fill" }
      )
    );
  });

  it.each([
    ["w-64", "w-full", 256],
    ["w-full", "w-64", 256],
    ["w-full", "", "fill"],
  ])(
    "around a control in a box, %s around %s, is as wide as the control is drawn",
    (box, control, width) => {
      expect(
        layer(
          `<label>Guests <div class="${box}"><input type="number" class="${control}"></div></label>`
        )
      ).toEqual(instance("NumberInput", { label: "Guests" }, { width }));
    }
  );

  it("keeps the space between the elements its words are in", () => {
    expect(
      layer("<label><span>Card</span> <span>number</span></label>")
    ).toMatchObject({ component: "Label", text: "Card number" });
    expect(
      layer(
        `<label><span>Card</span> <span>number</span> <input type="number"></label>`
      )
    ).toEqual(instance("NumberInput", { label: "Card number" }));
  });

  it("says the look of what is between it and its control is not carried", () => {
    expect(
      warned(
        `<label>Guests <div class="rounded-lg border"><input type="number"></div></label>`
      )
    ).toEqual({ controlLook: 1 });
  });

  it("takes no words of a select's options for the control's label", () => {
    expect(
      layer(
        "<label>Colours <select multiple><option>Red</option></select></label>"
      )
    ).toEqual(
      instance("Listbox", { items: ["Red"], label: "Colours", multiple: true })
    );
  });

  it("around a control left out is a Label of its words", () => {
    const html = `<label class="flex"><input type="week"><span>First week</span></label>`;
    expect(layer(html)).toEqual({
      component: "Label",
      from: "@ultrapaint/system",
      text: "First week",
      type: "instance",
    });
    expect(warned(html)).toEqual({ form: 1 });
  });

  it.each([
    [
      "a Checkbox",
      `<label><input type="checkbox" checked> Remember me</label>`,
      instance("Checkbox", { checked: true, label: "Remember me" }),
    ],
    [
      "a Switch",
      `<label class="flex"><span>Weekly news</span><input type="checkbox" role="switch"></label>`,
      instance("Switch", { label: "Weekly news" }),
    ],
    [
      "an Input",
      `<label>Email <input type="email"></label>`,
      instance("Input", { label: "Email", type: "email" }),
    ],
    [
      "a Textarea, none of its text in the label",
      "<label>Note <textarea>Hello</textarea></label>",
      instance("Textarea", { label: "Note", value: "Hello" }),
    ],
    [
      "a Select, none of its options in the label",
      "<label>Plan <select><option>Pro</option></select></label>",
      instance("Select", { items: ["Pro"], label: "Plan", value: "Pro" }),
    ],
  ])("around %s and its words is that one with its label", (_, html, node) => {
    expect(layer(html)).toEqual(node);
    expect(warned(html)).toEqual({});
  });

  it.each([
    [
      "in a line as they are read",
      `<label class="mt-4"><input type="checkbox"> I accept the <a href="/terms">terms</a></label>`,
      { crossAlign: "center", gap: "0.5rem", margin: { top: "$spacing-4" } },
    ],
    [
      "as the label lays them out",
      `<label class="flex gap-4"><input type="checkbox"><span>I accept the <a href="/terms">terms</a></span></label>`,
      { gap: "$spacing-4" },
    ],
  ])(
    "around a checkbox and words with a link keeps the link, the two %s",
    (_, html, laid) => {
      expect(layer(html)).toMatchObject({
        ...laid,
        children: [
          { component: "Checkbox", props: {} },
          {
            runs: [
              { text: "I accept the " },
              { link: "/terms", text: "terms" },
            ],
            text: "I accept the terms",
            type: "text",
          },
        ],
        type: "row",
      });
      expect(warned(html)).toEqual({});
    }
  );

  it("around a field and words with a link is that field with its label, and says the link is lost", () => {
    const html = `<label>Password (<a href="/reset">forgot it?</a>) <input type="password"></label>`;
    expect(layer(html)).toEqual(
      instance("PasswordInput", { label: "Password (forgot it?)" })
    );
    expect(warned(html)).toEqual({ link: 1 });
  });

  it("around a checkbox and words on two lines keeps the lines, beside the box", () => {
    const html =
      "<label><input type='checkbox'> Weekly news<br>Every Monday</label>";
    expect(layer(html)).toMatchObject({
      children: [
        { component: "Checkbox", props: {} },
        { text: "Weekly news\nEvery Monday", type: "text" },
      ],
      type: "row",
    });
    expect(warned(html)).toEqual({});
  });

  it("around a checkbox is not as wide as its box, which leaves its words no room", () => {
    const html = `<label class="mt-4"><input type="checkbox" class="h-4 w-4"> Weekly news</label>`;
    expect(layer(html)).toEqual(
      instance(
        "Checkbox",
        { label: "Weekly news" },
        { margin: { top: "$spacing-4" } }
      )
    );
    expect(warned(html)).toEqual({ controlLook: 1 });
  });

  it("says an underline of its control's words is not carried", () => {
    const html = `<label><input type="checkbox"> <u>Remember</u> me</label>`;
    expect(layer(html)).toEqual(instance("Checkbox", { label: "Remember me" }));
    expect(warned(html)).toEqual({ inline: 1 });
  });

  it("around a checkbox and two lines of words is a box of them", () => {
    const html = `<label class="flex"><input type="checkbox"><div><p>Weekly news</p><p>Every Monday</p></div></label>`;
    expect(layer(html)).toMatchObject({
      children: [
        { component: "Checkbox", props: {} },
        { children: [{ text: "Weekly news" }, { text: "Every Monday" }] },
      ],
    });
  });

  it.each([
    [
      "words on both sides of its control",
      `<label>Price <input type="number"> CHF</label>`,
      ["text", "NumberInput", "text"],
    ],
    [
      "two controls",
      `<label>From <input type="number"><input type="number"></label>`,
      ["text", "NumberInput", "NumberInput"],
    ],
    [
      "an image",
      `<label>Photo <img src="/a.png"><input type="file"></label>`,
      ["text", "image", "FileInput"],
    ],
    [
      "words apart",
      `<label class="flex"><span>Password</span><a href="/reset">Forgot?</a></label>`,
      ["text", "text"],
    ],
  ])("holding %s is a box of them", (_, html, held) => {
    const { children } = layer(html) as unknown as {
      children: readonly { component?: string; type: string }[];
    };
    expect(children.map((c) => c.component ?? c.type)).toEqual(held);
  });
});

describe("the radios of one question", () => {
  const option = (words: string, rest = "", name = "plan") =>
    `<label><input type="radio" name="${name}" ${rest}> ${words}</label>`;
  const TWO = `${option("Starter")}${option("Pro", "checked")}`;
  const PLAN = { items: ["Starter", "Pro"], name: "plan", value: "Pro" };

  it.each([
    [
      "labels around them",
      `<div class="mt-4 w-64">${TWO}</div>`,
      instance("RadioGroup", PLAN, {
        margin: { top: "$spacing-4" },
        width: 256,
      }),
    ],
    [
      "labels beside them",
      `<div><p><input type="radio" id="a" name="plan" value="1"><label for="a">Starter</label></p><p><input type="radio" id="b" name="plan" value="2" checked><label for="b">Pro</label></p></div>`,
      instance("RadioGroup", PLAN),
    ],
    [
      "none chosen",
      `<div>${option("Starter")}${option("Pro")}</div>`,
      instance("RadioGroup", { items: ["Starter", "Pro"], name: "plan" }),
    ],
    [
      "a row",
      `<div class="flex">${TWO}</div>`,
      instance("RadioGroup", { ...PLAN, orientation: "horizontal" }),
    ],
    [
      "a flex column",
      `<div class="flex flex-col">${TWO}</div>`,
      instance("RadioGroup", PLAN),
    ],
    [
      "a legend",
      `<fieldset><legend>Your plan</legend>${TWO}</fieldset>`,
      instance("RadioGroup", { ...PLAN, label: "Your plan" }),
    ],
    [
      "a legend over a row",
      `<fieldset disabled><legend>Your plan</legend><div class="flex">${TWO}</div></fieldset>`,
      instance("RadioGroup", {
        ...PLAN,
        disabled: true,
        label: "Your plan",
        orientation: "horizontal",
      }),
    ],
    [
      "a legend for screen readers alone",
      `<fieldset><legend class="sr-only">Your plan</legend>${TWO}</fieldset>`,
      instance("RadioGroup", PLAN, { name: "Your plan" }),
    ],
    [
      "a name for screen readers alone",
      `<div role="radiogroup" aria-label="Your plan">${TWO}</div>`,
      instance("RadioGroup", PLAN, { name: "Your plan" }),
    ],
    [
      "an error",
      `<div role="radiogroup" aria-invalid="true">${TWO}</div>`,
      instance("RadioGroup", { ...PLAN, invalid: true }),
    ],
    [
      "every one disabled",
      `<div>${option("Starter", "disabled")}${option("Pro", "checked disabled")}</div>`,
      instance("RadioGroup", { ...PLAN, disabled: true }),
    ],
  ])("with %s are one RadioGroup", (_, html, expected) => {
    expect(layer(html)).toEqual(expected);
    expect(warned(html)).toEqual({});
  });

  it("keep the box around the one that holds them, with what is beside it", () => {
    expect(
      layer(`<form class="p-6"><h2>Plan</h2><div>${TWO}</div></form>`)
    ).toMatchObject({
      children: [{ text: "Plan" }, { component: "RadioGroup", props: PLAN }],
      type: "column",
    });
  });

  it("are a RadioGroup each where a fieldset holds two questions, its legend a text", () => {
    const html = `<fieldset><legend>Your plan</legend><div>${TWO}</div><div>${option("Monthly", "", "paid")}${option("Yearly", "", "paid")}</div></fieldset>`;
    expect(layer(html)).toMatchObject({
      children: [
        { text: "Your plan" },
        { component: "RadioGroup", props: PLAN },
        {
          component: "RadioGroup",
          props: { items: ["Monthly", "Yearly"], name: "paid" },
        },
      ],
    });
    expect(warned(html)).toEqual({});
  });

  it.each([
    [
      "their own look",
      `<div class="border"><label class="border">${option("Starter").slice(7)}${option("Pro")}</div>`,
      { controlLook: 1 },
    ],
    [
      "formatted words",
      `<div>${option("<b>Starter</b>")}${option("Pro")}</div>`,
      { inline: 1 },
    ],
    ["a grid", `<div class="grid">${TWO}</div>`, { grid: 1 }],
    [
      "one of them disabled",
      `<div>${option("Starter")}${option("Pro", "disabled")}</div>`,
      { itemDetail: 1 },
    ],
  ])("say of %s that it is not carried", (_, html, expected) => {
    expect(layer(html)).toMatchObject({ component: "RadioGroup" });
    expect(warned(html)).toEqual(expected);
  });

  it.each([
    [
      "names that differ",
      `<div>${option("Starter", "", "a")}${option("Pro", "", "b")}</div>`,
    ],
    [
      "no name",
      `<div>${option("Starter", "", "")}${option("Pro", "", "")}</div>`,
    ],
    [
      "a hint among them",
      `<div>${option("Starter")}<p>For one</p>${option("Pro")}</div>`,
    ],
    ["words twice", `<div>${option("Pro")}${option("Pro")}</div>`],
    [
      "two lines in one",
      `<div>${option("Starter")}${option("<p>Pro</p><p>CHF 20</p>")}</div>`,
    ],
    [
      "a link in one",
      `<div>${option("Starter")}${option('Pro <a href="/pro">more</a>')}</div>`,
    ],
    [
      "a field in one",
      `<div>${option("Starter")}${option("Other <input type='week'>")}</div>`,
      3,
    ],
    [
      "a picture in one",
      `<div>${option("Starter")}${option("Pro <svg></svg>")}</div>`,
    ],
    [
      "a picture among them",
      `<div>${option("Starter")}<svg></svg>${option("Pro")}</div>`,
    ],
    [
      "a swatch in one",
      `<div>${option("Starter")}${option('<span class="h-4 w-4 border"></span> Pro')}</div>`,
    ],
    [
      "a drawn line among them",
      `<div>${option("Starter")}<div class="border"></div>${option("Pro")}</div>`,
    ],
    [
      "a line among them",
      `<div>${option("Starter")}<hr>${option("Pro")}</div>`,
    ],
    [
      "one without a label",
      `<div>${option("Starter")}<input type="radio" name="plan"></div>`,
    ],
    [
      "one elsewhere in their form",
      `<form><h2>Plan</h2><div>${TWO}</div><section>${option("Team")}</section></form>`,
      3,
    ],
  ])("with %s are no group: left out, and said", (_, html, form = 2) => {
    const pasted = paste(html);
    expect(JSON.stringify(pasted.nodes)).not.toContain("RadioGroup");
    expect(warned(html).form).toBe(form);
  });
});

describe("pasting what the project has no system component for", () => {
  /** The nodes and the warnings of markup pasted where the project has no `missing`. */
  const pasteWithout = (missing: string, html: string) => {
    const { nodes, warnings } = paste(html, ds, (name) => name !== missing);
    return {
      drawn: nodes.map((n) => (n.type === "instance" ? n.component : n.type)),
      warned: warnings.map((w) => w.kind),
    };
  };

  it("leaves a control out, and says so", () => {
    expect(
      pasteWithout("Slider", `<input type="range"><input type="number">`)
    ).toEqual({ drawn: ["NumberInput"], warned: ["form"] });
  });

  it.each([
    ["Input", "<input>"],
    ["Textarea", "<textarea></textarea>"],
    ["Checkbox", `<input type="checkbox">`],
    ["Switch", `<input type="checkbox" role="switch">`],
    ["Select", "<select><option>Pro</option></select>"],
  ])("leaves out what would be its %s, and says so", (component, html) => {
    expect(pasteWithout(component, html)).toEqual({
      drawn: [],
      warned: ["form"],
    });
  });

  it("leaves out the radios of a question, and keeps their words", () => {
    expect(
      pasteWithout(
        "RadioGroup",
        `<label><input type="radio" name="a">One</label><label><input type="radio" name="a">Two</label>`
      )
    ).toEqual({ drawn: ["Label", "Label"], warned: ["form"] });
  });

  it("keeps the words of a label as a text", () => {
    expect(pasteWithout("Label", "<label>Name</label>")).toEqual({
      drawn: ["text"],
      warned: [],
    });
  });

  it("keeps a bar as its boxes", () => {
    expect(
      pasteWithout(
        "Toolbar",
        `<div role="toolbar"><button>Undo</button><button>Redo</button></div>`
      )
    ).toEqual({ drawn: ["column"], warned: ["button"] });
  });

  it("makes a Collapsible each of a run of sections", () => {
    expect(
      pasteWithout(
        "Accordion",
        "<details><summary>One</summary>A</details><details><summary>Two</summary>B</details>"
      )
    ).toEqual({ drawn: ["Collapsible", "Collapsible"], warned: [] });
  });
});

describe("a measure", () => {
  it.each<[html: string, component: string, props: object]>([
    [
      "<progress value=3 max=8>3 of 8</progress>",
      "Progress",
      { max: 8, value: 3 },
    ],
    ["<progress value=0.4></progress>", "Progress", { max: 1, value: 0.4 }],
    ["<progress max=5></progress>", "Progress", { indeterminate: true }],
    [
      "<label>Upload <progress value=2 max=1></progress></label>",
      "Progress",
      { label: "Upload", max: 1, value: 1 },
    ],
    [
      "<meter value=6 min=2 max=10>6</meter>",
      "Meter",
      { max: 10, min: 2, value: 6 },
    ],
    ["<meter value=0.5></meter>", "Meter", { max: 1, value: 0.5 }],
    [
      "<meter value=50 max=100 low=30 high=80></meter>",
      "Meter",
      { max: 100, value: 50, variant: "success" },
    ],
    [
      "<meter value=90 max=100 low=30 high=80></meter>",
      "Meter",
      { max: 100, value: 90, variant: "warning" },
    ],
    [
      "<meter value=90 max=100 low=30 high=80 optimum=10></meter>",
      "Meter",
      { max: 100, value: 90, variant: "destructive" },
    ],
    [
      "<meter value=30 max=100 low=30 high=80 optimum=10></meter>",
      "Meter",
      { max: 100, value: 30, variant: "success" },
    ],
    [
      "<meter value=80 max=100 low=30 high=80 optimum=90></meter>",
      "Meter",
      { max: 100, value: 80, variant: "success" },
    ],
  ])("%s comes in as a %s", (html, component, props) => {
    const { nodes, warnings } = paste(html);
    expect(nodes).toMatchObject([{ component }]);
    expect(nodes[0]).toHaveProperty("props", props);
    expect(warnings).toEqual([]);
  });
});

it("a measure in a disabled group is not disabled, which it has no state for", () => {
  const { nodes } = paste(
    "<fieldset disabled><progress value=0.2></progress></fieldset>"
  );
  expect(nodes).toHaveProperty("0.children.0.props", { max: 1, value: 0.2 });
});

describe("what opens and closes in its page", () => {
  it("is a Collapsible, a closed one with all it holds", () => {
    const { nodes, warnings } = paste(
      `<details class="mt-4"><summary><h3>Filters</h3><svg></svg></summary><p>Pick some.</p><input type="number"></details>`
    );
    expect(nodes).toMatchObject([
      {
        children: [{ text: "Pick some." }, { component: "NumberInput" }],
        component: "Collapsible",
        margin: { top: "$spacing-4" },
      },
    ]);
    expect(nodes[0]).toHaveProperty("props", { label: "Filters" });
    expect(warnings).toEqual([]);
  });

  it.each([
    [
      "open",
      "<details open><summary>More</summary>Words</details>",
      { label: "More", open: true },
    ],
    [
      "without a summary, by the name a browser gives it",
      "<details>Words</details>",
      { label: "Details" },
    ],
    [
      "its mark left to the component's arrow",
      `<details><summary class="flex"><span>More</span><span>+</span></summary>Words</details>`,
      { label: "More" },
    ],
  ])("is a Collapsible %s", (_, html, props) => {
    const [node] = paste(html).nodes;
    expect(node).toMatchObject({
      children: [{ text: "Words" }],
      component: "Collapsible",
    });
    expect(node).toHaveProperty("props", props);
  });

  it("is one Accordion where several are one under the other, each what its section says", () => {
    const { nodes, warnings } = paste(`<h2>Questions</h2>
      <details open><summary>One</summary><p>First.</p></details>
      <!-- the next -->
      <details><summary>Two</summary><div><p>Second.</p></div></details>
      <details><summary>Three</summary></details>
      <p>After</p>`);
    expect(nodes).toMatchObject([
      { text: "Questions" },
      { component: "Accordion" },
      { text: "After" },
    ]);
    expect(nodes[1]).toHaveProperty("props", {
      items: [
        { description: "First.", label: "One" },
        { description: "Second.", label: "Two" },
        "Three",
      ],
      multiple: true,
      value: ["One"],
    });
    expect(nodes[1]).not.toHaveProperty("children");
    expect(warnings).toEqual([]);
  });

  it("is an Accordion that opens one at a time where all share a name, holding what the open section does", () => {
    const [accordion] = paste(`<div>
      <details name="q"><summary>One</summary>First.</details>
      <details name="q" open><summary>Two</summary><p>Second.</p><ul><li>Third</li></ul></details>
    </div>`).nodes;
    expect(accordion).toMatchObject({
      children: [
        {
          children: [{ text: "Second." }, { type: "column" }],
          component: "Accordion",
        },
      ],
    });
    expect(accordion).toHaveProperty("children.0.props", {
      items: [{ description: "First.", label: "One" }, "Two"],
      value: ["Two"],
    });
  });

  it("holds the open section's words in that section's own style, not in the first one's", () => {
    const [accordion] = paste(
      `<details style="color:#ff0000"><summary>One</summary>First.</details>
      <details open><summary>Two</summary><p>Second.</p><p>Third.</p></details>`
    ).nodes;
    expect(accordion).toHaveProperty("children.0.text", "Second.");
    expect(accordion).not.toHaveProperty("children.0.color");
  });

  it.each([
    [
      "one that is closed holds more than words",
      "<details><summary>One</summary>First.</details><details><summary>Two</summary><p>A</p><p>B</p></details>",
    ],
    [
      "two say the same",
      "<details><summary>One</summary>First.</details><details><summary>One</summary>Second.</details>",
    ],
    [
      "they stand side by side",
      `<div class="flex"><details><summary>One</summary>First.</details><details><summary>Two</summary>Second.</details></div>`,
    ],
    [
      "one that is closed holds a line break",
      "<details><summary>One</summary>First.</details><details><summary>Two</summary><p>A<br>B</p></details>",
    ],
    [
      "one that is closed sets its words apart",
      `<details><summary>One</summary>First.</details><details class="flex"><summary>Two</summary><span>A</span><span>B</span></details>`,
    ],
    [
      "one that is closed holds a picture behind its words",
      `<details><summary>One</summary>First.</details><details><summary>Two</summary><div style="background-image:url(a.png)">A</div></details>`,
    ],
    [
      "there are words between them",
      "<details><summary>One</summary>First.</details>or<details><summary>Two</summary>Second.</details>",
    ],
  ])("stays a Collapsible each where %s", (_, html) => {
    const drawn = JSON.stringify(paste(html).nodes);
    expect(drawn.match(/"component":"\w+"/g)).toEqual([
      '"component":"Collapsible"',
      '"component":"Collapsible"',
    ]);
  });

  it.each([
    ["a field", "<summary>Pick <input type=number></summary>"],
    ["a link", `<summary>Pick <a href="/a">one</a></summary>`],
    [
      "two lines",
      "<summary><div>Plan</div><div>Billed monthly</div></summary>",
    ],
    ["a line break", "<summary>Plan<br>Billed monthly</summary>"],
    [
      "a rating of signs",
      `<summary class="flex"><span>Plan</span><span>★★★★☆</span></summary>`,
    ],
  ])(
    "stays its layers, all shown and said, where its summary holds %s",
    (_, summary) => {
      const html = `<details>${summary}<p>Words</p></details>`;
      expect(paste(html).nodes).toMatchObject([
        { children: [{}, { text: "Words" }], type: "column" },
      ]);
      expect(warned(html)).toMatchObject({ disclosure: 1 });
    }
  );

  it("keeps in an Accordion the words that are signs alone", () => {
    expect(
      paste(
        "<details><summary>One</summary>★★★★★</details><details><summary>Two</summary>First.</details>"
      ).nodes[0]
    ).toHaveProperty("props.items.0", { description: "★★★★★", label: "One" });
  });

  it.each([
    [
      "an icon before its label and a bold word in it",
      "<details><summary><svg></svg> <b>Key</b> points</summary>Words</details>",
      { inline: 1, svg: 1 },
    ],
    [
      "small words in its label",
      "<details><summary>Plan <small>yearly</small></summary>Words</details>",
      { inline: 1 },
    ],
    [
      "a child it holds positioned absolutely",
      `<details><summary>Plan</summary><div class="absolute top-8">Words</div></details>`,
      { inFlow: 1 },
    ],
    [
      "a grid of what it holds",
      `<details class="grid"><summary>Plan</summary><p>Words</p></details>`,
      { grid: 1 },
    ],
  ])("says what its component does not have: %s", (_, html, kinds) => {
    expect(warned(html)).toEqual(kinds);
  });
});
