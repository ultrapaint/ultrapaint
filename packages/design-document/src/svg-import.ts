/**
 * SVG markup read into vectors (ADR 0027): its paths, rectangles, circles, ellipses, lines,
 * polylines and polygons, through its groups and their transforms, each with its paint. Markup that
 * holds what a vector cannot draw (text, filters, gradients, masks, pictures) is refused with the
 * reason, and stays a picture.
 */
import type {
  DesignNode,
  FillRule,
  StrokeCap,
  StrokeJoin,
  VectorNode,
  VectorPath,
} from "@ultrapaint/contracts/document";
import { parseViewBox, writeViewBox } from "./vector-draw.ts";
import {
  type Box,
  boundsOf,
  mapPath,
  PathDataError,
  type Point,
  parsePath,
  type Subpath,
  writePath,
} from "./vector-path.ts";

interface Element {
  readonly attrs: Readonly<Partial<Record<string, string>>>;
  readonly children: Element[];
  readonly name: string;
  /** The text inside, kept for `<style>` only. */
  text: string;
}

export type SvgImport =
  | { readonly node: DesignNode; readonly ok: true }
  | { readonly ok: false; readonly reason: string };

/** Whether text is SVG markup: what a paste turns into a vector. */
export const isSvgMarkup = (text: string): boolean => SVG_START.test(text);

const SVG_START =
  /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i;
const SVG_PREFIX = /^svg:/;
const LENGTH = /^\s*[+-]?[\d.]+(e[+-]?\d+)?(px)?\s*$/i;
const CLASS_SELECTOR = /^\s*\.([\w-]+)\s*$/;
const COMMENT = /\/\*[\s\S]*?\*\//g;
const RULE = /([^{}]+)\{([^}]*)\}/g;
const SPACES = /\s+/;

const ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  quot: '"',
};

const decode = (value: string) =>
  value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    }
    if (code.startsWith("#")) {
      return String.fromCodePoint(Number(code.slice(1)));
    }
    return ENTITIES[code] ?? whole;
  });

const TAG =
  /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Comments, CDATA, processing instructions and doctypes, by how each opens and closes. */
const SPECIAL: readonly (readonly [string, string])[] = [
  ["<!--", "-->"],
  ["<![CDATA[", "]]>"],
  ["<?", ">"],
  ["<!", ">"],
];

/** Where a special part starting at `lt` ends, and the text it holds when it is CDATA. */
const skipSpecial = (markup: string, lt: number) => {
  for (const [open, close] of SPECIAL) {
    if (markup.startsWith(open, lt)) {
      const found = markup.indexOf(close, lt + open.length);
      const stop = found < 0 ? markup.length : found;
      return {
        end: found < 0 ? markup.length : found + close.length,
        text: open === "<![CDATA[" ? markup.slice(lt + open.length, stop) : "",
      };
    }
  }
  return null;
};

const readAttrs = (raw: string) => {
  const attrs: Record<string, string> = {};
  for (const a of raw.matchAll(ATTR)) {
    attrs[a[1] ?? ""] = decode(a[2] ?? a[3] ?? "");
  }
  return attrs;
};

/** The markup as a tree of elements, from its `<svg>`; null when it does not read. */
const parseXml = (markup: string): Element | null => {
  const root: Element = { attrs: {}, children: [], name: "#root", text: "" };
  const stack: Element[] = [root];
  let at = 0;
  for (let lt = markup.indexOf("<"); lt >= 0; lt = markup.indexOf("<", at)) {
    const open = stack.at(-1) as Element;
    const special = skipSpecial(markup, lt);
    open.text += markup.slice(at, lt) + (special?.text ?? "");
    if (special) {
      at = special.end;
      continue;
    }
    TAG.lastIndex = lt;
    const match: RegExpExecArray | null = TAG.exec(markup);
    if (match === null) {
      return null;
    }
    at = TAG.lastIndex;
    const [, closing, name = "", attrs = "", selfClosing] = match;
    if (closing) {
      stack.pop();
      if (stack.length === 0) {
        return null;
      }
      continue;
    }
    const element: Element = {
      attrs: readAttrs(attrs),
      children: [],
      name: name.replace(SVG_PREFIX, ""),
      text: "",
    };
    open.children.push(element);
    if (!selfClosing) {
      stack.push(element);
    }
  }
  return root.children.find((e) => e.name === "svg") ?? null;
};

