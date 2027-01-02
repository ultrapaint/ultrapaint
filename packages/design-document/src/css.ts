/**
 * How a node looks, as CSS. A node's fields are given their meaning here once: `fill` and `hug`,
 * alignment on both axes, text styles, tokens. `declarationsOf` says it as declarations with
 * tokens kept by name, which a style system writes as classes (ADR 0013); `nodeStyle` is what
 * the renderer draws every node with, the same declarations with tokens as their variables.
 * Style objects are camelCased CSS properties with string values, which React and the DOM both
 * take.
 */

import type {
  DesignSystem,
  TextStyle,
} from "@ultrapaint/contracts/design-system";
import {
  BORDER_SIDES,
  type BoxBorder,
  type CrossAlign,
  type DesignNode,
  type Origin,
  type Padding,
  type Sides,
  type TextNode,
} from "@ultrapaint/contracts/document";
import type {
  Declarations,
  DeclaredValue,
} from "@ultrapaint/contracts/node-style";
import type { PageDefaults } from "@ultrapaint/contracts/pages";
import { lineHeightName } from "@ultrapaint/contracts/token-table";
import { CSS_SIDE, isBorderSides } from "./border.ts";
import { splitTop } from "./css-split.ts";
import { textStyleAt } from "./text-styles.ts";
import {
  isToken,
  makeTokenResolver,
  type TokenResolver,
  tokenName,
  tokenRef,
} from "./tokens.ts";
import { isPlaced } from "./tree.ts";

export type Style = Record<string, string>;

/**
 * How a parent lays out its children, which is what `fill` and `hug` are relative to: a group
 * stacks them as a block does and places those with a position (ADR 0009).
 */
export type ParentLayout = "row" | "column" | "group" | "block" | "free";

/**
 * Where a node sits, as much of its parent as its own size and place turn on. Plain values, so a
 * view is memoised by them.
 */
export interface ParentPlace {
  /** How the parent places its children across it (`crossAlign`); it stretches them left out. */
  readonly across?: CrossAlign | undefined;
  /** It is a row whose width follows its content, so a child's own width makes it wider. */
  readonly hugs?: boolean | undefined;
  /**
   * The parent's layout: a row, a column, a group, another block (an instance), or free (the root
   * of a render).
   */
  readonly parent: ParentLayout;
  /** Its height does not follow its content, so a child can be given a share of it. */
  readonly tall?: boolean | undefined;
  /** Its children run on over several lines, each with its own room across. */
  readonly wraps?: boolean | undefined;
}

export interface StyleContext extends ParentPlace {
  /**
   * The breakpoints that hold where the node is drawn or written, smallest first: a text style's
   * steps at them are laid over its own settings (ADR 0013). None, the base.
   */
  readonly holding?: readonly string[] | undefined;
  readonly resolver: TokenResolver;
  /**
   * How tall the screen is, which a page is at least as tall as: the window's (`100vh`) when
   * left out, as in the code; a frame's own height on the canvas.
   */
  readonly screen?: string | undefined;
  readonly textStyles: ReadonlyMap<string, TextStyle>;
  /**
   * What a viewport length (`100vh`, `50dvh`, `25vw`) is a share of: the window when left out, as
   * in the code; the frame (`frame`) on the canvas, where a page frame is the page's window and
   * not the editor's (ADR 0008), so `100vh` is drawn `100cqh`.
   */
  readonly viewport?: "frame" | undefined;
}

export const makeStyleContext = (
  ds: DesignSystem | null | undefined,
  parent: ParentLayout = "free"
): StyleContext => ({
  parent,
  resolver: makeTokenResolver(ds),
  textStyles: new Map((ds?.typography.styles ?? []).map((s) => [s.name, s])),
});

export const JUSTIFY: Record<string, string> = {
  around: "space-around",
  between: "space-between",
  center: "center",
  end: "flex-end",
  start: "flex-start",
};

