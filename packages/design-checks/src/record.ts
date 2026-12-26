/**
 * What a build check compares (ADR 0017): every element a page shows, as a person sees it, read
 * inside the page. The editor reads it on the frame it drew, the server's browser on the running
 * build, and both with this one function, sent to the page as its source: it is plain DOM code
 * that reaches nothing outside itself (no imports, no names of this module), takes JSON and gives
 * JSON back, as the functions of `in-page.ts` are.
 */

/** The direction an element lays out its children, as a browser draws them. */
export type Flow = "row" | "column" | "grid" | "block";

/**
 * One element the page shows: its box in CSS pixels from the root's top left corner, what it
 * looks like, its own words, and what it is to a reader (its role and label, an image's file).
 * Colours are `#rrggbb`, or `#rrggbbaa` when not opaque, whatever the page wrote them in.
 */
export interface RecordedElement {
  readonly alt?: string;
  /** Its border, `1 #d4d4d8`, the widest side's; absent when it has none. */
  readonly border?: string;
  readonly color: string;
  /**
   * Whether its fill is seen only in the shape a mask's file cuts, as an icon's colour is, and is
   * no box's. A mask over what an element shows itself or holds, or one that only fades it, is
   * not that.
   */
  readonly cutOut?: true;
  readonly depth: number;
  /** Its background colour; absent when none shows. A gradient is `gradient`. */
  readonly fill?: string;
  /** How it lays out what it holds: a flex row or column, a grid, or blocks one under another. */
  readonly flow: Flow;
  /** The first face it asks for, in lower case. */
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontWeight: number;
  readonly height: number;
  /** The design's layer it draws, read from the id attribute asked for; absent in a build. */
  readonly id?: string;
  /**
   * The one colour the shapes of an inline `<svg>` are painted in, by their fill or their stroke;
   * `none` when none is painted. Absent when they are in more than one, or in what is not read
   * here: a gradient, an image, a shape drawn from elsewhere (`<use>`).
   */
  readonly ink?: string;
  /** What a reader is told it is: its `aria-label`. */
  readonly label?: string;
  /** The nearest recorded element holding it, by its place in the list; -1 for none. */
  readonly parent: number;
  /**
   * Whether it shows a picture its tag does not tell: a background's, an icon its styles draw
   * before or after it, a tree of its own, or a control the browser draws, as a checkbox.
   */
  readonly picture?: true;
  /** Its corners' radius, the largest; 999 when the corners are fully round. */
  readonly radius: number;
  /** What it is to a reader: its `role`, else what its tag is (`button`, `link`, `heading`). */
  readonly role?: string;
  /** An image's file, the last part of its address. */
  readonly src?: string;
  readonly tag: string;
  /**
   * The words it shows itself, outside its children, as shown (in capitals when it shows them
   * so): a field's value too, or its placeholder when it is empty, whose own colour and face are
   * then the element's. A password is eight dots, whatever it is, so they tell neither its value
   * nor its length. A closed select shows the label of the option chosen in it, and its other
   * options are read nowhere. Empty when it shows none, as a checkbox or a slider does.
   */
  readonly text: string;
  readonly width: number;
  /**
   * Where its own words sit: absent when it shows none, but for a field a person writes in and a
   * closed select, which say where they would. As lines of its line height, so a button that holds
   * its label directly has its padding around them. A field's are the space inside its padding, one
   * line of it in the middle for an input or a select, or where a select the page styles whole has
   * it, and no wider than the words themselves when they are centred there or set at its end.
   * `line` is how high one line of them is, absent when that is their height.
   */
  readonly words?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly line?: number;
  };
  readonly x: number;
  readonly y: number;
}

/** What is read, and how much: the attribute that names layers, and a bound on the elements. */
export interface RecordOptions {
  /** The attribute holding a design's layer id: `data-ed-node` on a frame the editor drew. */
  readonly idAttribute?: string;
  /** At most this many elements are read, the first in the page's order. */
  readonly limit?: number;
}

