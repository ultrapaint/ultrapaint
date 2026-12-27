/**
 * Draws design documents in the editor's frames, with the editor's own React (ADR 0015): a
 * page's nodes as elements, an instance as one of the editor's system components (on ui-sdk) or
 * as an app component's tree. Nothing of the repository's is loaded or run.
 */

import { type Catalogue, metaOf } from "@ultrapaint/contracts/catalogue";
import {
  APP_FROM,
  type AppComponentFile,
  appComponentsIn,
  type ComponentFile,
  type ItemTemplate,
  SYSTEM_FROM,
  type SystemComponentFile,
  systemComponentsIn,
} from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type {
  DesignNode,
  InstanceNode,
  TextNode,
  VectorNode,
} from "@ultrapaint/contracts/document";
import {
  expandAppInstance,
  treeInPlaceOf,
} from "@ultrapaint/design-document/app-components";
import {
  type Breakpoint,
  breakpointsOf,
  resolveAtBreakpoint,
  upTo,
} from "@ultrapaint/design-document/breakpoints";
import {
  COMPONENT_ATTRIBUTE,
  VARIANT_ATTRIBUTE,
  variantAttributeOf,
} from "@ultrapaint/design-document/component-look";
import {
  makeStyleContext,
  maskOf,
  nodeStyle,
  type ParentPlace,
  placeOf,
  type Style,
  type StyleContext,
  tagOf,
} from "@ultrapaint/design-document/css";
import { resolveFillUrls } from "@ultrapaint/design-document/fill";
import { layerIdOf } from "@ultrapaint/design-document/instance-layers";
import { fillSlots, slotPlaceOf } from "@ultrapaint/design-document/slots";
import { hasRuns, runsOf } from "@ultrapaint/design-document/text-runs";
import { childrenOf } from "@ultrapaint/design-document/tree";
import { operandBoxes } from "@ultrapaint/design-document/vector-draw";
import {
  type SvgElement,
  vectorSvg,
} from "@ultrapaint/design-document/vector-svg";
import {
  type Drawing,
  type Mounted,
  NODE_ATTRIBUTE,
  OUTSIDE_ATTRIBUTE,
  type RenderRequest,
  type RenderSetup,
  type RenderToCanvas,
} from "@ultrapaint/preview-core/preview";
import {
  catalogueOf,
  systemComponentOf,
} from "@ultrapaint/system-components/catalogue";
import { SYSTEM_COMPONENT_VIEWS } from "@ultrapaint/system-components/components";
import {
  type ComponentFrame,
  ComponentFrameProvider,
} from "@ultrapaint/system-components/frame";
import {
  Component,
  createContext,
  createElement,
  memo,
  type ReactNode,
  startTransition,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { createRoot } from "react-dom/client";

const ERROR_STYLE = {
  background: "#fef2f2",
  border: "1px dashed #f87171",
  color: "#b91c1c",
  fontFamily:
    'ui-monospace, "SF Mono", "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
  fontSize: 11,
  padding: 8,
  whiteSpace: "pre-wrap",
} as const;

const MISSING_STYLE = {
  alignItems: "center",
  background: "#f4f4f5",
  border: "1px dashed #a1a1aa",
  color: "#71717a",
  display: "inline-flex",
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  fontSize: 12,
  minHeight: 32,
  padding: "4px 8px",
} as const;

const MESSAGE_STYLE = {
  alignItems: "center",
  color: "#71717a",
  display: "flex",
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  fontSize: 13,
  justifyContent: "center",
  minHeight: "100cqh",
} as const;

/**
 * The attribute the nodes of an app component's tree are marked with: not the page's, so only
 * the instance is selected.
 */
const APP_NODE_ATTRIBUTE = "data-ed-app-node";
/** The page around an instance edited in place, dimmed. */
const DIMMED = "rgb(9 9 11 / 0.5)";

/** What every node of one render needs, handed down without threading it through props. */
interface Scope {
  /** The app components (ADR 0015), by name. */
  readonly apps: ReadonlyMap<string, AppComponentFile>;
  readonly assetUrl: (src: string) => string;
  /** The breakpoint the page is drawn at, and the design system's: what an app component's tree is resolved at. */
  readonly at: string | null;
  readonly breakpoints: readonly Breakpoint[];
  /** What a design can place (ADR 0001): how each slot of an instance lays out what it holds. */
  readonly catalogue: Catalogue;
  /** The app components whose tree is being drawn, outermost first: one inside itself is refused. */
  readonly drawing: readonly string[];
  /** The page's nodes among an app component's tree: an instance's children in its slots. */
  readonly filled?: ReadonlySet<string> | undefined;
  /** The page's nodes that are each a frame of their own, as the request lists them (ADR 0016). */
  readonly frames: RenderRequest["frames"];
  /** The breakpoints that hold at `at`, smallest first: what a slot's layout turns at. */
  readonly holding: readonly string[];
  /** The instance edited in place, with the props it is drawn with, when one is (ADR 0015). */
  readonly isolating?: RenderRequest["isolate"];
  readonly navigate: (route: string) => void;
  /**
   * What a node's id is written in: the page's attribute, or, inside an app component's tree,
   * one the editor does not read, so only the instance can be selected.
   */
  readonly nodeAttribute: string;
  /** What the page's own nodes are written in: the page's attribute, or, editing in place, not. */
  readonly pageAttribute: string;
  readonly styles: Omit<StyleContext, "parent">;
  /** The looks of the system components the project owns (ADR 0015), by name. */
  readonly systems: ReadonlyMap<string, SystemComponentFile>;
}

const ScopeContext = createContext<Scope | null>(null);

interface BoundaryProps {
  children?: ReactNode;
  label: string;
  /** The node the error box stands for, so it can still be pointed at and measured. */
  nodeId?: string;
  onError?: (error: Error) => void;
  /** What is drawn: when any of it changes, an error is forgotten and the children drawn again. */
  resetKeys: readonly unknown[];
}

interface BoundaryState {
  readonly error: Error | null;
  readonly resetKeys: readonly unknown[];
}

const sameKeys = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((key, i) => Object.is(key, b[i]));

/**
 * Keeps one part that throws from taking the rest of the page with it. The error stays until what
 * is drawn changes, and is then tried again.
 */
class Boundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = {
    error: null,
    resetKeys: this.props.resetKeys,
  };

  static getDerivedStateFromError(error: Error): Partial<BoundaryState> {
    return { error };
  }

  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState
  ): Partial<BoundaryState> | null {
    if (sameKeys(props.resetKeys, state.resetKeys)) {
      return null;
    }
    return { error: null, resetKeys: props.resetKeys };
  }

  override componentDidCatch(error: Error) {
    this.props.onError?.(error);
  }

  override render() {
    const { error } = this.state;
    return error
      ? createElement(
          "div",
          {
            ...(this.props.nodeId !== undefined && {
              [NODE_ATTRIBUTE]: this.props.nodeId,
            }),
            style: ERROR_STYLE,
          },
          `${this.props.label}: ${error.message}`
        )
      : this.props.children;
  }
}

