import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import { childrenOf } from "@ultrapaint/design-document/tree";
import type { FigGuid } from "openfig-core";
import { describe, expect, it } from "vitest";
import { candidatesFor } from "./candidates.ts";
import { convertComponent, convertFrame } from "./convert.ts";
import { readFig } from "./fig.ts";
import { outlineOf } from "./outline.ts";
import { makeTokenMatcher } from "./paint.ts";
import { identity, makeFixture, PNG_BYTES, solid } from "./testing/fixture.ts";
import { weightOf } from "./text.ts";

/**
 * A file with one page holding a login frame, and a Button component set (Size=Large|Small)
 * with a Label text property, used twice on the frame, once with the label overridden.
 */
const loginFile = () => {
  const f = makeFixture();
  const labelDef: FigGuid = { localID: 5, sessionID: 9 };
  const set = f.add(f.internal, {
    componentPropDefs: [
      {
        id: labelDef,
        initialValue: { textValue: { characters: "Button" } },
        name: "Label#9:5",
        type: "TEXT",
      },
    ],
    isStateGroup: true,
    name: "Button",
    size: { x: 300, y: 120 },
    type: "FRAME",
  });
  const symbols: Record<string, FigGuid> = {};
  for (const [index, size] of ["Large", "Small"].entries()) {
    const symbol = f.add(set, {
      cornerRadius: 6,
      fillPaints: [solid(0.2, 0.4, 1)],
      name: `Size=${size}`,
      size: { x: 120, y: size === "Large" ? 48 : 32 },
      stackCounterAlignItems: "CENTER",
      stackHorizontalPadding: 16,
      stackMode: "HORIZONTAL",
      stackPrimaryAlignItems: "CENTER",
      stackVerticalPadding: 8,
      transform: identity(0, index * 60),
      type: "SYMBOL",
    });
    f.add(symbol, {
      componentPropRefs: [
        { componentPropNodeField: "TEXT_DATA", defID: labelDef },
      ],
      fillPaints: [solid(1, 1, 1)],
      fontName: {
        family: "Inter",
        postscript: "Inter-SemiBold",
        style: "Semi Bold",
      },
      fontSize: 16,
      name: "Label",
      overrideKey: { localID: 100 + index, sessionID: 9 },
      size: { x: 88, y: 24 },
      textAutoResize: "WIDTH_AND_HEIGHT",
      textData: { characters: "Button" },
      type: "TEXT",
    });
    symbols[size] = symbol;
  }

  const frame = f.add(f.page, {
    fillPaints: [solid(1, 1, 1)],
    name: "Login",
    size: { x: 400, y: 600 },
    stackCounterAlignItems: "CENTER",
    stackCounterSizing: "FIXED",
    stackHorizontalPadding: 24,
    stackMode: "VERTICAL",
    stackPrimarySizing: "FIXED",
    stackSpacing: 16,
    stackVerticalPadding: 32,
    type: "FRAME",
  });
  f.add(frame, {
    fillPaints: [solid(0.1, 0.1, 0.1)],
    fontName: { family: "Inter", postscript: "Inter-Bold", style: "Bold" },
    fontSize: 32,
    lineHeight: { units: "PERCENT", value: 120 },
    name: "Title",
    size: { x: 300, y: 40 },
    textAlignHorizontal: "CENTER",
    textAutoResize: "WIDTH_AND_HEIGHT",
    textData: { characters: "Welcome back" },
    type: "TEXT",
  });
  f.add(frame, {
    fontName: {
      family: "Inter",
      postscript: "Inter-Regular",
      style: "Regular",
    },
    fontSize: 14,
    name: "Intro",
    size: { x: 352, y: 40 },
    textAutoResize: "HEIGHT",
    textData: { characters: "Sign in to continue to your dashboard." },
    type: "TEXT",
  });
  f.add(frame, {
    fillPaints: [
      {
        image: { hash: new Uint8Array(20).fill(0xab) },
        imageScaleMode: "FILL",
        type: "IMAGE",
        visible: true,
      },
    ],
    name: "Hero",
    size: { x: 352, y: 160 },
    type: "RECTANGLE",
  });
  f.add(frame, {
    componentPropAssignments: [
      { defID: labelDef, value: { textValue: { characters: "Sign in" } } },
    ],
    name: "Button",
    size: { x: 352, y: 48 },
    stackChildAlignSelf: "STRETCH",
    symbolData: { symbolID: symbols.Large as FigGuid },
    type: "INSTANCE",
  });
  f.add(frame, {
    name: "Button",
    size: { x: 120, y: 32 },
    symbolData: { symbolID: symbols.Small as FigGuid },
    type: "INSTANCE",
  });
  f.addImage("ab".repeat(20), PNG_BYTES);
  return readFig(f.build());
};

