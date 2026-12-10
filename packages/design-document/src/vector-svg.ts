/**
 * A vector as SVG (ADR 0027): the `<svg>` the canvas draws, the code a design gives writes, and
 * a copy or a saved file holds. Its paint is CSS, a token as its variable; a path with no fill of
 * its own or the vector's is drawn in the text's colour. A stroke inside or outside the outline is
 * drawn twice as wide, clipped to the inside or masked to the outside.
 */
import type { VectorNode } from "@ultrapaint/contracts/document";
import { drawVector, writeViewBox } from "./vector-draw.ts";
import { num } from "./vector-path.ts";

/** An element of SVG, its attributes by their SVG names (`fill-rule`, `stroke-width`). */
export interface SvgElement {
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: readonly SvgElement[];
  readonly tag: string;
}

const el = (
  tag: string,
  attributes: Record<string, string | undefined>,
  children: readonly SvgElement[] = []
): SvgElement => ({
  attributes: Object.fromEntries(
    Object.entries(attributes).filter(
      (entry): entry is [string, string] => entry[1] !== undefined
    )
  ),
  children,
  tag,
});

/** CSS for a value: the token resolver's, or the value as it is. */
export type CssOf = (value: string | number) => string;

/**
 * The `<svg>` a vector draws, without its size: the box it sits in gives it that. Ids of clips
 * and masks start with `idPrefix`, the node's id unless a page draws it more than once.
 */
export const vectorSvg = (
  node: VectorNode,
  css: CssOf,
  idPrefix: string = node.id
): SvgElement => {
  const drawing = drawVector(node);
  const { viewBox } = drawing;
  const align = node.strokeAlign ?? "center";
  // Drawn stretched to its box, a stroke keeps its weight.
  const effect = drawing.inPixels ? undefined : "non-scaling-stroke";
  const defs: SvgElement[] = [];
  const shapes: SvgElement[] = [];
  const strokeLook = {
    "stroke-dasharray": node.strokeDash?.length
      ? node.strokeDash.map(num).join(" ")
      : undefined,
    "stroke-linecap": node.strokeCap,
    "stroke-linejoin": node.strokeJoin,
    "vector-effect": effect,
  };
  drawing.paths.forEach((path, i) => {
    const fill = path.fill === undefined ? "currentColor" : css(path.fill);
    const fillRule = path.fillRule === "evenodd" ? "evenodd" : undefined;
    const width = path.strokeWidth ?? 1;
    const stroked =
      path.stroke !== undefined && path.stroke !== "none" && width > 0;
    if (!stroked || align === "center") {
      shapes.push(
        el("path", {
          d: path.d,
          fill,
          "fill-rule": fillRule,
          ...(stroked
            ? {
                ...strokeLook,
                stroke: css(path.stroke as string),
                "stroke-width": num(width),
              }
            : {}),
        })
      );
      return;
    }
    shapes.push(el("path", { d: path.d, fill, "fill-rule": fillRule }));
    const id = `${idPrefix}-${align === "inside" ? "in" : "out"}-${i}`;
    const outline = { d: path.d, "fill-rule": fillRule };
    if (align === "inside") {
      defs.push(el("clipPath", { id }, [el("path", outline)]));
    } else {
      const reach = {
        height: num(viewBox.height + width * 4),
        width: num(viewBox.width + width * 4),
        x: num(viewBox.x - width * 2),
        y: num(viewBox.y - width * 2),
      };
      defs.push(
        el("mask", { id, maskUnits: "userSpaceOnUse", ...reach }, [
          el("rect", { fill: "white", ...reach }),
          el("path", { ...outline, fill: "black" }),
        ])
      );
    }
    shapes.push(
      el("path", {
        d: path.d,
        fill: "none",
        ...strokeLook,
        [align === "inside" ? "clip-path" : "mask"]: `url(#${id})`,
        stroke: css(path.stroke as string),
        "stroke-width": num(width * 2),
      })
    );
  });
  return el(
    "svg",
    {
      // A stroke on the outline reaches past the box.
      overflow: "visible",
      preserveAspectRatio: drawing.inPixels ? undefined : "none",
      viewBox: writeViewBox(viewBox),
    },
    defs.length > 0 ? [el("defs", {}, defs), ...shapes] : shapes
  );
};

const escapeAttribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");

const write = (e: SvgElement, pad: string): string => {
  const attributes = Object.entries(e.attributes)
    .map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`)
    .join("");
  if (e.children.length === 0) {
    return `${pad}<${e.tag}${attributes}/>`;
  }
  const inner = e.children.map((c) => write(c, `${pad}  `)).join("\n");
  return `${pad}<${e.tag}${attributes}>\n${inner}\n${pad}</${e.tag}>`;
};

/**
 * A vector as a file of SVG: its size, its namespace, and its paint as values, a token as its
 * variable with the design system's value behind it.
 */
export const vectorSvgFile = (
  node: VectorNode,
  size: { readonly height: number; readonly width: number },
  css: CssOf
): string => {
  const svg = vectorSvg(node, css);
  const { overflow: _overflow, ...attributes } = svg.attributes;
  return write(
    {
      ...svg,
      attributes: {
        fill: "none",
        height: num(size.height),
        width: num(size.width),
        xmlns: "http://www.w3.org/2000/svg",
        ...attributes,
      },
    },
    ""
  );
};