/** What a vector cannot hold, by the element that brings it. */
const REFUSED: Record<string, string> = {
  feGaussianBlur: "filters",
  filter: "filters",
  foreignObject: "embedded content",
  image: "embedded pictures",
  linearGradient: "gradients",
  mask: "masks",
  pattern: "patterns",
  radialGradient: "gradients",
  text: "text",
  textPath: "text",
  tspan: "text",
  use: "shapes drawn by reference",
};

const refusalOf = (svg: Element): string | null => {
  const reasons = new Set<string>();
  const visit = (e: Element) => {
    const reason = REFUSED[e.name];
    if (reason) {
      reasons.add(reason);
    }
    if (e.attrs.filter && e.attrs.filter !== "none") {
      reasons.add("filters");
    }
    if (e.attrs.mask && e.attrs.mask !== "none") {
      reasons.add("masks");
    }
    for (const key of ["fill", "stroke"]) {
      if (e.attrs[key]?.startsWith("url(")) {
        reasons.add("gradients");
      }
    }
    for (const child of e.children) {
      visit(child);
    }
  };
  visit(svg);
  return reasons.size > 0 ? [...reasons].join(", ") : null;
};

type Matrix = readonly [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

const numbersIn = (s: string) =>
  (s.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? []).map(Number);

/** An SVG `transform` as one matrix. */
const parseTransform = (value: string | undefined): Matrix => {
  let m = IDENTITY;
  for (const [, fn = "", args = ""] of (value ?? "").matchAll(
    /(\w+)\s*\(([^)]*)\)/g
  )) {
    const n = numbersIn(args);
    const [a = 0, b, c] = n;
    const rad = (deg: number) => (deg * Math.PI) / 180;
    let t: Matrix = IDENTITY;
    switch (fn) {
      case "matrix":
        t = [a, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1, n[4] ?? 0, n[5] ?? 0];
        break;
      case "translate":
        t = [1, 0, 0, 1, a, b ?? 0];
        break;
      case "scale":
        t = [a, 0, 0, b ?? a, 0, 0];
        break;
      case "rotate": {
        const cos = Math.cos(rad(a));
        const sin = Math.sin(rad(a));
        const r: Matrix = [cos, sin, -sin, cos, 0, 0];
        t =
          b === undefined
            ? r
            : multiply(multiply([1, 0, 0, 1, b, c ?? 0], r), [
                1,
                0,
                0,
                1,
                -b,
                -(c ?? 0),
              ]);
        break;
      }
      case "skewX":
        t = [1, 0, Math.tan(rad(a)), 1, 0, 0];
        break;
      case "skewY":
        t = [1, Math.tan(rad(a)), 0, 1, 0, 0];
        break;
      default:
        break;
    }
    m = multiply(m, t);
  }
  return m;
};

const apply =
  (m: Matrix) =>
  (p: Point): Point => ({
    x: m[0] * p.x + m[2] * p.y + m[4],
    y: m[1] * p.x + m[3] * p.y + m[5],
  });

/** A length in user units: `12`, `12px`; a percentage or another unit reads as absent. */
const length = (value: string | undefined): number | undefined => {
  if (value === undefined || !LENGTH.test(value)) {
    return undefined;
  }
  return Number.parseFloat(value);
};

type Attrs = Element["attrs"];

const lengthOr = (value: string | undefined, fallback = 0) =>
  length(value) ?? fallback;

const rectData = (a: Attrs): string | null => {
  const x = lengthOr(a.x);
  const y = lengthOr(a.y);
  const w = lengthOr(a.width);
  const h = lengthOr(a.height);
  if (w <= 0 || h <= 0) {
    return null;
  }
  const rxIn = length(a.rx);
  const ryIn = length(a.ry);
  const rx = Math.min(rxIn ?? ryIn ?? 0, w / 2);
  const ry = Math.min(ryIn ?? rx, h / 2);
  if (rx <= 0 || ry <= 0) {
    return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  }
  const arc = `A${rx} ${ry} 0 0 1`;
  return `M${x + rx} ${y}H${x + w - rx}${arc} ${x + w} ${y + ry}V${y + h - ry}${arc} ${x + w - rx} ${y + h}H${x + rx}${arc} ${x} ${y + h - ry}V${y + ry}${arc} ${x + rx} ${y}Z`;
};

const ellipseData = (a: Attrs, circle: boolean): string | null => {
  const cx = lengthOr(a.cx);
  const cy = lengthOr(a.cy);
  const rx = lengthOr(circle ? a.r : a.rx);
  const ry = lengthOr(circle ? a.r : a.ry);
  if (rx <= 0 || ry <= 0) {
    return null;
  }
  return `M${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}Z`;
};