const options = () => ({ mapping: {}, next: makeIdGenerator(["root"]) });
const SVG_SRC_RE = /^assets\/figma-[0-9a-f]{8}\.svg$/;

describe("reading a .fig file", () => {
  it("lists the pages, the frames and the components with their variants and uses", () => {
    const file = loginFile();
    expect(file.pages.map((p) => p.name)).toEqual(["Page 1"]);
    expect(file.pages[0]?.frames.map((f) => f.name)).toEqual(["Login"]);
    const [button] = file.components;
    expect(button?.key).toBe("Button");
    expect(button?.variants).toEqual({ Size: ["Large", "Small"] });
    expect(button?.props).toEqual([{ id: "9:5", name: "Label", type: "text" }]);
    expect(button?.uses).toBe(2);
    expect(button?.page).toBe("Internal Only Canvas");
  });
});

describe("converting a frame", () => {
  it("turns auto-layout into a column page, with text, image and expanded instances", () => {
    const file = loginFile();
    const frame = file.pages[0]?.frames[0];
    if (!frame) {
      throw new Error("no frame");
    }
    const { images, root, unmapped, warnings } = convertFrame(
      file,
      frame,
      options()
    );
    expect(root).toMatchObject({
      crossAlign: "center",
      fill: "#ffffff",
      gap: 16,
      name: "Login",
      padding: { bottom: 32, left: 24, right: 24, top: 32 },
      type: "page",
    });
    if (root.type !== "page") {
      throw new Error("not a page");
    }
    const [title, intro, hero, large, small] = root.children;
    expect(title).toMatchObject({
      align: "center",
      color: "#1a1a1a",
      font: "Inter",
      level: 2,
      lineHeight: "120%",
      role: "heading",
      size: 32,
      text: "Welcome back",
      type: "text",
      weight: 700,
    });
    expect(intro).toMatchObject({ role: "paragraph", width: 352 });
    expect(hero).toMatchObject({
      fit: "cover",
      height: 160,
      src: "assets/figma-abababababab.png",
      type: "image",
      width: 352,
    });
    expect(images.map((i) => i.src)).toEqual(["assets/figma-abababababab.png"]);
    // An unmapped instance is the component's own layers, with the instance's text in them.
    expect(large).toMatchObject({
      align: "center",
      crossAlign: "center",
      fill: "#3366ff",
      name: "Button",
      padding: { bottom: 8, left: 16, right: 16, top: 8 },
      radius: 6,
      type: "row",
      width: "fill",
    });
    if (large?.type !== "row") {
      throw new Error("not a row");
    }
    expect(large.children[0]).toMatchObject({ text: "Sign in", type: "text" });
    if (small?.type !== "row") {
      throw new Error("not a row");
    }
    expect(small.children[0]).toMatchObject({ text: "Button", weight: 600 });
    expect(unmapped).toEqual({ Button: 2 });
    expect(warnings).toEqual([]);
  });

  it("replaces instances with the repository's component as the mapping says", () => {
    const file = loginFile();
    const frame = file.pages[0]?.frames[0];
    if (!frame) {
      throw new Error("no frame");
    }
    const { root, unmapped } = convertFrame(file, frame, {
      ...options(),
      mapping: {
        Button: {
          component: "Button",
          kind: "component",
          propMap: {
            Label: { text: true },
            Size: { prop: "size", values: { Large: "lg", Small: "sm" } },
          },
          props: { variant: "primary" },
        },
      },
    });
    if (root.type !== "page") {
      throw new Error("not a page");
    }
    expect(root.children[3]).toMatchObject({
      component: "Button",
      from: SYSTEM_FROM,
      props: { size: "lg", variant: "primary" },
      text: "Sign in",
      type: "instance",
      width: "fill",
    });
    expect(root.children[4]).toMatchObject({
      props: { size: "sm", variant: "primary" },
      text: "Button",
    });
    expect(unmapped).toEqual({});
  });

  it("leaves out skipped components, and takes the text from the instance's layers", () => {
    const file = loginFile();
    const frame = file.pages[0]?.frames[0];
    if (!frame) {
      throw new Error("no frame");
    }
    const skipped = convertFrame(file, frame, {
      ...options(),
      mapping: { Button: { kind: "skip" } },
    });
    if (skipped.root.type !== "page") {
      throw new Error("not a page");
    }
    expect(skipped.root.children).toHaveLength(3);
    const shown = convertFrame(file, frame, {
      ...options(),
      mapping: {
        Button: {
          component: "Button",
          kind: "component",
          text: "children",
        },
      },
    });
    if (shown.root.type !== "page") {
      throw new Error("not a page");
    }
    expect(shown.root.children[3]).toMatchObject({ text: "Sign in" });
  });

  it("writes colours the design system has a token for as the first that holds it, in any space", () => {
    const file = loginFile();
    const frame = file.pages[0]?.frames[0];
    if (!frame) {
      throw new Error("no frame");
    }
    const tokens = makeTokenMatcher({
      colors: [
        {
          name: "Semantic",
          tokens: [
            { name: "color-background", value: "oklch(1 0 0)" },
            { name: "color-primary", value: "rgb(51, 102, 255)" },
          ],
        },
        { name: "Palette", tokens: [{ name: "color-white", value: "#FFF" }] },
      ],
      radius: [],
      shadows: [],
      spacing: { base: "0.25rem" },
      typography: { fonts: [], sizes: [], styles: [], weights: [] },
      version: 1,
    });
    const { root } = convertFrame(file, frame, { ...options(), tokens });
    expect(root.fill).toBe("$color-background");
    if (root.type !== "page") {
      throw new Error("not a page");
    }
    expect(root.children[3]?.fill).toBe("$color-primary");
  });

  /** A translucent bar with a background blur of 24, and `child` in it. */
  const frostedBar = (child?: Record<string, unknown>) => {
    const f = makeFixture();
    const bar = f.add(f.page, {
      effects: [{ radius: 24, type: "BACKGROUND_BLUR", visible: true }],
      fillPaints: [solid(1, 1, 1, 0.6)],
      name: "Bar",
      size: { x: 400, y: 56 },
      stackMode: "HORIZONTAL",
      type: "FRAME",
    });
    if (child) {
      f.add(bar, child);
    }
    const file = readFig(f.build());
    const [frame] = file.pages[0]?.frames ?? [];
    if (!frame) {
      throw new Error("no frame");
    }
    return { file, frame };
  };

  it("brings a background blur at half Figma's radius", () => {
    const { file, frame } = frostedBar();
    const { root, warnings } = convertFrame(file, frame, options());
    expect(root.backdropBlur).toBe(12);
    expect(warnings).toEqual([]);
  });

  it("warns of a layer blur, on a frame or a text, and leaves it out", () => {
    const layerBlur = [{ radius: 4, type: "FOREGROUND_BLUR", visible: true }];
    const frame = frostedBar({
      effects: layerBlur,
      name: "Smudge",
      size: { x: 40, y: 40 },
      stackMode: "HORIZONTAL",
      type: "FRAME",
    });
    const text = frostedBar({
      effects: layerBlur,
      fontName: {
        family: "Inter",
        postscript: "Inter-Regular",
        style: "Regular",
      },
      fontSize: 16,
      name: "Hint",
      size: { x: 40, y: 20 },
      textData: { characters: "Hint" },
      type: "TEXT",
    });
    expect(convertFrame(frame.file, frame.frame, options()).warnings).toEqual([
      '"Smudge" is blurred itself (a layer blur), which was left out',
    ]);
    expect(convertFrame(text.file, text.frame, options()).warnings).toEqual([
      '"Hint" is blurred itself (a layer blur), which was left out',
    ]);
  });

  it("brings an image fill on a frame with children as the box's image fill, with its fit, over its colour (ADR 0149)", () => {
    const f = makeFixture();
    const page = f.add(f.page, {
      name: "Landing",
      size: { x: 400, y: 300 },
      stackMode: "VERTICAL",
      type: "FRAME",
    });
    const hero = f.add(page, {
      fillPaints: [
        solid(1, 1, 1),
        {
          image: { hash: new Uint8Array(20).fill(0xab) },
          imageScaleMode: "FIT",
          type: "IMAGE",
          visible: true,
        },
      ],
      name: "Hero",
      size: { x: 400, y: 200 },
      stackMode: "VERTICAL",
      type: "FRAME",
    });
    f.add(hero, {
      fontName: { family: "Inter", postscript: "Inter", style: "Regular" },
      fontSize: 32,
      name: "Headline",
      size: { x: 200, y: 40 },
      textAutoResize: "WIDTH_AND_HEIGHT",
      textData: { characters: "Ship on Friday" },
      type: "TEXT",
    });
    f.addImage("ab".repeat(20), PNG_BYTES);
    const file = readFig(f.build());
    const [frame] = file.pages[0]?.frames ?? [];
    if (!frame) {
      throw new Error("no frame");
    }
    const { images, root, warnings } = convertFrame(file, frame, options());
    const [box] = childrenOf(root);
    const src = "assets/figma-abababababab.png";
    expect(box).toMatchObject({
      children: [{ text: "Ship on Friday", type: "text" }],
      fill: `url(${src}) center / contain no-repeat, #ffffff`,
      type: "column",
    });
    expect(images.map((image) => image.src)).toEqual([src]);
    expect(warnings).toEqual([]);
  });

  it("brings an image fill on the frame imported as the page as the page's image fill (ADR 0149)", () => {
    const f = makeFixture();
    const landing = f.add(f.page, {
      fillPaints: [
        {
          image: { hash: new Uint8Array(20).fill(0xab) },
          imageScaleMode: "STRETCH",
          type: "IMAGE",
          visible: true,
        },
        solid(0, 0, 0, 0.5),
      ],
      name: "Landing",
      size: { x: 400, y: 300 },
      stackMode: "VERTICAL",
      type: "FRAME",
    });
    f.add(landing, {
      fontName: { family: "Inter", postscript: "Inter", style: "Regular" },
      fontSize: 32,
      name: "Headline",
      size: { x: 200, y: 40 },
      textAutoResize: "WIDTH_AND_HEIGHT",
      textData: { characters: "Ship on Friday" },
      type: "TEXT",
    });
    f.addImage("ab".repeat(20), PNG_BYTES);
    const file = readFig(f.build());
    const [frame] = file.pages[0]?.frames ?? [];
    if (!frame) {
      throw new Error("no frame");
    }
    const { root, warnings } = convertFrame(file, frame, options());
    // The wash laid over the picture in Figma stays over it.
    expect(root.fill).toBe(
      "linear-gradient(#00000080, #00000080), url(assets/figma-abababababab.png) center / 100% 100% no-repeat"
    );
    expect(warnings).toEqual([]);
  });

  it("draws a free-layout page's picture once, behind its one child, the page taking the colour under it (ADR 0149)", () => {
    const f = makeFixture();
    const landing = f.add(f.page, {
      fillPaints: [
        solid(1, 1, 1),
        {
          image: { hash: new Uint8Array(20).fill(0xab) },
          imageScaleMode: "FIT",
          opacity: 0.5,
          type: "IMAGE",
          visible: true,
        },
      ],
      name: "Landing",
      size: { x: 400, y: 300 },
      type: "FRAME",
    });
    f.add(landing, {
      fontName: { family: "Inter", postscript: "Inter", style: "Regular" },
      fontSize: 32,
      name: "Headline",
      size: { x: 200, y: 40 },
      textAutoResize: "WIDTH_AND_HEIGHT",
      textData: { characters: "Ship on Friday" },
      type: "TEXT",
    });
    f.addImage("ab".repeat(20), PNG_BYTES);
    const file = readFig(f.build());
    const [frame] = file.pages[0]?.frames ?? [];
    if (!frame) {
      throw new Error("no frame");
    }
    const { root, warnings } = convertFrame(file, frame, options());
    expect(root.fill).toBe("#ffffff");
    expect(childrenOf(root)[0]?.fill).toBe(
      "url(assets/figma-abababababab.png) center / contain no-repeat, #ffffff"
    );
    // Figma's opacity on a picture is one the fill cannot say.
    expect(warnings).toEqual([
      '"Landing" has a see-through image background, drawn opaque',
    ]);
  });

  it("keeps the picture behind a frame of shapes as its fill rather than drawing the frame as one icon (ADR 0149)", () => {
    const f = makeFixture();
    const page = f.add(f.page, {
      name: "Landing",
      size: { x: 400, y: 300 },
      stackMode: "VERTICAL",
      type: "FRAME",
    });
    const card = f.add(page, {
      fillPaints: [
        {
          image: { hash: new Uint8Array(20).fill(0xab) },
          imageScaleMode: "FILL",
          type: "IMAGE",
          visible: true,
        },
      ],
      name: "Card",
      size: { x: 200, y: 100 },
      stackMode: "VERTICAL",
      type: "FRAME",
    });
    f.add(card, {
      fillPaints: [solid(1, 1, 1)],
      name: "Badge",
      size: { x: 40, y: 20 },
      type: "RECTANGLE",
    });
    f.addImage("ab".repeat(20), PNG_BYTES);
    const file = readFig(f.build());
    const [frame] = file.pages[0]?.frames ?? [];
    if (!frame) {
      throw new Error("no frame");
    }
    const { root, warnings } = convertFrame(file, frame, options());
    expect(childrenOf(root)[0]).toMatchObject({
      fill: "url(assets/figma-abababababab.png) center / cover no-repeat",
      type: "column",
    });
    expect(warnings).toEqual([]);
  });

  it("brings a background blur as the blur token that holds its length", () => {
    const { file, frame } = frostedBar();
    const tokens = makeTokenMatcher({
      blurs: [{ name: "blur-md", value: "0.75rem" }],
      colors: [],
      radius: [],
      shadows: [],
      spacing: { base: "0.25rem" },
      typography: { fonts: [], sizes: [], styles: [], weights: [] },
      version: 1,
    });
    const { root } = convertFrame(file, frame, { ...options(), tokens });
    expect(root.backdropBlur).toBe("$blur-md");
  });

  it("shows a component's definition as a page", () => {
    const file = loginFile();
    const [button] = file.components;
    if (!button) {
      throw new Error("no component");
    }
    const { root } = convertComponent(file, button, options());
    // The component's row is the page's own layout (ADR 0075).
    expect(root).toMatchObject({
      direction: "row",
      fill: "#3366ff",
      type: "page",
    });
  });

  it("makes a page of an instance or a text placed directly on a Figma page", () => {
    const f = makeFixture();
    const symbol = f.add(f.internal, {
      name: "Badge",
      size: { x: 80, y: 24 },
      stackMode: "HORIZONTAL",
      type: "SYMBOL",
    });
    f.add(symbol, {
      fontName: { family: "Inter", postscript: "Inter", style: "Regular" },
      fontSize: 12,
      name: "Label",
      size: { x: 40, y: 16 },
      textData: { characters: "New" },
      type: "TEXT",
    });
    f.add(f.page, {
      name: "Badge",
      size: { x: 80, y: 24 },
      symbolData: { symbolID: symbol },
      type: "INSTANCE",
    });
    f.add(f.page, {
      fontName: { family: "Inter", postscript: "Inter", style: "Regular" },
      fontSize: 14,
      name: "Note",
      size: { x: 200, y: 20 },
      textData: { characters: "Ship on Friday" },
      type: "TEXT",
    });
    const file = readFig(f.build());
    const [badge, note] = file.pages[0]?.frames ?? [];
    if (!(badge && note)) {
      throw new Error("no frames");
    }
    const pageOf = (frame: typeof badge, mapping = {}) => {
      const { root } = convertFrame(file, frame, { ...options(), mapping });
      if (root.type !== "page") {
        throw new Error("not a page");
      }
      return root;
    };
    // Unmapped, the instance is its component's layers, as it is inside a frame.
    expect(pageOf(badge)).toMatchObject({
      children: [
        {
          children: [{ text: "New", type: "text" }],
          name: "Badge",
          type: "row",
        },
      ],
      name: "Badge",
    });
    expect(
      pageOf(badge, { Badge: { component: "Badge", kind: "component" } })
        .children
    ).toMatchObject([{ component: "Badge", type: "instance" }]);
    expect(pageOf(note)).toMatchObject({
      children: [{ text: "Ship on Friday", type: "text" }],
      name: "Note",
    });
  });

  it("keeps what is no frame at its own size on its page, whose layout a row is", () => {
    const f = makeFixture();
    const symbol = f.add(f.internal, {
      fillPaints: [solid(0.2, 0.4, 1)],
      name: "Button",
      size: { x: 120, y: 40 },
      stackMode: "HORIZONTAL",
      type: "SYMBOL",
    });
    f.add(symbol, {
      fontName: { family: "Inter", postscript: "Inter", style: "Regular" },
      fontSize: 14,
      name: "Label",
      size: { x: 60, y: 20 },
      textData: { characters: "Save" },
      type: "TEXT",
    });
    f.add(f.page, {
      name: "Button",
      size: { x: 120, y: 40 },
      symbolData: { symbolID: symbol },
      type: "INSTANCE",
    });
    f.add(f.page, {
      fontName: { family: "Inter", postscript: "Inter", style: "Regular" },
      fontSize: 14,
      name: "Note",
      size: { x: 200, y: 20 },
      textAutoResize: "WIDTH_AND_HEIGHT",
      textData: { characters: "Ship on Friday" },
      type: "TEXT",
    });
    f.add(f.page, {
      fillPaints: [
        {
          image: { hash: new Uint8Array(20).fill(0xab) },
          imageScaleMode: "FILL",
          type: "IMAGE",
          visible: true,
        },
      ],
      name: "Photo",
      size: { x: 320, y: 180 },
      type: "RECTANGLE",
    });
    const toolbar = f.add(f.page, {
      fillPaints: [solid(1, 1, 1)],
      name: "Toolbar",
      size: { x: 600, y: 48 },
      stackMode: "HORIZONTAL",
      type: "FRAME",
    });
    f.add(toolbar, {
      fontName: { family: "Inter", postscript: "Inter", style: "Regular" },
      fontSize: 14,
      name: "Title",
      size: { x: 60, y: 20 },
      textData: { characters: "Orders" },
      type: "TEXT",
    });
    f.addImage("ab".repeat(20), PNG_BYTES);
    const file = readFig(f.build());
    const [button, note, photo, row] = file.pages[0]?.frames ?? [];
    if (!(button && note && photo && row)) {
      throw new Error("no frames");
    }
    const pageOf = (frame: typeof button, mapping = {}) => {
      const { root } = convertFrame(file, frame, { ...options(), mapping });
      if (root.type !== "page") {
        throw new Error("not a page");
      }
      return root;
    };
    const mapped = pageOf(button, {
      Button: { component: "Button", kind: "component" },
    });
    expect(mapped.children).toMatchObject([{ type: "instance", width: "hug" }]);
    // Unmapped, it is its component's row at the instance's size, its fill its own.
    const expanded = pageOf(button);
    expect(expanded.children).toMatchObject([
      { fill: "#3366ff", type: "row", width: 120 },
    ]);
    expect(expanded.fill).toBeUndefined();
    expect(pageOf(note).children).toMatchObject([
      { type: "text", width: "hug" },
    ]);
    expect(pageOf(photo).children).toMatchObject([
      { height: 180, type: "image", width: 320 },
    ]);
    // A frame is the page's own layout: a row is the page, as its direction (ADR 0075).
    expect(pageOf(row)).toMatchObject({
      children: [{ type: "text" }],
      direction: "row",
      fill: "#ffffff",
    });
  });

  it("says so when the one instance of a page is of a component the mapping skips", () => {
    const f = makeFixture();
    const symbol = f.add(f.internal, {
      name: "Annotation",
      size: { x: 80, y: 24 },
      type: "SYMBOL",
    });
    f.add(f.page, {
      name: "Annotation",
      size: { x: 80, y: 24 },
      symbolData: { symbolID: symbol },
      type: "INSTANCE",
    });
    const file = readFig(f.build());
    const [annotation] = file.pages[0]?.frames ?? [];
    if (!annotation) {
      throw new Error("no frame");
    }
    const { root, warnings } = convertFrame(file, annotation, {
      ...options(),
      mapping: { Annotation: { kind: "skip" } },
    });
    expect(root).toMatchObject({ children: [], name: "Annotation" });
    expect(warnings).toEqual([
      '"Annotation" is an instance of a component the mapping skips; its page is empty',
    ]);
  });
});