/**
 * The elements shown under `root`, outermost first: an element of the page, or a shadow root, as
 * a frame of the editor is, whose host is its origin. Elements not shown (`display: none`, hidden,
 * fully clear, clipped to a pixel) are left out with all they hold; one with no box of its own
 * (`display: contents`, no width and no height) is left out and what it holds is read as its
 * parent's. An `svg` is read as one element.
 */
export const recordInBrowser = (
  root: Element | ShadowRoot,
  options: RecordOptions = {}
): RecordedElement[] => {
  const idAttribute = options.idAttribute ?? "data-ed-node";
  const limit = options.limit ?? 6000;
  // A frame of the editor's: a build is read from its body.
  const inFrame = root instanceof ShadowRoot;
  const host = inFrame ? root.host : root;
  const origin = host.getBoundingClientRect();
  // A frame drawn smaller or larger than its CSS size reads in its own pixels.
  const scale =
    host instanceof HTMLElement && host.offsetWidth > 0
      ? origin.width / host.offsetWidth
      : 1;
  const round = (n: number) => Math.round(n * 10) / 10;

  // Any colour a page writes, as the screen shows it: drawn on a pixel and read back.
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const paint = canvas.getContext("2d", { willReadFrequently: true });
  const colours = new Map<string, string | undefined>();
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  const colourOf = (css: string, opacity = 1): string | undefined => {
    const key = `${css} ${opacity}`;
    if (colours.has(key)) {
      return colours.get(key);
    }
    let read: string | undefined;
    if (paint) {
      paint.clearRect(0, 0, 1, 1);
      paint.globalAlpha = opacity;
      paint.fillStyle = "#000";
      paint.fillStyle = css;
      paint.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = paint.getImageData(0, 0, 1, 1).data;
      read =
        a === 0
          ? undefined
          : `#${hex(r)}${hex(g)}${hex(b)}${a === 255 ? "" : hex(a)}`;
    }
    colours.set(key, read);
    return read;
  };

  const IMPLICIT: Record<string, string> = {
    a: "link",
    button: "button",
    h1: "heading",
    h2: "heading",
    h3: "heading",
    h4: "heading",
    h5: "heading",
    h6: "heading",
    img: "img",
    input: "textbox",
    nav: "navigation",
    select: "combobox",
    textarea: "textbox",
  };
  const fieldRoles: Record<string, string> = {
    checkbox: "checkbox",
    radio: "radio",
    range: "slider",
  };

  const radiusOf = (style: CSSStyleDeclaration, w: number, h: number) => {
    const corners = [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ].map((corner) => {
      const first = corner.split(" ")[0] ?? "0";
      const n = Number.parseFloat(first) || 0;
      return first.endsWith("%") ? (n / 100) * Math.min(w, h) : n;
    });
    const most = Math.max(...corners);
    return most > 0 && most >= Math.min(w, h) / 2 - 0.5 ? 999 : round(most);
  };

  const borderOf = (style: CSSStyleDeclaration) => {
    let widest = 0;
    let colour: string | undefined;
    for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
      const width = Number.parseFloat(style[`border${side}Width`]) || 0;
      const drawn = style[`border${side}Style`] !== "none";
      const seen = colourOf(style[`border${side}Color`]);
      if (drawn && seen !== undefined && width > widest) {
        widest = width;
        colour = seen;
      }
    }
    return colour === undefined ? undefined : `${round(widest)} ${colour}`;
  };

  const flowOf = (style: CSSStyleDeclaration): Flow => {
    if (style.display.endsWith("flex")) {
      return style.flexDirection.startsWith("column") ? "column" : "row";
    }
    return style.display.endsWith("grid") ? "grid" : "block";
  };

  const shownText = (text: string, transform: string) => {
    const words = text.replace(/\s+/g, " ").trim().slice(0, 120);
    if (transform === "uppercase") {
      return words.toUpperCase();
    }
    if (transform === "lowercase") {
      return words.toLowerCase();
    }
    if (transform === "capitalize") {
      return words.replace(
        /(^|\s)(\S)/g,
        (_, space, c) => space + c.toUpperCase()
      );
    }
    return words;
  };

  // A select the page styles whole draws no arrow over its words, and lays them out as a row does.
  const isStyledWhole = (style: CSSStyleDeclaration) =>
    style.appearance === "base-select";

  // One that shows its options in rows is no field: each option has a box, and is read by itself.
  const isList = (el: Element) =>
    el instanceof HTMLSelectElement && (el.multiple || el.size > 1);

  // Whether it is a select showing the option chosen in it, and not what its own button holds.
  const showsOption = (el: Element): el is HTMLSelectElement =>
    el instanceof HTMLSelectElement &&
    !isList(el) &&
    !(
      el.firstElementChild instanceof HTMLButtonElement &&
      isStyledWhole(getComputedStyle(el))
    );

  const chosenOption = (el: HTMLSelectElement): HTMLOptionElement | undefined =>
    el.options[el.selectedIndex];

  const isField = (
    el: Element
  ): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    showsOption(el);

  // The types of input a person writes in, which show a placeholder when empty, and all those that
  // show their value as it is. Any other shows none, or words it its own way: `on`, `2026-03-04`.
  const writtenTypes = [
    "email",
    "number",
    "password",
    "search",
    "tel",
    "text",
    "url",
  ];
  const wordedTypes = [...writtenTypes, "button", "reset", "submit"];

  const isWritten = (
    el: Element
  ): el is HTMLInputElement | HTMLTextAreaElement =>
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && writtenTypes.includes(el.type));

  const showsPlaceholder = (
    el: Element
  ): el is HTMLInputElement | HTMLTextAreaElement =>
    isWritten(el) && el.value === "" && el.placeholder !== "";

  // A password, however many characters it has.
  const DOTS = "••••••••";
  const isMasked = (el: Element) =>
    (el instanceof HTMLInputElement && el.type === "password") ||
    !["", "none"].includes(
      getComputedStyle(el).getPropertyValue("-webkit-text-security")
    );

  const heldText = (el: Element) => {
    if (el instanceof HTMLInputElement) {
      return wordedTypes.includes(el.type) ? el.value : "";
    }
    if (el instanceof HTMLTextAreaElement) {
      return el.value;
    }
    if (showsOption(el)) {
      const option = chosenOption(el);
      return option ? option.label || option.text : "";
    }
    let text = "";
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent ?? "";
      }
    }
    return text;
  };

  // The words an element shows itself. What it masks is never read further than here.
  const ownText = (el: Element) => {
    if (showsPlaceholder(el)) {
      return el.placeholder;
    }
    const text = heldText(el);
    // A field shows a dot for a space too; the spaces around a text are its markup's.
    const shows = (isField(el) ? text : text.trim()) !== "";
    return shows && isMasked(el) ? DOTS : text;
  };

  // What draws an element's words: an empty field's are its placeholder's, styled on its own.
  const wordsStyleOf = (el: Element, style: CSSStyleDeclaration) =>
    showsPlaceholder(el) ? getComputedStyle(el, "::placeholder") : style;

  const penFor = (words: CSSStyleDeclaration) => {
    const pen = document.createElement("canvas").getContext("2d");
    if (pen) {
      pen.font = words.font;
    }
    return pen;
  };

  // How high the lines of a text area are: as its styles say, else as its face has them.
  const areaLineOf = (el: HTMLTextAreaElement, style: CSSStyleDeclaration) => {
    const words = wordsStyleOf(el, style);
    const line = Number.parseFloat(words.lineHeight);
    if (Number.isFinite(line)) {
      return line;
    }
    const box = penFor(words)?.measureText("x");
    return box
      ? Math.round(box.fontBoundingBoxAscent) +
          Math.round(box.fontBoundingBoxDescent)
      : 0;
  };

  // The space a select leaves at the left and the right of its words inside its padding, beside
  // the arrow the browser draws at their end. Chrome keeps the same at any size of the words.
  const besideArrow = (el: Element, style: CSSStyleDeclaration) => {
    if (
      !showsOption(el) ||
      style.appearance === "none" ||
      isStyledWhole(style)
    ) {
      return [0, 0] as const;
    }
    return style.direction === "rtl" ? ([16, 4] as const) : ([4, 16] as const);
  };

  // How much of the space left over a field's words is above them: a select's say where they are.
  const shareAbove = (el: Element, style: CSSStyleDeclaration) => {
    if (!showsOption(el) || style.alignItems.includes("center")) {
      return 0.5;
    }
    return style.alignItems.includes("end") ? 1 : 0;
  };

  // The side a field's words are set at. A select's are set as its chosen option says, which has
  // the select's own alignment and direction but where it is given others.
  const alignOf = (el: Element, style: CSSStyleDeclaration) => {
    if (showsOption(el) && isStyledWhole(style)) {
      return "start";
    }
    const option = showsOption(el) ? chosenOption(el) : undefined;
    const { direction, textAlign } = option ? getComputedStyle(option) : style;
    return textAlign === "end" && direction === "rtl" ? "left" : textAlign;
  };

  // Where a field's words go: inside its border and padding and beside a select's arrow, on a
  // line in the middle but for a text area's and those of a select the page styles whole.
  // Aligned to the start they are as wide as that space, else as wide as the words.
  const fieldWordsOf = (
    el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
    style: CSSStyleDeclaration
  ) => {
    const rect = el.getBoundingClientRect();
    const [keptLeft, keptRight] = besideArrow(el, style);
    const [top, right, bottom, left] = (
      [
        ["Top", 0],
        ["Right", keptRight],
        ["Bottom", 0],
        ["Left", keptLeft],
      ] as const
    ).map(
      ([side, kept]) =>
        kept +
        (Number.parseFloat(style[`border${side}Width`]) || 0) +
        (Number.parseFloat(style[`padding${side}`]) || 0)
    ) as [number, number, number, number];
    const inside = rect.width / scale - left - right;
    const indented = Number.parseFloat(style.textIndent) || 0;
    const indent = style.textIndent.endsWith("%")
      ? (indented / 100) * inside
      : indented;
    const across = inside - indent;
    const down = rect.height / scale - top - bottom;
    const isArea = el instanceof HTMLTextAreaElement;
    const line = isArea
      ? areaLineOf(el, style)
      : Number.parseFloat(style.lineHeight) ||
        Number.parseFloat(style.fontSize) * 1.2;
    const height = isArea ? down : line;
    const words = wordsStyleOf(el, style);
    const pen = penFor(words);
    const align = alignOf(el, style);
    const centred = align === "center";
    let width = across;
    if (pen && (centred || ["end", "right"].includes(align))) {
      pen.letterSpacing =
        words.letterSpacing === "normal" ? "0px" : words.letterSpacing;
      const shown = shownText(ownText(el), words.textTransform);
      width = Math.min(across, pen.measureText(shown).width);
    }
    return {
      height: round(height),
      line: round(line),
      width: round(width),
      x: round(
        (rect.left - origin.left) / scale +
          left +
          indent +
          (across - width) / (centred ? 2 : 1)
      ),
      y: round(
        (rect.top - origin.top) / scale +
          top +
          (down - height) * shareAbove(el, style)
      ),
    };
  };

  // The lines its own words take: the words' extent across, and each line's height down, as the
  // words' glyphs sit centred in their line.
  const wordsOf = (el: Element, style: CSSStyleDeclaration) => {
    if (isField(el)) {
      return fieldWordsOf(el, style);
    }
    const range = document.createRange();
    let rects: DOMRect[] = [];
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
        range.selectNodeContents(node);
        rects = [...rects, ...range.getClientRects()].filter(
          (r) => r.width > 0 && r.height > 0
        );
      }
    }
    if (rects.length === 0) {
      return;
    }
    const top = Math.min(...rects.map((r) => r.top));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    const left = Math.min(...rects.map((r) => r.left));
    const right = Math.max(...rects.map((r) => r.right));
    const glyphs = (rects[0] as DOMRect).height;
    const line = Number.parseFloat(style.lineHeight) * scale;
    // Below zero where the line is shorter than its glyphs, which then stand out of it.
    const leading = Number.isFinite(line) ? (line - glyphs) / 2 : 0;
    const height = (bottom - top + 2 * leading) / scale;
    return {
      height: round(height),
      line: round((glyphs + 2 * leading) / scale),
      width: round((right - left) / scale),
      x: round((left - origin.left) / scale),
      y: round((top - leading - origin.top) / scale),
    };
  };

  // Shown: not hidden, and not clipped to a pixel or less, as words kept for screen readers are.
  const hidden = (tag: string, style: CSSStyleDeclaration, rect: DOMRect) =>
    tag === "script" ||
    tag === "style" ||
    tag === "template" ||
    tag === "head" ||
    style.display === "none" ||
    style.visibility === "hidden" ||
    Number(style.opacity) === 0 ||
    (rect.width <= 1 && rect.height <= 1 && style.overflow !== "visible");

  // How it looks: its fill, border, corners and the face of its words. The paper a frame lays a
  // page with no fill on is the editor's: such a page has none, its background the application's.
  const looksOf = (
    el: Element,
    style: CSSStyleDeclaration,
    wordsStyle: CSSStyleDeclaration,
    width: number,
    height: number
  ) => {
    const background =
      inFrame && el.hasAttribute("data-ed-paper")
        ? undefined
        : colourOf(style.backgroundColor);
    const fill =
      style.backgroundImage.includes("gradient") && background === undefined
        ? "gradient"
        : background;
    const border = borderOf(style);
    return {
      ...(fill === undefined ? {} : { fill }),
      ...(border === undefined ? {} : { border }),
      // An element's own opacity fades all of it, and is not read; a placeholder's, its words alone.
      color:
        colourOf(
          wordsStyle.color,
          wordsStyle === style ? 1 : Number(wordsStyle.opacity)
        ) ?? "#00000000",
      fontFamily: (wordsStyle.fontFamily.split(",")[0] ?? "")
        .trim()
        .replace(/^["']|["']$/g, "")
        .toLowerCase(),
      fontSize: Number.parseFloat(wordsStyle.fontSize) || 0,
      fontWeight: Number.parseFloat(wordsStyle.fontWeight) || 400,
      radius: radiusOf(style, width, height),
    };
  };

  // What it is to a reader: its role, its label, and an image's file and alt text.
  const meaningOf = (el: Element, tag: string) => {
    const field =
      tag === "input"
        ? (fieldRoles[(el as HTMLInputElement).type] ?? "textbox")
        : IMPLICIT[tag];
    const role = el.getAttribute("role") ?? field;
    const label = el.getAttribute("aria-label");
    const image = el instanceof HTMLImageElement ? el : null;
    const address = image ? image.currentSrc || image.src : "";
    const src = (address.split("#")[0] ?? "").split("?")[0] ?? "";
    return {
      ...(role ? { role } : {}),
      ...(label ? { label: label.trim() } : {}),
      ...(src ? { src: src.slice(src.lastIndexOf("/") + 1) } : {}),
      ...(image?.alt ? { alt: image.alt.trim() } : {}),
    };
  };

  const drawnBeside = (el: Element, side: "::after" | "::before") => {
    const style = getComputedStyle(el, side);
    if (
      ["none", "normal"].includes(style.content) ||
      style.display === "none" ||
      style.visibility !== "visible" ||
      Number(style.opacity) === 0
    ) {
      return false;
    }
    return (
      style.content.replace(/["\s\u200B]/g, "") !== "" ||
      style.backgroundImage !== "none" ||
      colourOf(style.backgroundColor) !== undefined ||
      borderOf(style) !== undefined
    );
  };

  // Whether none of what it holds is shown: words, or elements but those only a reader is told of
  // and those empty and of no size.
  const showsNothingInside = (el: Element) =>
    ownText(el).trim() === "" &&
    [...el.children].every((child) => {
      const rect = child.getBoundingClientRect();
      return (
        (child.childNodes.length === 0 && rect.width * rect.height === 0) ||
        hidden(child.tagName.toLowerCase(), getComputedStyle(child), rect)
      );
    });

  const isPicture = (el: Element, tag: string, style: CSSStyleDeclaration) => {
    const isControl =
      el instanceof HTMLInputElement && !wordedTypes.includes(el.type);
    if (
      style.backgroundImage.includes("url(") ||
      ["meter", "progress"].includes(tag) ||
      isList(el) ||
      (isControl && style.appearance !== "none")
    ) {
      return true;
    }
    return (
      (isControl || !isField(el)) &&
      showsNothingInside(el) &&
      (el.shadowRoot !== null ||
        drawnBeside(el, "::before") ||
        drawnBeside(el, "::after"))
    );
  };

  // What draws something of its own under a mask, which then cuts more than a fill.
  const CONTENT = [
    "audio",
    "canvas",
    "embed",
    "iframe",
    "img",
    "object",
    "video",
  ];

  // Whether its fill is cut to a shape: the colour of the icon that a mask's file draws.
  const isCutOut = (el: Element, tag: string, style: CSSStyleDeclaration) =>
    style.maskImage.includes("url(") &&
    !style.backgroundImage.includes("url(") &&
    !CONTENT.includes(tag) &&
    showsNothingInside(el);

  const GROUPS = ["a", "g", "svg", "switch"];
  const SHAPES = [
    "circle",
    "ellipse",
    "line",
    "path",
    "polygon",
    "polyline",
    "rect",
  ];
  // What draws in a drawing without being one of its shapes, and is not read. No other tag draws.
  const UNREAD = ["foreignobject", "image", "text", "use"];

  // One part of a path that is a single line: a start, and at most one step from it.
  const isOneLine = (part: string) =>
    ["m", "mh", "ml", "mv"].includes(
      part.replace(/[^a-y]/gi, "").toLowerCase()
    ) && (part.match(/\d*\.\d+|\d+/g) ?? []).length <= 4;

  // Whether a shape has an inside to fill. A line has none, whichever way it is drawn.
  const hasInside = (shape: SVGGraphicsElement, tag: string) => {
    const { height, width } = shape.getBBox();
    if (tag === "line" || width === 0 || height === 0) {
      return false;
    }
    const drawn = tag === "path" ? shape.getAttribute("d") : null;
    return !drawn?.trim().split(/(?=m)/gi).every(isOneLine);
  };

  const alphaOf = (colour: string) =>
    colour.length > 7 ? Number.parseInt(colour.slice(7), 16) : 255;

  // The colours of a shape's fill and stroke that are seen, once what is around `faded` them;
  // undefined when one is no colour. One fainter than 1 in 20 is there to be pressed, not seen. A
  // stroke whose width is worked out with no unit is computed as `calc(1.5)`.
  const paintsOf = (
    shape: SVGGraphicsElement,
    tag: string,
    style: CSSStyleDeclaration,
    faded: number
  ): string[] | undefined => {
    const paints: string[] = [];
    for (const [css, opacity, painted] of [
      [style.fill, style.fillOpacity, hasInside(shape, tag)],
      [
        style.stroke,
        style.strokeOpacity,
        Number.parseFloat(style.strokeWidth.replace("calc(", "")) > 0,
      ],
    ] as const) {
      if (!painted || css === "none") {
        continue;
      }
      if (css.includes("url(") || css.startsWith("context")) {
        return;
      }
      const colour = colourOf(css);
      const shown = colourOf(css, faded * Number(opacity));
      if (colour && shown && alphaOf(shown) >= 255 / 20) {
        paints.push(colour);
      }
    }
    return paints;
  };

  // The colours something in a drawing is painted in, itself or the shapes it groups; undefined
  // when one of them is not read.
  const paintsAt = (el: Element, faded: number): string[] | undefined => {
    const tag = el.tagName.toLowerCase();
    const style = getComputedStyle(el);
    // An HTML element a script put in a drawing has a shape's name, and draws nothing.
    if (!(el instanceof SVGElement) || style.display === "none") {
      return [];
    }
    const opacity = faded * Number(style.opacity);
    if (GROUPS.includes(tag)) {
      return paintsIn(el, opacity);
    }
    if (style.visibility !== "visible") {
      return [];
    }
    if (SHAPES.includes(tag)) {
      return paintsOf(el as SVGGraphicsElement, tag, style, opacity);
    }
    return UNREAD.includes(tag) ? undefined : [];
  };
  const paintsIn = (el: Element, faded: number): string[] | undefined => {
    const all: string[] = [];
    for (const child of el.children) {
      const paints = paintsAt(child, faded);
      if (paints === undefined) {
        return;
      }
      all.push(...paints);
    }
    return all;
  };

  // The one colour a drawing is in, `none` when nothing in it is painted. The same colour with
  // less alpha is a shade of it. An opacity is not read, in the drawing as on any element.
  const inkOf = (svg: Element, style: CSSStyleDeclaration) => {
    const paints = paintsIn(svg, 1);
    if (paints === undefined || style.backgroundImage !== "none") {
      return;
    }
    const [first, ...others] = paints.sort((a, b) => alphaOf(b) - alphaOf(a));
    if (first === undefined) {
      return "none";
    }
    const channelsOf = (colour: string) =>
      [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));
    const mine = channelsOf(first);
    // Within what is lost in reading a faint colour back.
    return others.every((colour) =>
      channelsOf(colour).every((v, k) => Math.abs(v - (mine[k] ?? 0)) <= 8)
    )
      ? first
      : undefined;
  };

  const recordOf = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    parent: number,
    depth: number
  ): RecordedElement => {
    const width = round(rect.width / scale);
    const height = round(rect.height / scale);
    const id = el.getAttribute(idAttribute);
    const wordsStyle = wordsStyleOf(el, style);
    const text = shownText(ownText(el), wordsStyle.textTransform);
    const hasPlace = text !== "" || isWritten(el) || showsOption(el);
    const words = hasPlace ? wordsOf(el, style) : undefined;
    const looks = looksOf(el, style, wordsStyle, width, height);
    const cutOut = looks.fill !== undefined && isCutOut(el, tag, style);
    const ink = tag === "svg" && !cutOut ? inkOf(el, style) : undefined;
    return {
      ...(id ? { id } : {}),
      depth,
      flow: flowOf(style),
      height,
      parent,
      tag,
      width,
      x: round((rect.left - origin.left) / scale),
      y: round((rect.top - origin.top) / scale),
      ...looks,
      ...(ink === undefined ? {} : { ink }),
      ...(cutOut ? { cutOut: true } : {}),
      ...(isPicture(el, tag, style) ? { picture: true } : {}),
      text,
      ...(words ? { words } : {}),
      ...meaningOf(el, tag),
    };
  };

  const records: RecordedElement[] = [];
  const visit = (el: Element, parent: number, depth: number) => {
    const tag = el.tagName.toLowerCase();
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (records.length >= limit || hidden(tag, style, rect)) {
      return;
    }
    let here = parent;
    // A box with no width and no height draws nothing itself; one with either takes space.
    if ((rect.width > 0 || rect.height > 0) && style.display !== "contents") {
      records.push(recordOf(el, tag, style, rect, parent, depth));
      here = records.length - 1;
    }
    if (tag === "svg") {
      return;
    }
    const inner = here === parent ? depth : depth + 1;
    for (const child of el.children) {
      visit(child, here, inner);
    }
  };
  if (root instanceof ShadowRoot) {
    for (const child of root.children) {
      visit(child, -1, 0);
    }
  } else {
    visit(root, -1, 0);
  }
  return records;
};