const Message = ({ text }: { text: string }) =>
  createElement("div", { style: MESSAGE_STYLE }, text);

/**
 * Stands in for an instance of nothing the editor has: a component of the repository's from
 * before ADR 0015, or a system component's name misspelt. It keeps the node's marks and its box.
 */
const Missing = ({
  onClickCapture,
  style,
  text,
  ...rest
}: {
  onClickCapture?: unknown;
  style?: Style;
  text: string;
  [prop: string]: unknown;
}) =>
  createElement(
    "span",
    {
      ...Object.fromEntries(
        Object.entries(rest).filter(([name]) => name.startsWith("data-ed-"))
      ),
      onClickCapture,
      style: { ...MISSING_STYLE, ...style },
    },
    text
  );

/** Whether the style sets anything at all beyond the border-box every node gets. */
const setsAnything = (style: Style) =>
  Object.keys(style).some((key) => key !== "boxSizing");

const onLink = (scope: Scope, link: string | undefined) =>
  link
    ? (event: { preventDefault: () => void; stopPropagation: () => void }) => {
        event.preventDefault();
        event.stopPropagation();
        scope.navigate(link);
      }
    : undefined;

/**
 * A text's runs inside its element (ADR 0009): a run's link an anchor followed when pressed as a
 * node's link is, with no `href` for the page to follow on its own; its underline drawn under its
 * words; a plain run its words. A text that links as a whole is pressed as one.
 */