describe("a text's case and lines", () => {
  /** A page of one text, set as `fields` say. */
  const textPage = (fields: Record<string, unknown>) => {
    const f = makeFixture();
    const frame = f.add(f.page, {
      name: "Card",
      size: { x: 320, y: 200 },
      stackMode: "VERTICAL",
      type: "FRAME",
    });
    f.add(frame, {
      fontName: { family: "Inter", postscript: "Inter", style: "Regular" },
      fontSize: 16,
      lineHeight: { units: "PIXELS", value: 20 },
      name: "Description",
      size: { x: 320, y: 64 },
      textAutoResize: "NONE",
      textData: { characters: "A description long enough to wrap" },
      type: "TEXT",
      ...fields,
    });
    const file = readFig(f.build());
    const [only] = file.pages[0]?.frames ?? [];
    if (!only) {
      throw new Error("no frame");
    }
    const { root, warnings } = convertFrame(file, only, options());
    const text = root.type === "page" ? root.children[0] : undefined;
    return { ...text, warnings };
  };

  it("brings upper or lower case, and leaves title case and small caps out", () => {
    expect(textPage({ textCase: "UPPER" })).toMatchObject({ case: "upper" });
    expect(textPage({ textCase: "LOWER" })).toMatchObject({ case: "lower" });
    const title = textPage({ textCase: "TITLE" });
    expect(title).not.toHaveProperty("case");
    expect(title.warnings).toEqual([
      '"Description" is set in title case, which was left out',
    ]);
    expect(textPage({})).not.toHaveProperty("case");
  });

  it("brings a text truncated to a maximum of lines with those lines", () => {
    expect(textPage({ maxLines: 2, textTruncation: "ENDING" })).toMatchObject({
      lines: 2,
    });
    expect(textPage({ maxLines: 2 })).not.toHaveProperty("lines");
  });

  it("brings a text cut at its end with no maximum with the lines its height holds", () => {
    // 64px tall at a 20px line height: three lines, said.
    expect(textPage({ textTruncation: "ENDING" })).toMatchObject({
      lines: 3,
      warnings: [
        '"Description" is cut at its end with no maximum of lines: it takes the 3 its height holds',
      ],
    });
    // A box shorter than a line still holds one.
    expect(
      textPage({ size: { x: 320, y: 12 }, textTruncation: "ENDING" })
    ).toMatchObject({ lines: 1 });
  });
});