const polyData = (a: Attrs, closed: boolean): string | null => {
  const pts = numbersIn(a.points ?? "");
  if (pts.length < 4) {
    return null;
  }
  let d = `M${pts[0]} ${pts[1]}`;
  for (let i = 2; i + 1 < pts.length; i += 2) {
    d += `L${pts[i]} ${pts[i + 1]}`;
  }
  return closed ? `${d}Z` : d;
};

/** The path data an element draws, in its own coordinates; null when it draws nothing. */
const dataOf = (e: Element): string | null => {
  const a = e.attrs;
  switch (e.name) {
    case "path":
      return a.d ?? null;
    case "rect":
      return rectData(a);
    case "circle":
    case "ellipse":
      return ellipseData(a, e.name === "circle");
    case "line":
      return `M${lengthOr(a.x1)} ${lengthOr(a.y1)}L${lengthOr(a.x2)} ${lengthOr(a.y2)}`;
    case "polyline":
    case "polygon":
      return polyData(a, e.name === "polygon");
    default:
      return null;
  }
};

/** Paint as it is inherited down the tree. */
interface Paint {
  readonly fill: string;
  readonly fillOpacity: number;
  readonly fillRule: FillRule;
  readonly opacity: number;
  readonly stroke: string;
  readonly strokeCap: string | undefined;
  readonly strokeDash: string | undefined;
  readonly strokeJoin: string | undefined;
  readonly strokeOpacity: number;
  readonly strokeWidth: number;
}

const PAINT: Paint = {
  fill: "#000000",
  fillOpacity: 1,
  fillRule: "nonzero",
  opacity: 1,
  stroke: "none",
  strokeCap: undefined,
  strokeDash: undefined,
  strokeJoin: undefined,
  strokeOpacity: 1,
  strokeWidth: 1,
};

/** `.a { fill: #000 }` rules of a `<style>`, by class. */
const classRules = (svg: Element): Map<string, Record<string, string>> => {
  const rules = new Map<string, Record<string, string>>();
  const visit = (e: Element) => {
    if (e.name === "style") {
      const css = e.text.replace(COMMENT, "");
      for (const [, selectors = "", body = ""] of css.matchAll(RULE)) {
        const decls = declarations(body);
        for (const selector of selectors.split(",")) {
          const cls = selector.match(CLASS_SELECTOR)?.[1];
          if (cls) {
            rules.set(cls, { ...rules.get(cls), ...decls });
          }
        }
      }
    }
    for (const child of e.children) {
      visit(child);
    }
  };
  visit(svg);
  return rules;
};

const declarations = (style: string): Record<string, string> =>
  Object.fromEntries(
    style
      .split(";")
      .map((d) => d.split(":").map((s) => s.trim()))
      .filter(
        (pair): pair is [string, string] => pair.length === 2 && pair[0] !== ""
      )
  );

const opacityOf = (value: string | undefined, fallback: number) => {
  if (value === undefined) {
    return fallback;
  }
  const v = value.trim().endsWith("%")
    ? Number.parseFloat(value) / 100
    : Number(value);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
};

/** The element's paint: its attributes, its classes' rules and its style over what it inherits. */
const paintOf = (
  e: Element,
  inherited: Paint,
  rules: Map<string, Record<string, string>>
): Paint => {
  const own: Partial<Record<string, string>> = { ...e.attrs };
  for (const cls of (e.attrs.class ?? "").split(SPACES)) {
    Object.assign(own, rules.get(cls));
  }
  Object.assign(own, declarations(e.attrs.style ?? ""));
  const rule = own["fill-rule"];
  return {
    fill: own.fill ?? inherited.fill,
    fillOpacity: opacityOf(own["fill-opacity"], inherited.fillOpacity),
    fillRule:
      rule === "evenodd" || rule === "nonzero" ? rule : inherited.fillRule,
    // Opacity is not inherited but multiplies down the tree.
    opacity: inherited.opacity * opacityOf(own.opacity, 1),
    stroke: own.stroke ?? inherited.stroke,
    strokeCap: own["stroke-linecap"] ?? inherited.strokeCap,
    strokeDash: own["stroke-dasharray"] ?? inherited.strokeDash,
    strokeJoin: own["stroke-linejoin"] ?? inherited.strokeJoin,
    strokeOpacity: opacityOf(own["stroke-opacity"], inherited.strokeOpacity),
    strokeWidth: length(own["stroke-width"]) ?? inherited.strokeWidth,
  };
};

