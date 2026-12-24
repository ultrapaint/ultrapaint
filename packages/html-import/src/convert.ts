/**
 * Pasted HTML as design nodes, by fixed rules, as a Figma frame is imported (ADRs 0025 and 0010): a
 * flex container becomes a row or a column, another block holding elements a column (a group
 * placing them at their left and top when they are all positioned absolutely, ADR 0009), an
 * element holding only words a text, an `img` an image, a control HTML names for a system component
 * that component (`controls`, `drawn-controls`, `radios`, `navigation`, `alert-dialog`,
 * `disclosure`) and a `label` its label or a Label. Each element's fields come from its element style, its inline style over
 * its classes as the style system's class reader reads them (`element-style`), every value the
 * design system has a token for written as that token (`fields`). What the rules cannot carry is
 * counted in the warnings. Pure and synchronous over the `Document` it is given, the browser's
 * `DOMParser`'s or happy-dom's.
 */
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type {
  DesignNode,
  ImageFit,
  InstanceNode,
  TextRun,
} from "@ultrapaint/contracts/document";
import type { ClassReader } from "@ultrapaint/contracts/node-style";
import { type IdGenerator, idPrefix } from "@ultrapaint/design-document/ids";
import {
  type RunFields,
  settleRuns,
} from "@ultrapaint/design-document/text-runs";
import { alertDialogOf } from "./alert-dialog.ts";
import { controlOf } from "./controls.ts";
import { type Disclosure, disclosureOf } from "./disclosure.ts";
import { type DrawnControl, drawnControlsOf } from "./drawn-controls.ts";
import { partsOf } from "./drawn-pairs.ts";
import {
  beginsAt,
  type ElementStyle,
  isAbsolute,
  isBlock,
  isFlex,
  isGrid,
  isMoved,
  isPositioned,
  styleOf,
} from "./element-style.ts";
import { type BoxFields, type Layout, makeFields, URL_RE } from "./fields.ts";
import { inlineSvg } from "./inline-svg.ts";
import {
  type Drawn,
  type Holder,
  hiddenNameOf,
  labelsOf,
  type Named,
  shownInside,
  showsIn,
  tagOf,
} from "./markup.ts";
import { navigationOf } from "./navigation.ts";
import { type DrawnRadios, radioGroupOf } from "./radios.ts";
import { valuesOf } from "./values.ts";
import { makeWarnings, type Warning, type WarningKind } from "./warnings.ts";

export interface HtmlImportOptions {
  /** How the style system reads an element's classes, the design system's tokens made once. */
  readonly classes: ClassReader;
  readonly designSystem: DesignSystem | null | undefined;
  /** Whether the project has a system component, and not one of its own by that name. */
  readonly has: (component: string) => boolean;
  readonly next: IdGenerator;
}

export interface HtmlConversion {
  /** The layers, in the markup's order; none when nothing could be carried. */
  readonly nodes: readonly DesignNode[];
  readonly warnings: readonly Warning[];
}

const ELEMENT = 1;
const TEXT = 3;
const MAX_DEPTH = 48;

/** Elements that show nothing, dropped without a word. */
const UNSHOWN = new Set([
  "base",
  "datalist",
  "head",
  "link",
  "meta",
  "noscript",
  "script",
  "style",
  "template",
  "title",
]);
const LEFT_OUT: Readonly<Record<string, "form" | "media" | "svg">> = {
  audio: "media",
  canvas: "media",
  embed: "media",
  iframe: "media",
  input: "form",
  meter: "form",
  object: "media",
  progress: "form",
  select: "form",
  textarea: "form",
  video: "media",
};
/** Elements that sit in a line of words, which a text keeps the words of. */
const INLINE = new Set([
  "a",
  "abbr",
  "b",
  "bdi",
  "bdo",
  "br",
  "cite",
  "code",
  "data",
  "del",
  "dfn",
  "em",
  "i",
  "ins",
  "kbd",
  "mark",
  "q",
  "s",
  "samp",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "time",
  "u",
  "var",
  "wbr",
]);
/** Inline elements that format nothing, so flattening them loses nothing. */
const PLAIN_INLINE = new Set(["br", "span", "wbr"]);
/** Inline elements a text keeps as runs of its words (ADR 0009): a link, an underline. */
const RUN_INLINE = new Set(["a", "ins", "u"]);
const UNDERLINE_RE = /\bunderline\b/;
/** A link a run does not keep: one that runs code. */
const SCRIPT_LINK_RE = /^\s*javascript:/i;
/** What an underline's longhands hold when they say nothing more than the underline. */
const DECORATION_DEFAULTS: Readonly<Record<string, readonly string[]>> = {
  textDecorationColor: ["currentcolor", "currentColor"],
  textDecorationStyle: ["solid"],
  textDecorationThickness: ["auto"],
};
const HIDDEN_FIELD = "input[type=hidden]";
/** Shown to screen readers alone, as Tailwind's utility writes it. */
const SCREEN_READER_ONLY = "sr-only";
/** A class that shows on a wider page what is hidden on a narrow one. */
const WIDER_RE =
  /(?:^|\s)(?:sm|md|lg|\d?xl|min-\[[^\]\s]+\]):(?:block|contents|flex|grid|inline(?:-\w+)?)(?=\s|$)/;