describe("the outline", () => {
  it("names the layers, the text and the instances with their variant", () => {
    const file = loginFile();
    const frame = file.pages[0]?.frames[0];
    if (!frame) {
      throw new Error("no frame");
    }
    const outline = outlineOf(file, frame);
    expect(outline.split("\n")).toEqual([
      'column "Login" 400×600 gap=16 padding=24 fill=#ffffff',
      '  text "Welcome back" 32px Inter Bold color=#1a1a1a',
      '  text "Sign in to continue to your dashboard." 14px Inter Regular',
      '  rectangle "Hero" 352×160',
      '  instance "Button" [Size=Large] 352×48 (unmapped)',
      '  instance "Button" [Size=Small] 120×32 (unmapped)',
    ]);
  });
});

describe("shapes and free layout", () => {
  it("draws an icon as one SVG, a full-size rectangle as the frame's background, and keeps each free layer at its place (ADR 0176)", () => {
    const f = makeFixture();
    const frame = f.add(f.page, {
      name: "Card",
      size: { x: 200, y: 100 },
      type: "FRAME",
    });
    f.add(frame, {
      cornerRadius: 12,
      fillPaints: [solid(0.5, 0.5, 0.5)],
      name: "Background",
      size: { x: 200, y: 100 },
      transform: identity(),
      type: "ROUNDED_RECTANGLE",
    });
    f.add(frame, {
      fontSize: 12,
      name: "Below",
      size: { x: 100, y: 16 },
      textData: { characters: "second" },
      transform: identity(10, 60),
      type: "TEXT",
    });
    const icon = f.add(frame, {
      name: "icon/check",
      size: { x: 16, y: 16 },
      transform: identity(10, 10),
      type: "FRAME",
    });
    f.add(icon, {
      fillPaints: [solid(0, 0, 0)],
      name: "dot",
      size: { x: 16, y: 16 },
      transform: identity(),
      type: "ELLIPSE",
    });
    const file = readFig(f.build());
    const card = file.pages[0]?.frames[0];
    if (!card) {
      throw new Error("no frame");
    }
    const { images, root, warnings } = convertFrame(file, card, options());
    expect(root).toMatchObject({ fill: "#808080", type: "page" });
    if (root.type !== "page") {
      throw new Error("not a page");
    }
    const [group] = root.children;
    if (group?.type !== "group") {
      throw new Error("not a group");
    }
    // The page's one child, as wide as the page and as tall as the frame its layers are placed in.
    expect(group).toMatchObject({
      fill: "#808080",
      height: 100,
      radius: 12,
      width: "fill",
    });
    // In the frame's order, which is the order they are drawn in.
    expect(group.children.map((c) => c.type)).toEqual(["text", "image"]);
    expect(group.children[0]).toMatchObject({ x: 10, y: 60 });
    expect(group.children[1]).toMatchObject({
      height: 16,
      width: 16,
      x: 10,
      y: 10,
    });
    const [svg] = images;
    expect(svg?.src).toMatch(SVG_SRC_RE);
    expect(new TextDecoder().decode(svg?.bytes)).toContain("<ellipse");
    expect(warnings).toEqual([]);
  });
});