/** A colour with an opacity laid over it, as CSS. */
const withOpacity = (colour: string, opacity: number) => {
  if (opacity >= 0.999 || colour === "none") {
    return colour;
  }
  const pct = Math.round(opacity * 1000) / 10;
  return `color-mix(in srgb, ${colour} ${pct}%, transparent)`;
};

interface Drawn {
  readonly paint: Paint;
  readonly scale: number;
  readonly subpaths: Subpath[];
}

/** The shapes under an element in the svg's own coordinates, each with its paint. */
const collect = (
  e: Element,
  m: Matrix,
  paint: Paint,
  rules: Map<string, Record<string, string>>,
  out: Drawn[]
) => {
  if (
    [
      "defs",
      "clipPath",
      "title",
      "desc",
      "metadata",
      "style",
      "symbol",
      "marker",
    ].includes(e.name) ||
    e.attrs.display === "none" ||
    e.attrs.visibility === "hidden"
  ) {
    return;
  }
  const matrix = multiply(m, parseTransform(e.attrs.transform));
  const own = paintOf(e, paint, rules);
  const d = dataOf(e);
  if (d !== null) {
    const subpaths = mapPath(parsePath(d), apply(matrix));
    if (subpaths.length > 0) {
      out.push({
        paint: own,
        scale: Math.sqrt(
          Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2])
        ),
        subpaths,
      });
    }
  }
  for (const child of e.children) {
    collect(child, matrix, own, rules, out);
  }
};

const capOf = (v: string | undefined): StrokeCap | undefined =>
  v === "butt" || v === "round" || v === "square" ? v : undefined;
const joinOf = (v: string | undefined): StrokeJoin | undefined =>
  v === "miter" || v === "round" || v === "bevel" ? v : undefined;

/** Paths of the drawn shapes, each with its paint, in the space given by `from`. */
const pathsOf = (
  drawn: readonly Drawn[],
  from: (p: Point) => Point
): VectorPath[] =>
  drawn.map((s) => {
    const fill = withOpacity(
      s.paint.fill,
      s.paint.fillOpacity * s.paint.opacity
    );
    const stroked = s.paint.stroke !== "none" && s.paint.strokeWidth > 0;
    return {
      d: writePath(mapPath(s.subpaths, from)),
      fill,
      ...(s.paint.fillRule === "evenodd"
        ? { fillRule: "evenodd" as const }
        : {}),
      ...(stroked
        ? {
            stroke: withOpacity(
              s.paint.stroke,
              s.paint.strokeOpacity * s.paint.opacity
            ),
            strokeWidth:
              Math.round(s.paint.strokeWidth * s.scale * 1000) / 1000,
          }
        : {}),
    };
  });

/** Paint every path shares, moved onto the vector; a path keeps only what is its own. Caps,
 * joins and dashes, which a path cannot hold, are taken from the first stroked shape. */
const hoist = (
  paths: readonly VectorPath[],
  first: Drawn | undefined
): Partial<VectorNode> & { paths: VectorPath[] } => {
  const shared = <K extends "fill" | "stroke" | "strokeWidth">(key: K) => {
    const values = new Set(paths.map((p) => p[key]));
    return values.size === 1 ? paths[0]?.[key] : undefined;
  };
  const fill = shared("fill");
  const stroke = shared("stroke");
  const strokeWidth = shared("strokeWidth");
  const dash = first?.paint.strokeDash;
  return {
    ...(fill === undefined ? {} : { fill }),
    ...(stroke === undefined ? {} : { stroke }),
    ...(strokeWidth === undefined ? {} : { strokeWidth }),
    ...(stroke !== undefined || paths.some((p) => p.stroke)
      ? {
          ...(capOf(first?.paint.strokeCap)
            ? { strokeCap: capOf(first?.paint.strokeCap) }
            : {}),
          ...(joinOf(first?.paint.strokeJoin)
            ? { strokeJoin: joinOf(first?.paint.strokeJoin) }
            : {}),
          ...(dash && dash !== "none" ? { strokeDash: numbersIn(dash) } : {}),
        }
      : {}),
    paths: paths.map((p) => {
      const { fill: f, stroke: s, strokeWidth: w, ...rest } = p;
      return {
        ...rest,
        ...(fill === undefined ? { fill: f } : {}),
        ...(stroke === undefined && s !== undefined ? { stroke: s } : {}),
        ...(strokeWidth === undefined && w !== undefined
          ? { strokeWidth: w }
          : {}),
      };
    }),
  };
};

const round = (v: number) => Math.round(v * 1000) / 1000;

/** The shapes drawn, as the vectors they make: each top-level group one of its own when there
 * are several, everything else together, first. Throws a `PathDataError`. */
