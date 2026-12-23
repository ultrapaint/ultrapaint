import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import { tailwindClassReader } from "@ultrapaint/style-tailwind-v4/class-reader";
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { convertHtml } from "./convert.ts";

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
const paste = (html: string, designSystem: DesignSystem | null = ds) => {
  const document = new new Window().DOMParser().parseFromString(
    html,
    "text/html"
  ) as unknown as Document;
  let n = 0;
  return convertHtml(document, {
    classes: tailwindClassReader(designSystem),
    designSystem,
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
      "a disabled control with an error as one",
      `<input type="NUMBER" disabled aria-invalid="true">`,
      instance("NumberInput", { disabled: true, invalid: true }),
    ],
    [
      "a select of several as a Listbox of its options, the chosen ones its value",
      `<select multiple disabled aria-invalid="true">
        <optgroup label="Warm"><option selected>Red</option><option label="Amber">x</option></optgroup>
        <option selected>  Deep
          blue </option><option disabled>None</option><option></option>
        <optgroup label="Gone" disabled><option>Grey</option></optgroup>
      </select>`,
      instance("Listbox", {
        disabled: true,
        items: ["Red", "Amber", "Deep blue"],
        multiple: true,
        value: ["Red", "Deep blue"],
      }),
    ],
  ])("comes in: %s", (_, html, expected) => {
    expect(layer(html)).toEqual(expected);
    expect(warned(html)).toEqual({});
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

  it("is left out, and said, when no system component comes in for it", () => {
    const html = `<input><input type="checkbox"><input list="gone"><select><option>a</option></select><textarea></textarea><progress></progress>`;
    expect(paste(html).nodes).toEqual([]);
    expect(warned(html)).toEqual({ form: 6 });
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
      "a form control's own look",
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
    const html = `<label class="flex"><input type="checkbox"><span>Remember me</span></label>`;
    expect(layer(html)).toEqual({
      component: "Label",
      from: "@ultrapaint/system",
      text: "Remember me",
      type: "instance",
    });
    expect(warned(html)).toEqual({ form: 1 });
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