describe("a frame that places its layers freely", () => {
  it("keeps each layer at its place in the frame, a nested frame's in that frame, in the order they are drawn", () => {
    const f = makeFixture();
    const frame = f.add(f.page, {
      name: "Loose",
      size: { x: 200, y: 100 },
      type: "FRAME",
    });
    const inner = f.add(frame, {
      name: "Inner",
      size: { x: 60, y: 40 },
      transform: identity(100, 30),
      type: "FRAME",
    });
    for (const [parent, name, x, y] of [
      [frame, "C", 0, 6.4],
      [frame, "A", 20, 0],
      [inner, "B", 5, 5],
    ] as const) {
      f.add(parent, {
        fontSize: 12,
        name,
        size: { x: 8, y: 2 },
        textData: { characters: name },
        transform: identity(x, y),
        type: "TEXT",
      });
    }
    const file = readFig(f.build());
    const loose = file.pages[0]?.frames[0];
    if (!loose) {
      throw new Error("no frame");
    }
    const { root } = convertFrame(file, loose, options());
    const [group] = childrenOf(root);
    expect(group).toMatchObject({
      children: [
        { height: 40, type: "group", width: 60, x: 100, y: 30 },
        { text: "C", x: 0, y: 6 },
        { text: "A", x: 20, y: 0 },
      ],
      height: 100,
      type: "group",
    });
    expect(
      childrenOf(childrenOf(group as DesignNode)[0] as DesignNode)
    ).toMatchObject([{ text: "B", x: 5, y: 5 }]);
  });
});

describe("helpers", () => {
  it("reads weights from font styles", () => {
    expect(weightOf("Semi Bold Italic")).toBe(600);
    expect(weightOf("Regular")).toBeUndefined();
    expect(weightOf("ExtraBold")).toBe(800);
  });

  it("suggests the repository's components by name", () => {
    const components = [
      { importFrom: "@acme/ui/button", name: "Button" },
      { importFrom: "@acme/ui/badge", name: "Badge" },
      { importFrom: "@acme/ui/dialog", name: "Dialog" },
    ];
    expect(candidatesFor("Button/Primary", components)[0]?.name).toBe("Button");
    expect(candidatesFor("Buttons", components)[0]?.name).toBe("Button");
    expect(candidatesFor("icon/arrow-left", components)).toEqual([]);
  });
});
