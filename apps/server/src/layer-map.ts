/**
 * A picture's layer map (ADR 0008): where each layer is in it, and what an agent is told of each,
 * so that a point of the picture says what is drawn there with nothing drawn again. The editor
 * reads the boxes off the page it drew (`PictureLayers`); the rest is the design's, read from the
 * document, the components and the design system the picture was drawn from.
 *
 * `get_screenshot` keeps the map of a picture it gave, and a page's PNG carries its own in a text
 * chunk, which `ultrapaint inspect` reads. Both answer in the words made here.
 *
 * Pure: a map is built, written, read and asked without a service.
 */
import { deflateSync, inflateSync } from "node:zlib";
import { APP_FROM, ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  appComponentsIn,
  type ComponentFile,
  systemComponentsIn,
} from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Declarations } from "@ultrapaint/contracts/node-style";
import type { PageDefaults } from "@ultrapaint/contracts/pages";
import {
  LayerBox,
  type PictureLayers,
} from "@ultrapaint/contracts/screenshots";
import {
  breakpointAt,
  breakpointsOf,
  resolveAtBreakpoint,
  upTo,
} from "@ultrapaint/design-document/breakpoints";
import {
  type ComponentLook,
  restingDeclarations,
} from "@ultrapaint/design-document/component-look";
import {
  declarationsOf,
  makeStyleContext,
  type StyleContext,
} from "@ultrapaint/design-document/css";
import { instanceLayers } from "@ultrapaint/design-document/instance-layers";
import { childrenOf, nodeLabel } from "@ultrapaint/design-document/tree";
import {
  looksOf,
  SYSTEM_DEFAULTS,
} from "@ultrapaint/system-components/defaults";
import { Option, Result, Schema } from "effect";

/** What the design says of a layer, in the words an agent reads. */
const About = Schema.Struct({
  /** What it is: `row`, `heading 2`, `instance of Button`. */
  kind: Schema.String,
  /** What Layers calls it. */
  name: Schema.String,
  /** The layer it is in; absent for the picture's outermost. */
  parent: Schema.optional(Schema.String),
  /** Its props, fill, radius and text, by token: `fill $color-primary`. */
  says: Schema.Array(Schema.String),
});
type About = typeof About.Type;

/** A picture's layers: where each is drawn, from the back to the front, and what each is. */
export const LayerMap = Schema.Struct({
  about: Schema.Record(Schema.String, About),
  /** The picture's size, in its own pixels, which the boxes are in. */
  height: Schema.Number,
  layers: Schema.Array(LayerBox),
  /** What the picture shows: `/orders at 1440px wide`. */
  of: Schema.String,
  width: Schema.Number,
});
export type LayerMap = typeof LayerMap.Type;

/** What a picture is drawn from. */
export interface DesignDrawn {
  readonly components: readonly ComponentFile[];
  /** The canvas's, which its pages are drawn in. */
  readonly defaults: PageDefaults | undefined;
  readonly designSystem: DesignSystem | null;
  /** What the picture shows, as its caption says it. */
  readonly of: string;
  readonly root: DesignNode;
  /** The width of the window it is drawn in, whose breakpoint holds. */
  readonly width: number;
}

