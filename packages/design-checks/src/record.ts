/**
 * What a build check compares (ADR 0017): every element a page shows, as a person sees it, read
 * inside the page. The editor reads it on the frame it drew, the server's browser on the running
 * build, and both with this one function, sent to the page as its source: it is plain DOM code
 * that reaches nothing outside itself (no imports, no names of this module), takes JSON and gives
 * JSON back, as the functions of `in-page.ts` are.
 */

import type { Glyph } from "./glyph.ts";

/** The direction an element lays out its children, as a browser draws them. */
export type Flow = "row" | "column" | "grid" | "block";

/** A box in CSS pixels, from the same corner as the elements'. */
export interface RecordedPlace {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Where something is drawn that is no element. What styles draw as a box of one colour about as
 * large as its element, over it or seen behind it, has that `fill` and its corners.
 */
export interface UnreadPlace extends RecordedPlace {
  /**
   * The box before or after what the element shows that draws it, where `styled` says what that is,
   * or the element's border or fill does, where what it draws at the edge is all the element shows.
   */
  readonly by?: "after" | "before";
  readonly corners?: readonly number[];
  readonly fill?: string;
}

/**
 * A picture the styles of an element draw in it, beside what it shows or alone: a chevron after its
 * word, a magnifier behind a field's, the tick in a checkbox. Or a plain `shape`: a radio's dot, a
 * switch's thumb, a status dot beside a word. It is what an element of its own drawing the same would
 * be recorded as, but for what no page tells of a box that is no element: its place, where it stands
 * beside others in a row or in a line, and the size of a file that was not read.
 */
export interface StyledPicture extends Partial<RecordedPlace> {
  readonly border?: string;
  /** What draws it: the box before or after what the element shows, or its background. */
  readonly by: "after" | "background" | "before";
  readonly corners?: readonly number[];
  /** As an element's: whether its fill is seen only in the shape a mask cuts. */
  readonly cutOut?: true;
  /** As an element's: the colours of the lines a shape's shadows and outline draw at its edge. */
  readonly edged?: readonly string[];
  readonly fill?: string;
  /**
   * Whether it is as large as its file's shape allows in the room it has, which it may leave part
   * of: its size is not that room's.
   */
  readonly fitted?: true;
  readonly glyph?: Glyph;
  readonly opacity?: number;
  readonly radius: number;
  /** As an element's: the ring a shape's shadows or outline draw as a border would be. */
  readonly ring?: RecordedElement["ring"];
  /** Whether it is no picture but a fill or a border alone. */
  readonly shape?: true;
  /** The side of what the element shows it is on, where styles do not place it by its offsets. */
  readonly side?: "bottom" | "left" | "right" | "top";
  /** Whether its box does not say how large the picture in it is. */
  readonly unsized?: true;
}

/** The soft shadows around a box. */
export interface BoxShadow {
  readonly cast: readonly CastShadow[];
  /** Whose looks are not known: its `own` alone, or those of all that is `held` in it. */
  readonly unsure?: "held" | "own";
}
/** One of them: how it is written, and how much of it is seen on each side from the top around. */
export interface CastShadow {
  readonly css: string;
  readonly seen: readonly number[];
}

/**
 * A second ring around a box, with its `line` and its `side` where it is beside a border
 * (`RecordedElement.halo`), and the lines further out from the edge, the nearest first.
 */
export interface Halo {
  readonly around?: readonly LineAround[];
  readonly line?: string;
  readonly side?: "inside" | "outside";
  readonly unsure?: true;
}

/** A line around a box that does not touch it, `2 #2563eb`, and how far `off` it starts. */
export interface LineAround {
  readonly line: string;
  readonly off: number;
}

/**
 * One element the page shows: its box in CSS pixels from the root's top left corner (from the page's
 * in a build, whose body stands for its page), what it looks like, its own words, and what it is to
 * a reader (its role and label, an image's file).
 * Colours are `#rrggbb`, or `#rrggbbaa` when not opaque, whatever the page wrote them in.
 */
export interface RecordedElement {
  readonly alt?: string;
  /**
   * What of its looks lies behind a picture drawn over all of it, its own or one it holds, that may
   * leave it seen, as its file may be clear in parts or is not loaded: its fill, or the ring inside
   * it.
   */
  readonly behind?: readonly ("fill" | "ring")[];
  /**
   * Its border, `1 #d4d4d8`, the widest side's; absent when it has none. Where it has no line of its
   * own, the one its styles draw at its edge before or after what it shows, whose corners are its
   * `corners` and `radius` then.
   */
  readonly border?: string;
  /**
   * Whether none of its box is seen: what is around it hides what stands out of it (a slide beside
   * the one shown, what a closed section folds away), it is above or beside the page, or it is
   * in something fixed under the window (a panel waiting there). What a person scrolls to, in a box
   * or down the page, is not that.
   */
  readonly clipped?: true;
  readonly color: string;
  /** Its corners' radii from the top left one around, as `radius` has them; absent when alike. */
  readonly corners?: readonly number[];
  /**
   * The fill and the ring inside it that a picture surely hides, which are in none of its looks: the
   * other side may draw the same behind a picture that is not sure to, or is not there.
   */
  readonly covered?: Pick<RecordedElement, "fill" | "ring">;
  /**
   * Whether its fill is seen only in the shape a mask's file cuts, as an icon's colour is, and is
   * no box's. A mask over what an element shows itself or holds, or one that only fades it, is
   * not that.
   */
  readonly cutOut?: true;
  /**
   * Whether it hides what stands out of it of what it holds: one that scrolls does too, and one it
   * holds that is placed by what is around it is not hidden by it.
   */
  readonly cuts?: true;
  readonly depth: number;
  /**
   * Where an image or an inline `<svg>` is drawn: inside its padding and its clear border, which are
   * room around it, or its whole box where a fill, a line or a shadow of its own shows it. Every one
   * says it: only one an earlier version recorded does not.
   */
  readonly drawn?: RecordedPlace;
  /** The colours of the lines its shadows and its outline draw at its edge, with no blur. */
  readonly edged?: readonly string[];
  /**
   * Its background colour, or that of the box its styles draw before or after what it shows and
   * behind all of it; absent when none shows. A gradient is `gradient`.
   */
  readonly fill?: string;
  /** Whether it is an image, or a fill cut to one, whole in a box it may leave part of: `contain`. */
  readonly fitted?: true;
  /** How it lays out what it holds: a flex row or column, a grid, or blocks one under another. */
  readonly flow: Flow;
  /** The first face it asks for, in lower case. */
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontWeight: number;
  /** What a picture is drawn from; absent when nothing tells. */
  readonly glyph?: Glyph;
  /**
   * The ring beside its border, a second line around the box, as the one around the card that is
   * chosen: what `ring` is on one that has no border. With a border or none, the lines its shadows and
   * its outline draw `around` it that do not touch it: a ring that a gap sets off, and a gap that is
   * itself drawn as one. `unsure` says that what is drawn there is not read, or says no choice: where
   * the page's focus is, under a field that is not seen, on what opens a popup, out of sight, cut to a
   * shape or behind a picture. The outermost element always has it, and its `around`, so a page read
   * before either was is known by its absence.
   */
  readonly halo?: Halo;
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
  /**
   * Where it is painted, where that is not in the order of the page: the `z-index` that all it
   * holds is painted at with it, 0 without one; `auto` for one that is placed and leaves what it
   * holds a level of its own; `top` for an open dialog or popover, over all of the page.
   */
  readonly level?: number | "auto" | "top";
  /**
   * Its border on each side from the top around, `""` on one that has none; absent when all four
   * are `border`, or none is drawn.
   */
  readonly lines?: readonly string[];
  /** How much of it is seen where it or what is around it is faded, below 1; no colour has it in. */
  readonly opacity?: number;
  /** The nearest recorded element holding it, by its place in the list; -1 for none. */
  readonly parent: number;
  /**
   * Whether it has a `level` and yet leaves what it holds that is `placed` to what is around it, as
   * one that is only faded does.
   */
  readonly passes?: true;
  /**
   * Whether it shows a picture its tag does not tell: a background's, an icon its styles draw
   * before or after it, a tree of its own, or a control the browser draws, as a checkbox.
   */
  readonly picture?: true;
  /**
   * Whether it stays where it is in the window while the page moves under it, so that what it lies
   * over is a matter of the moment: an open dialog or popover, one `fixed` to the window, or one
   * that sticks to the end of what scrolls.
   */
  readonly pinned?: true;
  /** Whether the layout around it keeps no room for it: it is `fixed` or `absolute`. */
  readonly placed?: true;
  /** Its corners' radius, the largest; 999 when the corners are fully round. */
  readonly radius: number;
  /**
   * The end sides that what it holds reaches, with nothing between but its padding, the last margin
   * in it and what its styles draw after it, so the layout leaves no room there. A side is not
   * where a box with nothing in it takes what is left, nor the right where its own words end there.
   * Absent where neither is, and on what holds nothing, a field, a picture and a tree of its own.
   */
  readonly reached?: "both" | "bottom" | "right";
  /**
   * The ring its shadows or its outline draw as a border would be: a line as wide all along its
   * edge, `1 #d4d4d8`, inside its box or outside it. Of several, the thinnest that no other covers.
   * Absent on one that has a border, where the ring is away from the edge or partly clipped off, and
   * where the page's focus is in the element or in the field it is the frame of.
   */
  readonly ring?: {
    readonly line: string;
    readonly side: "inside" | "outside";
  };
  /** What it is to a reader: its `role`, else what its tag is (`button`, `link`, `heading`). */
  readonly role?: string;
  /** Whether it cuts what it holds at its round corners. */
  readonly rounds?: true;
  /**
   * Of an image or a video, the radii of the corners it is seen with from the top left one around,
   * whatever rounds them: itself, inside its border and its padding, or a box around it that cuts it
   * there. 999 where they are fully round, as `radius` has it. One is null where what a box cuts is
   * no corner of its own: one it only reaches into, or one that scrolls. Absent where its box does
   * not say them: cut to a shape, drawn larger or smaller than it is, or with room around it in its
   * box.
   */
  readonly seenCorners?: readonly (number | null)[];
  /**
   * The soft shadows around it, which are neither a ring nor a line at its edge: each `cast` as
   * `0 4px 12px #00000033`, the uppermost first, with how much of its colour is seen just outside
   * the box at its top, right, bottom and left, once its blur has thinned it and what is around the
   * box has cut it. `unsure` says that something soft is drawn there whose looks are not read: by
   * a filter, around all that is `held` in it, or on its `own` box. The outermost element always has
   * it, so one read before shadows were is known by its absence.
   */
  readonly shadow?: BoxShadow;
  /** Whether it is a picture cut to a shape, by a clip path or a mask of its own or around it. */
  readonly shaped?: true;
  /**
   * Of one that what is around it says the height of, how much room that leaves under what it
   * holds, over its padding: none where it is no higher than that. It is as high as its line in a
   * row, a grid or a table, takes what is left where it grows in a column, is a share of what is
   * around it, or is held at its top and its bottom. Not said where a minimum height of its own
   * makes it so high.
   */
  readonly spare?: number;
  /**
   * An image's file, as its address names it or asks a server for it, else the last part of its
   * address.
   */
  readonly src?: string;
  /**
   * What its styles draw in it: the pictures beside what it shows, each in a place of its own, or a
   * picture or a shape alone.
   */
  readonly styled?: readonly StyledPicture[];
  readonly tag: string;
  /**
   * The words it shows itself, outside its children, as shown (in capitals when it shows them
   * so): a field's value too, or its placeholder when it is empty, whose own colour and face are
   * then the element's. A password is eight dots, whatever it is, so they tell neither its value
   * nor its length. A closed select shows the label of the option chosen in it, and its other
   * options are read nowhere. Empty when it shows none, as a checkbox or a slider does.
   */
  readonly text: string;
  /**
   * Where something is drawn, in it or beside it, that is read nowhere here: what the browser
   * draws of a control (a select's arrow, a slider's thumb), the bar it scrolls with, a list's
   * marker, what styles draw before or after it, a gradient over its fill, a tree of its own. All
   * of its box where its `border` or its `fill` is drawn there and is all it shows.
   */
  readonly unread?: readonly UnreadPlace[];
  /**
   * Whether nobody sees its own words, for the same reasons as `clipped` or as they have no size:
   * `surely`, or `maybe` where they may be seen after all. They are then moving or moved inside the
   * box that hides them (a banner, a slider), cut from a line or a text cut short that is seen, past
   * the end of a page that scrolls sideways or under the window in something fixed there that is
   * seen, before the start of a box that scrolls, which one drawn flipped does scroll to, or less
   * than half a letter of them shows.
   */
  readonly unseen?: "maybe" | "surely";
  /**
   * Whether its box does not say how large what it draws is built: a picture with room of its own
   * around it that `drawn` does not leave out, what is cut, by a shape or by what holds it, or what
   * a transform or an animation, its own or one of what holds it, may show larger or smaller than it
   * is.
   */
  readonly unsized?: true;
  readonly width: number;
  /**
   * Where its own words sit: absent when it shows none, but for a field a person writes in and a
   * closed select, which say where they would. As lines of its line height, so a button that holds
   * its label directly has its padding around them. A field's are the space inside its padding, one
   * line of it in the middle for an input or a select, or where a select the page styles whole has
   * it, and no wider than the words themselves when they are centred there or set at its right.
   * `line` is how high one line of them is, absent when that is their height; `side`, where a line
   * of them is set, absent at its left: the right is where words from right to left start.
   */
  readonly words?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly line?: number;
    readonly side?: "center" | "right";
  };
  /**
   * Of a flex row that wraps: the space it keeps between two things on a line, 0 where it says a
   * share of itself, and whether it writes each line from its right.
   */
  readonly wraps?: { readonly fromRight?: true; readonly gap: number };
  readonly x: number;
  readonly y: number;
}

/** What is read, and how much: the attribute that names layers, and a bound on the elements. */
export interface RecordOptions {
  /** The source of the SVG files the page draws, by address (`drawingsInBrowser`). */
  readonly drawings?: Readonly<Record<string, string>>;
  /** The attribute holding a design's layer id: `data-ed-node` on a frame the editor drew. */
  readonly idAttribute?: string;
  /** At most this many elements are read, the first in the page's order. */
  readonly limit?: number;
  /** The addresses of the photos whose files hold nothing clear (`opaqueInBrowser`). */
  readonly opaque?: readonly string[];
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
  const hostRect = host.getBoundingClientRect();
  // A build is measured from its page's corner, as its picture is, whatever is around its body.
  const isBuild = root === document.body;
  const origin = isBuild
    ? new DOMRect(-window.scrollX, -window.scrollY)
    : hostRect;
  // A frame drawn smaller or larger than its CSS size reads in its own pixels.
  const scale =
    host instanceof HTMLElement && host.offsetWidth > 0
      ? hostRect.width / host.offsetWidth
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

  const SIDES = ["Top", "Right", "Bottom", "Left"] as const;
  // How far in from a side what a box holds starts: its border and its padding there.
  const spaceAt = (style: CSSStyleDeclaration, side: (typeof SIDES)[number]) =>
    (Number.parseFloat(style[`border${side}Width`]) || 0) +
    (Number.parseFloat(style[`padding${side}`]) || 0);

  // The corners from the top left one around: 999 one that is fully round.
  const cornersOf = (style: CSSStyleDeclaration, w: number, h: number) =>
    [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ].map((corner) => {
      const first = corner.split(" ")[0] ?? "0";
      const n = Number.parseFloat(first) || 0;
      const radius = first.endsWith("%") ? (n / 100) * Math.min(w, h) : n;
      return radius > 0 && radius >= Math.min(w, h) / 2 - 0.5
        ? 999
        : round(radius);
    });

  // Its border on each side from the top around, and the widest of them.
  const bordersOf = (style: CSSStyleDeclaration, opacity = 1) => {
    let widest = 0;
    let border: string | undefined;
    const lines = SIDES.map((side) => {
      const width = Number.parseFloat(style[`border${side}Width`]) || 0;
      const drawn = style[`border${side}Style`] !== "none";
      const seen = colourOf(style[`border${side}Color`], opacity);
      if (!drawn || seen === undefined || width <= 0) {
        return "";
      }
      const line = `${round(width)} ${seen}`;
      if (width > widest) {
        widest = width;
        border = line;
      }
      return line;
    });
    return { border, lines };
  };
  const borderOf = (style: CSSStyleDeclaration) => bordersOf(style).border;

  // Whether what is around it lays it out without keeping room for it.
  const isTakenOut = (style: CSSStyleDeclaration) =>
    ["absolute", "fixed"].includes(style.position);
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

  // One a person ticks, which shows no words whatever its value is. `TOGGLES` in
  // `styled-pictures.ts` tells the same ones by their roles: the two must agree.
  const isToggle = (el: Element) =>
    el instanceof HTMLInputElement && ["checkbox", "radio"].includes(el.type);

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

  // The side a line of words is set at, for its start and its end are other sides from right to left.
  const sideOf = ({
    direction,
    textAlign,
  }: Pick<CSSStyleDeclaration, "direction" | "textAlign">):
    | "center"
    | "left"
    | "right" => {
    const isFromRight = direction === "rtl";
    if (textAlign === "end") {
      return isFromRight ? "left" : "right";
    }
    if (
      textAlign === "center" ||
      textAlign === "left" ||
      textAlign === "right"
    ) {
      return textAlign;
    }
    return isFromRight ? "right" : "left";
  };

  // The side a field's words are set at. A select's are set as its chosen option says, which has
  // the select's own alignment and direction but where it is given others.
  const alignOf = (el: Element, style: CSSStyleDeclaration) => {
    if (showsOption(el) && isStyledWhole(style)) {
      return sideOf({ direction: style.direction, textAlign: "start" });
    }
    const option = showsOption(el) ? chosenOption(el) : undefined;
    return sideOf(option ? getComputedStyle(option) : style);
  };