/** Elements that are more than the words they hold, or hold none. */
const NO_WORDS = new Set([...Object.keys(LEFT_OUT), "button", "img", "svg"]);
/** What an instance of a system component takes of a control's style: where it is and how see-through, not its look. */
const PLACE_RE =
  /^(?:width|minWidth|maxWidth|margin(?:Top|Right|Bottom|Left)|alignSelf|flexGrow|opacity)$/;
const WIDTH_RE = /[wW]idth$/;
const FULL_WIDTH = "100%";
/** The controls drawn in the line of their words, and the space between the two. */
const IN_LINE = new Set(["Checkbox", "Switch"]);
const LINE_GAP = "0.5rem";
/** The style of a control its component does not take: that is its look file's to say. */
const LOOK_RE =
  /^(?:background|border|boxShadow|color$|font|height|letterSpacing|lineHeight|(?:min|max)Height|padding|textAlign)/;
const LINE_RE = /^border(?!Radius)/;
/** The style that draws a box as a line or a fill. */
const PAINT_RE = /^(?:background|border(?!Radius))/;
const FITS: readonly ImageFit[] = ["cover", "contain", "fill"];
const HEADING_RE = /^h([1-6])$/;
const SPACE_RE = /[ \t\n\r\f]+/g;
const EDGE_SPACE_RE = /^\s$/;
const NUMBER_RE = /^-?\d*\.?\d+$/;

/** Text settings, which a text takes from the elements around it as CSS inherits them. */
const TEXT_SETTINGS = [
  "color",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "letterSpacing",
  "lineHeight",
  "textAlign",
] as const;

/** The paint a drawing inherits from the elements around it. */
const PAINT_SETTINGS = ["fill", "stroke", "strokeWidth"] as const;

/** A converted child, with whether it is positioned absolutely. */
interface Converted {
  readonly absolute: boolean;
  readonly node: DesignNode;
  /** Its element's style, which says where it is when it is positioned absolutely. */
  readonly own: ElementStyle;
}

/** The words of a run of the markup, their runs, and whether flattening them lost formatting. */
interface Words {
  readonly flattened: boolean;
  /** Its words with their links and underlines; null when none has either. */
  readonly runs: TextRun[] | null;
  readonly words: string;
}

/** A control, with the elements from it out to the one that holds it and shows nothing else. */
interface LoneControl {
  readonly control: Named;
  readonly elements: readonly [Element, ...Element[]];
}

/** A character of the words, with the link and underline of the elements it is in. */
interface RunChar {
  readonly char: string;
  /** What the elements it is in set. */
  readonly sets: RunFields;
}

/** Whether an element's style draws a line under its words. */
const underlines = (own: ElementStyle) =>
  UNDERLINE_RE.test(String(own.textDecorationLine ?? own.textDecoration ?? ""));

/** Whether an element's style sets more than an underline a run keeps. */
const stylesBeyondUnderline = (own: ElementStyle) =>
  Object.entries(own).some(
    ([name, value]) =>
      name !== "textDecoration" &&
      name !== "textDecorationLine" &&
      !DECORATION_DEFAULTS[name]?.includes(String(value))
  );

/** What the words inside an element set: what is around it, and its link or underline. */
const fieldsWithin = (
  element: Element,
  own: ElementStyle,
  around: RunFields
): RunFields => {
  const tag = tagOf(element);
  const href = tag === "a" ? element.getAttribute("href")?.trim() : undefined;
  return {
    ...around,
    ...(href && !SCRIPT_LINK_RE.test(href) && { link: href }),
    ...((tag === "u" || tag === "ins" || underlines(own)) && {
      underline: true,
    }),
  };
};

const compact = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined)
  ) as T;

/** Whether a style draws a control in a way its component does not take. */
const hasLook = (own: ElementStyle) =>
  Object.keys(own).some((name) => LOOK_RE.test(name));

/** The declarations of a style whose property `names` matches. */
const pick = (own: ElementStyle, names: RegExp): ElementStyle =>
  Object.fromEntries(Object.entries(own).filter(([name]) => names.test(name)));

const isElement = (node: ChildNode): node is Element =>
  node.nodeType === ELEMENT;