export const ITEMS: Record<string, string> = {
  baseline: "baseline",
  center: "center",
  end: "flex-end",
  start: "flex-start",
  stretch: "stretch",
};

const TEXT_ALIGN: Record<string, string> = {
  center: "center",
  end: "right",
  start: "left",
};

/** The layout a node gives its children. */
export const layoutOf = (node: DesignNode): ParentLayout => {
  switch (node.type) {
    case "row":
      return "row";
    case "page":
      return node.direction === "row" ? "row" : "column";
    case "column":
      return "column";
    case "group":
      return "group";
    default:
      return "block";
  }
};

/** Whether a node's height is its own or its parent's, and does not follow its content. */
const isTall = (node: DesignNode, own: ParentPlace): boolean => {
  if (typeof node.height === "number") {
    return true;
  }
  const isStretched =
    node.height === "fill" ||
    (node.height === undefined &&
      (own.across === undefined || own.across === "stretch"));
  switch (own.parent) {
    case "row":
      // A margin that takes the free room leaves none to stretch into.
      return (
        isStretched &&
        !own.wraps &&
        !marginsAlong("height", node.margin).includes("auto")
      );
    case "column":
    case "group":
      return node.height === "fill" && own.tall === true;
    default:
      // A page that fills the screen; what holds anything else drawn on its own is not known.
      return node.type === "page" && node.height === "fill";
  }
};

/** Whether a node has a minimum or a maximum width of its own: `auto` and `none` are neither. */
const hasWidthLimit = ({ maxWidth, minWidth }: DesignNode): boolean =>
  (maxWidth !== undefined && maxWidth !== "none") ||
  (minWidth !== undefined && minWidth !== "auto");

/**
 * Whether a node is a row whose width follows its content, as far as where it sits says: one with
 * a minimum or a maximum of its own stops following it there.
 */
const isHuggingRow = (node: DesignNode, own: ParentPlace): boolean => {
  if (node.type !== "row" || hasWidthLimit(node)) {
    return false;
  }
  if (node.width !== undefined) {
    return node.width === "hug";
  }
  const isStretched = own.across === undefined || own.across === "stretch";
  return (
    own.parent === "row" ||
    (own.parent === "column" &&
      !(isStretched && !marginsAlong("width", node.margin).includes("auto")))
  );
};

/** Where a node's children sit, given where it sits itself (`own`). */
export const placeOf = (node: DesignNode, own: ParentPlace): ParentPlace => ({
  parent: layoutOf(node),
  ...("crossAlign" in node &&
    node.crossAlign !== undefined && { across: node.crossAlign }),
  ...(isHuggingRow(node, own) && { hugs: true }),
  ...(isTall(node, own) && { tall: true }),
  ...("wrap" in node && node.wrap && { wraps: true }),
});