  // Where a field's words go: inside its border and padding and beside a select's arrow, on a
  // line in the middle but for a text area's and those of a select the page styles whole.
  // Set at the left they are as wide as that space, else as wide as the words.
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
    ).map(([side, kept]) => kept + spaceAt(style, side)) as [
      number,
      number,
      number,
      number,
    ];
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
    if (pen && align !== "left") {
      pen.letterSpacing =
        words.letterSpacing === "normal" ? "0px" : words.letterSpacing;
      const shown = shownText(ownText(el), words.textTransform);
      width = Math.min(across, pen.measureText(shown).width);
    }
    return {
      height: round(height),
      line: round(line),
      ...(align !== "left" && { side: align }),
      width: round(width),
      x: round(
        (rect.left - origin.left) / scale +
          left +
          (style.direction === "rtl" ? 0 : indent) +
          (across - width) / (centred ? 2 : 1)
      ),
      y: round(
        (rect.top - origin.top) / scale +
          top +
          (down - height) * shareAbove(el, style)
      ),
    };
  };

  // The boxes of the words in `node`, without that of a blank its styles keep where a line breaks
  // after it: it hangs past the line's end, in a box of its own that shows nothing.
  const withoutHangingBlanks = (
    node: Node,
    text: string,
    rects: readonly DOMRect[]
  ) => {
    const range = document.createRange();
    const placeOf = (r: DOMRect) => `${r.left} ${r.top} ${r.width}`;
    const blanks = new Set(
      [...text.matchAll(/\s+/g)].flatMap(({ 0: blank, index }) => {
        range.setStart(node, index);
        range.setEnd(node, index + blank.length);
        return [...range.getClientRects()].map(placeOf);
      })
    );
    return rects.filter((r) => !blanks.has(placeOf(r)));
  };

  // The lines of its own words, as the browser lays them out, without the blank at either end that
  // it draws only to keep them apart from what is beside them, as an icon. A blank that is written
  // to be kept, as in code or as a no-break space, is one of the words.
  const linesOf = (el: Element, style: CSSStyleDeclaration) => {
    const isKept = !["normal", "nowrap", "pre-line"].includes(style.whiteSpace);
    const isDrawn = (sign: string) => isKept || !" \t\n\r\f".includes(sign);
    const range = document.createRange();
    let rects: DOMRect[] = [];
    for (const node of el.childNodes) {
      const text = (node.nodeType === Node.TEXT_NODE && node.textContent) || "";
      if (text.trim()) {
        const signs = text.split("");
        range.setStart(node, signs.findIndex(isDrawn));
        range.setEnd(node, signs.findLastIndex(isDrawn) + 1);
        const boxes = [...range.getClientRects()].filter(
          (r) => r.width > 0 && r.height > 0
        );
        rects = [
          ...rects,
          ...(style.whiteSpace === "pre-wrap" && boxes.length > 1
            ? withoutHangingBlanks(node, text, boxes)
            : boxes),
        ];
      }
    }
    return rects;
  };

  // The place its own words take: their extent across, and each line's height down, as the words'
  // glyphs sit centred in their line.
  const wordsOf = (
    el: Element,
    style: CSSStyleDeclaration,
    rects: readonly DOMRect[]
  ) => {
    if (isField(el)) {
      return fieldWordsOf(el, style);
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
    const side = sideOf(style);
    return {
      height: round(height),
      line: round((glyphs + 2 * leading) / scale),
      ...(side !== "left" && { side }),
      width: round((right - left) / scale),
      x: round((left - origin.left) / scale),
      y: round((top - leading - origin.top) / scale),
    };
  };

  // Where the last line of what stands in the lines of `around` ends: its glyphs sit centred in it.
  const lineEndOf = (el: Element, around: CSSStyleDeclaration) => {
    const rect = [...el.getClientRects()].at(-1);
    const line = Number.parseFloat(around.lineHeight) || 0;
    return rect
      ? ((rect.top + rect.bottom) / 2 - origin.top) / scale +
          Math.max(line, rect.height / scale) / 2
      : Number.NEGATIVE_INFINITY;
  };
  // What an element's styles say of `name`, where the browser tells it, not what that comes to.
  const says = (el: Element, name: string) =>
    String(el.computedStyleMap?.().get(name) ?? "auto");
  // The margin under the last block in a block, where nothing holds it inside: 0 where it is held.
  const marginsThrough = new WeakMap<Element, number>();
  const marginThrough = (el: Element, style: CSSStyleDeclaration): number => {
    const known = marginsThrough.get(el) ?? marginThroughOf(el, style);
    marginsThrough.set(el, known);
    return known;
  };
  const marginThroughOf = (el: Element, style: CSSStyleDeclaration): number => {
    const isThrough =
      ["block", "list-item"].includes(style.display) &&
      style.overflowY === "visible" &&
      says(el, "height") === "auto" &&
      spaceAt(style, "Bottom") === 0;
    const last = [...el.childNodes].findLast(
      (n) =>
        (n instanceof Element && getComputedStyle(n).display !== "none") ||
        (n instanceof Text && n.data.trim() !== "")
    );
    if (!(isThrough && last instanceof Element)) {
      return 0;
    }
    const within = getComputedStyle(last);
    return within.display.startsWith("inline") || isTakenOut(within)
      ? 0
      : marginUnder(last, within);
  };
  // The margin under a block and that of the last block in it, which are one: the larger of the two,
  // less what either draws the next thing up.
  const marginUnder = (el: Element, style: CSSStyleDeclaration): number => {
    const own = Number.parseFloat(style.marginBottom) || 0;
    const within = marginThrough(el, style);
    return Math.max(own, within, 0) + Math.min(own, within, 0);
  };
  // Whether an element at the end of a row or column of `around` is only the room left there: it
  // draws nothing, and grows into that room or is pushed on by it.
  const isRoom = (
    el: Element,
    style: CSSStyleDeclaration,
    around: CSSStyleDeclaration
  ) => {
    const flow = flowOf(around);
    if (flow !== "row" && flow !== "column") {
      return false;
    }
    const isRow = flow === "row";
    const { height, width } = el.getBoundingClientRect();
    const pushed = isRow ? "margin-left" : "margin-top";
    const isStretchy =
      (Number(style.flexGrow) > 0 && (isRow ? width : height) > scale) ||
      (Number.parseFloat(isRow ? style.marginLeft : style.marginTop) > 1 &&
        says(el, pushed) === "auto");
    return (
      isStretchy &&
      (style.visibility === "hidden" ||
        (el.childElementCount === 0 &&
          el.textContent?.trim() === "" &&
          !CONTENT.includes(el.localName) &&
          !isPainted(style) &&
          fillBeside(el, style) === undefined &&
          borderOf(style) === undefined))
    );
  };
  // Where an element of `around` ends, from the root's top, with the margin under it, but one that
  // takes what is left: nowhere for one its layout keeps no room for.
  const bottomOf = (
    el: Element,
    around: CSSStyleDeclaration,
    end: number
  ): number => {
    const style = getComputedStyle(el);
    if (style.display === "none" || isTakenOut(style)) {
      return Number.NEGATIVE_INFINITY;
    }
    if (style.display === "contents") {
      return bottomIn(el, around, end);
    }
    if (style.display === "inline") {
      return lineEndOf(el, around);
    }
    const margin =
      flowOf(around) === "block"
        ? marginUnder(el, style)
        : Number.parseFloat(style.marginBottom) || 0;
    const isLeft = margin > 0 && says(el, "margin-bottom") === "auto";
    return (
      (el.getBoundingClientRect().bottom - origin.top) / scale +
      (isLeft ? 0 : margin)
    );
  };
  // Where the elements in `el` end, read from the last one up until one reaches `end`.
  const bottomIn = (
    el: Element,
    style: CSSStyleDeclaration,
    end: number
  ): number => {
    let last = Number.NEGATIVE_INFINITY;
    for (let n = el.children.length - 1; n >= 0 && last < end; n -= 1) {
      last = Math.max(last, bottomOf(el.children[n] as Element, style, end));
    }
    return last;
  };
  // The styles of the box an element is laid out in, which one with no box of its own is not.
  const layoutAround = (el: Element) => {
    let holder = el.parentElement;
    let around = holder && getComputedStyle(holder);
    while (holder && around?.display === "contents") {
      holder = holder.parentElement;
      around = holder && getComputedStyle(holder);
    }
    return around;
  };
  // How a thing is laid across the row it is in, or down the cell.
  const acrossOf = (own: CSSStyleDeclaration, around: CSSStyleDeclaration) =>
    own.alignSelf === "auto" ? around.alignItems : own.alignSelf;
  // Whether what is around an element says how high it is, whatever it holds.
  const isGiven = (el: Element, style: CSSStyleDeclaration, high: number) => {
    const around = layoutAround(el);
    const isHeld =
      style.minHeight.endsWith("px") &&
      Number.parseFloat(style.minHeight) >= high - 1;
    if (!around || isHeld) {
      return false;
    }
    const own = says(el, "height");
    if (
      style.display === "table-cell" ||
      [own, style.minHeight].some((height) => height.includes("%"))
    ) {
      return true;
    }
    if (isTakenOut(style)) {
      return ![says(el, "top"), says(el, "bottom")].includes("auto");
    }
    const flow = flowOf(around);
    if (flow === "column") {
      return Number(style.flexGrow) > 0;
    }
    return (
      own === "auto" &&
      flow !== "block" &&
      ["normal", "stretch"].includes(acrossOf(style, around))
    );
  };
  // The styles of what is drawn after all that `el` holds, where its layout keeps room for that.
  const afterIn = (el: Element) => {
    const after = getComputedStyle(el, "::after");
    const isLaid =
      !["none", "normal"].includes(after.content) &&
      after.display !== "none" &&
      !isTakenOut(after);
    return isLaid ? after : undefined;
  };
  // How high what styles draw under all that `el` holds is.
  const highAfter = (el: Element, style: CSSStyleDeclaration) => {
    const after = afterIn(el);
    const isUnder =
      after !== undefined &&
      ["block", "column"].includes(flowOf(style)) &&
      !after.display.startsWith("inline");
    return isUnder ? Number.parseFloat(after.height) || 0 : 0;
  };
  // Where the last line of `words` ends, whose glyphs sit centred in it.
  const wordsEnd = ({
    height,
    line = 0,
    y,
  }: NonNullable<RecordedElement["words"]>) => {
    const above = line > 0 ? Math.round(height / line - 1) * line : 0;
    return y + height + Math.max(0, line - (height - Math.max(0, above))) / 2;
  };
  // How wide what styles draw after all that the row `el` holds is, with the gap before it.
  const wideAfter = (el: Element, style: CSSStyleDeclaration) => {
    const after = flowOf(style) === "row" ? afterIn(el) : undefined;
    return after
      ? (Number.parseFloat(after.width) || 0) +
          (Number.parseFloat(style.columnGap) || 0)
      : 0;
  };
  // Whether what is last in the row or column `el` is only the room left at its end.
  const endsInRoom = (el: Element, style: CSSStyleDeclaration): boolean => {
    const after = afterIn(el);
    const long = flowOf(style) === "row" ? after?.width : after?.height;
    // One that takes no room, as one that clears floats, ends nothing.
    if (after && Number.parseFloat(long ?? "") > 1) {
      return Number(after.flexGrow) > 0;
    }
    const last = [...el.children].findLast((child) => {
      const own = getComputedStyle(child);
      return own.display !== "none" && !isTakenOut(own);
    });
    if (!last) {
      return false;
    }
    const own = getComputedStyle(last);
    return own.display === "contents"
      ? endsInRoom(last, style)
      : isRoom(last, own, style);
  };
  // Where the elements in `el` end at the right, as `bottomIn` says it down the page.
  const rightIn = (el: Element, end: number): number => {
    let last = Number.NEGATIVE_INFINITY;
    for (let n = el.children.length - 1; n >= 0 && last < end; n -= 1) {
      const child = el.children[n] as Element;
      const style = getComputedStyle(child);
      if (style.display === "contents") {
        last = Math.max(last, rightIn(child, end));
      } else if (style.display !== "none" && !isTakenOut(style)) {
        const margin = Number.parseFloat(style.marginRight) || 0;
        const isLeft = margin > 0 && says(child, "margin-right") === "auto";
        last = Math.max(
          last,
          (child.getBoundingClientRect().right - origin.left) / scale +
            (isLeft ? 0 : margin)
        );
      }
    }
    return last;
  };
  // Whether what an element holds reaches its right end, where its words do not: a face moves those.
  const isReachedAtRight = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    words: RecordedElement["words"]
  ) => {
    const end = (rect.right - origin.left) / scale - spaceAt(style, "Right");
    if (words && words.x + words.width >= end - 1) {
      return false;
    }
    const after = wideAfter(el, style);
    return (
      Math.abs(end - after - rightIn(el, end - after - 1)) <= 1 &&
      !(flowOf(style) === "row" && endsInRoom(el, style))
    );
  };
  // The room between what an element holds and the padding under it, with what styles draw there.
  const underOf = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    words: RecordedElement["words"]
  ) => {
    const top = (rect.top - origin.top) / scale + spaceAt(style, "Top");
    const end = (rect.bottom - origin.top) / scale - spaceAt(style, "Bottom");
    const own = words ? wordsEnd(words) : top;
    const last =
      own < end - 1 ? Math.max(own, bottomIn(el, style, end - 1)) : own;
    const room = end - last;
    return {
      after: room > 1 ? highAfter(el, style) : 0,
      // Words the box cuts end where it does.
      areCut: room < 0 && last === own && style.overflowY !== "visible",
      room,
    };
  };
  // Whether what an element holds reaches its bottom.
  const isReachedAtBottom = (
    el: Element,
    style: CSSStyleDeclaration,
    { after, areCut, room }: ReturnType<typeof underOf>
  ) => {
    // A margin that goes through the box is under it, not in it, but the page still shows that of
    // its body.
    const through = room < -1 && !areCut ? marginThrough(el, style) : 0;
    const isShown = isBuild && el === root && through > 1;
    const isAtEnd = areCut || Math.abs(room - after + through) <= 1;
    return (
      isAtEnd &&
      !isShown &&
      !(flowOf(style) === "column" && endsInRoom(el, style))
    );
  };
  // Which of its end sides what an element holds reaches.
  const reachedOf = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    words: RecordedElement["words"],
    under: ReturnType<typeof underOf>
  ): Pick<RecordedElement, "reached"> => {
    const isAtBottom = isReachedAtBottom(el, style, under);
    if (isReachedAtRight(el, style, rect, words)) {
      return { reached: isAtBottom ? "both" : "right" };
    }
    return isAtBottom ? { reached: "bottom" } : {};
  };
  // What a box's end sides are to what it holds: which of them that reaches, and how much room the
  // layout leaves under it, where it says how high the box is.
  const endsOf = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    words: RecordedElement["words"]
  ): Pick<RecordedElement, "reached" | "spare"> => {
    if (tag === "svg") {
      return {};
    }
    const isSpared = el !== root && isGiven(el, style, rect.height / scale);
    // What a field or a picture would take by itself is not known.
    const isKnown = !(isField(el) || CONTENT.includes(tag));
    const isHolder =
      isKnown &&
      !el.shadowRoot &&
      (el.children.length > 0 || words !== undefined);
    if (!(isHolder || (isSpared && isKnown))) {
      return isSpared ? { spare: 0 } : {};
    }
    const under = underOf(el, style, rect, words);
    const left = under.room - under.after;
    return {
      ...(isHolder && reachedOf(el, style, rect, words, under)),
      ...(isSpared && { spare: left > 1 ? round(left) : 0 }),
    };
  };

  // Shown: not hidden, and not clipped to a pixel or less, as words kept for screen readers are.
  const isHidden = (tag: string, style: CSSStyleDeclaration, rect: DOMRect) =>
    tag === "script" ||
    tag === "style" ||
    tag === "template" ||
    tag === "head" ||
    style.display === "none" ||
    style.visibility === "hidden" ||
    Number(style.opacity) === 0 ||
    (rect.width <= 1 && rect.height <= 1 && style.overflow !== "visible");

  // Whether the browser draws nothing of what it holds, as of a closed `<details>`, all but its
  // summary.
  const isFolded = (el: Element, style: CSSStyleDeclaration) =>
    style.contentVisibility === "hidden" ||
    (el instanceof HTMLDetailsElement &&
      !el.open &&
      getComputedStyle(el, "::details-content").contentVisibility !==
        "visible");

  const isPainted = (style: CSSStyleDeclaration) =>
    style.backgroundImage !== "none" ||
    colourOf(style.backgroundColor) !== undefined;
  const isPage = (el: Element) => isBuild && el === root;
  // What the page is painted with: its body's background, unless only the element around it has
  // one. The browser paints the only one there is over the whole page.
  const backdropOf = (el: Element, style: CSSStyleDeclaration) => {
    if (!isPage(el) || isPainted(style)) {
      return style;
    }
    const around = getComputedStyle(document.documentElement);
    return isPainted(around) ? around : style;
  };
  // Where an element is drawn. A build's body stands for its page, with the space around it, unless
  // it is a box seen on that page: one with a border, or painted otherwise than the page is. Where
  // all it holds is out of its layout it has no height, and its page is as tall as the window.
  const drawnAt = (el: Element, style: CSSStyleDeclaration, rect: DOMRect) => {
    if (!isPage(el)) {
      return rect;
    }
    const { documentElement } = document;
    const page = getComputedStyle(documentElement);
    if (
      borderOf(style) !== undefined ||
      (isPainted(style) &&
        isPainted(page) &&
        (style.backgroundImage !== page.backgroundImage ||
          style.backgroundColor !== page.backgroundColor))
    ) {
      return rect;
    }
    const around = documentElement.getBoundingClientRect();
    const left = Math.min(rect.left, around.left);
    const top = Math.min(rect.top, around.top);
    const height = Math.max(rect.bottom, around.bottom) - top;
    return new DOMRect(
      left,
      top,
      Math.max(rect.right, around.right) - left,
      height >= 1 ? height : window.innerHeight
    );
  };

  // What a picture over all of an element hides of its looks: of its background, all but the images
  // it still shows, and the lines its shadows draw inside it.
  interface Hidden {
    readonly images?: string;
    readonly lines?: true;
  }

  // How its border is recorded, and the sides of it where they differ.
  const borderAs = ({
    border,
    lines,
  }: {
    readonly border?: string | undefined;
    readonly lines: readonly string[];
  }) => ({
    ...(border === undefined ? {} : { border }),
    ...(lines.some((line) => line !== lines[0]) && { lines }),
  });
  // Its own border, or the one drawn at its edge, where its fill is not drawn over it.
  const borderSeen = (
    style: CSSStyleDeclaration,
    edge: EdgeBeside | undefined,
    filled: FillBeside | undefined
  ) => (filled?.hidesBorder ? {} : borderAs(edge ?? bordersOf(style)));
  // How round it is recorded to be, and its corners where they differ.
  const cornersAs = (corners: readonly number[]) => {
    const radius = Math.max(...corners);
    return {
      ...(corners.some((corner) => corner !== radius) && { corners }),
      radius,
    };
  };

  // How it looks: its fill, border, corners and the face of its words. The paper a frame lays a
  // page with no fill on is the editor's: such a page has none, its background the application's.
  const looksOf = (
    el: Element,
    style: CSSStyleDeclaration,
    wordsStyle: CSSStyleDeclaration,
    width: number,
    height: number,
    hidden: Hidden,
    edge: EdgeBeside | undefined,
    filled: FillBeside | undefined
  ) => {
    const backdrop = backdropOf(el, style);
    const { images = backdrop.backgroundImage } = hidden;
    const background =
      hidden.images !== undefined ||
      (inFrame && el.hasAttribute("data-ed-paper"))
        ? undefined
        : (filled?.fill ?? colourOf(backdrop.backgroundColor));
    const fill =
      images.includes("gradient") && background === undefined
        ? "gradient"
        : background;
    const radii = cornersOf(style, width, height);
    const seen = filled?.corners ?? radii;
    return {
      ...(fill === undefined ? {} : { fill }),
      ...borderSeen(style, edge, filled),
      ...cornersAs(asSeen(el, edge?.cornersWith(seen, fill) ?? seen)),
      ...(Math.max(...radii) > 0 &&
        style.overflowX !== "visible" && { rounds: true as const }),
      // An element's own opacity fades all of it, and is `opacity`; a placeholder's, its words alone.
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
    };
  };

  const lastOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
  // The last part of an address, whatever it says.
  const lastPartOf = (address: string) =>
    lastOf((address.split("#")[0] ?? "").split("?")[0] ?? "");

  // The same with its letters no more escaped than they are in a path.
  const nameIn = (address: string) => {
    const name = lastPartOf(address);
    try {
      return lastOf(decodeURIComponent(name));
    } catch {
      // A `%` that escapes nothing is a part of the name.
      return name;
    }
  };

  // The name of the file an address names: its own where that ends as an image's does, else the
  // one so ended that it asks a server for, as the editor's address of a canvas's file does and an
  // image server's does, else its own with any ending. Undefined where it has none of them, or
  // holds its file itself.
  const fileOf = (address: string) => {
    if (address.startsWith("data:")) {
      return;
    }
    const [, query] = (address.split("#")[0] ?? "").split("?");
    const own = nameIn(address);
    // It asks for an address, or for a path, where a `#` or a `?` is a part of the name.
    const asked = [...new URLSearchParams(query).values()].flatMap((one) => [
      nameIn(one),
      lastOf(one),
    ]);
    return (
      [own, ...asked].find((name) =>
        /\.(avif|gif|ico|jpe?g|png|svg|webp)$/gi.test(name)
      ) ?? (/\.[a-z]\w*$/gi.test(own) ? own : undefined)
    );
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
    const src = fileOf(address) ?? lastPartOf(address);
    return {
      ...(role ? { role } : {}),
      ...(label ? { label: label.trim() } : {}),
      ...(src ? { src } : {}),
      ...(image?.alt ? { alt: image.alt.trim() } : {}),
    };
  };

  // A short name for a long text, the same for the same one.
  const digestOf = (text: string) => {
    let digest = 7;
    for (const letter of text) {
      digest = (digest * 31 + (letter.codePointAt(0) ?? 0)) % 4_294_967_291;
    }
    return digest.toString(36);
  };

  // What places the shapes of a drawing.
  const GEOMETRY = "cx,cy,d,height,points,r,rx,ry,width,x,x1,x2,y,y1,y2".split(
    ","
  );
  const DRAWN_PARTS =
    "circle,ellipse,image,line,path,polygon,polyline,rect,text,use";

  // What a shape is painted with, inside or along its line.
  type PaintOf = (part: Element, how: "fill" | "stroke") => string;
  const paintInPage: PaintOf = (part, how) => getComputedStyle(part)[how];

  // How much a selector counts beside others: its names, then its classes, then its tags.
  const weightOf = (selector: string) =>
    [/#[\w-]/g, /[.:[][\w-]/g, /(^|[\s>+~])[a-z]/gi].reduce(
      (weight, kind) =>
        weight * 100 + Math.min(99, selector.match(kind)?.length ?? 0),
      0
    );

  // The same in a file, which no page lays out: what its attributes, its rules or its styles say,
  // whichever counts most, as a browser takes them.
  const paintIn = (file: Document): PaintOf => {
    const [ITS_OWN, IMPORTANT] = [1e7, 1e8];
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      [...file.querySelectorAll("style")].map((el) => el.textContent).join(" ")
    );
    const rules = [...sheet.cssRules]
      .filter((rule) => rule instanceof CSSStyleRule)
      .flatMap(({ selectorText, style }) =>
        selectorText
          .split(/,(?![^(]*\))/g)
          .map((selector) => ({ selector, style, weight: weightOf(selector) }))
      );
    const saidOf = (el: Element, how: "fill" | "stroke") => {
      let said = el.getAttribute(how);
      let most = 0;
      const own = { style: (el as SVGElement).style, weight: ITS_OWN };
      for (const { style, weight } of [
        ...rules.filter(({ selector }) => el.matches(selector)),
        own,
      ]) {
        const counts =
          weight + (style.getPropertyPriority(how) === "" ? 0 : IMPORTANT);
        if (style.getPropertyValue(how) !== "" && counts >= most) {
          said = style.getPropertyValue(how);
          most = counts;
        }
      }
      return said;
    };
    return (part, how) => {
      for (let el: Element | null = part; el; el = el.parentElement) {
        const said = saidOf(el, how);
        if (said && said !== "inherit") {
          return said;
        }
      }
      return how === "fill" ? "black" : "none";
    };
  };

  // Where a shape is moved or turned to in its drawing, by itself and by what holds it.
  const movedIn = (svg: Element, part: Element) => {
    const moves: string[] = [];
    for (
      let el: Element | null = part;
      el && el !== svg;
      el = el.parentElement
    ) {
      moves.push(el.getAttribute("transform") ?? "");
    }
    return moves.filter(Boolean).join(" ");
  };

  // The part of its shapes' plane a drawing shows.
  const frameOf = (svg: Element) =>
    (
      svg.getAttribute("viewBox") ??
      `0 0 ${svg.getAttribute("width")} ${svg.getAttribute("height")}`
    )
      .trim()
      .split(/[\s,]+/g)
      .map(Number.parseFloat)
      .join(" ");

  // The shapes of a drawing, where each is and how it is painted, in no order: two that draw one
  // picture may list them in their own.
  const shapeOf = (svg: Element, paintOf: PaintOf) => {
    const parts = [...svg.querySelectorAll(DRAWN_PARTS)].map((part) => {
      const from =
        part.getAttribute("href") ?? part.getAttribute("xlink:href") ?? "";
      return [
        part.tagName,
        ...GEOMETRY.map((name) => part.getAttribute(name)),
        movedIn(svg, part),
        from.slice(from.indexOf("#") + 1),
        part.tagName === "text" ? part.textContent?.trim() : "",
        paintOf(part, "fill") !== "none",
        paintOf(part, "stroke") !== "none",
      ].join();
    });
    return parts.length === 0
      ? undefined
      : digestOf([frameOf(svg), ...parts.sort()].join(";"));
  };

  // How large a drawing is by itself, as its file says, and how wide for its height.
  interface Natural {
    readonly height?: number;
    readonly ratio?: number;
    readonly width?: number;
  }
  const naturalOf = (svg: Element): Natural => {
    const [width, height] = ["width", "height"].map((name) => {
      const said = svg.getAttribute(name) ?? "";
      return /^[\d.]+(px)?$/g.test(said) ? Number.parseFloat(said) : undefined;
    });
    const [, , wide = 0, high = 0] = frameOf(svg).split(" ").map(Number);
    const ratio = wide > 0 && high > 0 ? wide / high : undefined;
    const across = width ?? (ratio && height && height * ratio);
    const down = height ?? (ratio && width && width / ratio);
    return {
      ...(across ? { width: across } : {}),
      ...(down ? { height: down } : {}),
      ...(ratio ? { ratio } : {}),
    };
  };

  const naturals = new Map<string, Natural>();
  const shapes = new Map<string, string | undefined>();
  const shapeAt = (address: string) => {
    const source = options.drawings?.[address];
    if (source !== undefined && !shapes.has(address)) {
      try {
        const file = new DOMParser().parseFromString(source, "image/svg+xml");
        shapes.set(address, shapeOf(file.documentElement, paintIn(file)));
        naturals.set(address, naturalOf(file.documentElement));
      } catch {
        // A page may let no source be parsed (Trusted Types): the file is told by its name.
        shapes.set(address, undefined);
      }
    }
    return shapes.get(address);
  };
  const naturalAt = (address: string): Natural => {
    shapeAt(address);
    return naturals.get(address) ?? {};
  };

  // The picture at an address: its shapes, and its file's name or a digest of what it holds. One
  // that names no file and could not be read tells nothing.
  const pictureAt = (address: string): Glyph | undefined => {
    const shape = shapeAt(address);
    const file = address.startsWith("data:")
      ? digestOf(address)
      : fileOf(address);
    const part = address.startsWith("data:") ? "" : address.split("#")[1];
    return shape === undefined && file === undefined
      ? undefined
      : {
          ...(part ? { at: part } : {}),
          ...(file === undefined ? {} : { file }),
          ...(shape === undefined ? {} : { shape }),
        };
  };

  // Whether an image its styles draw at `size` fills its box.
  const isWhole = (size: string) =>
    /^(contain|cover|100%( 100%)?)$/g.test(size);

  // The addresses of the images a style names.
  const addressesIn = (css: string) =>
    [...css.matchAll(/url\("([^"\\]*(?:\\.[^"\\]*)*)"\)/g)].map(
      ([, address = ""]) => address.replaceAll(/\\(.)/g, "$1")
    );

  // What its styles draw it from: an image, with the part they show where that is not all of it,
  // or a sign.
  const styledFrom = (style: CSSStyleDeclaration): Glyph | undefined => {
    const { backgroundImage, content, maskImage } = style;
    const drawn = `${maskImage} ${backgroundImage} ${content}`;
    const [address] = addressesIn(drawn);
    if (address === undefined) {
      return content.startsWith('"') && !content.startsWith('""')
        ? { sign: content }
        : undefined;
    }
    const [size, position] = maskImage.includes("url(")
      ? [style.maskSize, style.maskPosition]
      : [style.backgroundSize, style.backgroundPosition];
    const picture = pictureAt(address);
    return picture && !isWhole(size)
      ? { ...picture, at: `${picture.at ?? ""} ${size} ${position}` }
      : picture;
  };

  // How its own styles turn or mirror a box.
  const turnIn = ({ rotate, scale: scaled, transform }: CSSStyleDeclaration) =>
    new DOMMatrix(
      [
        /^-?[\d.]+deg$/g.test(rotate) ? `rotate(${rotate})` : "",
        scaled === "none"
          ? ""
          : `scale(${scaled.split(" ").slice(0, 2).join(",")})`,
        transform === "none" ? "" : transform,
      ]
        .join(" ")
        .trim()
    );

  // Whether it is turned to where its sides are neither upright nor level.
  const isAskew = (style: CSSStyleDeclaration) => {
    if (style.transform === "none" && style.rotate === "none") {
      return false;
    }
    const { a, b, c, d } = turnIn(style);
    return [
      [a, b],
      [c, d],
    ].some((side) => Math.min(...side.map(Math.abs)) > 0.01);
  };

  // Whether its own styles draw a box larger or smaller than it is laid out, or turn it to where
  // its sides are neither upright nor level: the box measured then is the one around it.
  const isReshaped = (style: CSSStyleDeclaration) => {
    const { rotate, scale: scaled, transform } = style;
    if ([rotate, scaled, transform].every((value) => value === "none")) {
      return false;
    }
    const { a, b, c, d } = turnIn(style);
    return (
      [
        [a, b],
        [c, d],
      ] as const
    ).some(
      ([across, down]) =>
        Math.abs(Math.hypot(across, down) - 1) > 0.01 ||
        Math.min(Math.abs(across), Math.abs(down)) > 0.01
    );
  };

  // How an element and all that holds it are turned or mirrored.
  const turns = new Map<Element, DOMMatrix>();
  const turnedBy = (el: Element): DOMMatrix => {
    const known = turns.get(el);
    if (known) {
      return known;
    }
    const own = turnIn(getComputedStyle(el));
    const turned = el.parentElement
      ? turnedBy(el.parentElement).multiply(own)
      : own;
    turns.set(el, turned);
    return turned;
  };

  // How a picture is turned or mirrored as it shows, whatever its size: by its element and by the
  // box beside its words that draws it, where one does. A box in a line of words turns nothing.
  const turnOf = (el: Element, beside: CSSStyleDeclaration | undefined) => {
    const { a, b, c, d } =
      beside && beside.display !== "inline"
        ? turnedBy(el).multiply(turnIn(beside))
        : turnedBy(el);
    const size = Math.sqrt(Math.abs(a * d - b * c)) || 1;
    const turn = [a, b, c, d].map((n) => Math.round((n / size) * 10) / 10 + 0);
    return turn.join() === "1,0,0,1" ? undefined : turn.join();
  };

  // What a picture is drawn from, as its element turns it, or the box `beside` that draws it.
  const turnedAs = (
    from: Glyph | undefined,
    el: Element,
    beside?: CSSStyleDeclaration
  ) => {
    const turn = from && turnOf(el, beside);
    return turn === undefined ? from : { ...from, turn };
  };

  // What the picture an element shows is drawn from.
  const glyphOf = (el: Element, tag: string, style: CSSStyleDeclaration) => {
    const shape = tag === "svg" ? shapeOf(el, paintInPage) : undefined;
    let from: Glyph | undefined = shape === undefined ? undefined : { shape };
    let beside: CSSStyleDeclaration | undefined;
    if (el instanceof HTMLImageElement) {
      from = pictureAt(el.currentSrc || el.src);
    } else {
      from ??= styledFrom(style);
      for (const side of ["::before", "::after"]) {
        if (from === undefined) {
          beside = getComputedStyle(el, side);
          from = styledFrom(beside);
        }
      }
    }
    return turnedAs(from, el, beside);
  };

  // Whether styles make a box before or after what an element shows that can be seen.
  const isShownBeside = (style: CSSStyleDeclaration) =>
    !["none", "normal"].includes(style.content) &&
    style.display !== "none" &&
    style.visibility === "visible" &&
    Number(style.opacity) !== 0;

  // What they write there, if more than a space.
  const writtenBeside = ({ content }: CSSStyleDeclaration) =>
    content.replace(/["\s\u200B]/g, "");

  // The styles of that box, undefined where none can be seen. They are asked for of an element many
  // times, and most have none.
  const besides = {
    "::after": new Map<Element, CSSStyleDeclaration | undefined>(),
    "::before": new Map<Element, CSSStyleDeclaration | undefined>(),
  };
  const shownBeside = (el: Element, side: "::after" | "::before") => {
    const known = besides[side];
    if (!known.has(el)) {
      const style = getComputedStyle(el, side);
      known.set(el, isShownBeside(style) ? style : undefined);
    }
    return known.get(el);
  };

  const drawnBeside = (el: Element, side: "::after" | "::before") => {
    const style = shownBeside(el, side);
    return (
      style !== undefined &&
      (writtenBeside(style) !== "" ||
        isPainted(style) ||
        borderOf(style) !== undefined)
    );
  };

  // Whether none of what it holds is shown: words, or elements but those only a reader is told of
  // and those empty and of no size. Its own words are none of it where they are `isUnseen`.
  const showsNothingInside = (el: Element, isUnseen = false) =>
    (isUnseen || ownText(el).trim() === "") &&
    [...el.children].every((child) => {
      const rect = child.getBoundingClientRect();
      return (
        (child.childNodes.length === 0 && rect.width * rect.height === 0) ||
        isHidden(child.tagName.toLowerCase(), getComputedStyle(child), rect)
      );
    });

  // A page's background may be on the element around its body, which is not read.
  const showsImage = (el: Element, style: CSSStyleDeclaration) =>
    `${style.backgroundImage} ${style.content}`.includes("url(") ||
    (el === document.body &&
      getComputedStyle(document.documentElement).backgroundImage.includes(
        "url("
      ));

  // Whether it is read as a picture. A line that its styles draw at its `edge`, and that is all it
  // shows, is none, nor is a box that is `filled` so and has a line or a shadow of its own.
  const isPicture = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    edge: EdgeBeside | undefined,
    filled: FillBeside | undefined
  ) => {
    const isBox = borderOf(style) !== undefined || style.boxShadow !== "none";
    const isControl =
      el instanceof HTMLInputElement && !wordedTypes.includes(el.type);
    if (
      showsImage(el, style) ||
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
        (["before", "after"] as const).some(
          (by) =>
            drawnBeside(el, `::${by}`) &&
            !(edge?.isRule && edge.by.includes(by)) &&
            !(isBox && filled?.by.includes(by))
        ))
    );
  };

  // The types of input the browser draws a button in, at the end of its words, whatever its
  // appearance; and those it draws a part of all over, such as a slider's thumb.
  const buttonTypes = [
    "date",
    "datetime-local",
    "month",
    "number",
    "search",
    "time",
    "week",
  ];
  const partTypes = ["color", "file", "range"];
  // How wide the bar a browser scrolls with is at most, and the corner that resizes a text area;
  // how far beside its item a list's marker is.
  const BAR = 24;
  const MARKER = 24;

  const endOf = (box: RecordedPlace, style: CSSStyleDeclaration) => ({
    ...box,
    width: box.width / 2,
    x: box.x + (style.direction === "rtl" ? 0 : box.width / 2),
  });

  // Where the browser draws parts of an input: a button at its end, or all over it.
  const inputPlaces = (
    el: HTMLInputElement,
    style: CSSStyleDeclaration,
    box: RecordedPlace
  ): RecordedPlace[] => {
    if (buttonTypes.includes(el.type) || el.list) {
      return [endOf(box, style)];
    }
    return partTypes.includes(el.type) ? [box] : [];
  };

  // Where the browser draws parts of a control.
  const controlPlaces = (
    el: Element,
    style: CSSStyleDeclaration,
    box: RecordedPlace
  ): RecordedPlace[] => {
    if (el instanceof HTMLSelectElement) {
      return isList(el) || style.appearance === "none"
        ? []
        : [endOf(box, style)];
    }
    if (el instanceof HTMLTextAreaElement) {
      const [x, y] = [box.x + box.width - BAR, box.y + box.height - BAR];
      return style.resize === "none" ? [] : [{ height: BAR, width: BAR, x, y }];
    }
    if (el instanceof HTMLInputElement) {
      return inputPlaces(el, style, box);
    }
    return el instanceof HTMLMediaElement && el.controls ? [box] : [];
  };

  const isLonger = (overflow: string, held: number, shown: number) =>
    ["auto", "scroll"].includes(overflow) && held > shown;

  // Where the bars are the browser scrolls with, and the page's styles leave to it.
  const barPlaces = (
    el: Element,
    style: CSSStyleDeclaration,
    box: RecordedPlace
  ): RecordedPlace[] => {
    const isDown = isLonger(style.overflowY, el.scrollHeight, el.clientHeight);
    const isAcross = isLonger(style.overflowX, el.scrollWidth, el.clientWidth);
    if (
      !(isDown || isAcross) ||
      style.scrollbarWidth === "none" ||
      getComputedStyle(el, "::-webkit-scrollbar").display === "none"
    ) {
      return [];
    }
    const side = style.direction === "rtl" ? 0 : box.width - BAR;
    return [
      ...(isDown ? [{ ...box, width: BAR, x: box.x + side }] : []),
      ...(isAcross
        ? [{ ...box, height: BAR, y: box.y + box.height - BAR }]
        : []),
    ];
  };

  const markerPlaces = (
    style: CSSStyleDeclaration,
    box: RecordedPlace
  ): RecordedPlace[] => {
    const isMarked =
      style.display === "list-item" &&
      (style.listStyleType !== "none" || style.listStyleImage !== "none");
    const start = style.direction === "rtl" ? box.x + box.width : box.x;
    return isMarked ? [{ ...box, width: 2 * MARKER, x: start - MARKER }] : [];
  };

  // Whether what is placed in an element is placed by it, whatever its own position: even what is
  // fixed is then not placed on the window.
  const holdsPlaced = (style: CSSStyleDeclaration) => {
    const names = (value: string, of: readonly string[]) =>
      of.some((name) => value.includes(name));
    return (
      [
        style.transform,
        style.translate,
        style.rotate,
        style.scale,
        style.perspective,
        style.filter,
        style.backdropFilter,
      ].some((value) => value !== "none") ||
      names(style.willChange, [
        "transform",
        "translate",
        "rotate",
        "scale",
        "perspective",
        "filter",
      ]) ||
      names(style.contain, ["layout", "paint", "strict", "content"])
    );
  };

  // Whether its `z-index` counts: it is placed, or a flex or grid container lays it out.
  const isLevelled = (el: Element, style: CSSStyleDeclaration) =>
    style.position !== "static" ||
    ["flex", "grid"].some((of) =>
      getComputedStyle(el.parentElement ?? el).display.endsWith(of)
    );

  // Whether what it holds is drawn within it, however far behind: over its fill, not under it.
  const isolates = (el: Element, style = getComputedStyle(el)) =>
    el === document.documentElement ||
    holdsPlaced(style) ||
    style.isolation === "isolate" ||
    Number(style.opacity) < 1 ||
    style.mixBlendMode !== "normal" ||
    ["fixed", "sticky"].includes(style.position) ||
    (style.zIndex !== "auto" && isLevelled(el, style));

  // Whether what styles draw on one side of an element, `zIndex` high, is under all it holds that is
  // seen. Below 0, it is under all that is not placed.
  const isUnderContent = (
    el: Element,
    side: "::after" | "::before",
    zIndex: number
  ) =>
    [...el.childNodes].every((node) => {
      if (!(node instanceof Element)) {
        return (
          zIndex < 0 ||
          node.nodeType !== Node.TEXT_NODE ||
          !node.nodeValue?.trim()
        );
      }
      const style = getComputedStyle(node);
      const own = Number(style.zIndex) || 0;
      return (
        isHidden(node.localName, style, node.getBoundingClientRect()) ||
        ((zIndex < 0 || style.position !== "static" || isolates(node)) &&
          (side === "::before" ? own >= zIndex : own > zIndex))
      );
    });

  // Whether what styles draw before or after an element is seen as a box with it: where it is
  // `inside` it, over its fill and under all it holds, or else around it, behind the element and
  // over what is painted there. What a body is painted with is under all there is on its page, where
  // nothing around the body is painted.
  const isSeenBeside = (
    el: Element,
    side: "::after" | "::before",
    zIndex: number,
    inside: boolean
  ) => {
    const isBehind = zIndex < 0 && !isolates(el);
    if (inside) {
      return !isBehind && isUnderContent(el, side, zIndex);
    }
    if (!isBehind) {
      return false;
    }
    for (
      let at = el.parentElement;
      at && !isolates(at);
      at = at.parentElement
    ) {
      const isOnCanvas =
        at === document.body &&
        !isPainted(getComputedStyle(document.documentElement));
      if (isPainted(getComputedStyle(at)) && !isOnCanvas) {
        return false;
      }
    }
    return true;
  };

  // What an element placed by its styles is placed in: the nearest one around it that is placed.
  const placedIn = (el: Element): Element => {
    let at = el;
    while (at.parentElement) {
      const style = getComputedStyle(at);
      if (style.position !== "static" || holdsPlaced(style)) {
        break;
      }
      at = at.parentElement;
    }
    return at;
  };

  // Where styles place the box they draw before or after an element, and whether it is drawn as it is
  // placed: undefined where they leave it to the layout.
  const boxBeside = (el: Element, style: CSSStyleDeclaration) => {
    const [left, top, width, height] = (
      ["left", "top", "width", "height"] as const
    ).map((of) => Number.parseFloat(style[of])) as [
      number,
      number,
      number,
      number,
    ];
    const isPlaced = style.position === "absolute";
    if (!(isPlaced && Number.isFinite(left + top + width + height))) {
      return;
    }
    const around = placedIn(el);
    const rect = around.getBoundingClientRect();
    const thick = Number.parseFloat(borderOf(style) ?? "0");
    const { a, b, c, d, e, f } = new DOMMatrixReadOnly(
      style.transform === "none" ? "" : style.transform
    );
    const isAsPlaced =
      a === 1 &&
      b === 0 &&
      c === 0 &&
      d === 1 &&
      [
        style.scale,
        style.rotate,
        style.translate,
        style.clipPath,
        style.maskImage,
      ].every((value) => value === "none");
    const edges = style.boxSizing === "border-box" ? 0 : 2 * thick;
    return {
      isAsPlaced,
      place: {
        height: height + edges,
        width: width + edges,
        x: (rect.left - origin.left) / scale + around.clientLeft + left + e,
        y: (rect.top - origin.top) / scale + around.clientTop + top + f,
      },
    };
  };

  // How much larger than its box a line around it may be: a gap and a line of 5 px on both sides.
  const RING_REACH = 20;
  // Whether what is before or after an element is as large as its box, within `by`.
  const isAroundBy = (by: number, place: RecordedPlace, box: RecordedPlace) =>
    Math.abs(place.width - box.width) <= by &&
    Math.abs(place.height - box.height) <= by;

  // The ring that a style draws all around an element with what is before or after it, which shows
  // nothing else, and whether that is off its box.
  const ringedBeside = (
    el: Element,
    style: CSSStyleDeclaration,
    box: RecordedPlace
  ) => {
    if (style.boxShadow === "none" && style.outlineStyle === "none") {
      return;
    }
    const place = boxBeside(el, style)?.place;
    if (!(place && isAroundBy(RING_REACH, place, box))) {
      return;
    }
    const [ring] = [
      ...linesAround(style),
      thinnestOf(shadowsOf(style, place).rings) ?? [],
    ].flat();
    return (
      ring && {
        colour: ring.colour,
        isOff: "from" in ring || place.width - box.width >= 2,
      }
    );
  };

  // Where styles draw something before or after an element: where they place it, else somewhere in
  // the element. One that is an edge alone, all around the element, is a line at its edge. Of a ring
  // off the box of an element with no border, only that it is there is told.
  const besideOf = (
    el: Element,
    side: "::after" | "::before",
    box: RecordedPlace
  ): {
    readonly isRingedOff?: boolean;
    readonly line?: string;
    readonly place?: UnreadPlace;
  } => {
    const style = shownBeside(el, side);
    if (!style) {
      return {};
    }
    if (!drawnBeside(el, side)) {
      const ring = ringedBeside(el, style, box);
      return borderOf(getComputedStyle(el)) === undefined
        ? { isRingedOff: ring?.isOff }
        : { line: ring?.colour };
    }
    const placed = boxBeside(el, style);
    if (!placed) {
      return { place: box };
    }
    const { isAsPlaced, place } = placed;
    const line = borderOf(style)?.split(" ")[1];
    const isEmpty = writtenBeside(style) === "";
    const isLine = isEmpty && line !== undefined && !isPainted(style);
    if (isLine && isAroundBy(RING_REACH, place, box)) {
      return { line };
    }
    const fill = colourOf(style.backgroundColor);
    const isBox =
      isEmpty &&
      isAroundBy(12, place, box) &&
      isAsPlaced &&
      fill !== undefined &&
      line === undefined &&
      style.backgroundImage === "none" &&
      style.boxShadow === "none" &&
      Number(style.opacity) === 1 &&
      isSeenBeside(
        el,
        side,
        Number(style.zIndex) || 0,
        place.width < box.width
      );
    return isBox
      ? {
          place: {
            ...place,
            corners: cornersOf(style, place.width, place.height),
            fill,
          },
        }
      : { place };
  };

  // What a style lists, one for each image: a comma in brackets or in an address divides nothing.
  const listOf = (css: string) => {
    const list = [""];
    let depth = 0;
    for (const [part] of css.matchAll(
      /url\("[^"\\]*(?:\\.[^"\\]*)*"\)|[(),]|[^(),]/g
    )) {
      if (part === "," && depth === 0) {
        list.push("");
      } else {
        list[list.length - 1] += part;
        depth += Number(part === "(") - Number(part === ")");
      }
    }
    return list;
  };
  // The parts of one of them, `calc(100% - max(10px, 4%))` being one.
  const partsOf = (css: string) =>
    css.match(/([^\s()]|\(([^()]|\([^()]*\))*\))+/g) ?? [];
  // How large each column or row of a grid is, without the names of the lines between them.
  const tracksOf = (tracks: string) =>
    partsOf(tracks.replaceAll(/\[[^\]]*\]/g, ""));
  // A length styles come to, with a share of `whole` in it: `calc(100% - 10px)`.
  const lengthOf = (css: string, whole: number) => {
    if (/m(ax|in)\(|clamp/g.test(css)) {
      return Number.NaN;
    }
    const terms = [...css.matchAll(/([+-]?)\s*([\d.]+)(px|%)/g)];
    return terms.reduce((sum, [, sign, n, unit]) => {
      const size = unit === "%" ? (Number(n) * whole) / 100 : Number(n);
      return sum + (sign === "-" ? -size : size);
    }, 0);
  };

  interface Size {
    readonly height: number;
    readonly width: number;
  }
  /** What styles draw an image as: which of their properties, its address, its place among them. */
  interface StyledImage {
    readonly address: string;
    readonly as: "background" | "content" | "mask";
    readonly at: number;
  }
  const imagesIn = (style: CSSStyleDeclaration): StyledImage[] =>
    (
      [
        ["mask", style.maskImage],
        ["background", style.backgroundImage],
        ["content", style.content],
      ] as const
    ).flatMap(([as, css]) =>
      css.includes("url(")
        ? listOf(css).flatMap((image, at) =>
            addressesIn(image)
              .slice(0, 1)
              .map((address) => ({ address, as, at }))
          )
        : []
    );

  // How large styles draw an image in an `area`, which it may cover, as one that is all in it may
  // where its file was not read: not a number where that is as such a file says.
  const drawnAs = (
    said: string,
    natural: Natural,
    area: Size
  ): Size | "cover" => {
    const {
      height = Number.NaN,
      ratio = Number.NaN,
      width = Number.NaN,
    } = natural;
    const [across = "auto", down = "auto"] = partsOf(said);
    if (said === "cover") {
      return "cover";
    }
    const isOwn = across === "auto" && down === "auto";
    if (isOwn && (natural.width || !ratio)) {
      return { height, width };
    }
    if (isOwn || said === "contain") {
      const wide = Math.min(area.width, area.height * ratio);
      return ratio ? { height: wide / ratio, width: wide } : "cover";
    }
    const [wide, high] = [
      lengthOf(across, area.width),
      lengthOf(down, area.height),
    ];
    return {
      height: down === "auto" ? wide / ratio : high,
      width: across === "auto" ? high * ratio : wide,
    };
  };

  // How far from the start of the room along one side styles put an image, which has `left` of it.
  const startOf = (said: readonly string[], left: number) => {
    const [from = "", off] = said;
    return off !== undefined && ["bottom", "right"].includes(from)
      ? left - lengthOf(off, left)
      : lengthOf(off ?? from, left);
  };

  // Where in an `area` styles draw an image once: `all` over it, in a `place` of its own there, or
  // `part` of it, or many of it. Undefined where its size is its file's, which was not read; what is
  // not a number in a place turns on that file.
  type Laid = "all" | "part" | RecordedPlace | undefined;
  const laidIn = (
    style: CSSStyleDeclaration,
    { address, as, at }: StyledImage,
    area: Size
  ): Laid => {
    const kind = as === "mask" ? "mask" : "background";
    const said = (of: "Position" | "Repeat" | "Size") => {
      const list = listOf(style[`${kind}${of}`]);
      return (list[at % list.length] ?? "").trim();
    };
    const size = drawnAs(said("Size"), naturalAt(address), area);
    if (size === "cover") {
      return "all";
    }
    const { height, width } = size;
    const words = partsOf(said("Position"));
    const half = words.length / 2;
    const x = startOf(words.slice(0, half), area.width - width);
    const y = startOf(words.slice(half), area.height - height);
    if (!Number.isFinite(width + height)) {
      const isNarrow = width < area.width - 1 || height < area.height - 1;
      return isNarrow && said("Repeat") === "no-repeat"
        ? { height, width, x, y }
        : undefined;
    }
    const ends = [x, y, area.width - x - width, area.height - y - height];
    // A place that is not known is taken to be one in the area.
    const isInside = !(Math.min(...ends) <= -0.5);
    if (Math.max(...ends) < 0.5) {
      return isInside ? "all" : "part";
    }
    return isInside && said("Repeat") === "no-repeat"
      ? { height, width, x, y }
      : "part";
  };

  // Whether a picture is `fitted`: styles leave it to its file how high it is for its width.
  const isFitted = (style: CSSStyleDeclaration, { as, at }: StyledImage) => {
    const sizes = listOf(as === "mask" ? style.maskSize : style.backgroundSize);
    const [across, down = "auto"] = partsOf(sizes[at % sizes.length] ?? "");
    return (
      as !== "content" &&
      across !== "cover" &&
      (across === "auto" || down === "auto")
    );
  };

  // The part of a box its background or its mask is laid in, from the corner of the box.
  const areaOf = (
    style: CSSStyleDeclaration,
    as: StyledImage["as"],
    box: Size
  ) => {
    const kind = as === "mask" ? style.maskOrigin : style.backgroundOrigin;
    const [top, right, bottom, left] = SIDES.map((side) => {
      const border = Number.parseFloat(style[`border${side}Width`]) || 0;
      if (kind.startsWith("border")) {
        return 0;
      }
      return kind.startsWith("content") ? spaceAt(style, side) : border;
    }) as [number, number, number, number];
    return {
      height: box.height - top - bottom,
      width: box.width - left - right,
      x: left,
      y: top,
    };
  };

  const isRightToLeft = (style: CSSStyleDeclaration) =>
    style.direction === "rtl";

  // The side of its words that a box before or after them is on, in a flow of lines and blocks.
  const besideInFlow = (
    style: CSSStyleDeclaration,
    own: CSSStyleDeclaration,
    isBefore: boolean
  ): StyledPicture["side"] => {
    if (own.float !== "none") {
      return own.float === "right" ? "right" : "left";
    }
    if (own.display.startsWith("inline")) {
      return isBefore === isRightToLeft(style) ? "right" : "left";
    }
    return isBefore ? "top" : "bottom";
  };

  // Whether what an element holds follows one another in a row or in a column: a grid of several of
  // both does not, nor one that says of what it holds which cells it is in.
  const runOf = (
    style: CSSStyleDeclaration,
    held: readonly CSSStyleDeclaration[]
  ): Flow | undefined => {
    const flow = flowOf(style);
    if (flow !== "grid") {
      return flow;
    }
    const [rows, columns] = [
      style.gridTemplateRows,
      style.gridTemplateColumns,
    ].map((tracks) => tracksOf(tracks).length);
    if (
      held.some(
        (one) => one.gridRowStart !== "auto" || one.gridColumnStart !== "auto"
      )
    ) {
      return;
    }
    if (rows === 1) {
      return "row";
    }
    return columns === 1 ? "column" : undefined;
  };

  // Whether a box before or after what an element holds comes first of it or last: neither where its
  // `order` puts it between two things.
  const endAmong = (
    el: Element,
    own: CSSStyleDeclaration,
    by: "after" | "before",
    held: readonly CSSStyleDeclaration[]
  ): "first" | "last" | undefined => {
    const order = Number(own.order) || 0;
    const orders = held.map((one) => Number(one.order) || 0);
    if (held.length === 0 || ownText(el).trim() !== "") {
      orders.push(0);
    }
    const [least, most] = [Math.min(...orders), Math.max(...orders)];
    if (order < least || (by === "before" && order === least)) {
      return "first";
    }
    return order > most || (by === "after" && order === most)
      ? "last"
      : undefined;
  };

  // The side of what an element shows that a box before or after it stands on, where how it is laid
  // out says so.
  const besideWhich = (
    el: Element,
    own: CSSStyleDeclaration,
    by: "after" | "before"
  ): StyledPicture["side"] => {
    const style = getComputedStyle(el);
    const held = [...el.children]
      .map((child) => getComputedStyle(child))
      .filter((one) => one.display !== "none" && !isTakenOut(one));
    const flow = runOf(style, [own, ...held]);
    if (flow === "block") {
      return besideInFlow(style, own, by === "before");
    }
    const end = endAmong(el, own, by, held);
    if (flow === undefined || end === undefined) {
      return;
    }
    const isBefore = end === "first";
    const isReversed =
      style.display.endsWith("flex") && style.flexDirection.endsWith("reverse");
    if (flow === "row") {
      const isFromRight = isReversed !== isRightToLeft(style);
      return isBefore === isFromRight ? "right" : "left";
    }
    return isBefore === isReversed ? "bottom" : "top";
  };

  // What styles tell of a place: they may name a length that is not known here.
  const toldOf = <Place extends Partial<RecordedPlace>>(place: Place) =>
    Object.fromEntries(
      Object.entries(place)
        .filter(([, length]) => Number.isFinite(length))
        .map(([of, length]) => [of, round(length)])
    ) as { [Of in keyof Place]?: number };

  // How much larger than it is laid out an element is drawn, as one in a card that is scaled up is: 1
  // where it is not, or not by as much each way.
  const growthOf = (el: Element, style: CSSStyleDeclaration) => {
    const laid = outerOf(style);
    const drawn = el.getBoundingClientRect();
    const across = drawn.width / scale / laid.width;
    const down = drawn.height / scale / laid.height;
    return Math.abs(across - down) < 0.01 && Math.abs(across - 1) >= 0.01
      ? across
      : 1;
  };

  // How far along the room it is given styles put a thing: 0 at its start, 1 at its end.
  const shareOf = (said: string, isReversed = false) => {
    const words: readonly string[] = partsOf(said);
    const isSaid = (...any: string[]) => any.some((one) => words.includes(one));
    if (isSaid("center", "space-around", "space-evenly")) {
      return 0.5;
    }
    // What runs the other way starts at the end, but where styles name a side of the box itself.
    const isTurned = isReversed && !isSaid("end", "left", "right", "start");
    // A `flex-end` is computed as `flow-end` by newer browsers.
    const isAtEnd = isSaid("end", "flex-end", "flow-end", "right", "self-end");
    return isAtEnd === isTurned ? 0 : 1;
  };

  // Where the only thing in an element is laid: its share of the room left along each side, that of
  // its cell first in a grid. Undefined where more than that says so, and for `y` where only how high
  // it is laid is not known.
  interface Shares {
    readonly cell?: Size;
    readonly x: readonly number[];
    readonly y: readonly number[] | undefined;
  }
  const sharesInFlex = (
    style: CSSStyleDeclaration,
    own: CSSStyleDeclaration
  ): Shares | undefined => {
    const isOneLine =
      style.flexWrap === "nowrap" ||
      (style.flexWrap === "wrap" &&
        ["normal", "stretch"].includes(style.alignContent));
    if (!isOneLine) {
      return;
    }
    const isReversed = style.flexDirection.endsWith("reverse");
    const along = [shareOf(style.justifyContent, isReversed)];
    const across = [shareOf(acrossOf(own, style))];
    return flowOf(style) === "row"
      ? { x: along, y: across }
      : { x: across, y: along };
  };
  const sharesInGrid = (
    style: CSSStyleDeclaration,
    own: CSSStyleDeclaration
  ): Shares | undefined => {
    const [columns = [], rows = []] = [
      style.gridTemplateColumns,
      style.gridTemplateRows,
    ].map((tracks) => tracksOf(tracks).map(Number.parseFloat));
    const [[width = Number.NaN], [height = Number.NaN]] = [columns, rows];
    const across =
      own.justifySelf === "auto" ? style.justifyItems : own.justifySelf;
    return columns.length === 1 && rows.length === 1
      ? {
          cell: { height, width },
          x: [shareOf(style.justifyContent), shareOf(across)],
          y: [shareOf(style.alignContent), shareOf(acrossOf(own, style))],
        }
      : undefined;
  };
  const sharesInFlow = (
    el: Element,
    style: CSSStyleDeclaration,
    own: CSSStyleDeclaration
  ): Shares | undefined => {
    // A button has what it holds at the middle of its height.
    const isButton = el instanceof HTMLButtonElement;
    const isAligned = style.alignContent !== "normal";
    // A space over the first thing in a box is over the box where nothing of it is between them.
    const isLoose =
      !(isButton || isAligned) &&
      spaceAt(style, "Top") === 0 &&
      Number.parseFloat(own.marginTop) !== 0;
    if (
      !["block", "flow-root", "inline-block"].includes(style.display) ||
      own.display.startsWith("inline") ||
      own.float !== "none"
    ) {
      return;
    }
    const share = isButton && !isAligned ? 0.5 : shareOf(style.alignContent);
    return { x: [0], y: isLoose ? undefined : [share] };
  };
  const sharesIn = (
    el: Element,
    style: CSSStyleDeclaration,
    own: CSSStyleDeclaration
  ) => {
    if (isRightToLeft(style) || style.writingMode !== "horizontal-tb") {
      return;
    }
    if (style.display.endsWith("flex")) {
      return sharesInFlex(style, own);
    }
    return style.display.endsWith("grid")
      ? sharesInGrid(style, own)
      : sharesInFlow(el, style, own);
  };

  // Where from an element's corner a box before or after it is, where that is the only thing in it: a
  // side that is not known is no number.
  const laidAlone = (
    el: Element,
    own: CSSStyleDeclaration,
    by: "after" | "before",
    size: Size
  ) => {
    const style = getComputedStyle(el);
    const other = getComputedStyle(
      el,
      by === "before" ? "::after" : "::before"
    );
    const isWithOther =
      !["none", "normal"].includes(other.content) &&
      other.display !== "none" &&
      !isTakenOut(other);
    // Words of no size take no room in a row that has no space between what it holds.
    const areWordsNothing =
      style.fontSize === "0px" &&
      style.display.endsWith("flex") &&
      style.flexWrap === "nowrap" &&
      flowOf(style) === "row" &&
      !style.justifyContent.includes("space") &&
      !Number.parseFloat(style.columnGap);
    const isAlone =
      (areWordsNothing || ownText(el).trim() === "") &&
      [...el.children].every((child) => {
        const held = getComputedStyle(child);
        return held.display === "none" || isTakenOut(held);
      });
    const shares =
      isWithOther || !isAlone || isTakenOut(own)
        ? undefined
        : sharesIn(el, style, own);
    if (!shares) {
      return;
    }
    const [top, right, bottom, left] = SIDES.map((side) =>
      spaceAt(style, side)
    ) as [number, number, number, number];
    const [marginTop, marginRight, marginBottom, marginLeft] = SIDES.map(
      (side) => Number.parseFloat(own[`margin${side}`]) || 0
    ) as [number, number, number, number];
    const isMoved = own.position === "relative";
    const outer = outerOf(style);
    const along = (
      [first = Number.NaN, second]: readonly number[],
      room: number,
      cell: number,
      long: number
    ) =>
      second === undefined
        ? (room - long) * first
        : (room - cell) * first + (cell - long) * second;
    return {
      x:
        left +
        marginLeft +
        (isMoved ? Number.parseFloat(own.left) || 0 : 0) +
        along(
          shares.x,
          outer.width - left - right,
          shares.cell?.width ?? 0,
          size.width + marginLeft + marginRight
        ),
      y:
        top +
        marginTop +
        (isMoved ? Number.parseFloat(own.top) || 0 : 0) +
        along(
          shares.y ?? [],
          outer.height - top - bottom,
          shares.cell?.height ?? 0,
          size.height + marginTop + marginBottom
        ),
    };
  };

  // Where from the root's corner a `part` of an element is, from the corner of its box as it is laid
  // out, where it is drawn `growth` as large: turned about its middle with it.
  const drawnIn = (
    el: Element,
    { height, width, x, y }: RecordedPlace,
    growth: number
  ): RecordedPlace => {
    const rect = el.getBoundingClientRect();
    const { a, b, c, d } = turnedBy(el);
    const size = Math.sqrt(Math.abs(a * d - b * c)) || 1;
    const isTurned = turnOf(el, undefined) !== undefined;
    const outer = outerOf(getComputedStyle(el));
    if (!(isTurned && Number.isFinite(outer.width + outer.height))) {
      return {
        height: height * growth,
        width: width * growth,
        x: (rect.left - origin.left) / scale + growth * x,
        y: (rect.top - origin.top) / scale + growth * y,
      };
    }
    const by = growth / size;
    const across = x + (width - outer.width) / 2;
    const down = y + (height - outer.height) / 2;
    const wide = by * (Math.abs(a) * width + Math.abs(c) * height);
    const high = by * (Math.abs(b) * width + Math.abs(d) * height);
    const midX = ((rect.left + rect.right) / 2 - origin.left) / scale;
    const midY = ((rect.top + rect.bottom) / 2 - origin.top) / scale;
    return {
      height: high,
      width: wide,
      x: midX + by * (a * across + c * down) - wide / 2,
      y: midY + by * (b * across + d * down) - high / 2,
    };
  };

  // Where a `part` is of a box that styles place by its offsets, and in which element: from the
  // corner of that.
  const placedAt = (
    el: Element,
    own: CSSStyleDeclaration,
    part: Pick<RecordedPlace, "x" | "y">
  ) => {
    const [left = 0, top = 0, marginLeft = 0, marginTop = 0] = [
      own.left,
      own.top,
      own.marginLeft,
      own.marginTop,
    ].map(Number.parseFloat);
    if (own.position !== "absolute" || !Number.isFinite(left + top)) {
      return;
    }
    const around = placedIn(el);
    // An element in a line has a border, though the page gives it none (`clientLeft`).
    const { borderLeftWidth, borderTopWidth } = getComputedStyle(around);
    return {
      around,
      x: Number.parseFloat(borderLeftWidth) + left + (marginLeft || 0) + part.x,
      y: Number.parseFloat(borderTopWidth) + top + (marginTop || 0) + part.y,
    };
  };

  // Where its own styles move and turn a `part` of a box so large to, from its corner.
  const movedTo = (
    own: CSSStyleDeclaration,
    size: Size,
    { height, width, x, y }: RecordedPlace
  ): RecordedPlace => {
    const [across = "", down = ""] =
      own.translate === "none" ? [] : partsOf(own.translate);
    const [midX = 0, midY = 0] = own.transformOrigin
      .split(" ")
      .map(Number.parseFloat);
    const turn = turnIn(own);
    const ends = [x, x + width].flatMap((atX) =>
      [y, y + height].map((atY) =>
        turn.transformPoint(new DOMPoint(atX - midX, atY - midY))
      )
    );
    const [left, top] = [
      Math.min(...ends.map((end) => end.x)),
      Math.min(...ends.map((end) => end.y)),
    ];
    return {
      height: Math.max(...ends.map((end) => end.y)) - top,
      width: Math.max(...ends.map((end) => end.x)) - left,
      x: left + midX + lengthOf(across, size.width),
      y: top + midY + lengthOf(down, size.height),
    };
  };

  // How large a box beside the words is out to its border: nothing tells of one in a line.
  const outerOf = (own: CSSStyleDeclaration): Size => {
    const isOuter = own.boxSizing === "border-box";
    const [top, right, bottom, left] = SIDES.map((side) =>
      isOuter ? 0 : spaceAt(own, side)
    ) as [number, number, number, number];
    return {
      height: Number.parseFloat(own.height) + top + bottom,
      width: Number.parseFloat(own.width) + left + right,
    };
  };

  // The one image the styles of a box beside the words draw, where they write nothing there.
  const imageBeside = (el: Element, by: "after" | "before") => {
    const own = shownBeside(el, `::${by}`);
    if (!own) {
      return;
    }
    const [image] = imagesIn(own);
    const isWords =
      !own.content.startsWith("url(") && writtenBeside(own) !== "";
    return image && !isWords && drawnBeside(el, `::${by}`)
      ? { image, own }
      : undefined;
  };

  // How large the box is that draws an `image` beside the words, and where in it the image is.
  const laidBeside = (own: CSSStyleDeclaration, image: StyledImage) => {
    const size = outerOf(own);
    if (image.as !== "content") {
      const area = areaOf(own, image.as, size);
      const laid = laidIn(own, image, area);
      if (
        typeof laid === "object" &&
        !Number.isFinite(laid.width + laid.height)
      ) {
        return { laid: undefined, size };
      }
      return typeof laid === "object"
        ? { laid: { ...laid, x: laid.x + area.x, y: laid.y + area.y }, size }
        : { laid, size };
    }
    // One that is the content is as large as its file says, and so is its box, unless told.
    const { height = Number.NaN, width = Number.NaN } = naturalAt(
      image.address
    );
    const laid: Laid = Number.isFinite(width + height)
      ? { height, width, x: spaceAt(own, "Left"), y: spaceAt(own, "Top") }
      : undefined;
    return {
      laid,
      size: Number.isFinite(size.width + size.height)
        ? size
        : { height, width },
    };
  };

  // The box in the window of a place in CSS pixels from the root's corner.
  const rectOf = ({ height, width, x, y }: RecordedPlace) =>
    new DOMRect(
      x * scale + origin.left,
      y * scale + origin.top,
      width * scale,
      height * scale
    );

  // Whether a box in a place that styles say is where what is around it cuts it all off.
  const isPlacedOutside = (
    { height, width, x, y }: Partial<RecordedPlace> & Size,
    around: Around
  ) =>
    x !== undefined &&
    y !== undefined &&
    isClipped(rectOf({ height, width, x, y }), around);

  // Whether the styles of a box in the row of the words move it by its own size or more, or by as
  // much as `far`, in an element that hides what stands out of it: as an icon that slides in under
  // the pointer. Nothing tells where in the row it would be.
  const isSlidOut = (
    el: Element,
    own: CSSStyleDeclaration,
    size: Size,
    far = size
  ) => {
    if (isTakenOut(own)) {
      return false;
    }
    const { height, width, x, y } = movedTo(own, size, { ...size, x: 0, y: 0 });
    const [left = 0, top = 0] =
      own.position === "relative"
        ? [own.left, own.top].map((at) => Number.parseFloat(at) || 0)
        : [];
    const across = left + x + (width - size.width) / 2;
    const down = top + y + (height - size.height) / 2;
    return (
      (Math.abs(across) >= far.width || Math.abs(down) >= far.height) &&
      holderOf(el, getComputedStyle(el), el.getBoundingClientRect()) !==
        undefined
    );
  };

  // The `border`, the corners and the opacity of a box beside the words, drawn `growth` as large as
  // it is laid out, and seen only as far as `inset` from its edge.
  const edgesBeside = (
    own: CSSStyleDeclaration,
    border: string | undefined,
    size: Size,
    growth = 1,
    inset = 0
  ) => {
    const corners = cornersOf(own, size.width, size.height).map((corner) =>
      corner === 999 ? corner : round(Math.max(0, corner - inset) * growth)
    );
    const radius = Math.max(0, ...corners);
    const opacity = Number(own.opacity);
    return {
      ...(border === undefined ? {} : { border }),
      ...(corners.some((c) => c !== radius) ? { corners } : {}),
      ...(opacity < 1 ? { opacity } : {}),
      radius,
    };
  };

  // What a box beside the words shows but the picture in it: undefined where that is cut out of
  // nothing.
  const looksBeside = (
    own: CSSStyleDeclaration,
    { as }: StyledImage,
    size: Size
  ) => {
    const fill = own.backgroundImage.includes("gradient")
      ? "gradient"
      : colourOf(own.backgroundColor);
    const isCutOut = as === "mask" && !own.backgroundImage.includes("url(");
    return isCutOut && fill === undefined
      ? undefined
      : {
          ...edgesBeside(own, borderOf(own), size),
          ...(isCutOut ? { cutOut: true as const } : {}),
          ...(fill === undefined ? {} : { fill }),
        };
  };

  // Where the `part` of a box beside the words that shows its picture is, or how large alone where
  // neither its styles nor the layout of the element say where. Undefined for one whose size nothing
  // tells.
  const placeBeside = (
    el: Element,
    own: CSSStyleDeclaration,
    by: "after" | "before",
    size: Size,
    part: RecordedPlace
  ): (Partial<RecordedPlace> & Size) | undefined => {
    if (!Number.isFinite(size.width + size.height)) {
      return;
    }
    const moved = movedTo(own, size, part);
    const growth = growthOf(el, getComputedStyle(el));
    const alone = laidAlone(el, own, by, size);
    const inIt = alone && {
      around: el,
      x: alone.x + moved.x,
      y: alone.y + moved.y,
    };
    const {
      around = el,
      x = Number.NaN,
      y = Number.NaN,
    } = placedAt(el, own, moved) ?? inIt ?? {};
    const { height, width } = moved;
    const drawn = drawnIn(around, { height, width, x, y }, growth);
    return {
      height: round(drawn.height),
      width: round(drawn.width),
      ...toldOf({ x: drawn.x, y: drawn.y }),
    };
  };

  // What the picture in a box beside the words is drawn from, whether it is `fitted`, and
  // whether its size is not told: a box that is seen itself, `isBoxed`, is as large as it is,
  // whatever is in it.
  const drawnFrom = (
    el: Element,
    own: CSSStyleDeclaration,
    image: StyledImage,
    laid: Laid,
    isBoxed: boolean
  ): Pick<StyledPicture, "fitted" | "glyph" | "unsized"> => {
    const from = laid === "part" ? styledFrom(own) : pictureAt(image.address);
    const isLaidFitted =
      typeof laid === "object" && !isBoxed && isFitted(own, image);
    const isUnsized =
      isReshaped(own) || laid === "part" || (isBoxed && laid !== "all");
    const glyph = turnedAs(from, el, own);
    return {
      ...(isLaidFitted ? { fitted: true as const } : {}),
      ...(glyph ? { glyph } : {}),
      ...(isUnsized ? { unsized: true as const } : {}),
    };
  };

  // The picture styles draw before or after what an element shows, and nothing else there: not one
  // that is where what the element is in, or the element itself, hides it, as `clips` say.
  const pictureBeside = (
    el: Element,
    by: "after" | "before",
    clips: Clips
  ): StyledPicture | undefined => {
    const found = imageBeside(el, by);
    if (!found) {
      return;
    }
    const { image, own } = found;
    const { laid, size } = laidBeside(own, image);
    const looks = looksBeside(own, image, size);
    if (!looks) {
      return;
    }
    const isBoxed =
      looks.border !== undefined || (!looks.cutOut && looks.fill !== undefined);
    const place = placeBeside(
      el,
      own,
      by,
      size,
      typeof laid === "object" && !isBoxed ? laid : { ...size, x: 0, y: 0 }
    );
    const isSeen = place
      ? place.height * place.width > 0 &&
        !isPlacedOutside(place, clipOf(own, clips)) &&
        !isSlidOut(el, own, size)
      : image.as === "content";
    if (!isSeen) {
      return;
    }
    const side = isTakenOut(own) ? undefined : besideWhich(el, own, by);
    return {
      ...looks,
      ...drawnFrom(el, own, image, laid, isBoxed),
      ...(laid === undefined ? {} : place),
      by,
      ...(side ? { side } : {}),
    };
  };

  // The pictures that are the background of an element, each in a place of its own there. In one that
  // shows nothing else, `isAlone`, that is also all of it.
  const picturesBehind = (
    el: Element,
    style: CSSStyleDeclaration,
    isAlone: boolean
  ): StyledPicture[] => {
    // What the browser draws of a checkbox is over its background.
    const isDrawn = !isToggle(el) || style.appearance === "none";
    if (
      !(isDrawn && style.backgroundImage.includes("url(")) ||
      el === document.body
    ) {
      return [];
    }
    const { height, width } = el.getBoundingClientRect();
    const growth = growthOf(el, style);
    const outer = outerOf(style);
    const isTurned =
      turnOf(el, undefined) !== undefined &&
      Number.isFinite(outer.width + outer.height);
    const area = areaOf(
      style,
      "background",
      isTurned
        ? outer
        : { height: height / scale / growth, width: width / scale / growth }
    );
    return imagesIn(style).flatMap((image) => {
      if (image.as !== "background") {
        return [];
      }
      const found = laidIn(style, image, area);
      const laid = isAlone && found === "all" ? { ...area, x: 0, y: 0 } : found;
      if (typeof laid !== "object") {
        return [];
      }
      const glyph = turnedAs(pictureAt(image.address), el);
      return {
        by: "background" as const,
        ...(isFitted(style, image) ? { fitted: true as const } : {}),
        ...(glyph ? { glyph } : {}),
        radius: 0,
        ...toldOf(
          drawnIn(
            el,
            { ...laid, x: area.x + laid.x, y: area.y + laid.y },
            growth
          )
        ),
      };
    });
  };

  // The pictures and the shapes the styles of an element draw: beside what it shows, or alone in its
  // box. A photo all over what it shows is what that is on.
  const styledIn = (
    el: Element,
    style: CSSStyleDeclaration,
    clips: Clips,
    isUnseen: boolean
  ): StyledPicture[] => {
    const isBox = isToggle(el) || !isField(el);
    const isAlone = isBox && showsNothingInside(el, isUnseen);
    const isShapeAlone = isAlone && !showsImage(el, style);
    return [
      ...(["before", "after"] as const).flatMap(
        (by) =>
          pictureBeside(el, by, clips) ??
          (isBox
            ? shapeBeside(el, style, by, clips, isShapeAlone)
            : undefined) ??
          []
      ),
      ...picturesBehind(el, style, isAlone),
    ];
  };

  // A line as wide all along the edge of an element, on one side of it, that is not its border.
  interface EdgeRing {
    readonly colour: string;
    readonly side: "inside" | "outside";
    readonly width: number;
  }
  // The ring an outline draws along the edge, undefined where it is away from it or the browser's own.
  const outlineRing = (style: CSSStyleDeclaration): EdgeRing | undefined => {
    const width = Number.parseFloat(style.outlineWidth) || 0;
    const colour = colourOf(style.outlineColor);
    const far = (Number.parseFloat(style.outlineOffset) || 0) + width;
    const isOutside = Math.abs(far - width) <= 0.25;
    return ["auto", "none"].includes(style.outlineStyle) ||
      width <= 0 ||
      colour === undefined ||
      !(isOutside || Math.abs(far) <= 0.25)
      ? undefined
      : { colour, side: isOutside ? "outside" : "inside", width };
  };

  /** A shadow as styles write it, in CSS pixels. */
  interface Shadow {
    readonly blur: number;
    readonly colour: string;
    readonly isInset: boolean;
    readonly spread: number;
    readonly x: number;
    readonly y: number;
  }
  // The shadow a style lists, computed as `rgb(0, 0, 0) 0px 1px 0px 0px inset`: none that has no
  // colour.
  const shadowIn = (css: string): readonly Shadow[] => {
    const sizes = css.match(/-?[\d.]+px/g)?.map(Number.parseFloat) ?? [];
    const [x = 0, y = 0, blur = 0, spread = 0] = sizes;
    const colour = colourOf(css.replace(/(-?[\d.]+px|inset)/g, "").trim());
    return sizes.length === 0 || colour === undefined
      ? []
      : [{ blur, colour, isInset: css.includes("inset"), spread, x, y }];
  };
  // The shadows of an element's box, the uppermost first, and those its filter draws.
  const shadowsIn = (style: CSSStyleDeclaration) =>
    style.boxShadow.split(/,(?![^(]*\))/g).flatMap(shadowIn);
  const droppedIn = ({ filter }: CSSStyleDeclaration) =>
    [...filter.matchAll(/drop-shadow\(((?:[^()]|\([^()]*\))*)\)/g)].flatMap(
      ([, shadow = ""]) => shadowIn(shadow)
    );

  // The lines an element's shadows and outline draw at its edge, those of them that are rings along
  // it, the uppermost first, and whether a shadow fills it. Those inside it may be `hidden`.
  const shadowsOf = (
    style: CSSStyleDeclaration,
    box: RecordedPlace,
    hidden: Hidden = {}
  ) => {
    const shadows = shadowsIn(style).filter(
      ({ isInset }) => !(isInset && hidden.lines)
    );
    const fills = shadows.filter(
      ({ blur, isInset, spread }) =>
        isInset && 2 * (spread + blur) >= Math.min(box.width, box.height)
    );
    const drawn = shadows.filter(
      (shadow) =>
        !fills.includes(shadow) &&
        shadow.blur === 0 &&
        (shadow.x !== 0 || shadow.y !== 0 || shadow.spread !== 0)
    );
    const outline = outlineRing(style);
    const hasOutline =
      style.outlineStyle !== "none" &&
      Number.parseFloat(style.outlineWidth) > 0;
    return {
      isFilled: fills.length > 0,
      lines: [
        ...drawn.map(({ colour }) => colour),
        ...(hasOutline ? [colourOf(style.outlineColor)] : []),
      ],
      rings: [
        ...(outline ? [outline] : []),
        ...drawn
          .filter(({ spread, x, y }) => x === 0 && y === 0 && spread > 0)
          .map(
            ({ colour, isInset, spread }): EdgeRing => ({
              colour,
              side: isInset ? "inside" : "outside",
              width: spread,
            })
          ),
      ],
    };
  };

  const focusedIn = (el: Element) =>
    el.matches(":focus-within") ? el.ownerDocument.activeElement : null;
  // Whether the page's focus is in an element, or in the field it is the frame of.
  const isFocused = (el: Element) => {
    const focused = focusedIn(el);
    const [frame, field] = [el, focused].map(
      (of) => (of?.getBoundingClientRect().height ?? 0) / scale
    );
    return focused !== null && (frame ?? 0) - (field ?? 0) <= 32;
  };

  // Of several rings, the thinnest that no other covers: one around it is a field's focus.
  const thinnestOf = (rings: readonly EdgeRing[]): EdgeRing | undefined =>
    rings
      .filter(
        ({ side, width }, k) =>
          !rings.slice(0, k).some((o) => o.side === side && o.width >= width)
      )
      .sort((a, b) => a.width - b.width)[0];
  // The lines that shadows and an outline draw around an element without touching it, the nearest
  // first: of each, what no other covers, and one of two that touch in one colour.
  const linesAround = (style: CSSStyleDeclaration) => {
    const width = Number.parseFloat(style.outlineWidth) || 0;
    const from = Number.parseFloat(style.outlineOffset) || 0;
    const colour = colourOf(style.outlineColor);
    const isOutlined =
      !["auto", "none"].includes(style.outlineStyle) &&
      width > 0 &&
      from > -0.25 &&
      colour !== undefined;
    if (!isOutlined && style.boxShadow === "none") {
      return [];
    }
    const outline = isOutlined ? { colour, from, to: from + width } : undefined;
    let reach = 0;
    const shadows = shadowsIn(style).flatMap((shadow) => {
      const { blur, isInset, spread, x, y } = shadow;
      if (isInset || blur !== 0 || x !== 0 || y !== 0 || spread <= reach) {
        return [];
      }
      const line = { colour: shadow.colour, from: reach, to: spread };
      reach = spread;
      return outline
        ? [
            { ...line, to: Math.min(spread, outline.from) },
            { ...line, from: Math.max(line.from, outline.to) },
          ]
        : [line];
    });
    const lines: { colour: string; from: number; to: number }[] = [];
    for (const line of [...shadows, ...(outline ? [outline] : [])].sort(
      (a, b) => a.from - b.from
    )) {
      const last = lines.at(-1);
      if (last?.colour === line.colour && line.from - last.to <= 0.25) {
        last.to = Math.max(last.to, line.to);
      } else if (line.to - line.from > 0.25) {
        lines.push({ ...line });
      }
    }
    return lines.filter((line) => line.from > 0.25);
  };
  const ringAs = ({ colour, side, width }: EdgeRing) => ({
    line: `${round(width)} ${colour}`,
    side,
  });

  // The ring that looks like the border of an element that has none. Not one that `around` clips off
  // where the element itself is seen, nor one that says where the page's focus is.
  const ringOf = (
    el: Element,
    style: CSSStyleDeclaration,
    rings: readonly EdgeRing[],
    rect: DOMRect,
    around: Around
  ): RecordedElement["ring"] => {
    const ring = thinnestOf(rings);
    if (!ring || borderOf(style) !== undefined || isFocused(el)) {
      return;
    }
    const { bottom, left, right, top } = rect;
    const out = ring.side === "outside" ? ring.width * scale : 0;
    const isCutOff = [around, ...(around.page ? [around.page] : [])].some(
      (shown) =>
        (left >= shown.left - 0.5 && left - out < shown.left - 0.5) ||
        (top >= shown.top - 0.5 && top - out < shown.top - 0.5) ||
        (right <= shown.right + 0.5 && right + out > shown.right + 0.5) ||
        (bottom <= shown.bottom + 0.5 && bottom + out > shown.bottom + 0.5)
    );
    return isCutOff ? undefined : ringAs(ring);
  };

  // Whether an element shows the page's focus for a control that does not: one in it that is not
  // seen, or the one it is the label of or comes right after, as what is drawn for a toggle does.
  const isFocusedFor = (el: Element) => {
    const focused = document.activeElement;
    if (!focused || isPage(focused)) {
      return false;
    }
    const isUnseen =
      focused.getBoundingClientRect().height / scale <= 1 ||
      getComputedStyle(focused).opacity === "0";
    const shownBy = isToggle(focused)
      ? [
          ...((focused as HTMLInputElement).labels ?? []),
          focused.nextElementSibling,
        ]
      : [];
    return (
      (isUnseen && el.contains(focused)) ||
      shownBy.some((by) => by?.contains(el))
    );
  };

  // The fields a person writes in that are laid over other boxes, themselves not seen, as the one
  // over the places for the digits of a code.
  const unseenFields = (() => {
    let places: readonly DOMRect[] | undefined;
    return () => {
      places ??= [...root.querySelectorAll("input, textarea")]
        .filter((el) => isWritten(el) && getComputedStyle(el).opacity === "0")
        .map((el) => el.getBoundingClientRect());
      return places;
    };
  })();
  const isUnderField = (rect: DOMRect) =>
    unseenFields().some(
      (field) =>
        field.left <= rect.left + 2 * scale &&
        field.right >= rect.right - 2 * scale &&
        Math.abs(field.top - rect.top) <= 2 * scale &&
        Math.abs(field.bottom - rect.bottom) <= 2 * scale
    );

  // What opens something, as the field a colour is picked with: a ring says it is open.
  const OPENER =
    '[aria-haspopup]:not([aria-haspopup="false"]), [aria-expanded]';
  // What is no field by its tag, and is written in.
  const EDITED = '[contenteditable]:not([contenteditable="false"])';
  const fillOf = (el: Element) => {
    const style = getComputedStyle(el);
    return colourOf(style.backgroundColor) ?? fillBeside(el, style)?.fill;
  };
  // The boxes that look like the field for `el`, which is one: its own, where it draws something, and
  // where that has no border the nearest with a line all around, whatever else it holds. That of an opener holds nothing by it.
  const fieldBoxOf = (el: Element): readonly Element[] => {
    const style = getComputedStyle(el);
    if (bordersOf(style).border !== undefined) {
      return [el];
    }
    const isLined = (its: CSSStyleDeclaration) =>
      bordersOf(its).lines.every((line) => line !== "") ||
      linesAround(its).length > 0;
    let frame = el.parentElement;
    while (frame && !isLined(getComputedStyle(frame))) {
      frame = frame.parentElement;
    }
    const isMarked =
      linesAround(style).length > 0 || (fillOf(el) && !el.matches(OPENER));
    const own = isMarked ? [el] : [];
    if (!frame) {
      return own;
    }
    let behind: Element | null = frame;
    while (behind && fillOf(behind) === undefined) {
      behind = behind.parentElement;
    }
    const isFilled = ![undefined, behind ? fillOf(behind) : "#ffffff"].includes(
      fillOf(el)
    );
    const isAlone = frame.textContent?.trim() === el.textContent?.trim();
    return isFilled || (el.matches(OPENER) && !isAlone) ? own : [...own, frame];
  };
  // What looks like a field and is none by its own tag.
  const fieldLike = (() => {
    let all: ReadonlySet<Element> | undefined;
    return () => {
      all ??= new Set(
        [...root.querySelectorAll(`input, textarea, ${EDITED}, ${OPENER}`)]
          .filter(
            (el) =>
              (!(el instanceof HTMLInputElement) || isWritten(el)) &&
              getComputedStyle(el).opacity !== "0"
          )
          .flatMap(fieldBoxOf)
      );
      return all;
    };
  })();

  // How much of what is around the box `rect` is in `painted`, on the side that has most, and whether
  // the box is outside it.
  const roomAround = (rect: DOMRect, painted: Shown) => ({
    isAway:
      rect.left >= painted.right ||
      rect.right <= painted.left ||
      rect.top >= painted.bottom ||
      rect.bottom <= painted.top,
    room: Math.max(
      rect.top - painted.top,
      painted.right - rect.right,
      painted.bottom - rect.bottom,
      rect.left - painted.left
    ),
  });

  const haloAs = (
    ring: EdgeRing | undefined,
    lines: ReturnType<typeof linesAround>,
    unsure: boolean
  ): Halo => {
    const around = lines.map(({ colour, from, to }) => ({
      line: `${round(to - from)} ${colour}`,
      off: round(from),
    }));
    return {
      ...(ring && ringAs(ring)),
      ...(around.length > 0 && { around }),
      ...(unsure && { unsure }),
    };
  };

  // Whether what is around an element is not the choice of it: cut to a shape, or the page's focus.
  const saysNoChoice = (el: Element) =>
    shaped.has(el) || isFocused(el) || isFocusedFor(el);

  // The ring beside an element's border, and the lines around it that do not touch it. None where
  // what is around the element cuts them off on every side.
  const haloOf = (
    el: Element,
    style: CSSStyleDeclaration,
    rings: readonly EdgeRing[],
    rect: DOMRect,
    around: Around
  ): Halo | undefined => {
    const isBordered = borderOf(style) !== undefined;
    const lines = linesAround(style);
    const isDrawn = isBordered || lines.length > 0 || fillOf(el) !== undefined;
    if (!isDrawn || isPage(el)) {
      return;
    }
    const isForField = isUnderField(rect) || fieldLike().has(el);
    const beside = isBordered ? thinnestOf(rings) : undefined;
    const { isAway, room } = roomAround(rect, around.area ?? around);
    const isUncut = (from: number) => isAway || room >= (from + 0.5) * scale;
    const ring = beside?.side === "inside" || isUncut(0) ? beside : undefined;
    const uncut = lines.filter(({ from }) => isUncut(from));
    if (ring || uncut.length > 0) {
      const unsure = isAway || isForField || saysNoChoice(el);
      return haloAs(ring, uncut, unsure);
    }
    return isForField && !beside && lines.length === 0
      ? { unsure: true }
      : undefined;
  };

  // Whether an element's fill stops short of its box, whose size is then not what is seen of it.
  const isFilledShort = (style: CSSStyleDeclaration) => {
    const clip = style.backgroundClip;
    if (
      !["content-box", "padding-box"].includes(clip) ||
      colourOf(style.backgroundColor) === undefined
    ) {
      return false;
    }
    return SIDES.some((side) => {
      const isClear = colourOf(style[`border${side}Color`]) === undefined;
      const edge = isClear
        ? Number.parseFloat(style[`border${side}Width`]) || 0
        : 0;
      const padding =
        clip === "content-box"
          ? Number.parseFloat(style[`padding${side}`]) || 0
          : 0;
      return edge + padding > 1.5;
    });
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

  // What draws nothing before or after what it shows, whatever its styles say.
  const DRAWS_NONE = [...CONTENT, "meter", "progress", "svg"];

  // The width of its border on each side, from the top one around.
  const borderWidthsOf = (style: CSSStyleDeclaration) =>
    SIDES.map(
      (side) => Number.parseFloat(style[`border${side}Width`]) || 0
    ) as [number, number, number, number];

  // The part of a box beside the words that its fill is seen in: all of it, or that inside its
  // border, or inside its padding too, where the fill stops short of a clear border.
  const filledIn = (own: CSSStyleDeclaration, size: Size): RecordedPlace => {
    if (!isFilledShort(own)) {
      return { ...size, x: 0, y: 0 };
    }
    const [top, right, bottom, left] =
      own.backgroundClip === "content-box"
        ? (SIDES.map((side) => spaceAt(own, side)) as [
            number,
            number,
            number,
            number,
          ])
        : borderWidthsOf(own);
    return {
      height: size.height - top - bottom,
      width: size.width - left - right,
      x: left,
      y: top,
    };
  };

  // The colour of a box beside the words: its fill, or an inset shadow's that is all over that.
  const colourBeside = (own: CSSStyleDeclaration, { height, width }: Size) =>
    shadowsIn(own).find(
      ({ blur, isInset, spread, x, y }) =>
        isInset &&
        blur === 0 &&
        (Math.abs(x) + spread >= width ||
          Math.abs(y) + spread >= height ||
          2 * spread >= Math.min(width, height))
    )?.colour ?? colourOf(own.backgroundColor);

  // The styles of the box before or after what an element shows where that is a shape: empty, with a
  // border alike on each side or none, neither an image, a gradient nor cut to another shape, and not
  // behind the element. An element that draws no such box, or whose shadow tree does, has none.
  const shapeStyleOf = (el: Element, by: "after" | "before") => {
    if (DRAWS_NONE.includes(el.tagName.toLowerCase()) || el.shadowRoot) {
      return;
    }
    const own = shownBeside(el, `::${by}`);
    return own &&
      writtenBeside(own) === "" &&
      [own.backgroundImage, own.clipPath, own.maskImage].every(
        (value) => value === "none"
      ) &&
      new Set(bordersOf(own).lines).size === 1 &&
      (Number(own.zIndex) >= 0 || own.zIndex === "auto" || isolates(el))
      ? own
      : undefined;
  };

  // The part of a `place` in an element that the element shows: undefined for one that is of no size,
  // or is all over the element inside its border.
  const shownIn = (
    el: Element,
    style: CSSStyleDeclaration,
    own: CSSStyleDeclaration,
    place: Partial<RecordedPlace> & Size
  ): (Partial<RecordedPlace> & Size) | undefined => {
    const { x, y } = place;
    const rect = el.getBoundingClientRect();
    const isCut = !isTakenOut(own) || placedIn(el) === el;
    const holder = isCut ? holderOf(el, style, rect) : undefined;
    let shown = place;
    if (holder && x !== undefined && y !== undefined) {
      const { bottom, left, right, top } = cutBy(
        rectOf({ ...place, x, y }),
        holder
      );
      shown = placeOf(new DOMRect(left, top, right - left, bottom - top));
    }
    const [top, right, bottom, left] = borderWidthsOf(style);
    const isAllOver =
      shown.width > rect.width / scale - left - right - 1 &&
      shown.height > rect.height / scale - top - bottom - 1;
    return isAllOver || Math.min(shown.width, shown.height) < 0.5
      ? undefined
      : shown;
  };

  // The edges of a shape beside the words that has a `fill`: its corners, its border, as thick as it
  // is seen, what shadows and an outline draw around it, and its opacity.
  const linesBeside = (
    el: Element,
    own: CSSStyleDeclaration,
    size: Size,
    place: Partial<RecordedPlace> & Size,
    around: Around,
    fill: string | undefined
  ): Pick<
    StyledPicture,
    "border" | "corners" | "edged" | "opacity" | "radius" | "ring"
  > => {
    const { a, b, c, d } = turnIn(own);
    const growth = Math.max(Math.hypot(a, b), Math.hypot(c, d));
    const [line = "", colour] = borderOf(own)?.split(" ") ?? [];
    const border =
      colour && `${round(Number.parseFloat(line) * growth)} ${colour}`;
    const { lines, rings } = shadowsOf(own, { ...size, x: 0, y: 0 });
    // A shadow that fills it draws no line.
    const edged = lines.flatMap((of) => (of === fill ? [] : (of ?? [])));
    const { height, width, x, y } = place;
    const rect =
      x === undefined || y === undefined
        ? el.getBoundingClientRect()
        : rectOf({ height, width, x, y });
    const ring = ringOf(el, own, rings, rect, around);
    // What it is in may be drawn larger too: it is fully round, or not, at the size it has there.
    const larger = growthOf(el, getComputedStyle(el));
    const drawn = { height: size.height * larger, width: size.width * larger };
    return {
      ...edgesBeside(
        own,
        border || undefined,
        drawn,
        growth,
        filledIn(own, size).x
      ),
      ...(edged.length > 0 ? { edged } : {}),
      ...(ring ? { ring } : {}),
    };
  };

  // Where in an element a shape its styles draw is, or only how large: undefined where that leaves
  // no room in the element, or is out of it. Of one that is alone, `isAlone`, what the element cuts is
  // no part, as of a bar's fill; any other is as large as it is laid out, as an element of its own is.
  const shapePlaceOf = (
    el: Element,
    style: CSSStyleDeclaration,
    own: CSSStyleDeclaration,
    by: "after" | "before",
    size: Size,
    around: Around,
    isAlone: boolean
  ): (Partial<RecordedPlace> & Size) | undefined => {
    const laid = placeBeside(el, own, by, size, filledIn(own, size));
    const shown = laid && shownIn(el, style, own, laid);
    const place = shown && (isAlone ? shown : laid);
    // Where in the element it is laid may not be known: one moved by as much as that is large is out
    // of it wherever it was, and one moved by less may be a thumb at the other end.
    const isKnown = place?.x !== undefined && place.y !== undefined;
    const isOut = !isKnown && isSlidOut(el, own, size, outerOf(style));
    return !place || isOut || isPlacedOutside(place, around)
      ? undefined
      : place;
  };

  // Whether something cuts a `place` that is known both across and down.
  const isCutAt = (
    { x, y, ...size }: Partial<RecordedPlace> & Size,
    around: Around
  ) =>
    x !== undefined &&
    y !== undefined &&
    isCut(rectOf({ ...size, x, y }), around);

  // The shape styles draw before or after what an element shows, or alone in it: a fill or a border
  // alone, which leaves room in the box it is in.
  const shapeBeside = (
    el: Element,
    style: CSSStyleDeclaration,
    by: "after" | "before",
    clips: Clips,
    isAlone: boolean
  ): StyledPicture | undefined => {
    const own = shapeStyleOf(el, by);
    if (!own) {
      return;
    }
    const size = outerOf(own);
    const around = clipOf(own, clips);
    const place = shapePlaceOf(el, style, own, by, size, around, isAlone);
    if (!place) {
      return;
    }
    const fill = colourBeside(own, size);
    const lines = linesBeside(el, own, size, place, around, fill);
    if (fill === undefined && !lines.border) {
      return;
    }
    const { height, width } = place;
    const isMoving = animatedBeside(by).has(el);
    // Of one that stands askew only the box around it is known, and one beside what its element shows
    // is not told of at another size where it is cut at a corner.
    const isUnsized =
      isMoving || (!isAlone && isCutAt(place, around)) || isAskew(own);
    const side = isTakenOut(own) ? undefined : besideWhich(el, own, by);
    return {
      ...lines,
      ...(isMoving ? { height, width } : place),
      by,
      ...(fill === undefined ? {} : { fill }),
      shape: true,
      ...(side ? { side } : {}),
      ...(isUnsized ? { unsized: true as const } : {}),
    };
  };

  // Whether a shadow or an outline of its own draws a line around an element.
  const hasLineAround = (style: CSSStyleDeclaration) =>
    (style.boxShadow !== "none" || style.outlineStyle !== "none") &&
    (linesAround(style).length > 0 ||
      shadowsOf(style, { ...outerOf(style), x: 0, y: 0 }).rings.length > 0);

  // The border on each side of an element that styles draw before or after what it shows, at the
  // element's edge: it is seen as the element's own.
  interface EdgeBeside {
    readonly border: string;
    readonly by: readonly ("after" | "before")[];
    // The corners seen of an element that has its `own`, and its `fill` in them.
    readonly cornersWith: (
      own: readonly number[],
      fill: string | undefined
    ) => readonly number[];
    // Whether the element is no thicker than a line, and that border all its styles draw there.
    readonly isRule: boolean;
    readonly lines: readonly string[];
  }
  // How far from an element's edge that of the box that draws it may be.
  const AT_EDGE = 1.5;
  // Up to how thick a box is a line, as a divider is.
  const RULE = 4;
  // Whether a box that styles draw never comes to rest, as a line that goes out from a picture over
  // and over does.
  const isEndless = (style: CSSStyleDeclaration) =>
    style.animationName !== "none" &&
    style.animationIterationCount.includes("infinite");
  // The border that the box `style` is of shows, and how far out of the box it is: a line that a
  // shadow or an outline draws along its edge is one where it has no other.
  const lineOfBox = (style: CSSStyleDeclaration) => {
    const its = bordersOf(style, Number(style.opacity));
    if (
      its.border !== undefined ||
      (style.boxShadow === "none" && style.outlineStyle === "none")
    ) {
      return its.border === undefined ? undefined : { ...its, out: 0 };
    }
    const { rings } = shadowsOf(style, { ...outerOf(style), x: 0, y: 0 });
    const ring = thinnestOf(rings);
    if (!ring || Number(style.opacity) !== 1 || linesAround(style).length > 0) {
      return;
    }
    const { line } = ringAs(ring);
    return {
      border: line,
      lines: SIDES.map(() => line),
      out: ring.side === "outside" ? ring.width : 0,
    };
  };
  // Whether a box that styles draw behind what an element shows is not seen there.
  const isLostBehind = (
    el: Element,
    style: CSSStyleDeclaration,
    by: "after" | "before",
    own: CSSStyleDeclaration
  ) =>
    Number(own.zIndex) < 0 &&
    !isolates(el) &&
    (isPainted(style) || !isSeenBeside(el, `::${by}`, -1, false));
  // How large the box of an element is out to its border, where one in a line is on one line too.
  const boxSizeOf = (el: Element, style: CSSStyleDeclaration): Size => {
    if (style.display !== "inline" || el.getClientRects().length !== 1) {
      return outerOf(style);
    }
    const { height, width } = el.getBoundingClientRect();
    return { height: height / scale, width: width / scale };
  };
  // How far out of the element's edge what is `out` of the box `own`, by its `size`, is on each side:
  // undefined where it is not at that edge on every side. A border the element shows is the edge of
  // what is inside it.
  const outOfEdge = (
    el: Element,
    style: CSSStyleDeclaration,
    by: "after" | "before",
    own: CSSStyleDeclaration,
    size: { readonly height: number; readonly width: number },
    out: number
  ) => {
    const box = boxSizeOf(el, style);
    const { a, b, c, d } = turnIn(own);
    const isScaled = [Math.hypot(a, b), Math.hypot(c, d)].some(
      (times) => Math.abs(times - 1) > 0.01
    );
    const [top = 0, right = 0, bottom = 0, left = 0] = bordersOf(
      style
    ).lines.map((line) => Number.parseFloat(line) || 0);
    const isAsLarge = [
      [size.width - box.width, left + right] as const,
      [size.height - box.height, top + bottom] as const,
    ].every(
      ([more, lines]) =>
        more + 2 * out <= 2 * AT_EDGE && -more - 2 * out <= 2 * AT_EDGE + lines
    );
    if (isScaled || !isAsLarge) {
      return;
    }
    const middle = {
      height: 0,
      width: 0,
      x: size.width / 2,
      y: size.height / 2,
    };
    const moved = movedTo(own, size, middle);
    const part = { x: moved.x - middle.x, y: moved.y - middle.y };
    const laid = laidAlone(el, own, by, size);
    const at =
      placedAt(el, own, part) ??
      (laid && { around: el, x: laid.x + part.x, y: laid.y + part.y });
    if (at?.around !== el) {
      return;
    }
    const over = [
      -at.y,
      at.x + size.width - box.width,
      at.y + size.height - box.height,
      -at.x,
    ].map((far) => far + out);
    // The fill of an element seen around a box with one of its own sets that box in from the edge.
    const inwards = isPainted(style) && isPainted(own) ? 0.5 : AT_EDGE;
    return over.every(
      (far, side) =>
        far <= AT_EDGE &&
        -far <= inwards + ([top, right, bottom, left][side] ?? 0)
    )
      ? over
      : undefined;
  };
  // Whether nothing is seen through an element, where it is: a picture, or a box of one full colour.
  const hidesAll = (el: Element, style: CSSStyleDeclaration) =>
    el instanceof HTMLVideoElement ||
    el instanceof HTMLImageElement ||
    style.backgroundImage.includes("url(") ||
    colourOf(style.backgroundColor)?.length === 7;
  // Whether something the element holds lies over all of the box that styles draw `by` it, which is
  // `over` the element's edge by so much on each side: nothing of that box is seen.
  const isLostUnder = (
    el: Element,
    by: "after" | "before",
    own: CSSStyleDeclaration,
    over: readonly number[]
  ) => {
    const zIndex = Number(own.zIndex) || 0;
    const isPlaced = own.position !== "static" || holdsPlaced(own);
    const rect = el.getBoundingClientRect();
    const [top = 0, right = 0, bottom = 0, left = 0] = over;
    const isOver = (held: Element, style: CSSStyleDeclaration) => {
      if (style.position === "static" && !isolates(held, style)) {
        return zIndex < 0;
      }
      const level = Number(style.zIndex) || 0;
      return (
        level > zIndex || (level === zIndex && (by === "before" || !isPlaced))
      );
    };
    const covers = (held: Element, isAbove: boolean): boolean => {
      const style = getComputedStyle(held);
      const at = held.getBoundingClientRect();
      const isAround =
        at.left <= rect.left - left + 0.25 &&
        at.top <= rect.top - top + 0.25 &&
        at.right >= rect.right + right - 0.25 &&
        at.bottom >= rect.bottom + bottom - 0.25;
      if (
        Number(style.opacity) < 1 ||
        !(isAround || ["contents", "inline"].includes(style.display))
      ) {
        return false;
      }
      const isNowAbove = isAbove || isOver(held, style);
      return (
        (isAround &&
          isNowAbove &&
          style.visibility === "visible" &&
          hidesAll(held, style)) ||
        [...held.children].some((child) => covers(child, isNowAbove))
      );
    };
    return [...el.children].some((child) => covers(child, false));
  };
  // The names of the keyframes that only turn what moves by them.
  let turning: Set<string> | undefined;
  const framesIn = (rules: CSSRuleList): CSSKeyframesRule[] =>
    [...rules].flatMap((rule) => {
      if (rule instanceof CSSKeyframesRule) {
        return [rule];
      }
      const isStyle = rule instanceof CSSStyleRule;
      return rule instanceof CSSGroupingRule && !isStyle
        ? framesIn(rule.cssRules)
        : [];
    });
  const rulesOf = (sheet: CSSStyleSheet) => {
    try {
      return framesIn(sheet.cssRules);
    } catch {
      // A page may read no rule of a sheet from another site.
      return [];
    }
  };
  const isTurn = ({ style }: CSSKeyframeRule) =>
    [...style].every(
      (name) =>
        name === "rotate" ||
        name === "animation-timing-function" ||
        (name === "transform" &&
          /^(none|(rotateZ?\([^()]*\)\s*)+)$/gi.test(style.transform))
    );
  const turningNames = () => {
    const tree = inFrame && root instanceof ShadowRoot ? root : document;
    const names = new Set<string>();
    for (const { cssRules, name } of [
      ...tree.styleSheets,
      ...tree.adoptedStyleSheets,
    ].flatMap(rulesOf)) {
      const onlyTurns = [...cssRules].every((rule) =>
        isTurn(rule as CSSKeyframeRule)
      );
      // The last of a name counts.
      if (onlyTurns) {
        names.add(name);
      } else {
        names.delete(name);
      }
    }
    return names;
  };
  // Whether all that moves a box without end turns it, as a spinner is turned.
  const isTurning = ({ animationName }: CSSStyleDeclaration) => {
    turning ??= turningNames();
    const names = turning;
    return animationName.split(", ").every((name) => names.has(name));
  };
  // Whether a box that styles draw is painted in the one colour of its border, or is all border: it
  // is seen as a fill, and no line of it.
  const isAllFill = (
    own: CSSStyleDeclaration,
    { lines }: { readonly lines: readonly string[] },
    size: Size
  ) => {
    const [first = ""] = lines;
    const [width = "0", colour] = first.split(" ");
    const isOne = lines.every((line) => line === first);
    return (
      isOne &&
      (2 * Number.parseFloat(width) >=
        Math.min(size.height, size.width) - 0.5 ||
        colour === colourOf(own.backgroundColor, Number(own.opacity)))
    );
  };
  // How far in from each side of a box the shape it is cut to lies: undefined of a path, and NaN
  // where it is not known.
  const cutInwards = ({ clipPath }: CSSStyleDeclaration, size: Size) => {
    const [shape] = clipPath.matchAll(
      /^(inset|circle|ellipse|polygon)\((.*)\)$/g
    );
    if (!shape) {
      return;
    }
    const [, kind, given = ""] = shape;
    const { height, width } = size;
    if (kind === "inset") {
      const [edges = ""] = given.split(" round ");
      const [top = "", right = top, bottom = top, left = right] =
        partsOf(edges);
      return [
        lengthOf(top, height),
        lengthOf(right, width),
        lengthOf(bottom, height),
        lengthOf(left, width),
      ];
    }
    const between = (alongs: readonly number[], offs: readonly number[]) => [
      Math.min(...offs),
      width - Math.max(...alongs),
      height - Math.max(...offs),
      Math.min(...alongs),
    ];
    if (kind === "polygon") {
      const points = given
        .split(",")
        .map(partsOf)
        .filter(({ length }) => length > 1);
      return between(
        points.map(([its = ""]) => lengthOf(its, width)),
        points.map(([, its = ""]) => lengthOf(its, height))
      );
    }
    const [radii = "", middle = "50% 50%"] = given.split(/ ?at /g);
    const [first = "", second = first] = partsOf(radii);
    // One as large as the box leaves room for has no length.
    if (radii === "" || radii.includes("side")) {
      return;
    }
    const [along = "", off = ""] = partsOf(middle);
    const isRound = kind === "circle";
    const mean = Math.hypot(width, height) / Math.SQRT2;
    const across = lengthOf(first, isRound ? mean : width);
    const down = lengthOf(second, isRound ? mean : height);
    const at = { x: lengthOf(along, width), y: lengthOf(off, height) };
    return between([at.x - across, at.x + across], [at.y - down, at.y + down]);
  };
  // Whether the shape a box is cut to leaves nothing of its line, as of one that is drawn from side
  // to side under the pointer.
  const isCutAway = (
    own: CSSStyleDeclaration,
    { lines, out }: { readonly lines: readonly string[]; readonly out: number },
    size: Size
  ) => {
    const [top = 0, right = 0, bottom = 0, left = 0] =
      cutInwards(own, size) ?? [];
    const inwards = [top, right, bottom, left];
    return (
      top + bottom > size.height - 0.1 ||
      left + right > size.width - 0.1 ||
      lines.every((line, at) => {
        const width = Number.parseFloat(line) || 0;
        return width === 0 || (inwards[at] ?? 0) >= width - out;
      })
    );
  };
  // How far out of the element's edge the box that styles draw `by` what it shows is on each side, by
  // what is `out` of it: undefined where it is not at that edge, where something else hides it, or
  // where it moves without end over an element that shows more than it. A box that is turned is where
  // it was laid out, as an element that is turned is.
  const atEdge = (
    el: Element,
    style: CSSStyleDeclaration,
    by: "after" | "before",
    own: CSSStyleDeclaration,
    size: Size,
    out: number
  ) => {
    const over = outOfEdge(el, style, by, own, size, out);
    const isPassing =
      isEndless(own) &&
      (isPainted(style) || !showsNothingInside(el)) &&
      !isTurning(own);
    return over === undefined ||
      isPassing ||
      isLostBehind(el, style, by, own) ||
      isLostUnder(el, by, own, over)
      ? undefined
      : over;
  };
  // The box that styles draw `by` what an element shows, where its border is at the element's edge.
  const edgeBoxOf = (
    el: Element,
    style: CSSStyleDeclaration,
    by: "after" | "before"
  ) => {
    const own = shownBeside(el, `::${by}`);
    if (!own || writtenBeside(own) !== "") {
      return;
    }
    const line = lineOfBox(own);
    if (!line) {
      return;
    }
    const size = outerOf(own);
    const over = atEdge(el, style, by, own, size, line.out);
    const isCutOff =
      style.overflowX !== "visible" && over?.some((far) => far > 0.5);
    return over === undefined ||
      isCutOff ||
      isAllFill(own, line, size) ||
      (own.clipPath !== "none" && isCutAway(own, line, size))
      ? undefined
      : { line, own, size };
  };
  // Whether what styles say is before and after what an element shows is drawn, and is no page's: what
  // a page draws so is not read as its own.
  const drawsBeside = (el: Element) =>
    !(DRAWS_NONE.includes(el.tagName.toLowerCase()) || el.shadowRoot) &&
    (isToggle(el) || !isField(el)) &&
    !isPage(el);

  // The fill that styles draw before or after what an element shows, from edge to edge and behind all
  // of it, where it has none of its own: it is seen as the element's.
  interface FillBeside {
    readonly by: readonly ("after" | "before")[];
    // The corners it is seen with.
    readonly corners: readonly number[];
    readonly fill: string;
    // Whether it is over the element's own border, which is then not seen.
    readonly hidesBorder: boolean;
  }
  // Whether the box shows in another colour than its fill: under a filter that changes colours, or
  // under a shadow in it that is all over it.
  const isRecoloured = (own: CSSStyleDeclaration) => {
    const over = colourBeside(own, outerOf(own));
    return (
      /(?:grayscale|hue-rotate|saturate|sepia)\(/g.test(
        own.filter.replaceAll(
          /(?:grayscale|sepia)\(0\)|hue-rotate\(0deg\)|saturate\(1\)/g,
          ""
        )
      ) ||
      (over?.length === 7 && over !== colourOf(own.backgroundColor))
    );
  };
  // The box that styles draw `by` what an element shows, where it is all in one colour and is that
  // fill, and how far out of the element's edge it is.
  const fillBoxOf = (
    el: Element,
    style: CSSStyleDeclaration,
    by: "after" | "before"
  ) => {
    const own = shownBeside(el, `::${by}`);
    const fill = own && colourOf(own.backgroundColor, Number(own.opacity));
    if (
      !(own && fill) ||
      writtenBeside(own) !== "" ||
      [own.backgroundImage, own.clipPath, own.maskImage].some(
        (value) => value !== "none"
      ) ||
      own.mixBlendMode !== "normal" ||
      isAltered(own) ||
      isRecoloured(own) ||
      isFilledShort(own)
    ) {
      return;
    }
    const over = atEdge(el, style, by, own, outerOf(own), 0);
    // One that leaves a gap inside the border, or inside the edge where there is none, is a mark in
    // the element, as the dot of a radio.
    const isApart = over?.some(
      (far, side) =>
        -far >
        0.25 +
          (Number.parseFloat(style[`border${SIDES[side] ?? "Top"}Width`]) || 0)
    );
    const zIndex = Number(own.zIndex) || 0;
    // What is not placed is painted in the order it is written in.
    const isInOrder =
      by === "before" && own.position === "static" && zIndex === 0;
    return over &&
      !isApart &&
      (isInOrder || isUnderContent(el, `::${by}`, zIndex))
      ? { by, fill, over, own, zIndex }
      : undefined;
  };
  // Whether the corner of a box stands out of that of the border it is in, which is rounder.
  const standsOut = (
    around: number,
    corner: number,
    over: readonly number[]
  ) => {
    const inwards = Math.max(0, ...over.map((out) => -out));
    const tip = (around - inwards - corner) * Math.SQRT2 + corner;
    return corner < around && tip > around + 0.5;
  };
  // What is read of each element that has such a box, as its fill is asked for more than once.
  const fills = new Map<Element, FillBeside | undefined>();
  const readFillBeside = (
    el: Element,
    style: CSSStyleDeclaration
  ): FillBeside | undefined => {
    const boxes = (["before", "after"] as const)
      .flatMap((by) => fillBoxOf(el, style, by) ?? [])
      .sort((one, other) => one.zIndex - other.zIndex);
    const [lower, upper = lower] = boxes;
    if (!(lower && upper)) {
      return;
    }
    // One under another that nothing is seen through is not seen; else the other is drawn over it.
    const isUnder =
      upper.fill.length === 7 &&
      upper.over.every((far, side) => far >= (lower.over[side] ?? 0) - 0.5);
    const { height, width } = boxSizeOf(el, style);
    const isCut = style.overflowX !== "visible";
    // One under a rounder box is still seen at the corners, if the element does not cut them off.
    const upperCorners = cornersOf(upper.own, width, height);
    const showsCorners =
      isUnder &&
      !isCut &&
      lower.over.every((far, side) => far >= (upper.over[side] ?? 0) - 0.5) &&
      cornersOf(lower.own, width, height).some(
        (corner, at) => corner < (upperCorners[at] ?? 0) - 0.5
      );
    if (showsCorners && lower.fill !== upper.fill) {
      return;
    }
    const seen = isUnder && !showsCorners ? upper : lower;
    const box = outerOf(seen.own);
    const isLined = borderOf(style) !== undefined;
    const hidesBorder =
      isLined &&
      !isCut &&
      borderOf(seen.own) === undefined &&
      seen.fill.length === 7 &&
      (seen.zIndex >= 0 || isolates(el)) &&
      seen.over.every((far) => far >= -0.25);
    const apart = Math.max(...seen.over.map(Math.abs)) + 0.5;
    const around = cornersOf(style, width, height);
    const asLarge = cornersOf(seen.own, width, height);
    return {
      by: isUnder ? boxes.map(({ by }) => by) : [seen.by],
      corners: cornersOf(seen.own, box.width, box.height).map((corner, at) => {
        const its = around[at] ?? 0;
        // A box set in from the edge, or out of it, is as round as that leaves it.
        const isAsRound =
          its > 0 &&
          [corner, asLarge[at] ?? 0].some(
            (one) => Math.abs(its - one) <= apart
          );
        if (isAsRound) {
          return its;
        }
        // Inside a border, only a corner that stands out of it is seen.
        const isInBorder =
          isLined &&
          !hidesBorder &&
          !standsOut(
            Math.min(its, height / 2, width / 2),
            Math.min(corner, box.height / 2, box.width / 2),
            seen.over
          );
        if (isInBorder) {
          return its;
        }
        return isCut ? Math.max(its, corner) : corner;
      }),
      fill: seen.fill,
      hidesBorder,
    };
  };
  const fillBeside = (el: Element, style: CSSStyleDeclaration) => {
    if (!(shownBeside(el, "::before") || shownBeside(el, "::after"))) {
      return;
    }
    if (!fills.has(el)) {
      const isOwn = isPainted(style) || !drawsBeside(el);
      fills.set(el, isOwn ? undefined : readFillBeside(el, style));
    }
    return fills.get(el);
  };

  // The border that styles draw so for an element that shows no line of its own at its edge. Where
  // the boxes before and after both have one on a side, that of the upper box is seen there.
  const edgeBeside = (
    el: Element,
    style: CSSStyleDeclaration
  ): EdgeBeside | undefined => {
    if (!drawsBeside(el) || borderOf(style) !== undefined) {
      return;
    }
    const boxes = (["after", "before"] as const)
      .flatMap((by) => {
        const box = edgeBoxOf(el, style, by);
        return box ? [{ ...box, by }] : [];
      })
      .sort(
        (one, other) =>
          (Number(other.own.zIndex) || 0) - (Number(one.own.zIndex) || 0)
      );
    const [upper] = boxes;
    if (!upper || hasLineAround(style)) {
      return;
    }
    const box = outerOf(style);
    const isCut = style.overflowX !== "visible";
    const isAsLarge =
      Math.abs(upper.size.width - box.width) <= 0.5 &&
      Math.abs(upper.size.height - box.height) <= 0.5;
    const lines = SIDES.map(
      (_, at) =>
        boxes.map(({ line }) => line.lines[at] ?? "").find((its) => its) ?? ""
    );
    const seen = cornersOf(upper.own, upper.size.width, upper.size.height);
    return {
      border: lines.reduce((widest, line) =>
        (Number.parseFloat(line) || 0) > (Number.parseFloat(widest) || 0)
          ? line
          : widest
      ),
      by: boxes.map(({ by }) => by),
      cornersWith: (own, fill) =>
        seen.map((corner, at) => {
          const its = own[at] ?? 0;
          // Nothing else shows how round it is.
          if (fill === undefined && !isCut && isAsLarge) {
            return corner;
          }
          const isIts =
            its > 0 && (isCut || Math.abs(its - corner) <= 2 * AT_EDGE);
          const shown = isIts ? its : corner;
          return fill === undefined
            ? Math.max(shown, corner)
            : Math.min(shown, its);
        }),
      isRule:
        Math.min(box.height, box.width) <= RULE &&
        boxes.every(({ own }) => !isPainted(own)),
      lines,
    };
  };
  // What styles draw in the box whose fill is the element's, but for that: its line, where that is not
  // read as the element's.
  const besideFillOf = (
    el: Element,
    by: "after" | "before",
    edge: EdgeBeside | undefined
  ) => {
    const own = edge?.by.includes(by) ? undefined : shownBeside(el, `::${by}`);
    const line = own && borderOf(own)?.split(" ")[1];
    return {
      isRingedOff: undefined,
      line,
      place: undefined,
      showsNoMore: line === undefined,
    };
  };
  // What styles draw `by` what an element shows, but for the border and the fill that are read as the
  // element's.
  const besideEdgeOf = (
    el: Element,
    by: "after" | "before",
    box: RecordedPlace,
    edge: EdgeBeside | undefined,
    filled: FillBeside | undefined,
    styled: readonly StyledPicture[]
  ) => {
    if (filled?.by.includes(by)) {
      return besideFillOf(el, by, edge);
    }
    let showsNoMore = edge?.by.includes(by) === true;
    if (edge || filled) {
      const own = shownBeside(el, `::${by}`);
      if (!own || (showsNoMore && !isPainted(own))) {
        return { showsNoMore };
      }
      // One that is scaled to nothing, as the dot of a radio not chosen, shows nothing either.
      const { a, b } = turnIn(own);
      showsNoMore ||= a === 0 && b === 0;
    }
    const { isRingedOff, line, place } = besideOf(el, `::${by}`, box);
    const isRead = styled.some((picture) => picture.by === by);
    return {
      isRingedOff,
      line: showsNoMore ? undefined : line,
      place: place && isRead ? { ...place, by } : place,
      showsNoMore,
    };
  };

  // The border and the fill that styles draw so may be all that an element shows, as of a spinner. It
  // is then a picture with a place all over its box, and the check takes it for the one or for the
  // other.
  const edgePlaces = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    box: RecordedPlace,
    edge: EdgeBeside | undefined,
    filled: FillBeside | undefined,
    styled: readonly StyledPicture[],
    beside: readonly ReturnType<typeof besideEdgeOf>[]
  ) => {
    const [by] = [...(edge?.by ?? []), ...(filled?.by ?? [])];
    const isAll =
      by !== undefined &&
      styled.length === 0 &&
      beside.every(
        ({ showsNoMore, line, place }) => showsNoMore || !(line || place)
      ) &&
      isPicture(el, tag, style, edge, filled);
    return isAll ? [{ ...box, by, ...(filled && { fill: filled.fill }) }] : [];
  };

  // What is drawn of an element that no element here is: where, and the colours of its lines. What it
  // draws before and after what it holds is seen as that is, `inside` it.
  const unreadOf = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    box: RecordedPlace,
    around: Around,
    inside: Clips,
    isUnseen: boolean,
    hidden: Hidden,
    parent: number,
    edge: EdgeBeside | undefined,
    filled: FillBeside | undefined
  ): Pick<RecordedElement, "edged" | "halo" | "ring" | "styled" | "unread"> => {
    const styled = styledIn(el, style, inside, isUnseen).filter(
      ({ by }) =>
        by === "background" ||
        !(edge?.by.includes(by) || filled?.by.includes(by))
    );
    const beside = (["before", "after"] as const).map((by) =>
      besideEdgeOf(el, by, box, edge, filled, styled)
    );
    const { isFilled, lines, rings } = shadowsOf(style, box, hidden);
    const { images = style.backgroundImage } = hidden;
    const rect = el.getBoundingClientRect();
    const ring = ringOf(el, style, rings, rect, around);
    const isTinted =
      style.filter !== "none" && (tag === "img" || showsImage(el, style));
    const isAllOver =
      el.shadowRoot !== null ||
      isFilled ||
      (hidden.images === undefined && isFilledShort(style)) ||
      isTinted ||
      images.includes("gradient");
    const places = [
      ...(isAllOver ? [box] : []),
      ...controlPlaces(el, style, box),
      ...barPlaces(el, style, box),
      ...markerPlaces(style, box),
      ...beside.flatMap(({ place }) => place ?? []),
      ...edgePlaces(el, tag, style, box, edge, filled, styled, beside),
    ].map(({ height, width, x, y, ...looks }) => ({
      ...looks,
      height: round(height),
      width: round(width),
      x: round(x),
      y: round(y),
    }));
    const edged = [...lines, ...beside.map(({ line }) => line)].filter(
      (line) => line !== undefined
    );
    const halo = haloOf(el, style, rings, rect, around);
    const isRingedOff = beside.some((its) => its.isRingedOff);
    const seen = isRingedOff ? { ...halo, unsure: true as const } : halo;
    return {
      ...(edged.length > 0 ? { edged: [...new Set(edged)] } : {}),
      ...(parent === -1
        ? { halo: { around: [], ...seen } }
        : seen && { halo: seen }),
      ...(ring ? { ring } : {}),
      ...(styled.length > 0 ? { styled } : {}),
      ...(places.length > 0 ? { unread: places } : {}),
    };
  };

  // Whether its fill is cut to a shape: the colour of the icon that a mask's file draws.
  const isCutOut = (el: Element, tag: string, style: CSSStyleDeclaration) =>
    style.maskImage.includes("url(") &&
    !showsImage(el, style) &&
    !CONTENT.includes(tag) &&
    showsNothingInside(el);

  // Whether an element is `fitted`: an image drawn whole in it, or that its fill is cut to.
  const isWholeIn = (
    tag: string,
    style: CSSStyleDeclaration,
    cutOut: boolean
  ) =>
    cutOut
      ? style.maskSize === "contain"
      : tag === "img" && style.objectFit === "contain";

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
  // when one of them is not read. An opacity in the drawing is not in the colour: it only leaves out
  // what is too faint to see.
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
  // less alpha is a shade of it. An opacity in the drawing is not read.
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

  /** What is left of a box once what is around it hides what stands out of it, by its edges. */
  interface Shown {
    readonly bottom: number;
    readonly left: number;
    readonly right: number;
    readonly top: number;
  }
  /**
   * What is around an element, and what of that is seen for sure: of the page where nothing around
   * it scrolls, or of the box that does, on from where it starts.
   */
  interface Around extends Shown {
    /**
     * Where what stands out of a box is painted, when that is less than what is around it leaves: a
     * box that scrolls paints all it scrolls to, and nothing beside it.
     */
    readonly area?: Shown;
    /** The boxes with round corners around it that cut it there. */
    readonly cutters?: readonly RoundBox[];
    readonly page?: Shown;
  }
  /** A box with round corners, by its edges and the radii from the top left one around. */
  interface RoundBox extends Shown {
    /** Whether what it cuts scrolls in it, and is cut elsewhere once it is scrolled. */
    readonly isScrolled?: true;
    readonly radii: readonly number[];
  }
  // What is around an element hides it as it is placed: in the flow, by what it is positioned in,
  // or on the window. `isLineSeen` is whether some of the line it stands in is, and `isCutShort`
  // whether it is in a text cut short, of which some is.
  interface Clips {
    readonly fixed: Around;
    readonly flow: Around;
    readonly isCutShort: boolean;
    readonly isLineSeen: boolean;
    readonly placed: Around;
  }
  const ALL: Shown = {
    bottom: Number.POSITIVE_INFINITY,
    left: Number.NEGATIVE_INFINITY,
    right: Number.POSITIVE_INFINITY,
    top: Number.NEGATIVE_INFINITY,
  };
  const NOTHING: Shown = { bottom: 0, left: 0, right: 0, top: 0 };
  // No place at all, wherever a box is: not even under the window.
  const NOWHERE: Shown = { ...ALL, right: ALL.left };
  const FOLDED: Clips = {
    fixed: NOTHING,
    flow: NOTHING,
    isCutShort: false,
    isLineSeen: false,
    placed: NOTHING,
  };

  const cutBy = (box: Shown, shown: Shown): Shown => ({
    bottom: Math.min(box.bottom, shown.bottom),
    left: Math.max(box.left, shown.left),
    right: Math.min(box.right, shown.right),
    top: Math.max(box.top, shown.top),
  });
  const isNone = (box: Shown) => box.right <= box.left || box.bottom <= box.top;

  // The page hides what is above it and beside it. It is as wide as its window, and goes on past
  // it only at the end of its lines, where a person can scroll it sideways; what is fixed does not
  // scroll with it.
  const pageClips = (): Clips => {
    const { clientWidth, scrollWidth } = document.documentElement;
    // Its body may be what scrolls, in place of the window.
    const { body } = document;
    const { scrollLeft, scrollTop } = body;
    const own = getComputedStyle(body);
    const start = -window.scrollX - scrollLeft;
    const across = inFrame
      ? { left: origin.left, right: origin.right }
      : { left: start, right: start + clientWidth };
    const top = inFrame ? origin.top : -window.scrollY - scrollTop;
    const page = { ...ALL, ...across, top };
    const outer = getComputedStyle(document.documentElement).overflowX;
    const isOwn = !inFrame && outer !== "visible" && scrollsIn(own.overflowX);
    const scrolls =
      !inFrame &&
      ((isOwn && body.scrollWidth > body.clientWidth) ||
        (scrollWidth > clientWidth && !hides(outer) && !hides(own.overflowX)));
    const end = own.direction === "rtl" ? "left" : "right";
    const flow = {
      ...page,
      page,
      ...(scrolls && { [end]: ALL[end] }),
      ...(isOwn && isBackward(own) && ALL),
    };
    const bottom = inFrame ? origin.bottom : window.innerHeight;
    const beside = {
      ...ALL,
      ...(inFrame ? across : { left: 0, right: clientWidth }),
      top: inFrame ? top : 0,
    };
    const fixed = {
      ...beside,
      area: { ...beside, bottom },
      page: { ...ALL, bottom },
    };
    return {
      fixed,
      flow,
      isCutShort: false,
      isLineSeen: true,
      placed: flow,
    };
  };

  const hides = (overflow: string) => ["clip", "hidden"].includes(overflow);
  const scrollsIn = (overflow: string) => ["auto", "scroll"].includes(overflow);

  const clipOf = (style: CSSStyleDeclaration, clips: Clips): Around => {
    if (style.position === "fixed") {
      return clips.fixed;
    }
    return style.position === "absolute" ? clips.placed : clips.flow;
  };

  // Whether an element is a box that can hide what it holds: not one in a line, or a table's row.
  const canHide = ({ display }: CSSStyleDeclaration) =>
    display !== "inline" &&
    !["row", "column", "header", "footer"].some((part) =>
      display.startsWith(`table-${part}`)
    );

  const bordersOn = (style: CSSStyleDeclaration) =>
    SIDES.map(
      (side) => Number.parseFloat(style[`border${side}Width`]) || 0
    ) as [number, number, number, number];

  // A box inside its border.
  const insideBorder = (style: CSSStyleDeclaration, rect: DOMRect): Shown => {
    const [top, right, bottom, left] = bordersOn(style);
    return {
      bottom: rect.bottom - bottom * scale,
      left: rect.left + left * scale,
      right: rect.right - right * scale,
      top: rect.top + top * scale,
    };
  };

  // The box an element hides what stands out of, inside its border, on the sides it does;
  // undefined for one that hides nothing, or with a margin around it where it still shows. A page's
  // own overflow is the window's.
  const holderOf = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect
  ): Shown | undefined => {
    const { overflowX, overflowY } = style;
    const showsAround =
      [overflowX, overflowY].includes("clip") &&
      !["", "0px"].includes(style.overflowClipMargin);
    if (
      !canHide(style) ||
      showsAround ||
      el === document.body ||
      style.overflow === "visible"
    ) {
      return;
    }
    const { bottom, left, right, top } = insideBorder(style, rect);
    return {
      ...ALL,
      ...(overflowX !== "visible" && { left, right }),
      ...(overflowY !== "visible" && { bottom, top }),
    };
  };

  // Whether an element hides what stands out of it on every side.
  const cutsOf = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect
  ): Pick<RecordedElement, "cuts"> => {
    const holder =
      el.childElementCount > 0 ? holderOf(el, style, rect) : undefined;
    return (holder && holder.left > ALL.left && holder.top > ALL.top) ||
      (el.childElementCount > 0 && isPaintContained(style))
      ? { cuts: true }
      : {};
  };

  // Whether what an element holds may run back from where it starts, so that it scrolls that way.
  const isBackward = ({ flexFlow, writingMode }: CSSStyleDeclaration) =>
    flexFlow.includes("reverse") || writingMode !== "horizontal-tb";

  // What a person scrolls to in an element: on from where it starts, wherever it is scrolled to.
  const reachIn = (
    el: Element,
    style: CSSStyleDeclaration,
    holder: Shown
  ): Shown => {
    if (isBackward(style)) {
      return ALL;
    }
    const start =
      style.direction === "rtl"
        ? { right: holder.right - el.scrollLeft * scale }
        : { left: holder.left - el.scrollLeft * scale };
    return {
      ...ALL,
      ...(scrollsIn(style.overflowX) && start),
      ...(scrollsIn(style.overflowY) && {
        top: holder.top - el.scrollTop * scale,
      }),
    };
  };

  // What each corner of an element has, from its top left one around, by the corner it is seen at:
  // another one where the element, or a box around it, is turned or mirrored. As they are where it
  // is turned so far askew that they are seen at none.
  const asSeen = (el: Element, corners: readonly number[]) => {
    if (corners.every((corner) => corner === corners[0])) {
      return corners;
    }
    const { a, b, c, d } = turnedBy(el);
    const places = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    const from = places.map(([x, y]) =>
      places.findIndex(
        ([across, down]) =>
          (a * across + c * down) * x > 0.01 &&
          (b * across + d * down) * y > 0.01
      )
    );
    return from.includes(-1) ? corners : from.map((at) => corners[at] ?? 0);
  };

  // The radii of a box seen as large as `rect`, from the corner seen at its top left around, in the
  // window's pixels: no more than its sides leave room for, as a browser draws them, and less what
  // is `inside` its edge at that corner, the mean of the two sides there.
  const radiiOf = (
    el: Element,
    style: CSSStyleDeclaration,
    { height, width }: Pick<DOMRect, "height" | "width">,
    inside: readonly [number, number, number, number]
  ) => {
    const smaller = Math.min(width, height);
    const [a, b, c, d] = [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ].map((corner) => {
      const n = Number.parseFloat(corner) || 0;
      return corner.split(" ")[0]?.endsWith("%")
        ? (n / 100) * smaller
        : n * scale;
    }) as [number, number, number, number];
    const [e, f, g, h] = asSeen(el, [a, b, c, d]) as typeof inside;
    const most = Math.max((e + f) / width, (g + h) / width);
    const fitting = Math.max(1, most, (f + g) / height, (e + h) / height);
    const [top, right, bottom, left] = inside;
    const radii = (
      [
        [a, top + left],
        [b, top + right],
        [c, bottom + right],
        [d, bottom + left],
      ] as const
    ).map(([radius, both]) =>
      Math.max(0, radius / fitting - (both * scale) / 2)
    );
    return asSeen(el, radii);
  };

  // Whether an element holds more than it shows, which a person scrolls to.
  const isScrollable = (el: Element, style: CSSStyleDeclaration) =>
    (scrollsIn(style.overflowX) && el.scrollWidth > el.clientWidth + 1) ||
    (scrollsIn(style.overflowY) && el.scrollHeight > el.clientHeight + 1);

  // The boxes that cut what an element holds at their round corners: those around it, and its own.
  const cuttersIn = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    around: Around
  ): Pick<Around, "cutters"> => {
    const radii = radiiOf(el, style, rect, bordersOn(style));
    const own = radii.some((radius) => radius > 0)
      ? [{ ...insideBorder(style, rect), radii }]
      : [];
    const cutters = [...(around.cutters ?? []), ...own];
    if (cutters.length === 0) {
      return {};
    }
    return {
      cutters: isScrollable(el, style)
        ? cutters.map((box) => ({ ...box, isScrolled: true }))
        : cutters,
    };
  };

  // Whether an element cuts what it holds at its edge without hiding it by its overflow.
  const isPaintContained = (style: CSSStyleDeclaration) =>
    canHide(style) &&
    (style.contentVisibility === "auto" ||
      ["paint", "strict", "content"].some((name) =>
        style.contain.split(" ").includes(name)
      ));

  // Where an element paints what it holds: in the box that `holder` is of it, and over all it
  // scrolls to where it scrolls, but for what is cut from that box by what is around it.
  const paintedIn = (
    el: Element,
    style: CSSStyleDeclaration,
    holder: Shown,
    around: Around
  ): Shown => {
    const cut = cutBy(holder, around.area ?? around);
    const isBack = isBackward(style);
    const isRtl = style.direction === "rtl";
    const [across, down] = [style.overflowX, style.overflowY].map(scrollsIn);
    const [x, y] = [el.scrollLeft * scale, el.scrollTop * scale];
    // How much further than its box it reaches, at the end it scrolls to: one laid out backward may
    // do so at either.
    const wider = el.scrollWidth * scale - (holder.right - holder.left);
    const higher = el.scrollHeight * scale - (holder.bottom - holder.top);
    return {
      ...cut,
      ...(across && {
        left: cut.left - x - (isBack || isRtl ? wider : 0),
        right: cut.right - x + (isBack || !isRtl ? wider : 0),
      }),
      ...(down && {
        bottom: cut.bottom - y + higher,
        top: cut.top - y - (isBack ? higher : 0),
      }),
    };
  };

  // What an element leaves of what it holds. All that one scrolls to can be seen, where it is
  // itself seen.
  const flowIn = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    around: Around,
    holder: Shown | undefined
  ): Around => {
    if (!holder) {
      return isPaintContained(style)
        ? {
            ...around,
            area: cutBy(insideBorder(style, rect), around.area ?? around),
            ...cuttersIn(el, style, rect, around),
          }
        : around;
    }
    const { overflowX, overflowY } = style;
    const rest = cutBy(holder, around);
    if (isNone(rest)) {
      return NOTHING;
    }
    const reached = {
      ...rest,
      area: paintedIn(el, style, holder, around),
      ...([overflowX, overflowY].includes("visible")
        ? around.cutters && { cutters: around.cutters }
        : cuttersIn(el, style, rect, around)),
      ...(scrollsIn(overflowX) && { left: ALL.left, right: ALL.right }),
      ...(scrollsIn(overflowY) && { bottom: ALL.bottom, top: ALL.top }),
    };
    const isScrolled = [overflowX, overflowY].some(scrollsIn);
    if (!isScrolled) {
      return { ...reached, page: around.page };
    }
    const isPast = !!around.page && isNone(cutBy(rest, around.page));
    return { ...reached, page: isPast ? NOWHERE : reachIn(el, style, holder) };
  };
  // What is around a box, less what is under the window where all of the box is and it is fixed:
  // that is nowhere a person scrolls to.
  const aroundAt = (rect: DOMRect, around: Around): Around => {
    const { page } = around;
    const isUnder = !!page && !isNone(rect) && rect.top >= page.bottom;
    return isUnder ? cutBy(around, page) : around;
  };
  const clipsIn = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    around: Around,
    clips: Clips
  ): Clips => {
    const isSeen = !(isNone(rect) || isClipped(rect, around));
    const flow = flowIn(
      el,
      style,
      rect,
      aroundAt(rect, around),
      holderOf(el, style, rect)
    );
    const isHeld = holdsPlaced(style);
    const isShort =
      style.textOverflow === "ellipsis" ||
      !["", "none"].includes(style.webkitLineClamp);
    return {
      fixed: isHeld ? flow : clips.fixed,
      flow,
      isCutShort: clips.isCutShort || (isShort && isSeen),
      isLineSeen:
        isSeen || (style.display.startsWith("inline") && clips.isLineSeen),
      placed: isHeld || style.position !== "static" ? flow : clips.placed,
    };
  };

  const isClipped = (box: Shown, around: Around) => {
    const rest = cutBy(box, around);
    return isNone(rest) || (!!around.page && isNone(cutBy(rest, around.page)));
  };

  // What an animation changes that moves nothing, among the names of its keyframes.
  const isStill = (name: string) =>
    ["composite", "computedOffset", "easing", "offset"].includes(name) ||
    [
      "background",
      "color",
      "fill",
      "filter",
      "opacity",
      "outline",
      "shadow",
      "stroke",
    ].some((part) => name.toLowerCase().includes(part));
  // What an animation or a transition moves now.
  let animated: Set<Element> | undefined;
  const animatedNow = (pseudo: string | null = null) =>
    new Set(
      (inFrame ? root : document)
        .getAnimations()
        .flatMap(({ currentTime, effect, playbackRate, playState }) =>
          effect instanceof KeyframeEffect &&
          effect.target &&
          effect.pseudoElement === pseudo &&
          playState !== "finished" &&
          // One held at its end stands as one that has ended.
          !(
            playState === "paused" &&
            (playbackRate < 0
              ? Number(currentTime) <= 0
              : Number(currentTime) >=
                Number(effect.getComputedTiming().endTime))
          ) &&
          effect
            .getKeyframes()
            .flatMap((frame) => Object.keys(frame))
            .some((name) => !isStill(name))
            ? [effect.target]
            : []
        )
    );

  // The elements whose box before or after what they show is moved now.
  const besideNow = new Map<string, Set<Element>>();
  const animatedBeside = (by: "after" | "before") => {
    const found = besideNow.get(by) ?? animatedNow(`::${by}`);
    besideNow.set(by, found);
    return found;
  };

  const isShifted = ({ transform, translate }: CSSStyleDeclaration) =>
    !(
      ["", "none"].includes(translate) &&
      ["", "matrix(1, 0, 0, 1, 0, 0)", "none"].includes(transform)
    );

  // Whether the words at `places`, hidden now, are on their way: moved inside the box that hides
  // them, as a banner's or a slider's are, or in a box that is opening or closing.
  const isOnItsWay = (el: Element, places: readonly DOMRect[]) => {
    animated ??= animatedNow();
    let isMoved = false;
    for (let at: Element | null = el; at; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (isFolded(at, style)) {
        return false;
      }
      const holder = holderOf(at, style, at.getBoundingClientRect());
      if (animated.has(at)) {
        return true;
      }
      if (holder && places.every((place) => isNone(cutBy(place, holder)))) {
        // A grid closes the box that is its row.
        return (
          isMoved || (!!at.parentElement && animated.has(at.parentElement))
        );
      }
      if (style.position === "fixed") {
        return false;
      }
      isMoved ||= isShifted(style);
    }
    return false;
  };

  // Whether the words at `places`, its own, are out of sight, by what is `around` them.
  const unseenOf = (
    el: Element,
    style: CSSStyleDeclaration,
    places: readonly DOMRect[],
    around: Around,
    { isCutShort, isLineSeen }: Clips
  ): RecordedElement["unseen"] => {
    if (around === NOTHING && !isOnItsWay(el, places)) {
      return "surely";
    }
    // Words of no size are drawn nowhere.
    if (style.fontSize === "0px" && !isOnItsWay(el, places)) {
      return "surely";
    }
    if (places.length === 0) {
      return;
    }
    const isShown = (place: DOMRect) => {
      const rest = cutBy(place, around);
      const letter = Math.min(place.width, place.height) / 2;
      return (
        !(around.page && isNone(cutBy(rest, around.page))) &&
        rest.right - rest.left >= letter &&
        rest.bottom - rest.top >= place.height / 2
      );
    };
    if (places.some(isShown)) {
      return;
    }
    const isAway = places.every((place) => isNone(cutBy(place, around)));
    const isCut =
      isCutShort || (style.display.startsWith("inline") && isLineSeen);
    return isAway && !isCut && !isOnItsWay(el, places) ? "surely" : "maybe";
  };

  // Whether what is around an element clips it away, and how much is seen of one that is faded.
  const seenIn = (
    rect: DOMRect,
    around: Around,
    opacity: number
  ): Pick<RecordedElement, "clipped" | "opacity"> => ({
    ...(opacity < 1 ? { opacity: Math.round(opacity * 100) / 100 } : {}),
    ...(!isNone(rect) && isClipped(rect, around) ? { clipped: true } : {}),
  });

  // What it says itself: its words as they are shown, where they are, and whether they are seen.
  const wordingOf = (
    el: Element,
    style: CSSStyleDeclaration,
    around: Around,
    within: Clips
  ): Pick<RecordedElement, "text" | "unseen" | "words"> => {
    const { textTransform } = wordsStyleOf(el, style);
    const text = shownText(ownText(el), textTransform);
    if (!(text !== "" || isWritten(el) || showsOption(el))) {
      return { text };
    }
    const lines = isField(el) ? [] : linesOf(el, style);
    const words = wordsOf(el, style, lines);
    // A field's words are where its box is.
    const box = el.getBoundingClientRect();
    const unseen = isField(el)
      ? unseenOf(el, style, [box], aroundAt(box, around), within)
      : unseenOf(el, style, lines, within.flow, within);
    return {
      text,
      ...(unseen ? { unseen } : {}),
      ...(words ? { words } : {}),
    };
  };

  // An image or an inline drawing, whose padding is around what it draws.
  const isImage = (tag: string) => ["img", "svg"].includes(tag);

  // Whether the picture is all an image's element shows: no fill, no line, no shadow, and no mask,
  // which is laid on its box.
  const isBareImage = (tag: string, style: CSSStyleDeclaration) =>
    isImage(tag) &&
    !isPainted(style) &&
    borderOf(style) === undefined &&
    !shadowsIn(style).some(
      ({ blur, spread, x, y }) => blur > 0 || spread > 0 || x !== 0 || y !== 0
    ) &&
    (style.outlineStyle === "none" ||
      Number.parseFloat(style.outlineWidth) === 0 ||
      colourOf(style.outlineColor) === undefined) &&
    style.maskImage === "none";

  // Where an image that draws nothing else is drawn, in the window: inside its padding and its
  // clear border, as all that turns and scales its element shows it. Undefined where that is its
  // whole box, or where they leave it no room.
  const insidePaddingOf = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    rect: DOMRect
  ) => {
    const [top, right, bottom, left] = SIDES.map((side) =>
      spaceAt(style, side)
    ) as [number, number, number, number];
    if (top + right + bottom + left === 0 || !isBareImage(tag, style)) {
      return;
    }
    const [across, down] = [left + right, top + bottom];
    const own = style.boxSizing === "border-box" ? 0 : 1;
    const wide = Number.parseFloat(style.width) + own * across;
    const high = Number.parseFloat(style.height) + own * down;
    const { a, b, c, d } = turnedBy(el);
    const zoom = rect.width / (Math.abs(a) * wide + Math.abs(c) * high);
    const [w, h] = [wide - across, high - down];
    if (!(w > 0 && h > 0 && zoom > 0 && Number.isFinite(zoom))) {
      return;
    }
    // How far its middle is from the middle of its element, before anything turns it.
    const [x, y] = [(left - right) / 2, (top - bottom) / 2];
    const width = (Math.abs(a) * w + Math.abs(c) * h) * zoom;
    const height = (Math.abs(b) * w + Math.abs(d) * h) * zoom;
    return new DOMRect(
      rect.left + (rect.width - width) / 2 + (a * x + c * y) * zoom,
      rect.top + (rect.height - height) / 2 + (b * x + d * y) * zoom,
      width,
      height
    );
  };

  // Whether the picture an element shows may leave room around itself in its box, or in what is
  // `inside` its padding.
  const hasRoom = (
    tag: string,
    style: CSSStyleDeclaration,
    inside: DOMRect | undefined
  ) => {
    if (isImage(tag)) {
      return (
        ["none", "scale-down"].includes(style.objectFit) ||
        (!inside && SIDES.some((side) => spaceAt(style, side) > 0))
      );
    }
    return (
      style.backgroundImage.includes("url(") && !isWhole(style.backgroundSize)
    );
  };

  // Whether its own styles cut it to a shape: a mask that is a picture over all of it draws it.
  const isShaped = ({ clipPath, maskImage, maskSize }: CSSStyleDeclaration) =>
    clipPath !== "none" ||
    (maskImage !== "none" &&
      !(maskImage.includes("url(") && isWhole(maskSize)));

  // What is drawn larger or smaller than it is built, or may be now, and what cuts all it holds.
  const resized = new Set<Element>();
  const cutting = new Set<Element>();
  // What is cut to a shape, by its own styles or by those of what holds it.
  const shaped = new Set<Element>();
  const noteResized = (el: Element, style: CSSStyleDeclaration) => {
    animated ??= animatedNow();
    const { parentElement: holder } = el;
    const isIn = !!holder && (resized.has(holder) || cutting.has(holder));
    if (isIn || (el !== root && (isReshaped(style) || animated.has(el)))) {
      resized.add(el);
    }
    const isCutting = style.clipPath !== "none" || style.maskImage !== "none";
    if (el !== root && isCutting) {
      cutting.add(el);
    }
    if (isCutting || (holder && shaped.has(holder))) {
      shaped.add(el);
    }
  };

  // Whether what is around it cuts its box both across and down: one cut in one direction alone
  // still shows its size in the other.
  const isCut = (rect: DOMRect, around: Around) => {
    const rest = cutBy(rect, around);
    return (
      rect.width - (rest.right - rest.left) > scale &&
      rect.height - (rest.bottom - rest.top) > scale
    );
  };

  // Whether its box does not say how large what it draws is built.
  const isUnsized = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    inside: DOMRect | undefined,
    around: Around
  ) =>
    resized.has(el) ||
    isShaped(style) ||
    hasRoom(tag, style, inside) ||
    isCut(inside ?? rect, around);

  // How large an image or a video is drawn in the room its box leaves it, `wide` × `high`.
  const sizeIn = (
    el: Element,
    { objectFit }: CSSStyleDeclaration,
    wide: number,
    high: number
  ): readonly [number, number] => {
    if (objectFit === "fill") {
      return [wide, high];
    }
    const [w = 0, h = 0] =
      el instanceof HTMLVideoElement
        ? [el.videoWidth, el.videoHeight]
        : [
            (el as HTMLImageElement).naturalWidth,
            (el as HTMLImageElement).naturalHeight,
          ];
    const [across, down] = [wide / w, high / h];
    const whole = Math.min(across, down);
    const drawnBy =
      {
        cover: Math.max(across, down),
        none: 1,
        "scale-down": Math.min(1, whole),
      }[objectFit] ?? whole;
    return [w * drawnBy, h * drawnBy];
  };
  // Whether an image or a video reaches every edge of that room.
  const isFilling = (
    el: Element,
    style: CSSStyleDeclaration,
    wide: number,
    high: number
  ) => {
    if (style.objectFit === "cover") {
      return true;
    }
    const [w, h] = sizeIn(el, style, wide, high);
    return w >= wide - 1 && h >= high - 1;
  };
  // Whether it is also placed so that it leaves none of that room empty.
  const isOverAll = (
    el: Element,
    style: CSSStyleDeclaration,
    wide: number,
    high: number
  ) => {
    const [w, h] = sizeIn(el, style, wide, high);
    const words = partsOf(style.objectPosition);
    return [
      [words.slice(0, 1), wide - w],
      [words.slice(1), high - h],
    ].every(([word, room]) => {
      const start = startOf(word as string[], room as number);
      return start <= 0.5 && start >= (room as number) - 0.5;
    });
  };

  // How round the corner of a box is seen by a round corner of `radius` that cuts it, whose own
  // point is `across` and `down` outside it: as round as one there that starts as far in, and 0
  // where that is hardly seen. `isOwn` where the two are one corner.
  const roundedBy = (radius: number, across: number, down: number) => {
    if (across <= 0.5 * scale && down <= 0.5 * scale) {
      return { isOwn: true, radius };
    }
    const [x, y] = [radius - across, radius - down];
    if (x <= 0 || y <= 0 || Math.hypot(x, y) <= radius) {
      return { isOwn: true, radius: 0 };
    }
    // Where the line at 45° from that corner meets the arc.
    const start = (x + y - Math.sqrt(2 * radius ** 2 - (x - y) ** 2)) / 2;
    return {
      isOwn: false,
      radius: start <= 1.5 * scale ? 0 : start / (1 - Math.SQRT1_2),
    };
  };

  // Where an image or a video is drawn in the window, inside its border and its padding, how wide
  // those are, and how large that room is.
  const roomOf = (style: CSSStyleDeclaration, rect: DOMRect) => {
    const lines = SIDES.map((side) => spaceAt(style, side)) as [
      number,
      number,
      number,
      number,
    ];
    const [top, right, bottom, left] = lines;
    const room = {
      bottom: rect.bottom - bottom * scale,
      left: rect.left + left * scale,
      right: rect.right - right * scale,
      top: rect.top + top * scale,
    };
    const wide = (room.right - room.left) / scale;
    const high = (room.bottom - room.top) / scale;
    return { high, lines, room, wide };
  };

  // The corners an image or a video is seen with, by its own and those of the boxes around it that
  // cut it.
  const seenCornersOf = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    around: Around
  ): Pick<RecordedElement, "seenCorners"> => {
    if (!["img", "video"].includes(tag) || resized.has(el) || isShaped(style)) {
      return {};
    }
    const { high, lines, room, wide } = roomOf(style, rect);
    const seen = cutBy(room, around);
    if (isNone(seen) || !isFilling(el, style, wide, high)) {
      return {};
    }
    const cuts = [
      {
        ...room,
        isScrolled: undefined,
        radii: radiiOf(el, style, rect, lines),
      },
      ...(around.cutters ?? []),
    ].flatMap(({ isScrolled, radii, ...box }) => {
      const cut = cutBy(seen, box);
      if (isNone(cut)) {
        return [];
      }
      const [l, t] = [cut.left - box.left, cut.top - box.top];
      const [r, b] = [box.right - cut.right, box.bottom - cut.bottom];
      const corners = [
        [l, t],
        [r, t],
        [r, b],
        [l, b],
      ] as const;
      return [
        corners.map(([across, down], at) => {
          const by = roundedBy(radii[at] ?? 0, across, down);
          return { ...by, isOwn: by.isOwn && !isScrolled };
        }),
      ];
    });
    const roundest = (at: number, isOwn: boolean) =>
      Math.max(
        0,
        ...cuts.map((cut) => (cut[at]?.isOwn === isOwn ? cut[at].radius : 0))
      );
    const smaller = Math.min(seen.right - seen.left, seen.bottom - seen.top);
    return {
      seenCorners: [0, 1, 2, 3].map((at) => {
        const radius = roundest(at, true);
        if (roundest(at, false) > radius + 0.5 * scale) {
          return null;
        }
        return radius > 0 && radius >= smaller / 2 - 0.5 * scale
          ? 999
          : round(radius / scale);
      }),
    };
  };

  const wrapsOf = (
    style: CSSStyleDeclaration
  ): Pick<RecordedElement, "wraps"> => {
    const isRow = style.display.endsWith("flex") && flowOf(style) === "row";
    if (!isRow || style.flexWrap === "nowrap") {
      return {};
    }
    const isTurned = style.flexDirection === "row-reverse";
    const fromRight = isTurned !== (style.direction === "rtl");
    const gap = style.columnGap.endsWith("px")
      ? round(Number.parseFloat(style.columnGap))
      : 0;
    return { wraps: { gap, ...(fromRight ? { fromRight } : {}) } };
  };
  const layoutOf = (style: CSSStyleDeclaration) => ({
    flow: flowOf(style),
    ...wrapsOf(style),
    ...(isTakenOut(style) ? { placed: true as const } : {}),
  });

  // A box of the window in CSS pixels from the root's corner.
  const placeOf = (at: DOMRect): RecordedPlace => ({
    height: round(at.height / scale),
    width: round(at.width / scale),
    x: round((at.left - origin.left) / scale),
    y: round((at.top - origin.top) / scale),
  });

  // Where the image an element shows is drawn, its `box` or inside its padding, whether all of that
  // is cut away, and whether what is recorded says how large it is.
  const sizingOf = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    box: RecordedPlace,
    around: Around
  ): Pick<RecordedElement, "clipped" | "drawn" | "unsized"> => {
    const inside = insidePaddingOf(el, tag, style, rect);
    const isAway = !!inside && isClipped(inside, around);
    return {
      ...(isImage(tag) ? { drawn: inside ? placeOf(inside) : box } : {}),
      ...(isAway ? { clipped: true } : {}),
      ...(isAway || isUnsized(el, tag, style, rect, inside, around)
        ? { unsized: true }
        : {}),
    };
  };

  // How much of a soft edge is still there `z` deviations inside it: the normal distribution, by a
  // curve within 0.0002 of it. The edge of a shadow that fades is as soft as that.
  const heldAt = (z: number) =>
    1 / (1 + Math.exp(-1.5976 * z - 0.070_56 * z ** 3));

  /** A shadow around a box, and how far its edge fades: the deviation of its blur. */
  interface Cast extends Shadow {
    /** How far out a ring over it reaches, which hides it on a side where it reaches no further. */
    readonly ringed: number;
    readonly soft: number;
    /** How much of it there is: less for one that styles draw fainter than the box. */
    readonly strength: number;
  }
  // The least a shadow with no blur stands out of one side alone and is no line there.
  const OFFSET = 4;
  // Whether a shadow lies around the box, and is neither a ring nor a line at one side of it, nor at
  // two: a hairline there is what a grid draws between its cells.
  const isCast = ({ blur, isInset, spread, x, y }: Shadow) =>
    !isInset &&
    (blur > 0 ||
      (x !== 0 &&
        y !== 0 &&
        spread <= 0 &&
        Math.max(Math.abs(x), Math.abs(y)) > 1) ||
      ((x !== 0 || y !== 0) &&
        Math.max(Math.abs(x), Math.abs(y)) + spread > OFFSET));

  // How much of a shadow's colour is seen beside a box on each side from the top around: half a pixel
  // from its edge, or in the middle of what stands out there, where what is around the box leaves
  // room for it and a ring does not hide it.
  const seenAround = (
    { ringed, soft, spread, strength, x, y }: Cast,
    rect: DOMRect,
    around: Around
  ) => {
    const painted = around.area ?? around;
    const isAway =
      rect.left - painted.right >= scale ||
      painted.left - rect.right >= scale ||
      rect.top - painted.bottom >= scale ||
      painted.top - rect.bottom >= scale;
    const wide = rect.width / scale;
    const high = rect.height / scale;
    const fade = Math.max(soft, 0.01);
    // What a shadow as long as `long`, moved by `by`, leaves at `at` along the box.
    const between = (at: number, long: number, by: number) =>
      heldAt((long + spread + by - at) / fade) -
      heldAt((by - spread - at) / fade);
    const middle = (long: number, by: number) =>
      between(Math.min(Math.max(long / 2 + by, 0), long), long, by);
    return (
      [
        [high, -y, middle(wide, x), rect.top - painted.top],
        [wide, x, middle(high, y), painted.right - rect.right],
        [high, y, middle(wide, x), painted.bottom - rect.bottom],
        [wide, -x, middle(high, y), rect.left - painted.left],
      ] as const
    ).map(([long, out, along, room]) => {
      if (
        isAway ||
        room < scale ||
        (ringed > 0 && out + spread + 2 * soft <= ringed) ||
        wide + 2 * spread <= 0 ||
        high + 2 * spread <= 0
      ) {
        return 0;
      }
      const far = out + spread;
      const near = out - spread - long;
      const at = Math.min(Math.max(0.5, (far + near) / 2), room / scale);
      const held = heldAt((far - at) / fade) - heldAt((near - at) / fade);
      return Math.round(held * along * strength * 1000) / 1000;
    });
  };

  const px = (n: number) => (round(n) === 0 ? "0" : `${round(n)}px`);
  const castAs = ({ blur, colour, spread, x, y }: Shadow) =>
    `${[x, y, blur, ...(spread === 0 ? [] : [spread])].map(px).join(" ")} ${colour}`;

  // The shadows a style draws around its box, those of its filter under the box's own. A filter's
  // follow what is drawn, which is the box where it has a fill as strong as `filled`; its blur fades
  // twice as far. A ring nothing is seen through hides what is under it of those listed after it, and
  // an outline of all of them.
  const castsIn = (
    style: CSSStyleDeclaration,
    filled: number,
    faded = 1
  ): readonly Cast[] => {
    const own = style.boxShadow === "none" ? [] : shadowsIn(style);
    const dropped = style.filter === "none" ? [] : droppedIn(style);
    const outline = own.length > 0 ? outlineRing(style) : undefined;
    const isSolid = (colour: string | undefined) => colour?.length === 7;
    const outlined =
      outline?.side === "outside" && isSolid(outline.colour)
        ? outline.width
        : 0;
    const ringedAt = (place: number) =>
      Math.max(
        outlined,
        ...own
          .slice(0, place)
          .filter(
            ({ blur, colour, isInset, x, y }) =>
              blur === 0 && x === 0 && y === 0 && !isInset && isSolid(colour)
          )
          .map(({ spread }) => spread)
      );
    return [
      ...own.map((shadow, place) => ({
        ...shadow,
        ringed: ringedAt(place),
        soft: shadow.blur / 2,
        strength: faded,
      })),
      ...dropped.map((shadow) => ({
        ...shadow,
        ringed: 0,
        soft: shadow.blur,
        strength: faded * filled,
      })),
    ].filter(isCast);
  };

  // Whether a filter may change what is drawn, so that its shadows are not read: one that blurs or
  // fades it, or may draw it in the colour of what is behind.
  const isAltered = ({ filter }: CSSStyleDeclaration) =>
    /(?:blur|brightness|contrast|invert|opacity|url)\(/g.test(
      filter.replaceAll(
        /blur\(0px\)|invert\(0\)|(?:brightness|contrast|opacity)\(1\)/g,
        ""
      )
    );
  const strengthOf = (fill: string | undefined) =>
    fill === undefined ? 0 : alphaOf(fill) / 255;

  // How far from the edges of an element's box one its styles draw may end and still fill it.
  const FILLING = 4;
  // The shadows of the box styles draw before or after what an element shows: the element's where
  // that box fills it, undefined where it is elsewhere or its place is not known.
  const castsBeside = (
    el: Element,
    side: "::after" | "::before",
    box: RecordedPlace
  ): readonly Cast[] | undefined => {
    const style = shownBeside(el, side);
    if (!style || (style.boxShadow === "none" && style.filter === "none")) {
      return [];
    }
    const filled = strengthOf(colourOf(style.backgroundColor));
    const casts = castsIn(style, filled || 1, Number(style.opacity));
    if (casts.length === 0 && !isAltered(style)) {
      return [];
    }
    const beside = boxBeside(el, style);
    const isDropped = filled === 0 && style.filter !== "none";
    if (!beside?.isAsPlaced || isDropped || isAltered(style)) {
      return;
    }
    const { height, width, x, y } = beside.place;
    const isAsLarge = [
      x - box.x,
      y - box.y,
      x + width - box.x - box.width,
      y + height - box.y - box.height,
    ].every((apart) => Math.abs(apart) <= FILLING);
    return isAsLarge ? casts : undefined;
  };

  // The shadows of an element's box and of those its styles draw that fill it, each with what is
  // around it, and what soft is drawn there that is not read: by a filter that changes all it holds,
  // or that is around what is not known to be a box, or by a box of its own whose looks or place are
  // not read.
  const castsOf = (
    el: Element,
    style: CSSStyleDeclaration,
    box: RecordedPlace,
    fill: string | undefined,
    around: Around,
    inside: Clips
  ) => {
    const isPhoto =
      el instanceof HTMLImageElement && opaque.has(el.currentSrc || el.src);
    const filled = isPhoto ? 1 : strengthOf(fill);
    const beside = (["::before", "::after"] as const).map((side) =>
      castsBeside(el, side, box)
    );
    const isFiltered =
      style.filter !== "none" &&
      (isAltered(style) || (filled === 0 && droppedIn(style).length > 0));
    const isElsewhere = beside.includes(undefined);
    return {
      casts: [
        ...castsIn(style, filled).map((cast) => ({ around, cast })),
        ...beside
          .flatMap((casts) => casts ?? [])
          .map((cast) => ({ around: inside.placed, cast })),
      ],
      unread: isFiltered ? ("held" as const) : isElsewhere && ("own" as const),
    };
  };

  // The soft shadows around an element's box. It is not sure of one that says where the page's focus
  // is, nor of one cut to a shape.
  const shadowOf = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    fill: string | undefined,
    parent: number,
    around: Around,
    inside: Clips
  ): Pick<RecordedElement, "shadow"> => {
    const none = parent === -1 ? { shadow: { cast: [] } } : {};
    if (isPage(el)) {
      return none;
    }
    const box = placeOf(rect);
    const { casts, unread } = castsOf(el, style, box, fill, around, inside);
    const unsure =
      unread ||
      (casts.length > 0 &&
        (shaped.has(el) || isFocused(el)) &&
        ("own" as const));
    const cast = casts
      .map((one) => ({
        css: castAs(one.cast),
        seen: seenAround(one.cast, rect, one.around),
      }))
      .filter(({ seen }) => seen.some((share) => share > 0));
    return cast.length === 0 && !unsure
      ? none
      : { shadow: { cast, ...(unsure && { unsure }) } };
  };

  const pictureOf = (
    el: Element,
    tag: string,
    picture: boolean
  ): Pick<RecordedElement, "picture" | "shaped"> => ({
    ...(picture ? { picture: true } : {}),
    ...((picture || isImage(tag)) && shaped.has(el) ? { shaped: true } : {}),
  });

  const recordOf = (
    el: Element,
    tag: string,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    parent: number,
    depth: number,
    around: Around,
    inside: Clips,
    isUnseen: boolean,
    hidden: Hidden
  ): Omit<RecordedElement, "text"> => {
    const box = placeOf(drawnAt(el, style, rect));
    const { height, width } = box;
    const id = el.getAttribute(idAttribute);
    const wordsStyle = wordsStyleOf(el, style);
    const edge = edgeBeside(el, style);
    const filled = fillBeside(el, style);
    const looks = looksOf(
      el,
      style,
      wordsStyle,
      width,
      height,
      hidden,
      edge,
      filled
    );
    const cutOut = looks.fill !== undefined && isCutOut(el, tag, style);
    const ink = tag === "svg" && !cutOut ? inkOf(el, style) : undefined;
    const picture = isPicture(el, tag, style, edge, filled);
    const glyph =
      cutOut || picture || isImage(tag) ? glyphOf(el, tag, style) : undefined;
    return {
      ...(id ? { id } : {}),
      depth,
      ...layoutOf(style),
      ...cutsOf(el, style, rect),
      parent,
      tag,
      ...box,
      ...sizingOf(el, tag, style, rect, box, around),
      ...looks,
      ...(isWholeIn(tag, style, cutOut) ? { fitted: true } : {}),
      ...(glyph === undefined ? {} : { glyph }),
      ...(ink === undefined ? {} : { ink }),
      ...(cutOut ? { cutOut: true } : {}),
      ...pictureOf(el, tag, picture),
      ...(!cutOut && seenCornersOf(el, tag, style, rect, around)),
      ...shadowOf(el, style, rect, looks.fill, parent, around, inside),
      ...unreadOf(
        el,
        tag,
        style,
        box,
        around,
        inside,
        isUnseen,
        hidden,
        parent,
        edge,
        filled
      ),
      ...meaningOf(el, tag),
    };
  };

  const onPage = pageClips();
  // An open dialog or popover is drawn over the page, out of all that is around it.
  const isOnTop = (el: Element) => el.matches(":modal, :popover-open");
  // What is `around` an element, what it leaves of all it holds, and what of that is `shown` where
  // it is folded.
  const clipsAt = (
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect,
    held: Clips
  ) => {
    const clips = isOnTop(el) ? onPage : held;
    const around = clipOf(style, clips);
    const shown =
      style.display === "contents"
        ? clips
        : clipsIn(el, style, rect, around, clips);
    return { around, shown, within: isFolded(el, style) ? FOLDED : shown };
  };
  // Where an element's own styles have it painted.
  const ownLevelOf = (
    el: Element,
    style: CSSStyleDeclaration
  ): RecordedElement["level"] => {
    if (style.display === "contents") {
      return;
    }
    if (isOnTop(el)) {
      return "top";
    }
    const shapedBy = [style.clipPath, style.maskImage];
    if (shapedBy.some((by) => by !== "none") || isolates(el, style)) {
      const level = Number(style.zIndex) || 0;
      return level !== 0 && isLevelled(el, style) ? level : 0;
    }
    return style.position === "static" ? undefined : "auto";
  };
  // Whether an element stays in the window while the page moves under it. What is around it may
  // place what is `fixed`, which then moves with that.
  const isPinned = (el: Element, style: CSSStyleDeclaration) => {
    if (isOnTop(el)) {
      return true;
    }
    if (style.position !== "fixed") {
      return style.position === "sticky" && style.bottom !== "auto";
    }
    // A frame stands for the window; a build's body moves with the page.
    let at = el.parentElement;
    while (at && (isBuild || at !== root)) {
      if (holdsPlaced(getComputedStyle(at))) {
        return false;
      }
      at = at.parentElement;
    }
    return true;
  };
  // Where an element is painted in the `holder` it is recorded in, by its own styles and those of
  // what is between the two, which has no size and so no record.
  const levelOf = (
    el: Element,
    style: CSSStyleDeclaration,
    holder: Element | undefined
  ): Pick<RecordedElement, "level" | "passes" | "pinned"> => {
    if (el === root) {
      return {};
    }
    let level = ownLevelOf(el, style);
    let pinned = isPinned(el, style);
    let at = el.parentElement;
    while (at && at !== holder && at !== root) {
      const its = getComputedStyle(at);
      const around = ownLevelOf(at, its);
      pinned ||= isPinned(at, its);
      const isKept =
        level === "top" ||
        around === undefined ||
        (around === "auto" && level !== undefined);
      level = isKept ? level : around;
      at = at.parentElement;
    }
    const passes =
      level !== undefined && style.position === "static" && !holdsPlaced(style);
    return {
      ...(level !== undefined && { level }),
      ...(passes && { passes }),
      ...(pinned && { pinned }),
    };
  };

  const records: RecordedElement[] = [];

  // An element being read, with all that holds it, the outermost first.
  interface Holder {
    readonly around: Around;
    /** Its place among the records. */
    readonly at: number;
    readonly el: Element;
    hidden: Hidden;
    /** Whether it has a fill, or a shadow inside its box, that a picture can cover. */
    readonly isCoverable: boolean;
    /** Records it again, less what is hidden of it. */
    readonly read: (hidden: Hidden) => RecordedElement;
    /** Its record with nothing hidden. */
    readonly record: RecordedElement;
    readonly rect: DOMRect;
    readonly style: CSSStyleDeclaration;
  }
  const holders: Holder[] = [];
  const isCoverable = (
    el: Element,
    { fill }: RecordedElement,
    { boxShadow }: CSSStyleDeclaration
  ) => !isPage(el) && (fill !== undefined || boxShadow.includes("inset"));

  // What is seen of a box, and the boxes that cut its corners.
  interface Cut {
    readonly area: Shown;
    readonly cutters: readonly Omit<RoundBox, "isScrolled">[];
  }
  // A box as it is seen, the box of the holder inside its `lines`.
  const cutIn = (
    { around, el, rect, style }: Holder,
    { bottom, left, right, top }: Shown,
    lines: readonly [number, number, number, number] = [0, 0, 0, 0]
  ): Cut => ({
    area: cutBy({ bottom, left, right, top }, around),
    cutters: [
      { bottom, left, radii: radiiOf(el, style, rect, lines), right, top },
      ...(around.cutters ?? []),
    ],
  });

  // Whether its border hides all it is drawn over, on each side it has one.
  const isFramed = ({ style }: Holder) =>
    style.borderImageSource === "none" &&
    SIDES.every(
      (side) =>
        !(Number.parseFloat(style[`border${side}Width`]) > 0) ||
        (style[`border${side}Style`] === "solid" &&
          colourOf(style[`border${side}Color`])?.length === 7)
    );
  const isPadded = (style: CSSStyleDeclaration) =>
    SIDES.some((side) => Number.parseFloat(style[`padding${side}`]) > 0);

  // A picture that leaves none of its place empty.
  interface Cover extends Cut {
    /** The images its element's background draws over it; undefined where it is no part of that. */
    readonly above?: string;
    /** Its file's address; empty while it is not there to be seen. */
    readonly file: string;
  }

  const opaque = new Set(options.opaque);

  // The photo an image element draws over what is behind it.
  const coverOfImage = (
    holder: Holder,
    el: HTMLImageElement
  ): Cover | undefined => {
    const { rect, style } = holder;
    const { high, lines, room, wide } = roomOf(style, rect);
    const isToEdge = isFramed(holder) && !isPadded(style);
    const isLoaded = el.complete && el.naturalWidth > 0;
    const isFull = isLoaded
      ? isOverAll(el, style, wide, high)
      : ["cover", "fill"].includes(style.objectFit);
    return isFull
      ? {
          ...(isToEdge ? cutIn(holder, rect) : cutIn(holder, room, lines)),
          file: isLoaded ? el.currentSrc || el.src : "",
        }
      : undefined;
  };

  // Whether the image `at` its place in a background leaves none of an `area` empty. Of a file whose
  // ratio is not known one fitted inside the area may, and one that covers it does where it is moved.
  const isLaidOverAll = (
    style: CSSStyleDeclaration,
    { address, at }: { address: string; at: number },
    area: Size
  ) => {
    const image = { address, as: "background", at } as const;
    if (laidIn(style, image, area) !== "all") {
      return false;
    }
    const said = (all: string) => {
      const list = listOf(all);
      return (list[at % list.length] ?? "").trim();
    };
    // Any share of what is left of an image larger than its area keeps it over all of that.
    const isWithin = (part: string) => {
      const share = Number.parseFloat(part);
      return part.endsWith("%")
        ? share >= 0 && share <= 100
        : ["0px", "bottom", "left", "right", "top"].includes(part);
    };
    const size = said(style.backgroundSize);
    return (
      drawnAs(size, naturalAt(address), area) !== "cover" ||
      ["repeat", "round"].includes(said(style.backgroundRepeat)) ||
      (size === "cover" &&
        partsOf(said(style.backgroundPosition)).every(isWithin))
    );
  };

  // The photo an element's background draws over its own fill and what is behind it.
  const coverOfBackground = (holder: Holder): Cover | undefined => {
    const { rect, style } = holder;
    if (
      !style.backgroundImage.includes("url(") ||
      ["content", "text"].some((box) => style.backgroundClip.includes(box)) ||
      style.backgroundOrigin.includes("content") ||
      style.backgroundBlendMode.replaceAll(/normal|[, ]/g, "") !== ""
    ) {
      return;
    }
    const area = areaOf(style, "background", {
      height: rect.height / scale,
      width: rect.width / scale,
    });
    const images = listOf(style.backgroundImage);
    for (const [at, image] of images.entries()) {
      const [file] = addressesIn(image);
      if (
        file !== undefined &&
        isLaidOverAll(style, { address: file, at }, area)
      ) {
        return {
          ...(isFramed(holder)
            ? cutIn(holder, rect)
            : cutIn(holder, insideBorder(style, rect), bordersOn(style))),
          above: images.slice(0, at).join(", "),
          file,
        };
      }
    }
  };

  // Where what is behind a picture in `holder` would be seen but for it: its box, less a border that
  // hides it already.
  const backOf = (holder: Holder) =>
    isFramed(holder)
      ? cutIn(
          holder,
          insideBorder(holder.style, holder.rect),
          bordersOn(holder.style)
        )
      : cutIn(holder, holder.rect);

  // How round the corners of `area` are cut by `cutters`, in the window's pixels.
  const roundsOf = (area: Shown, cutters: Cut["cutters"]) =>
    [0, 1, 2, 3].map((at) =>
      Math.max(
        0,
        ...cutters.map(({ radii, ...box }) => {
          const across = [0, 3].includes(at)
            ? area.left - box.left
            : box.right - area.right;
          const down = at < 2 ? area.top - box.top : box.bottom - area.bottom;
          return roundedBy(radii[at] ?? 0, across, down).radius;
        })
      )
    );
  // How much rounder a picture may be than what is behind it, whose corners then hardly show.
  const ROUNDER = 2;
  const isCovered = (holder: Holder, cover: Cover) => {
    const { area, cutters } = backOf(holder);
    const near = 0.5 * scale;
    if (
      cover.area.left > area.left + near ||
      cover.area.top > area.top + near ||
      cover.area.right < area.right - near ||
      cover.area.bottom < area.bottom - near
    ) {
      return false;
    }
    if (cover.cutters.every(({ radii }) => radii.every((r) => r === 0))) {
      return true;
    }
    const own = roundsOf(area, cutters);
    return roundsOf(area, cover.cutters).every(
      (radius, at) => radius <= (own[at] ?? 0) + ROUNDER * scale
    );
  };

  // Whether what an element holds is seen through it, or elsewhere than its box says.
  const isSeenThrough = (el: Element, style: CSSStyleDeclaration) => {
    animated ??= animatedNow();
    return (
      Number(style.opacity) < 1 ||
      style.mixBlendMode !== "normal" ||
      ["blur", "opacity", "url"].some((name) => style.filter.includes(name)) ||
      style.clipPath !== "none" ||
      (style.clip !== "auto" &&
        ["absolute", "fixed"].includes(style.position)) ||
      style.maskImage !== "none" ||
      isAskew(style) ||
      animated.has(el)
    );
  };

  // Says what of the looks of `holder` lies `behind` a picture that may be clear in parts, one in its
  // own background under the images `above`.
  const markBehind = ({ at }: Holder, above: string | undefined) => {
    const record = records[at] as RecordedElement;
    const isOwn = above !== undefined;
    const behind = [
      ...(record.fill === undefined || above ? [] : (["fill"] as const)),
      ...(isOwn || record.ring?.side !== "inside" ? [] : (["ring"] as const)),
    ];
    const hasHalo = !isOwn && record.halo?.side === "inside";
    if (behind.length > 0 || hasHalo) {
      records[at] = {
        ...record,
        ...(behind.length > 0 ? { behind } : {}),
        ...(hasHalo ? { halo: { ...record.halo, unsure: true } } : {}),
      };
    }
  };

  // What is `left` of an element's record, with what a picture hides of the `whole`.
  const withCovered = (left: RecordedElement, whole: RecordedElement) => {
    const { fill, ring } = whole;
    const covered = {
      ...(fill === undefined || left.fill === fill ? {} : { fill }),
      ...(ring?.side !== "inside" || left.ring ? {} : { ring }),
    };
    return Object.keys(covered).length > 0 ? { ...left, covered } : left;
  };

  // Records `holder` again without what an opaque picture hides of it. One in its own background,
  // under the images `above`, is under its shadows too.
  const hide = (holder: Holder, above: string | undefined) => {
    const { at, hidden, record, style } = holder;
    const isOwn = above !== undefined;
    const isFilled =
      hidden.images === undefined &&
      (isPainted(style) || record.fill !== undefined);
    const isLined =
      !(isOwn || hidden.lines) && style.boxShadow.includes("inset");
    if (isFilled || isLined) {
      holder.hidden = {
        images: above ?? "",
        ...(isLined || hidden.lines ? { lines: true } : {}),
      };
      records[at] = withCovered(holder.read(holder.hidden), holder.record);
    }
  };

  // A picture with the border of the `holder` it fills, which covers what is behind that box too.
  const withBorderOf = (holder: Holder, cover: Cover): Cover =>
    isFramed(holder) && bordersOn(holder.style).some(Boolean)
      ? { ...cover, ...cutIn(holder, holder.rect) }
      : cover;

  // The picture the last of `holders` draws, where it is seen and one of them has what it can cover.
  const lastCover = () => {
    const last = holders.at(-1);
    if (!(last && holders.some((holder) => holder.isCoverable))) {
      return;
    }
    const cover =
      last.el instanceof HTMLImageElement
        ? coverOfImage(last, last.el)
        : coverOfBackground(last);
    return cover && !isNone(cover.area) ? cover : undefined;
  };

  // Whether what it holds is drawn behind all that holds it: it is lowered as one layer.
  const isLowered = ({ el, style }: Holder) =>
    Number(style.zIndex) < 0 && isolates(el);

  // Leaves out or marks what the picture the last of `holders` draws covers, of it and of what holds
  // it.
  const readCovered = () => {
    let cover = lastCover();
    if (!cover) {
      return;
    }
    let { above } = cover;
    const leaveOutOrMark = opaque.has(cover.file) ? hide : markBehind;
    // Whether it is drawn behind all that holds it, up to the one that keeps it in itself.
    let isUnder = false;
    for (const holder of [...holders].reverse()) {
      const { el, style } = holder;
      isUnder &&= !isolates(el);
      if (isPage(el) || !(isUnder || isCovered(holder, cover))) {
        return;
      }
      if (!isUnder) {
        leaveOutOrMark(holder, above);
      }
      above = undefined;
      if (isSeenThrough(el, style)) {
        return;
      }
      cover = isUnder ? cover : withBorderOf(holder, cover);
      isUnder ||= isLowered(holder);
    }
  };
  const visit = (
    el: Element,
    parent: number,
    depth: number,
    held: Clips,
    faded: number
  ) => {
    const tag = el.tagName.toLowerCase();
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (records.length >= limit || isHidden(tag, style, rect)) {
      return;
    }
    noteResized(el, style);
    const opacity = faded * Number(style.opacity);
    const { around, shown, within } = clipsAt(el, style, rect, held);
    let here = parent;
    // A box with no width and no height draws nothing itself; one with either takes space.
    if ((rect.width > 0 || rect.height > 0) && style.display !== "contents") {
      const wording = wordingOf(el, style, around, within);
      const isUnseen = wording.unseen === "surely";
      const level = levelOf(el, style, holders.at(-1)?.el);
      const read = (hidden: Hidden): RecordedElement => ({
        ...recordOf(
          el,
          tag,
          style,
          rect,
          parent,
          depth,
          around,
          shown,
          isUnseen,
          hidden
        ),
        ...level,
        ...wording,
        ...endsOf(el, tag, style, rect, wording.words),
        ...seenIn(rect, around, opacity),
      });
      const record = read({});
      records.push(record);
      here = records.length - 1;
      holders.push({
        around,
        at: here,
        el,
        hidden: {},
        isCoverable: isCoverable(el, record, style),
        read,
        record,
        rect,
        style,
      });
      readCovered();
    }
    const inner = here === parent ? depth : depth + 1;
    for (const child of tag === "svg" ? [] : el.children) {
      // What is folded away leaves its summary.
      const isLeft = child.tagName === "SUMMARY";
      visit(child, here, inner, isLeft ? shown : within, opacity);
    }
    if (here !== parent) {
      holders.pop();
    }
  };
  if (root instanceof ShadowRoot) {
    for (const child of root.children) {
      visit(child, -1, 0, onPage, 1);
    }
  } else {
    visit(root, -1, 0, onPage, 1);
  }
  return records;
};