const runsDrawn = (node: TextNode, scope: Scope): ReactNode[] =>
  runsOf(node).map((run, i) => {
    const underline: Style = run.underline
      ? { textDecorationLine: "underline" }
      : {};
    if (run.link && !node.link) {
      return createElement(
        "a",
        {
          key: i,
          onClick: onLink(scope, run.link),
          style: { cursor: "pointer", ...underline },
        },
        run.text
      );
    }
    return run.underline
      ? createElement("span", { key: i, style: underline }, run.text)
      : run.text;
  });

/**
 * What an app component's instance gives the root of its tree: its id, its link and its box
 * (`attributes`, `style`), and what the root's children are placed by (`placed`): the root in
 * the instance's size, and where the instance sits.
 */
interface RootOverride {
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly placed: { readonly node: DesignNode; readonly place: ParentPlace };
  readonly style: Style;
}

/** Whether a background names a file anywhere in it. */
const NAMES_A_FILE_RE = /url\(/i;

/**
 * A node's style with the files of its fill drawn from where the canvas finds them, as an image
 * node's `src` is (ADR 0009): `assets/hero.png` as the server's file for it.
 */
const withFiles = (style: Style, assetUrl: (src: string) => string): Style => {
  const background: unknown = style.background;
  return typeof background === "string" && NAMES_A_FILE_RE.test(background)
    ? { ...style, background: resolveFillUrls(background, assetUrl) }
    : style;
};

/**
 * A node that is a frame of its own (ADR 0016): what is drawn inside it opens inside it, at rest
 * whether or not the page's frame runs. Its children wait for its element, as a component drawn
 * without a frame to open in is one drawn alone.
 */
const OwnFrame = ({
  children,
  ...common
}: {
  readonly children?: ReactNode;
}): ReactNode => {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const frame = useMemo<ComponentFrame>(
    () => ({ container: element, host: element, interactive: false }),
    [element]
  );
  return createElement(
    "div",
    { ...common, ref: setElement },
    element && createElement(ComponentFrameProvider, { frame }, children)
  );
};

/**
 * A node drawn, and everything under it. Memoised by its props: a node the document keeps as it
 * was (`shareUnchanged`) under a scope that stayed the same is not drawn again, so an edit draws
 * again only the way down to what changed.
 */
const NodeView = memo(function NodeDrawn({
  node,
  own,
  ...place
}: ParentPlace & {
  node: DesignNode;
  /** Set on an app component's root, which stands for the instance on the page. */
  own?: RootOverride | undefined;
}): ReactNode {
  const scope = useContext(ScopeContext) as Scope;
  if (scope.filled?.has(node.id)) {
    // A node of the page's in an app component's slot: selectable as the page's again.
    return createElement(
      ScopeContext.Provider,
      {
        value: {
          ...scope,
          filled: undefined,
          nodeAttribute: scope.pageAttribute,
        },
      },
      createElement(NodeView, { node, ...place })
    );
  }
  const drawn = withFiles(
    // A text style's steps at the frame's breakpoint (ADR 0013).
    nodeStyle(node, { ...scope.styles, ...place, holding: scope.holding }),
    scope.assetUrl
  );
  const style = own ? { ...drawn, ...own.style } : drawn;
  const common: Record<string, unknown> = own
    ? { ...own.attributes, style }
    : {
        [scope.nodeAttribute]: node.id,
        onClick: onLink(scope, node.link),
        style,
      };
  const placed = own?.placed ?? { node, place };
  if (node.type === "instance") {
    // A node that becomes another component starts over.
    return createElement(InstanceView, {
      key: `${node.from}#${node.component}`,
      node,
      placed,
      style,
    });
  }
  if (node.type === "text") {
    return hasRuns(node)
      ? // Keyed by its runs: an edit in place that changed them leaves the words' DOM its own.
        createElement(
          tagOf(node),
          { ...common, key: JSON.stringify(node.runs) },
          runsDrawn(node, scope)
        )
      : createElement(tagOf(node), common, node.text);
  }
  if (node.type === "image" && node.tint !== undefined) {
    // Its shape, filled with the tint: the file is drawn as a mask.
    return createElement("span", {
      ...common,
      "aria-label": node.alt ?? "",
      role: "img",
      style: { ...style, ...maskOf(scope.assetUrl(node.src)) },
    });
  }
  if (node.type === "vector") {
    return createElement(VectorView, { common, node });
  }
  if (node.type === "image") {
    return createElement("img", {
      ...common,
      alt: node.alt ?? "",
      draggable: false,
      src: scope.assetUrl(node.src),
    });
  }
  const inside = placeOf(placed.node, placed.place);
  return createElement(
    scope.frames?.includes(node.id) ? OwnFrame : "div",
    common,
    childrenOf(node).map((child) =>
      createElement(NodeView, { key: child.id, node: child, ...inside })
    )
  );
});

/** An SVG attribute as React names it: `stroke-width` is `strokeWidth`. */
const reactName = (name: string) =>
  name.replace(HYPHEN_WORD, (_, c: string) => c.toUpperCase());
const HYPHEN_WORD = /-([a-z])/g;

const svgElement = (e: SvgElement, key?: number): ReactNode =>
  createElement(
    e.tag,
    {
      key,
      ...Object.fromEntries(
        Object.entries(e.attributes).map(([name, value]) => [
          reactName(name),
          value,
        ])
      ),
    },
    ...e.children.map((child, i) => svgElement(child, i))
  );

/**
 * A vector, as the SVG it draws (ADR 0027). Its clips and masks are named for this drawing, so a
 * page drawn in two frames keeps each frame's own. A combined vector's shapes are each a
 * transparent box over their place, so the canvas finds and measures them under their result: the
 * hit test lets every element take the pointer, and an unfilled one would take it on its edge alone.
 */
function VectorView({
  common,
  node,
}: {
  common: Record<string, unknown>;
  node: VectorNode;
}): ReactNode {
  const scope = useContext(ScopeContext) as Scope;
  const id = useId();
  const svg = vectorSvg(node, scope.styles.resolver.css, `${node.id}${id}`);
  return createElement(
    "svg",
    { ...common, ...svg.attributes },
    ...svg.children.map((child, i) => svgElement(child, i)),
    ...operandBoxes(node).map(({ box, id: operand }) =>
      createElement("rect", {
        ...box,
        fill: "transparent",
        key: operand,
        [scope.nodeAttribute]: operand,
      })
    )
  );
}

/**
 * The props a look finds a system component's instance by: its own, and, for an axis it does not
 * set whose first member the project's look moved off the editor's (ADR 0015), the look's, so the
 * default look's first member does not match under the product's.
 */
const lookPropsOf = (scope: Scope, node: InstanceNode) => {
  const builtIn =
    node.from === SYSTEM_FROM ? systemComponentOf(node.component) : undefined;
  const entry = builtIn && metaOf(scope.catalogue, node);
  const moved = Object.entries(entry?.variants ?? {}).flatMap(
    ([axis, [first]]) =>
      node.props?.[axis] === undefined &&
      first !== undefined &&
      builtIn?.variants[axis] !== undefined &&
      builtIn.variants[axis][0] !== first
        ? [[axis, first] as const]
        : []
  );
  return moved.length > 0
    ? { ...node.props, ...Object.fromEntries(moved) }
    : node.props;
};

/** The marks a system component's element carries: its instance's id, and what a look finds it by. */
const systemMarksOf = (scope: Scope, node: InstanceNode) => ({
  [scope.nodeAttribute]: node.id,
  [COMPONENT_ATTRIBUTE]: node.component,
  [VARIANT_ATTRIBUTE]: variantAttributeOf(lookPropsOf(scope, node)),
});

/**
 * An app component's instance (ADR 0015): its tree drawn in its place, with the instance's
 * property values, its choices' overrides and its children in their slots (`expandAppInstance`).
 * The root carries the instance's id and box, so the instance is what is selected; the
 * tree's layers are selected as the page's are, by the way to them (`shell/side`, ADR 0015), and
 * an app component drawn inside itself is refused.
 */
const AppView = ({
  node,
  placed,
  style,
}: {
  node: InstanceNode;
  placed: RootOverride["placed"];
  style: Style;
}): ReactNode => {
  const scope = useContext(ScopeContext) as Scope;
  const file = scope.apps.get(node.component);
  // Not what a look finds a system component by: the name may be one's this replaced (ADR 0015).
  const marks = { [scope.nodeAttribute]: node.id };
  if (!file) {
    return createElement(Missing, {
      ...marks,
      style,
      text: `${node.component} is not an app component`,
    });
  }
  if (scope.drawing.includes(node.component)) {
    return createElement(Missing, {
      ...marks,
      style,
      text: `${node.component} is drawn inside itself`,
    });
  }
  const edited = scope.isolating?.instance;
  const editing = edited === node.id;
  // Around one edited inside it, it is the main component being edited a level out: its own
  // values, not this instance's (ADR 0015).
  const around = scope.isolating?.enclosing?.includes(node.id) === true;
  // Edited in place, it draws the component's own values, at the variant being edited, under the
  // component's ids; otherwise its layers are named by the way to them from the instance (ADR
  // 0114). Its tree at the page's breakpoint, as the page is.
  const expanded = editing
    ? expandAppInstance(file, {
        ...node,
        overrides: undefined,
        props: scope.isolating?.props ?? {},
      })
    : expandAppInstance(
        file,
        around
          ? {
              ...node,
              overrides: undefined,
              props: scope.isolating?.around?.[node.id] ?? {},
            }
          : node,
        (id) => layerIdOf(node.id, id)
      );
  const { filled } = expanded;
  const tree = resolveAtBreakpoint(expanded.tree, scope.breakpoints, scope.at);
  const root = {
    node: treeInPlaceOf(tree, placed.node),
    place: placed.place,
  };
  if (editing) {
    return createElement(IsolatedView, {
      file,
      filled,
      placed: root,
      style,
      tree,
    });
  }
  return createElement(
    ScopeContext.Provider,
    {
      value: {
        ...scope,
        drawing: [...scope.drawing, node.component],
        filled,
      },
    },
    createElement(NodeView, {
      node: tree,
      own: {
        attributes: {
          ...marks,
          ...(node.link && { onClickCapture: onLink(scope, node.link) }),
        },
        placed: root,
        style: Object.fromEntries(
          Object.entries(style).filter(([key]) => key !== "boxSizing")
        ),
      },
      parent: "free",
    })
  );
};

/**
 * An app component's instance edited in place (ADR 0015): its tree's nodes are the ones the editor
 * selects, by the component's ids, the root standing where the instance is, and the page around it
 * is dimmed, its nodes, those in the instance's slots included, not selectable.
 */
const IsolatedView = ({
  file,
  filled,
  placed,
  style,
  tree,
}: {
  file: AppComponentFile;
  filled: ReadonlySet<string>;
  placed: RootOverride["placed"];
  style: Style;
  tree: DesignNode;
}): ReactNode => {
  const scope = useContext(ScopeContext) as Scope;
  const own = Object.fromEntries(
    Object.entries(style).filter(([key]) => key !== "boxSizing")
  );
  return createElement(
    ScopeContext.Provider,
    {
      value: {
        ...scope,
        drawing: [...scope.drawing, file.name],
        filled,
        nodeAttribute: NODE_ATTRIBUTE,
      },
    },
    createElement(NodeView, {
      node: tree,
      own: {
        attributes: {
          [NODE_ATTRIBUTE]: tree.id,
        },
        placed,
        style: {
          ...own,
          outline: `100vmax solid ${DIMMED}`,
          position: own.position ?? "relative",
          zIndex: "2147483000",
        },
      },
      parent: "free",
    })
  );
};

/** A system component's props, the picture `src` names among them where an image's is. */
const systemPropsOf = (scope: Scope, { props = {} }: InstanceNode) =>
  typeof props.src === "string" && props.src !== ""
    ? { ...props, src: scope.assetUrl(props.src) }
    : props;

/**
 * One of the editor's own system components (ADR 0015). It takes its instance's props, and its children
 * by the slot each names: the ones that name none are its children, the others go in `slots`,
 * each laid out as its slot lays out (`slotPlaceOf`). The node's id, marks and box go on the
 * element the system component draws as the instance.
 */
const SystemView = ({
  node,
  style,
}: {
  node: InstanceNode;
  style: Style;
}): ReactNode => {
  const scope = useContext(ScopeContext) as Scope;
  const View = SYSTEM_COMPONENT_VIEWS[node.component];
  const meta = systemComponentOf(node.component);
  const marks = systemMarksOf(scope, node);
  const entry = metaOf(scope.catalogue, node);
  if (!(View && meta && entry)) {
    return createElement(Missing, {
      ...marks,
      style,
      text: `${node.component} is not one of the system components`,
    });
  }
  const look = scope.systems.get(node.component);
  // Each slot holds what fills it (`fillSlots`); the look's content is not the page's.
  const slots: Record<string, ReactNode> = {};
  let content: ReactNode =
    childrenOf(node).length === 0 && node.text !== undefined
      ? node.text
      : undefined;
  for (const [name, fill] of fillSlots(node, entry.slots, look?.content)) {
    const inside = slotPlaceOf(node, name, scope.catalogue, scope.holding);
    const lookScope = { ...scope, nodeAttribute: APP_NODE_ATTRIBUTE };
    const slot = meta.slots.find((known) => known.name === name);
    // A node hidden in this frame has no part of its own: it would be an empty slide.
    const nodes = slot?.wrapsEach
      ? fill.nodes.filter((child) => !child.hidden)
      : fill.nodes;
    // One element for each node, which a view may each put in a part of its own (a slide).
    const held = nodes.map((child) => {
      const drawn = createElement(NodeView, {
        key: child.id,
        node: child,
        ...inside,
      });
      return fill.given
        ? drawn
        : createElement(
            ScopeContext.Provider,
            { key: child.id, value: lookScope },
            drawn
          );
    });
    if (slot?.holds === "default") {
      content = held;
    } else {
      slots[name] = held;
    }
  }
  return createElement(
    Boundary,
    { label: node.component, nodeId: node.id, resetKeys: [node] },
    createElement(
      View,
      {
        ...systemPropsOf(scope, node),
        ...marks,
        ...(node.link && { onClickCapture: onLink(scope, node.link) }),
        slots,
        ...(setsAnything(style) && { style }),
        ...(meta.templatedItems &&
          look?.item && { drawItem: itemDrawer(scope, look.item) }),
      },
      content
    )
  );
};

/**
 * What draws an item of a list (a Select's, a Menu's) from a look's template (ADR 0015): its tree,
 * the item's label in the text node `label` names and its picture in the image `image` names. The
 * template's nodes are the look's, not the page's.
 */
const itemDrawer =
  (scope: Scope, template: ItemTemplate) =>
  (item: { readonly image?: string | undefined; readonly label: string }) => {
    const bind = (n: DesignNode): DesignNode => {
      if (n.id === template.label && n.type === "text") {
        return { ...n, text: item.label };
      }
      if (n.id === template.image && n.type === "image") {
        return item.image ? { ...n, src: item.image } : { ...n, hidden: true };
      }
      return "children" in n && n.children
        ? ({ ...n, children: n.children.map(bind) } as DesignNode)
        : n;
    };
    return createElement(
      ScopeContext.Provider,
      { value: { ...scope, nodeAttribute: APP_NODE_ATTRIBUTE } },
      createElement(NodeView, { node: bind(template.tree), parent: "row" })
    );
  };

const InstanceView = ({
  node,
  placed,
  style,
}: {
  node: InstanceNode;
  /** The instance in its size, and where it sits; as a component's root, the outer instance's. */
  placed: RootOverride["placed"];
  style: Style;
}): ReactNode => {
  if (node.from === APP_FROM) {
    return createElement(AppView, { node, placed, style });
  }
  return createElement(SystemView, { node, style });
};

/** Tells the core once a render is on the screen, so rects are measured on what is there. */
const Rendered = ({
  onRendered,
  renderId,
}: {
  onRendered: (id: number) => void;
  renderId: number;
}) => {
  useLayoutEffect(() => {
    onRendered(renderId);
  }, [onRendered, renderId]);
  return null;
};

/** The frame the system components draw in, running or designed as the frame is (ADR 0015). */
const FrameScope = ({
  children,
  frame,
}: {
  children?: ReactNode;
  frame: RenderSetup["frame"];
}) => {
  const interactive = useSyncExternalStore(
    frame.onInteractive,
    frame.interactive
  );
  const value = useMemo<ComponentFrame>(
    () => ({ container: frame.container, host: frame.host, interactive }),
    [frame, interactive]
  );
  return createElement(ComponentFrameProvider, { frame: value }, children);
};

/** What a design system gives the frames that draw in it. */
interface SystemParts {
  readonly breakpoints: readonly Breakpoint[];
  readonly styles: StyleContext;
}

/** What the look's components give the frames that draw with them. */
interface ComponentParts {
  readonly apps: ReadonlyMap<string, AppComponentFile>;
  readonly catalogue: Catalogue;
  readonly systems: ReadonlyMap<string, SystemComponentFile>;
}

/**
 * Both made once for a design system and for a look's components, however many frames draw in
 * them: a look that changes draws every frame again, each with the same two.
 */
const systemParts = new WeakMap<DesignSystem, SystemParts>();
const componentParts = new WeakMap<readonly ComponentFile[], ComponentParts>();

const NO_SYSTEM: SystemParts = {
  breakpoints: breakpointsOf(null),
  styles: makeStyleContext(null),
};

const systemPartsOf = (designSystem: DesignSystem | null): SystemParts => {
  if (!designSystem) {
    return NO_SYSTEM;
  }
  let parts = systemParts.get(designSystem);
  if (!parts) {
    parts = {
      breakpoints: breakpointsOf(designSystem),
      styles: makeStyleContext(designSystem),
    };
    systemParts.set(designSystem, parts);
  }
  return parts;
};

const componentPartsOf = (
  components: readonly ComponentFile[]
): ComponentParts => {
  let parts = componentParts.get(components);
  if (!parts) {
    parts = {
      apps: new Map(appComponentsIn(components).map((c) => [c.name, c])),
      catalogue: catalogueOf(components),
      systems: new Map(systemComponentsIn(components).map((c) => [c.name, c])),
    };
    componentParts.set(components, parts);
  }
  return parts;
};

const NO_COMPONENTS: readonly ComponentFile[] = [];

/**
 * The screen a page is at least as tall as, by how the frame draws: a page frame is the page's
 * window, so its height is the frame's (`@container ed-frame`); drawn at its content's size
 * (`fit`), a page has no screen but what holds it.
 */
const SCREEN_OF: Record<Drawing["mode"], string> = {
  fit: "100%",
  page: "100cqh",
};

/**
 * A design system's style context with the screen of each way of drawing, made once. In a page
 * frame a viewport length is the frame's too; drawn at its content's size, a node keeps it as
 * written.
 */
const screenStyles = new WeakMap<
  StyleContext,
  Record<Drawing["mode"], StyleContext>
>();

const stylesFor = (
  styles: StyleContext,
  mode: Drawing["mode"]
): StyleContext => {
  let known = screenStyles.get(styles);
  if (!known) {
    known = {
      fit: { ...styles, screen: SCREEN_OF.fit },
      page: { ...styles, screen: SCREEN_OF.page, viewport: "frame" },
    };
    screenStyles.set(styles, known);
  }
  return known[mode];
};

export const renderToCanvas: RenderToCanvas = (setup: RenderSetup, canvas) => {
  const root = createRoot(canvas, {
    onUncaughtError: (error) =>
      setup.reportError({
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      }),
  });
  let designSystem: DesignSystem | null = null;
  let { breakpoints, styles } = systemPartsOf(designSystem);
  let components = NO_COMPONENTS;
  let { apps, catalogue, systems } = componentPartsOf(components);
  const onError = (error: Error) =>
    setup.reportError({ message: error.message, stack: error.stack });

  let first = true;
  /** What the drawing changes of the design system and the components. */
  const restyle = (drawing: Drawing) => {
    if (drawing.designSystem !== designSystem) {
      ({ designSystem } = drawing);
      ({ breakpoints, styles } = systemPartsOf(designSystem));
    }
    if (drawing.components !== components) {
      ({ components } = drawing);
      ({ apps, catalogue, systems } = componentPartsOf(components));
    }
  };

  /** The scope of the last draw: kept while what it is made of is, so no node is drawn again for it. */
  let lastScope: Scope | null = null;
  const scopeOf = (request: Drawing): Scope => {
    const at = request.at ?? null;
    const drawnStyles = stylesFor(styles, request.mode);
    const was = lastScope;
    if (
      was &&
      was.apps === apps &&
      was.at === at &&
      was.breakpoints === breakpoints &&
      was.catalogue === catalogue &&
      was.frames === request.frames &&
      was.isolating === request.isolate &&
      was.styles === drawnStyles &&
      was.systems === systems
    ) {
      return was;
    }
    const pageAttribute =
      request.isolate === undefined ? NODE_ATTRIBUTE : OUTSIDE_ATTRIBUTE;
    lastScope = {
      apps,
      assetUrl: setup.assetUrl,
      at,
      breakpoints,
      catalogue,
      drawing: [],
      frames: request.frames,
      holding: upTo(breakpoints, at),
      isolating: request.isolate,
      navigate: setup.navigate,
      nodeAttribute: pageAttribute,
      pageAttribute,
      styles: drawnStyles,
      systems,
    };
    return lastScope;
  };

  const draw = (request: Drawing) => {
    restyle(request);
    const scope = scopeOf(request);
    const { root: node } = request;
    let body: ReactNode;
    if (request.message !== undefined || node === null) {
      body = createElement(Message, {
        text: request.message ?? "Nothing to show",
      });
    } else {
      body = createElement(NodeView, { node, parent: "free" });
    }
    const tree = createElement(
      FrameScope,
      { frame: setup.frame },
      createElement(
        ScopeContext.Provider,
        { value: scope },
        createElement(
          Boundary,
          {
            key: "page",
            label: "The page",
            onError,
            resetKeys: [request],
          },
          body
        ),
        createElement(Rendered, {
          onRendered: setup.onRendered,
          renderId: request.renderId,
        })
      )
    );
    if (first) {
      first = false;
      root.render(tree);
    } else {
      startTransition(() => root.render(tree));
    }
  };

  const mounted: Mounted = {
    render: draw,
    // A frame is put away as the editor's own React commits (a surface's layout effect let go):
    // its root unmounted then would be unmounted while React renders, so it goes right after.
    unmount: () => queueMicrotask(() => root.unmount()),
  };
  return mounted;
};