const partsOf = (
  svg: Element,
  root: Paint,
  rules: Map<string, Record<string, string>>
): Drawn[][] => {
  const parts: Drawn[][] = [];
  const loose: Drawn[] = [];
  const split = svg.children.filter((c) => c.name === "g").length > 1;
  for (const child of svg.children) {
    const drawn: Drawn[] = [];
    collect(child, IDENTITY, root, rules, drawn);
    if (child.name === "g" && split) {
      parts.push(drawn);
    } else {
      loose.push(...drawn);
    }
  }
  return [loose, ...parts].filter((part) => part.length > 0);
};

/** The drawing with its strokes as heavy as at `scale` times its size, their dashes as long. */
export const scaleStrokes = (node: DesignNode, scale: number): DesignNode => {
  const scaled = <T extends Pick<VectorNode, "strokeWidth">>(drawn: T): T =>
    drawn.strokeWidth === undefined
      ? drawn
      : { ...drawn, strokeWidth: round(drawn.strokeWidth * scale) };
  if (scale === 1) {
    return node;
  }
  if (node.type === "group") {
    return {
      ...node,
      children: node.children.map((child) => scaleStrokes(child, scale)),
    };
  }
  return node.type === "vector"
    ? {
        ...scaled(node),
        ...(node.paths ? { paths: node.paths.map(scaled) } : {}),
        ...(node.strokeDash
          ? { strokeDash: node.strokeDash.map((dash) => round(dash * scale)) }
          : {}),
      }
    : node;
};

/**
 * SVG markup as a vector, or as a group of vectors, one for each group at its top level. Its size
 * is the svg's, else its view box's, its strokes scaled to it, since a vector's keep their width
 * whatever its size; ids are made by `newId`.
 */
export const importSvg = (
  markup: string,
  newId: (prefix: string) => string
): SvgImport => {
  const svg = parseXml(markup);
  if (!svg) {
    return { ok: false, reason: "it is not SVG markup that reads" };
  }
  const refused = refusalOf(svg);
  if (refused) {
    return {
      ok: false,
      reason: `it has ${refused}, which a vector cannot hold`,
    };
  }
  const rules = classRules(svg);
  const root = paintOf(svg, PAINT, rules);
  const width = length(svg.attrs.width);
  const height = length(svg.attrs.height);
  const viewBox = parseViewBox(svg.attrs.viewBox) ?? {
    height: height ?? 0,
    width: width ?? 0,
    x: 0,
    y: 0,
  };
  let parts: Drawn[][];
  try {
    parts = partsOf(svg, root, rules);
  } catch (e) {
    if (!(e instanceof PathDataError)) {
      throw e;
    }
    return { ok: false, reason: `its path data does not read: ${e.message}` };
  }
  if (parts.length === 0) {
    return { ok: false, reason: "it draws no shapes" };
  }
  const all = boundsOf(parts.flat().flatMap((d) => d.subpaths));
  const space =
    viewBox.width > 0 && viewBox.height > 0
      ? viewBox
      : (all ?? { height: 1, width: 1, x: 0, y: 0 });
  const size = {
    height:
      height ??
      (width === undefined
        ? space.height
        : (width * space.height) / space.width),
    width:
      width ??
      (height === undefined
        ? space.width
        : (height * space.width) / space.height),
  };
  const sx = size.width / space.width;
  const sy = size.height / space.height;
  const strokeScale = Math.sqrt(Math.abs(sx * sy));
  const vector = (drawn: Drawn[], box: Box, placed: boolean): VectorNode => ({
    ...hoist(
      pathsOf(drawn, (p) => ({ x: p.x - box.x, y: p.y - box.y })),
      drawn.find((d) => d.paint.stroke !== "none") ?? drawn[0]
    ),
    height: round(box.height * sy),
    id: newId("v"),
    type: "vector",
    viewBox: writeViewBox({ ...box, x: 0, y: 0 }),
    width: round(box.width * sx),
    ...(placed
      ? { x: round((box.x - space.x) * sx), y: round((box.y - space.y) * sy) }
      : {}),
  });
  if (parts.length === 1) {
    const node = vector(parts[0] as Drawn[], space, false);
    return { node: scaleStrokes(node, strokeScale), ok: true };
  }
  return {
    node: {
      children: parts.map((drawn) => {
        const box = boundsOf(drawn.flatMap((d) => d.subpaths)) ?? space;
        return scaleStrokes(vector(drawn, box, true), strokeScale);
      }),
      height: round(size.height),
      id: newId("g"),
      type: "group",
      width: round(size.width),
    },
    ok: true,
  };
};