/** A value as the answer says it: a long one, a gradient or a sentence, cut short. */
const LONGEST = 60;
const shortened = (value: string | number | boolean) => {
  const text = String(value);
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 1)}…` : text;
};

const said = (what: string, value: string | number | undefined) =>
  value === undefined ? [] : [`${what} ${shortened(value)}`];

const kindOf = (node: DesignNode): string => {
  if (node.type === "instance") {
    return `instance of ${node.component}`;
  }
  if (node.type === "text") {
    return node.role === "heading" ? `heading ${node.level ?? 1}` : "paragraph";
  }
  return node.type;
};

/** An instance's props that a line can say: a list or an object is its document's to show. */
const propsSaid = (node: DesignNode): string[] => {
  const given = Object.entries(
    node.type === "instance" ? (node.props ?? {}) : {}
  ).flatMap(([name, value]) =>
    typeof value === "object" ? [] : [`${name}=${shortened(value)}`]
  );
  return given.length > 0 ? [given.join(", ")] : [];
};

/** How words are set, size, weight, colour and family, by token. */
const textSaid = (what: string, style: Declarations): string[] => {
  const words = [
    style.fontSize,
    style.fontWeight,
    style.color,
    style.fontFamily,
  ].filter((value) => value !== undefined);
  return words.length > 0 ? [`${what} ${words.map(shortened).join(" ")}`] : [];
};

const lookSaid = (node: DesignNode, style: Declarations): string[] => {
  if (node.type === "vector") {
    return [
      ...said("fill", node.fill),
      ...said("stroke", node.stroke),
      ...said("radius", node.radius),
    ];
  }
  const tinted = node.type === "image" && node.tint !== undefined;
  const textStyle = node.type === "text" ? node.textStyle : undefined;
  return [
    ...(node.type === "image" ? said("src", node.src) : []),
    ...said(tinted ? "tint" : "fill", style.background),
    ...said("radius", style.borderRadius),
    ...(textStyle === undefined
      ? textSaid("text", style)
      : [`text style ${textStyle}`, ...textSaid("set in", style)]),
  ];
};

/** What the canvas's pages are drawn in where a page says nothing else. */
const pageSaid = (defaults: PageDefaults | undefined): Declarations =>
  Object.fromEntries(
    Object.entries({
      background: defaults?.fill,
      color: defaults?.color,
      fontFamily: defaults?.font,
      fontSize: defaults?.size,
    }).filter(([, value]) => value !== undefined)
  ) as Declarations;

/**
 * What every layer of the tree is, by id: the nodes of the document, and inside an app component's
 * instance the component's own layers, as the canvas names them. Each as it is at the width drawn.
 */
const aboutLayers = ({
  components,
  defaults,
  designSystem,
  root,
  width,
}: DesignDrawn): ReadonlyMap<string, About> => {
  const breakpoints = breakpointsOf(designSystem);
  const at = breakpointAt(breakpoints, width)?.name ?? null;
  const ctx: StyleContext = {
    ...makeStyleContext(designSystem),
    holding: upTo(breakpoints, at),
  };
  const apps = new Map(appComponentsIn(components).map((c) => [c.name, c]));
  const looks = new Map<string, ComponentLook[]>();
  for (const look of [
    ...looksOf(SYSTEM_DEFAULTS),
    ...looksOf(systemComponentsIn(components)),
  ]) {
    looks.set(look.component, [...(looks.get(look.component) ?? []), look]);
  }
  const about = new Map<string, About>();

  /** `inside` are the app components around it: one drawn in itself is not followed down. */
  const visit = (
    node: DesignNode,
    parent: string | undefined,
    inside: readonly string[]
  ) => {
    const app =
      node.type === "instance" &&
      node.from === APP_FROM &&
      !inside.includes(node.component)
        ? apps.get(node.component)
        : undefined;
    // An app component's instance is drawn as its component's root.
    const drawn =
      app && node.type === "instance"
        ? resolveAtBreakpoint(instanceLayers(app, node), breakpoints, at)
        : node;
    const style = {
      ...(node.type === "page" ? pageSaid(defaults) : {}),
      ...(drawn.type === "instance"
        ? restingDeclarations(
            looks.get(drawn.component) ?? [],
            drawn.props,
            ROOT_SLOT
          )
        : {}),
      ...declarationsOf(drawn, ctx),
    };
    about.set(node.id, {
      kind: kindOf(node),
      name: nodeLabel(node),
      ...(parent !== undefined && { parent }),
      says: [...propsSaid(node), ...lookSaid(drawn, style)],
    });
    for (const child of childrenOf(drawn)) {
      visit(child, node.id, app ? [...inside, app.name] : inside);
    }
  };
  visit(resolveAtBreakpoint(root, breakpoints, at), undefined, []);
  return about;
};

/**
 * The map of a picture drawn from `from`, whose layers the editor read as `drawn`. A layer the
 * design does not know, which the frame drew by itself, is left out.
 */
export const layerMapOf = (
  { height, layers, width }: PictureLayers,
  from: DesignDrawn
): LayerMap => {
  const about = aboutLayers(from);
  const known = layers.filter(({ id }) => about.has(id));
  const shown = new Set(known.map(({ id }) => id));
  /** The nearest layer around it that the picture shows. */
  const parentIn = (id: string): string | undefined => {
    const parent = about.get(id)?.parent;
    return parent === undefined || shown.has(parent)
      ? parent
      : parentIn(parent);
  };
  return {
    about: Object.fromEntries(
      [...shown].flatMap((id) => {
        const layer = about.get(id);
        if (!layer) {
          return [];
        }
        const { parent: _, ...rest } = layer;
        const parent = parentIn(id);
        return [[id, parent === undefined ? rest : { ...rest, parent }]];
      })
    ),
    height,
    layers: known,
    of: from.of,
    width,
  };
};

/** A point of a picture, in its own pixels from its top left corner. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

const POINT_RE = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

/** The point `120,40` says, or null when it says none. */
export const pointOf = (text: string): Point | null => {
  // Typed by hand: the linter otherwise takes the match for non-null.
  const found: RegExpExecArray | null = POINT_RE.exec(text);
  return found === null ? null : { x: Number(found[1]), y: Number(found[2]) };
};

/** Why a point is not of this picture, naming its size; null when it is. */
export const outside = (
  { height, width }: Pick<LayerMap, "height" | "width">,
  { x, y }: Point
): string | null =>
  x >= 0 && y >= 0 && x < width && y < height
    ? null
    : `${x},${y} is outside the picture, which is ${width}×${height} pixels, from 0,0 at its top left`;

/** The layers at a point of a picture. */
interface LayersAt {
  /** Those the layer in front covers there, front to back: none is around it. */
  readonly covered: readonly LayerBox[];
  /** The layer in front there, then each layer it is in, out to the picture's own. */
  readonly front: readonly LayerBox[];
}

/**
 * What is drawn at a point, deepest first: the layer painted last there, then what it is in, one
 * after the other. What it covers, a page under a dialog, is told apart, so it is not read as
 * around it.
 */
export const layersAt = (
  { about, layers }: Pick<LayerMap, "about" | "layers">,
  { x, y }: Point
): LayersAt => {
  const there = new Map<string, LayerBox>();
  // From the front: a layer drawn in two places there is its front one.
  for (const layer of layers.toReversed()) {
    const { box, id } = layer;
    if (
      x >= box.x &&
      y >= box.y &&
      x < box.x + box.width &&
      y < box.y + box.height &&
      !there.has(id)
    ) {
      there.set(id, layer);
    }
  }
  const front: LayerBox[] = [];
  let id = there.keys().next().value;
  while (id !== undefined) {
    const layer = there.get(id);
    // A layer drawn past the edge of what it is in: that is not at the point.
    if (layer) {
      front.push(layer);
      there.delete(id);
    }
    id = about[id]?.parent;
  }
  return { covered: [...there.values()], front };
};

/** Every run of blank space: a name of two lines is said in one. */
const BLANK_RE = /\s+/g;

/** A layer in a line: its id, name, what it is, its size in CSS pixels, then what it says. */
const lineOf = ({ about }: Pick<LayerMap, "about">, { id, size }: LayerBox) => {
  const { kind = "layer", name = id, says = [] } = about[id] ?? {};
  return `- ${id} ${name.replace(BLANK_RE, " ")}, ${kind}, ${size.width}×${size.height}${says.length > 0 ? `: ${says.join("; ")}` : ""}`;
};

/** The most covered layers a point names: the agent asks for them by id if it needs the rest. */
const MOST_COVERED = 6;

/** What is at a point of a picture, a line a layer, as the tool and the command answer it. */
export const saidAt = (map: LayerMap, point: Point): string => {
  const { covered, front } = layersAt(map, point);
  const named = covered.slice(0, MOST_COVERED);
  const rest = covered.length - named.length;
  return [
    ...(front.length > 0
      ? front.map((layer) => lineOf(map, layer))
      : ["Nothing is drawn there."]),
    ...(named.length > 0
      ? [
          "Covered there, front to back:",
          ...named.map((layer) => lineOf(map, layer)),
        ]
      : []),
    ...(rest > 0 ? [`and ${rest} more`] : []),
  ].join("\n");
};

/** A layer and where the picture shows it; null when it does not show it. */
export const saidOf = (map: LayerMap, id: string): string | null => {
  const boxes = map.layers.filter((layer) => layer.id === id);
  return boxes.length === 0
    ? null
    : boxes
        .toReversed()
        .map(
          (layer) =>
            `${lineOf(map, layer)}\n  in the picture: ${layer.box.width}×${layer.box.height} at ${layer.box.x},${layer.box.y}`
        )
        .join("\n");
};

/** The text chunk a PNG carries its layer map in. */
export const LAYERS_CHUNK = "ultrapaint-layers";
/** The most a map is read out to: a file made to grow without end is no map. */
const LARGEST = 64 * 1024 * 1024;

const mapJson = Schema.fromJsonString(LayerMap);
const encodeMap = Schema.encodeSync(mapJson);
const decodeMap = Schema.decodeUnknownOption(mapJson);

/** The map as a PNG's text chunk holds it: ASCII, and a tenth of its JSON. */
export const layerMapText = (map: LayerMap): string =>
  deflateSync(encodeMap(map)).toString("base64");

/** The map a chunk's text holds, or null when it is none this version reads. */
export const layerMapIn = (text: string): LayerMap | null =>
  Result.try(() =>
    inflateSync(Buffer.from(text, "base64"), {
      maxOutputLength: LARGEST,
    }).toString("utf8")
  ).pipe(
    Result.match({
      onFailure: () => null,
      onSuccess: (json) => Option.getOrNull(decodeMap(json)),
    })
  );