export const convertHtml = (
  document: Document,
  options: HtmlImportOptions
): HtmlConversion => {
  const { classes, designSystem, has, next } = options;
  const { list, warn } = makeWarnings();
  const fields = makeFields(valuesOf(designSystem), designSystem, warn);

  // An element's style is read once, so the classes it could not read are counted once.
  const styles = new WeakMap<Element, ElementStyle>();
  const style = (element: Element): ElementStyle => {
    const known = styles.get(element);
    if (known) {
      return known;
    }
    const read = styleOf(element, classes, warn);
    styles.set(element, read);
    return read;
  };

  /** What stands for a system component, where the project has that one. */
  const had = <T extends Named>(named: T | null): T | null =>
    named && has(named.component) ? named : null;

  /** The controls the markup draws itself, each by the element that draws it. */
  const drawnControls = new Map<Element, DrawnControl>();
  /** What the markup draws for the radios it hides, and hides for those it draws. */
  let drawnRadios: DrawnRadios = { drawings: new Map(), twins: new Map() };
  /** What is drawn for a checkbox or a radio that is hidden. */
  let drawings: ReadonlySet<Element> = new Set();

  const controlAt = (element: Element): Named | null =>
    had(controlOf(element)) ?? drawnControls.get(element) ?? null;

  /** What leaving an element out is counted as; undefined for one the rules carry. */
  const leftOutAs = (element: Element) => {
    const tag = tagOf(element);
    return Object.hasOwn(LEFT_OUT, tag) && !controlAt(element)
      ? LEFT_OUT[tag]
      : undefined;
  };

  /** What a component around it says for it, so that it is not drawn again among its children. */
  const taken = new WeakSet<Element>();
  /** The controls hidden for what is drawn, whether it comes in for them or stays its boxes. */
  const undrawn = new Set<Element>();
  /** Those whose component came in. */
  const cameIn = new Set<Element>();

  /** Whether an element shows anything: not hidden, nor shown to screen readers alone. */
  const shown = (element: Element): boolean => {
    if (
      taken.has(element) ||
      undrawn.has(element) ||
      UNSHOWN.has(tagOf(element)) ||
      // What it holds is for a form to send, and may be a secret: none of it comes in.
      element.matches(HIDDEN_FIELD) ||
      element.hasAttribute("hidden") ||
      element.classList.contains(SCREEN_READER_ONLY)
    ) {
      return false;
    }
    const own = style(element);
    return own.display !== "none" && own.visibility !== "hidden";
  };

  /** What the readers of the markup are told of an element's style. */
  const drawn: Drawn = {
    anchors: (element) => isPositioned(style(element)),
    apart: (element) => isFlex(style(element)) || isGrid(style(element)),
    begins: (element) => {
      const begins = beginsAt(style(element));
      return element.closest("[dir=rtl]") ? { ...begins, x: null } : begins;
    },
    direction: (element) => {
      const own = style(element);
      if (!isFlex(own)) {
        return null;
      }
      return String(own.flexDirection ?? "row").startsWith("column")
        ? "column"
        : "row";
    },
    fill: (element) => String(style(element).background ?? ""),
    flows: (node) => flows(node),
    folded: (element) =>
      !(shown(element) || WIDER_RE.test(element.getAttribute("class") ?? "")),
    formats: (element) =>
      INLINE.has(tagOf(element)) && !PLAIN_INLINE.has(tagOf(element)),
    height: (element) => fields.heightOf(style(element)),
    lined: (element) =>
      Object.keys(style(element)).some((name) => LINE_RE.test(name)),
    margin: (element) => fields.roomOf(style(element), "margin"),
    moved: (element) => isMoved(style(element)),
    padding: (element) => fields.roomOf(style(element), "padding"),
    painted: (element) =>
      Object.keys(style(element)).some((name) => PAINT_RE.test(name)),
    pictured: (element) => URL_RE.test(String(style(element).background ?? "")),
    placed: (element) => isAbsolute(style(element)),
    placedAt: (element) => {
      const around = element.parentElement;
      return fields.placedAt(
        style(element),
        around ? style(around) : undefined
      );
    },
    reversed: (element) =>
      isFlex(style(element)) && style(element).flexDirection === "row-reverse",
    shown,
    size: (element) => {
      const own = style(element);
      const around = element.parentElement;
      const size = fields.drawnSize(
        own,
        around && isAbsolute(own) ? style(around) : undefined
      );
      return size && size.width > 0 && size.height > 0 ? size : null;
    },
    stands: (element) => drawnControls.has(element) || drawings.has(element),
    unseen: (element) => {
      if (!shown(element)) {
        return true;
      }
      const own = style(element);
      const size = fields.drawnSize(own);
      return (
        (own.opacity !== undefined && Number(own.opacity) === 0) ||
        (size !== null && size.width <= 1 && size.height <= 1)
      );
    },
  };

  /** Whether a node flows in a line of words: text, or an inline element holding only words. */
  const flows = (node: ChildNode): boolean => {
    if (node.nodeType === TEXT) {
      return true;
    }
    if (!isElement(node)) {
      return false;
    }
    if (!shown(node)) {
      // What shows nothing takes no room in the line.
      return true;
    }
    const own = style(node);
    return (
      INLINE.has(tagOf(node)) &&
      !drawnControls.has(node) &&
      !(isBlock(own) || isAbsolute(own)) &&
      holdsOnlyWords(node)
    );
  };

  const holdsOnlyWords = (element: Element): boolean =>
    [...element.childNodes].every((child) => !isElement(child) || flows(child));

  /**
   * The words of a run, its spaces collapsed as a browser shows them, `br` a new line, each with
   * the link and the underline of the elements it is in (ADR 0009). Any other formatting is lost.
   */
  const wordsOf = (
    nodes: readonly ChildNode[],
    /** What the element holding them sets: a link or an underline of the whole text. */
    around: RunFields = {}
  ): Words => {
    const chars: RunChar[] = [];
    let flattened = false;
    /** A character as a browser shows it: no space after a space or a line's edge. */
    const put = (char: string, sets: RunFields) => {
      const last = chars.at(-1)?.char;
      if (
        char === " " &&
        (last === undefined || last === " " || last === "\n")
      ) {
        return;
      }
      if (char === "\n") {
        while (chars.at(-1)?.char === " ") {
          chars.pop();
        }
        if (chars.length === 0) {
          return;
        }
      }
      chars.push({ char, sets });
    };
    const walk = (node: ChildNode, sets: RunFields) => {
      if (node.nodeType === TEXT) {
        for (const char of (node.textContent ?? "").replace(SPACE_RE, " ")) {
          put(char, sets);
        }
        return;
      }
      if (!(isElement(node) && shown(node))) {
        return;
      }
      const tag = tagOf(node);
      if (tag === "br") {
        put("\n", sets);
        return;
      }
      const own = style(node);
      const here = fieldsWithin(node, own, sets);
      // Its own style is lost in the text, as a bold is; a link and an underline are runs.
      flattened ||=
        !(PLAIN_INLINE.has(tag) || RUN_INLINE.has(tag)) ||
        stylesBeyondUnderline(own);
      for (const child of node.childNodes) {
        walk(child, here);
      }
    };
    for (const node of nodes) {
      walk(node, around);
    }
    // Any space at either end is left out, a non-breaking one too, as the words are trimmed.
    const first = chars.findIndex((c) => !EDGE_SPACE_RE.test(c.char));
    const last = chars.findLastIndex((c) => !EDGE_SPACE_RE.test(c.char));
    const kept = first === -1 ? [] : chars.slice(first, last + 1);
    return {
      flattened,
      // One run a character: settling them joins the neighbours that set the same.
      runs: settleRuns(kept.map(({ char, sets }) => ({ text: char, ...sets }))),
      words: kept.map((c) => c.char).join(""),
    };
  };

  /** What a text or a drawing inherits from an element, its own settings over those around it. */
  const inherit = (around: ElementStyle, own: ElementStyle): ElementStyle => {
    const settings: ElementStyle = { ...around };
    for (const name of [...TEXT_SETTINGS, ...PAINT_SETTINGS]) {
      const said = own[name];
      if (
        said !== undefined &&
        said !== "inherit" &&
        // As a text's colour, the one around it.
        !(name === "color" && said === "currentColor")
      ) {
        settings[name] = said;
      }
    }
    return settings;
  };

  const textNode = (
    { flattened, runs, words }: Words,
    settings: ElementStyle,
    box: BoxFields | Record<string, never>,
    tag: string
  ): DesignNode => {
    if (flattened) {
      warn("inline");
    }
    const match: RegExpExecArray | null = HEADING_RE.exec(tag);
    const heading = match?.[1];
    return compact({
      ...box,
      ...fields.text(settings),
      id: next(idPrefix("text")),
      level: heading === undefined ? undefined : Number(heading),
      role:
        heading === undefined ? ("paragraph" as const) : ("heading" as const),
      runs: runs ?? undefined,
      text: words,
      type: "text" as const,
    });
  };

  const imageNode = (
    element: Element,
    own: ElementStyle,
    parent: Layout
  ): DesignNode | null => {
    const src = element.getAttribute("src")?.trim() ?? "";
    if (src === "") {
      return null;
    }
    if (src.startsWith("data:")) {
      warn("dataImage");
      return null;
    }
    const attribute = (name: string) => {
      const value = element.getAttribute(name);
      return value !== null && NUMBER_RE.test(value)
        ? Number(value)
        : undefined;
    };
    return compact({
      ...fields.box(
        { height: attribute("height"), width: attribute("width"), ...own },
        parent
      ),
      alt: element.getAttribute("alt") ?? "",
      fit: FITS.find((fit) => fit === own.objectFit),
      id: next(idPrefix("image")),
      src,
      type: "image" as const,
    });
  };

  /**
   * The children of an element. In normal flow a run of words between blocks is a text of its own,
   * an inline element alone keeping its own look (a link styled as a button); in a flex or a grid
   * every child is one, as each is an item there.
   */
  const childrenOf = (
    parent: ParentNode,
    settings: ElementStyle,
    layout: Layout,
    flowing: boolean,
    depth: number
  ): Converted[] => {
    const out: Converted[] = [];
    const add = (converted: Converted | null) => {
      if (converted) {
        out.push(converted);
      }
    };
    const paragraph = (words: Words) =>
      words.words === ""
        ? null
        : {
            absolute: false,
            node: textNode(words, settings, {}, "p"),
            own: {},
          };
    let run: ChildNode[] = [];
    const endRun = () => {
      const elements = run.filter(isElement).filter(shown);
      const [only] = elements;
      const words = wordsOf(run);
      add(
        elements.length === 1 && only && words.words === wordsOf([only]).words
          ? elementNode(only, settings, layout, depth)
          : paragraph(words)
      );
      run = [];
    };
    for (const child of parent.childNodes) {
      if (!flowing) {
        add(
          isElement(child)
            ? elementNode(child, settings, layout, depth)
            : paragraph(wordsOf([child]))
        );
      } else if (flows(child)) {
        run.push(child);
      } else {
        endRun();
        if (isElement(child)) {
          add(elementNode(child, settings, layout, depth));
        }
      }
    }
    endRun();
    return out;
  };

  /** How a container lays out its children: its display and direction read, a grid warned. */
  const arrangementOf = (own: ElementStyle) => {
    const flex = isFlex(own);
    const grid = isGrid(own);
    const direction = String(own.flexDirection ?? "row");
    if (flex && direction.endsWith("-reverse")) {
      warn("reversed");
    }
    if (grid) {
      warn("grid");
    }
    const layout: "row" | "column" =
      flex && !direction.startsWith("column") ? "row" : "column";
    return { flex, grid, layout };
  };

  const containerNode = (
    element: Element,
    own: ElementStyle,
    settings: ElementStyle,
    parent: Layout,
    depth: number
  ): DesignNode | null => {
    const { flex, grid, layout } = arrangementOf(own);
    const converted = childrenOf(
      element,
      settings,
      layout,
      !(flex || grid),
      depth + 1
    );
    const absolute = converted.filter((child) => child.absolute).length;
    const free =
      !(flex || grid) && absolute > 0 && absolute === converted.length;
    if (!free) {
      warn("inFlow", absolute);
    }
    // In a group each is placed where it says, in its order, which is the one it is drawn in.
    const children = converted.map((c) =>
      free ? { ...c.node, ...fields.position(c.own) } : c.node
    );
    const box = fields.box(own, parent);
    if (children.length === 0 && Object.keys(box).length === 0) {
      return null;
    }
    if (free) {
      return { ...box, children, id: next(idPrefix("group")), type: "group" };
    }
    // A grid's rows are a column's children, its row gap their gap.
    const stack = flex || grid ? fields.stack(own, layout) : undefined;
    return {
      ...box,
      ...(grid ? compact({ gap: stack?.gap }) : stack),
      children,
      id: next(idPrefix(layout)),
      type: layout,
    };
  };

  /** Inline SVG drawn as vectors (ADR 0027); one that cannot be is left out, and said. */
  function svgNode(
    element: Element,
    own: ElementStyle,
    settings: ElementStyle,
    parent: Layout
  ): DesignNode | null {
    const box = fields.box(own, parent);
    const node = inlineSvg(
      element,
      {
        box,
        settings,
        unread: classes.read([...element.classList]).unread.length > 0,
      },
      { colorOf: fields.colorOf, next, styleOf: style }
    );
    if (!node) {
      warn("svg");
      return null;
    }
    // A drawing fills its room on both axes or neither: on one, it would be stretched.
    const lost = (["width", "height"] as const).some(
      (axis) =>
        box[axis] === "fill" && node[axis] !== "fill" && own[axis] !== undefined
    );
    warn("size", lost ? 1 : 0);
    return node;
  }

  const warnOf = (left: Named["left"]) => {
    for (const [kind, times] of Object.entries(left ?? {})) {
      warn(kind as WarningKind, times);
    }
  };

  /**
   * A control as the system component it is, where the control stands: `label` its label, `name`
   * what its layer is called. Its own look is counted: the component is drawn in the design
   * system's.
   */
  const controlNode = (
    { component, looks, props, stoodInFor }: Named,
    place: ElementStyle,
    styled: readonly ElementStyle[],
    parent: Layout,
    { label, name }: { readonly label?: string; readonly name?: string } = {}
  ): InstanceNode => {
    if (looks || styled.some(hasLook)) {
      warn("controlLook");
    }
    for (const field of stoodInFor ?? []) {
      cameIn.add(field);
    }
    return {
      ...fields.box(pick(place, PLACE_RE), parent),
      component,
      from: SYSTEM_FROM,
      id: next(idPrefix("instance")),
      ...(name !== undefined && { name }),
      props: label === undefined ? props : { label, ...props },
      type: "instance",
    };
  };

  /** What a control is called for screen readers alone. */
  const nameOf = (element: Element) => {
    const drawnOne = drawnControls.get(element);
    return drawnOne ? drawnOne.name : hiddenNameOf(element, drawn);
  };

  /** Where a control is, by its style: how wide a box or a track is drawn is its component's to say. */
  const placeOf = (element: Element, { component }: Named): ElementStyle => {
    const own = style(element);
    return drawnControls.has(element) && IN_LINE.has(component)
      ? Object.fromEntries(
          Object.entries(own).filter(([name]) => !WIDTH_RE.test(name))
        )
      : own;
  };

  /** What an element shows of its own: its elements, and its text that is not only space. */
  const shownIn = (element: Element): ChildNode[] =>
    [...element.childNodes].filter((child) =>
      isElement(child)
        ? shown(child)
        : child.nodeType === TEXT && (child.textContent ?? "").trim() !== ""
    );

  /**
   * The control an element is, or holds and shows nothing else, with the elements from it out to
   * that one; null for any other.
   */
  const loneControl = (node: ChildNode): LoneControl | null => {
    if (!isElement(node)) {
      return null;
    }
    const control = controlAt(node);
    if (control) {
      return { control, elements: [node] };
    }
    const [first, ...rest] = shownIn(node);
    const inner = first && rest.length === 0 ? loneControl(first) : null;
    return inner && { ...inner, elements: [...inner.elements, node] };
  };

  /**
   * Whether nodes are one line of words: words in a line, or a block of them alone. The items of a
   * flex or a grid stand apart, each a text of its own.
   */
  const isLine = (nodes: readonly ChildNode[], parent: ElementStyle) =>
    nodes.length > 1
      ? !(isFlex(parent) || isGrid(parent)) && nodes.every(flows)
      : nodes.every(
          (node) =>
            !(
              isElement(node) &&
              (NO_WORDS.has(tagOf(node)) || drawnControls.has(node))
            ) &&
            (!isElement(node) || holdsOnlyWords(node))
        );

  /** The words an element shows, spaces and all, the nodes in `left` out of them. */
  const wordsWithout = (
    element: Element,
    left: (node: ChildNode) => boolean,
    around?: RunFields
  ) =>
    wordsOf(
      [...element.childNodes].filter((node) => !left(node)),
      around
    );

  /**
   * How wide a control is drawn, by its elements from it out: the outermost width but a full one,
   * which only fills what is around it.
   */
  const widthsOf = (elements: readonly Element[]): ElementStyle => {
    const widths: ElementStyle = {};
    for (const { width, ...limits } of elements.map((element) =>
      pick(style(element), WIDTH_RE)
    )) {
      Object.assign(widths, limits);
      if (
        width !== undefined &&
        (widths.width === undefined || width !== FULL_WIDTH)
      ) {
        widths.width = width;
      }
    }
    return widths;
  };

  /**
   * The words of a label around a box as a text beside it, in the line they are read in; null for
   * a label that lays its items out itself.
   */
  const besideItsWords = (
    { control, elements }: LoneControl,
    label: Words,
    own: ElementStyle,
    isFirst: boolean,
    settings: ElementStyle,
    parent: Layout
  ): DesignNode | null => {
    if (isFlex(own) || isGrid(own)) {
      return null;
    }
    const both = [
      controlNode(
        control,
        placeOf(elements[0], control),
        elements.map(style),
        "row"
      ),
      textNode(label, settings, {}, "p"),
    ];
    return {
      ...fields.box(own, parent),
      children: isFirst ? both : both.reverse(),
      crossAlign: "center",
      gap: LINE_GAP,
      id: next(idPrefix("row")),
      type: "row",
    };
  };

  /**
   * A `label` around one control and its words: that control, the words its label. A box's label
   * keeps no link and no second line, so such words are a text beside it; any other control's
   * loses its links, and says so.
   */
  const labelledControl = (
    element: Element,
    own: ElementStyle,
    inside: readonly ChildNode[],
    at: number,
    settings: ElementStyle,
    parent: Layout
  ): DesignNode | null => {
    const lone = inside[at] && loneControl(inside[at]);
    const words = inside.filter((_, i) => i !== at);
    // On both sides of the control, the words are more than its label.
    const around = at > 0 && at < words.length;
    // A control with words of its own has no place for a label's.
    if (!lone || lone.control.props.label || around || !isLine(words, own)) {
      return null;
    }
    const label = wordsWithout(element, (node) => node === inside[at]);
    const links = (label.runs ?? []).filter((run) => run.link).length;
    const isInLine = IN_LINE.has(lone.control.component);
    if (isInLine && (links > 0 || label.words.includes("\n"))) {
      return besideItsWords(lone, label, own, at === 0, settings, parent);
    }
    warn("link", links);
    if (label.flattened || label.runs?.some((run) => run.underline)) {
      warn("inline");
    }
    warnOf(lone.control.left);
    return controlNode(
      lone.control,
      // The width of a box is not that of its line of words.
      { ...(isInLine ? {} : widthsOf(lone.elements)), ...own },
      [own, ...lone.elements.map(style)],
      parent,
      label.words ? { label: label.words } : { name: nameOf(lone.elements[0]) }
    );
  };

  /** A `label` holding words, beside controls left out or none: a Label. */
  const labelOfWords = (
    element: Element,
    own: ElementStyle,
    inside: readonly ChildNode[],
    settings: ElementStyle,
    parent: Layout
  ): DesignNode | null => {
    const isLeftOut = (node: ChildNode) =>
      isElement(node) && Boolean(leftOutAs(node));
    const kept = inside.filter((node) => !isLeftOut(node));
    const text = wordsWithout(
      element,
      isLeftOut,
      fieldsWithin(element, own, {})
    );
    if (!has("Label") || text.words === "" || !isLine(kept, own)) {
      return null;
    }
    for (const node of inside) {
      const left = isElement(node) && leftOutAs(node);
      if (left) {
        warn(left);
      }
    }
    // Words with a look of their own are a text in it; plain ones take the look of the Label.
    const plain = !text.runs && Object.keys(fields.text(settings)).length === 0;
    if (plain && text.flattened) {
      warn("inline");
    }
    return {
      ...fields.box(own, parent),
      component: "Label",
      from: SYSTEM_FROM,
      id: next(idPrefix("instance")),
      ...(plain
        ? { text: text.words }
        : { children: [textNode(text, settings, {}, "p")] }),
      type: "instance",
    };
  };

  /**
   * A `label` as a component: the control it is around, with its label, or a Label. Null for one
   * holding anything else, which is a box like any other.
   */
  const labelNode = (
    element: Element,
    own: ElementStyle,
    settings: ElementStyle,
    parent: Layout
  ): DesignNode | null => {
    const inside = shownIn(element);
    const at = inside.findIndex((node) => loneControl(node) !== null);
    return at === -1
      ? labelOfWords(element, own, inside, settings, parent)
      : labelledControl(element, own, inside, at, settings, parent);
  };

  const withInside = (element: Element) => [
    element,
    ...element.querySelectorAll("*"),
  ];

  /** What is left of what a component stands for, as its children, laid out as a column. */
  const heldIn = (
    element: Element,
    settings: ElementStyle,
    depth: number
  ): DesignNode[] => {
    const children = childrenOf(
      element,
      settings,
      "column",
      !drawn.apart(element),
      depth + 1
    );
    warn("inFlow", children.filter((child) => child.absolute).length);
    return children.map((child) => child.node);
  };

  /**
   * An alert dialog, open over its frame wherever its markup stands: its title, its words and its
   * answers are taken, with the boxes that held only them, and the rest are its children.
   */
  const alertDialogNode = (
    element: Element,
    { taken: parts, ...dialog }: Holder,
    styled: readonly ElementStyle[],
    settings: ElementStyle,
    depth: number
  ): DesignNode => {
    for (const part of parts) {
      taken.add(part);
      for (
        let box = part.parentElement;
        box && box !== element && shownIn(box).length === 0;
        box = box.parentElement
      ) {
        taken.add(box);
      }
    }
    const children = heldIn(element, settings, depth);
    const node = controlNode(dialog, {}, styled, "column");
    return children.length > 0 ? { ...node, children } : node;
  };

  /**
   * What opens and closes in its page: the sections its props say are taken whole, and what the one
   * it holds shows is its children.
   */
  const disclosureNode = (
    { holder, left, sections, taken: parts, ...named }: Disclosure,
    around: ElementStyle,
    parent: Layout,
    depth: number
  ): DesignNode => {
    for (const part of [...parts, ...sections.slice(1)]) {
      taken.add(part);
    }
    // Several are one component, which has the width of the first and not the space between them.
    const [first] = sections;
    const own = first ? style(first) : {};
    const place = sections.length > 1 ? pick(own, WIDTH_RE) : own;
    const said = [...sections, ...parts.flatMap(withInside)];
    warnOf(left);
    const node = controlNode(named, place, said.map(style), parent);
    if (holder && isGrid(style(holder))) {
      warn("grid");
    }
    const children = holder
      ? heldIn(holder, inherit(around, style(holder)), depth)
      : [];
    return children.length > 0 ? { ...node, children } : node;
  };

  /** An element HTML names for a system component, as that component; null for any other. */
  const namedNode = (
    element: Element,
    own: ElementStyle,
    around: ElementStyle,
    parent: Layout,
    depth: number
  ): DesignNode | null => {
    const control = controlAt(element);
    if (control) {
      warnOf(control.left);
      return controlNode(control, placeOf(element, control), [own], parent, {
        name: nameOf(element),
      });
    }
    const radios = had(radioGroupOf(element, drawnRadios, drawn));
    if (radios) {
      warnOf(radios.left);
      const styled = shownInside(element, drawn).map(style);
      return controlNode(radios, own, styled, parent, {
        name: radios.layerName,
      });
    }
    const disclosure = had(
      disclosureOf(element, parent === "column" && has("Accordion"), drawn)
    );
    if (disclosure) {
      return disclosureNode(disclosure, around, parent, depth);
    }
    if (tagOf(element) === "details") {
      warn("disclosure");
    }
    const bar = had(navigationOf(element, drawn));
    const dialog = bar ? null : had(alertDialogOf(element, drawn));
    const named = bar ?? dialog;
    if (!named) {
      return null;
    }
    // What the component stands for: the whole of a bar, and of a dialog the parts it takes.
    const parts = (dialog?.taken ?? [element]).flatMap(withInside);
    // An icon beside a word, or in its place, is one no item of these has.
    warn("svg", parts.filter((part) => tagOf(part) === "svg").length);
    warnOf(named.left);
    const styled = [own, ...parts.filter(shown).map(style)];
    return dialog
      ? alertDialogNode(element, dialog, styled, inherit(around, own), depth)
      : controlNode(named, own, styled, parent);
  };

  /** An element that is shown, as the node it is by the rules. */
  const nodeOf = (
    element: Element,
    own: ElementStyle,
    around: ElementStyle,
    parent: Layout,
    depth: number
  ): DesignNode | null => {
    const tag = tagOf(element);
    const settings = inherit(around, own);
    const named = namedNode(element, own, around, parent, depth);
    if (named) {
      return named;
    }
    if (tag === "button") {
      warn("button");
    }
    if (tag === "img") {
      return imageNode(element, own, parent);
    }
    if (tag === "svg") {
      return svgNode(element, own, settings, parent);
    }
    const label =
      tag === "label" ? labelNode(element, own, settings, parent) : null;
    if (label) {
      return label;
    }
    const words =
      isFlex(own) || isGrid(own) || !holdsOnlyWords(element)
        ? null
        : wordsOf([...element.childNodes], fieldsWithin(element, own, {}));
    return words === null || words.words === ""
      ? containerNode(element, own, settings, parent, depth)
      : textNode(words, settings, fields.box(own, parent), tag);
  };

  /**
   * An element as the node it is by the rules, with its style, which says whether it is positioned
   * absolutely; null for one shown as nothing, or left out.
   */
  function elementNode(
    element: Element,
    around: ElementStyle,
    parent: Layout,
    depth: number
  ): Converted | null {
    // What is not shown is dropped without a word, a hidden control as anything else.
    if (!shown(element)) {
      return null;
    }
    const left = depth > MAX_DEPTH ? "depth" : leftOutAs(element);
    if (left) {
      warn(left);
      return null;
    }
    const own = style(element);
    const node = nodeOf(element, own, around, parent, depth);
    return node && { absolute: isAbsolute(own), node, own };
  }

  /**
   * Whether a control is hidden for what is drawn in its place: it is there for screen readers, or
   * its label is shown.
   */
  const isStoodInFor = (field: Element): boolean =>
    !(shown(field) || field.matches(HIDDEN_FIELD)) &&
    (field.parentElement === null ||
      showsIn(field.parentElement, body, drawn)) &&
    (field.classList.contains(SCREEN_READER_ONLY) ||
      labelsOf(field).some((label) => showsIn(label, body, drawn)));

  // The body is an element as any other: hidden, it shows nothing; its text settings are its
  // children's to inherit.
  const { body } = document;
  if (shown(body)) {
    const found = drawnControlsOf(body, has, drawn);
    for (const [element, control] of found.controls) {
      const looks = shownInside(element, drawn).map(style).some(hasLook);
      drawnControls.set(element, { ...control, looks: control.looks || looks });
    }
    drawnRadios = found;
    drawings = new Set([...found.drawings.values()].flatMap(partsOf));
    // Only once all are found, for what is hidden under one is read to find it.
    for (const { stoodInFor } of found.controls.values()) {
      for (const part of stoodInFor) {
        undrawn.add(part);
      }
    }
    for (const field of found.hidden) {
      undrawn.add(field);
    }
  }
  const layers = shown(body)
    ? childrenOf(body, inherit({}, style(body)), "column", true, 0).map(
        (c) => c.node
      )
    : [];
  warn(
    "form",
    [...body.querySelectorAll("input, select, textarea")].filter(
      (field) =>
        !cameIn.has(field) && (undrawn.has(field) || isStoodInFor(field))
    ).length
  );
  return { nodes: layers, warnings: list() };
};