interface Box {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Whether a node's children run side by side. A row and a column say so; a group or an
 * instance leaves it to its content (inline components flow in a line, a component lays out
 * what it is given as it likes), so it is read off where the first two children are drawn.
 */
export const runsInRow = (
  node: DesignNode,
  boxes: readonly (Box | null | undefined)[]
): boolean => {
  const layout = layoutOf(node);
  if (layout === "row" || layout === "column") {
    return layout === "row";
  }
  const [a, b] = boxes.filter((r): r is Box => Boolean(r));
  return a && b ? b.x >= a.x + a.width / 2 && b.y < a.y + a.height / 2 : false;
};

type Declared = Record<string, DeclaredValue>;

const BLUR_RE = /^blur\((.+)\)$/;

/**
 * The blur a backdrop filter declared says, `blur($blur-md)` → `$blur-md`; undefined for no blur
 * (`none`) or another filter.
 */
export const blurOfFilter = (filter: string): string | undefined => {
  const found: RegExpExecArray | null = BLUR_RE.exec(filter.trim());
  return found?.[1]?.trim();
};

/** The window's height, which a page in the code is at least as tall as (`min-h-screen`). */
const SCREEN_HEIGHT = "100vh";

/**
 * A page's minimum height: the screen's, or its own where that is taller, never less (ADR 0011).
 * A page's `minHeight` can raise it, never lower it: a minimum shorter than the screen would leave
 * the page short of the screen's bottom.
 */
const pageMinHeight = (node: DesignNode, ctx: StyleContext): DeclaredValue => {
  const screen = ctx.screen ?? SCREEN_HEIGHT;
  return node.minHeight === undefined
    ? screen
    : `max(${ctx.resolver.css(node.minHeight)}, ${screen})`;
};

/**
 * The height a page at the root of its render that fills its height is drawn at: the screen's,
 * where the context names one. The code says it as filling its parent (`h-full`), which in the
 * app is the window's height.
 */
const pageFillHeight = (
  node: DesignNode,
  ctx: StyleContext
): DeclaredValue | undefined =>
  node.type === "page" && ctx.parent === "free" && node.height === "fill"
    ? ctx.screen
    : undefined;

/**
 * A viewport unit, with the amount before it, in any case: `100vh`, `50dvh`, `-2.5svw`, `10VMIN`.
 * Not one inside a word, `$spacing-1.5vh` being a token's name, nor inside a file's path,
 * `url(...)` quoted or not, which the match keeps as it is.
 */
const VIEWPORT_UNIT_RE =
  /url\((?:"[^"]*"|'[^']*'|[^)]*)\)|(?<![\w$.-])(-?(?:\d+\.?\d*|\.\d+))[dls]?v(h|w|i|b|min|max)\b/gi;

/**
 * A value in the frame's units: each viewport unit as its container unit, `100dvh` → `100cqh`,
 * the frame being the page's window.
 */
const asFrameUnits = (value: DeclaredValue): DeclaredValue =>
  typeof value === "string"
    ? value.replace(VIEWPORT_UNIT_RE, (match, amount, axis: string) =>
        amount === undefined ? match : `${amount}cq${axis.toLowerCase()}`
      )
    : value;

const declarationsAsFrameUnits = (declarations: Declarations): Declarations =>
  Object.fromEntries(
    Object.entries(declarations).map(([property, value]) => [
      property,
      asFrameUnits(value),
    ])
  );

/** Padding or margin, on every side at once or side by side. */
const sidesDeclared = (
  property: "padding" | "margin",
  value: Padding
): Declared => {
  if (typeof value === "number" || typeof value === "string") {
    return { [property]: value };
  }
  const out: Declared = {};
  if (value.top !== undefined) {
    out[`${property}Top`] = value.top;
  }
  if (value.right !== undefined) {
    out[`${property}Right`] = value.right;
  }
  if (value.bottom !== undefined) {
    out[`${property}Bottom`] = value.bottom;
  }
  if (value.left !== undefined) {
    out[`${property}Left`] = value.left;
  }
  return out;
};

/** Padding or margin side by side, one value to four read as CSS reads them. */
export const sidesOf = (value: Padding): Sides => {
  if (typeof value === "number") {
    return { bottom: value, left: value, right: value, top: value };
  }
  if (typeof value === "string") {
    const [top = value, right = top, bottom = top, left = right] = splitTop(
      value,
      " "
    );
    return { bottom, left, right, top };
  }
  return value;
};

/** The two margins of a node along an axis. */
const marginsAlong = (
  axis: "width" | "height",
  margin: Padding | undefined
): DeclaredValue[] => {
  if (margin === undefined) {
    return [];
  }
  const { bottom, left, right, top } = sidesOf(margin);
  return (axis === "width" ? [left, right] : [top, bottom]).filter(
    (side) => side !== undefined
  );
};

/** The whole of a parent along an axis but for the node's own margins, as stretching leaves it. */
const wholeBut = (
  margins: readonly DeclaredValue[],
  resolver: TokenResolver
): string => {
  const pixels = margins
    .filter((m) => typeof m === "number")
    .reduce((sum, m) => sum + m, 0);
  // A zero without a unit, or a token's, takes nothing off, and no sum of lengths may hold one.
  const isZero = (m: string) =>
    Number(isToken(m) ? resolver.valueOf(tokenName(m)) : m) === 0;
  const off = [
    ...(pixels === 0 ? [] : [`${pixels}px`]),
    ...margins
      .filter((m) => typeof m === "string")
      .filter((m) => !isZero(m))
      .map(resolver.css),
  ];
  return off.length === 0 ? "100%" : `calc(${["100%", ...off].join(" - ")})`;
};

/**
 * How a node that fills or hugs is sized and placed across its row or column (ADR 0009): the
 * parent's `crossAlign` places it, and one that does not say, or stretches, starts a hugging
 * child at its start. A filling child stretches, which places it at the start where its maximum
 * stops it short: under a parent that centres it or aligns it to the end it is the parent's
 * whole width instead, bounded by that maximum, which leaves its place to the parent. It
 * stretches there too where the whole is not the room it has: in a row whose height follows its
 * content, in a parent that wraps, and beside a margin that takes the free room, or one above or
 * below that is a share of the parent's width, which no share of its height can take off.
 */
const acrossDeclared = (
  axis: "width" | "height",
  node: DesignNode,
  ctx: StyleContext
): Declared => {
  const { across, parent, tall, wraps } = ctx;
  if (node[axis] === "hug") {
    return {
      [axis]: "fit-content",
      ...((across === undefined || across === "stretch") && {
        alignSelf: "flex-start",
      }),
    };
  }
  const isBounded =
    (axis === "width" ? node.maxWidth : node.maxHeight) !== undefined;
  const margins = marginsAlong(axis, node.margin);
  const isOfWidth = (margin: DeclaredValue) =>
    typeof margin === "string" && ctx.resolver.css(margin).includes("%");
  return isBounded &&
    (across === "center" || across === "end") &&
    (parent === "column" || tall) &&
    !wraps &&
    !margins.includes("auto") &&
    !(axis === "height" && margins.some(isOfWidth))
    ? { [axis]: wholeBut(margins, ctx.resolver) }
    : { alignSelf: "stretch" };
};

/**
 * One axis of a node's size. Along the parent's main axis `fill` grows into the free room;
 * across it, the parent places it (`acrossDeclared`); in a group it is the whole width or height.
 */
const sizeDeclared = (
  axis: "width" | "height",
  node: DesignNode,
  ctx: StyleContext
): Declared => {
  const { parent } = ctx;
  const size = node[axis];
  if (size === undefined) {
    return {};
  }
  const main =
    (parent === "row" && axis === "width") ||
    (parent === "column" && axis === "height");
  if (typeof size === "number") {
    return main ? { [axis]: size, flexShrink: "0" } : { [axis]: size };
  }
  if (!main && (parent === "row" || parent === "column")) {
    return acrossDeclared(axis, node, ctx);
  }
  if (size === "hug") {
    return {
      [axis]: "fit-content",
      ...(main && { flexGrow: "0", flexShrink: "0" }),
    };
  }
  return main
    ? {
        flexBasis: "0%",
        flexGrow: "1",
        flexShrink: "1",
        [axis === "width" ? "minWidth" : "minHeight"]: "0",
      }
    : { [axis]: "100%" };
};

/**
 * How a node lays out its children: a stack's flex, a tinted image's block, a group holding a
 * placed child the box its children are placed in.
 */
const layoutDeclared = (node: DesignNode, ctx: StyleContext): Declared => {
  if (node.type === "group") {
    return node.children.some(isPlaced) ? { position: "relative" } : {};
  }
  if (node.type === "image") {
    // A span, which the reset leaves inline, unlike an image.
    return node.tint === undefined
      ? {}
      : { display: "block", maxWidth: "100%" };
  }
  if (node.type !== "page" && node.type !== "row" && node.type !== "column") {
    return {};
  }
  const out: Declared = {
    display: "flex",
    flexDirection: layoutOf(node) === "row" ? "row" : "column",
  };
  if (node.type === "page") {
    out.minHeight = pageMinHeight(node, ctx);
  }
  if (node.wrap) {
    out.flexWrap = "wrap";
  }
  if (node.align) {
    out.justifyContent = JUSTIFY[node.align] ?? "flex-start";
  }
  if (node.crossAlign) {
    out.alignItems = ITEMS[node.crossAlign] ?? "stretch";
  }
  if (node.gap !== undefined) {
    out.gap = node.gap;
  }
  return out;
};

/** A group's child with a position, at that point from the group's top left (ADR 0009). */
const placeDeclared = (node: DesignNode, parent: ParentLayout): Declared => {
  const out: Declared = {};
  if (parent === "group" && isPlaced(node)) {
    // In this order: a style system writes `absolute`, then where.
    out.position = "absolute";
    out.left = node.x ?? 0;
    out.top = node.y ?? 0;
  }
  return out;
};

/** Place, size and spacing fields every node shares. */
const boxDeclared = (node: DesignNode, ctx: StyleContext): Declared => {
  const { parent } = ctx;
  const fillHeight = pageFillHeight(node, ctx);
  const out: Declared = {
    ...placeDeclared(node, parent),
    ...sizeDeclared("width", node, ctx),
    ...(fillHeight === undefined
      ? sizeDeclared("height", node, ctx)
      : { height: fillHeight }),
  };
  if (node.minWidth !== undefined) {
    out.minWidth = node.minWidth;
  }
  if (node.maxWidth !== undefined) {
    out.maxWidth = node.maxWidth;
  }
  // A page's is the screen's at least (`pageMinHeight`).
  if (node.minHeight !== undefined && node.type !== "page") {
    out.minHeight = node.minHeight;
  }
  if (node.maxHeight !== undefined) {
    out.maxHeight = node.maxHeight;
  }
  if (node.padding !== undefined) {
    Object.assign(out, sidesDeclared("padding", node.padding));
  }
  if (node.margin !== undefined) {
    Object.assign(out, sidesDeclared("margin", node.margin));
  }
  if (node.order !== undefined) {
    out.order = String(node.order);
  }
  return out;
};

/**
 * Type settings: the text style first, with its steps at the breakpoints that hold (ADR 0013),
 * then what the node sets itself.
 */
const typeSettingsOf = (node: TextNode, ctx: StyleContext) => {
  const style = node.textStyle ? ctx.textStyles.get(node.textStyle) : undefined;
  const base = style && textStyleAt(style, ctx.holding ?? []);
  return {
    font: node.font ?? base?.font,
    lineHeight: node.lineHeight ?? base?.lineHeight,
    size: node.size ?? base?.size,
    tracking: node.tracking ?? base?.tracking,
    weight: node.weight ?? base?.weight,
  };
};

const lineHeightOf = (
  lineHeight: TextNode["lineHeight"],
  size: TextNode["size"]
): DeclaredValue | undefined => {
  if (lineHeight !== undefined) {
    // A bare number is a multiple of the font size, as in CSS, not pixels.
    return typeof lineHeight === "number" && lineHeight < 4
      ? String(lineHeight)
      : lineHeight;
  }
  // A Tailwind font size token brings the line height it is paired with.
  return size !== undefined && isToken(size)
    ? tokenRef(lineHeightName(tokenName(size)))
    : undefined;
};

const textDeclared = (node: TextNode, ctx: StyleContext): Declared => {
  const { font, lineHeight, size, tracking, weight } = typeSettingsOf(
    node,
    ctx
  );
  const out: Declared = {};
  if (font !== undefined) {
    out.fontFamily = font;
  }
  if (size !== undefined) {
    out.fontSize = size;
  }
  if (weight !== undefined) {
    out.fontWeight = typeof weight === "number" ? String(weight) : weight;
  }
  const leading = lineHeightOf(lineHeight, size);
  if (leading !== undefined) {
    out.lineHeight = leading;
  }
  if (tracking !== undefined) {
    out.letterSpacing = tracking;
  }
  if (node.color !== undefined) {
    out.color = node.color;
  }
  if (node.align) {
    out.textAlign = TEXT_ALIGN[node.align] ?? "left";
  }
  if (node.case !== undefined) {
    out.textTransform = TEXT_TRANSFORM[node.case] ?? "none";
  }
  return { ...out, ...linesDeclared(node) };
};

const TEXT_TRANSFORM: Record<string, string> = {
  lower: "lowercase",
  none: "none",
  upper: "uppercase",
};

/** A clamp to two lines or more, and what takes one away. */
const CLAMP = (lines: number) => ({
  display: "-webkit-box",
  overflow: "hidden",
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: String(lines),
});
const UNCLAMPED = {
  display: "block",
  overflow: "visible",
  WebkitBoxOrient: "horizontal",
  WebkitLineClamp: "unset",
};

/**
 * How a text's lines break and how many it takes. One line (`lines: 1`) wins over its text wrap and
 * over the line breaks its words hold; a hidden text is clamped to nothing, its `display: none`
 * left alone. White space agrees with the text wrap (`text-wrap` and `white-space` both set whether
 * lines wrap): the line breaks typed are kept as `pre-wrap`, or as `pre` for a text that never
 * wraps. Every line (`all`, written only at a breakpoint over a base that cuts) takes either cut
 * away: the clamp, and one line's white space and ellipsis.
 */
const linesDeclared = (node: TextNode): Declared => {
  if (node.lines === 1) {
    return {
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    };
  }
  const out: Declared = {};
  const nowrap = node.textWrap === "none";
  if (node.textWrap !== undefined) {
    out.textWrap = nowrap ? "nowrap" : node.textWrap;
  }
  if (node.text.includes("\n")) {
    // The canvas keeps every space typed (`baseStyle`); the code asks for the line breaks.
    out.whiteSpace = nowrap ? "pre" : "pre-wrap";
  } else if (node.lines === "all") {
    out.whiteSpace = nowrap ? "nowrap" : "normal";
  }
  if (node.hidden) {
    return out;
  }
  if (typeof node.lines === "number") {
    return { ...CLAMP(node.lines), ...out };
  }
  return node.lines === "all"
    ? { ...UNCLAMPED, ...out, textOverflow: "clip" }
    : out;
};

/** How a tinted image's file covers its box, as `fit` says of an image's pixels. */
const MASK_SIZE: Record<string, string> = {
  contain: "contain",
  cover: "cover",
  fill: "100% 100%",
};

/**
 * A box's blur behind it as a backdrop filter, its token kept by name: `blur($blur-md)`, a number
 * as pixels, and no blur (`0`, `none`) as `none`.
 */
const backdropFilterOf = (blur: string | number): string => {
  const text = typeof blur === "number" ? `${blur}px` : blur.trim();
  return text === "none" || Number.parseFloat(text) === 0
    ? "none"
    : `blur(${text})`;
};

/**
 * A border on every side as one, as it always was; side by side, each side it draws as its own
 * width, style and colour, so that a side left out draws nothing (ADR 0009).
 */
const borderDeclared = (border: BoxBorder): Declared => {
  const style = border.style ?? "solid";
  const out: Declared = {};
  if (!isBorderSides(border)) {
    // In this order: a style system writes the width, then the style, then the colour.
    out.borderWidth = border.width ?? 1;
    out.borderStyle = style;
    out.borderColor = border.color ?? "currentColor";
    return out;
  }
  for (const side of BORDER_SIDES) {
    const drawn = border[side];
    if (drawn !== undefined) {
      const name = `border${CSS_SIDE[side]}`;
      out[`${name}Width`] = drawn.width ?? 1;
      out[`${name}Style`] = style;
      out[`${name}Color`] = drawn.color ?? "currentColor";
    }
  }
  return out;
};

/** An origin as CSS, as Tailwind's `origin-*` utilities write it. */
export const ORIGIN_CSS: Readonly<Record<Origin, string>> = {
  bottom: "bottom",
  "bottom left": "0 100%",
  "bottom right": "100% 100%",
  center: "center",
  left: "0",
  right: "100%",
  top: "top",
  "top left": "0 0",
  "top right": "100% 0",
};

/**
 * Fill, border, corners, shadow, blur behind, opacity, a clip, and a turn or scale about an origin;
 * whether the node is shown at all.
 */
const appearanceDeclared = (node: DesignNode): Declared => {
  const out: Declared = paintDeclared(node);
  if (node.border) {
    Object.assign(out, borderDeclared(node.border));
  }
  if (node.shadow !== undefined) {
    out.boxShadow = node.shadow;
  }
  if (node.backdropBlur !== undefined) {
    out.backdropFilter = backdropFilterOf(node.backdropBlur);
  }
  if (node.opacity !== undefined) {
    out.opacity = String(node.opacity);
  }
  if (node.clip) {
    out.overflow = "hidden";
  }
  if (node.rotate !== undefined) {
    out.rotate = `${node.rotate}deg`;
  }
  if (node.scale !== undefined) {
    out.scale = String(node.scale);
  }
  if (node.origin !== undefined) {
    out.transformOrigin = ORIGIN_CSS[node.origin];
  }
  if (node.hidden) {
    out.display = "none";
  }
  return out;
};

/**
 * The box's fill and corners, and how an image fills it. A vector's fill paints its paths and its
 * radius rounds their corners (`vectorSvg`), so its box takes neither.
 */
const paintDeclared = (node: DesignNode): Declared => {
  const out: Declared = {};
  if (node.type === "vector") {
    return out;
  }
  const tint = node.type === "image" ? node.tint : undefined;
  // A tinted image is its shape filled with the tint: the file is the mask (`maskOf`).
  const fill = tint ?? node.fill;
  if (fill !== undefined) {
    out.background = fill;
  }
  if (node.radius !== undefined) {
    out.borderRadius = node.radius;
  }
  if (node.type === "image" && tint === undefined) {
    out.objectFit = node.fit ?? "cover";
  }
  if (node.type === "image" && tint !== undefined) {
    out.maskPosition = "center";
    out.maskRepeat = "no-repeat";
    out.maskSize = MASK_SIZE[node.fit ?? "contain"] ?? "contain";
  }
  return out;
};

/**
 * What a node's fields say of its look, as CSS declarations with tokens kept by name: the one
 * place the format's layout fields are given a meaning (`fill` and `hug` against the parent's
 * axis, alignment, a text style under the node's own settings, a tint). The canvas draws them
 * (`nodeStyle`) and a style system writes them as classes (`ClassWriter`). In the order the code
 * lists them: layout, size and spacing, type, then appearance. A viewport length is the frame's
 * where the context says the frame is the window.
 */
export const declarationsOf = (
  node: DesignNode,
  ctx: StyleContext
): Declarations => {
  const declarations: Declarations = {
    ...layoutDeclared(node, ctx),
    ...boxDeclared(node, ctx),
    ...(node.type === "text" ? textDeclared(node, ctx) : {}),
    ...appearanceDeclared(node),
  };
  return ctx.viewport === "frame"
    ? declarationsAsFrameUnits(declarations)
    : declarations;
};

/**
 * What the canvas draws a node with besides its declarations, which the code leaves to the
 * application: what a reset gives an element there (Tailwind's preflight: `border-box`, no margin
 * on a text, an image a block no wider than its box), a group's `div`, the pointer of the anchor a
 * link is written as, a text's spaces kept as typed, and a page as wide as its frame.
 */
export const baseStyle = (node: DesignNode): Style => {
  const style: Style = { boxSizing: "border-box" };
  if (node.link) {
    style.cursor = "pointer";
  }
  switch (node.type) {
    case "page":
      return { ...style, width: "100%" };
    case "group":
      return { ...style, display: "block" };
    case "text":
      // Its spaces as typed, wrapping as the text does.
      return {
        ...style,
        margin: "0",
        whiteSpace: node.textWrap === "none" ? "pre" : "pre-wrap",
      };
    case "image":
      return node.tint === undefined
        ? { ...style, display: "block", maxWidth: "100%" }
        : style;
    case "vector":
      // A stroke on the outline reaches past the box.
      return { ...style, display: "block", overflow: "visible" };
    default:
      return style;
  }
};

/** The style of what holds a canvas's pages: its defaults (`CanvasLayout.defaults`) as CSS. */
export const pageDefaultsStyle = (
  defaults: PageDefaults,
  ctx: Pick<StyleContext, "resolver">
): Style => {
  const { css } = ctx.resolver;
  const style: Style = {};
  if (defaults.fill !== undefined) {
    style.background = css(defaults.fill);
  }
  if (defaults.color !== undefined) {
    style.color = css(defaults.color);
  }
  if (defaults.font !== undefined) {
    style.fontFamily = css(defaults.font);
  }
  if (defaults.size !== undefined) {
    style.fontSize = css(defaults.size);
  }
  const leading = lineHeightOf(defaults.leading, defaults.size);
  if (leading !== undefined) {
    style.lineHeight = css(leading);
  }
  return style;
};

/**
 * A declaration as the canvas draws it: a token as its variable, a number as pixels, every token
 * of a fill, wherever in it, the token of each shadow of a shadow list, and a blur's token.
 */
const resolvedValue = (
  property: string,
  value: string | number,
  resolver: TokenResolver
): string => {
  switch (property) {
    case "background":
      return resolver.fill(value);
    case "boxShadow":
      return resolver.shadow(value);
    case "backdropFilter": {
      const blur = blurOfFilter(String(value));
      return blur === undefined ? String(value) : `blur(${resolver.css(blur)})`;
    }
    default:
      return resolver.css(value);
  }
};

const resolved = (declarations: Declarations, resolver: TokenResolver): Style =>
  Object.fromEntries(
    Object.entries(declarations).map(([property, value]) => [
      property,
      resolvedValue(property, value, resolver),
    ])
  );

/**
 * The inline style a node is drawn with: its declarations over what the canvas draws besides, a
 * backdrop filter under its `-webkit-` name too, as Tailwind writes it for Safari before 18.
 */
export const nodeStyle = (node: DesignNode, ctx: StyleContext): Style => {
  const style = resolved(declarationsOf(node, ctx), ctx.resolver);
  const filter: string | undefined = style.backdropFilter;
  return {
    ...baseStyle(node),
    ...style,
    ...(filter !== undefined && { WebkitBackdropFilter: filter }),
  };
};

/** The mask a tinted image is drawn with: its file, as a CSS image. */
export const maskOf = (url: string): Style => {
  const image = `url(${JSON.stringify(url)})`;
  return { maskImage: image, WebkitMaskImage: image };
};

/** The tag a node is drawn as. */
export const tagOf = (node: DesignNode): string => {
  if (node.type === "text") {
    return node.role === "heading"
      ? `h${Math.min(6, Math.max(1, node.level ?? 1))}`
      : "p";
  }
  if (node.type === "image") {
    return node.tint === undefined ? "img" : "span";
  }
  return node.type === "vector" ? "svg" : "div";
};
