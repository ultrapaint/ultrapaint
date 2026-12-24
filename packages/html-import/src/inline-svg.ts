/**
 * An inline SVG of pasted markup as vectors (ADR 0027): drawn at the size and in the paint the
 * page gives it, its style over its attributes and `currentColor` the colour of the text around
 * it. Pure, and reads the DOM it is given.
 */
import type { DesignNode, VectorNode } from "@ultrapaint/contracts/document";
import type { DeclaredValue } from "@ultrapaint/contracts/node-style";
import { toPx } from "@ultrapaint/contracts/token-value";
import { resolveFillTokens } from "@ultrapaint/design-document/fill";
import type { IdGenerator } from "@ultrapaint/design-document/ids";
import { importSvg } from "@ultrapaint/design-document/svg-import";
import type { ElementStyle } from "./element-style.ts";
import type { BoxFields } from "./fields.ts";

/** What a style says of a shape's paint, each with the attribute it stands over. */
const PAINTS = {
  fill: "fill",
  opacity: "opacity",
  stroke: "stroke",
  strokeWidth: "stroke-width",
} as const;
const AXES = ["width", "height"] as const;
const CURRENT_COLOR_RE = /currentcolor/gi;
const MIXED_RE = /^color-mix\(/;

export interface InlineSvg {
  /** The fields its style gives it as a box. */
  readonly box: BoxFields;
  /** The text settings around it with its own over them: its colour, and paint it inherits. */
  readonly settings: ElementStyle;
  /** Whether it has a class that is not read. */
  readonly unread: boolean;
}

interface Tools {
  /** A colour as the design system's token, where one holds it. */
  readonly colorOf: (color: DeclaredValue) => string;
  readonly next: IdGenerator;
  /** A shape's own style, what is not read of it counted. */
  readonly styleOf: (shape: Element) => ElementStyle;
}

/** Whether an SVG says anywhere what fills it; that a part of it is not filled says nothing. */
const saysFill = (svg: Element) =>
  svg.hasAttribute("fill") ||
  svg.querySelector("style, [fill]:not([fill='none']), [style*='fill']") !==
    null;

/** Writes the paint a style says as the shape's attributes. */
const paint = (
  shape: Element,
  style: ElementStyle,
  colorOf: Tools["colorOf"]
) => {
  for (const [property, attribute] of Object.entries(PAINTS)) {
    const value = style[property];
    if (value === undefined) {
      continue;
    }
    // Met here: the inline style is in `style`, over the classes.
    (shape as SVGElement).style.removeProperty(attribute);
    if (value === "inherit") {
      shape.removeAttribute(attribute);
    } else if (property === "strokeWidth") {
      shape.setAttribute(attribute, String(toPx(String(value)) ?? value));
    } else if (property === "opacity") {
      shape.setAttribute(attribute, String(value));
    } else {
      shape.setAttribute(attribute, value === "none" ? value : colorOf(value));
    }
  }
};

/** Writes the size its style says as its own; an axis left `auto` follows the other. */
const resize = (svg: Element, { box }: InlineSvg, own: ElementStyle) => {
  const [width, height] = AXES.map((axis) =>
    Number.parseFloat(svg.getAttribute(axis) ?? "")
  );
  const ratio = Number(width) / Number(height);
  for (const axis of AXES) {
    const said = box[axis];
    const other = box[axis === "width" ? "height" : "width"];
    if (typeof said === "number") {
      svg.setAttribute(axis, String(said));
    } else if (own[axis] === "auto" && typeof other === "number") {
      if (Number.isFinite(ratio) && ratio > 0) {
        const times = axis === "width" ? ratio : 1 / ratio;
        svg.setAttribute(axis, String(other * times));
      } else {
        svg.removeAttribute(axis);
      }
    }
  }
};

/** Paint with `currentColor` as the colour it stands for; mixed, a token is its variable. */
const inColor = (css: string, color: string | undefined) => {
  const said =
    color === undefined ? css : css.replace(CURRENT_COLOR_RE, () => color);
  return MIXED_RE.test(said)
    ? resolveFillTokens(said, (name) => `var(--${name})`)
    : said;
};

const recolored = <T extends Pick<VectorNode, "fill" | "stroke">>(
  drawn: T,
  color: string | undefined
): T => ({
  ...drawn,
  ...(drawn.fill === undefined ? {} : { fill: inColor(drawn.fill, color) }),
  ...(drawn.stroke === undefined
    ? {}
    : { stroke: inColor(drawn.stroke, color) }),
});

const colored = (node: DesignNode, color: string | undefined): DesignNode => {
  if (node.type === "group") {
    return {
      ...node,
      children: node.children.map((child) => colored(child, color)),
    };
  }
  return node.type === "vector"
    ? {
        ...recolored(node, color),
        ...(node.paths
          ? { paths: node.paths.map((path) => recolored(path, color)) }
          : {}),
      }
    : node;
};

/** The SVG as a vector, or a group of them; null where a vector cannot hold it. */
export const inlineSvg = (
  element: Element,
  inline: InlineSvg,
  { colorOf, next, styleOf }: Tools
): DesignNode | null => {
  const { box, settings, unread } = inline;
  const own = styleOf(element);
  const svg = element.cloneNode(true) as Element;
  // An icon with a class that is not read and no fill is nearly always filled by that class with
  // the text's colour: black, which it would start at, would hide it on a dark page.
  if (settings.fill === undefined && unread && !saysFill(svg)) {
    svg.setAttribute("fill", "currentColor");
  }
  for (const property of ["fill", "stroke", "strokeWidth"] as const) {
    if (own[property] === undefined && !svg.hasAttribute(PAINTS[property])) {
      paint(svg, { [property]: settings[property] }, colorOf);
    }
  }
  paint(svg, own, colorOf);
  if (own.opacity !== undefined) {
    // Its box has it.
    svg.removeAttribute("opacity");
  }
  // Classes its own `<style>` paints are `importSvg`'s to read.
  if (!svg.querySelector("style")) {
    for (const shape of svg.querySelectorAll("[class], [style]")) {
      paint(shape, styleOf(shape), colorOf);
    }
  }
  resize(svg, inline, own);
  const imported = importSvg(svg.outerHTML, next);
  if (!imported.ok) {
    return null;
  }
  const said = own.color === undefined ? svg.getAttribute("color") : null;
  const color = said ?? settings.color;
  const node = colored(
    imported.node,
    color === undefined || String(color).toLowerCase() === "currentcolor"
      ? undefined
      : colorOf(color)
  );
  if (node.type !== "vector") {
    return { ...box, ...node } as DesignNode;
  }
  // A vector's fill and radius are its paths', never its box's background and corners.
  const { fill: _, radius: __, ...around } = box;
  const fillsRoom = box.width === "fill" && box.height === "fill";
  return {
    ...around,
    ...node,
    ...(fillsRoom ? { height: "fill", width: "fill" } : {}),
  } as DesignNode;
};
